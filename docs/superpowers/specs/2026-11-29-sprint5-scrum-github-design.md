# Đặc tả thiết kế Sprint 5 — Scrum, Tích hợp GitHub & Cải tiến sử dụng thực tế

**Ngày:** 2026-11-29  
**Nhánh làm việc:** `develop`  
**Phạm vi:** Sprint 5 (Scrum hoàn chỉnh + Tích hợp GitHub repo & webhook) kèm khắc phục các lỗi thực tế ảnh hưởng đến người dùng thật.

---

## 1. Mục tiêu và bối cảnh

Hệ thống Quản lý Dự án đã có nền tảng CRUD, Kanban, Sprint cơ bản, Minh chứng đính kèm, Nhắc việc và Phân quyền chi tiết theo ma trận (`ProjectPermissions`). Tuy nhiên, đối chiếu với yêu cầu Sprint 5 (`docs/Tổng sprint.docx`) và vận hành thực tế:

1. **Vòng đời Scrum chưa trọn vẹn:** Chưa sửa/xoá Sprint, kết thúc Sprint giữ nguyên việc dở dang trong khi Backlog lọc `!t.sprintId`, chưa có gán hàng loạt từ Backlog, thiếu chọn Sprint khi tạo/sửa công việc và chưa có API xoá công việc dù đã có quyền `task.delete`.
2. **Tích hợp GitHub chưa dùng được độc lập:** `ConnectGitHubRequest` đòi `InstallationId` + `RepositoryId` và bắt buộc cấu hình GitHub App ở server; UI tab GitHub chưa có form kết nối/ngắt kết nối, chưa tạo secret webhook riêng cho từng dự án, chưa kéo commit thủ công (Sync) và chưa hiển thị commit liên kết trong ngăn chi tiết công việc.
3. **Phân quyền & lỗi thực tế còn tồn đọng:** Nhiều nút giao diện và endpoint vẫn kiểm tra cứng `role == "manager"` thay vì dùng ma trận quyền; tồn tại 8 lỗi ảnh hưởng trực tiếp tới người dùng thật (`vn-datetime` lệch +7h, proxy chặn `.csv`, nút Lưu cài đặt dự án ghi đè dữ liệu, `ChangeRole` thiếu tên/email, `ProjectInsights` kiểm tra sai trạng thái `'active'` thay vì `'connected'`, `GitHubWebhookService` không kiểm tra mã dự án khi khớp `CODE-123`, `RemindersController` mất `.ToUniversalTime()`, chỉ mục `UNIQUE(github_repository_id)` chặn kết nối lại repo).

---

## 2. Phần 1 — Cơ sở dữ liệu (`database/006_sprint5.sql`) & Bảo vệ Secret

### 2.1. Thay đổi schema (idempotent, bổ sung từ `001`–`005`)

- **`github_repositories`:**
  - Cho phép `installation_id` nhận `NULL` (`ALTER COLUMN installation_id DROP NOT NULL`; ràng buộc `installation_id IS NULL OR installation_id > 0`).
  - Gỡ ràng buộc `UNIQUE` vô điều kiện trên `github_repository_id` bằng khối `DO $$ ... END $$` và thay bằng partial unique index:
    ```sql
    CREATE UNIQUE INDEX IF NOT EXISTS ux_github_repositories_active_github_id
        ON github_repositories(github_repository_id)
        WHERE status = 'connected';
    ```
    Cho phép tối đa 1 dự án đang `connected` với một GitHub repository tại một thời điểm, đồng thời dự án có thể kết nối lại repo từng `disconnected`.
  - Bổ sung cột:
    - `default_branch varchar(255) NOT NULL DEFAULT 'main'`
    - `access_token_encrypted text` (lưu PAT đã mã hoá bằng Data Protection, nullable)
    - `webhook_secret_encrypted text` (lưu secret webhook riêng của dự án đã mã hoá, nullable)
    - `last_synced_at timestamptz`
    - `last_webhook_at timestamptz`
- **`github_pushes`:**
  - `pusher_name varchar(200)`
  - `commit_count integer NOT NULL DEFAULT 0`
- **`task_commits`:**
  - `link_source varchar(20) NOT NULL DEFAULT 'manual'` kèm CHECK `link_source IN ('webhook', 'sync', 'manual')`.
- **Cấp quyền role ứng dụng (`qlda_app`):** bảo đảm SELECT/INSERT/UPDATE/DELETE trên các bảng liên quan vẫn hoạt động, không thêm bảng mới cần grant riêng.

