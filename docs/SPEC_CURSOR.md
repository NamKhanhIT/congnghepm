# Đặc tả triển khai Hệ thống quản lý dự án

Tài liệu bàn giao cho Cursor. Mục tiêu là tạo bản demo quản lý dự án trong 4 tuần cho nhóm 3 người. Đọc toàn bộ tài liệu và `database/001_init.sql` trước khi viết code. Bản hiện tại mới có khung Next.js và ASP.NET Core Web API cùng endpoint `/api/health`; không coi tính năng được mô tả là đã hoàn thành.

## 1. Nguyên tắc viết code

- Viết code cơ bản, dễ đọc, tên rõ ràng; ưu tiên cách làm trực tiếp của ASP.NET Core, EF Core và Next.js.
- Một controller cho một nhóm API. Controller kiểm tra đầu vào và gọi service; service xử lý nghiệp vụ; DbContext truy cập PostgreSQL. Chỉ tách service khi có nghiệp vụ cần chia sẻ hoặc controller khó đọc.
- Không dựng Clean Architecture nhiều project, generic repository, unit of work riêng, CQRS, mediator hay thư viện mới cho nhu cầu chưa có.
- Sử dụng async/await, LINQ/EF có tham số, validation rõ ràng và phân trang hợp lý. Không truy vấn SQL ghép từ đầu vào.
- Chỉ comment ngắn khi logic khó tự giải thích; không viết comment dài hoặc lặp lại tên hàm. Đặt tên nhất quán tiếng Anh trong code, nội dung giao diện tiếng Việt.
- Không tự ý thay thiết kế đã được người dùng duyệt; nếu chưa có thiết kế chốt, làm giao diện tối giản để sử dụng, không tự tạo dữ liệu thành công giả.
- Không commit secret, file `.env` thật, dữ liệu thử riêng hoặc thông tin tài khoản; cấu hình qua biến môi trường hoặc user secrets. Không in giá trị bí mật vào log.
- Làm lần lượt các phần theo thứ tự ở mục 11. Mỗi phần có thể chạy và được kiểm tra trước khi làm phần tiếp theo.

## 2. Phạm vi và vai trò

Ứng dụng quản lý dự án giống bảng công việc, cho phép người dùng tạo workspace, dự án, task, Sprint và tự ghi nhận hoạt động push GitHub. Một dự án theo dõi tối đa một repository trong MVP.

- **Workspace owner:** tạo workspace, thêm thành viên đã có tài khoản, tạo dự án trong workspace.
- **Project manager:** quản lý thành viên dự án, Sprint và kết nối GitHub; tạo, sửa, phân công và nghiệm thu task trong dự án.
- **Project member:** xem dữ liệu dự án được tham gia; tạo/sửa task, cập nhật trạng thái theo quyền ở mục 5.
- Người ngoài dự án không đọc hoặc sửa được tài nguyên dự án. Các quyền phải được kiểm tra ở backend trên từng yêu cầu.

Giới hạn MVP: không làm đồng bộ GitHub Issues, theo dõi PR/CI, nhiều repo mỗi dự án, tự động hóa tùy chỉnh, realtime, dashboard nâng cao, tải tệp vào ứng dụng hoặc mời qua email. Ảnh minh chứng đồ án nạp vào Trello.

## 3. Cấu trúc thư mục

```text
frontend/
  app/                    # Trang Next.js
  components/             # Thành phần dùng chung
  lib/                    # Gọi API và hàm hỗ trợ
  public/                 # Ảnh tĩnh
backend/
  Controllers/            # Auth, Workspaces, Projects, Tasks, Sprints, GitHub
  Models/                 # Entity EF Core
  Data/                   # AppDbContext và mapping
  Services/               # Các nghiệp vụ thực sự cần tách
  DTOs/                   # Request và response
  Migrations/             # Chỉ dùng sau khi thống nhất baseline schema
database/
  001_init.sql            # Schema PostgreSQL ban đầu, nguồn chuẩn hiện tại
docs/
  SPEC_CURSOR.md          # Tài liệu này
  GIT_WORKFLOW.md         # Quy trình Git
```

