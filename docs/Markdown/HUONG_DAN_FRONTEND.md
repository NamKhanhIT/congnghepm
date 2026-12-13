# Hướng dẫn và giải thích code Frontend

Frontend viết bằng **Next.js 16 (App Router) + React 19**, toàn bộ bằng JavaScript (`.jsx`, `.mjs`). Dự án không dùng thư viện UI hay state management bên ngoài: chỉ có React, các file CSS tự viết và bộ icon SVG nạp sẵn.

Tài liệu đi kèm: [HUONG_DAN_CODE_SP1-4.md](HUONG_DAN_CODE_SP1-4.md) (kiến trúc chung và backend) · [sprint4/SPEC_SPRINT4.md](sprint4/SPEC_SPRINT4.md).

---

## 1. Cấu trúc thư mục

```
frontend/
  app/                         # Mỗi thư mục là một route (App Router)
    layout.jsx                 # Khung gốc: font, CSS, SessionProvider, ToastProvider, sprite icon
    page.jsx                   # "/" → chuyển hướng sang /tong-quan
    api/[...path]/route.js     # Proxy /api/* tới backend ASP.NET Core
    dang-nhap/                 # Đăng nhập / đăng ký
    doi-mat-khau/              # Buộc đổi mật khẩu tạm
    tong-quan/                 # Trang chủ sau đăng nhập
    viec-cua-toi/              # Việc của tôi + hàng chờ duyệt
    du-an/                     # Danh sách dự án, tạo không gian
    du-an/[projectId]/         # Chi tiết dự án (Kanban, backlog, sprint, thành viên, phân quyền...)
    khong-gian/[workspaceId]/  # Một không gian làm việc
    thong-bao/                 # Trung tâm thông báo
    tai-khoan/                 # Hồ sơ, cài đặt thông báo, lời mời, bảo mật
    quan-tri/                  # Khu quản trị hệ thống (admin)
    error.jsx, not-found.jsx   # Trang lỗi
    *.css                      # Style (xem mục 7)
  components/                  # Thành phần dùng chung
  lib/                         # Hàm tiện ích không có JSX (trừ date-fields, select)
  public/lottie/               # Hoạt ảnh trang đăng nhập
```

Mọi trang đều là **client component** (`'use client'`). Dữ liệu được tải sau khi trang hiển thị, qua các lời gọi `api.get(...)` trong `useEffect`. Next.js không render dữ liệu phía server.

---

## 2. Luồng dữ liệu: từ trang đến backend

```
Trang / component
   │  api.get('/projects/123')                (lib/api.mjs)
   ▼
fetch('/api/projects/123')                    cùng origin :3000, gửi kèm cookie
   ▼
app/api/[...path]/route.js                    proxy: chuyển cookie, CSRF, query string, header tệp
   ▼
http://localhost:5052/api/projects/123        backend ASP.NET Core
```

### 2.1 `lib/api.mjs` — lớp gọi API
- `api.get / post / put / patch / delete(path, body)`: thêm sẵn tiền tố `/api` và gửi cookie (`credentials: 'same-origin'`).
- Với request ghi, hàm đọc cookie `qlda_csrf` (`readCookie`) rồi gửi lại qua header `X-CSRF-Token`.
- Phản hồi 204 trả về `null`. Phản hồi lỗi ném `ApiError(message, status, code)`; `message` là câu tiếng Việt do backend trả, nên các trang chỉ cần `push(error.message, 'err')`.
- Các trang tự xử lý `status === 401` bằng `router.replace('/dang-nhap')`.

### 2.2 `app/api/[...path]/route.js` — proxy
- Chỉ cho qua các đoạn path gồm `[a-zA-Z0-9_-]` để chặn path lạ.
- Chuyển tiếp các header `content-type`, `cookie`, `x-csrf-token`, `origin`, `if-none-match`.
- Giữ nguyên **query string** (`?page=`, `?download=1`…).
- Trả lại cho trình duyệt các header của tệp (`content-disposition`, `x-content-type-options`, `content-security-policy`…) và từng `set-cookie`.
- Timeout 20 giây. Nếu không gọi được backend thì trả 503 kèm thông báo tiếng Việt.
- Địa chỉ backend lấy từ biến `BACKEND_URL` (mặc định `http://localhost:5052`).

