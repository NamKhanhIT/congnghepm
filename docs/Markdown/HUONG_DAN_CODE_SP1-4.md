# Hướng dẫn và giải thích code (Sprint 1 → Sprint 4)

Tài liệu này dành cho thành viên nhóm khi đọc code, sửa lỗi hoặc chuẩn bị bảo vệ đồ án. Nội dung đi từ **kiến trúc tổng**, sang **vòng đời một request**, rồi tới **từng Sprint**: có tính năng gì, nằm ở file nào, hàm chính làm gì và kiểm thử ra sao.

> Đặc tả chi tiết của Sprint 4 nằm ở [`docs/sprint4/SPEC_SPRINT4.md`](sprint4/SPEC_SPRINT4.md).
> Giải thích riêng phần frontend (trang, component, `lib/`, CSS): [`docs/HUONG_DAN_FRONTEND.md`](HUONG_DAN_FRONTEND.md).

**Quy ước comment trong code:** mỗi comment chỉ một dòng ngắn, gọi tên việc mà đoạn code làm (ví dụ `// Gửi lời mời`, `// Xoá avatar`, `/* Minh chứng */`). Không giải thích dài trong code, không dùng đường kẻ trang trí `// ====`. Lý do thiết kế và quy tắc nghiệp vụ ghi trong tài liệu `docs/`.

---

## 1. Kiến trúc tổng

```
Trình duyệt ──► Next.js 16 (frontend, :3000)
                 │  trang React trong app/*, gọi API qua lib/api.mjs  →  fetch('/api/...')
                 ▼
            app/api/[...path]/route.js   (proxy: chuyển cookie, CSRF, query string, header tệp)
                 ▼
            ASP.NET Core Web API (.NET 10, backend, :5052)
                 │  SessionMiddleware → kiểm tra đăng nhập/Origin/CSRF (Program.cs) → Controller
                 │  Controller → AccessService (quyền) → AppDbContext (EF Core 10 + Npgsql)
                 ▼
            PostgreSQL 18 (database/*.sql là nguồn chuẩn của schema)
            Ổ đĩa: backend/bin/.../storage/  (tệp minh chứng, ảnh đại diện)
```

**Vì sao có proxy?** Trình duyệt chỉ nói chuyện với một origin duy nhất (`:3000`). Cookie phiên `HttpOnly` vì thế luôn là cookie *same-site*, không cần CORS. Proxy chỉ cho các đoạn path an toàn (`[a-zA-Z0-9_-]`) đi qua, chỉ chuyển một số header được chọn, và có timeout 20 giây. Từ Sprint 4, proxy còn giữ nguyên **query string** và các header của tệp (`Content-Disposition`, `X-Content-Type-Options`, `Content-Security-Policy`).

**Nguyên tắc code** (theo `docs/SPEC_CURSOR.md`): mỗi nhóm API có một controller. Controller kiểm tra đầu vào rồi gọi service hoặc DbContext. Code không dựng repository/CQRS. Mọi truy vấn đều có tham số. Giao diện viết tiếng Việt, tên trong code viết tiếng Anh.

### 1.1 Cây thư mục chính

```
backend/
  Program.cs                 # DI, middleware, kiểm tra đăng nhập/Origin/CSRF, xử lý lỗi chung
  Controllers/               # 1 controller / nhóm API (xem bảng ở mục 3)
  Services/
    AuthService.cs           # băm mật khẩu, tạo phiên, CSRF, khoá đăng nhập
    SessionMiddleware.cs     # cookie → ClaimsPrincipal
    AccessService.cs         # kiểm tra thành viên & quyền chi tiết trong dự án
    ProjectPermissions.cs    # danh mục quyền + mặc định theo vai trò
    NotificationService.cs   # tạo thông báo (tôn trọng cài đặt tắt thông báo)
    ReminderService.cs       # bộ nhắc việc + ReminderScheduler (chạy nền mỗi phút)
    FileStorageService.cs    # lưu tệp, whitelist + magic bytes, header an toàn
    GitHubWebhookService.cs  # (SP5) xác thực HMAC, ghi commit, liên kết task
    AdminServices.cs         # cấu hình hệ thống, nhật ký kiểm toán
    ApiException.cs          # lỗi nghiệp vụ → JSON {code, message}
  Models/                    # entity EF Core (User, Workspace, TaskItem, Sprint3.cs, Sprint4.cs…)
  DTOs/                      # record request/response
  Data/AppDbContext.cs       # ánh xạ bảng/cột (snake_case), index, khoá ngoại
database/
  001_init.sql  002_sprint3.sql  003_seed_demo.sql  004_admin.sql  005_sprint4.sql
frontend/
  app/                       # các trang (App Router): dang-nhap, tong-quan, du-an, du-an/[projectId],
                             #   khong-gian/[workspaceId], viec-cua-toi, thong-bao, tai-khoan, quan-tri/*
  app/api/[...path]/route.js # proxy tới backend
  components/                # Shell, TaskBoard, EvidencePanel, ReminderPanel, NotificationBell…
  lib/                       # api.mjs, files.mjs, vn-datetime.mjs, date-fields.mjs, constants.mjs…
scripts/                     # seed dữ liệu demo, e2e-*.ps1 (kiểm thử API), stop-api.ps1
```

