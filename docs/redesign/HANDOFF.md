# Bàn giao: áp dụng giao diện mới (font Literata + Tổng quan mới)

Tài liệu này dành cho Claude Code (hoặc người) sửa mã nguồn của dự án **Hệ thống quản lý dự án** cho khớp với bản thiết kế đã duyệt trên Claude Design. Đọc hết mục 1–3 trước khi sửa dòng nào.

- Bản thiết kế gốc: https://claude.ai/artifact/LJe8AAp9fnyE41BXre5vVj (canvas, 12 màn).
- Bản sao từng màn để đối chiếu giá trị: `docs/redesign/canvas/*.dc.html`. Mỗi tệp là HTML với **style inline** — đó chính là đặc tả (màu, cỡ chữ, khoảng cách, bo góc). Dữ liệu trong `renderVals()` ở cuối tệp là **dữ liệu mẫu**, không phải API. Tệp tham chiếu `./support.js` của trình xem canvas nên không mở trực tiếp được trong trình duyệt; đọc như văn bản.

---

## 1. Hiện trạng repo

- Nhánh: `develop`. Có **56 thay đổi chưa commit** từ đợt redesign trước (sidebar theo vai trò, khu quản trị `/quan-tri/*`, màn đăng nhập Lottie, hệ token mới `theme.css`/`shell.css`/`screens.css`, backend Admin + `database/004_admin.sql`). Đợt này làm **tiếp trên các thay đổi đó**, không revert.
- `GIT_WORKFLOW.md` và `SPEC_CURSOR.md` đang hiện là *deleted* ở gốc repo và có bản trong `docs/`. Không tự xử lý — hỏi người dùng trước khi commit.
- **Không commit, không push** cho tới khi người dùng yêu cầu. Khi được yêu cầu, kết thúc commit message bằng:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01XZHpLQf7sQtETwr8vUmhuD
  ```
- Backend chưa từng được `dotnet build` sau đợt trước (môi trường soạn không có .NET). Việc đầu tiên: chạy `dotnet build` trong `backend/` và sửa lỗi biên dịch nếu có, rồi mới đụng tới frontend.
- Trước khi chạy backend phải chạy `database/004_admin.sql` bằng tài khoản superuser PostgreSQL (xem `database/README.md`).

## 2. Quy tắc bắt buộc

1. `frontend/AGENTS.md`: đây là **Next.js 16.4** — đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi dùng API của Next (đặc biệt `next/font`).
2. Giữ nguyên văn tiếng Việt như canvas. Không thêm chữ in hoa toàn bộ cho nhãn (ngoại lệ duy nhất: tên thương hiệu ở màn đăng nhập, mục 7).
3. **Mỗi vùng màn hình tối đa một nút cam** (`.btn-p`, `#C93C12`). Trên Tổng quan, nút cam duy nhất là “Gửi duyệt” trong ô “Nên làm trước”.
4. Không dùng nền tối, không gradient trang trí, không thêm thư viện UI. Biểu tượng vẫn là Phosphor qua `components/Icon.jsx`/`Sprite.mjs`.
5. Màu luôn đi kèm chữ (trạng thái, trễ hạn). Mọi con số có đơn vị và ngữ cảnh (“3 việc trễ”, không chỉ “3”).
6. Tôn trọng `prefers-reduced-motion`, giữ focus nhìn thấy được (`--ring`), không làm vỡ bố cục ở 390px.

## 3. Phạm vi và thứ tự làm

| # | Việc | Tệp chính | Màn canvas |
|---|------|-----------|-----------|
| A | Đổi font toàn hệ thống sang Literata | `app/layout.jsx`, `app/theme.css`, `app/design.css`, `package.json` | tất cả |
| B | Tinh chỉnh token “đỡ mỏi mắt” | `app/theme.css` | `HeThietKe.dc.html`, `TongQuan.dc.html` |
| C | Viết lại trang Tổng quan | `app/tong-quan/page.jsx`, `app/screens.css`, `components/ProjectInsights.jsx`, `components/Shell.jsx`, `components/AnnouncementBar.jsx` | `TongQuan.dc.html` |
| D | Chỉnh màn đăng nhập theo sửa đổi của người dùng | `app/dang-nhap/page.jsx`, `app/screens.css` | `Main.dc.html` |
| E | Rà các màn còn lại sau khi đổi font | xem mục 8 | các màn còn lại |
| F | Kiểm tra | — | — |