Không sửa trực tiếp project `E:/Jobs/ApplicationForWorkspaceUBND`. Có thể tham khảo thiết kế và cách xử lý task ở đó, nhưng chuyển từng chức năng phù hợp sang project mới và kiểm tra lại quyền, dữ liệu, hợp đồng. Không sao chép file cấu hình, cơ sở dữ liệu, tài khoản hoặc secrets.

## 4. Cơ sở dữ liệu

PostgreSQL; dùng Npgsql EF Core tương thích EF Core 10 và .NET 10. `database/001_init.sql` là nguồn chuẩn cho schema ban đầu. Không chạy lại file trên database đã có các bảng; không dùng `EnsureCreated`, `EnsureDeleted`, `Migrate` tự động khi khởi động, seed tự động hoặc reset database. Khi muốn chuyển hẳn sang EF Migrations, tạo baseline có kiểm tra tương ứng schema hiện hữu trước khi sinh migration thay đổi; không chạy migration khởi tạo lần hai lên các bảng đã có.

Các bảng chính:

- `users`, `sessions`: tài khoản và phiên; chỉ lưu hash mật khẩu, hash session token và CSRF token.
- `workspaces`, `workspace_members`: workspace và người thuộc workspace.
- `projects`, `project_members`: dự án, mã dự án và vai trò manager/member. Khóa ngoại bắt buộc thành viên dự án phải thuộc workspace tương ứng.
- `sprints`: tên, mục tiêu, ngày và trạng thái. Mỗi dự án tối đa một Sprint đang active.
- `tasks`: số task duy nhất trong dự án, người nhận, trạng thái, ưu tiên, hạn chót, Sprint và version. Khóa ngoại yêu cầu người nhận thuộc dự án và Sprint cùng dự án.
- `task_status_history`: ai đổi trạng thái, trạng thái trước/sau, thời gian.
- `github_repositories`, `github_deliveries`, `github_commits`, `github_pushes`, `task_commits`: repo đã kết nối, delivery đã xử lý, metadata commit, sự kiện push và quan hệ task/commit cùng dự án.

Không lưu source code, GitHub token, webhook secret, cookie hoặc raw payload trong các bảng trên. Một GitHub repository ID chỉ được liên kết một project trong MVP để tránh nhầm phạm vi. `github_pushes` lưu branch và sự kiện forced/deleted; `github_commits` lưu commit duy nhất theo repo/SHA. Không giả định commit cũ vẫn thuộc nhánh sau force-push.

Thời gian: lưu timestamp dạng `timestamptz` UTC, hiển thị giờ Việt Nam ở UI; ngày Sprint dùng `date`. `created_at` do DB đặt, `updated_at` do ứng dụng cập nhật khi sửa. Cập nhật task dùng `version` để phát hiện ghi đè: update có điều kiện theo version rồi tăng một; xung đột trả 409.

Sinh mã task: trong transaction, tăng `projects.next_task_number` bằng một lệnh atomic `UPDATE ... RETURNING`, rồi tạo task với số nhận được. Mã hiển thị `<project.code>-<number>`; mã không đổi sau khi tạo. Không dùng `MAX(number)+1`.

Không xóa vật lý tài khoản, workspace, dự án, Sprint hoặc task trong MVP khi còn quan hệ liên quan. Không tự dùng cascade delete để giải quyết lỗi khóa ngoại. Chưa làm chức năng xóa thành viên dự án đã có task được giao; trả lỗi giải thích cần chuyển việc trước. Đảm bảo còn ít nhất một owner của workspace và một manager cho dự án.

## 5. Nghiệp vụ và tiêu chí nghiệm thu