---

## 2. Vòng đời của một request (quan trọng khi bảo vệ)

Lấy ví dụ: thành viên kéo một thẻ trên Kanban từ *Đang làm* sang *Chờ duyệt*.

1. **Frontend** gọi `api.post('/tasks/{id}/status', { status: 'review', version })` trong `lib/api.mjs`.
   - `request()` gửi kèm cookie phiên (`credentials: 'same-origin'`).
   - Với request ghi (POST, PUT, PATCH, DELETE), hàm đọc cookie `qlda_csrf` rồi gửi giá trị đó trong header **`X-CSRF-Token`**.
   - Khi gặp lỗi, hàm ném `ApiError(message, status, code)`. Message là tiếng Việt do backend trả về.
2. **Proxy** `route.js` chuyển request tới `http://localhost:5052/api/tasks/{id}/status`.
3. **`SessionMiddleware`** đọc cookie `qlda_session` rồi băm SHA-256. Hàm tìm `sessions.token_hash` còn hạn và chưa bị thu hồi, sau đó tạo `ClaimsPrincipal` gồm userId, `csrf_hash`, `system_role` và cờ `must_change_password`. Cột `last_seen_at` chỉ được cập nhật tối đa 5 phút một lần.
4. **Middleware trong `Program.cs`** lần lượt kiểm tra:
   - Chưa đăng nhập mà gọi API không công khai thì trả `401 UNAUTHENTICATED`.
   - Tài khoản đang bị buộc đổi mật khẩu thì chỉ được gọi `/api/auth/*`.
   - Gọi `/api/admin/*` thì phải là admin và đang trong chế độ quản trị (đã nhập lại mật khẩu).
   - Request ghi phải có **Origin** khớp với host hoặc nằm trong `App:PublicOrigins`, và **CSRF token** khớp với hash lưu trong phiên (`AuthService.CsrfMatches`, so sánh hằng thời gian).
   - Lỗi `ApiException` được trả về dạng JSON `{code, message}`. Lỗi `DbUpdateException` thành `409 CONFLICT`.
5. **Controller** `TasksController.ChangeStatus` thực hiện các bước:
   - `AccessService.RequireProjectMemberAsync`: không phải thành viên thì trả **404**, cố ý không tiết lộ dự án có tồn tại hay không.
   - `RequirePermissionAsync(..., "task.changeStatus")`: kiểm tra quyền chi tiết.
   - `IsKnownTransition` chỉ cho các luồng `todo→doing`, `doing→review/todo`, `review→done/doing`. Riêng `review→*` cần thêm quyền `task.approve`.
   - Muốn sang `review` thì task phải có ít nhất 1 minh chứng (`EVIDENCE_REQUIRED`).
   - **Optimistic concurrency**: lệnh `UPDATE ... WHERE id = @id AND version = @version`. Nếu không có dòng nào bị ảnh hưởng thì trả `409 VERSION_CONFLICT`, tức là người khác đã sửa trước.
   - Ghi `task_status_history` trong cùng transaction, sau đó tạo thông báo cho người liên quan.

---

## 3. Bảng API theo controller