---

## 3. Khung ứng dụng và trạng thái dùng chung

### 3.1 `app/layout.jsx`
- Nạp các file CSS theo thứ tự `design → component-styles → globals → ux → sprint → theme → shell → screens`. File nạp sau ghi đè file nạp trước.
- Font Literata (có chân) và JetBrains Mono (mã việc), tự host qua `next/font`, có subset tiếng Việt.
- Bọc toàn bộ app trong `ToastProvider` rồi đến `SessionProvider`, và chèn `SpriteHost` (sprite chứa toàn bộ icon).

### 3.2 `components/SessionProvider.jsx` — phiên đăng nhập
- Khi app khởi động, gọi `GET /api/auth/me`.
- Cung cấp qua hook `useSession()`: `{ user, loading, refresh, logout }`.
- Trang nào cần đăng nhập thì kiểm tra theo mẫu: chờ `loading` xong, nếu `user` là null thì chuyển sang `/dang-nhap`.
- Gọi `refresh()` sau khi đổi hồ sơ hoặc avatar để avatar trên sidebar cập nhật theo.

### 3.3 `components/ToastProvider.jsx` — thông báo nhanh
- `const { push } = useToast(); push('Đã lưu', 'ok' | 'err' | 'warn')`.
- Mỗi toast tự ẩn sau khoảng 5 giây.

### 3.4 `components/Shell.jsx` — khung trang
- Gồm sidebar, thanh trên cùng (breadcrumb `crumbs`, nút tạo, chuông thông báo, menu tài khoản) và thanh điều hướng dưới cùng trên điện thoại.
- Gọi `GET /api/me/nav` để lấy danh sách không gian, dự án, số đếm trên badge (thông báo chưa đọc, việc trễ hạn, việc chờ duyệt, lời mời) và cờ vai trò.
- Mục "Chờ tôi duyệt" chỉ hiện khi người dùng là trưởng dự án ở ít nhất một dự án. Mục "Lời mời" chỉ hiện khi có lời mời đang chờ.
- Phím tắt: `Ctrl/⌘+K` mở bảng lệnh (`CommandPalette`), `Ctrl+[` thu gọn sidebar, `g` rồi `t/m/d/n` để tới Tổng quan, Việc của tôi, Dự án, Thông báo.
- Nếu tài khoản đang bị buộc đổi mật khẩu tạm thì chuyển sang `/doi-mat-khau`.
- `notifyNavChanged()` (cùng `lib/events.mjs`) phát sự kiện để sidebar tải lại khi vừa tạo không gian hoặc dự án.

### 3.5 Các component dùng chung khác
| File | Vai trò |
|---|---|
| `Icon.jsx` + `Sprite.mjs` | `<Icon name="bell" size="sm" />` dùng `<use href="#i-bell">` trỏ vào sprite Phosphor Icons đã nạp sẵn |
| `Bits.jsx` | Các mảnh nhỏ: `StatusPill`, `PriorityBars`, `Avatar`, `AvatarStack`, `ProgressBar`, `StatusStack`, `MiniBars` (biểu đồ cột SVG), `Drawer` (ngăn kéo bên phải), `EmptyLine`, `SectionTitle` |
| `NotificationBell.jsx` | Chuông: cứ 30 giây tải lại `/notifications`; bấm vào một thông báo thì đánh dấu đã đọc và mở thẳng task, dự án hoặc lời mời |
| `AnnouncementBar.jsx` | Banner thông báo hệ thống (`/announcements/active`), có 3 chế độ `all / severe / inline` |
| `CommandPalette.jsx` | Bảng lệnh tìm trang/dự án; bỏ dấu tiếng Việt khi so khớp |
| `Motion.jsx` | `MotionLayer` (thanh trượt dưới tab), `CountUp` (số KPI đếm lên); tự tắt khi người dùng bật "giảm chuyển động" |
| `Logo.jsx`, `LoginLottie.jsx` | Logo SVG; hoạt ảnh trang đăng nhập (chỉ tải khi màn hình ≥ 960px) |

---

## 4. Các trang theo Sprint

