# Quy trình làm việc với Git

Repo: https://github.com/NamKhanhIT/congnghepm (private)

## Cấu trúc nhánh

| Nhánh | Mục đích | Ai được đẩy trực tiếp |
|---|---|---|
| `main` | Bản ổn định, chạy thật | **Không ai.** Chỉ merge từ `develop` qua Pull Request có duyệt |
| `develop` | Nhánh tích hợp, mọi thay đổi đều vào đây | **Có.** Các dev đẩy thẳng lên `develop` |
| `<tên-tính-năng>/<mô-tả>` | Nhánh cá nhân khi làm việc lâu hoặc nhiều người | Cá nhân |

Nhánh `main` đã bật branch protection: cần ít nhất **1 người duyệt** Pull Request và phải giải quyết hết comment mới được merge. Cấm force-push và xoá nhánh trên cả `main` lẫn `develop`.

## Lần đầu cho một dev mới

```bash
git clone https://github.com/NamKhanhIT/congnghepm.git
cd congnghepm
git checkout develop
npm --prefix frontend install
```

## Vòng lặp làm việc hằng ngày

```bash
# 1. Lấy code mới nhất từ develop
git checkout develop
git pull origin develop

# 2. Tạo nhánh tính năng (khuyến nghị) hoặc làm thẳng trên develop
git checkout -b feature/tai-khoan-thanh-vien

# 3. Làm việc, commit thường xuyên
git add .
git commit -m "feat(be): them tinh nang kiem tra mat khau"

# 4. Đẩy nhánh lên GitHub
git push -u origin feature/tai-khoan-thanh-vien
```

Nhánh tính năng ngắn thì có thể làm thẳng trên `develop` và push thẳng — `develop` không yêu cầu Pull Request.

## Duyệt và merge vào `main`

1. Tạo Pull Request từ `develop` → `main`:
   https://github.com/NamKhanhIT/congnghepm/compare/main...develop
   (hoặc `gh pr create --base main --head develop`)
2. **Tự kiểm tra trước khi mời duyệt:** đọc lại diff, chạy test.
3. Nhờ ít nhất 1 người duyệt và giải quyết mọi comment.
4. Merge bằng nút **Merge pull request** (tạo merge commit) — giữ lại lịch sử đầy đủ.
5. Sau khi merge, đồng bộ local:

```bash
git checkout main
git pull origin main
git checkout develop
git pull origin develop
```

## Chạy và kiểm thử trước khi push

```bash
# Backend (cần .NET 10 SDK)
cd backend
dotnet run            # http://localhost:5052

# Frontend
cd frontend
npm install
npm run dev          # http://127.0.0.1:3000
```

Chạy bộ kiểm thử API (backend phải đang chạy):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\e2e-api-test.ps1
```

Kết quả mong đợi: `PASS: 58   FAIL: 0`.

Build production để chắc chắn không lỗi biên dịch:

```bash
npm --prefix frontend run build
```

## Quy tắc commit

- Tiếng Việt hoặc tiếng Anh đều được, nhưng thống nhất theo nhóm.
- Format: `loại(phạm vi): mô tả ngắn`
  - `loại`: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`
  - `phạm vi`: `be` (backend), `fe` (frontend), `db` (database), `docs`
- Ví dụ: `feat(fe): them bang loc task theo sprint`

## Quy tắc an toàn

- **Không commit secret.** Chuỗi kết nối database nằm trong User Secrets (`quanlyduan-api`).
  ```powershell
  cd backend
  dotnet user-secrets set "ConnectionStrings:Default" "Host=127.0.0.1;Port=5432;Database=quanlyduan_dev;Username=qlda_app;Password=..."
  ```
- **Không commit `.env` thật, dữ liệu thử riêng, token hay cookie.** File `.env` đã nằm trong `.gitignore`.
- Nếu lỡ commit secret: **xoá lịch sử ngay** (`git filter-repo` hoặc `git filter-branch`) và **đổi secret đó** — xoá commit không đủ.
- Không sửa trực tiếp file trong `E:/Jobs/ApplicationForWorkspaceUBND` (chỉ tham khảo thiết kế).

## Xử lý xung đột khi merge

```bash
git checkout develop
git pull origin develop
git merge feature/ten-nhanh
```

Nếu có conflict: mở file bị đánh dấu, sửa lại cho đúng, rồi:

```bash
git add <file>
git commit
git push origin develop
```