| Controller | Route gốc | Sprint | Nội dung |
|---|---|---|---|
| `AuthController` | `/api/auth` | 1 | config, register, login, me, logout, change-password, sessions, elevate / leave-admin |
| `WorkspacesController` | `/api/workspaces` | 1 | tạo/xem workspace, thành viên workspace, tạo dự án, gắn dự án có sẵn |
| `ProjectsController` | `/api/projects` | 1, 3 | danh sách và chi tiết, sửa, thành viên, đổi vai trò, chuyển workspace, xoá (có transaction, dọn tệp) |
| `TasksController` | `/api/...tasks` | 1, 2 | danh sách có phân trang/lọc, `my/tasks`, tạo, sửa (version), đổi trạng thái, lịch sử |
| `OverviewController`, `MeController` | `/api/overview`, `/api/me` | 2 | số liệu tổng quan, nav, hàng chờ duyệt, hoạt động gần đây |
| `PermissionsController` | `/api/projects/{id}/permissions` | 3 | ma trận quyền: xem, ghi đè, đặt lại |
| `InvitationsController` | `/api/.../invitations` | 3 | mời, xem, chấp nhận/từ chối, huỷ lời mời |
| `NotificationsController` | `/api/notifications` | 3 | danh sách (phân trang), số chưa đọc, đánh dấu đã đọc, xoá |
| `AttachmentsController` | `/api/tasks/{id}/attachments`, `/api/attachments/policy` | 3 → **4** | minh chứng |
| `RemindersController`, `DevController` | `/api/tasks/{id}/reminder`, `/api/dev/reminders/tick` | 3 → **4** | nhắc theo chu kỳ, quét thủ công (chỉ dev) |
| `ProfileController` | `/api/profile` | 3 → **4** | hồ sơ, avatar, cài đặt, xác thực email |
| `SprintsController`, `GitHubController`, `WebhooksController` | | 5 (đã có khung) | Sprint, GitHub, webhook |
| `AdminController` | `/api/admin` | Quản trị | tài khoản, workspace, thông báo hệ thống, nhật ký, cấu hình |

---

## 4. Cơ sở dữ liệu

| File | Nội dung |
|---|---|
| `001_init.sql` | 14 bảng lõi: `users`, `sessions`, `workspaces`, `workspace_members`, `projects`, `project_members`, `sprints`, `tasks`, `task_status_history`, `github_repositories`, `github_deliveries`, `github_pushes`, `github_commits`, `task_commits` |
| `002_sprint3.sql` | Cột hồ sơ trên `users`, cùng các bảng `user_settings`, `project_permissions`, `notifications`, `task_reminders`, `project_invitations`, `task_attachments` |
| `003_seed_demo.sql` | Dữ liệu demo |
| `004_admin.sql` | Vai trò hệ thống, khoá đăng nhập, `audit_logs`, `system_announcements`, `system_settings`, tài khoản admin mẫu |
| `005_sprint4.sql` | Bảng `reminder_deliveries` (chống gửi trùng) và 3 cột tuỳ chọn nhắc trên `user_settings` |

Các ràng buộc đáng chú ý:
- **Khoá ngoại ghép** giữ dữ liệu cùng dự án. Ví dụ `tasks(project_id, assignee_id) → project_members(project_id, user_id)` đảm bảo người phụ trách phải là thành viên dự án. `tasks(sprint_id, project_id) → sprints(id, project_id)` đảm bảo Sprint thuộc đúng dự án.
- `ux_sprints_one_active` là partial unique index, chỉ cho mỗi dự án có 1 Sprint `active`.
- Số task (`DA-12`) được cấp nguyên tử bằng `UPDATE projects SET next_task_number = next_task_number + 1 ... RETURNING` (hàm `TasksController.NextTaskNumberAsync`).
- `AppDbContext.ApplySnakeCaseColumns` tự đổi tên `PascalCase` sang `snake_case`. Khi thêm cột mới phải đặt tên theo quy ước này.
- Backend **không** dùng `EnsureCreated` hay migration. Schema do các file SQL quản lý.

---

## 5. Sprint 1 — Người dùng, workspace, dự án, thành viên, công việc

