# Đặc tả Sprint 4 — Hỗ trợ thực hiện công việc

> Phạm vi theo `docs/Tổng sprint.docx`: **Nhắc việc & deadline**, **Minh chứng & tệp đính kèm**, **Hồ sơ & cài đặt**.
> Definition of Done: *tác vụ có nhắc hạn, minh chứng mở được, quyền truy cập và hồ sơ hoạt động đúng.*

## 0. Hiện trạng trước Sprint 4 và những gì cần làm thêm

Sprint 3 đã có khung cho cả 3 hạng mục: `ReminderService` và `RemindersController`, `AttachmentsController` và `FileStorageService`, `ProfileController`, cùng các component `ReminderPanel`, `EvidencePanel` và trang `/tai-khoan`. Khi rà lại theo yêu cầu Sprint 4, nhóm tìm thấy các lỗ hổng sau:

| Hạng mục | Vấn đề trước Sprint 4 | Cách xử lý ở Sprint 4 |
|---|---|---|
| Nhắc việc | Chỉ nhắc khi người dùng **tự bật** cho từng task. Không có nhắc *gần hạn* hay *quá hạn* tự động, và task quá hạn bị bỏ qua. | Thêm 2 loại nhắc tự động: `taskDueSoon` và `taskOverdue` |
| Nhắc việc | Chống trùng chỉ dựa vào cột `last_slot`. Khi chạy 2 tiến trình hoặc đổi hạn, thông báo có thể bị gửi trùng hoặc bị mất. | Thêm bảng `reminder_deliveries` có khoá UNIQUE |
| Nhắc việc | Bỏ qua tuỳ chọn "tắt thông báo trong ứng dụng". Giờ trong nội dung thông báo là giờ UTC nhưng lại ghi "giờ VN". | Tôn trọng `notify_in_app`. Đổi giờ sang `Asia/Ho_Chi_Minh` |
| Nhắc việc | Mỗi phút nạp **toàn bộ** quy tắc nhắc vào bộ nhớ. | Lọc ngay trong SQL theo trạng thái và cửa sổ hạn |
| Tệp | Không có whitelist loại tệp. `Content-Type` lấy từ phía client, nên có thể tải lên `.html` hoặc `.svg` rồi mở ra để chạy script (XSS). | Dùng whitelist đuôi tệp, kiểm tra **magic bytes**, MIME do server quyết định, thêm header an toàn |
| Tệp | Frontend giới hạn 8 MB trong khi backend cho 10 MB. Không giới hạn số tệp hay tổng dung lượng của một task. | Thêm API `GET /api/attachments/policy` và giới hạn theo task |
| Tệp | Người tải lên không xoá được tệp của chính mình. Có thể xoá minh chứng cuối cùng khi task đang chờ duyệt. | Bổ sung quy tắc quyền xoá (mục 2.3) |
| Tệp | Xoá dự án để lại tệp trên đĩa. Xoá dự án không nằm trong transaction. | Xoá trong transaction, sau đó dọn thư mục tệp |
| Proxy | `app/api/[...path]/route.js` **bỏ mất query string** và header `Content-Disposition`, làm hỏng `?page=`, `?download=1` và tên tệp khi tải về. | Chuyển tiếp đủ query string và các header của tệp |
| Hồ sơ | Avatar nhận cả SVG. Ảnh thực ra đã được lưu ngay khi tải lên nhưng giao diện lại bảo "nhớ bấm Lưu". PATCH nhận URL `data:`. Không có chức năng gỡ ảnh. | Chỉ nhận ảnh raster, áp dụng ngay khi tải, thêm `DELETE /api/profile/avatar` |
| Cài đặt | Chưa có tuỳ chọn nhắc gần hạn hay quá hạn. Ô "email" hiện ra như đã chạy được dù hệ thống chưa có dịch vụ gửi mail. | Thêm 3 tuỳ chọn mới. Ghi rõ email "Chưa hỗ trợ" |

