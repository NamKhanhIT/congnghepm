# Hệ thống quản lý dự án

Quản lý không gian làm việc, dự án, công việc (task), sprint, thành viên và tích hợp GitHub.

- `frontend/`: Next.js 16 (App Router) + React 19, giao diện tái sử dụng từ dự án Văn phòng thông minh.
- `backend/`: ASP.NET Core Web API (.NET 10) + EF Core 10 + Npgsql, dùng Controllers.
- `database/`: schema PostgreSQL (14 bảng) và hướng dẫn áp dụng.
- `scripts/`: bộ kiểm thử API tự động và công cụ chẩn đoán.

## Nhánh và quy trình Git

- `main`: bản ổn định, **không đẩy trực tiếp** — chỉ merge từ `develop` qua Pull Request có duyệt.
- `develop`: nhánh tích hợp, các dev đẩy vào đây.

Chi tiết cho dev mới (clone, commit, tạo PR, quy tắc bảo mật) xem [`docs/GIT_WORKFLOW.md`](docs/GIT_WORKFLOW.md).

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

## Demo tích hợp GitHub (Sprint 5)

Commit có mã công việc trong message (ví dụ `CNPM-14: sửa nhắc việc`) tự gắn vào công việc `CNPM-14` của dự án có mã `CNPM`. Trạng thái công việc không tự đổi khi push.

1. Mở dự án → tab **GitHub** → nhập `owner/repo` hoặc URL repo. Repo private cần thêm Personal Access Token (quyền đọc nội dung).
2. **Không cần webhook:** push commit có mã công việc lên GitHub rồi bấm **Đồng bộ commit ngay** (kéo 30 commit mới nhất của nhánh đang chọn).
3. **Webhook tự động:** GitHub không gọi được `localhost`, nên cần một địa chỉ public, ví dụ tunnel `cloudflared` tới frontend:

```powershell
cloudflared tunnel --url http://localhost:3000
```

Đặt địa chỉ tunnel vừa nhận cho backend rồi khởi động lại backend để Payload URL hiển thị đúng:

```powershell
cd backend
dotnet user-secrets set "GitHub:PublicWebhookBaseUrl" "https://ten-tunnel.trycloudflare.com"
```

Trên GitHub: **Settings → Webhooks → Add webhook**, dán *Payload URL* và *Webhook Secret* từ tab GitHub, chọn Content type `application/json`, sự kiện **Just the push event**. GitHub gửi `ping` ngay, thấy dấu tích xanh là kết nối thành công. Proxy frontend chuyển tiếp nguyên header `X-Hub-Signature-256`, `X-GitHub-Event`, `X-GitHub-Delivery`; trỏ tunnel thẳng vào backend `http://localhost:5052` cũng được.

Giới hạn: tunnel `trycloudflare.com` đổi địa chỉ mỗi lần chạy, phải cập nhật lại `GitHub:PublicWebhookBaseUrl` và URL webhook trên GitHub.

## Quản trị hệ thống

Từ bản giao diện mới có thêm khu **Quản trị hệ thống** tại `/quan-tri` (sidebar riêng tông navy). Cần chạy `database/004_admin.sql` bằng superuser trước (xem `database/README.md`). Đăng nhập `admin@cnpm.vn` / `Demo@2026!`, vào mục "Quản trị hệ thống" ở chân thanh bên rồi nhập lại mật khẩu để mở chế độ quản trị (tự tắt sau 30 phút).

Các module: Tổng quan · Tài khoản (cấp tài khoản kèm mật khẩu tạm, nhập CSV, khoá/mở khoá, đặt lại mật khẩu, đăng xuất mọi thiết bị) · Không gian & dự án (chỉ siêu dữ liệu, chuyển quyền chủ) · Thông báo hệ thống (banner/chuông, có lịch) · Tình trạng hệ thống · Nhật ký kiểm toán · Bảo mật & đăng nhập.

Quản trị viên **không** mặc nhiên là thành viên dự án nào và API quản trị không trả về nội dung công việc.

## Giao diện

- Font: Be Vietnam Pro (UI, `@fontsource`), Newsreader (tiêu đề) và JetBrains Mono (mã công việc) qua `next/font/google` — cần mạng khi `npm run dev`/`build` lần đầu để tải và tự host.
- Biểu tượng: Phosphor Icons (MIT) nạp sẵn trong `components/Sprite.mjs`.
- Trang đăng nhập dùng hoạt ảnh Lottie `public/lottie/sprint-board.json`, phát bằng `lottie-web` 5.12.2 nạp từ cdnjs (chỉ trên màn hình ≥ 960px). Muốn đổi sang hoạt ảnh tải từ LottieFiles, đặt file `.json` vào `public/lottie/` và sửa `ANIMATION_SRC` trong `components/LoginLottie.jsx`.

## Kiểm thử

Bộ kiểm thử tự động gọi trực tiếp API backend (58 ca): đăng ký, đăng nhập, CSRF, kiểm tra Origin, không gian làm việc, dự án, đánh số task nguyên tử, chuyển trạng thái Kanban, vòng đời sprint, phân quyền thành viên, đăng xuất.

```powershell
# Backend phải đang chạy
powershell -ExecutionPolicy Bypass -File .\scripts\e2e-api-test.ps1
```

Kiểm thử theo Sprint: `e2e-sprint2-test.ps1`, `e2e-sprint3-test.ps1`, `e2e-sprint4-test.ps1`, `e2e-sprint5-test.ps1`. Script Sprint 4 cần backend chạy ở môi trường Development và `database/005_sprint4.sql`; script Sprint 5 cần chạy thêm `database/006_sprint5.sql` (chạy trước khi khởi động backend).

## Tài liệu

- [`docs/HUONG_DAN_CODE_SP1-4.md`](docs/HUONG_DAN_CODE_SP1-4.md) — giải thích kiến trúc và code Sprint 1–4.
- [`docs/HUONG_DAN_FRONTEND.md`](docs/HUONG_DAN_FRONTEND.md) — giải thích code frontend (trang, component, tiện ích, CSS).
- [`docs/sprint4/SPEC_SPRINT4.md`](docs/sprint4/SPEC_SPRINT4.md) — đặc tả Sprint 4 (nhắc việc, minh chứng, hồ sơ).
- [`docs/superpowers/specs/2026-11-29-sprint5-scrum-github-design.md`](docs/superpowers/specs/2026-11-29-sprint5-scrum-github-design.md) — thiết kế Sprint 5 (Scrum hoàn chỉnh, tích hợp GitHub, sửa lỗi thực tế).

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
