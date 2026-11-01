# Cơ sở dữ liệu PostgreSQL

Schema của bản MVP nằm trong `001_init.sql`. File tạo 14 bảng trong một transaction và không có dữ liệu mẫu. Không chạy lại trên database đã có các bảng; file không xóa database hoặc dữ liệu.

## Trạng thái máy hiện tại

- PostgreSQL 18 đang chạy trên máy.
- Database phát triển `quanlyduan_dev` đã có đủ **14 bảng** (đã kiểm tra).
- Backend dùng EF Core 10 + Npgsql, đọc chuỗi kết nối từ User Secrets `quanlyduan-api`.
- File `001_init.sql` vẫn là nguồn chuẩn của schema; backend **không** dùng `EnsureCreated`/`Migrate` để tạo bảng.

## Áp dụng schema vào database mới

Trong pgAdmin, kết nối PostgreSQL bằng tài khoản của bạn, chọn đúng database `quanlyduan_dev`, mở Query Tool, mở file `001_init.sql` trong thư mục này và chạy một lần. Sau đó làm mới mục Schemas → public → Tables và xác nhận có 14 bảng. Nếu báo lỗi, giữ nguyên thông báo và dừng lại để kiểm tra; không chạy lại tùy tiện.

Hoặc trong PowerShell, nhập mật khẩu trực tiếp khi `psql` yêu cầu, không gửi mật khẩu vào chat:

```powershell
& 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -h 127.0.0.1 -p 5432 -U postgres -d quanlyduan_dev -v ON_ERROR_STOP=1 -f .\database\001_init.sql
```

Chạy lệnh từ thư mục gốc dự án. Tạo riêng database thử nghiệm cho các bài kiểm thử có ghi/xóa dữ liệu. Không đưa chuỗi kết nối có mật khẩu vào Git.

### Kiểm tra nhanh số bảng (không hỏi mật khẩu)

Nếu `psql` bị treo vì chờ nhập mật khẩu, dùng cờ `-w` để không hỏi:

```powershell
& 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -h 127.0.0.1 -p 5432 -U postgres -d quanlyduan_dev -w -tAc "select count(*) from information_schema.tables where table_schema='public';"
```

Kết quả mong đợi: `14`.

## Role ứng dụng

Backend không chạy bằng superuser. Cần role riêng `qlda_app` và các grant trên bảng/sequence (xem mục "Chạy trên máy" trong `README.md` ở thư mục gốc). Nếu báo `permission denied for table ...`, đó là do thiếu grant — cấp lại rồi thử, không cần tạo lại bảng.

## Quản lý thay đổi schema

File SQL ban đầu là nguồn chuẩn hiện tại. Chưa tạo EF Core Migration. Khi chuyển sang migrations, cần baseline cẩn thận để không tạo lại các bảng hiện có. Xem mục 4 và 11 trong đặc tả (`SPEC_CURSOR.md`).

Lưu ý khi đổi schema: `Data/AppDbContext.cs` ánh xạ tên cột theo convention `snake_case` (PascalCase → snake_case). Cột mới phải viết theo convention đó, nếu không EF sẽ sinh truy vấn sai tên cột.