## 1. User story và tiêu chí chấp nhận

### US-4.1 Nhắc việc và deadline
*Là người phụ trách công việc, tôi muốn được nhắc khi việc sắp đến hạn hoặc đã quá hạn, để không bị trễ.*

- AC1: Task chưa xong, có người phụ trách và có hạn chót. Khi còn ≤ *N* phút đến hạn (N lấy từ cài đặt, mặc định 1440 phút = 1 ngày), người phụ trách nhận **đúng 1** thông báo `taskDueSoon`. Task chưa giao ai thì người tạo nhận thông báo này.
- AC2: Task đã quá hạn mà chưa xong. Người phụ trách và người tạo mỗi người nhận 1 thông báo `taskOverdue` **mỗi ngày**, tối đa **3 ngày**.
- AC3: Đổi hạn chót được tính là một lượt nhắc mới. Thông báo gần hạn sẽ được gửi lại 1 lần theo hạn mới.
- AC4: Người dùng có thể bật nhắc theo chu kỳ (15 phút đến 7 ngày) cho riêng mình trên từng task. Với mỗi chu kỳ, mỗi slot chỉ gửi 1 lần.
- AC5: **Không gửi trùng**: quét bao nhiêu lần, chạy bao nhiêu tiến trình thì mỗi lượt nhắc cũng chỉ có 1 thông báo.
- AC6: Tôn trọng các công tắc *Thông báo trong ứng dụng*, *Nhận nhắc việc*, *Nhắc gần hạn*, *Nhắc quá hạn*. Trong **giờ im lặng**, nhắc được hoãn lại (không bị mất) và gửi ở lượt quét đầu tiên sau giờ im lặng.
- AC7: Chỉ gửi cho tài khoản còn hoạt động và vẫn là thành viên của dự án.
- AC8: Panel nhắc việc cho biết hạn chót, *lần nhắc tới*, *đã nhắc gần nhất*, và trạng thái nhắc tự động.

### US-4.2 Minh chứng và tệp đính kèm
*Là thành viên dự án, tôi muốn đính kèm ảnh hoặc tệp làm minh chứng, mở hoặc tải về được, và tệp phải an toàn, đúng quyền.*

- AC1: Tải lên được nhiều tệp cùng lúc (chọn nhiều tệp hoặc kéo thả), mỗi tệp có tiến trình và lỗi hiển thị riêng.
- AC2: Chỉ nhận các đuôi: `png jpg jpeg gif webp pdf doc docx xls xlsx ppt pptx txt csv zip`. Nội dung tệp phải khớp chữ ký của đuôi, nên tệp `.exe` đổi đuôi thành `.png` sẽ bị chặn.
- AC3: Mỗi tệp tối đa **10 MB**. Mỗi task tối đa **20 tệp** và tổng **50 MB**. Các giới hạn đặt trong `Storage` ở appsettings. Frontend đọc giới hạn từ API, không ghi cứng trong code.
- AC4: Ảnh và PDF mở trực tiếp trong tab mới (inline). Các loại khác luôn tải về. Nút "Tải về" có `?download=1`. Mọi phản hồi tệp đều có `X-Content-Type-Options: nosniff` và `Content-Security-Policy: sandbox`.
- AC5: Người ngoài dự án không xem, tải về hay tải lên được tệp (trả 404 hoặc 403).
- AC6: Quyền xoá được mô tả ở mục 2.3. Có bước xác nhận trước khi xoá.
- AC7: Task đang `review` phải giữ lại ít nhất 1 minh chứng. Task `done` thì không thêm minh chứng được nữa.
- AC8: Có minh chứng mới thì người tạo và người phụ trách nhận thông báo `attachmentAdded`.

