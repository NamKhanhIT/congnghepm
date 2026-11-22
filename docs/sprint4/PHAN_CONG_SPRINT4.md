# Phân công code Sprint 4 (3 người, xếp từ dễ đến khó)

Tài liệu đi kèm: [SPEC_SPRINT4.md](SPEC_SPRINT4.md) (đặc tả) · [../HUONG_DAN_CODE_SP1-4.md](../HUONG_DAN_CODE_SP1-4.md) (giải thích code).

Code Sprint 4 đã viết xong và đã chạy kiểm thử, cả 4 script đều PASS:

| Script | Kết quả |
|---|---|
| `e2e-api-test.ps1` (Sprint 1) | 60/60 |
| `e2e-sprint2-test.ps1` | 57/57 |
| `e2e-sprint3-test.ps1` | 83/83 |
| `e2e-sprint4-test.ps1` | 58/58 |
Mỗi người **nhận phần của mình** theo bảng dưới. Việc của mỗi người gồm:
- đọc hiểu và có thể giải thích được phần code đó;
- tự chạy lại phần test tương ứng;
- chụp minh chứng;
- trình bày khi demo hoặc bảo vệ.

Ba phần gần như độc lập, chỉ chung nhau `DTOs/Sprint3Dtos.cs` và `Data/AppDbContext.cs`. Nếu cần sửa hai file này thì báo nhóm trước để tránh xung đột khi merge.

| | Người 1 — **Dễ** | Người 2 — **Trung bình** | Người 3 — **Khó** |
|---|---|---|---|
| Hạng mục | Hồ sơ & cài đặt | Minh chứng & tệp đính kèm | Nhắc việc & deadline |
| Khối lượng | ~4 file, logic CRUD, kiểm tra đầu vào | ~7 file, bảo mật tệp, phân quyền | ~7 file, tiến trình nền, chống trùng, đồng thời |
| Mục e2e | 8, 9 | 1–4, 10 | 0, 5–7 |
| User story | US-4.3 | US-4.2 | US-4.1 |

---

## Người 1 — Hồ sơ & cài đặt (dễ)

**Mục tiêu:** người dùng sửa được hồ sơ, đổi hoặc gỡ ảnh đại diện an toàn, và chỉnh được các tuỳ chọn thông báo, nhắc việc.

### Phần code phụ trách
| File | Nội dung |
|---|---|
| `backend/Controllers/ProfileController.cs` | `UploadAvatar` (chỉ nhận ảnh raster, áp dụng ngay, xoá ảnh cũ sau khi lưu ảnh mới) · `DeleteAvatar` (mới) · `GetAvatar` (chặn SVG cũ, header an toàn) · `Update` (PATCH không nhận URL ngoài) · `UpdateSettings` (3 trường mới `notifyDueSoon`, `dueSoonMinutes` 60–10080, `notifyOverdue`) · `ToProfileDto` |
| `backend/DTOs/Sprint3Dtos.cs` | `UserSettingsDto`, `UpdateUserSettingsRequest` (các trường mới để nullable nhằm tương thích client cũ) |
| `frontend/app/tai-khoan/page.jsx` | Tab Hồ sơ: nút Đổi ảnh / Gỡ ảnh, ảnh áp dụng ngay và gọi `refresh()` session, đã bỏ `useEffect` đọc `?tab` bị lặp · Tab Thông báo: công tắc nhắc gần hạn (kèm danh sách chọn thời gian), nhắc quá hạn, email ghi "Chưa hỗ trợ" |
| `frontend/app/thong-bao/page.jsx`, `frontend/components/NotificationBell.jsx` | Icon và nhãn cho `taskDueSoon`, `taskOverdue`, `attachmentAdded`. Bộ lọc "Nhắc việc" gồm cả 3 loại |

### Cần nắm để giải thích
- Vì sao **không** nhận SVG làm avatar: SVG có thể chứa `<script>` nên là một dạng XSS.
- Vì sao ảnh mới được lưu trước rồi mới xoá ảnh cũ: nếu lưu DB lỗi thì người dùng không bị mất ảnh.
- Tham số `?v=` trong `AvatarUrl` dùng để phá cache của trình duyệt.
- Validator dùng chung là `FileStorageService.Validate(..., onlyImages: true)`, do Người 2 phụ trách.

