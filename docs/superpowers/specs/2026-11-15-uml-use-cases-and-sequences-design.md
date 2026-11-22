# Thiết kế sơ đồ UML tổng quát theo tám Sprint

Ngày cập nhật: 15/11/2026. Trạng thái: bản rút gọn để người dùng duyệt trước khi vẽ.

## Mục đích và quyết định của người dùng

Vẽ sơ đồ use case của Hệ thống quản lý dự án theo phạm vi tám Sprint trong `C:\Users\ADMIN\Downloads\Tổng sprint.docx`. Người dùng chọn một trang chứa toàn bộ use case và yêu cầu bổ sung một số sơ đồ trình tự mới.

Điều chỉnh mới nhất của người dùng: đơn giản, tổng quát, dùng cụm từ “Quản lý + chức năng nghiệp vụ”. Bản này thay thế hoàn toàn phương án 54 use case trước đó. Các thao tác thêm, sửa, xóa, lọc, xem chi tiết và các bước kỹ thuật nằm trong mô tả nghiệp vụ, không tách thành hàng chục oval.

## Phương án đã thống nhất

Hai phương án đã trao đổi: một trang tổng quan kèm các trang chi tiết, hoặc một trang chứa toàn bộ phạm vi. Người dùng chọn một trang tổng thể. Mức chi tiết được sửa theo chỉ dẫn mới nhất thành 15 nhóm nghiệp vụ.

Tệp draw.io dự kiến gồm năm trang: một trang use case tổng quát và bốn trang trình tự. Bốn luồng trình tự là lựa chọn của người thực hiện để người dùng xem trong bản thiết kế này. Chúng dùng thông điệp nghiệp vụ, không trình bày endpoint, token, hash hoặc các lớp xử lý chi tiết.

## Tác nhân

| Mã | Tác nhân | Phạm vi |
| --- | --- | --- |
| A1 | Người dùng | Người tương tác với ứng dụng; đăng ký/đăng nhập và các chức năng cá nhân được thực hiện ở ngữ cảnh tương ứng. |
| A2 | Chủ không gian | Quản lý không gian, thành viên không gian và tạo dự án. |
| A3 | Thành viên dự án | Tác nhân chung cho mọi người tham gia dự án, gồm thành viên thường và trưởng dự án. |
| A4 | Trưởng dự án | Quản lý nghiệp vụ dự án theo quyền manager. |
| A5 | GitHub | Hệ thống ngoài cung cấp thông tin repository và gửi push/commit. |

Khái quát hóa: A2 -> A1; A3 -> A1; A4 -> A3. Tam giác rỗng hướng về tác nhân tổng quát. Chủ không gian và trưởng dự án là hai vai trò theo hai phạm vi; không vẽ kế thừa giữa chúng.

Gộp khách và người đã đăng nhập vào tác nhân Người dùng để đơn giản hóa. Điều kiện đăng nhập ghi một lần trong chú thích. Không thêm Admin hệ thống: tài liệu Sprint và mô hình ứng dụng chưa định nghĩa vai trò quản trị toàn hệ thống. Cơ sở dữ liệu, lưu trữ tệp và bộ quét nhắc việc là thành phần nội bộ.

## Các use case tổng quát