### 5.1 Đăng ký, đăng nhập, phiên
- **Backend:** `AuthController` và `AuthService`.
  - `RegisterAsync`: chuẩn hoá email (trim, lower), kiểm tra độ dài mật khẩu theo `system_settings`, băm mật khẩu bằng `PasswordHasher<User>` (PBKDF2 của ASP.NET Identity).
  - `LoginAsync`: báo lỗi chung *"Email hoặc mật khẩu không đúng"* để không lộ tài khoản có tồn tại hay không. Sau nhiều lần sai, tài khoản bị khoá tạm theo `security.max_failed_logins` và `lockout_minutes` (trả 429). Đăng nhập đúng thì sinh 2 token ngẫu nhiên 32 byte là **session** và **csrf**. Database chỉ lưu **hash SHA-256** của hai token này.
  - Cookie `qlda_session` là HttpOnly. Cookie `qlda_csrf` để JavaScript đọc được và gửi lại qua header (mẫu *double-submit*).
- **Frontend:** `app/dang-nhap/page.jsx` (form đăng nhập/đăng ký), `components/SessionProvider.jsx` (gọi `/api/auth/me` rồi cung cấp `user`, `refresh()` cho toàn app), `app/doi-mat-khau` (buộc đổi mật khẩu tạm).

### 5.2 Workspace và dự án
- `WorkspacesController`: tạo workspace (người tạo là `owner`), thêm thành viên đã có tài khoản, tạo dự án với mã theo regex `^[A-Z][A-Z0-9]{1,9}$`. Người tạo dự án là `manager`.
- Frontend: `app/du-an/page.jsx` (danh sách dự án), `app/khong-gian/[workspaceId]/page.jsx`.

### 5.3 Thành viên dự án
- `ProjectsController`: `POST /members` yêu cầu người được thêm **phải thuộc workspace**, vì khoá ngoại ghép bắt buộc điều này. Ngoài ra có gỡ thành viên và đổi vai trò `manager`/`member`.

### 5.4 Công việc và Kanban
- `TasksController.Create`: cấp số task, kiểm tra người phụ trách là thành viên. Muốn đặt hạn chót hoặc ưu tiên thì cần quyền `task.priority`.
- `TasksController.Update`: sửa có kiểm tra `version`. Người tạo hoặc người phụ trách được sửa task của mình. Muốn sửa task của người khác thì cần `task.editAll`.
- Frontend: `components/TaskBoard.jsx` (4 cột `todo, doing, review, done`), trang chi tiết dự án `app/du-an/[projectId]/page.jsx` (bảng, bộ lọc, ngăn chi tiết task, form sửa).

**Kiểm thử:** `scripts/e2e-api-test.ps1`.

---

## 6. Sprint 2 — Phân công, Việc của tôi, theo dõi tiến độ

- **Phân công và deadline:** cập nhật `assigneeId` và `dueAt` qua `PATCH /api/tasks/{id}`. Cờ `clearAssignee` và `clearDueDate` dùng để phân biệt "gỡ" với "không gửi". Khi đổi người phụ trách, `NotificationService` báo cho người mới (`taskAssigned`) và người cũ (`taskUnassigned`).
- **Việc của tôi:** `GET /api/my/tasks` sắp theo hạn chót. Trang `app/viec-cua-toi/page.jsx` có bộ lọc theo hạn: *Trễ hạn / Hôm nay / 7 ngày tới*.
- **Lịch sử và thống kê:** mỗi lần đổi trạng thái ghi một dòng `task_status_history` (`GET /api/tasks/{id}/history`). `OverviewController` đếm task theo trạng thái, quá hạn, và việc của tôi. `MeController` cung cấp nav, hàng chờ duyệt và hoạt động gần đây. Trang `app/tong-quan/page.jsx` và `components/ProjectInsights.jsx` hiển thị các số liệu này.
- **Ngày giờ Việt Nam:** DB lưu `timestamptz` theo UTC. `lib/vn-datetime.mjs` (`toVnLocalISO`, `fromVnLocalISO`) và `lib/date-fields.mjs` (`DateTimeField`, định dạng dd-mm-yyyy) quy đổi sang giờ `Asia/Ho_Chi_Minh` khi hiển thị và nhập liệu.

**Kiểm thử:** `scripts/e2e-sprint2-test.ps1` (demo hai tài khoản).

---

## 7. Sprint 3 — Phân quyền chi tiết và cộng tác

