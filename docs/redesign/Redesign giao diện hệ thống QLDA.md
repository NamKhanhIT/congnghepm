# Dựng lại giao diện QLDA quanh vai trò và dữ liệu

Các trang của "Hệ thống quản lý dự án" trông trống không phải vì thiếu dữ liệu. Nguyên nhân là phần khung giao diện (shell) và bố cục chưa dùng tới dữ liệu đã có. Cơ sở dữ liệu đang lưu sẵn `completed_at`, `joined_at`, lịch sử trạng thái, số minh chứng, commit và push GitHub, nhưng giao diện chưa hiển thị các trường này. Sidebar chỉ có 3 mục. Trang thì giãn hết chiều ngang mà không đặt `max-width`. Nhiều tab chỉ chứa 1–2 thẻ. Hướng sửa gồm bốn phần. Thứ nhất, dùng một sidebar ngắn, thay đổi theo ngữ cảnh (đầu sidebar là bộ chuyển không gian, tiếp theo là các mục cá nhân, rồi danh sách dự án), còn các chức năng Scrum chuyển thành **tab ngang trong trang dự án**, giống cách Jira 2025 và Plane Navigation 2.0 đang làm. Thứ hai, trang nào cũng phải trả lời "việc gì cần tôi chú ý ngay" bằng một hàng KPI, một danh sách gọn và một cột ngữ cảnh. Thứ ba, tách **khu "Quản trị hệ thống" thành ứng dụng riêng tại `/quan-tri`**. Khu này chỉ mở được sau khi người quản trị nhập lại mật khẩu, chỉ được xem siêu dữ liệu (metadata) chứ không xem nội dung dự án, và cần thêm khoảng 5 thay đổi schema. Thứ tư, trang đăng nhập mượn bố cục Kestrel nhưng **bỏ hết các nút mà backend không hỗ trợ**: OAuth, magic link, "ghi nhớ 30 ngày". Panel phải là một hoạt ảnh dotLottie đặt trong khung "cửa sổ sản phẩm". Về hệ thị giác, đề xuất nền giấy ấm với **một màu nhấn đất nung `#C2541B`** (chữ trắng trên nền này đạt 4,59:1), font Be Vietnam Pro cho UI, Newsreader cho tiêu đề và JetBrains Mono cho mã task, cùng bộ icon Phosphor nạp vào sprite đang có. Cần nhớ ba điều. (1) Bản sao dự án **không có `backend/Controllers/`**, nên mọi endpoint chỉ được suy ra từ lời gọi ở frontend và từ SPEC. (2) Tài liệu UML hiện ghi rõ "**Không thêm Admin hệ thống**", nên khi thêm vai trò quản trị phải cập nhật cả báo cáo. (3) Lỗi logic ở ma trận phân quyền phải được sửa trước khi điều hướng được dựng theo quyền.

> Quy ước độ chắc chắn dùng trong báo cáo: **[KC]** là đã kiểm chứng trực tiếp trong mã, tài liệu hoặc nguồn web. **[ĐX]** là đề xuất hoặc suy luận thiết kế. **[CXM]** là chưa xác minh được (thường do bản sao thiếu controller, hoặc chưa xem trước được hoạt ảnh). Mọi đường dẫn tệp dự án đều tính từ `/home/claude/project_context/`.

## Trang trống vì shell bỏ phí dữ liệu, không phải vì thiếu dữ liệu

Toàn bộ giao diện được **kế thừa nguyên bộ thiết kế "Văn phòng thông minh cấp xã — UBND xã Nam Đàn"** [KC]. Phần đầu `design.css` vẫn ghi dòng này. Bộ thiết kế đó dùng màu navy `#1B4380`, font Be Vietnam Pro 15px và sprite Lucide nét 2px, và còn kéo theo nhiều CSS không dùng tới như lịch, "soạn văn bản", "bàn giao" ([design.css](frontend/app/design.css)). Sidebar chỉ có "Tổng quan / Việc của tôi / Dự án", tiếp đó là danh sách mọi workspace với cùng một icon thư mục. Chân sidebar chỉ là một dòng giải thích thụ động: "Phạm vi của bạn – Chỉ thấy dự án bạn là thành viên." ([Shell.jsx](frontend/components/Shell.jsx)) [KC]. Có 6 nguyên nhân gây cảm giác trống, đều đã đối chiếu với mã nguồn:

1. Nội dung giãn toàn chiều rộng mà không có `max-width` (`.page{padding:24px 28px 56px}`).
2. Tab Phân quyền và tab GitHub chỉ có 1–2 thẻ.
3. Thẻ "Mời thành viên" chỉ chứa một đoạn gợi ý và một nút.
4. Ô trạng thái rỗng `statebox` có padding 44px.
5. Form tạo mới là thẻ inline, đẩy nội dung xuống dưới thay vì mở dạng drawer.
6. Không trang nào có cột ngữ cảnh phụ như hoạt động gần đây, hạn sắp tới hay sprint hiện tại.

Phần đáng chú ý là **dữ liệu để lấp đầy trang đã có sẵn trong DB** [KC]:

- **Task:** có `created_by`, `created_at`, `completed_at`, đủ để tính cycle time và thông lượng.
- **Thành viên:** có `joined_at` ở cả workspace lẫn dự án.
- **Lịch sử trạng thái:** bảng `task_status_history` lưu đủ để suy ra burndown mà không cần bảng snapshot.
- **Thông báo:** `notifications.actor_id`/`project_id` đủ để dựng feed "Hoạt động gần đây".
- **GitHub:** `github_pushes` (nhánh, force-push) và `github_deliveries` chưa được trang nào hiển thị.
- **Có sẵn mà chưa dùng:** CSS `.workload-row/.workload-track` cho biểu đồ khối lượng theo thành viên đã nằm trong `ux.css`, nhưng chưa trang nào dùng ([001_init.sql](database/001_init.sql), [002_sprint3.sql](database/002_sprint3.sql), [ux.css](frontend/app/ux.css)).

Ngược lại, schema **không có story point, epic, nhãn, ước lượng giờ hay bình luận** [KC]. Vì vậy thiết kế mới không được giả định có velocity tính theo điểm. Nếu cần một chỉ số tương tự thì gọi đúng tên: "số công việc hoàn thành mỗi sprint".

Các lỗi và khoảng trống dưới đây ảnh hưởng trực tiếp tới thiết kế. Nên xử lý chúng trước hoặc cùng lúc với phần giao diện:

| # | Vấn đề | Bằng chứng | Hệ quả cho redesign |
|---|---|---|---|
| 1 | Ghi đè quyền **chỉ thu hồi được, không cấp thêm được**. `HasPermissionAsync` trả `false` ngay nếu quyền không mặc định cho vai trò (`if (!defaultGranted) return false;`), nhưng `GetMatrixAsync` lại hiển thị ô `granted=true` là "Được cấp" | [AccessService.cs](backend/Services/AccessService.cs) dòng 53–63 [KC] | Ma trận đang hiển thị sai so với quyền thực tế. Cần sửa backend để ghi đè `true` có hiệu lực, hoặc khoá các ô vượt quyền của vai trò |
| 2 | UI dự án **không đọc ma trận quyền**. Mọi nút dựa vào `canManage = project?.role === 'manager'` | [du-an/[projectId]/page.jsx](frontend/app/du-an/[projectId]/page.jsx) dòng 142 [KC] | Muốn tab và nút hiện theo quyền thì cần endpoint "quyền hiệu lực của tôi" (`GetEffectivePermissionsAsync` đã có ở service) |
| 3 | Mobile ≤760px ẩn sidebar. CSS bottom-nav `.bnav` có nhưng Shell **không render** | [design.css](frontend/app/design.css) dòng 494–497, 519–523 [KC] | Trên điện thoại không còn điều hướng chính. Phải render bottom-nav |
| 4 | Không có vai trò quản trị hệ thống ở bất kỳ tầng nào. Spec UML ghi "Không thêm Admin hệ thống" | [spec UML](docs/superpowers/specs/2026-11-15-uml-use-cases-and-sequences-design.md) dòng 29 [KC] | Console admin cần thêm schema, policy và tài liệu (tác nhân và use case mới) |
| 5 | FK tới `users(id)` không có `ON DELETE`, và không bảng nào có `deleted_at` | [001_init.sql](database/001_init.sql) [KC] | Admin chỉ nên **Khoá** tài khoản. Chỉ cho "Xoá" khi tài khoản chưa tạo dữ liệu gì |
| 6 | `sessions` không lưu IP, user-agent hay `last_seen` | [001_init.sql](database/001_init.sql) dòng 14–24 [KC] | Màn "Phiên đăng nhập" và "Lịch sử đăng nhập" cần thêm cột |
| 7 | Backend auth chỉ có register/login/me/logout. Không có OAuth, đặt lại mật khẩu, magic link hay remember-me. Phải không tiết lộ tài khoản có tồn tại hay không | [SPEC_CURSOR.md](docs/SPEC_CURSOR.md) dòng 76, 108–110 [KC] | Trang login không được có nút mạng xã hội hay "gửi link đăng nhập" |
| 8 | Có quyền (và có thể có backend) nhưng **thiếu UI**: thêm thành viên workspace (SPEC có `POST /api/workspaces/{id}/members`), đổi tên workspace, đổi vai trò thành viên dự án, xoá task, sửa Sprint, kết nối/ngắt GitHub, xem commit trên task, Burndown, xuất dữ liệu, tìm kiếm toàn cục (CSS `.tsearch` có nhưng không render) | Audit các page [KC]. Endpoint backend [CXM] | Bố cục mới phải chừa sẵn chỗ cho các chức năng này |
| 9 | Đăng nhập xong chuyển về `/du-an` thay vì `/tong-quan`. Breadcrumb không bấm được. Tab dự án không đồng bộ với URL. Task tải `pageSize=100` rồi lọc phía client | [dang-nhap/page.jsx](frontend/app/dang-nhap/page.jsx), [Shell.jsx](frontend/components/Shell.jsx) [KC] | Nên sửa: điều hướng sau đăng nhập, breadcrumb thành link, `?tab=` trên URL |
| 10 | Copy lộ nguồn gốc ("kế thừa bộ thiết kế Văn phòng thông minh cấp xã"). Tên sản phẩm lệch nhau giữa sidebar ("Phần mềm…") và title ("Hệ thống…"). Câu "Dùng email và mật khẩu đã được cấp." mâu thuẫn với việc người dùng tự đăng ký được | [dang-nhap/page.jsx](frontend/app/dang-nhap/page.jsx) dòng 54–79 [KC] | Thống nhất tên "Hệ thống quản lý dự án" (viết tắt QLDA) và viết lại copy |
| 11 | Thông báo loại `comment` đã có icon nhưng chưa có tính năng bình luận. Chưa có trang danh sách thông báo đầy đủ, chỉ có popover 30 mục | [NotificationBell.jsx](frontend/components/NotificationBell.jsx) [KC] | Thêm trang `/thong-bao`. Không thiết kế UI bình luận khi chưa có bảng dữ liệu |