### Sprint 1 — Đăng nhập, không gian, dự án, công việc
| Trang | File | Nội dung chính |
|---|---|---|
| Đăng nhập / đăng ký | `app/dang-nhap/page.jsx` | `GET /auth/config` (có cho tự đăng ký không, độ dài mật khẩu tối thiểu) → `POST /auth/login` hoặc `/auth/register`. Đã đăng nhập thì chuyển thẳng vào app |
| Dự án | `app/du-an/page.jsx` | Danh sách dự án (`/projects`), tạo không gian (`/workspaces`, `/workspaces/with-projects`), tạo dự án |
| Không gian | `app/khong-gian/[workspaceId]/page.jsx` | Thành viên và dự án của một không gian; `params` là Promise nên phải mở bằng `use(params)` |
| Chi tiết dự án | `app/du-an/[projectId]/page.jsx` | Xem mục 5 |

### Sprint 2 — Phân công, Việc của tôi, tiến độ
| Trang | File | Nội dung chính |
|---|---|---|
| Tổng quan | `app/tong-quan/page.jsx` | Khối "Hôm nay" (việc nên làm trước, nhịp sprint), Việc của tôi, Dự án của tôi, Chờ bạn duyệt, Hoạt động gần đây. Dữ liệu từ `/overview`, `/my/tasks`, `/me/review-queue`, `/me/activity`, `/invitations`. Tự tải lại khi người dùng quay lại cửa sổ |
| Việc của tôi | `app/viec-cua-toi/page.jsx` | `/my/tasks` nhóm theo hạn (Trễ hạn / Hôm nay / 7 ngày tới); `?view=review` hiện hàng chờ duyệt; đổi trạng thái ngay trên danh sách |

Một số hàm tiện ích dùng ở đây (`lib/ui.mjs`):
- `pickNextTask`: chọn việc nên làm trước (trễ hạn, rồi hôm nay, rồi đang làm, rồi chưa làm; trong mỗi nhóm xếp theo ưu tiên và hạn).
- `sprintPace`: so tiến độ sprint với đường kế hoạch tuyến tính.
- `dueBucket`, `dueText`: chia nhóm hạn chót.
- `relativeTime`: hiển thị "5 phút trước".

### Sprint 3 — Phân quyền và cộng tác
| Phần | File | Nội dung chính |
|---|---|---|
| Ma trận phân quyền | `components/PermissionMatrix.jsx` | Mỗi nhóm quyền là một khối, mỗi thành viên là một cột. Bật/tắt một ô thì cập nhật giao diện ngay, rồi gọi `PUT /projects/{id}/permissions/{userId}`; server từ chối thì hoàn tác. Có nút đặt lại về mặc định |
| Mời thành viên | `components/InviteMemberModal.jsx` | Gửi lời mời bằng email hoặc tên; `InvitationList` liệt kê lời mời đang chờ và cho thu hồi |
| Thông báo | `app/thong-bao/page.jsx` | Lọc theo loại (chưa đọc / công việc / nhắc việc / dự án), phân trang, đánh dấu đã đọc |
| Tài khoản | `app/tai-khoan/page.jsx` | Có 4 tab, mở đúng tab theo `?tab=` (xem bảng dưới) |
| Đổi mật khẩu tạm | `app/doi-mat-khau/page.jsx` | Bắt buộc đổi khi admin cấp mật khẩu tạm |

Các tab của trang Tài khoản:
- **Hồ sơ:** sửa họ tên, số điện thoại, avatar; xác thực email bằng mã.
- **Thông báo & nhắc việc:** các tuỳ chọn nhận thông báo và nhắc việc.
- **Lời mời:** chấp nhận hoặc từ chối lời mời vào dự án.
- **Bảo mật:** đổi mật khẩu và quản lý phiên đăng nhập (`SecurityPanel`).

### Sprint 4 — Hỗ trợ thực hiện công việc
| Phần | File | Nội dung chính |
|---|---|---|
| Minh chứng | `components/EvidencePanel.jsx` + `lib/files.mjs` | Xem mục 6.1 |
| Nhắc việc | `components/ReminderPanel.jsx` | Bật nhắc theo chu kỳ (15 phút đến 1 ngày), chọn mốc bắt đầu; hiện *Lần nhắc tới* và *Đã nhắc gần nhất*, cùng trạng thái nhắc gần hạn/quá hạn tự động |
| Cài đặt nhắc | `app/tai-khoan/page.jsx` (tab Thông báo) | Bật/tắt nhắc gần hạn (chọn thời gian trước hạn) và nhắc quá hạn; email ghi "Chưa hỗ trợ" |
| Avatar | `app/tai-khoan/page.jsx` (tab Hồ sơ) | Kiểm tra loại và kích thước bằng `checkFile`, áp dụng ngay sau khi tải lên, có nút Gỡ ảnh |
| Icon thông báo | `NotificationBell.jsx`, `thong-bao/page.jsx` | Icon riêng cho `taskDueSoon`, `taskOverdue`, `attachmentAdded` |