Làm theo thứ tự A → F; mỗi bước xong thì chạy `npm run build` một lần.

---

## 4. A — Font Literata

**Quyết định:** một họ chữ có chân **Literata** (TypeTogether, OFL) cho toàn bộ giao diện — tiêu đề lẫn chữ thân. Bỏ **Be Vietnam Pro** và **Newsreader**. Giữ **JetBrains Mono** chỉ cho mã việc (`DA-41`), phím tắt, mật khẩu tạm.

Lý do: Literata thiết kế cho đọc lâu trên màn hình, có subset `vietnamese` đầy đủ, có trục cỡ quang học `opsz` 7–72 nên chữ 12px vẫn rõ và tiêu đề 34px vẫn thanh. Một họ chữ thì không cần cặp serif/sans.

### 4.1 `app/layout.jsx`

- Xoá 4 dòng `import '@fontsource/be-vietnam-pro/...'`.
- Thay `Newsreader` bằng `Literata` từ `next/font/google`. Literata là font biến thiên: **không truyền `weight`**, truyền `axes: ['opsz']`. Kiểm tra chữ ký chính xác trong docs của Next 16 trước khi viết.
  ```js
  import { Literata, JetBrains_Mono } from 'next/font/google';
  const serif = Literata({
    subsets: ['latin', 'vietnamese'],
    style: ['normal', 'italic'],
    axes: ['opsz'],
    variable: '--font-literata',
    display: 'swap',
  });
  ```
- `className` của `<html>`: `${serif.variable} ${mono.variable}`.
- Sửa chú thích đầu tệp cho đúng (không còn nói về Be Vietnam Pro/Newsreader).
- `next/font/google` tải font **lúc build** — lần build đầu cần mạng. Nếu máy build không có mạng: dùng `@fontsource-variable/literata` (có `opsz`, có `vietnamese`) và import `@fontsource-variable/literata/opsz.css` + `opsz-italic.css`, đặt `--font-literata: 'Literata Variable'`.

### 4.2 `package.json`

Gỡ `@fontsource/be-vietnam-pro` khỏi `dependencies` (chạy `npm uninstall @fontsource/be-vietnam-pro` để cập nhật lockfile).

### 4.3 Biến CSS

- `app/theme.css` (khối `:root` đầu tệp):
  ```css
  --font: var(--font-literata), 'Literata', Georgia, 'Times New Roman', serif;
  --font-serif: var(--font);
  --font-mono: var(--font-jbmono), 'JetBrains Mono', ui-monospace, Consolas, monospace;
  ```
- `app/design.css` dòng 7 cũng khai báo `--font: 'Be Vietnam Pro', …` — đổi giống trên (theme.css nạp sau nên thắng, nhưng đừng để giá trị cũ nằm lại).
- Thêm vào `.app` và `.lg` (màn đăng nhập) trong theme/screens: `font-optical-sizing: auto; font-kerning: normal;`.
- Cột số liệu, phần trăm, giờ: giữ/thêm `font-variant-numeric: tabular-nums` (đã có lớp `.num`).
- Grep để chắc không sót: `grep -rn "Be Vietnam\|Newsreader\|font-newsreader" frontend/app frontend/components` phải trả về rỗng. `.paper` trong design.css dùng Times New Roman cho bản in — **giữ nguyên**.

### 4.4 Cỡ chữ (serif cần lớn hơn sans một chút)

| Vai trò | Cỡ / dòng | Đậm |
|---|---|---|
| Tiêu đề trang `.ptitle` | 30px / 1.2 (Tổng quan h1: 34px / 1.15, letter-spacing −0.01em) | 600 |
| Tiêu đề khối (h2 trong section) | 18px / 1.3 | 600 |
| Tiêu đề mục nổi bật (“Đính kèm minh chứng”, “Sprint 7 của dự án DA”) | 19px / 1.3 | 600 |
| Chữ thân `.app` | **14.5px / 1.6** (cũ 14 / 1.55) | 400 |
| Chữ phụ, meta | 13–13.5px | 400 |
| Chú thích nhỏ nhất | 12.5px (không dùng dưới 12px cho Literata) | 400 |
| Nút | 13–14px | 600 |
| Mã việc (mono) | 12–12.5px | 400 |

