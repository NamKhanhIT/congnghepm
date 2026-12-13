# Đồ án CNPM: Hệ thống quản lý dự án (Nhóm 8)

Đây là đồ án môn Công nghệ phần mềm của nhóm 8. Tụi mình làm một web quản lý dự án theo kiểu Scrum: có không gian làm việc, dự án, công việc (task), bảng Kanban, sprint, backlog, phân quyền thành viên, lời mời, nhắc việc, minh chứng và kết nối GitHub.

Nhóm làm theo sprint, mỗi sprint một nhóm chức năng:

- Sprint 1: đăng ký, đăng nhập, không gian làm việc, dự án.
- Sprint 2: công việc, bảng Kanban, lịch sử trạng thái.
- Sprint 3: sprint, thành viên, phân quyền, lời mời, GitHub.
- Sprint 4: nhắc việc, hạn chót, minh chứng (file đính kèm), hồ sơ, trang quản trị.
- Sprint 5: story point, loại việc (user story / công việc / lỗi), sắp thứ tự backlog, sửa và xoá sprint, kết thúc sprint thì chuyển việc dở sang sprint sau, velocity, xoá công việc.

## Công nghệ

- Frontend: Next.js 16 + React 19 (thư mục `frontend/`).
- Backend: ASP.NET Core Web API .NET 10, EF Core 10, Npgsql (thư mục `backend/`).
- Database: PostgreSQL, 24 bảng, tạo bằng các file SQL trong `database/`.
- `backend-basic/`: bản backend viết lại thật đơn giản, chỉ CRUD bằng LINQ, để học và giải thích khi vấn đáp. Xem `backend-basic/README.md`.
- `scripts/`: script PowerShell nạp dữ liệu mẫu và chạy kiểm thử API.

Luồng chạy cơ bản: trình duyệt gọi `/api/...` trên Next.js, file `frontend/app/api/[...path]/route.js` chuyển tiếp sang backend ở cổng 5052, Controller xử lý, EF Core đọc ghi PostgreSQL rồi trả JSON về.

## Cài đặt và chạy trên máy

Cần cài: Node.js 20 trở lên, .NET SDK 10, PostgreSQL (bản 16 hay 18 đều chạy được).

### 1. Tạo database

Tạo database `quanlyduan_dev`, rồi chạy lần lượt các file trong `database/` bằng pgAdmin (Query Tool) hoặc psql:

```
001_init.sql       14 bảng gốc
002_sprint3.sql    sprint, phân quyền, lời mời, GitHub
003_seed_demo.sql  dữ liệu mẫu (3 tài khoản, 1 dự án, 4 sprint)
004_admin.sql      quản trị hệ thống, tài khoản admin
005_sprint4.sql    nhắc việc, hạn chót
006_sprint5.sql    story point, loại việc, thứ tự backlog, velocity
```

Ví dụ với psql (chạy ở thư mục gốc repo, đổi đường dẫn cho đúng bản PostgreSQL trên máy):

```powershell
$psql = 'C:/Program Files/PostgreSQL/18/bin/psql.exe'
& $psql -h 127.0.0.1 -U postgres -d quanlyduan_dev -v ON_ERROR_STOP=1 -f .\database\006_sprint5.sql
```

File 004, 005, 006 chạy lại nhiều lần cũng không sao. Muốn nạp lại dữ liệu mẫu thì chạy `scripts/seed-demo-sql.ps1`.

Backend không nên chạy bằng tài khoản postgres. Mình tạo role riêng `qlda_app` (chạy một lần bằng superuser):

```sql
CREATE ROLE qlda_app LOGIN PASSWORD 'doi-mat-khau-cua-ban';
GRANT USAGE ON SCHEMA public TO qlda_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qlda_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO qlda_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO qlda_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO qlda_app;
```

Xem bảng ở đâu: trong pgAdmin mở `quanlyduan_dev` > Schemas > public > Tables, chuột phải vào bảng chọn View/Edit Data.

### 2. Chạy backend

Chuỗi kết nối để trong User Secrets nên không bị đẩy lên GitHub:

```powershell
cd backend
dotnet user-secrets set "ConnectionStrings:Default" "Host=127.0.0.1;Port=5432;Database=quanlyduan_dev;Username=qlda_app;Password=..."
dotnet run
```

Backend chạy ở `http://localhost:5052`. Mở `http://localhost:5052/api/health` thấy trả về là được.

### 3. Chạy frontend

```powershell
cd frontend
npm install
npm run dev
```

Mở `http://127.0.0.1:3000`. Nếu backend chạy ở địa chỉ khác thì đặt biến `BACKEND_URL` trước khi chạy.

## Tài khoản demo

Mật khẩu chung: `Demo@2026!`

| Email | Họ tên | Vai trò |
| --- | --- | --- |
| `namkhanh@cnpm.vn` | Nguyễn Nam Khánh | Trưởng dự án |
| `symao@cnpm.vn` | Nguyễn Sỹ Mao | Thành viên |
| `huuquyen@cnpm.vn` | Nguyễn Hữu Quyền | Thành viên |
| `admin@cnpm.vn` | Quản trị hệ thống | Admin (trang `/quan-tri`) |

## Cấu trúc backend

- `Controllers/`: nhận request, kiểm tra quyền, trả kết quả.
- `Models/`: class ánh xạ với bảng trong database.
- `Data/AppDbContext.cs`: DbContext, tự đổi tên cột sang kiểu `snake_case` của PostgreSQL.
- `Services/`: phần nghiệp vụ dùng chung (phiên đăng nhập, phân quyền, GitHub, nhắc việc, lưu file).
- `DTOs/`: dữ liệu API nhận vào và trả ra.

Bảo mật: đăng nhập bằng cookie phiên `qlda_session` (HttpOnly), chống CSRF bằng cookie `qlda_csrf` gửi kèm header `X-CSRF-Token`, mọi request ghi đều kiểm tra Origin. Không để mật khẩu hay secret trong code.

## Làm việc với Git

- `main`: bản ổn định, chỉ merge từ `develop` qua Pull Request có người duyệt.
- `develop`: nhánh chung, mọi người đẩy code vào đây.
- Làm tính năng lớn thì tách nhánh riêng, ví dụ `sprint-5`, xong mới gộp vào `develop`.

Mỗi lần ngồi code:

```powershell
git checkout develop
git pull origin develop
git checkout -b ten-nhanh-moi
# sửa code rồi commit
git add .
git commit -m "feat(sprint-5): mo ta ngan"
git push -u origin ten-nhanh-moi
```

## Kiểm tra trước khi đẩy code

```powershell
dotnet build .\backend\QuanLyDuAn.Api.csproj
cd frontend
npm run build
```

Kiểm thử API (backend phải đang chạy): `scripts/e2e-api-test.ps1`, `e2e-sprint2-test.ps1`, `e2e-sprint3-test.ps1`, `e2e-sprint4-test.ps1`. GitHub Actions (`.github/workflows/ci.yml`) cũng tự build backend và frontend mỗi lần đẩy lên `main`, `develop` hoặc mở Pull Request.