### Khu quản trị (`app/quan-tri/*`, khung `components/AdminShell.jsx`)
- `AdminShell` chỉ hiện với admin hệ thống. Muốn vào, admin phải nhập lại mật khẩu (`POST /auth/elevate`); chế độ quản trị có đếm ngược thời hạn.
- Các trang con:
  - `page.jsx`: tổng quan.
  - `tai-khoan`: cấp, khoá, đặt lại mật khẩu, nhập tài khoản từ CSV.
  - `khong-gian`: không gian và dự án.
  - `thong-bao`: thông báo hệ thống.
  - `he-thong`: tình trạng hệ thống.
  - `nhat-ky`: nhật ký kiểm toán.
  - `cau-hinh`: cấu hình bảo mật.
- Các mảnh giao diện dùng chung nằm trong `AdminBits.jsx`: `HealthTag`, `UserState`, `SecretBox` (hiện mật khẩu tạm đúng một lần), `Confirm`.

---

## 5. Trang chi tiết dự án — `app/du-an/[projectId]/page.jsx`

Đây là trang lớn nhất. Cách tổ chức:

1. **Tab** (`VIEWS`): Tổng quan · Bảng (Kanban) · Backlog & danh sách · Sprint · Báo cáo · Thành viên · Phân quyền · GitHub. Tab đang mở được ghi vào URL (`?tab=board`) bằng `history.replaceState`, nên có thể gửi link cho người khác.
2. **Tải dữ liệu** (`load`):
   - Gọi song song `GET /projects/{id}`, `/members`, `/tasks?pageSize=100`, `/sprints`.
   - Sau đó tải thêm `/workspaces`, `/github`, và quyền của chính mình (`/permissions/{userId}`).
   - Hàm `can(key)` dùng quyền này để ẩn/hiện nút trên giao diện. Quyền vẫn luôn được kiểm tra lại ở backend.
3. **Kanban** (`components/TaskBoard.jsx`):
   - 4 cột `todo / doing / review / done`.
   - Kéo thả hoặc bấm nút trên thẻ thì gọi `onStatusChange`, dẫn tới `POST /tasks/{id}/status` kèm `version`.
   - Thẻ chỉ hiện các bước chuyển hợp lệ (`allowedTransitions` trong `lib/constants.mjs`, cùng quy tắc với `TasksController`).
4. **Drawer chi tiết task**:
   - Mở bằng `?task=` (link từ thông báo); `?panel=evidence` thì cuộn thẳng tới phần minh chứng.
   - Gồm form sửa (gửi `version`, nếu bị 409 thì báo cần tải lại), lịch sử trạng thái (`/tasks/{id}/history`), `EvidencePanel` và `ReminderPanel`.
5. **Tạo task**: chỉ trưởng dự án mới gửi ưu tiên, người phụ trách và hạn chót. Với thành viên, các ô này bị khoá.
6. **Cài đặt dự án**: đổi tên, chuyển sang không gian khác, xoá (phải nhập đúng mã dự án).
7. **Tab Tổng quan / Báo cáo** (`components/ProjectInsights.jsx`): tính từ dữ liệu đã tải; biểu đồ burndown lấy số liệu từ `burndownSeries`.

---

## 6. Sprint 4 — chi tiết hai component

### 6.1 `EvidencePanel.jsx`
- Khi mở, tải danh sách `GET /tasks/{id}/attachments` và chính sách tệp `loadFilePolicy()`. Chính sách chỉ tải một lần cho cả phiên và có giá trị mặc định nếu lỗi.
- Chọn nhiều tệp hoặc kéo thả vào vùng `.ev-drop`, sau đó chạy `uploadMany`:
  1. Kiểm tra còn chỗ (số tệp tối đa mỗi task).
  2. Gọi `checkFile` cho từng tệp (đuôi, rỗng, kích thước).
  3. Tải lần lượt từng tệp: `fileToBase64` (dùng `FileReader`, không tràn bộ nhớ) rồi `POST /tasks/{id}/attachments`.
  4. Danh sách `queue` hiện trạng thái từng tệp: đang tải, xong hoặc lỗi kèm lý do.