| Mã | Tên trên sơ đồ | Nội dung được gộp | Tác nhân tham gia | Sprint |
| --- | --- | --- | --- | --- |
| UC01 | Quản lý tài khoản | Đăng ký, đăng nhập, đăng xuất, hồ sơ và ảnh đại diện. | A1 | S1, S4 |
| UC02 | Quản lý không gian làm việc | Tạo, xem, sửa không gian trong phạm vi quyền. | A1 tạo/xem; A2 quản lý | S1 |
| UC03 | Quản lý dự án | Tạo, xem và cập nhật thông tin dự án. | A2 tạo; A3 xem; A4 quản lý | S1 |
| UC04 | Quản lý thành viên | Thêm, gỡ, xem thành viên và thay đổi vai trò. | A2 ở không gian; A3 xem; A4 ở dự án | S1, S3 |
| UC05 | Quản lý phân quyền | Xem ma trận, thiết lập và khôi phục quyền mặc định. | A4 | S3 |
| UC06 | Quản lý công việc | Tạo, sửa, xóa, xem chi tiết, danh sách và Kanban. | A3 sử dụng; A4 quản lý | S1 |
| UC07 | Quản lý phân công công việc | Giao việc, gỡ người phụ trách, đặt ưu tiên và hạn chót. | A4 | S2 |
| UC08 | Quản lý tiến độ công việc | Đổi trạng thái, nộp duyệt, nghiệm thu/trả lại, lọc và xem lịch sử. | A3 thực hiện; A4 nghiệm thu | S2 |
| UC09 | Quản lý lời mời | Gửi lời mời, xem và chấp nhận hoặc từ chối lời mời. | A1 trả lời; A4 gửi | S3 |
| UC10 | Quản lý thông báo | Xem thông báo, số chưa đọc, đánh dấu đã đọc và tùy chọn thông báo. | A1 | S3, S4 |
| UC11 | Quản lý nhắc việc | Thiết lập nhắc, nhận nhắc gần hạn/quá hạn và tùy chọn giờ nhắc. | A3 | S4 |
| UC12 | Quản lý minh chứng | Tải lên, xem, tải xuống và xóa tệp minh chứng theo quyền. | A3 sử dụng; A4 quản lý | S4 |
| UC13 | Quản lý Sprint | Product Backlog, tạo/điều chỉnh Sprint, gán công việc, bắt đầu/kết thúc và xem tiến độ. | A3 xem; A4 quản lý | S5 |
| UC14 | Quản lý tích hợp GitHub | Kết nối/ngắt repository, ghi nhận push, liên kết commit và xem lịch sử code. | A3 xem; A4 quản lý; A5 cung cấp sự kiện | S5 |
| UC15 | Quản lý báo cáo thống kê | Dashboard, bộ lọc dự án/thành viên và Burndown Chart. | A3 trong phạm vi được tham gia | S2, S6 |

Một liên kết tới nhóm “Quản lý” thể hiện tác nhân có tham gia nghiệp vụ đó, không có nghĩa được thực hiện mọi thao tác trong nhóm. Ghi chú chung trên hình: “Thao tác cụ thể phụ thuộc vai trò và quyền trong từng không gian, dự án”. Các mô tả trong bảng là nơi phân biệt quyền xem, thực hiện và quản lý.

## Quan hệ và bố cục

- Một ranh giới hệ thống mang tên Hệ thống quản lý dự án, 15 oval ở bên trong và tác nhân ở bên ngoài.
- Dùng đường liền không mũi tên cho liên kết tác nhân với nghiệp vụ. Giữ cây kế thừa tác nhân nhỏ, rõ.
- Không thêm include/extend chỉ để nối các nhóm quản lý. Các thao tác CRUD là những lựa chọn, không phải tất cả đều luôn được thực hiện cùng nhau. Với mức tổng quát này, association và actor generalization đủ để mô tả quan hệ chính xác.
- Tên hiển thị chủ yếu là “Quản lý ...”; mã UC nhỏ hơn tên. Chỉ dấu Sprint có thể nằm trong dòng phụ, không chiếm trọng tâm.
- Chọn trang ngang vừa đủ, dự kiến A3 hoặc A2 sau khi bố trí. Nền trắng, đường nét đen/xám, một màu nhấn nhẹ; chữ tiếng Việt rõ, không tạo bảy khối màu khác nhau.
- Có thể lặp hình cùng mã tác nhân ở các vị trí khác nhau để giảm giao cắt; đó là một vai trò được lặp về bố cục, không phải tác nhân mới.
- Không có oval chứa endpoint, session, CSRF, xác thực HMAC, ghi DB hay sinh mã task.

## Bốn sơ đồ trình tự ở mức tổng quát

### SD01 Quản lý lời mời tham gia dự án

Thành phần: Người được mời, Giao diện, Hệ thống, Cơ sở dữ liệu.

Người dùng mở lời mời -> hệ thống lấy lời mời phù hợp -> người dùng chọn chấp nhận/từ chối -> hệ thống kiểm tra người nhận và hạn lời mời -> cập nhật kết quả; nếu chấp nhận thì thêm thành viên -> thông báo kết quả. Dùng một khung alt cho hợp lệ/không hợp lệ và một khung alt cho chấp nhận/từ chối. Không có nhánh chi tiết theo mã HTTP.

### SD02 Quản lý minh chứng và nghiệm thu công việc