### Việc phải làm
1. Đọc và chạy lại mục **8, 9** của `scripts/e2e-sprint4-test.ps1`.
2. Kiểm tra trên giao diện `/tai-khoan`: đổi ảnh, gỡ ảnh, thử chọn tệp `.svg` (phải hiện cảnh báo), lưu cài đặt nhắc rồi tải lại trang (giá trị vẫn còn).
3. Chụp minh chứng: avatar trước và sau khi đổi, thông báo lỗi khi chọn SVG, màn cài đặt có 3 tuỳ chọn mới.
4. Chạy lại `scripts/e2e-api-test.ps1` và `e2e-sprint2-test.ps1` (đã cập nhật theo quy tắc Sprint 3: tải minh chứng trước khi chuyển `doing → review`, thành viên không tự đặt `priority` khi tạo task) và giải thích được vì sao cần 2 thay đổi này.

---

## Người 2 — Minh chứng & tệp đính kèm (trung bình)

**Mục tiêu:** tải lên, mở, tải về và xoá tệp đúng quyền. Chặn được tệp độc hại hoặc sai loại. Có giới hạn dung lượng.

### Phần code phụ trách
| File | Nội dung |
|---|---|
| `backend/Services/FileStorageService.cs` | `StorageOptions` (giới hạn mỗi tệp, mỗi task, avatar) · `AllowedTypes` (whitelist) · `Validate` và `MatchesSignature` (**magic bytes**) · `SaveAsync`, `ResolvePath` (chặn path traversal) · `DeleteFolder`, `TaskFolder`, `ProjectFolder` · `FileResponseHeaders.Apply` (nosniff, CSP sandbox) |
| `backend/Controllers/AttachmentsController.cs` | `Policy` · `List` (thêm `canDelete`) · `Upload` (giới hạn theo task, SaveChanges 1 lần, xoá tệp mồ côi khi lỗi, thông báo `attachmentAdded`) · `Download` (inline hoặc attachment, `?download=1`) · `Delete` (quy tắc `CanDelete`, giữ minh chứng cuối khi `review`) |
| `backend/Controllers/ProjectsController.cs` | `Delete`: bọc trong transaction, xoá `reminder_deliveries`, dọn thư mục tệp sau khi commit |
| `frontend/app/api/[...path]/route.js` | **Sửa lỗi cũ:** giữ query string và chuyển các header của tệp (`Content-Disposition`…) qua proxy |
| `frontend/lib/files.mjs` | `loadFilePolicy`, `checkFile`, `fileToBase64`, `humanSize` (dùng chung với avatar) |
| `frontend/components/EvidencePanel.jsx` | Kéo thả, chọn nhiều tệp, hàng đợi tiến trình, nút tải về, xác nhận xoá, ẩn hoặc hiện nút xoá theo `canDelete` |
| `frontend/app/sprint.css` | Style `.ev-drop`, `.ev-queue`, `.ev-q-*` |

### Cần nắm để giải thích
- **Ba lớp kiểm tra tệp:**
  1. Đuôi tệp nằm trong whitelist.
  2. Chữ ký nhị phân khớp với đuôi, nên tệp `.exe` đổi tên thành `.png` bị chặn.
  3. MIME do server đặt, không tin `contentType` client gửi lên.
- **Khi trả tệp về:** có `X-Content-Type-Options: nosniff` và `CSP sandbox`; loại không phải ảnh hoặc PDF thì luôn buộc tải về.
- **Ma trận quyền xoá** (spec mục 2.3): người tải lên xoá được tệp của mình khi task chưa xong, `attachment.delete` xoá được mọi tệp.
- Vì sao người ngoài dự án nhận 404 chứ không phải 403: để không tiết lộ tài nguyên có tồn tại.

### Việc phải làm
1. Chạy lại mục **1–4, 10** của e2e.
2. Kiểm tra trên giao diện chi tiết task: kéo thả 2–3 tệp cùng lúc, mở ảnh hoặc PDF trong tab mới, bấm *Tải về* (tên tệp phải đúng), thử tải tệp `.html` (phải báo lỗi), đăng nhập tài khoản thành viên và kiểm tra nút xoá chỉ hiện ở tệp của mình.
3. Chụp minh chứng: danh sách tiến trình, lỗi khi chọn sai loại tệp, header phản hồi trong DevTools (tab Network).

---

## Người 3 — Nhắc việc & deadline (khó)

**Mục tiêu:** tự động nhắc **gần hạn** và **quá hạn**, nhắc **theo chu kỳ**, và **không bao giờ gửi trùng**, kể cả khi đổi hạn hoặc chạy nhiều tiến trình.

