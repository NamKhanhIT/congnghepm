# UML tổng quát theo Sprint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tạo và mở trong draw.io một tệp chỉnh sửa được gồm một trang 15 use case tổng quát và bốn trang trình tự đã duyệt.

**Architecture:** Sinh mxfile XML chứa các hình và đường nối UML gốc, sau đó mở bằng giao diện draw.io để kiểm tra trực quan. Giữ nguyên bản Google Drive đang chỉ đọc; dùng bản sao chỉnh sửa nếu cần. Tác nhân và nội dung lấy từ bản thiết kế đã được người dùng duyệt ngày 15/11/2026.

**Tech Stack:** Python chuẩn để sinh/kiểm tra XML; draw.io; Computer Use để nhập, kiểm tra và xuất ảnh xem trước.

**Spec:** `docs/superpowers/specs/2026-11-15-uml-use-cases-and-sequences-design.md`.

## Global Constraints

- Một trang use case, 15 nhóm tên “Quản lý ...”, năm tác nhân và bốn sơ đồ trình tự.
- Các thao tác CRUD gộp trong nhóm nghiệp vụ, không tách thành use case riêng.
- Nhãn tiếng Việt, thông điệp trình tự ở mức nghiệp vụ; không có endpoint, token, hash.
- Không sửa mã ứng dụng, không ghi/reset dữ liệu thật, không commit/push/deploy.
- Không thêm Admin hệ thống hoặc ép quan hệ include/extend giữa các nhóm độc lập.
- Người dùng đã yêu cầu thực hiện ngay; chạy trực tiếp trong phiên này, không mở thêm vòng duyệt kế hoạch.

## Review Focus

- Phạm vi theo Sprint có thể chứa chức năng chưa triển khai: chú thích đúng tính chất mô hình yêu cầu.
- Nhiều tác nhân tham gia một nhóm quản lý không có nghĩa mọi người cùng quyền CRUD: giữ chú thích vai trò.
- Hình và đường nối phải chỉnh sửa được: không thay cả trang bằng ảnh.
- Đường kế thừa phải hướng về tác nhân tổng quát; không nối kế thừa giữa chủ không gian và trưởng dự án.
- Tài liệu gốc có thể chỉ đọc: phân biệt kết quả bản sao với việc đã cập nhật bản gốc.

### Task 1: Tạo tệp UML gốc

**Files:**
- Create: `../output/uml-sprint/build_diagrams.py`
- Create: `../output/uml-sprint/He_thong_quan_ly_du_an_UML.drawio`

**Interfaces:** Đọc thông tin nghiệp vụ từ spec; xuất mxfile có đúng năm diagram và mọi mxCell có ID duy nhất trong trang.

- [x] Tạo trang use case với 15 UC, năm tác nhân, association và ba actor generalization.
- [x] Tạo bốn trang trình tự với lifeline, message, return và alt/opt/loop theo bản thiết kế.
- [x] Đọc lại XML; xác nhận đủ UC01–UC15, đủ năm trang, quan hệ và các endpoint hợp lệ.

### Task 2: Mở và kiểm tra trong draw.io

**Files:**
- Read: tệp draw.io ở Task 1.
- Create: ảnh xem trước trong `../output/uml-sprint/preview/`.

**Interfaces:** Nhập XML hoặc mở tệp qua giao diện draw.io; quan sát các trang đã dựng trước khi xuất.

- [ ] Kiểm tra quyền chỉnh sửa của trang được chọn; dùng bản sao hoặc trang biên tập mới trong cùng dịch vụ nếu gốc còn chỉ đọc.
- [ ] Mở tệp sinh ở Task 1; xác nhận tên năm trang và nội dung bản vẽ.
- [ ] Kiểm tra toàn trang use case và từng trang trình tự; sửa mọi phần chữ/đường chồng nhau có ảnh hưởng đọc.
- [ ] Lưu bản vẽ; chụp hoặc xuất ảnh xem trước để người dùng kiểm tra.

### Task 3: Bàn giao

- [ ] Đánh dấu các bước đã hoàn tất và ghi giới hạn thực tế nếu có.
- [ ] Giao đường dẫn tệp draw.io, ảnh xem trước và tình trạng bản gốc/bản sao; không tuyên bố đã sửa tệp chỉ đọc.