Literata rộng hơn Be Vietnam Pro: sau khi đổi, rà các chỗ `white-space: nowrap` + `text-overflow: ellipsis` (sidebar, hàng việc, bảng) xem có cắt chữ quá sớm không; nới cột nếu cần.

## 5. B — Token “đỡ mỏi mắt”

Sửa trong `:root` của `app/theme.css` (giữ tên biến, chỉ đổi giá trị):

| Biến | Cũ | Mới | Ghi chú |
|---|---|---|---|
| `--bg` | `#F4F6F8` | `#F3F5F7` | nền trang |
| `--ink` | `#18202B` | `#1E2733` | bớt gắt trên nền trắng (vẫn ~15:1) |
| `--line` | `#DEE3EA` | `#E3E7EC` | viền khối |
| `--line-soft` | `#EBEEF2` | `#EEF1F4` | vạch giữa các hàng |
| `--line-strong` | `#C3CBD6` | `#CDD4DD` | viền nút phụ |
| `--primary-text` | `#C93C12` | `#B0340F` | chữ liên kết (6.2:1) |
| `--r-lg` | `10px` | `12px` | bo khối; khối hero 14px |

Giữ nguyên: `--line-input #7D8796` (viền ô nhập cần ≥3:1), `--primary #C93C12`, toàn bộ màu trạng thái, xanh `#2457C5` cho “Đang làm” và chế độ quản trị.
Cập nhật luôn `viewport.themeColor` trong `layout.jsx` thành `#F3F5F7` và chú thích đầu `theme.css` (hiện còn ghi “giấy ấm” và tên font cũ).

Nguyên tắc bố cục mới (áp cho Tổng quan, khuyến khích cho các màn khác khi chạm tới): khoảng cách giữa các khối 24px (cũ 16–18px), tiêu đề khối không có vạch kẻ dưới — chỉ vạch mảnh giữa các hàng, bỏ biểu tượng trang trí cạnh tiêu đề khối, khối phụ không quan trọng (Hoạt động gần đây) đặt thẳng trên nền không cần khung.

---

## 6. C — Trang Tổng quan (`/tong-quan`)

Đặc tả đầy đủ: `docs/redesign/canvas/TongQuan.dc.html`. Mục tiêu: **một điểm nhấn** (khối “Hôm nay”), ít khung, mỗi danh sách có sẵn hành động.

### 6.1 Bố cục

```
┌ Sidebar ┐┌ Topbar: [thông báo bảo trì dạng dòng chữ] ……… [Tìm] [Tạo việc] [chuông] [avatar] ┐
│         ││ ┌───────────── Khối “Hôm nay” (1 khung, bo 14px, 2 cột) ─────────────┐ │
│         ││ │ Trái: lời chào · câu tóm tắt · 4 nút lọc nhanh · ô “Nên làm trước” │ │
│         ││ │ Phải (nền #FBFCFD, vạch trái): Nhịp sprint + cảnh báo + burndown   │ │
│         ││ └─────────────────────────────────────────────────────────────────────┘ │
│         ││ ┌ Việc của tôi (tab) ─────────────┐  ┌ Chờ bạn duyệt ───────┐            │
│         ││ │ hàng việc + nút hành động       │  │ mục + Duyệt/Trả lại │            │
│         ││ └─────────────────────────────────┘  └──────────────────────┘            │
│         ││ ┌ Dự án của tôi ──────────────────┐   Hoạt động gần đây (không khung)    │
└─────────┘└────────────────────────────────────────────────────────────────────────────┘
```

- Lưới dưới: cột trái `flex: 999 1 560px`, cột phải `flex: 1 1 340px`, `gap: 24px`, tự xuống dòng.
- Khối Hôm nay: `grid-template-columns: minmax(0,1fr) minmax(0,1.05fr)`; dưới 1100px chuyển 1 cột (cột phải xuống dưới, bỏ vạch trái, thêm vạch trên).
- `main` padding `8px 28px 56px`, `gap: 24px`.

### 6.2 Bỏ khỏi trang hiện tại

Hàng 4 KPI (`.kpis`), khối “Sprint đang chạy” dạng bảng, khối “Phân bố công việc” (`StatusStack`), nút “Tải lại”, `CountUp`. Thay “Tải lại” bằng tự tải lại khi cửa sổ được focus lại (`visibilitychange`) và sau mỗi hành động.

### 6.3 Dữ liệu

Giữ 4 lời gọi đang có, thêm 2:

