# backend-basic – bản backend rút gọn

Thư mục này là bản backend viết lại cho thật đơn giản để mình học và giải thích khi vấn đáp.
Nó **dùng chung database `quanlyduan_dev`** với backend thật (thư mục `backend/`), chỉ khác là:

- Không có đăng nhập: người đang dùng được lấy từ header `X-User-Id` (backend thật dùng cookie phiên sau khi đăng nhập).
- Không có tầng service: Controller gọi thẳng `BasicDbContext`, mọi truy vấn đều viết bằng LINQ (EF Core).
- Bỏ bớt mấy phần phức tạp (minh chứng file, webhook GitHub, tiến trình nhắc việc chạy nền).

## Cấu trúc

```
backend-basic/
├── Program.cs              # đăng ký DbContext, HttpClient, đọc header X-User-Id
├── appsettings.json        # chuỗi kết nối PostgreSQL, cổng 5060
├── Data/BasicDbContext.cs  # mỗi DbSet = 1 bảng, khai báo khoá chính nhiều cột
├── Models/                 # class ánh xạ bảng ([Table], [Column])
├── Dtos/Requests.cs        # dữ liệu client gửi lên
├── Controllers/            # các API
└── requests.http           # gọi thử API ngay trong VS Code / Visual Studio
```

## Cách chạy

1. Cài .NET 10 SDK, PostgreSQL đã có database `quanlyduan_dev` (chạy các file trong `database/`).
2. Sửa chuỗi kết nối trong `appsettings.json` cho đúng mật khẩu máy mình:
   `Host=127.0.0.1;Port=5432;Database=quanlyduan_dev;Username=postgres;Password=...`
3. Chạy:

```
cd backend-basic
dotnet run
```

API chạy ở `http://localhost:5060`. Mở `requests.http` rồi bấm "Send Request" để thử.

Tài khoản demo (id dùng cho header `X-User-Id`):

| Người | Email | Id |
|---|---|---|
| Nam Khánh (trưởng dự án) | namkhanh@cnpm.vn | 11111111-1111-4111-8111-111111111111 |
| Sỹ Mao | symao@cnpm.vn | 22222222-2222-4222-8222-222222222222 |
| Hữu Quyền | huuquyen@cnpm.vn | 33333333-3333-4333-8333-333333333333 |

## Danh sách API

| Nhóm | Method + đường dẫn | Việc làm |
|---|---|---|
| Dự án | GET /api/projects | Dự án mình tham gia |
| | GET /api/projects/{id} | Chi tiết + thành viên |
| | POST /api/projects | Tạo dự án, mình thành trưởng dự án |
| | PUT /api/projects/{id} | Đổi tên, mô tả |
| | DELETE /api/projects/{id} | Xoá (chỉ khi hết công việc) |
| Công việc | GET /api/projects/{projectId}/tasks?status= | Danh sách, lọc trạng thái |
| | GET /api/tasks/{id} | Chi tiết |
| | POST /api/projects/{projectId}/tasks | Tạo việc (số = lớn nhất + 1) |
| | PUT /api/tasks/{id} | Sửa tiêu đề, ưu tiên, người làm, hạn |
| | DELETE /api/tasks/{id} | Xoá việc + lịch sử, nhắc việc |
| Kanban | GET /api/projects/{projectId}/kanban?sprintId= | 4 cột todo/doing/review/done |
| | PUT /api/tasks/{id}/move | Kéo thẻ sang cột khác |
| Sprint | GET/POST /api/projects/{projectId}/sprints | Danh sách / tạo |
| | PUT, DELETE /api/sprints/{id} | Sửa / xoá (chỉ sprint planned) |
| | POST /api/sprints/{id}/start, /complete | Bắt đầu / kết thúc sprint |
| | PUT /api/tasks/{id}/sprint | Gán việc vào sprint hoặc về backlog |
| Lời mời | POST /api/projects/{projectId}/invitations | Mời theo email |
| | GET /api/invitations/mine | Lời mời gửi cho mình |
| | POST /api/invitations/{id}/accept, /decline | Chấp nhận / từ chối |
| Nhắc việc | GET, PUT /api/tasks/{taskId}/reminder | Xem / bật tắt nhắc việc |
| | GET /api/reminders/due | Việc sắp đến hạn (24h) hoặc quá hạn |
| GitHub | POST, GET, DELETE /api/projects/{projectId}/github | Kết nối / xem / ngắt repo |
| | GET /api/projects/{projectId}/github/commits | 10 commit mới nhất + mã việc (CNPM-12) |

Lỗi luôn trả về dạng `{ "message": "..." }` bằng tiếng Việt.

## Gọi thử bằng PowerShell / curl

```powershell
# Danh sách dự án của Nam Khánh
curl.exe http://localhost:5060/api/projects -H "X-User-Id: 11111111-1111-4111-8111-111111111111"

# Bảng kanban dự án CNPM
curl.exe http://localhost:5060/api/projects/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/kanban -H "X-User-Id: 11111111-1111-4111-8111-111111111111"

# Tạo công việc
Invoke-RestMethod -Method Post http://localhost:5060/api/projects/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/tasks `
  -Headers @{ "X-User-Id" = "11111111-1111-4111-8111-111111111111" } `
  -ContentType "application/json" -Body '{"title":"Viết README","priority":"high"}'

# Kéo thẻ sang cột doing (thay {taskId})
curl.exe -X PUT http://localhost:5060/api/tasks/{taskId}/move -H "X-User-Id: 11111111-1111-4111-8111-111111111111" -H "Content-Type: application/json" -d "{\"status\":\"doing\"}"
```