### US-01: Đăng nhập và phiên
Đăng ký tài khoản bằng email, tên và mật khẩu; email duy nhất không phân biệt hoa/thường. Hash mật khẩu bằng ASP.NET Core PasswordHasher, không tự viết thuật toán hash. Không tạo tài khoản mặc định có mật khẩu cứng. Đăng nhập tạo token ngẫu nhiên đủ mạnh, lưu SHA-256 token trong `sessions`, gửi token bằng cookie HttpOnly, SameSite phù hợp; bật Secure khi HTTPS. Phiên hết hạn hoặc thu hồi phải bị từ chối ở backend. CSRF token riêng được tạo ngẫu nhiên, lưu hash trong session và gửi bằng cookie cùng origin cho JavaScript đọc; client gửi token trong header với request ghi, backend so sánh hash. Cookie CSRF tồn tại cùng phiên để tải lại trang và nhiều tab không làm mất token. Kiểm tra Origin của các yêu cầu ghi từ trình duyệt, kể cả đăng nhập/đăng ký. Đăng xuất thu hồi phiên hiện tại và xóa cả hai cookie. Giới hạn thử đăng nhập sai theo chính sách rõ ràng; không công khai tài khoản tồn tại hay không.

### US-02 và US-03: Workspace, dự án, thành viên
Người dùng đã đăng nhập tạo workspace và đồng thời trở thành owner trong transaction. Owner thêm user đã đăng ký theo email; không gửi email hay tự tạo tài khoản thay. Owner tạo project, đồng thời thêm mình làm manager. Manager chỉ thêm thành viên đã thuộc workspace vào project, tránh trùng. Hai vai trò project là manager/member. Không để owner workspace mặc nhiên xem dữ liệu project chưa được tham gia; owner cần được gán membership.

### US-04 đến US-06: Task
Task có mã ổn định, tiêu đề bắt buộc, mô tả, ưu tiên low/medium/high, người phụ trách tùy chọn, hạn chót tùy chọn và trạng thái `todo`, `doing`, `review`, `done`. Người được giao phải là thành viên cùng project. Thành viên project được tạo/sửa task; manager được phân công, đổi ưu tiên/hạn và xác nhận hoàn thành. Backend kiểm tra quyền với dữ liệu thật, không tin userId từ client.

Luồng: `todo -> doing -> review -> done`. Chỉ manager xác nhận `review -> done`. Manager có thể trả `review -> doing`; không mở lại `done` trong MVP. Mỗi thay đổi trạng thái và lịch sử phải được lưu trong cùng transaction. Nếu version cũ, trả 409 và yêu cầu tải lại. Nếu mất kết nối khi ghi, UI báo chưa rõ kết quả và tải lại trước khi gửi lại; không tự retry tạo task.

Danh sách task cho lọc theo trạng thái, người nhận, Sprint và phân trang. Người dùng thấy việc quá hạn bằng nhãn chữ, không chỉ màu. Giao diện có loading, empty, error, retry cho thao tác đọc.

### US-07: Sprint
Manager tạo Sprint với tên, mục tiêu, ngày bắt đầu/kết thúc hợp lệ và trạng thái planned. Manager gán task cùng dự án vào Sprint; task chưa chọn vẫn trong backlog. Bắt đầu planned -> active, chỉ một Sprint active/project. Kết thúc active -> completed, giữ danh sách task và lịch sử; task chưa hoàn thành không tự đánh done hoặc tự chuyển Sprint sau. Manager chọn lại khi lập Sprint tiếp. Sprint completed không đổi danh sách task trong MVP; tạo Sprint mới nếu cần.

### US-08: Giao diện
Dùng Next.js/React App Router trong `frontend/`. Màn hình tối thiểu: đăng nhập/đăng ký, danh sách workspace/dự án, bảng task, chi tiết task, trang Sprint và kết nối GitHub. Giao diện đồng nhất, tiếng Việt, thao tác chính rõ; dùng được trên điện thoại và desktop. Không tạo mock fallback khi API lỗi. Không làm kéo thả cho tới khi thao tác chọn trạng thái chạy ổn.