| Nguồn | Dùng cho |
|---|---|
| `GET /overview` | `projects`, `activeSprints`, `myTaskCount` |
| `GET /my/tasks?pageSize=100` | việc của tôi, bucket trễ/hôm nay/tuần (`dueBucket` trong `lib/ui.mjs`) |
| `GET /me/review-queue` | Chờ bạn duyệt |
| `GET /me/activity?take=12` | Hoạt động (hiện 4–5 mục đầu) |
| **mới** `GET /invitations` | đếm lời mời cho nút lọc nhanh |
| **mới** `GET /projects/{projectId}/tasks?pageSize=100` của **sprint trọng tâm** | burndown thu nhỏ (dùng `burndownSeries` trong `ProjectInsights.jsx`) |

Không cần thêm API backend.

### 6.4 Cột trái khối Hôm nay

1. `h1` “Chào {tên},” — tên = từ cuối của `user.fullName` (giữ logic hiện tại).
2. Câu tóm tắt, `max-width: 46ch`, màu `--ink-2`, ghép từ dữ liệu, ví dụ: “Chủ nhật, 22 tháng 11. Bạn có 6 việc đang mở. Hai việc đã trễ hạn, nên xử lý trước.”
   - Ngày: viết thường thứ, tháng bằng chữ số (“22 tháng 11”) — thêm hàm vào `lib/ui.mjs` nếu `todayLine()` không đúng định dạng.
   - Không trễ: “Không có việc trễ hạn.” Không có việc mở: “Bạn chưa có việc nào đang mở.”
3. **Nút lọc nhanh** (chỉ hiện nút có số > 0; `/viec-cua-toi` hiện chỉ đọc `?view=review` — **thêm** đọc `?due=late|today|week` để đặt sẵn bộ lọc nhóm hạn), dạng pill cao 32px, bo 999px, số in đậm 700 đứng trước nhãn:
   - “{n} việc trễ hạn” → `/viec-cua-toi?due=late`, nền `#F8E3DF`, chữ `#8E2A23`, viền trong `#EFC4BD`.
   - “{n} đến hạn hôm nay” → `/viec-cua-toi?due=today`.
   - “{n} chờ bạn duyệt” → `/viec-cua-toi?view=review` (chỉ khi `queue.length`).
   - “{n} lời mời vào dự án” → `/thong-bao` (hoặc nơi đang hiển thị lời mời).
   - Ba nút sau: nền trắng, chữ `--ink`, viền trong `#DCE1E7`.
4. **Ô “Nên làm trước”** (đẩy xuống đáy cột bằng `margin-top: auto`; nền `#F7F8FA`, bo 10px, padding 14×16):
   - Nhãn “Nên làm trước” 13px `--ink-3`.
   - Mã việc (mono 12.5px) + tiêu đề 19px/600.
   - Dòng meta: hạn (đỏ `#A8322A` 600 nếu trễ), mức ưu tiên, trạng thái (+ tiến độ tiêu chí nếu có dữ liệu; không có thì bỏ).
   - Nút: **[Gửi duyệt]** cam (hoặc nhãn theo trạng thái, xem 6.7) + **[Mở công việc]** nút phụ → `/du-an/{projectId}?task={id}`.
   - **Thuật toán chọn việc:** trong các việc đang mở của tôi, lấy nhóm ưu tiên đầu tiên có phần tử theo thứ tự: trễ hạn → đến hạn hôm nay → đang làm có hạn gần nhất → chưa làm có hạn gần nhất. Trong cùng nhóm, sắp theo `priority` (high > medium > low — `TASK_PRIORITIES` trong `lib/constants.mjs`) rồi `dueAt` tăng dần. Bỏ qua việc đang `review` (đang chờ người khác).
   - Không có việc nào: ô hiện “Không có việc nào cần làm ngay.” + nút phụ “Xem việc của tôi”.

### 6.5 Cột phải khối Hôm nay — “Nhịp sprint” (điểm nhấn)

**Chọn sprint trọng tâm:** trong `activeSprints`, ưu tiên sprint của dự án mà tôi là `manager`; nếu không có thì sprint có `endDate` gần nhất. Có nhiều hơn 1 sprint: thêm dòng nhỏ dưới khối “Còn 1 sprint khác: Sprint 2 của HACK” (link sang dự án đó). Không có sprint nào: cột phải hiện “Chưa có sprint nào đang chạy.”, trưởng dự án thấy thêm nút phụ “Tạo sprint” → `/du-an/{id}?tab=sprint`.