### 2.2. Mã hoá Secret (`backend/Services/SecretProtector.cs`)

- Đăng ký `AddDataProtection().SetApplicationName("QuanLyDuAn").PersistKeysToFileSystem(...)` trong `Program.cs` (lưu keyring vào thư mục `dpkeys` cạnh `Storage:Root`).
- `SecretProtector` dùng purpose `"QuanLyDuAn.GitHubSecrets.v1"` cung cấp `Protect(string?)` và `Unprotect(string?)` (bắt `CryptographicException` trả `null` an toàn khi key đổi/dữ liệu hỏng).
- PAT và Webhook Secret tuyệt đối không được trả lại trong response liệt kê chung (`GET /github`), chỉ trả `hasAccessToken` / `hasWebhookSecret`. Riêng Webhook Secret chỉ trả qua `POST /github` lúc kết nối mới, `GET /github/secret`, hoặc `POST /github/rotate-secret` cho người có quyền `github.connect`.

---

## 3. Phần 2 — Tích hợp GitHub, Sync thủ công & Webhook

### 3.1. `GitHubClient` (`backend/Services/GitHubClient.cs`)

- Parse linh hoạt `owner/repo` hoặc URL `https://github.com/owner/repo(.git)` thành cặp `(owner, repo)` hợp lệ (`400 INVALID_REPO_FORMAT` nếu sai định dạng).
- Xác minh repository qua `GET https://api.github.com/repos/{owner}/{repo}`:
  - Hỗ trợ repo public không cần token và repo private/rate-limit cao với PAT giải mã (`Authorization: Bearer {pat}`).
  - Trả ánh xạ lỗi tiếng Việt rõ ràng (`404` repo không tồn tại hoặc private cần token, `401` token sai/hết hạn, `403` rate limit hoặc thiếu quyền, `502` lỗi mạng GitHub).
- Lấy commit gần đây qua `GET https://api.github.com/repos/{owner}/{repo}/commits?sha={branch}&per_page={limit}`.
- Vẫn giữ khả năng dùng chế độ GitHub App nếu cấu hình đầy đủ `GitHub:AppId` / `AppPrivateKey` / `AppClientId` / `AppClientSecret`.

### 3.2. `GitHubController` (`backend/Controllers/GitHubController.cs`)

Áp dụng quyền từ `ProjectPermissions`:
- `github.view` (và cho phép `task.view` trên `GET /tasks/{taskId}/commits`):
  - `GET /api/projects/{projectId:guid}/github`: thông tin kết nối, nhánh mặc định, `webhookUrl`, `hasAccessToken`, `hasWebhookSecret`, `lastSyncedAt`, `lastWebhookAt`, `totalCommits`, `linkedCommits`.
  - `GET /api/projects/{projectId:guid}/github/commits?unlinked=&q=&page=`: danh sách commit kèm `linked`, `linkedTaskCodes`, hỗ trợ tìm theo SHA/message/tác giả và lọc commit chưa gắn task.
  - `GET /api/projects/{projectId:guid}/github/pushes?page=`: lịch sử các đợt push gần nhất.
  - `GET /api/tasks/{taskId:guid}/commits`: danh sách commit gắn với công việc kèm `linkSource`.
- `github.connect`:
  - `POST /api/projects/{projectId:guid}/github`: kết nối hoặc cập nhật lại repo (hỗ trợ cả `{ repo, accessToken }` lẫn legacy `{ installationId, repositoryId }`), sinh secret webhook nếu chưa có, mã hoá lưu DB và trả `{ repository, webhookSecret }`.
  - `DELETE /api/projects/{projectId:guid}/github`: đặt `status = 'disconnected'`, xoá `AccessTokenEncrypted`, giữ nguyên lịch sử commit/push.
  - `GET /api/projects/{projectId:guid}/github/secret` & `POST /api/projects/{projectId:guid}/github/rotate-secret`: xem lại hoặc xoay vòng secret webhook.
  - `POST /api/projects/{projectId:guid}/github/sync`: kéo tối đa 30 commit mới nhất từ GitHub REST API, upsert idempotent, tự gắn `CODE-123` (`link_source = 'sync'`), cập nhật `last_synced_at` và gửi thông báo `commitLinked`.
- `github.linkCommit`:
  - `POST /api/tasks/{taskId:guid}/commits`: gắn thủ công commit của dự án vào task (`link_source = 'manual'`).
  - `DELETE /api/tasks/{taskId:guid}/commits/{commitId:guid}`: gỡ liên kết commit khỏi task.