### 7.1 Ma trận quyền
- `Services/ProjectPermissions.cs` định nghĩa khoảng 40 quyền theo nhóm (Công việc, Thành viên, Sprint, GitHub, Minh chứng…), kèm giá trị mặc định cho `manager` và `member`. `AlwaysGranted` gồm `project.view`, `task.view`, `member.view`: không thể tắt các quyền này để không ai tự khoá mình ra khỏi dự án.
- `AccessService.HasPermissionAsync`: nếu có ghi đè trong `project_permissions` thì dùng ghi đè, nếu không thì dùng mặc định theo vai trò. Ghi đè được ưu tiên cả khi cấp thêm lẫn khi thu hồi.
- `PermissionsController` cho xem, ghi đè và đặt lại ma trận. Frontend: `components/PermissionMatrix.jsx`.
- Nguyên tắc: **mọi kiểm tra quyền đều nằm ở backend**. Frontend chỉ ẩn hoặc hiện nút cho dễ dùng.

### 7.2 Lời mời tham gia dự án
- `InvitationsController.Create` kiểm tra: người được mời có tài khoản và đang hoạt động, thuộc workspace, chưa là thành viên, chưa có lời mời đang chờ (409 `INVITATION_PENDING`). Token ngẫu nhiên chỉ lưu bản hash, lời mời hết hạn sau 7 ngày.
- Khi phản hồi, lời mời đã hết hạn chuyển sang `expired`. Chấp nhận thì thêm vào `project_members`. Người mời nhận thông báo `invitationAccepted`.
- Frontend: `components/InviteMemberModal.jsx`, tab *Lời mời* trong `/tai-khoan`.

### 7.3 Thông báo
- `NotificationService.CreateAsync` / `CreateManyAsync` không gửi cho chính người gây ra sự kiện và bỏ qua người đã tắt `notify_in_app`. Mỗi thông báo có `target_kind` và `target_id`, bấm vào sẽ mở thẳng task, dự án hoặc lời mời.
- `NotificationsController` dùng `WHERE user_id = me` trong mọi truy vấn để không lộ thông báo của người khác.
- Frontend: `components/NotificationBell.jsx` (poll 30 giây, hiện số chưa đọc), `app/thong-bao/page.jsx` (lọc theo loại, phân trang).

**Kiểm thử:** `scripts/e2e-sprint3-test.ps1`.

---

## 8. Sprint 4 — Hỗ trợ thực hiện công việc

### 8.1 Nhắc việc và deadline — `Services/ReminderService.cs`
**Luồng chạy:** `ReminderScheduler` (một `BackgroundService` đăng ký trong `Program.cs`) chạy `PeriodicTimer` mỗi phút. Mỗi lần, nó tạo một scope DI mới rồi gọi `ReminderService.TickAsync()` và ghi trạng thái vào `SystemRuntime` để màn quản trị *Tình trạng hệ thống* hiển thị.

`TickAsync` gồm 3 bước:
1. **Gom ứng viên gần hạn hoặc quá hạn** bằng một truy vấn lọc trong SQL: task chưa `done`, `due_at` nằm trong khoảng `[now − 3 ngày, now + 7 ngày)`.
   - Hạn còn ở tương lai thì tạo ứng viên `taskDueSoon` cho người phụ trách (nếu chưa giao thì người tạo).
   - Hạn đã qua thì tạo ứng viên `taskOverdue` ngày thứ `d` cho người phụ trách và người tạo.
2. **Gom ứng viên nhắc theo chu kỳ** từ `task_reminders` đang bật (join task chưa xong, còn hạn). Slot được tính bằng `⌊(now − start)/interval⌋`.
3. **Lọc rồi gửi:**
   - Bỏ người nhận đã bị vô hiệu hoá hoặc không còn là thành viên.
   - Bỏ khoá đã có trong `reminder_deliveries`.
   - Bỏ ứng viên bị tắt trong cài đặt (`IsWanted`).
   - Trong giờ im lặng (`IsQuietHour`, hỗ trợ khoảng qua đêm) thì *hoãn*. Vì khoá chưa được ghi nên lượt quét sau giờ im lặng sẽ gửi.
   - Cuối cùng gọi `Stage()` để thêm `ReminderDelivery` và `Notification` trong một `SaveChanges`.

**Chống trùng** dựa trên UNIQUE `(task_id, user_id, kind, slot_key)`. Nếu hai tiến trình cùng gửi, bên ghi sau gặp `DbUpdateException`. Code xoá change tracker rồi lưu lại từng cái một, bỏ qua cái bị trùng. `slot_key` chứa `dueAt.Ticks`, nên khi đổi hạn sẽ có lượt nhắc mới mà không phải sửa code ở chỗ khác.