- Mỗi tệp có nút **Mở** (ảnh và PDF mở inline), **Tải về** (`?download=1`) và **Xoá** (có xác nhận). Nút xoá hiện theo `item.canDelete` mà server trả về.
- Máy chủ vẫn kiểm tra lại toàn bộ, kể cả nội dung tệp. Kiểm tra ở trình duyệt chỉ để báo lỗi sớm.

### 6.2 `ReminderPanel.jsx`
- `GET /tasks/{id}/reminder` trả về `enabled`, `intervalMinutes`, `startAt`, `dueAt`, `nextAt`, `lastSentAt`, `autoDueSoon`, `autoOverdue`, `dueSoonMinutes`.
- Mỗi lần đổi công tắc, chu kỳ hoặc mốc bắt đầu thì gọi `PUT /tasks/{id}/reminder` ngay; lỗi thì tải lại giá trị cũ.
- Ngày giờ nhập qua `DateTimeField` (`lib/date-fields.mjs`). Hàm `toVnLocalISO` và `fromVnLocalISO` (`lib/vn-datetime.mjs`) quy đổi giữa UTC và giờ Việt Nam.

---

## 7. `lib/` — tiện ích

| File | Nội dung |
|---|---|
| `api.mjs` | Gọi API, CSRF, `ApiError` |
| `constants.mjs` | `TASK_STATUSES`, `TASK_PRIORITIES`, `PROJECT_ROLES`, `TASK_TRANSITIONS`, `allowedTransitions`, `statusMeta`, `priorityMeta`, `formatDateTime`, `formatDate`, `dueMeta`, `initials`, `avatarClass` |
| `ui.mjs` | Định dạng ngày theo giờ VN (`vnDate`, `vnTime`, `vnDayLine`, `vnDayMonth`), `relativeTime`, `daysUntil`, nhóm hạn (`DUE_BUCKETS`, `dueBucket`, `dueText`), `formatBytes`, `pct`, nhãn nhật ký (`AUDIT_LABELS`), dự án gắn sao và lựa chọn lưu ở `localStorage` (`readStars`, `toggleStar`, `readPref`, `writePref`), `sprintPace`, `pickNextTask` |
| `vn-datetime.mjs` | Quy đổi giờ Việt Nam ↔ UTC: `toVnLocalISO`, `fromVnLocalISO`, `formatVnDate`, `formatVnTime` |
| `date-fields.mjs` | `DateField`, `TimeField`, `DateTimeField`: ô nhập hiển thị DD-MM-YYYY và HH:mm, mở bộ chọn gốc của trình duyệt bằng `showPicker()` (lỗi thì thử `click()`, rồi `focus()`) |
| `files.mjs` | `DEFAULT_POLICY`, `loadFilePolicy`, `checkFile`, `fileToBase64`, `humanSize`, `extensionOf` |
| `events.mjs` | Sự kiện `WORKSPACES_CHANGED` để các phần khác tải lại |
| `select.mjs`, `style.mjs`, `DCLogic.mjs` | Ô chọn theo thiết kế, chuyển chuỗi style, lớp nền cho component theo thiết kế |

---

## 8. CSS