## Một sidebar ngắn theo ngữ cảnh, dự án mở ra thành tab ngang

### Vai trò ở dự án này là theo ngữ cảnh, nên sidebar phải tính theo quyền chứ không theo "loại người dùng"

Một tài khoản có thể cùng lúc là Chủ không gian ở workspace A, Trưởng dự án ở dự án P1 và Thành viên ở dự án P2. Tài liệu cũng nói rõ "Chủ không gian làm việc không mặc nhiên có quyền truy cập mọi dự án" ([CNPM Nhóm 8 (1).md](docs/CNPM%20Nhóm%208%20(1).md) dòng 588–590) [KC]. Vì thế sẽ không có "menu cho trưởng dự án" cố định. Thay vào đó, **mọi người dùng thấy cùng một khung**, và vài mục chỉ xuất hiện khi người đó có vai trò phù hợp trong ngữ cảnh hiện tại. Cách làm này khớp với nguyên tắc của GitLab Pajamas: giữ tên và vị trí các mục cấp cao nhất nhất quán, chỉ thay đổi các mục con theo quyền. Pajamas cũng yêu cầu chỉ có hai cấp: "There is not a third level of depth" ([GitLab Pajamas](https://design.gitlab.com/usability/navigation-sidebar)). Các sản phẩm lớn đang đi theo cùng hướng. Jira 2025 có sidebar gồm For you, Recent, Starred, cấu hình được, và trong mỗi space là các tab ngang ([Atlassian Support](https://support.atlassian.com/navigation/docs/what-is-the-new-navigation-in-jira/)). Plane Navigation 2.0 chuyển toàn bộ tính năng của dự án từ cây sidebar lên **tab ngang trong dự án** để sidebar không phình ra khi số dự án tăng ([Plane blog](https://plane.so/blog/introducing-plane-navigation-2)). Atlassian giải thích rằng thanh trên cùng chỉ dành cho "universal actions like search and create" ([Atlassian design blog](https://www.atlassian.com/blog/design/designing-atlassians-new-navigation)). Mô hình này hợp với route `/du-an/[projectId]` hiện có, vì trang đó đã là một trang nhiều tab [ĐX].

### Thanh trên cùng và cây sidebar đề xuất

Thanh trên cùng cao 52px và giống nhau cho mọi người [ĐX]. Bên trái là breadcrumb **bấm được** (Không gian › Dự án › Sprint). Ở giữa là ô "Tìm kiếm… Ctrl K" mở bảng lệnh. Bên phải là nút chính duy nhất "+ Tạo công việc", chuông thông báo có số đếm, và menu avatar gồm Hồ sơ, Cài đặt cá nhân, *Quản trị hệ thống* (chỉ admin thấy) và Đăng xuất. Bảng lệnh và phím tắt kiểu "G rồi M" lấy cảm hứng từ Linear (Cmd/Ctrl+K, "G then I/M") ([Linear](https://linear.app/enablement/guide/navigating-linear)).

```
┌─────────────────────────────────────┐
│ [NH] Nhóm học tập CNPM        ▾     │  ← Bộ chuyển không gian (thay danh sách workspace phẳng)
│      Chủ không gian                 │     Dropdown: các không gian · + Tạo không gian mới
├─────────────────────────────────────┤     · Cài đặt không gian (chỉ owner)
│ ▣ Tổng quan                         │
│ ✉ Thông báo                    7    │  ← trang /thong-bao mới; badge = chưa đọc
│ ☑ Việc của tôi                 2    │  ← badge = trễ hạn + đến hạn hôm nay
│ ◎ Chờ tôi duyệt                4    │  ← CHỈ hiện nếu là Trưởng dự án ở ≥1 dự án
│ ○ Lời mời                      1    │  ← CHỈ hiện khi có lời mời đang chờ
├─ ĐÃ GẮN SAO ────────────────────────┤  ← ẩn cả nhóm khi rỗng
│ ■ QLDA · Sprint 7 · còn 4 ngày      │
├─ DỰ ÁN ───────────────────── [+] ───┤  ← [+] chỉ khi có quyền workspace.createProject / là owner
│ ■ DA  Hệ thống QLDA   ● Sprint 7    │     5–8 dự án gần nhất của không gian hiện tại
│ ■ WEB Website khoa                  │     (chỉ dự án mình là thành viên)
│   Xem tất cả dự án →                │
├─ KHÔNG GIAN ────────────────────────┤
│ ☺ Thành viên                        │  ← mọi thành viên workspace (owner mới có nút thêm)
│ ⚙ Cài đặt không gian                │  ← CHỈ owner
├─────────────────────────────────────┤
│ ⛨ Quản trị hệ thống                 │  ← CHỈ system admin, màu khác
│ « Thu gọn   ? Phím tắt              │
└─────────────────────────────────────┘
```

(Các ký hiệu trong sơ đồ chỉ để đánh dấu vị trí icon. Icon thật dùng bộ Phosphor, xem phần hệ thị giác.)

Sidebar rộng khoảng 248px và thu gọn được thành thanh icon 56px bằng Ctrl+[, giống phím tắt của Jira. Trạng thái thu gọn được lưu cho từng người dùng [ĐX]. Hai mục "Đã gắn sao" và "Gần đây" có thể lưu bằng `localStorage` trong giai đoạn đầu, rồi chuyển sang bảng `project_stars(user_id, project_id)` nếu cần đồng bộ giữa các thiết bị [ĐX]. Chip "Sprint 7 · còn 4 ngày" lấy từ `activeSprints[]` mà `/overview` đã trả về [KC về dữ liệu]. Shell hiện gọi `fetch('/api/workspaces')` mỗi lần đổi đường dẫn ([Shell.jsx](frontend/components/Shell.jsx) dòng 20–32) [KC]. Nên gom các lời gọi này thành một endpoint `GET /api/me/nav` trả về không gian, dự án, số đếm và cờ vai trò trong một lần, rồi cache lại [ĐX].

Trên mobile (≤760px), hãy render `.bnav` đã có sẵn CSS với 5 mục: Tổng quan · Việc của tôi · Dự án · Thông báo · Tài khoản. Sidebar đầy đủ mở dạng lớp phủ, theo cách của Pajamas ở màn hình hẹp [ĐX, dựa trên [Pajamas](https://design.gitlab.com/usability/navigation-sidebar)].

### Ai thấy gì: ma trận hiển thị theo vai trò

| Mục điều hướng | Thành viên dự án | Trưởng dự án | Chủ không gian | Quản trị hệ thống | Khoá quyền điều khiển |
|---|---|---|---|---|---|
| Tổng quan, Thông báo, Việc của tôi | ✓ | ✓ | ✓ | ✓ (với vai trò người dùng thường) | luôn có |
| Chờ tôi duyệt (sidebar) và chip "Chờ duyệt (n)" ở đầu trang dự án | — | ✓ | — | — | `task.approve` |
| Nút "+" ở nhóm Dự án | — | — | ✓ | — | `workspace.createProject` hoặc owner |
| Tab dự án: Tổng quan, Backlog, Bảng, Sprint, Thành viên | ✓ | ✓ | chỉ khi là thành viên dự án | chỉ khi là thành viên dự án | `project.view`, `task.view`, `sprint.view`, `member.view` |
| Tab Báo cáo | ✓ (mặc định) | ✓ | như trên | như trên | `project.viewStats` |
| Tab GitHub (xem, liên kết commit) | ✓ | ✓ | như trên | như trên | `github.view`, `github.linkCommit` |
| Tab Cài đặt dự án (thông tin, Phân quyền, kết nối GitHub, vùng nguy hiểm) | — | ✓ | như trên | như trên | `project.settings`, `member.viewPermissions`, `github.connect` |
| Cài đặt không gian, thêm thành viên không gian | — | — | ✓ | — | `RequireWorkspaceOwnerAsync` |
| Khu `/quan-tri` | — | — | — | ✓ (sau khi nhập lại mật khẩu) | `system_role='admin'` (mới) |

Bảng trên bám theo ma trận 39 quyền và mặc định của từng vai trò trong [ProjectPermissions.cs](backend/Services/ProjectPermissions.cs) [KC]. Ví dụ, thành viên mặc định có `project.viewStats` và `github.linkCommit` nhưng **không** có `member.viewPermissions`. Vì vậy tab Phân quyền nên chuyển vào trong Cài đặt, còn tab Báo cáo và GitHub vẫn hiển thị cho thành viên. Nguyên tắc của Jira và Taiga là **ẩn** mục quản trị với người không có quyền, không hiển thị ở dạng xám ([Atlassian Support](https://support.atlassian.com/navigation/docs/what-is-the-new-navigation-in-jira/), [Taiga](https://community.taiga.io/t/getting-started-quick-overview/161)). Dự án này nên làm theo. Tuy vậy, chỉ làm được như trên khi lỗi #1 và #2 trong bảng trước đã được sửa. Nếu chưa sửa, tab sẽ hiện theo vai trò trong khi quyền thực thi ở backend lại khác.

Nhãn tiếng Việt nên giữ nguyên các thuật ngữ Scrum quen thuộc như Backlog, Sprint, Burndown, theo cách MISA AMIS đang dùng ("Bảng làm việc (Boards)", "Trưởng dự án") ([MISA AMIS](https://amis.misa.vn/?p=51346)). Bộ nhãn đề xuất: Tổng quan · Thông báo · Việc của tôi · Chờ duyệt · Backlog · Bảng · Sprint · Báo cáo · Biểu đồ Burndown · Thành viên · Cài đặt · Đã gắn sao · Gần đây · Quản trị hệ thống.

## Mỗi trang trả lời "cần chú ý gì ngay" bằng số, không bằng khoảng trắng

Mẫu chung lấy từ trang Summary của Jira. Trang này có 4 thẻ "7 ngày qua" (hoàn thành, cập nhật, tạo mới, đến hạn 7 ngày tới), kèm Status overview, Recent activity, Priority breakdown và Team workload ([Atlassian Support: Summary view](https://support.atlassian.com/jira-software-cloud/docs/what-is-the-summary-view/)). Danh sách dùng hàng gọn: thang chiều cao hàng của Carbon là 24/32/40/48/64px, và hàng 64px chỉ dùng khi một ô có hai dòng ([Carbon](https://carbondesignsystem.com/components/data-table/style)). Biểu đồ theo khuyến nghị của NN/g: dùng thanh và đường, **tránh tròn, donut và gauge**, và màu chỉ để củng cố thông tin đã được thể hiện bằng cách khác ([NN/g](https://www.nngroup.com/articles/dashboards-preattentive/)). Thanh phân bố trạng thái xếp chồng ở trang Tổng quan hiện tại vì thế nên giữ lại. Quy tắc độ rộng [ĐX]: trang dữ liệu (bảng, backlog, danh sách) dùng chiều rộng linh hoạt; trang biểu mẫu và cài đặt giới hạn 720–960px. Form tạo mới chuyển sang **drawer bên phải**, không dùng thẻ inline. Trạng thái rỗng thu gọn còn một dòng và một CTA.

### Tổng quan (`/tong-quan`)

```
Tổng quan                                              [7 ngày ▾]  [+ Tạo công việc]
Thứ Bảy 22/11 · 3 việc đến hạn hôm nay · Sprint 7 (QLDA) còn 4 ngày
┌ Việc đang mở ┬ Trễ hạn ──┬ Đến hạn 7 ngày ┬ Chờ tôi duyệt* / Hoàn thành 7 ngày ┐
│ 12           │ 2         │ 5              │ 4                                  │
└──────────────┴───────────┴────────────────┴────────────────────────────────────┘
Sprint đang chạy  (mỗi dự án 1 dòng: tên sprint · mục tiêu · x/y việc · thanh % · còn N ngày · Burndown nhỏ)
┌ Việc của tôi sắp đến hạn (8–10 hàng 36px) ───────┬ Hoạt động gần đây (10 mục) ─────┐
│ Trễ hạn ▸ DA-012 Thiết kế API phiên · QLDA · 2 ng│ Mao chuyển DA-031 → Chờ duyệt   │
│ Hôm nay ▸ …                                       │ Quyền gắn commit a3f9… vào DA-20│
│ Tuần này ▸ …                       Xem tất cả →   ├ Lời mời đang chờ (nếu có) ──────┤
├ Dự án của tôi (bảng gọn) ─────────────────────────┤ Nhắc việc hôm nay               │
│ Mã · Tên · Sprint · Tiến độ · Quá hạn · Vai trò   ├ Khối lượng theo thành viên**    │
└───────────────────────────────────────────────────┴─────────────────────────────────┘
 * Trưởng dự án thấy "Chờ tôi duyệt", thành viên thấy "Hoàn thành 7 ngày".  ** chỉ trưởng dự án/owner.
```

Dòng phụ đề nêu **sự kiện cụ thể** thay cho lời chào chung chung. Lời chào chung chung là một dấu hiệu "AI slop" ([Kosta Canatselis](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c)). Khối "Dự án của tôi" đổi từ lưới thẻ sang bảng gọn, để không lặp lại y hệt trang `/du-an` (hiện hai trang dùng cùng một thẻ [KC]). Nguồn dữ liệu cho từng khối:

- **Hàng KPI:** `/overview` đã có `myTaskCount`, `myOverdueTasks`, `review`, `overdue` [KC]. Riêng "Đến hạn 7 ngày" tính phía client từ `/my/tasks`.
- **Hoạt động gần đây:** tạm dùng `GET /notifications`. Về lâu dài cần `GET /api/me/activity` [ĐX].
- **Burndown nhỏ:** cần endpoint mới tính từ `task_status_history` [ĐX]. Burndown chỉ hiển thị khi có dữ liệu thật. Một sparkline trang trí không mang dữ liệu sẽ bị xem là slop ([pixelslop](https://cdn.jsdelivr.net/npm/pixelslop@0.3.8/dist/skill/resources/ai-slop-patterns.md)).

### Việc của tôi (`/viec-cua-toi`)

Trang dùng bố cục hai vùng: **danh sách nhóm theo hạn** bên trái, **panel chi tiết** bên phải. Panel chi tiết dùng lại nội dung drawer task, nên người dùng không phải rời trang như nút "Mở" hiện nay (nút này chỉ mở trang dự án, không mở thẳng task [KC]). Các nhóm gồm Trễ hạn / Hôm nay / Tuần này / Sau đó / Chưa có hạn, mỗi nhóm có số đếm. Các phân đoạn trạng thái hiện có giữ lại: Tất cả, Chưa làm, Đang làm, Chờ duyệt, Hoàn thành. Thêm bộ lọc Dự án, Ưu tiên và Sắp xếp. Mỗi hàng 36px gồm: mã task (mono) · tiêu đề · chip dự án · trạng thái · ưu tiên dạng vạch · hạn tương đối ("Trễ hạn", "2 ngày nữa", đã có trong `dueMeta` [KC]) · số minh chứng. Trạng thái đổi ngay tại hàng qua menu, dùng `allowedTransitions` đã có. Thành viên chỉ đi được todo→doing→review; review→done vẫn chỉ trưởng dự án làm được ([constants.mjs](frontend/lib/constants.mjs) dòng 30–45) [KC]. Cách tách nhóm này học theo hai view mặc định "Active/Backlog" của Linear ([Linear Docs](https://linear.app/docs/default-team-pages.md)).

### Dự án (`/du-an`)

Có thể chuyển giữa **Bảng** (mặc định) và **Thẻ**, nhóm theo không gian, kèm ô tìm kiếm và sắp xếp. Các cột: Mã (mono) · Tên dự án · Không gian · Trưởng dự án · Sprint hiện tại ("Sprint 7 · còn 4 ngày") · Tiến độ (thanh và %) · Quá hạn · Thành viên (chồng avatar) · Vai trò của bạn · Cập nhật. "Tạo dự án" và "Tạo không gian" mở drawer, không đẩy nội dung xuống. Phần "Thêm dự án có sẵn vào không gian mới" giữ trong drawer tạo không gian [ĐX]. Trường tên Trưởng dự án, số thành viên và `updated_at` trong phản hồi `/projects` [CXM] có thể chưa có, nên sẽ cần bổ sung phía backend.

### Chi tiết dự án (`/du-an/[projectId]`): 8 tab, đồng bộ `?tab=` trên URL

Đầu trang gồm: tên dự án, mã dự án (mono), chip vai trò, sprint đang chạy kèm ngày, thanh tiến độ, chip "Chờ duyệt (n)" (dành cho trưởng dự án) và nút "+ Công việc". Chip vai trò thay cho dòng chữ "Phạm vi của bạn" ở chân sidebar [ĐX].

| Tab | Nội dung để trang "đầy" | Dữ liệu |
|---|---|---|
| **Tổng quan** (mới) | Bốn KPI 7 ngày theo kiểu Jira (hoàn thành, cập nhật, tạo mới, đến hạn). Thanh xếp chồng 4 trạng thái. Khối lượng theo thành viên (đang giữ / quá hạn). Phân bố ưu tiên. Hoạt động gần đây. Commit gần đây. Mục tiêu sprint | `created_at/updated_at/completed_at` có sẵn [KC]; tính được từ 100 task đã tải. Feed hoạt động cần `GET /projects/{id}/activity` [ĐX] |
| **Backlog** | Bảng hàng 36px, chia khu Sprint đang chạy / Sprint đã lên kế hoạch (thu gọn được) / Backlog. Cột: Mã · Tiêu đề · Người phụ trách · Ưu tiên · Hạn · Trạng thái · số minh chứng. Chọn nhiều để "Gán vào sprint" | `sprint_id IS NULL`, `PUT /tasks/{id}/sprint` có sẵn [KC] |
| **Bảng** | 4 cột Chưa làm / Đang làm / Chờ duyệt / Hoàn thành, đầu mỗi cột có số đếm. Đầu bảng ghi mục tiêu sprint và "còn N ngày". Thẻ gồm mã, tiêu đề tối đa 2 dòng, vạch ưu tiên, avatar, chip hạn, số tệp, số commit. Cột Chờ duyệt được làm nổi cho trưởng dự án. Có nút chuyển sang dạng **Danh sách** (gộp tab "Danh sách" cũ) | [TaskBoard.jsx](frontend/components/TaskBoard.jsx) [KC]. Số commit/tệp trên thẻ cần backend trả thêm [ĐX] |
| **Sprint** | Dòng thời gian các sprint. Thẻ sprint gồm mục tiêu, ngày, x/y, công việc mang sang sprint sau. Có **Sửa sprint** (đang thiếu UI) và Bắt đầu / Kết thúc | `sprint.edit` có quyền nhưng thiếu UI [KC]. Endpoint PATCH [CXM] |
| **Báo cáo** | Biểu đồ Burndown của sprint (xử lý trường hợp chưa có dữ liệu, theo yêu cầu Sprint 6). Số việc hoàn thành mỗi tuần. Thời gian chu kỳ (doing→done). Khối lượng theo thành viên. Nút "Xuất CSV" (`project.export`) | Suy ra từ `task_status_history` [KC về dữ liệu]. Endpoint mới [ĐX] |
| **Thành viên** | Bảng: avatar · tên · email · **vai trò dạng select** (`member.changeRole`, đang thiếu) · ngày tham gia (`joined_at`) · việc đang giữ · quá hạn · hoàn thành. Cột phải: form mời gọn và "Lời mời đã gửi" | `joined_at` có [KC]. PATCH vai trò [CXM] |
| **GitHub** | Thẻ repo và trạng thái. Khu "Commit chưa liên kết" (đã có). **Push gần đây** (`github_pushes`: nhánh, force-push). Số webhook nhận trong 24 giờ | Bảng có sẵn [KC] |
| **Cài đặt** (chỉ trưởng dự án) | Điều hướng con bên trái: Thông tin chung · Phân quyền (ma trận) · Tích hợp GitHub (**Kết nối/Ngắt**, đang thiếu) · Vùng nguy hiểm (chuyển không gian, xoá bằng cách nhập mã). Chiều rộng tối đa 880px | Phần tuỳ biến dự án đang là thẻ inline [KC] |

Drawer task bổ sung các mục sau: "Commit liên kết" (SHA rút gọn, message, tác giả, thời gian, link, theo đúng SPEC), dòng "Tạo bởi … lúc …, hoàn thành lúc …", và nút **Xoá công việc** khi có quyền `task.delete`. Drawer cũng mở được qua `?task=`, việc này đã chạy được [KC].

### Không gian (`/khong-gian/[workspaceId]`) và các trang phụ

Trang không gian gồm 3 tab: **Dự án · Thành viên · Cài đặt** (chỉ chủ không gian). Đầu trang có một dải số liệu: số dự án, thành viên, công việc đang mở, quá hạn. Tab Dự án dùng lại bảng của `/du-an` và thêm nút "Tạo dự án tại đây". Hiện danh sách rỗng chỉ ghi "Chưa có dự án", không có CTA [KC]. Tab Thành viên có **"Thêm thành viên theo email"**, ứng với `POST /api/workspaces/{id}/members` trong SPEC ([SPEC_CURSOR.md](docs/SPEC_CURSOR.md) dòng 111) [KC trong SPEC, CXM ở backend], kèm ngày tham gia và số dự án tham gia. Tab Cài đặt cho phép đổi tên, chuyển quyền chủ (luôn phải còn ít nhất một owner, theo SPEC dòng 71) và xem dự án đã gắn. Thêm trang **`/thong-bao`** liệt kê đầy đủ, lọc theo loại và dự án, có phân trang. Trang `/tai-khoan` thêm tab **"Bảo mật"** gồm đổi mật khẩu và danh sách phiên đăng nhập với nút "Đăng xuất thiết bị này". OWASP khuyên cho phép người dùng tự kết thúc phiên từ xa ([OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)). Tab này dùng chung cột `sessions.ip/user_agent/last_seen_at` với console admin.

## Khu "Quản trị hệ thống" là một ứng dụng riêng, mở sau khi nhập lại mật khẩu

### Tách khỏi app chính, đổi màu để luôn biết mình đang ở chế độ nào

Các console tham khảo đều đặt khu quản trị ở **một khu riêng, có lối vào và điều hướng riêng**. Plane dùng route `/god-mode` chỉ cho instance admin, gồm General, Email, Authentication, Workspaces, User management và Images ([Plane docs](https://developers.plane.so/self-hosting/govern/instance-admin)). GitLab yêu cầu "Enter Admin Mode" từ menu avatar. Admin Mode tự tắt sau 6 giờ, và khi ở ngoài chế độ này admin nhận lỗi 404 với dự án riêng tư mà họ không phải thành viên ([GitLab](https://docs.gitlab.com/administration/settings/sign_in_restrictions/)). Microsoft 365 có "Simplified view" dành cho tổ chức nhỏ ([Microsoft Learn](https://learn.microsoft.com/en-us/microsoft-365/admin/admin-overview/admin-center-overview)). Điều đó củng cố quyết định giữ console QLDA ở khoảng 6–8 mục.

Đề xuất cụ thể [ĐX]:

1. **Route và shell riêng.** Dùng route group `app/quan-tri/...` với `AdminShell.jsx` riêng. Lối vào là mục "Quản trị hệ thống" trong menu avatar và ở chân sidebar, chỉ hiện khi `user.systemRole === 'admin'`.
2. **Cổng nâng quyền.** Khi vào khu này, người dùng phải **nhập lại mật khẩu**. Hệ thống đặt `sessions.admin_elevated_until = now() + 30–60 phút` và xoay lại token phiên và CSRF, vì OWASP yêu cầu cấp lại session ID khi chuyển sang vai trò quản trị ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)).
3. **Dấu hiệu thị giác.** Dùng lại khối CSS `.admin .sidebar{background:#0F2A4A}` và `.zone-tag` còn sót trong `design.css`. Khối này đang không được JSX nào dùng ([design.css](frontend/app/design.css) dòng 426–443) [KC]. Chữ `#F5F1EA` trên nền navy `#0F2A4A` đạt **12,86:1**, chữ phụ `#A9B8CC` đạt 7,18:1 (tính theo công thức WCAG trong phiên này). Thêm một dải trên cùng ghi "Chế độ quản trị hệ thống", đặt tiền tố "[Quản trị]" cho `<title>`, và có link "← Về ứng dụng". Như vậy app người dùng mang tông giấy ấm với màu nhấn đất nung, còn khu admin mang tông navy cũ, và người dùng **không bao giờ nhầm** mình đang ở chế độ nào.

```
QUẢN TRỊ HỆ THỐNG                      ← dải nền navy, chip "Chế độ quản trị"
├ Tổng quan                         /quan-tri
├ NGƯỜI DÙNG
│  ├ Tài khoản                      /quan-tri/tai-khoan
│  ├ Nhập hàng loạt (CSV)           /quan-tri/tai-khoan/nhap        [NICE]
│  └ Quản trị viên                  (bộ lọc của Tài khoản)
├ DỮ LIỆU
│  ├ Không gian & dự án             /quan-tri/khong-gian
│  ├ Lưu trữ tệp                    /quan-tri/luu-tru               [NICE]
│  └ Sao lưu & xuất dữ liệu         /quan-tri/sao-luu               [NICE]
├ TRUYỀN THÔNG
│  ├ Thông báo hệ thống             /quan-tri/thong-bao
│  └ Email (SMTP)                   /quan-tri/email                 [NICE]
├ GIÁM SÁT
│  ├ Tình trạng hệ thống            /quan-tri/he-thong
│  ├ Nhật ký kiểm toán              /quan-tri/nhat-ky
│  └ Nhật ký lỗi                    /quan-tri/loi                   [NICE]
├ CẤU HÌNH
│  ├ Bảo mật & đăng nhập            /quan-tri/cau-hinh/bao-mat
│  └ Thông tin chung                /quan-tri/cau-hinh/chung
└ ← Về ứng dụng
```

### Danh mục module: màn hình, trường, hành động, mức ưu tiên

| Module | Màn hình và trường chính | Hành động | Mức |
|---|---|---|---|
| **Tổng quan hệ thống** | KPI: tài khoản (hoạt động / đã khoá / chưa xác thực email), số lượt đăng nhập 7 ngày (từ `sessions.created_at`), không gian, dự án, công việc (mở / quá hạn), dung lượng tệp (`SUM(size_bytes)`), lời mời chờ / hết hạn. Hai biểu đồ cột: người dùng mới mỗi tuần, công việc hoàn thành mỗi tuần. Thẻ tóm tắt tình trạng. Danh sách "Cần chú ý" ("3 tài khoản chưa xác thực email", "Bộ nhắc việc không chạy 10 phút", "Chưa sao lưu 2 ngày"). 10 hoạt động quản trị gần nhất | Bấm vào để đi tới module tương ứng | MUST |
| **Tài khoản: danh sách** | Cột: Họ tên và email · Trạng thái (Hoạt động / Đã khoá / Khoá tạm do đăng nhập sai) · Vai trò hệ thống · Số không gian / dự án · Email đã xác thực · Đăng nhập gần nhất · Ngày tạo. Lọc theo trạng thái, vai trò, xác thực, "không hoạt động >90 ngày". Tìm gần đúng theo tên và email | Khoá / Mở khoá / Xuất CSV hàng loạt. Bấm vào hàng để mở drawer | MUST |
| **Tài khoản: cấp mới** | Họ tên, Email, SĐT, Vai trò hệ thống, "Thêm vào không gian" kèm vai trò. Chọn "Tự sinh mật khẩu tạm" hoặc "Đặt mật khẩu". Ô "Bắt buộc đổi mật khẩu ở lần đăng nhập đầu" được tích sẵn | **Hiện mật khẩu tạm một lần** kèm nút Sao chép. Thêm "Gửi email" nếu SMTP hoạt động | MUST |
| **Tài khoản: chi tiết** | Các tab Thông tin · Không gian & dự án (chỉ metadata) · Phiên đăng nhập · Lịch sử đăng nhập · Nhật ký | Đặt lại mật khẩu (**thu hồi mọi phiên**). Buộc đăng xuất mọi thiết bị. Khoá / Mở khoá (map vào `is_active`, kèm thu hồi phiên). Mở khoá đăng nhập. Đánh dấu đã xác thực. Cấp / Thu hồi quyền quản trị. **Chặn khoá hoặc hạ quyền quản trị viên cuối cùng.** Xoá chỉ khi tài khoản chưa có dữ liệu ("Tài khoản đã tạo 12 công việc — hãy Khoá thay vì Xoá") | MUST |
| **Nhập hàng loạt CSV** | Mẫu tải về `ho_ten,email,so_dien_thoai,vai_tro,khong_gian`, lưu **UTF-8 có BOM** để giữ dấu tiếng Việt. Bước 1: xem trước và kiểm tra ("Dòng 3: email trùng"). Bước 2: xác nhận | Tải kết quả CSV kèm mật khẩu tạm của từng dòng (chỉ tải được một lần) | NICE, rất hợp để demo cấp tài khoản cho cả lớp |
| **Không gian & dự án** | Tên, mã, chủ sở hữu, số thành viên, số dự án / công việc, dung lượng, ngày tạo, hoạt động gần nhất. **Không hiển thị tiêu đề, mô tả task hay tệp** | Chuyển quyền chủ không gian (cứu hộ khi owner bị khoá). "Thêm tôi vào không gian": có ghi nhật ký và thông báo cho owner. Xuất CSV | MUST (chỉ metadata) |
| **Thông báo hệ thống** | Danh sách: nội dung, loại (Banner đầu trang / Chuông / Cả hai), mức độ (Thông tin / Cảnh báo / Bảo trì / Khẩn), đối tượng, khoảng thời gian, trạng thái (Nháp / Đã lên lịch / Đang hiển thị / Hết hạn). Form: tiêu đề, nội dung (chữ thường và link), mức độ, đối tượng (Tất cả / Chỉ quản trị viên / Thành viên không gian X), bắt đầu–kết thúc, cho phép tắt. **Xem trước trực tiếp**. Mẫu sẵn "Bảo trì: Hệ thống sẽ bảo trì từ {bat_dau} đến {ket_thuc}" | Đăng, lên lịch, kích hoạt lại tin hết hạn (giữ lịch sử như GitLab), tuỳ chọn đẩy vào chuông (`notifications.kind='system'`) | MUST |
| **Nhật ký kiểm toán** | Thời gian · Người thực hiện · Hành động (đã dịch, ví dụ "Khoá tài khoản") · Đối tượng · IP · Kết quả. Mặc định lọc 7 ngày gần nhất. Lọc theo người, loại hành động, đối tượng | Drawer hiển thị JSON metadata (trước/sau). Xuất CSV theo bộ lọc | MUST |
| **Tình trạng hệ thống** | Thẻ: Máy chủ API (uptime, phiên bản, môi trường) · CSDL (kết nối được không, độ trễ ms, phiên bản PostgreSQL, `pg_database_size`, mức migration 001/002/003) · Lưu trữ tệp (ghi được không, dung lượng trống) · **Bộ nhắc việc** (heartbeat, chuyển "Suy giảm" nếu quá 5 phút không chạy) · Email (đã cấu hình chưa, nút "Gửi email thử") · Webhook GitHub (số lần nhận trong 24 giờ, lần cuối). Trạng thái Bình thường / Suy giảm / Lỗi, luôn **có cả chữ và icon** | Làm mới. Thông tin phiên bản: commit, thời điểm build, .NET, Next.js, giờ máy chủ | MUST (bản gọn) |
| **Bảo mật & đăng nhập** | Độ dài mật khẩu tối thiểu, tối đa ≥64, không áp quy tắc tổ hợp ký tự. Số lần sai trước khi khoá tạm (5) và thời gian khoá (15 phút), đếm **theo tài khoản**. Thời gian chờ khi không hoạt động (30 phút). Thời hạn phiên tối đa. **Cho phép tự đăng ký** (bật/tắt). Tên miền email được phép | Lưu (ghi nhật ký). Thực thi phía server | MUST |
| Lưu trữ tệp | Tổng dung lượng theo dự án và không gian, top 10 tệp lớn nhất, quét tệp mồ côi | Xoá tệp mồ côi sau khi xem trước | NICE |
| Sao lưu & xuất | Danh sách tệp `.dump` do script `pg_dump -Fc` tạo **bên ngoài app**, cảnh báo "Chưa có bản sao lưu trong 24 giờ" | Chỉ xuất CSV. **Không có nút khôi phục**; khôi phục làm bằng CLI | NICE trên UI, MUST ở quy trình vận hành |
| Email (SMTP), Nhật ký lỗi, Khôi phục dữ liệu mẫu, Đăng nhập thay | SMTP: mật khẩu chỉ ghi, không đọc lại. Reset dữ liệu mẫu chỉ khi bật cờ `Admin:AllowDemoReset` và phải gõ "RESET". Đăng nhập thay: **không khuyến nghị** cho đồ án | — | NICE / bỏ |

Các mẫu này có nguồn như sau. Trạng thái Blocked/Deactivated và quy tắc không xoá owner duy nhất lấy từ GitLab ([GitLab moderate users](https://docs.gitlab.com/administration/moderate_users/)). Mật khẩu tạm, "Ask the user to change their password", reset cookie để đăng xuất mọi phiên, và CSV có BOM lấy từ Google Workspace ([reset mật khẩu](https://knowledge.workspace.google.com/admin/users/reset-a-users-password?rd=1&visit_id=639309150995998045-509685910), [CSV](https://knowledge.workspace.google.com/admin/users/add-or-update-multiple-users-from-a-csv-file)). Các trường của tin phát rộng và vòng đời "hết hạn nhưng vẫn giữ trong danh sách" lấy từ GitLab ([broadcast messages](https://docs.gitlab.com/administration/broadcast_messages/)). Trường nhật ký kiểm toán và drawer chi tiết lấy từ GitLab và Atlassian ([GitLab audit](https://docs.gitlab.com/administration/compliance/audit_event_reports), [Atlassian audit log](https://support.atlassian.com/security-and-access-policies/docs/view-audit-log-activities/)). Trang tình trạng dùng health check có sẵn của ASP.NET Core với ba trạng thái Healthy/Degraded/Unhealthy, dùng `Predicate` để tách liveness khỏi readiness, và endpoint chi tiết được bảo vệ bằng `.RequireAuthorization()` ([Microsoft Learn](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/health-checks)). Danh sách health findings kèm "Last evaluated" lấy từ Mattermost ([Mattermost](https://docs.mattermost.com/administration-guide/manage/site-health-dashboard)). Chính sách mật khẩu và phiên theo OWASP: tối đa ít nhất 64 ký tự, không áp quy tắc tổ hợp, chặn mật khẩu đã lộ, khoá theo tài khoản, thông báo lỗi chung chung, idle timeout 15–30 phút cho ứng dụng rủi ro thấp ([OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)). Sao lưu ngoài app là bắt buộc vì `pg_dump` "almost always" phải chạy bằng superuser ([PostgreSQL](https://www.postgresql.org/docs/current/backup-dump.html)), trong khi role `qlda_app` chỉ có quyền SELECT/INSERT/UPDATE/DELETE ([README.md](README.md) dòng 28–33) [KC].

**Phân tách nhiệm vụ** [ĐX]: Quản trị hệ thống quản lý tài khoản và nền tảng nhưng **không mặc nhiên là thành viên** của dự án nào. `AccessService` giữ nguyên, và API admin không bao giờ trả về nội dung task. Atlassian cũng nêu rõ "Admin roles don't always give access to apps automatically" ([Atlassian](https://support.atlassian.com/user-management/docs/give-users-admin-permissions/)). Cách này giữ được nguyên tắc sẵn có của dự án: owner không mặc nhiên xem được dự án.

### Bổ sung tối thiểu cho DB và API

```sql
-- database/003_admin.sql (ĐỀ XUẤT — chưa tồn tại)
BEGIN;
ALTER TABLE users
  ADD COLUMN system_role varchar(20) NOT NULL DEFAULT 'user' CHECK (system_role IN ('user','admin')),
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN failed_login_count int NOT NULL DEFAULT 0,
  ADD COLUMN locked_until timestamptz,
  ADD COLUMN last_login_at timestamptz,
  ADD COLUMN deactivated_at timestamptz,
  ADD COLUMN deactivated_by uuid REFERENCES users(id),
  ADD COLUMN deactivation_reason varchar(300),
  ADD COLUMN created_by uuid REFERENCES users(id);          -- admin đã cấp tài khoản

ALTER TABLE sessions
  ADD COLUMN ip inet,
  ADD COLUMN user_agent varchar(400),
  ADD COLUMN last_seen_at timestamptz,
  ADD COLUMN admin_elevated_until timestamptz;

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid REFERENCES users(id),                       -- NULL = 'Hệ thống'
  actor_label varchar(200) NOT NULL,
  action varchar(60) NOT NULL,                              -- vd admin.user.locked
  target_type varchar(40), target_id varchar(64), target_label varchar(300),
  workspace_id uuid, project_id uuid,
  ip inet, user_agent varchar(400),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  result varchar(10) NOT NULL DEFAULT 'success' CHECK (result IN ('success','failure'))
);
CREATE INDEX ix_audit_time   ON audit_logs (occurred_at DESC);
CREATE INDEX ix_audit_actor  ON audit_logs (actor_id, occurred_at DESC);
CREATE INDEX ix_audit_target ON audit_logs (target_type, target_id);

CREATE TABLE system_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title varchar(160) NOT NULL, body text NOT NULL,
  severity varchar(12) NOT NULL CHECK (severity IN ('info','warning','maintenance','critical')),
  display varchar(8) NOT NULL DEFAULT 'banner' CHECK (display IN ('banner','bell','both')),
  audience varchar(12) NOT NULL DEFAULT 'all' CHECK (audience IN ('all','admins','workspace')),
  workspace_id uuid REFERENCES workspaces(id),
  starts_at timestamptz NOT NULL, ends_at timestamptz,
  dismissible boolean NOT NULL DEFAULT true, is_published boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE system_settings (
  key varchar(80) PRIMARY KEY, value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
-- NICE: announcement_dismissals(announcement_id, user_id, dismissed_at),
--       job_heartbeats(job_name PK, last_started_at, last_finished_at, last_status, last_error)
COMMIT;
```

Khoá chính dùng `uuid DEFAULT gen_random_uuid()` cho thống nhất với `001_init.sql` [KC]. Về backend [ĐX]:

- **Phân quyền và dịch vụ:** thêm policy `RequireSystemAdmin`, kiểm tra cả `system_role` lẫn `admin_elevated_until`. Thêm `AdminController` và `AuditService.Log(...)`. Giữ CSRF cho mọi POST/PATCH/DELETE.
- **Luồng đăng nhập:** kiểm tra `is_active`, `locked_until` và `must_change_password`. Nếu `must_change_password` bật thì chuyển hướng tới `/doi-mat-khau` trước mọi route khác.
- **Nhóm endpoint:**
  - Nâng quyền và tổng quan: `POST /api/admin/elevate`, `GET /api/admin/overview`.
  - Tài khoản: `GET|POST /api/admin/users`, `POST /api/admin/users/import?dryRun=true`, `GET|PATCH /api/admin/users/{id}`, `POST /api/admin/users/{id}/lock|unlock|reset-password|revoke-sessions|verify-email`.
  - Không gian: `GET /api/admin/workspaces`, `POST /api/admin/workspaces/{id}/transfer-owner`.
  - Thông báo: `GET|POST|PATCH|DELETE /api/admin/announcements`, cùng `GET /api/announcements/active` cho mọi người dùng đã đăng nhập.
  - Nhật ký, hệ thống, cấu hình: `GET /api/admin/audit-logs` (kèm `.../export.csv`), `GET /api/admin/system/health|info`, `GET|PUT /api/admin/settings/security`.
- **Tạo admin đầu tiên:** dùng SQL hoặc seed (`UPDATE users SET system_role='admin' WHERE email=…`), seed riêng một tài khoản `admin@…` tách khỏi 3 tài khoản demo. UI không bao giờ cho người dùng tự nâng quyền.

Có hai điều kiện kỹ thuật dễ bị bỏ sót. Thứ nhất, proxy `app/api/[...path]/route.js` phải chuyển tiếp `X-Forwarded-For`, và ASP.NET phải bật `ForwardedHeaders`. Nếu không, mọi IP trong nhật ký sẽ là IP của máy chủ Next.js [CXM]. Thứ hai, banner thông báo phải được Shell đọc và hiển thị phía trên nội dung app. GitLab cảnh báo rằng tin phát rộng đọc được qua API bất kể cấu hình đối tượng, nên **không đưa thông tin nhạy cảm vào thông báo** ([GitLab](https://docs.gitlab.com/administration/broadcast_messages/)). Cuối cùng, về tài liệu: thêm tác nhân "Quản trị hệ thống" và một use case mới (ví dụ UC16 "Quản trị hệ thống") vào báo cáo, và ghi chú rằng quyết định "Không thêm Admin hệ thống" của spec ngày 15/11 đã được điều chỉnh có chủ đích [ĐX].

## Trang đăng nhập: giữ bố cục Kestrel, bỏ hết những gì backend không làm được

### Học sự tiết chế của Kestrel, không chép thành phần của nó

Ảnh tham chiếu ([0d2a8dc3-image.png](0d2a8dc3-image.png)) trông như được làm thủ công, không như AI sinh ra, vì nó **tiết chế và cụ thể** [KC, quan sát ảnh]:

- **Màu:** một họ màu trung tính ấm, cộng một màu nhấn cam và màu xanh lá cho ngữ nghĩa thành công. Màu cam chỉ xuất hiện ở logo, checkbox, nút chính, đường biểu đồ và dấu ngoặc kép.
- **Phân cấp chữ:** tạo bằng kích thước và độ đậm. Khoảng cách giữa H1 (khoảng 28px) và chữ thân (13–14px) đủ lớn để tự tạo thứ bậc.
- **Lớp mono:** nhãn nhỏ viết hoa dạng mono ("CHECKOUT · P95 LATENCY", "OR WITH EMAIL") và dữ liệu như thật ("INC-2291", "14:02").
- **Bố cục:** panel phải là một thẻ bo góc khoảng 20–24px, lùi vào 4–8px so với mép, không tràn hết nửa màn hình. Form nằm thẳng trên nền trang, rộng khoảng 360–400px, không bọc trong thẻ.

Đối chiếu với trang hiện tại, các dấu hiệu "AI-default" thấy rõ:

- Nửa trái màu navy kèm ba gạch đầu dòng có icon, trong đó một dòng mang nội dung kỹ thuật vô nghĩa với người dùng ("cookie HttpOnly kèm CSRF token").
- Thẻ trắng nổi trên nền xám, bo 12px đồng loạt.
- Tiêu đề "trong một nơi" kiểu khẩu hiệu chung chung.

Những dấu hiệu này đều nằm trong danh mục "spot the slop": bo góc và padding giống nhau ở mọi nơi, tiêu đề ai cũng dùng được, chuyển động trang trí đồng loạt ([Kosta Canatselis](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c)).

Có bốn thứ **phải bỏ** vì backend không hỗ trợ: nút Google/GitHub/Apple cùng dải "OR WITH EMAIL" (không có OAuth), "Email me a sign-in link" (không có magic link, và SPEC còn ghi "không gửi email"), và "Keep me signed in for 30 days" (không có tuỳ chọn thời hạn phiên) ([SPEC_CURSOR.md](docs/SPEC_CURSOR.md)) [KC]. Một nút không làm gì vừa là lỗi khả dụng vừa là dấu hiệu slop. Nút "Sắp ra mắt" màu xám cũng không nên dùng. Câu chứng nhận "SOC 2" được thay bằng một chân trang trung thực. Lời chứng thực của khách hàng **không được bịa**: chỉ dùng câu nói thật của thành viên nhóm, hoặc một câu mô tả sự thật về sản phẩm.

### Cấu trúc và tỷ lệ

```
┌──────────────── 1fr ────────────────┬──────────────── 1.05fr ────────────────────┐
│ [logo] Hệ thống quản lý dự án   Cần trợ giúp? │ ┌ panel bo 24px, viền ấm 1px, lưới chấm ┐ │
│                                     │ │ ● Sprint 7 đang chạy · còn 4 ngày      │ │
│   ┌ Đăng nhập │ Tạo tài khoản ┐     │ │  ┌ BẢNG CÔNG VIỆC · SPRINT 7 ───────┐  │ │
│                                     │ │  │                                  │  │ │
│   Chào mừng trở lại   (H1 28–30px)  │ │  │     [ LOTTIE dotLottie 4:3 ]     │  │ │
│   Bảng công việc, sprint và lịch sử │ │  │                                  │  │ │
│   commit GitHub của cả nhóm — ở cùng│ │  └──────────────────────────────────┘  │ │
│   một chỗ.                          │ │       ┌ DA-41 Thiết kế màn đăng nhập ● Đang làm ┐
│   Email                             │ │       │ DA-42 API phiên            ● Hoàn thành │
│   [ ten.ban@truong.edu.vn       ]   │ │       └────────────────────────────────────────┘
│   Mật khẩu           Quên mật khẩu? │ │                                        │ │
│   [ ••••••••              (mắt) ]  │ │ " Mỗi commit có mã task như DA-42 sẽ tự │ │
│   [        Đăng nhập          ]     │ │   gắn vào đúng thẻ công việc.          │ │
│   Chưa có tài khoản? Tạo tài khoản  │ │                                        │ │
│ © 2026 Nhóm 8 · Đồ án CNPM [khoá] … │ └────────────────────────────────────────┘ │
└─────────────────────────────────────┴────────────────────────────────────────────┘
```

Thông số [ĐX]:

- **Lưới:** cột trái `minmax(0,1fr)`, panel phải `minmax(0,1.05fr)`. Form rộng tối đa 400px.
- **Kích thước điều khiển:** input và nút cao 44px, theo khuyến nghị đệm rộng của web.dev ([web.dev](https://web.dev/articles/sign-in-form-best-practices)).
- **Nhịp dọc** trên lưới 4px: 8 (nhãn → ô), 16 (giữa các trường), 24 (giữa các khối), 32 (H1 → form).
- **Bo góc:** panel 24px, ô nhập và nút 10px, chip 999px. Bo khác nhau theo vai trò của phần tử là cách tránh dấu hiệu "bo giống nhau mọi nơi".
- **Màn hình hẹp:** dưới 960px thì ẩn panel và **không tải Lottie**. Kiểm tra `matchMedia('(min-width: 960px)')` trước khi mount component động, để điện thoại không phải tải WASM.

Nhãn mono chỉ dùng cho chuỗi Latin hoặc mã ("SPRINT 7", "DA-42"). **Không viết hoa chữ tiếng Việt có dấu** dạng mono như "HOẶC ĐĂNG NHẬP BẰNG EMAIL", vì chữ hoa có dấu chồng (Ữ, Ặ, Ệ) chật dòng (xem phần chữ).

### Microcopy tiếng Việt

| Vị trí | Copy |
|---|---|
| Tab phân đoạn | `Đăng nhập` · `Tạo tài khoản`. Tab sau **ẩn đi** khi admin tắt "Cho phép tự đăng ký" |
| H1 / phụ đề (đăng nhập) | "Chào mừng trở lại" (hoặc "Tiếp tục sprint của bạn") / "Bảng công việc, sprint và lịch sử commit GitHub của cả nhóm — ở cùng một chỗ." |
| H1 / phụ đề (đăng ký) | "Tạo tài khoản" / "Bạn sẽ là chủ sở hữu không gian làm việc đầu tiên của mình. Trưởng nhóm có thể thêm bạn vào dự án sau." |
| Nhãn (luôn đặt **trên** ô) | `Email` (placeholder `ten.ban@truong.edu.vn`) · `Mật khẩu` + link `Quên mật khẩu?` **trên cùng hàng nhãn** · `Họ và tên` · gợi ý "Ít nhất 8 ký tự." |
| Nút mắt | aria-label "Hiện mật khẩu" / "Ẩn mật khẩu", `type="button"`, `aria-controls`, `aria-pressed` |
| Nút chính | "Đăng nhập" → đang xử lý: "Đang đăng nhập…" · "Tạo tài khoản" → "Đang tạo tài khoản…" |
| Quên mật khẩu (popover) | "Hệ thống chưa hỗ trợ đặt lại mật khẩu qua email. Hãy liên hệ quản trị viên hoặc trưởng nhóm để được cấp lại." |
| Lỗi | Trống email: "Nhập email của bạn." · Sai định dạng: "Email chưa đúng định dạng, ví dụ: ten@truong.edu.vn." · Trống mật khẩu: "Nhập mật khẩu." · 401: "**Email hoặc mật khẩu không đúng.**" (xoá ô mật khẩu và đặt focus vào đó; dùng câu này cả khi tài khoản đã bị khoá) · 429: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." · Mất mạng: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." · Hết phiên: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." · Lần đầu đăng nhập với mật khẩu tạm: chuyển sang "Đặt mật khẩu mới để tiếp tục" |
| Chân trang | "© 2026 Nhóm 8 · Đồ án CNPM" · icon khoá + "Phiên được bảo vệ bằng cookie HttpOnly & CSRF" (cỡ chữ chân trang, không đặt làm điểm nhấn) |
| Tránh | "Giải pháp toàn diện", "nền tảng hàng đầu", "trải nghiệm liền mạch", emoji trong tiêu đề, gạch đầu dòng tính năng có icon |

Các quy tắc copy dựa trên hai nguồn. web.dev: nút phải nói rõ việc nó làm, không dùng placeholder thay nhãn, dùng `autocomplete="username"`/`current-password`/`new-password` ([web.dev](https://web.dev/articles/sign-in-form-best-practices)). GOV.UK: không tiết lộ trường nào sai, xoá ô mật khẩu sau khi đăng nhập thất bại, `spellcheck="false"`, `autocapitalize="off"`, liên kết lỗi qua `aria-describedby` ([GOV.UK](https://design-system.service.gov.uk/components/password-input/)). SPEC của dự án cũng yêu cầu không tiết lộ tài khoản có tồn tại hay không [KC]. Lỗi 409 "Email này đã được dùng" khi đăng ký cũng là một kênh dò tài khoản, nên nhóm cần chọn giữa câu này và câu mềm hơn "Không thể tạo tài khoản với email này" [ĐX]. Câu "Quên mật khẩu?" hiện chỉ đúng một nửa: trước khi có console admin thì người dùng không thể "được cấp lại". **Khi module "Đặt lại mật khẩu" của admin ra đời, câu này mới thành sự thật.** Đây là lý do nên làm hai phần cùng nhau. Đăng nhập và đăng ký nên là hai `<form>` riêng (hoặc remount khi đổi tab) để trình quản lý mật khẩu nhận đúng bộ trường. Sau khi đăng nhập, chuyển tới `/tong-quan`.

### Lottie: dùng dotLottie, tự host file, tôn trọng `prefers-reduced-motion`

Nên dùng **`@lottiefiles/dotlottie-react`**, trình phát hiện hành của LottieFiles. Nó render bằng WASM/canvas, phát được cả `.lottie` lẫn `.json`, và có các prop `autoplay`, `loop`, `speed`, `layout{fit,align}`, `themeId/themeData`, `useFrameInterpolation`, `dotLottieRefCallback` ([LottieFiles docs](https://docs.lottiefiles.com/en/runtimes/distributions/react/v0.x/props-reference.md), [GitHub](https://github.com/LottieFiles/dotlottie-web/blob/main/packages/react/README.md)). Hàm `setWasmUrl(url)` cho phép tự host WASM và "must be called before any animation is rendered" ([API reference](https://docs.lottiefiles.com/en/runtimes/distributions/react/v0.x/api-reference.md)). Thư viện vẫn ở **v0.x**: unpkg cho thấy 0.13.3 và dotlottie-web 0.81.0, nhưng phiên bản mới nhất tại 22/11/2026 và dải peer React 19 [CXM], nên cần ghim chính xác phiên bản. Phương án dự phòng là `lottie-react` 2.4.1 (bọc lottie-web, peer react ≥16.8) ([npm](https://www.npmjs.com/package/lottie-react)). Định dạng dotLottie nhỏ hơn hẳn: cùng hoạt ảnh "Task list", bản JSON nặng 18 KB còn bản dotLottie tối ưu chỉ 2 KB ([LottieFiles](https://lottiefiles.com/free-animation/task-list-okLSlBe9rf)).

```jsx
// components/LoginLottie.jsx  — 'use client' (ĐỀ XUẤT)
'use client';
import { useEffect, useState } from 'react';
import { DotLottieReact, setWasmUrl } from '@lottiefiles/dotlottie-react';
setWasmUrl('/lottie/dotlottie-player.wasm');              // copy từ node_modules/@lottiefiles/dotlottie-web/dist/

export default function LoginLottie() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => { setReduce(matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  return (
    <div className="lottie-frame" style={{ aspectRatio: '4 / 3' }} aria-hidden="true">
      <DotLottieReact
        src="/lottie/login-hero.lottie"
        autoplay={!reduce} loop={!reduce} speed={0.8} useFrameInterpolation={false}
        layout={{ fit: 'contain', align: [0.5, 0.5] }}
        dotLottieRefCallback={(p) => { if (p && reduce) p.addEventListener('load', () => p.setFrame(48)); }}
      />
    </div>
  );
}

// app/dang-nhap/page.jsx (đã là 'use client')
const LoginLottie = dynamic(() => import('../../components/LoginLottie.jsx'),
  { ssr: false, loading: () => <div className="lottie-ph" style={{ aspectRatio: '4 / 3' }} /> });
// chỉ mount khi matchMedia('(min-width: 960px)').matches; tạm dừng khi document.hidden
```

Mã trên là phác thảo [ĐX]. Quy tắc "`ssr:false` chỉ hợp lệ trong Client Component" của Next.js 16 [CXM] cần đối chiếu lại với nextjs.org. Nếu dùng `DotLottieWorkerReact`, CSP phải cho phép `worker-src blob:` ([API reference](https://docs.lottiefiles.com/en/runtimes/distributions/react/v0.x/api-reference.md)). Hoạt ảnh được đặt **bên trong một "cửa sổ" trắng** (bo 14px, viền 1px) có nhãn mono `BẢNG CÔNG VIỆC · SPRINT 7`. Bên cạnh có một thẻ HTML tĩnh 3 dòng task với chấm trạng thái, xếp chồng lệch như thẻ timeline của Kestrel. Nhờ vậy panel trông như **giao diện sản phẩm thật**, không như hình minh hoạ dán vào.

| # | Hoạt ảnh | Giấy phép và kích thước | Đánh giá |
|---|---|---|---|
| 1 | **Task list** – Dmytro Zahnoiko — https://lottiefiles.com/free-animation/task-list-okLSlBe9rf | Lottie Simple License; dotLottie tối ưu **2 KB** | **Chọn mặc định**: quyền sử dụng rõ ràng, đúng chủ đề (đánh dấu việc xong), dễ đổi màu. Vì nhỏ và giống icon nên đặt trong khung "cửa sổ" |
| 2 | **Kanban image animation** – Yevhen Ohnarov — https://lottiefiles.com/free-animation/kanban-image-animation-rroPXI4ePX | Lottie Simple License; JSON 115,5 KB, dotLottie tối ưu 6,6 KB | Đúng chủ đề nhất, nhưng **tác giả tự ghi đây là bản sao hoạt ảnh trên website Pipedrive** để luyện tập. Chấp nhận được cho demo lớp học, nên tránh nếu triển khai công khai |
| 3 | Agile — https://lottiefiles.com/free-animation/agile-3FhxGjJNoL · Workflow — https://lottiefiles.com/free-animation/workflow-9h24Ux0UOm · Scrum method — https://lottiefiles.com/free-animation/scrum-method-lottie-json-animation-jaSJ0id6EU | Đường dẫn `/free-animation/` [CXM từng trang] | Dự phòng. Chọn cái nào phẳng nhất và ít màu nhất sau khi xem trước |
| — | Scrum master gear flow, Programmer… scrum standup, gói "Project Management" của Vector Stall (line-art đơn sắc, premium) | Premium hoặc có nhân vật | Gói line-art rất dễ đổi sang một màu nhấn, nhưng thuộc giấy phép "Digital License" (chưa đọc) |

Về giấy phép: tệp ở trang `/free-animation/` dùng **Lottie Simple License**, cho phép dùng thương mại và chỉnh sửa, **không bắt buộc ghi tên tác giả**, nhưng cấm gom tệp để làm dịch vụ cạnh tranh ([LottieFiles License](https://lottiefiles.com/page/license)). Trang `/animation/…_<id>` thường là Premium, theo "Digital License" của IconScout ([ví dụ](https://lottiefiles.com/animation/kanban-animation_8939084)). Vẫn nên ghi công trong README ("Hoạt ảnh: Dmytro Zahnoiko, LottieFiles"). Phiên nghiên cứu chưa xem trước được hình ảnh của bất kỳ ứng viên nào [CXM]. Khi xem, kiểm theo danh sách sau: màu phẳng tối đa 4 màu, không có người hay mặt hoạt hình, nhỏ hơn 50 KB, vòng lặp 4–8 giây liền mạch, nhịp chậm rãi, đọc rõ ở chiều rộng 320–420px. Đổi màu bằng `themeData` hoặc sửa mảng `"c":{"k":[r,g,b,1]}` trong JSON để khớp với màu nhấn đất nung.

## Hệ thị giác: giấy ấm, một màu nhấn đất nung, chữ Việt làm chủ

### Font: Be Vietnam Pro làm chủ lực, serif chỉ dùng cho tiêu đề

Gần như mọi ứng viên đều có subset `vietnamese` trên Fontsource/Google Fonts. Ngoại lệ đáng chú ý: **DM Sans, Figtree, Outfit, Sora, Instrument Sans/Serif, Fira Code** không có subset này nên phải loại ([Fontsource API](https://api.fontsource.org/v1/fonts?subsets=vietnamese)). Có subset mới chỉ là điều kiện tối thiểu. Về chất lượng dấu chồng, cuốn *Vietnamese Typography* của Donny Trương khen Noto Serif, Source Sans và IBM Plex Sans (râu ư/ơ nhất quán), còn chê Roboto và Arial (dấu trên chữ hoa bị méo) ([Vietnamese Typography](https://www.vietnamesetypography.com/design-challenges/)). Be Vietnam Pro do Lâm Bảo, Tony Le và ViệtAnh Nguyễn thiết kế với "adaptive diacritics". Font có 9 độ đậm, **tĩnh, không phải variable**, giấy phép OFL ([Fontsource](https://fontsource.org/fonts/be-vietnam-pro/about)). Font nào thiếu glyph thì trình duyệt sẽ thay **từng ký tự** bằng font khác, làm chữ có dấu lệch kiểu ([Articulate](https://community.articulate.com/discussions/rise-360/custom-font-errors-diacritic-marks-vietnamese-not-showing-up-in-the-correct-font)).

| Font người dùng đưa ra | Nhận định | Dùng ở đâu |
|---|---|---|
| **Be Vietnam Pro** | Do người Việt thiết kế, đã cài sẵn, không có rủi ro chuyển đổi | **Toàn bộ UI** (400/500/600, thêm 700 nếu cần) |
| Playfair Display | Tương phản nét cao, dấu mảnh sẽ "gầy" ở cỡ nhỏ [ĐX] | Chỉ cỡ lớn ≥32px, ví dụ H1 trang đăng nhập. Không dùng cho UI |
| Crimson Text | x-height nhỏ nên trông nhỏ hơn hẳn trong ảnh chọn font [KC ảnh] | Văn bản dài (mô tả task, tài liệu). Không dùng trong bảng |
| Charis SIL | Chắc chắn, dễ đọc ở cỡ nhỏ, nhưng mang chất "văn bản" | Khi xuất báo cáo hoặc in; tuỳ chọn cho người đọc mô tả dài |

**Phương án khuyến nghị (A, "Bản địa"):** Be Vietnam Pro cho UI, **Newsreader** (variable `opsz`+`wght`) 500–600 cho H1 trang, tên dự án ở trang tổng quan, trạng thái rỗng và tiêu đề đăng nhập, **JetBrains Mono** 400/500 chỉ cho mã task, ID, mốc thời gian. Fraunces là lựa chọn thay cho Newsreader nếu muốn ấm hơn. **Phương án B ("Plex"):** IBM Plex Sans, Plex Serif và Plex Mono trong cùng một siêu họ. Font này có bằng chứng tốt nhất về chất lượng tiếng Việt và cảm giác "kỹ thuật, điềm tĩnh". **Phương án C (gần Kestrel nhất):** Geist kết hợp Geist Mono. Tuy nhiên chất lượng tiếng Việt của Geist chưa được ai đánh giá độc lập, và đây là font thương hiệu của Vercel nên dễ bị nhận ra là "mặc định Next.js" [ĐX]. Nên **tránh**: dùng mỗi Inter cho mọi thứ (dấu hiệu AI bị nhắc tới nhiều nhất ([925Studios](https://www.925studios.co/blog/ai-slop-design-tells))), Roboto, và mono cho chữ không phải mã. Kiểu "Monospace for tech vibes on non-code text" cũng nằm trong danh mục slop ([pixelslop](https://cdn.jsdelivr.net/npm/pixelslop@0.3.8/dist/skill/resources/ai-slop-patterns.md)). Các font khác đã xác nhận có subset tiếng Việt, dùng được nếu muốn thử: Source Sans 3, Hanken Grotesk, Familjen Grotesk, Public Sans, Literata, Source Serif 4, Noto Serif, Lora, Spectral, và hai font Việt Xanh Mono, Phudu.

```js
// app/fonts.js — thay import @fontsource/be-vietnam-pro (ĐỀ XUẤT)
import { Be_Vietnam_Pro, Newsreader, JetBrains_Mono } from 'next/font/google';
export const sans  = Be_Vietnam_Pro({ subsets:['latin','vietnamese'], weight:['400','500','600','700'], variable:'--font-sans', display:'swap' });
export const serif = Newsreader({ subsets:['latin','vietnamese'], weight:['500','600'], variable:'--font-serif-face', display:'swap', preload:false });
export const mono  = JetBrains_Mono({ subsets:['latin','vietnamese'], weight:['400','500'], variable:'--font-mono-face', display:'swap', preload:false });
```

`next/font` tự host font lúc build ("No requests are sent to Google by the browser"), tự sinh font dự phòng khớp số đo để giảm CLS, và bắt buộc khai `weight` với font tĩnh như Be Vietnam Pro ([Next.js docs](https://nextjs.org/docs/app/api-reference/components/font)). Thang cỡ chữ cho tiếng Việt [ĐX]: 12/16 (nhãn mono) · 13/20 (ô bảng, sidebar) · 14/22 (thân mặc định) · 16/24 (form, mô tả) · 18/26 (tiêu đề thẻ) · 22/30 (H2) · 28/36 (H1) · 36/44 (chỉ cho đăng nhập và trạng thái rỗng). **Không để line-height dưới 1,2**, vì Trương lưu ý dấu chồng "may affect leading". **Không dùng `text-transform: uppercase` cho chữ tiếng Việt.** Dùng `tabular-nums` cho bảng, ngày và số liệu biểu đồ. Lưu chữ ở dạng Unicode **NFC**. Trước khi chốt font, render thử chuỗi sau ở cỡ 12/13/14/16px: `Ủy ban nhân dân xã Nam Đàn · Người phụ trách: Nguyễn Thị Hường · ẨẪỆỞỮ ẩẫệởữ ỳỷỹ`. Nếu muốn giữ bộ chọn font như trong ảnh, các font phụ đặt `preload:false` và chuyển qua lại bằng thuộc tính `data-font` để đổi `--font-sans`.

### Màu: một màu nhấn mang nghĩa "hành động", các trạng thái dùng tông trầm

Danh mục slop ghi nhận các dấu hiệu sau: gradient tím sang xanh (bắt nguồn từ indigo-500 mặc định của Tailwind), nền thuần #000/#fff, glassmorphism, thẻ bo 8–20px kèm bóng mềm, viền nhấn một bên, và nút nào cũng là nút chính ([pixelslop](https://cdn.jsdelivr.net/npm/pixelslop@0.3.8/dist/skill/resources/ai-slop-patterns.md), [DEV](https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p)). Màu cam kiểu Kestrel (khoảng `#E06A2C`) với chữ trắng chỉ đạt **3,35:1, trượt chuẩn AA 4,5:1**. Vì vậy nút chính dùng **`#C2541B` (4,59:1)**, còn chữ và link nhấn dùng `#B4471A` (5,18:1 trên nền mặt thẻ). Chữ xám của Kestrel (`#8A8178` trên `#F6F2EC`) chỉ đạt 3,43:1. Các tỷ lệ này được tính theo công thức độ chói tương đối của WCAG trong phiên nghiên cứu và được kiểm lại trong phiên viết báo cáo.

```css
:root{
  --font: var(--font-sans), system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-serif: var(--font-serif-face), Georgia, serif;
  --font-mono: var(--font-mono-face), ui-monospace, Consolas, monospace;
  /* nền giấy ấm — không dùng #fff thuần */
  --bg:#F5F1EA; --surface:#FBF9F5; --surface-2:#F3EEE6; --surface-3:#EFE9DF;
  --line-soft:#ECE5D9; --line:#E2DACC; --line-strong:#C9BFAE;   /* chỉ để phân cách trang trí */
  --line-input:#8C7F6E;                                          /* viền ô nhập: 3,71:1 ≥ 3:1 */
  --ink:#1F1B16; --ink-2:#4A433A; --ink-3:#6B6358; --ink-4:#857C70; /* ink-4: chỉ placeholder/disabled */
  /* một màu nhấn: đất nung */
  --primary:#C2541B; --primary-h:#B4471A; --primary-a:#9E3D15; --primary-text:#B4471A;
  --primary-50:#FCF1E9; --primary-100:#FAE7DA; --primary-200:#F2C9AE;
  /* trạng thái Scrum — luôn kèm nhãn chữ */
  --st-todo:#5E574D;   --st-todo-bg:#ECE7DE;
  --st-doing:#2F5D8A;  --st-doing-bg:#E6EEF6;
  --st-review:#8A5300; --st-review-bg:#F7EBD3;
  --st-done:#2E6B45;   --st-done-bg:#E3F0E6;
  --st-bad:#A8322A;    --st-bad-bg:#F8E3DF;      /* trễ hạn / lỗi */
  /* ưu tiên = số vạch + màu, không chỉ màu */
  --pr-high:#A8322A; --pr-medium:#7A6200; --pr-low:#6B6358;
  --r-sm:4px; --r:6px; --r-lg:10px;            /* chặt hơn 6/8/12 hiện tại */
  --sh:none; --sh-pop:0 8px 24px rgba(31,27,22,.14), 0 0 0 1px var(--line);
  --ring:0 0 0 2px var(--surface), 0 0 0 4px var(--primary);
  --sb-w:248px; --topbar-h:52px; --row-h:36px; --row-h-compact:32px; --ctl-h:32px; --ctl-h-lg:40px;
}
.admin{ --sb-bg:#0F2A4A; --sb-ink:#F5F1EA; --sb-ink-2:#A9B8CC; }  /* khu Quản trị hệ thống */
```

| Cặp màu | Tỷ lệ | Đạt |
|---|---|---|
| `--ink` #1F1B16 trên `--bg` #F5F1EA | 15,2:1 | AA/AAA |
| `--ink-3` #6B6358 trên `--surface` #FBF9F5 | 5,62:1 | AA chữ thường |
| Trắng trên `--primary` #C2541B | 4,59:1 | AA chữ thường |
| `--primary-text` #B4471A trên `--surface` | 5,18:1 | AA |
| #C2541B **dùng làm chữ** trên `--bg` | 4,07:1 | **Trượt**. Không dùng `--primary` làm màu chữ |
| `--line-input` #8C7F6E trên `--surface` | 3,71:1 | Đạt mức 3:1 cho phần tử không phải chữ |
| #B5AB9B (đề xuất ban đầu cho viền ô nhập) trên `--surface` | 2,16:1 | **Trượt**, đã thay bằng #8C7F6E |
| Chip trạng thái todo / doing / review / done / bad | 5,79 / 5,87 / 5,36 / 5,41 / 5,40:1 | AA |
| Chữ #F5F1EA trên sidebar admin #0F2A4A | 12,86:1 | AAA |

Màu nhấn **chỉ có một nghĩa: hành động chính**, và không bao giờ dùng làm màu trạng thái. Trạng thái "Đang làm" màu xanh dương để không lẫn với ưu tiên cao. Mỗi màn hình có đúng **một nút chính**. Phương án giữ navy hiện tại vẫn hợp lệ cho nhóm muốn ít thay đổi: trắng trên `#1B4380` đạt 9,72:1. Khi đó vẫn áp dụng toàn bộ cấu trúc, phân cấp chữ và nguyên tắc một màu nhấn, nhưng sẽ mất sự tách biệt về màu giữa app người dùng và khu admin [ĐX]. Chế độ tối là tuỳ chọn: nền `#161411`, màu nhấn `#EE8A4E` kèm **chữ tối** trên nút (7,34:1), không dùng hiệu ứng phát sáng. Phiên nghiên cứu chưa mô phỏng mù màu, nên cần kiểm riêng cặp done-xanh lá và review-vàng đất với người mù màu đỏ-lục (deuteranopia) [CXM].

### Mật độ, đường viền và icon

Dùng lưới 4px với thang khoảng cách 2·4·6·8·12·16·20·24·32·40·48. Hàng bảng cao 36px, bản gọn 32px với chữ 13px. Nút và ô nhập cao 32px, riêng form và trang đăng nhập dùng 40–44px. Thẻ Kanban padding 8–12px. Thanh trên cùng cao 52px. **Ưu tiên đường viền hơn bóng đổ**: các bề mặt phân cách bằng hairline ấm 1px, bóng chỉ dùng cho lớp nổi như popover, dropdown, bóng kéo thả. Không bọc mọi khu vực trong thẻ; dùng tiêu đề, đường kẻ và khoảng trắng có chủ đích [ĐX].

Về icon, giữ kiến trúc `Icon.jsx` và sprite SVG hiện có ([Icon.jsx](frontend/components/Icon.jsx)) [KC], nhưng **thay nội dung sprite từ Lucide sang Phosphor** (MIT, 9.000+ icon, 6 độ đậm), dùng độ đậm Regular hoặc Light. Lucide là bộ mặc định của các template shadcn/ui nên dễ bị nhận ra là "đã thấy ở đâu rồi" [ĐX]. Kiểu icon "thin-line and generic… could illustrate any product" cũng bị liệt vào dấu hiệu AI ([925Studios](https://www.925studios.co/blog/ai-slop-design-tells)). **Tabler** (MIT, 5.300+, "deep admin and dashboard coverage") là phương án thay thế nếu cần nhiều glyph cho khu admin ([Muzli 2026](https://muz.li/blog/best-free-icon-libraries-for-ui-design-in-2026/)). Nên tránh Hugeicons (bản miễn phí bắt ghi công) và Heroicons (chỉ hơn 300 icon). Nạp icon vào sprite thì không phát sinh phụ thuộc runtime, đồng thời né được câu hỏi về peer React 19 của `@phosphor-icons/react` [CXM]. Quy tắc dùng icon:

- Kích thước: 16px trong bảng và chip, 20px ở sidebar và toolbar.
- Một độ dày nét chung cho cả bộ, màu theo `currentColor`.
- Ở điều hướng, icon luôn đi kèm nhãn chữ tiếng Việt.
- Không đặt icon trong vòng tròn màu phía trên tiêu đề.
- Không dùng biểu tượng "lấp lánh" (sparkle) kiểu AI, không dùng emoji trong tiêu đề hay toast.
- Không dùng sparkline trang trí.

## Thứ tự triển khai: sửa nền móng trước, trang trí sau

Tài liệu lộ trình đã đặt "Tối ưu giao diện: responsive, trạng thái đang tải/rỗng/lỗi", Dashboard có lọc và Burndown vào **Sprint 6** ([Tổng sprint.md](docs/Tổng%20sprint.md)) [KC]. Riêng console admin nằm ngoài phạm vi 8 sprint. Vì vậy thứ tự đề xuất [ĐX] là:

| Đợt | Việc | Lý do đứng ở vị trí này |
|---|---|---|
| 1. Nền móng | Sửa `HasPermissionAsync` và thêm endpoint quyền hiệu lực. Thêm `GET /api/me/nav`. Tạo `app/fonts.js` và bộ token mới. Nạp sprite Phosphor. Dọn CSS di sản (lịch, "UBND", `.vid`, `.ho`) | Điều hướng theo quyền và mọi trang đều phụ thuộc vào đợt này |
| 2. Shell | Topbar, sidebar có bộ chuyển không gian, bottom-nav mobile, breadcrumb bấm được, bảng lệnh Ctrl K | Hết cảm giác "nghiệp dư" ngay trên mọi trang |
| 3. Trang người dùng | Tổng quan, Việc của tôi, `/du-an` dạng bảng, 8 tab dự án đồng bộ `?tab=`, form tạo mới dạng drawer, `/thong-bao`, tab Bảo mật | Tận dụng dữ liệu sẵn có. Đúng phạm vi Sprint 6 |
| 4. Đăng nhập | Bố cục Kestrel, copy mới, Lottie | Độc lập, rủi ro thấp, hiệu quả demo cao |
| 5. Quản trị hệ thống | `003_admin.sql`, policy, nâng quyền, các module MUST, sau đó NICE. Cập nhật UML và báo cáo | Cần schema mới và thay đổi tài liệu, nên để sau cùng |

Nhóm sẽ phải tự quyết bốn điểm sau: (a) có cho tự đăng ký nữa hay chuyển sang mô hình admin cấp tài khoản, có thể cấu hình theo `allow_self_signup`; (b) thông báo lỗi khi đăng ký trùng email; (c) giữ tông navy hay chuyển sang tông giấy ấm; (d) chọn hoạt ảnh nào sau khi xem trước. Ngoài ra còn ba việc chưa kiểm chứng được vì bản sao thiếu mã: endpoint thật trong `backend/Controllers/`, thời hạn phiên mặc định, và nơi lưu tệp (đĩa cục bộ hay object storage). Cần đối chiếu ba việc này với repo đầy đủ trước khi làm đợt 1 và đợt 5.

## Kết luận

Bản redesign này chủ yếu là việc **nối dây** chứ không phải việc **vẽ thêm**. Phần lớn những gì làm trang "đầy" (KPI 7 ngày, khối lượng theo thành viên, Burndown, hoạt động gần đây, push GitHub) có thể dựng từ các cột và bảng đang nằm im trong `001_init.sql` và `002_sprint3.sql`. Thứ còn thiếu là vài endpoint tổng hợp và một shell biết hỏi "người này có quyền gì ở đây". Vì thế, việc có giá trị nhất lại là sửa một dòng logic trong `AccessService`. Khi ma trận quyền nói thật, cả sidebar lẫn các tab đều có thể dựa vào nó. Còn khi nó nói sai, giao diện càng đẹp thì càng dễ gây hiểu lầm.

Điểm thứ hai: console admin và trang đăng nhập phụ thuộc vào nhau nhiều hơn vẻ ngoài. Câu "Quên mật khẩu? Liên hệ quản trị viên", tab "Tạo tài khoản" bật hay tắt, và luồng "đặt mật khẩu mới ở lần đầu" chỉ trung thực khi có vai trò quản trị, `must_change_password` và `allow_self_signup` phía sau. Chính sự trung thực đó là thứ làm giao diện bớt giống AI sinh ra: không nút giả, không lời chứng thực bịa, không màu nào không mang nghĩa. Kestrel đáng học vì nó kỷ luật, chứ không phải vì nó màu cam.