### US-4.3 Hồ sơ và cài đặt
- AC1: Sửa được họ tên và số điện thoại (kiểm tra 8 đến 15 chữ số).
- AC2: Ảnh đại diện chỉ nhận PNG, JPG, GIF, WEBP tối đa 2 MB, nội dung phải là ảnh thật. Ảnh được **áp dụng ngay** sau khi tải lên. Có nút *Gỡ ảnh*.
- AC3: PATCH hồ sơ không cho trỏ avatar tới URL bên ngoài.
- AC4: Có tuỳ chọn thông báo: trong ứng dụng, nhận nhắc việc, nhắc gần hạn (1 giờ đến 7 ngày trước hạn), nhắc quá hạn, chu kỳ mặc định, giờ im lặng. Email ghi rõ "Chưa hỗ trợ".

## 2. Quy tắc nghiệp vụ

### 2.1 Các loại nhắc việc

| Kind | Khi nào gửi | Người nhận | `slot_key` (chống trùng) | Công tắc |
|---|---|---|---|---|
| `taskDueSoon` | `0 < dueAt − now ≤ dueSoonMinutes` | Người phụ trách (nếu chưa giao thì người tạo) | `dueAt.Ticks` | `notifyReminder` và `notifyDueSoon` |
| `taskOverdue` | `now > dueAt`, ngày quá hạn thứ d (từ 0 đến 2) | Người phụ trách và người tạo | `dueAt.Ticks:d` | `notifyReminder` và `notifyOverdue` |
| `taskReminder` | `start ≤ now ≤ dueAt`, slot = ⌊(now − start) / interval⌋ | Người tự bật quy tắc | `dueAt.Ticks:interval:start.Ticks:slot` | `notifyReminder` |

Mọi loại đều cần `notifyInApp = true`, không rơi vào giờ im lặng, task chưa `done`, và người nhận vẫn còn hoạt động, vẫn là thành viên dự án.
`start` = `rule.startAt`, nếu không có thì lấy `dueAt − reminderStartBeforeMinutes`.

**Cơ chế chống trùng.** Mỗi lần gửi ghi 1 dòng vào `reminder_deliveries(task_id, user_id, kind, slot_key)` có UNIQUE index. Mỗi lượt quét chạy theo các bước:
1. Nạp các khoá đã gửi của nhóm task ứng viên rồi bỏ qua những khoá đã có.
2. Ghi thông báo cùng dòng delivery trong **một** `SaveChanges`.
3. Nếu có tiến trình khác vừa ghi trước (vi phạm UNIQUE), lưu lại từng cái một và bỏ qua cái bị trùng.

Vì `slot_key` chứa hạn chót nên khi đổi hạn, khoá cũng đổi và nhắc được mở lại một cách tự nhiên, không cần sửa `TasksController`.

### 2.2 Tệp: whitelist và chữ ký

| Đuôi | Chữ ký kiểm tra |
|---|---|
| png | `89 50 4E 47 0D 0A 1A 0A` |
| jpg, jpeg | `FF D8 FF` |
| gif | `GIF87a` / `GIF89a` |
| webp | `RIFF....WEBP` |
| pdf | `%PDF-` |
| docx, xlsx, pptx, zip | `PK\x03\x04` (hoặc zip rỗng `PK\x05\x06`) |
| doc, xls, ppt | OLE `D0 CF 11 E0 A1 B1 1A E1` |
| txt, csv | Không có byte NUL trong 8 KB đầu |

Tên lưu trên đĩa là `GUID + đuôi`, nằm trong `storage/projects/{projectId}/tasks/{taskId}/`. Đường dẫn được chặn path traversal (`ResolvePath`).

### 2.3 Ma trận quyền với tệp

| Thao tác | Điều kiện |
|---|---|
| Xem danh sách, mở, tải về | Quyền `attachment.view` (mặc định: mọi thành viên) |
| Tải lên | `attachment.upload` (mặc định: mọi thành viên), và task chưa `done` |
| Xoá tệp **của mình** | Task chưa `done` |
| Xoá **mọi** tệp | `attachment.delete` (mặc định: trưởng dự án) |
| Ràng buộc chung | Task `review` phải còn ≥ 1 minh chứng |