### 3.3. Webhook & Xử lý bất đồng bộ (`WebhooksController.cs`, `GitHubWebhookService.cs`)

- Hỗ trợ 2 route:
  - `POST /api/webhooks/github/{projectId:guid}` (route chính theo dự án, hiển thị trong UI).
  - `POST /api/webhooks/github` (route cũ, dò repo đang `connected` theo `repository.id`).
- Bảo mật & Idempotency:
  - Giới hạn body `2 MB`, xác thực chữ ký HMAC-SHA256 (`X-Hub-Signature-256`) dùng `CryptographicOperations.FixedTimeEquals` với secret đã giải mã của dự án (hoặc fallback `GitHub:WebhookSecret`).
  - Trả `200 OK` cho sự kiện `ping`.
  - Ghi `X-GitHub-Delivery` vào `github_deliveries` để chống trùng lặp khi redelivery.
- **Sửa lỗi khớp mã task:** Trong `LinkCommitToTasksAsync`, đối chiếu chặt `projectCode` trích từ `CODE-123` với `project.Code` của dự án (trước đây biến `projectCode` bị bỏ qua nên mọi chuỗi `XX-1` đều ghép vào task số 1).
- **Thông báo `commitLinked` & Nguyên tắc nghiệp vụ:**
  - Khi webhook push hoặc manual sync tạo liên kết commit → task mới, gửi thông báo loại `commitLinked` (target `task`, `task.Id`) cho assignee và creator của task qua `NotificationService` (bỏ qua nếu trùng actor theo email/ID hoặc tắt thông báo).
  - **Không tự động chuyển trạng thái task khi push**, giữ đúng quy trình nộp minh chứng (`review`) và nghiệm thu (`done`).
- **Admin Health Check:** cập nhật kiểm tra GitHub trong `AdminController.Health` để tính là `healthy` khi toàn hệ thống có `GitHub:WebhookSecret` hoặc các repo đang kết nối đều có `webhook_secret_encrypted`.

---

## 4. Phần 3 — Vòng đời Scrum, Phân quyền & Sửa lỗi thực tế

### 4.1. Vòng đời Scrum (`SprintsController.cs`, `SprintPlanner.jsx`)

- `PATCH /api/sprints/{id:guid}` (`sprint.edit`): cập nhật tên, mục tiêu, ngày bắt đầu/kết thúc (chặn `endDate < startDate`; sprint đã hoàn thành chỉ cho sửa tên/mục tiêu).
- `DELETE /api/sprints/{id:guid}` (`sprint.edit`): chặn xoá sprint `active` (`409 SPRINT_ACTIVE`); khi xoá sprint `planned`/`completed`, chuyển toàn bộ task thuộc sprint về Backlog (`sprint_id = null`, tăng `version`) trong transaction trước khi xoá.
- `POST /api/sprints/{id:guid}/complete` (`sprint.complete`): nhận body tuỳ chọn `CompleteSprintRequest(MoveUnfinishedTo, TargetSprintId)` (`AllowEmptyBody`). Giá trị mặc định khi không truyền body là `"keep"` để tương thích 100% các script kiểm thử cũ. Hỗ trợ `"backlog"` (đưa task chưa `done` về `sprint_id = null`) và `"sprint"` (chuyển task chưa `done` sang sprint khác không phải `completed` trong cùng dự án).
- `POST /api/projects/{projectId:guid}/sprints/assign-tasks` (`sprint.assign` hoặc `task.sprint`): gán/gỡ hàng loạt nhiều task vào một sprint chưa hoàn thành (hoặc `null` để đưa về Backlog) trong 1 transaction.
- `PUT /api/tasks/{id:guid}/sprint`: kiểm tra `sprint.assign` hoặc `task.sprint`, chặn đưa task vào sprint đã `completed` (`409 SPRINT_COMPLETED`).
- Giao diện `SprintPlanner.jsx`: bổ sung nút Sửa/Xoá Sprint, hộp thoại Kết thúc Sprint với lựa chọn xử lý việc chưa hoàn thành, chọn nhiều việc trong Backlog để đưa hàng loạt vào Sprint đang xem, và hiển thị số minh chứng/commit.

### 4.2. Task CRUD & Phân quyền nhất quán (`TasksController.cs`, `ProjectsController.cs`, `AccessService.cs`)