### US-09 đến US-11: GitHub
Manager liên kết một repository thông qua GitHub App và installation được cấp quyền; backend kiểm tra installation/repository qua GitHub, không tin ID do client gửi. Khóa riêng của app và webhook secret chỉ nằm ở cấu hình phía server, không vào frontend/log/DB. Chỉ nhận repo đã kết nối và đúng installation.

Webhook push: nhận raw body; kiểm tra HMAC SHA-256 `X-Hub-Signature-256` bằng so sánh an toàn trước khi parse/ghi, kiểm tra loại sự kiện, giới hạn kích thước. Từ payload hợp lệ lấy delivery ID, repo, branch, before/after, forced/deleted và commit metadata. Lưu delivery, push, commit và liên kết task trong một transaction; ràng buộc duy nhất ngăn xử lý trùng. Trả thành công sau commit transaction; lỗi trả trạng thái thất bại, ghi log an toàn và cho phép gửi lại delivery từ GitHub. Xử lý race dựa trên unique constraint, không dựa vào kiểm tra trước duy nhất.

Đọc mã task từ commit message theo mẫu `DA-123`, chỉ đối chiếu project gắn repository. Tạo `task_commits` trong cùng project. Không có mã hợp lệ thì vẫn lưu commit trong danh sách chưa liên kết; manager gắn thủ công qua API. Trên task hiển thị SHA rút gọn, message, tác giả GitHub, thời gian và link GitHub. Không tự xem tác giả GitHub là user ứng dụng; không tự chuyển task Done khi push/merge. Nếu webhook không chứa đủ commit, báo đồng bộ chưa đầy đủ, không giả vờ thành công. Không xóa lịch sử khi branch bị xóa hoặc force-push.

### US-12: Bàn giao
Chạy lại luồng đăng nhập -> workspace -> project -> task -> Sprint -> push thật -> lịch sử task. Có hướng dẫn chạy, kết quả kiểm thử, phiên bản và ảnh; ghi rõ hạn chế chưa làm. Sao lưu dữ liệu thử và xác nhận khôi phục trong database thử riêng.

## 6. API đề xuất

Tất cả response JSON. Trường hợp thành công dùng HTTP 200/201/204 phù hợp; lỗi dùng cấu trúc `{"code":"...","message":"..."}` không chứa stack trace. 401 chưa đăng nhập/hết phiên; 403 thiếu quyền; 404 tài nguyên không thuộc phạm vi; 400 dữ liệu sai; 409 xung đột/trùng/trạng thái không hợp lệ. Payload chỉ trả dữ liệu được phép xem.