Nội dung:
- Tiêu đề “{sprint.name} của dự án {projectCode}” 19px/600; dưới là “{dd/MM} – {dd/MM}, ngày thứ {d} trên {N}” 13px `--ink-3`. Liên kết “Báo cáo sprint” bên phải → `/du-an/{projectId}?tab=reports`.
- **Hai thanh ngang** cao 12px, bo 6px, nền `#E9EDF1`, nhãn trái + phần trăm phải (tabular-nums):
  - “Thời gian đã qua” — màu `#A9B3C1`.
  - “Việc đã xong, {done} trên {total}” — màu `#2457C5`, phần trăm cũng tô xanh. Nếu đang chậm, đoạn từ `done%` tới `elapsed%` tô sọc `repeating-linear-gradient(135deg, #F3D9A6 0 4px, #FBF0D9 4px 8px)` để thấy khoảng hụt.
- **Công thức** (ngày tính theo giờ Việt Nam, dùng helper ngày trong `lib/ui.mjs`/`lib/vn-datetime.mjs`):
  ```
  N        = số ngày từ startDate tới endDate, tính cả hai đầu
  d        = clamp(hôm nay − startDate + 1, 0, N)
  elapsed  = d / N
  donePct  = total ? done / total : 0
  behind   = round(total × elapsed − done)          // số việc chậm so với kế hoạch tuyến tính
  pace     = d ? done / d : 0                        // việc/ngày
  leftAtEnd= max(0, round(total − done − pace × (N − d)))
  ```
- **Lời nhắc** (hộp nền `#FBF0D9`, chữ `#6B4200`, biểu tượng `warn` màu `#8A5300`, bo 8px) chỉ hiện khi `behind ≥ 2` hoặc `elapsed − donePct ≥ 0.15`:
  “Chậm khoảng {behind} việc so với kế hoạch. Giữ nhịp hiện tại thì hết sprint còn {leftAtEnd} việc chưa xong.”
  Nếu là trưởng dự án và `leftAtEnd > 0`, nối thêm: “— cân nhắc chuyển {mã 1–2 việc chưa làm, ưu tiên thấp nhất} sang sprint sau.”
  Đúng hoặc nhanh hơn kế hoạch: hộp nền `#E3F3EA`, chữ `#1F7A4D`, biểu tượng `check`: “Đúng kế hoạch.” / “Nhanh hơn kế hoạch {n} việc.”
- **Burndown thu nhỏ** (viewBox 320×104, rộng 100%): thêm biến thể vào `Burndown` trong `ProjectInsights.jsx` (prop `variant="pulse"`), hoặc component mới `SprintPulseChart`:
  - Đường kế hoạch: nét đứt `#A9B3C1` 1.5px, `4 4`, từ (0, total) tới (N, 0).
  - Đường thực tế: `#2457C5` 2.25px, bo góc tròn, từ ngày 0 tới ngày `d`.
  - Dự báo: nét chấm `#2457C5` 1.5px `2 4`, độ mờ .7, từ điểm hôm nay tới (N, leftAtEnd).
  - Vạch “Hôm nay”: dọc `#C93C12` 1px, nhãn “Hôm nay” 10.5px `#B0340F`; chấm tròn r=4 nền trắng viền xanh tại điểm hôm nay.
  - Nhãn trục chỉ có ngày đầu và ngày cuối (10.5px `--ink-3`). Chú giải bên dưới: “Việc còn lại” (vạch xanh), “Kế hoạch” (vạch đứt).
  - `role="img"` + `aria-label` mô tả bằng chữ: “Burndown {sprint}: còn {r} việc ở ngày {d}, đường kế hoạch là {p} việc”.
  - Đang tải tasks: khung xám nhạt cao 104px (`.skel`). Sprint 0 việc: bỏ biểu đồ, hiện “Sprint chưa có công việc.”

### 6.6 “Việc của tôi” (khối trái dưới)