- `TaskDto` bổ sung `AttachmentCount` và `CommitCount` (mặc định `0`).
- `CreateTaskRequest` và `UpdateTaskRequest` hỗ trợ trường `SprintId` (và `ClearSprint` khi sửa) gắn với kiểm tra quyền `task.sprint`/`sprint.assign` và không cho gán vào sprint `completed`.
- `DELETE /api/tasks/{id:guid}` (`task.delete`): xoá sạch task cùng dữ liệu con (`task_attachments`, `reminder_deliveries`, `task_status_history`, `task_commits`, `task_reminders`, `notifications` target task) trong transaction và dọn tệp minh chứng tương ứng trên ổ đĩa.
- Thống nhất kiểm tra quyền trong `ProjectsController` (`project.update`/`project.rename`, `member.invite`, `member.remove`, `member.changeRole`), `PermissionsController.GetMatrix` (`member.viewPermissions`), `SprintsController` (`sprint.*`), `GitHubController` (`github.*`), `TasksController` (`task.*`), đồng bộ `can(key)` trên frontend dựa theo `myPerms` hiệu lực thay vì bỏ qua ghi đè `false` của trưởng dự án.
- Cho phép chọn vai trò thành viên ngay ở tab Thành viên khi có quyền `member.changeRole`.

### 4.3. Danh sách sửa lỗi thực tế đi kèm

1. `frontend/lib/vn-datetime.mjs`: sửa `fromVnLocalISO` dùng offset `+07:00` thay vì `Z` (chặn lỗi lệch +7 giờ khi đặt hạn chót/giờ nhắc).
2. `backend/Controllers/RemindersController.cs`: khôi phục `.ToUniversalTime()` khi lưu `rule.StartAt` (tránh lỗi Npgsql `timestamptz`).
3. `frontend/app/api/[...path]/route.js`: cho phép dấu chấm an toàn trong tên endpoint (như `/api/admin/users/export.csv`, `/api/admin/audit-logs/export.csv`) đồng thời chặn `..`.
4. `frontend/app/du-an/[projectId]/page.jsx`: sửa nút "Lưu thay đổi" ở phần tuỳ biến dự án để lưu giá trị vừa nhập thay vì ghi đè bằng dữ liệu cũ; đồng bộ `can(key)`, thêm dropdown chọn Sprint khi tạo/sửa task, thanh chọn nhiều task gán Sprint ở Danh sách, nút xoá task, đổi vai trò thành viên và khối Commit liên kết trong Task Drawer.
5. `backend/Controllers/ProjectsController.cs`: thêm `.Include(m => m.User)` trong `ChangeRole` để trả đủ `FullName` và `Email`.
6. `frontend/components/ProjectInsights.jsx`: sửa điều kiện `repository.status === 'connected'` ở thẻ GitHub tổng quan.
7. `backend/Services/GitHubWebhookService.cs`: kiểm tra khớp `projectCode` với `projects.code` khi auto-link `CODE-123`.
8. `NotificationBell.jsx` & `thong-bao/page.jsx`: hỗ trợ icon/nhãn hiển thị cho thông báo `commitLinked`.

---

## 5. Phần 4 — Kiểm thử, Migration & Tài liệu

1. Chạy idempotent `database/006_sprint5.sql` (kèm cập nhật `database/README.md` và `README.md`).
2. Viết script kiểm thử tự động `scripts/e2e-sprint5-test.ps1` bao phủ:
   - Sửa/Xoá Sprint, Complete Sprint với chuyển việc sang Backlog và sang Sprint kế tiếp, Batch Assign, gán vào Sprint đã hoàn thành bị từ chối.
   - Ghi đè phân quyền (`sprint.*`, `github.*`, `task.delete`), Xoá công việc & dọn dữ liệu, `ChangeRole` trả đủ tên/email, Reminder UTC `+07:00`, proxy route `.csv`.
   - Kết nối GitHub repo công khai (`owner/repo` và URL), xác thực PAT sai báo lỗi rõ ràng, Sync thủ công commit thật, Webhook Push có chữ ký HMAC-SHA256 (theo cả project route & legacy route), `ping` 200, chống trùng `X-GitHub-Delivery`, tự động liên kết `CODE-123` (không nhầm mã dự án khác), bắn thông báo `commitLinked`, không tự chuyển trạng thái task, gắn/gỡ commit thủ công, ngắt kết nối & kết nối lại repo ở dự án khác.
3. Chạy hồi quy toàn bộ `e2e-api-test.ps1`, `e2e-sprint2-test.ps1`, `e2e-sprint3-test.ps1`, `e2e-sprint4-test.ps1`, `dotnet build --configuration Release`, `npm run build` và kiểm tra luồng giao diện qua trình duyệt.