**API:** `RemindersController` dùng `BuildDtoAsync` trả thêm `nextAt` (tính bằng `ReminderService.NextPeriodicAt`), `lastSentAt`, và trạng thái nhắc tự động. `DevController` (`POST /api/dev/reminders/tick`) chỉ hoạt động khi `IsDevelopment()`, giúp demo và test mà không phải chờ.

**Frontend:** `components/ReminderPanel.jsx`. Phần cài đặt nằm ở tab *Thông báo & nhắc việc* trong `app/tai-khoan/page.jsx`.

### 8.2 Minh chứng và tệp — `Services/FileStorageService.cs`, `Controllers/AttachmentsController.cs`
- `FileStorageService.Validate(name, bytes, onlyImages)` thực hiện:
  - Làm sạch tên tệp (`SanitizeFileName`).
  - Kiểm tra đuôi tệp có nằm trong **whitelist** `AllowedTypes` không.
  - Kiểm tra **magic bytes** (`MatchesSignature`).
  - Trả về `ValidatedFile`, trong đó **MIME do server quyết định**.
- `SaveAsync` lưu tệp với tên GUID, trong thư mục `projects/{pid}/tasks/{tid}`. `ResolvePath` chặn `..` (path traversal). `DeleteFolder` dùng khi xoá dự án.
- `FileResponseHeaders.Apply` đặt các header `nosniff`, `CSP sandbox`, `Cache-Control: private`, `CORP same-origin`.
- `AttachmentsController`:
  - `Policy` trả về giới hạn (lấy từ `StorageOptions`).
  - `Upload` chạy lần lượt: giải base64, kiểm tra kích thước, gọi `Validate`, kiểm tra giới hạn theo task (bằng một truy vấn `GroupBy`), lưu tệp, rồi `SaveChanges` **một lần**. Nếu lưu DB lỗi thì xoá tệp vừa ghi. Cuối cùng gửi thông báo `attachmentAdded`.
  - `Download`: ảnh và PDF trả inline, các loại khác trả attachment, `?download=1` thì luôn tải về.
  - `Delete`: kiểm tra quyền theo `CanDelete` (người tải lên, hoặc người có `attachment.delete`), và giữ lại ít nhất 1 minh chứng khi task đang `review`.
- **Frontend:** `components/EvidencePanel.jsx` (kéo thả, nhiều tệp, hàng đợi tiến trình, xác nhận xoá). `lib/files.mjs` gồm `loadFilePolicy` (cache 1 lần), `checkFile` (kiểm tra sơ bộ trên trình duyệt), `fileToBase64` (dùng `FileReader`, không tràn stack). File này dùng chung cho cả avatar.

### 8.3 Hồ sơ và cài đặt — `Controllers/ProfileController.cs`
- `UploadAvatar` gọi `Validate(onlyImages: true)` và giới hạn kích thước theo `AvatarMaxBytes`. Ảnh mới được lưu trước, ảnh cũ bị xoá sau. `AvatarUrl` có `?v=` để tránh cache cũ.
- `DeleteAvatar` gỡ ảnh. `GetAvatar` chỉ trả ảnh raster và có header an toàn.
- `Update` (PATCH) kiểm tra họ tên và số điện thoại. Avatar chỉ được giữ nguyên hoặc gỡ, không cho URL ngoài.
- `UpdateSettings` cập nhật thêm `notifyDueSoon`, `dueSoonMinutes` (60 đến 10080) và `notifyOverdue`. Ba trường này là nullable, client cũ không gửi thì giữ nguyên giá trị.
- Xác thực email bằng mã 6 số: database chỉ lưu hash, mã hết hạn sau 15 phút, so sánh bằng `FixedTimeEquals`. Mã chỉ được trả về giao diện ở môi trường Development.

**Kiểm thử:** `scripts/e2e-sprint4-test.ps1`.

---

## 9. Frontend — các thành phần dùng chung