- Đầu khối: h2 “Việc của tôi” + tab `role="tablist"`: **Trễ hạn {n}** (số màu `#A8322A`) · **Hôm nay {n}** · **7 ngày tới {n}** · **Tất cả {n}**. Tab đang chọn nền `#EEF1F5`, chữ `--ink`; tab khác nền trong suốt, chữ `--ink-3`; cao 30px, bo 6px. Mặc định chọn tab đầu tiên có việc. Lưu tab đã chọn bằng `writePref('ov.tab')`.
- Hàng (`min-height: 52px`, vạch trên `--line-soft`, lưới `64px | 1fr | 108px | 116px | 112px`, gap 14px):
  mã (mono 12px) · tiêu đề 500 + dòng phụ “{tên dự án}, {ưu tiên viết thường}” 12.5px · `StatusPill` (cao 24px) · hạn (đỏ đậm nếu trễ) · **nút hành động** phụ cao 30px.
- Bấm vào hàng (ngoài nút) → `/du-an/{projectId}?task={id}`. Nút hành động không được nổi bọt lên hàng (`stopPropagation`).
- Tối đa 8 hàng; cuối khối là liên kết “Mở danh sách đầy đủ” → `/viec-cua-toi` (kèm `?due=` theo tab).
- Dưới 720px: lưới 2 dòng (mã + tiêu đề / trạng thái + hạn + nút).

### 6.7 Hành động trên việc (dùng chung cho 6.4 và 6.6)

API: `POST /tasks/{id}/status` với `{ status, version }` (`ChangeTaskStatusRequest`; backend kiểm trong `TasksController.ChangeStatus`). Dùng `allowedTransitions(status, isManager)` trong `lib/constants.mjs` để quyết định có hiện nút không, đừng viết lại bảng luồng. Luồng hợp lệ và nhãn nút:

| Trạng thái hiện tại | Nút | Chuyển sang |
|---|---|---|
| `todo` (Chưa làm) | Bắt đầu | `doing` |
| `doing` (Đang làm) | Gửi duyệt | `review` |
| `review` (Chờ duyệt), người giao việc | — (chỉ chữ “Đang chờ duyệt”, không có nút) | — |

Xử lý lỗi theo mã backend trả về:
- `EVIDENCE_REQUIRED` (400): không báo lỗi chung chung — toast “Cần ít nhất một minh chứng trước khi gửi duyệt.” và mở luôn công việc ở mục minh chứng: `/du-an/{projectId}?task={id}&panel=evidence` (trang dự án đã đọc `?task=` ở `app/du-an/[projectId]/page.jsx` khoảng dòng 165 nhưng **chưa** đọc `panel` — thêm: khi `panel=evidence` thì mở drawer công việc và cuộn tới `EvidencePanel`).
- `409` do `version` cũ: toast “Công việc vừa được người khác cập nhật. Đã tải lại.” rồi tải lại dữ liệu.
- `403`: toast nguyên văn `message` từ server.
- Thành công: toast “Đã gửi duyệt DA-41.” / “Đã bắt đầu DA-35.” (cùng động từ với nút), cập nhật lạc quan rồi tải lại.
- Nút đang gửi: `disabled` + nhãn “Đang gửi…”.

### 6.8 “Chờ bạn duyệt” (khối phải trên)

- Chỉ hiện khi người dùng là trưởng dự án ở ít nhất một dự án (giữ điều kiện `isManager` hiện tại) **hoặc** `queue.length > 0`.
- Đầu khối: h2 + chữ phụ “cũ nhất {relativeTime}”.
- Mỗi mục: mã + tiêu đề 600; meta “{người gửi} gửi {relativeTime}, kèm {n} minh chứng”; 3 nút cao 30px:
  - **Duyệt** — nền `#E3F3EA`, viền `#B9DCC8`, chữ `#1F7A4D`, biểu tượng `check` → `review → done`.
  - **Trả lại** — nút phụ → `review → doing`. Hỏi lý do trong popover nhỏ (ô nhập tuỳ chọn); nếu backend chưa nhận lý do thì chỉ đổi trạng thái — **không** thêm trường API trong đợt này.
  - **Xem minh chứng** — nút ghost → `/du-an/{projectId}?task={id}&panel=evidence`.
- Thiếu quyền `task.approve` → server trả 403; hiện toast `message`. Rỗng: “Không có việc nào chờ duyệt.”

### 6.9 “Dự án của tôi” và “Hoạt động gần đây”