## 3. Thay đổi cơ sở dữ liệu — `database/005_sprint4.sql`

```sql
CREATE TABLE reminder_deliveries (id, task_id → tasks CASCADE, user_id → users CASCADE,
  kind CHECK IN ('taskReminder','taskDueSoon','taskOverdue'), slot_key varchar(80), sent_at);
CREATE UNIQUE INDEX ux_reminder_deliveries_slot ON reminder_deliveries(task_id, user_id, kind, slot_key);
ALTER TABLE user_settings ADD notify_due_soon bool DEFAULT true,
                          ADD due_soon_minutes int DEFAULT 1440 CHECK (60..10080),
                          ADD notify_overdue bool DEFAULT true;
```
Script này idempotent (chạy lại an toàn). Thứ tự chạy: `001 → 002 → 004 → 005`.

## 4. API

| Method | Path | Quyền | Mô tả / lỗi chính |
|---|---|---|---|
| GET | `/api/attachments/policy` | Đã đăng nhập | Giới hạn và danh sách đuôi được phép |
| GET | `/api/tasks/{id}/attachments` | `attachment.view` | Trả thêm `uploadedById` và `canDelete` cho từng tệp |
| POST | `/api/tasks/{id}/attachments` | `attachment.upload` | `INVALID_TYPE`, `INVALID_CONTENT`, `FILE_TOO_LARGE` (400) · `TOO_MANY_FILES`, `TASK_STORAGE_FULL`, `TASK_DONE` (409) |
| GET | `/api/tasks/{id}/attachments/{aid}[?download=1]` | `attachment.view` | Ảnh và PDF trả inline, các loại khác trả attachment. Có header an toàn |
| DELETE | `/api/tasks/{id}/attachments/{aid}` | Theo mục 2.3 | 403 khi không có quyền · `EVIDENCE_REQUIRED` (409) |
| GET | `/api/tasks/{id}/reminder` | Thành viên | Trả thêm `nextAt`, `lastSentAt`, `autoDueSoon`, `autoOverdue`, `dueSoonMinutes` |
| PUT | `/api/tasks/{id}/reminder` | `reminder.manage` | `INVALID_INTERVAL`, `INVALID_START` (400) · `TASK_DONE` (409) |
| DELETE | `/api/tasks/{id}/reminder` | `reminder.manage` | 204 |
| POST | `/api/dev/reminders/tick` | Chỉ có ở môi trường **Development** | Chạy một lượt quét nhắc ngay để demo hoặc test |
| POST | `/api/profile/avatar` | Bản thân | `INVALID_TYPE`, `INVALID_CONTENT`, `FILE_TOO_LARGE` |
| DELETE | `/api/profile/avatar` | Bản thân | Gỡ ảnh và xoá tệp |
| GET | `/api/profile/avatar/{userId}` | Đã đăng nhập | Chỉ trả ảnh raster, có `nosniff` |
| PATCH | `/api/profile` | Bản thân | `INVALID_NAME`, `INVALID_PHONE`, `INVALID_AVATAR` |
| GET, PUT | `/api/profile/settings` | Bản thân | Thêm `notifyDueSoon`, `dueSoonMinutes`, `notifyOverdue` (không gửi thì giữ giá trị cũ) · `INVALID_DUE_SOON` |

## 5. Giao diện

- **Chi tiết task → Minh chứng** (`components/EvidencePanel.jsx`): vùng kéo thả, chọn nhiều tệp, danh sách tiến trình, dòng giới hạn và dung lượng đã dùng, nút *Tải về*, xoá có xác nhận, nút xoá hiện theo `canDelete`.
- **Chi tiết task → Nhắc việc** (`components/ReminderPanel.jsx`): chu kỳ 15 phút đến 1 ngày, hiện *Lần nhắc tới* và *Đã nhắc gần nhất*, dòng trạng thái nhắc tự động kèm liên kết tới cài đặt.
- **/tai-khoan → Hồ sơ**: đổi hoặc gỡ ảnh, áp dụng ngay.
- **/tai-khoan → Thông báo & nhắc việc**: các công tắc nhắc gần hạn (kèm chọn thời gian trước hạn) và nhắc quá hạn. Email ghi "Chưa hỗ trợ".
- **Chuông và /thong-bao**: thêm icon cho `taskDueSoon` (đồng hồ cát), `taskOverdue` (cảnh báo), `attachmentAdded` (kẹp giấy). Bộ lọc "Nhắc việc" gồm cả 3 loại nhắc.