| File | Nội dung |
|---|---|
| `design.css` | Hệ thiết kế gốc: biến màu (`--ink`, `--line`, `--primary`…), tiện ích (`.row`, `.col`, `.g8`…), nút, form, bảng, Kanban, drawer |
| `component-styles.css`, `globals.css`, `ux.css` | Nền cơ bản và các tinh chỉnh nhỏ |
| `sprint.css` | Phần bổ sung từ Sprint 1 đến 4 (thẻ dự án, sprint, bộ lọc, vùng kéo thả minh chứng…) |
| `theme.css` | Hệ thị giác mới (nền xám dịu, màu nhấn đất nung #C93C12), ghi đè token của `design.css` |
| `shell.css` | Sidebar, thanh trên cùng, bottom nav, bảng lệnh, drawer, chuyển động |
| `screens.css` | Style riêng từng màn: đăng nhập, tổng quan, việc của tôi, dự án, quản trị |

Quy ước đặt tên class ngắn: `btn btn-p` (nút chính), `btn-g` (nút nền trong), `btn-d` (nguy hiểm), `card`/`card-h`/`card-b`, `field`/`lbl`/`input`/`select`, `hint`, `err`, `skel` (khung xương khi đang tải), `sr` (chỉ cho trình đọc màn hình).

---

## 9. Chuẩn danh sách (phân trang, tìm kiếm, lọc)

Mọi danh sách mới phải theo chuẩn này. Trang **Thông báo** là mẫu tham khảo.

**Backend:** dùng `backend/Services/Paging.cs`.
- Action nhận tham số `[FromQuery] ListQuery query`. API đọc được `?page=&pageSize=&q=&filter=`.
  - `pageSize` bị giới hạn từ 1 đến 100.
  - `q` được cắt khoảng trắng và giới hạn 100 ký tự.
- Tìm kiếm: `EF.Functions.ILike(cột, Paging.Like(term), Paging.LikeEscape)`. Hàm `Paging.Like` escape `%`, `_` và `\`, nên người dùng gõ những ký tự này cũng không làm hỏng truy vấn.
- Luôn sắp thứ tự ổn định (có thêm khoá phụ, ví dụ `Id`) rồi gọi `.ToPagedAsync(query, selector, ct)`. Hàm này đếm tổng và lấy đúng một trang ngay trong SQL. Trang yêu cầu vượt quá thì trả về trang cuối.
- Phản hồi có dạng `{ items, page, pageSize, total, totalPages }`, có thể kèm `counts` (số đếm cho từng tab), gom bằng một truy vấn `GROUP BY`.

**Frontend:** dùng `lib/list-query.mjs` và `components/ListKit.jsx`.
- `const list = useListQuery('/duong-dan', { pageSize: 20 })`. Hook này:
  - giữ `page`, `pageSize`, `q`, `filter` trên URL, nên tải lại trang hoặc gửi link vẫn đúng trạng thái;
  - chờ người dùng ngừng gõ 300ms mới tìm (debounce);
  - huỷ request cũ bằng `AbortController` khi tham số đổi.
- Các component:
  - `SearchBox` (ô tìm kiếm có nút xoá);
  - `FilterTabs` (tab lọc kèm số đếm);
  - `Pagination` (khoảng đang xem, số trang có dấu ba chấm, chọn 20, 50 hoặc 100 dòng mỗi trang);
  - `ListBody` (bốn trạng thái: đang tải, lỗi kèm nút thử lại, rỗng, có dữ liệu).

**Các danh sách nên chuyển sang chuẩn này tiếp theo:** Việc của tôi, Backlog của dự án, Nhật ký kiểm toán và Tài khoản trong khu quản trị.

## 10. Chạy và build

```powershell
cd frontend
npm install
npm run dev
```

Lệnh `npm run dev` mở `http://127.0.0.1:3000`. `npm run build` dùng để kiểm tra lỗi biên dịch trước khi nộp. Nếu backend chạy ở địa chỉ khác thì đặt `BACKEND_URL` trước khi chạy.

## 11. Câu hỏi hay gặp

- **Vì sao gọi `/api/...` mà không gọi thẳng `:5052`?** Để trình duyệt chỉ làm việc với một origin. Nhờ vậy cookie phiên `HttpOnly` hoạt động bình thường, không cần cấu hình CORS, và backend vẫn kiểm tra Origin cùng CSRF như thường.
- **Ẩn nút trên giao diện có đủ an toàn không?** Không. Giao diện chỉ ẩn nút để người dùng đỡ bấm nhầm; mọi quyền đều được backend kiểm tra lại (`AccessService`).
- **Hai người cùng sửa một task thì sao?** Mỗi request sửa gửi kèm `version`. Người lưu sau nhận lỗi 409 và giao diện báo cần tải lại.
- **Giờ hiển thị có đúng không?** Có. API trả giờ UTC; `lib/vn-datetime.mjs` và `lib/ui.mjs` đổi sang `Asia/Ho_Chi_Minh` khi hiển thị, và đổi ngược lại khi gửi lên.