- Dự án: hàng 56px, lưới `52px | 1fr | minmax(140px,220px) | 96px | 110px`: mã · tên 600 + “Sprint 7, còn 4 ngày” hoặc “Chưa có sprint chạy” · thanh tiến độ 6px xanh + % · “{n} việc trễ” (đỏ 600) hoặc “Không trễ” (`--ink-3`) · vai trò (Trưởng dự án `#B0340F` / Thành viên `--ink-3`). Cả hàng là link sang dự án. Bỏ cột “Của tôi”.
- Hoạt động: **không khung**, padding ngang 4px; h2 + danh sách, mỗi mục vạch trên `--line`, chấm màu theo trạng thái mới, “{tên} chuyển {mã} sang {trạng thái}” + dòng phụ “{tiêu đề}, {relativeTime}”. Tối đa 5 mục.

### 6.10 Topbar và thông báo hệ thống

Canvas đặt thông báo bảo trì thành **một dòng chữ** bên trái topbar (biểu tượng `info` + câu, 13px `--ink-3`) thay cho dải banner, và nút “Tạo việc” là **nút phụ** (vì nút cam đã ở khối Hôm nay).
- `AnnouncementBar`: thêm biến thể `inline`. Loại `info` và `maintenance` hiện inline trong topbar ở mọi trang **khi trang không có breadcrumb** (Tổng quan truyền `crumbs={[]}`); loại `warning` và `critical` vẫn là banner như cũ. Vẫn cho ẩn (nút ×, nhớ trong localStorage như hiện tại).
- `Shell`: thêm prop `createVariant = 'primary' | 'secondary'` (mặc định `primary`); Tổng quan truyền `secondary`.
- Chuông: thay số đếm bằng chấm cam 8px có viền nền 2px khi có thông báo chưa đọc; `aria-label` vẫn ghi số (“Thông báo, 5 chưa đọc”).

### 6.11 Trạng thái phải có

Đang tải (khung xương cho khối Hôm nay cao 300px + 2 cột), lỗi (banner + “Thử lại”), người mới chưa có dự án (khối Hôm nay trái: lời chào + “Bạn chưa tham gia dự án nào.” + nút phụ “Tạo không gian”; cột phải ẩn), thành viên thường (không có “Chờ bạn duyệt”), không có sprint (6.5).

---

## 7. D — Màn đăng nhập (`/dang-nhap`)

Người dùng đã tự chỉnh trên canvas (`Main.dc.html`). Áp đúng các thay đổi:

1. Tên thương hiệu ở góc trái trên: chữ **“HỆ THỐNG QUẢN LÝ DỰ ÁN”** (viết hoa — quyết định của người dùng). Viết hoa bằng chính chuỗi hoặc `text-transform: uppercase` chỉ cho `.lg-brand`; không đổi `Logo` dùng chung ở chỗ khác.
2. `h1` “Chào mừng trở lại” **căn giữa** (`text-align: center`), Literata 34px/600, line-height 1.2, letter-spacing −0.015em; khối tiêu đề cao 56px (tức khoảng ~15px dưới chữ trước form).
3. **Bỏ đoạn mô tả** `.lg-sub` ở chế độ Đăng nhập. Ở chế độ “Tạo tài khoản” giữ câu mô tả hiện có vì nó mang thông tin (nếu người dùng không muốn thì bỏ nốt — ghi vào phần câu hỏi khi báo cáo).
4. **Bỏ** dòng “Phiên đăng nhập bảo vệ bằng cookie HttpOnly & CSRF” ở footer (`.lg-foot-r`). Footer chỉ còn “© 2026 Nhóm 8 · Đồ án Công nghệ phần mềm”.
5. **Bỏ** khối trích dẫn `.lg-quote` ở panel phải. Xoá CSS không còn dùng (`.lg-quote`, `.lg-qmark`, `.lg-foot-r`).
6. Giữ nguyên panel phải còn lại: nhãn sprint, cửa sổ bảng việc với `LoginLottie`, thẻ dòng thời gian DA-42.
7. Ô nhập, nút: font Literata (`font: inherit`), cao 44px, bo 10px như hiện tại.

## 8. E — Các màn còn lại

Các màn này trên canvas được dựng từ chính mã hiện tại; khác biệt chỉ là **font** và **token mục 5**. Sau khi làm A + B, mở từng màn so với canvas, sửa chỗ vỡ do Literata rộng hơn:

| Màn canvas | Route / thành phần |
|---|---|
| `Sidebar.dc.html` | `components/Shell.jsx`, `app/shell.css` |
| `ViecCuaToi.dc.html` | `app/viec-cua-toi/page.jsx` |
| `DuAn.dc.html` | `app/du-an/page.jsx` |
| `ChiTietDuAn.dc.html`, `BaoCao.dc.html` | `app/du-an/[projectId]/page.jsx` (tab Tổng quan, Báo cáo), `components/ProjectInsights.jsx` |
| `QuanTri.dc.html` | `app/quan-tri/page.jsx` |
| `QuanTriTaiKhoan.dc.html` | `app/quan-tri/tai-khoan/page.jsx` |
| `AdminSidebar.dc.html` | `components/AdminShell.jsx` |
| `HeThietKe.dc.html` | tham chiếu token, không có route |

Điểm hay vỡ: sidebar 248px (tên dự án dài), lưới cột cố định của hàng việc ở Việc của tôi (`72px … 120px`), nhãn trạng thái pill, bảng quản trị tài khoản. Không đổi bố cục các màn này trong đợt này.

---

## 9. F — Kiểm tra trước khi báo xong

1. `cd backend && dotnet build` — 0 lỗi.
2. `cd frontend && npm run build` — 0 lỗi, 0 cảnh báo mới về font.
3. Chạy app với dữ liệu seed (`scripts/seed-demo-sql.ps1`), đăng nhập tài khoản trưởng dự án và một tài khoản thành viên; với mỗi tài khoản mở: `/dang-nhap`, `/tong-quan`, `/viec-cua-toi`, `/du-an`, một dự án (tab Tổng quan + Báo cáo), `/quan-tri`, `/quan-tri/tai-khoan`.
4. Chụp màn hình Playwright ở 1440×900 và 390×844 cho `/dang-nhap` và `/tong-quan`, đặt cạnh ảnh canvas để so.
5. Thử trên Tổng quan: đổi tab; “Bắt đầu” một việc Chưa làm; “Gửi duyệt” một việc **chưa có minh chứng** (phải ra thông báo EVIDENCE_REQUIRED và mở đúng mục minh chứng); “Duyệt” và “Trả lại” trong hàng chờ; sprint không có việc; tài khoản chưa có dự án.
6. Dấu tiếng Việt hiển thị đúng ở 12.5px và 34px: “ẵ ặ ỗ ộ ữ ự Ủy ban nhân dân xã Nam Đàn”. Không có ô vuông/rơi về font dự phòng (kiểm tra tab Network: chỉ tải Literata + JetBrains Mono).
7. Bàn phím: Tab đi qua nút lọc nhanh → Gửi duyệt → Mở công việc → tab → từng nút hàng; focus nhìn thấy. Bật `prefers-reduced-motion` không còn chuyển động.
8. Tương phản: chữ trên nền pill/hộp cảnh báo ≥ 4.5:1 (giá trị trong tài liệu này đã đạt; nếu đổi màu phải đo lại).
9. `grep -rn "Be Vietnam\|Newsreader" frontend` rỗng.

Báo cáo lại cho người dùng: đã đổi gì (theo mục A–E), ảnh chụp so sánh, những điểm còn hỏi (mục 7.3), và **chưa commit**.

---

## Phụ lục — Bảng màu dùng trên Tổng quan

| Dùng cho | Màu |
|---|---|
| Nền trang | `#F3F5F7` |
| Khối | `#FFFFFF`, viền `#E3E7EC` |
| Cột phải khối Hôm nay | `#FBFCFD` |
| Ô “Nên làm trước” | `#F7F8FA` |
| Vạch giữa hàng | `#EEF1F4` |
| Chữ chính / phụ / mờ | `#1E2733` / `#3C4757` / `#5C6878` |
| Nút cam / di chuột | `#C93C12` / `#B0340F` |
| Liên kết | `#B0340F` |
| Đang làm, thanh tiến độ, burndown | `#2457C5` (nền `#E8EFFC`) |
| Thời gian đã qua | `#A9B3C1` trên `#E9EDF1` |
| Chậm kế hoạch | nền `#FBF0D9`, chữ `#6B4200`, sọc `#F3D9A6` |
| Trễ hạn | `#A8322A` (pill nền `#F8E3DF`, chữ `#8E2A23`) |
| Duyệt | nền `#E3F3EA`, viền `#B9DCC8`, chữ `#1F7A4D` |
| Vạch “Hôm nay” | `#C93C12` |