### Phần code phụ trách
| File | Nội dung |
|---|---|
| `database/005_sprint4.sql` | Bảng `reminder_deliveries` (UNIQUE `task_id, user_id, kind, slot_key`), 3 cột trên `user_settings`. Script idempotent |
| `backend/Models/Sprint4.cs`, `Models/Sprint3.cs` | `ReminderDelivery`, `ReminderKinds`, 3 thuộc tính mới của `UserSettings` |
| `backend/Data/AppDbContext.cs` | Mapping `reminder_deliveries` và 3 cột mới · **sửa lỗi cũ:** khai báo khoá ngoại `audit_logs.actor_id → users` để EF ghi user trước (trước đây đăng ký tài khoản bị 409) |
| `backend/Services/ReminderService.cs` | `TickAsync` 3 bước (gom ứng viên gần/quá hạn → gom quy tắc chu kỳ → lọc rồi gửi) · `Stage` · `IsWanted` · `ComputeNextSlot`, `NextPeriodicAt` · `IsQuietHour` (hỗ trợ qua đêm, hoãn chứ không bỏ) · `FormatVn` (giờ VN) · xử lý `DbUpdateException` khi có tiến trình khác gửi trước · `ReminderScheduler` (chạy nền mỗi phút) |
| `backend/Controllers/RemindersController.cs` | `BuildDtoAsync` (thêm `nextAt`, `lastSentAt`, trạng thái nhắc tự động) · `Set`, `Clear` · `DevController` (`POST /api/dev/reminders/tick`, chỉ ở môi trường Development) |
| `frontend/components/ReminderPanel.jsx` | Chu kỳ 15 phút đến 1 ngày, hiện *Lần nhắc tới* và *Đã nhắc gần nhất*, dòng trạng thái nhắc tự động kèm liên kết tới cài đặt |
| `scripts/e2e-sprint4-test.ps1` | Khung test (`Api`, `Check`, `Tick`, `CountNotif`) và **toàn bộ** kịch bản nhắc việc |

### Cần nắm để giải thích
- **Bảng 3 loại nhắc** (spec mục 2.1): khi nào gửi, gửi cho ai, `slot_key` là gì.
- **Vì sao `slot_key` chứa `dueAt.Ticks`:** đổi hạn thì khoá đổi theo, nên tự động có một lượt nhắc mới mà không phải sửa `TasksController`.
- **Chống trùng hai lớp:**
  1. Nạp trước các khoá đã gửi rồi bỏ qua.
  2. UNIQUE index trong DB là chốt chặn cuối: tiến trình nào ghi sau sẽ nhận `DbUpdateException`, code lưu lại từng cái và bỏ qua cái bị trùng.
- **Hiệu năng:** lọc ngay trong SQL theo cửa sổ `[now − 3 ngày, now + 7 ngày)`, không nạp toàn bộ task hay quy tắc vào bộ nhớ.
- **Giờ im lặng:** chưa ghi khoá vào `reminder_deliveries`, nên lượt quét đầu tiên sau giờ im lặng sẽ gửi.

### Việc phải làm
1. Hướng dẫn cả nhóm chạy `005_sprint4.sql` bằng tài khoản `postgres` (xem `database/README.md`).
2. Chạy lại mục **0, 5–7** của e2e. Giải thích được vì sao gọi `Tick` 2 lần mà vẫn chỉ có 1 thông báo.
3. Demo trên giao diện:
   - tạo task có hạn sau 30 phút, giao cho tài khoản khác;
   - chờ khoảng 1 phút (hoặc gọi endpoint dev tick), chuông sẽ hiện "Sắp đến hạn";
   - đổi hạn chót, sẽ có thêm đúng 1 thông báo;
   - bật nhắc theo chu kỳ, panel hiện *Lần nhắc tới*.
4. Chụp minh chứng: chuông có 3 loại nhắc, ReminderPanel, nội dung bảng `reminder_deliveries` trong pgAdmin.

---

## Thứ tự làm việc chung
1. Người 3 chạy migration 005 trước, sau đó cả nhóm cùng `git pull`.
2. Ba người làm song song phần của mình. Người 1 cần `Validate` của Người 2, nhưng code này **đã có sẵn**, chỉ cần đọc hiểu.
3. Cuối Sprint: chạy cả 4 script e2e, gom ảnh minh chứng theo bảng DoD trong spec (mục 7), mỗi người trình bày phần của mình khoảng 3–5 phút.
