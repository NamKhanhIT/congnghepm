# Hệ thống quản lý dự án

Quản lý không gian làm việc, dự án, công việc (task), sprint, thành viên và tích hợp GitHub.

- `frontend/`: Next.js 16 (App Router) + React 19, giao diện tái sử dụng từ dự án Văn phòng thông minh.
- `backend/`: ASP.NET Core Web API (.NET 10) + EF Core 10 + Npgsql, dùng Controllers.
- `database/`: schema PostgreSQL (14 bảng) và hướng dẫn áp dụng.
- `scripts/`: bộ kiểm thử API tự động và công cụ chẩn đoán.

## Nhánh và quy trình Git

- `main`: bản ổn định, **không đẩy trực tiếp** — chỉ merge từ `develop` qua Pull Request có duyệt.
- `develop`: nhánh tích hợp, các dev đẩy vào đây.

Chi tiết cho dev mới (clone, commit, tạo PR, quy tắc bảo mật) xem [`GIT_WORKFLOW.md`](GIT_WORKFLOW.md).

## Chạy trên máy

Cần Node.js 20+ và .NET SDK 10. Mở hai terminal.

### 1. Cơ sở dữ liệu

PostgreSQL phải chạy và database `quanlyduan_dev` phải có schema. Xem `database/README.md`.

Tạo role ứng dụng và cấp quyền (chạy một lần, bằng superuser):

```sql
CREATE ROLE qlda_app LOGIN PASSWORD 'doi-mat-khau-cua-ban';
GRANT USAGE ON SCHEMA public TO qlda_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qlda_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO qlda_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO qlda_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO qlda_app;
```

### 2. Backend

Chuỗi kết nối nằm trong User Secrets, không có trong mã nguồn:

```powershell
cd backend
dotnet user-secrets set "ConnectionStrings:Default" "Host=127.0.0.1;Port=5432;Database=quanlyduan_dev;Username=qlda_app;Password=..."
dotnet run
```

Backend chạy ở `http://localhost:5052`. Kiểm tra sống: `http://localhost:5052/api/health`; kiểm tra sẵn sàng kết nối database: `http://localhost:5052/api/health/ready`.

Nếu `dotnet --list-sdks` chưa có .NET 10, máy hiện tại có thể dùng SDK trong dự án Văn phòng thông minh:

```powershell
& 'E:/Jobs/ApplicationForWorkspaceUBND/backend-dotnet/.tools/dotnet/dotnet.exe' run
```

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Mở `http://127.0.0.1:3000`. Request `/api/...` được proxy qua `app/api/[...path]/route.js` tới backend. Nếu backend chạy ở địa chỉ khác, đặt biến `BACKEND_URL` trước `npm run dev` hoặc `npm run build`.

## Dữ liệu mẫu (demo)

Có sẵn một bộ dữ liệu mẫu đầy đủ để mở app lên là thấy ngay: 3 tài khoản, 1 không gian làm việc, 1 dự án, 4 sprint, 13 công việc ở nhiều trạng thái, ma trận phân quyền có ghi đè, thông báo, nhắc việc, lời mời và minh chứng.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\seed-demo-sql.ps1
```

Script đọc mật khẩu database từ User Secrets của backend nên không cần khai báo lại. Chạy lại nhiều lần vẫn an toàn (dữ liệu demo cũ bị thay thế).

Đăng nhập bằng một trong ba tài khoản, mật khẩu chung `Demo@2026!`:

| Email | Họ tên | Vai trò |
| --- | --- | --- |
| `namkhanh@cnpm.vn` | Nguyễn Nam Khánh | Trưởng dự án (chủ không gian) |
| `symao@cnpm.vn` | Nguyễn Sỹ Mao | Thành viên |
| `huuquyen@cnpm.vn` | Nguyễn Hữu Quyền | Thành viên |

Nếu bạn thấy `password authentication failed` khi dùng `psql` trực tiếp, đó là do tệp `pgpass.conf` của PostgreSQL ghi đè biến `PGPASSWORD`. Thêm `PGPASSWORDFILE=NUL` trước lệnh `psql`, hoặc dùng script trên.

## Kiểm thử

Bộ kiểm thử tự động gọi trực tiếp API backend (58 ca): đăng ký, đăng nhập, CSRF, kiểm tra Origin, không gian làm việc, dự án, đánh số task nguyên tử, chuyển trạng thái Kanban, vòng đời sprint, phân quyền thành viên, đăng xuất.

```powershell
# Backend phải đang chạy
powershell -ExecutionPolicy Bypass -File .\scripts\e2e-api-test.ps1
```

## Kiểm tra trước khi tạo PR

```powershell
dotnet restore .\backend\QuanLyDuAn.Api.csproj
dotnet build .\backend\QuanLyDuAn.Api.csproj --configuration Release --no-restore
Push-Location .\frontend
npm ci
npm run build
Pop-Location
```

CI tự động chạy các bước build backend và frontend trong `.github/workflows/ci.yml` cho `main`, `develop` và Pull Request.

## Bảo mật

- Phiên đăng nhập: cookie `qlda_session` HttpOnly.
- CSRF: cookie `qlda_csrf` đọc được từ JavaScript, gửi kèm qua header `X-CSRF-Token`; backend kiểm tra hash trong phiên.
- Mọi request ghi đều được kiểm tra Origin (so khớp host của request hoặc `App:PublicOrigins`).
- Webhook GitHub không dùng phiên nên bỏ qua kiểm tra CSRF.
- Không có secret nào trong mã nguồn; mật khẩu database nằm trong User Secrets.

## Cấu trúc backend

- `Controllers/`: nhận yêu cầu và trả kết quả API.
- `Models/`: đối tượng dữ liệu.
- `Data/AppDbContext.cs`: DbContext, ánh xạ tên cột `snake_case` theo convention PostgreSQL.
- `Services/`: nghiệp vụ (phiên, phân quyền, GitHub).
- `DTOs/`: dữ liệu API nhận vào và trả ra.
- `Middleware/SessionMiddleware.cs`: nạp phiên từ cookie vào `HttpContext.User`.