- `POST /api/auth/register`: `{email,fullName,password}`; tạo user, không trả password hash.
- `POST /api/auth/login`: `{email,password}`; tạo session cookie và trả user + CSRF token.
- `GET /api/auth/me`: trả user hiện tại; frontend đọc CSRF cookie đã cấp. `POST /api/auth/logout`: thu hồi session; yêu cầu CSRF.
- `GET /api/workspaces`, `POST /api/workspaces` `{name}`; `POST /api/workspaces/{id}/members` `{email}`.
- `GET /api/workspaces/{id}/projects`, `POST /api/workspaces/{id}/projects` `{code,name,description}`.
- `GET /api/projects/{id}`, `PATCH /api/projects/{id}` `{name,description}`, `GET /api/projects/{id}/members`, `POST /api/projects/{id}/members` `{userId,role}`.
- `GET /api/projects/{id}/tasks?status=&assigneeId=&sprintId=&page=1&pageSize=20`; giới hạn pageSize 1..100. `POST /api/projects/{id}/tasks` `{title,description,priority,assigneeId,dueAt}`.
- `GET /api/tasks/{id}`; `PATCH /api/tasks/{id}` `{title,description,priority,assigneeId,dueAt,version}`; `POST /api/tasks/{id}/status` `{status,version}`; `GET /api/tasks/{id}/history`.
- `GET /api/projects/{id}/sprints`, `POST /api/projects/{id}/sprints` `{name,goal,startDate,endDate}`; `POST /api/sprints/{id}/start`, `POST /api/sprints/{id}/complete`; `PUT /api/tasks/{id}/sprint` `{sprintId,version}`.
- `GET /api/projects/{id}/github`, `POST /api/projects/{id}/github` `{installationId,repositoryId}` sau xác minh GitHub, `DELETE /api/projects/{id}/github` ngắt kết nối giữ lịch sử.
- `POST /api/webhooks/github`: endpoint nhận GitHub, không dùng session cookie; bắt buộc xác minh chữ ký. `GET /api/projects/{id}/github/commits?unlinked=true&page=1`; `GET /api/tasks/{id}/commits`; `POST /api/tasks/{id}/commits` `{commitId}`.

Xác nhận hợp đồng request/response bằng DTO cụ thể trước khi nối frontend. Không đổi `GET /api/health` hiện có. URL trả về GitHub phải kiểm tra là HTTPS và thuộc miền GitHub cho phép.

## 7. Xử lý dữ liệu và vận hành

- Cấu hình `ConnectionStrings__Default` qua môi trường/user secrets; tuyệt đối không viết chuỗi chứa mật khẩu vào repository hoặc ví dụ. Phân biệt database phát triển, thử nghiệm và dữ liệu thật.
- Đăng nhập qua frontend dùng same-origin `/api` rewrite như cấu hình hiện tại; xác minh cookie/CSRF, proxy và HTTPS khi triển khai. Không mở CORS tùy ý.
- Request ghi có timeout: hiển thị kết quả chưa xác định và tải lại dữ liệu. Không tự lặp tạo task hoặc ghi trạng thái.
- Lỗi DB, webhook, GitHub API được log mã lỗi/ID cần thiết, không log secrets hoặc payload riêng. Luôn trả lỗi thật, không dùng dữ liệu mẫu khi mất kết nối.
- Bản sao lưu thực hiện từ database thử, xác minh khôi phục trên database thử khác; không reset hoặc seed database thật.

## 8. Bảng dữ liệu ban đầu cho UI

Không tạo seed tài khoản tự động. Khi phát triển, người dùng tự đăng ký và tạo workspace/project. Trong màn hình rỗng, hướng dẫn rõ thao tác tạo đầu tiên. Không hardcode email, userId, workspaceId, projectId hoặc token vào source production.

## 9. Danh sách kiểm thử nghiệm thu

Thực hiện trên database thử riêng; không dùng `quanlyduan_dev` hoặc dữ liệu thật cho test phá hủy.

1. Tạo tài khoản, đăng nhập đúng/sai, logout, hết phiên và CSRF sai.
2. Hai người dùng: người ngoài project không xem/sửa project, task, Sprint hoặc commit dù biết ID.
3. Tạo workspace/project và thêm thành viên đúng phạm vi; không thêm trùng hoặc người ngoài workspace.
4. Hai yêu cầu tạo task đồng thời cùng project có số khác nhau; lỗi tạo không để dữ liệu nửa chừng.
5. Sửa task cùng version: một thành công, một 409; thay đổi trạng thái và history cùng tồn tại hoặc cùng rollback.
6. Không gán user ngoài project hoặc Sprint của project khác; member không tự xác nhận Done.
7. Hai yêu cầu bắt đầu Sprint đồng thời: tối đa một Sprint active. Kết thúc Sprint giữ task chưa hoàn thành.
8. Webhook chữ ký sai/thiếu bị từ chối trước khi ghi; repo/installation khác bị từ chối.
9. Gửi lặp cùng delivery đồng thời chỉ xử lý một lần; delivery khác chứa cùng SHA không tạo commit trùng. Thử thiếu mã, mã sai, task project khác và gắn thủ công.
10. Push thật trên repo thử: đối chiếu SHA với GitHub và task; kiểm tra branch, force-push/xóa branch, xử lý payload chưa đầy đủ. Push không làm task Done.
11. Kiểm tra giao diện 360/390/430px và desktop, văn bản dài, loading/empty/error, hết phiên và lỗi mạng.
12. Sao lưu/khôi phục database thử; ghi kết quả, phiên bản và ảnh minh chứng. Không tuyên bố hoàn thành khi chưa kiểm tra.