## 6. Kiểm thử — `scripts/e2e-sprint4-test.ps1`

Script cần backend chạy ở môi trường Development (`dotnet run`) và DB đã chạy file 005. Các nhóm kịch bản:

1. Policy: 10 MB, không có `.svg`.
2. Tải lên png/pdf được, `.html`, `.svg`, `.png` giả (nội dung MZ) và tệp > 10 MB bị chặn với đúng mã lỗi.
3. Tải về: header `nosniff`, `attachment` khi có `?download=1`, `inline` với ảnh.
4. Quyền: người ngoài bị 403/404. Thành viên xoá được tệp của mình nhưng không xoá được tệp người khác. Không xoá được minh chứng cuối khi task `review`. Tải tệp thứ 21 bị `TOO_MANY_FILES`.
5. Gần hạn: tick 2 lần chỉ ra đúng 1 thông báo. Đổi hạn thì có thêm đúng 1 thông báo.
6. Chu kỳ 15 phút: tick 2 lần ra đúng 1 thông báo. Có `lastSentAt` và `nextAt`. Chu kỳ 5 phút bị 400.
7. Quá hạn: người tạo và người phụ trách mỗi người nhận 1 thông báo, không kèm thông báo gần hạn.
8. Tắt nhắc quá hạn thì không nhận. `dueSoonMinutes = 30` bị 400.
9. Avatar: SVG và PNG giả bị chặn, PNG thật được áp dụng ngay, URL ngoài bị 400, gỡ ảnh xong thì GET trả 404.
10. Xoá dự án (kèm tệp và nhắc) trả 204.

Chạy thêm `scripts/e2e-sprint3-test.ps1` để kiểm tra hồi quy.

## 7. Đối chiếu DoD và minh chứng cần chụp

| DoD | Minh chứng |
|---|---|
| Tác vụ có nhắc hạn | Ảnh chuông có thông báo "Sắp đến hạn" / "Quá hạn". Ảnh ReminderPanel có *Lần nhắc tới*. Log e2e mục 5 đến 8 |
| Minh chứng mở được | Ảnh mở ảnh/PDF inline, tải về đúng tên tệp. Ảnh lỗi khi tải `.html`. Log e2e mục 2 đến 4 |
| Quyền truy cập đúng | Log người ngoài bị 403/404, thành viên không xoá được tệp người khác |
| Hồ sơ hoạt động đúng | Ảnh đổi và gỡ avatar, lưu cài đặt nhắc. Log e2e mục 9 |

## 8. Giới hạn còn lại (ghi rõ khi bảo vệ)

- Chưa gửi email thật. Hệ thống chưa có SMTP, ô email hiện "Chưa hỗ trợ", mã xác thực email chỉ hiện trong môi trường dev.
- Tệp gửi lên dạng base64 trong JSON, kích thước thực tế tăng khoảng 33%. Tệp 10 MB vẫn nằm dưới giới hạn 30 MB của Kestrel. Nếu cần tệp lớn hơn thì chuyển sang `multipart/form-data`.
- Bộ quét nhắc chạy mỗi phút trong tiến trình API (`ReminderScheduler`), nên nhắc có thể trễ tối đa khoảng 1 phút.
- Tệp và avatar tải lên trước Sprint 4 với đuôi không hợp lệ (ví dụ SVG) sẽ không còn mở inline được, ảnh SVG cũ trả 404.