| File | Vai trò |
|---|---|
| `components/Shell.jsx` | Khung trang: sidebar, breadcrumb, chuông thông báo, menu tài khoản |
| `components/SessionProvider.jsx` | Ngữ cảnh người dùng hiện tại (`useSession`) |
| `components/ToastProvider.jsx` | Thông báo nhanh (`push(message, 'ok' \| 'err' \| 'warn')`) |
| `components/Icon.jsx` và `Sprite.mjs` | Bộ icon Phosphor dạng sprite SVG (`<Icon name="bell" />`) |
| `components/CommandPalette.jsx` | Tìm nhanh trang và dự án (Ctrl+K) |
| `components/AnnouncementBar.jsx` | Banner thông báo hệ thống |
| `components/AdminShell.jsx`, `AdminBits.jsx` | Khung khu quản trị `/quan-tri` |
| `lib/api.mjs` | Gọi API, CSRF, `ApiError` |
| `lib/constants.mjs`, `lib/ui.mjs` | Nhãn trạng thái, định dạng ngày, avatar chữ cái, thời gian tương đối |
| `app/*.css` | `design.css` (token và thành phần), `theme.css`, `shell.css`, `screens.css`, `sprint.css` (Sprint 3–4) |

---

## 10. Chạy dự án trên máy

1. **Database:** chạy theo thứ tự `001 → 002 → (003 seed) → 004 → 005` bằng psql (mật khẩu tự nhập, xem `database/README.md`). Ví dụ:
   ```powershell
   & 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -h 127.0.0.1 -p 5432 -U postgres -d quanlyduan_dev -v ON_ERROR_STOP=1 -f .\database\005_sprint4.sql
   ```
   Nếu backend dùng role `qlda_app`: `GRANT SELECT, INSERT, UPDATE, DELETE ON reminder_deliveries TO qlda_app;`
2. **Backend** (.NET SDK 10, xem `global.json`): `cd backend` rồi chạy `dotnet run` (profile `http`, cổng 5052, Development). Chuỗi kết nối lấy từ User Secrets `quanlyduan-api`.
3. **Frontend:** `cd frontend`, chạy `npm install`, rồi `npm run dev` (127.0.0.1:3000).
4. **Kiểm thử API:** khi backend đang chạy, lần lượt chạy:
   ```powershell
   .\scripts\e2e-api-test.ps1
   ```
   ```powershell
   .\scripts\e2e-sprint2-test.ps1
   ```
   ```powershell
   .\scripts\e2e-sprint3-test.ps1
   ```
   ```powershell
   .\scripts\e2e-sprint4-test.ps1
   ```
   Mỗi script tự tạo tài khoản và dự án mới theo timestamp, in `PASS`/`FAIL`, và trả mã thoát 1 nếu có lỗi.

---

## 11. Câu hỏi thường gặp khi bảo vệ

**Làm sao chống CSRF?** Dùng cookie phiên `HttpOnly`, kết hợp CSRF token kiểu double-submit: cookie đọc được gửi lại qua header `X-CSRF-Token`, server so với hash lưu trong phiên. Ngoài ra server kiểm tra `Origin` cho mọi request ghi.

**Vì sao người ngoài dự án nhận 404 chứ không phải 403?** Để không tiết lộ dự án hoặc tài nguyên có tồn tại (`RequireProjectMemberAsync`).

**Hai người cùng sửa một task thì sao?** Mỗi task có cột `version`. Lệnh UPDATE có điều kiện theo `version`, người lưu sau nhận `409 VERSION_CONFLICT` và phải tải lại.

**Nhắc việc có bị gửi trùng không?** Không. Mỗi lượt nhắc có khoá duy nhất trong `reminder_deliveries`. Dù quét nhiều lần hay chạy nhiều tiến trình, cơ sở dữ liệu vẫn chặn bản ghi thứ hai.

**Tải tệp độc hại lên thì sao?** Chỉ nhận đuôi trong whitelist, nội dung phải khớp chữ ký của đuôi, MIME do server đặt. Khi trả tệp có `nosniff` và `CSP sandbox`, loại không phải ảnh hoặc PDF luôn bị buộc tải về. Tên lưu trên đĩa là GUID và có chặn path traversal.

**Mật khẩu lưu thế nào?** Băm PBKDF2 qua `PasswordHasher` của ASP.NET Identity. Token phiên, CSRF, lời mời và mã email chỉ lưu bản hash SHA-256.

**Giờ hiển thị có đúng giờ Việt Nam không?** DB lưu UTC (`timestamptz`). Frontend và nội dung thông báo quy đổi sang `Asia/Ho_Chi_Minh`.