Thành phần: Thành viên, Trưởng dự án, Giao diện, Hệ thống, Cơ sở dữ liệu.

Thành viên gửi minh chứng -> hệ thống lưu tệp và thông tin -> thành viên nộp duyệt -> kiểm tra minh chứng và quyền -> cập nhật Chờ duyệt -> trưởng dự án xem công việc và minh chứng -> chọn nghiệm thu hoặc trả lại -> cập nhật Hoàn thành hoặc Đang làm -> lưu lịch sử và trả kết quả. Chỉ giữ nhánh thiếu minh chứng và hai kết quả nghiệm thu; có ghi chú kiểm tra quyền. Việc lưu tệp là xử lý nội bộ của Hệ thống, CSDL lưu thông tin liên quan.

Không bắt buộc tải tệp mới nếu đã có minh chứng hợp lệ. Mô hình vẫn phân biệt người thực hiện và người nghiệm thu.

### SD03 Quản lý nhắc việc

Thành phần: Người dùng, Giao diện, Hệ thống, Cơ sở dữ liệu.

Người dùng cấu hình nhắc -> hệ thống lưu -> loop kiểm tra định kỳ: đọc công việc và quy tắc nhắc -> xét gần hạn/quá hạn, chưa hoàn thành và chưa nhắc trong kỳ -> lưu thông báo -> giao diện hiển thị nhắc việc. Chỉ một khung loop và một khung opt/alt theo điều kiện cần nhắc. Bộ lập lịch nằm trong Hệ thống, không là tác nhân ngoài.

Nhánh quá hạn là yêu cầu theo Sprint 4, không tuyên bố mã hiện tại đã thực hiện. Nhắc tuân thủ lựa chọn cá nhân và giờ im lặng. Không thêm email hoặc realtime.

### SD04 Quản lý tích hợp GitHub

Thành phần: GitHub, Hệ thống, Cơ sở dữ liệu.

GitHub gửi push -> hệ thống kiểm tra tính hợp lệ -> kiểm tra đã xử lý -> nếu mới thì lưu push/commit -> tìm mã công việc -> nếu khớp thì liên kết commit -> trả kết quả. Giữ nhánh sự kiện không hợp lệ/đã xử lý và một opt có công việc phù hợp. Không nêu thuật toán chữ ký hoặc transaction ở nhãn hình. Ghi chú ngắn: push không tự nghiệm thu công việc.

## Giới hạn và các lựa chọn của người thực hiện

Phạm vi này theo yêu cầu Sprint, không phải chứng nhận đã triển khai. Các yêu cầu còn thiếu như sửa workspace, xóa task, sửa Sprint, nhắc quá hạn và Burndown vẫn thuộc nghiệp vụ tương ứng. S7–S8 là kiểm thử, CI/CD, triển khai, tài liệu và bàn giao; không tạo thêm oval nếu chưa có chức năng ứng dụng tương ứng.

Người vẽ tự quyết tọa độ, kích thước, điểm nối, xuống dòng, thứ tự nhóm và cỡ trang phù hợp. Không cần hỏi thêm về màu sắc hoặc cách đặt từng hình. Tất cả hình và đường nối phải chỉnh sửa được trong draw.io.

Trang Google Drive đã chọn đang hiển thị Chỉ đọc. Khi vẽ, giữ bản gốc và thử tạo bản sao chỉnh sửa qua giao diện bình thường. Nếu không thể thì giao tệp .drawio hoàn chỉnh, nói rõ chưa cập nhật được tệp gốc; không thay quyền chia sẻ. Không sửa mã ứng dụng, không ghi/reset dữ liệu thật, không commit/push/deploy.

## Kiểm tra trước khi giao bản vẽ

Đủ 15 mã UC, năm tác nhân và bốn sơ đồ trình tự; chỉ một trang use case. Quan hệ kế thừa đúng chiều và không gán quyền quản trị toàn hệ thống. Kiểm tra XML, ID và endpoint của các edge. Mở trong draw.io để kiểm tra nhãn, chữ tiếng Việt, đường nối và các khung trình tự. Kiểm tra toàn trang và các vùng phóng to, sửa mọi phần chồng chữ/đường trước khi giao. Báo đúng nơi lưu tệp và tình trạng cập nhật trang gốc.