## 10. Lịch 4 Sprint dự kiến

- **Sprint 1:** mô hình EF/DB, đăng ký/đăng nhập, workspace, project, thành viên, tạo task, UI cơ bản. Demo tạo project và task; kiểm tra người ngoài không truy cập.
- **Sprint 2:** phân công, trạng thái/history, lọc và Sprint. Demo chọn task vào Sprint, cập nhật và kết thúc Sprint còn việc dở.
- **Sprint 3:** GitHub App, webhook hợp lệ/chống trùng, ghi metadata và liên kết task. Demo push thật, đối chiếu SHA, thử delivery lặp.
- **Sprint 4:** sửa lỗi, kiểm thử đầu cuối, hướng dẫn, ảnh, backup/restore thử và demo bàn giao.

Nhóm trưởng phụ trách code lõi, API, GitHub và ghép hệ thống. TV1 phụ trách giao diện/hướng dẫn; TV2 chuẩn bị dữ liệu thử, chạy kịch bản và ghi lỗi. Ngày thực tế, tài khoản và năng lực phải được nhóm chốt lại; ước lượng Sprint không chứng minh đã triển khai.

## 11. Thứ tự Cursor thực hiện

1. Đọc schema và codebase hiện tại, kiểm tra database phát triển đã áp dụng schema chưa; nếu chưa, dừng thao tác ghi DB và hướng dẫn người dùng cấu hình xác thực, không xin mật khẩu trong chat.
2. Thêm Npgsql EF Core 10, EF tools cùng phiên bản chính; tạo entity/DbContext map đúng tên cột, khóa, index và ràng buộc trong SQL. Chạy kiểm tra mapping trên database thử riêng; không tạo schema thứ hai.
3. Làm Auth + CSRF + phiên; kiểm tra 401/403/CSRF và không lộ hash.
4. Làm workspace/project/membership và kiểm tra cách ly dữ liệu.
5. Làm task + history + concurrency + phân trang; làm giao diện tương ứng.
6. Làm Sprint và kiểm tra trạng thái/đồng thời.
7. Làm GitHub App và webhook theo mục 5, kiểm tra chữ ký và chống trùng bằng test và push thật.
8. Hoàn thiện UI, kiểm thử đầu cuối, ghi lại các phần chưa xác minh và bàn giao.

Mỗi bước: đọc code trước, sửa tối thiểu, build/test phù hợp, ghi bằng chứng. Không commit/push/deploy hay thay đổi PostgreSQL thật ngoài phạm vi được yêu cầu. Không coi bộ test chạy qua là bằng chứng demo GitHub thật hoặc kiểm tra trên thiết bị.

## 12. Kết quả cần báo sau mỗi bước

- File đã thay đổi và chức năng hoàn thành.
- Kết quả build/test, database thử đã dùng và các giới hạn.
- Việc còn thiếu hoặc cần người dùng quyết định; không đánh dấu đạt khi chỉ có mock hoặc ảnh mẫu.

Tài liệu tham khảo: [GitHub kiểm tra webhook](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries), [GitHub webhook best practices](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks), [Npgsql EF Core](https://www.npgsql.org/efcore/).
