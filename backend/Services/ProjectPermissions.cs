namespace QuanLyDuAn.Api.Services;

/// Danh mục quyền chi tiết trong một dự án.
///
/// Mỗi quyền thuộc một nhóm (module) và có mô tả để hiển thị trong bảng phân quyền.
/// Quyền của vai trò mặc định: manager có toàn bộ, member chỉ có nhóm công việc.
/// Bảng project_permissions có thể ghi đè từng quyền cho từng thành viên.
public static class ProjectPermissions
{
    public sealed record Definition(
        string Key,
        string Group,
        string Label,
        string Description,
        bool DefaultForManager,
        bool DefaultForMember);

    /// Nhóm quyền theo module, thứ tự hiển thị trong bảng phân quyền.
    public static readonly string[] Groups =
    [
        "Tổng quan dự án",
        "Công việc",
        "Thành viên & phân quyền",
        "Sprint",
        "GitHub",
        "Minh chứng & tệp",
        "Không gian làm việc",
        "Cài đặt dự án"
    ];

    public static readonly IReadOnlyList<Definition> All =
    [
        // --- Tổng quan dự án ---
        new("project.view", "Tổng quan dự án", "Xem dự án",
            "Xem thông tin, mô tả và mã của dự án.", true, true),
        new("project.viewStats", "Tổng quan dự án", "Xem thống kê",
            "Xem tiến độ, số liệu công việc và biểu đồ tổng quan của dự án.", true, true),
        new("project.export", "Tổng quan dự án", "Xuất dữ liệu",
            "Xuất danh sách công việc và số liệu dự án ra tệp.", true, false),
        new("project.rename", "Tổng quan dự án", "Đổi tên dự án",
            "Đổi tên và mô tả của dự án.", true, false),

        // --- Công việc ---
        new("task.view", "Công việc", "Xem công việc",
            "Xem danh sách và chi tiết công việc trong dự án.", true, true),
        new("task.create", "Công việc", "Tạo công việc",
            "Tạo công việc mới trong dự án.", true, true),
        new("task.edit", "Công việc", "Sửa công việc",
            "Sửa tiêu đề, mô tả của công việc.", true, true),
        new("task.editAll", "Công việc", "Sửa mọi công việc",
            "Sửa công việc của người khác, không giới hạn theo người phụ trách.", true, false),
        new("task.assign", "Công việc", "Phân công",
            "Giao hoặc gỡ người phụ trách của công việc.", true, false),
        new("task.priority", "Công việc", "Đổi ưu tiên & hạn chót",
            "Thay đổi mức ưu tiên và thời hạn của công việc.", true, false),
        new("task.changeStatus", "Công việc", "Đổi trạng thái",
            "Chuyển công việc qua các bước trạng thái trong luồng.", true, true),
        new("task.approve", "Công việc", "Nghiệm thu",
            "Xác nhận hoàn thành hoặc trả lại công việc đang chờ duyệt.", true, false),
        new("task.delete", "Công việc", "Xoá công việc",
            "Xoá công việc khỏi dự án.", true, false),
        new("task.sprint", "Công việc", "Gán vào Sprint",
            "Chọn công việc đưa vào hoặc gỡ khỏi Sprint.", true, false),

        // --- Thành viên & phân quyền ---
        new("member.view", "Thành viên & phân quyền", "Xem thành viên",
            "Xem danh sách thành viên và vai trò của họ.", true, true),
        new("member.invite", "Thành viên & phân quyền", "Mời thành viên",
            "Gửi lời mời tham gia dự án tới người dùng khác.", true, false),
        new("member.remove", "Thành viên & phân quyền", "Gỡ thành viên",
            "Gỡ thành viên khỏi dự án.", true, false),
        new("member.changeRole", "Thành viên & phân quyền", "Đổi vai trò",
            "Nâng hoặc hạ vai trò của một thành viên.", true, false),
        new("member.viewPermissions", "Thành viên & phân quyền", "Xem bảng phân quyền",
            "Xem ma trận quyền chi tiết của dự án.", true, false),
        new("member.managePermissions", "Thành viên & phân quyền", "Phân quyền",
            "Tự do bật/tắt từng quyền cho từng thành viên.", true, false),

        // --- Sprint ---
        new("sprint.view", "Sprint", "Xem Sprint",
            "Xem danh sách Sprint và tiến độ từng Sprint.", true, true),
        new("sprint.create", "Sprint", "Tạo Sprint",
            "Tạo Sprint mới cho dự án.", true, false),
        new("sprint.edit", "Sprint", "Sửa Sprint",
            "Sửa tên, mục tiêu và ngày của Sprint.", true, false),
        new("sprint.start", "Sprint", "Bắt đầu Sprint",
            "Chuyển Sprint từ đã lên kế hoạch sang đang chạy.", true, false),
        new("sprint.complete", "Sprint", "Kết thúc Sprint",
            "Kết thúc Sprint đang chạy, giữ nguyên công việc còn dở.", true, false),
        new("sprint.assign", "Sprint", "Gán công việc vào Sprint",
            "Đưa công việc vào hoặc gỡ khỏi Sprint.", true, false),

        // --- GitHub ---
        new("github.view", "GitHub", "Xem kết nối GitHub",
            "Xem repository đã liên kết và lịch sử commit.", true, true),
        new("github.connect", "GitHub", "Kết nối / ngắt kết nối",
            "Liên kết hoặc ngắt kết nối repository GitHub của dự án.", true, false),
        new("github.linkCommit", "GitHub", "Liên kết commit",
            "Gắn commit vào công việc thủ công.", true, true),

        // --- Minh chứng & tệp ---
        new("attachment.view", "Minh chứng & tệp", "Xem minh chứng",
            "Xem và tải minh chứng đính kèm của công việc.", true, true),
        new("attachment.upload", "Minh chứng & tệp", "Tải minh chứng lên",
            "Đính kèm ảnh hoặc tệp làm minh chứng hoàn thành.", true, true),
        new("attachment.delete", "Minh chứng & tệp", "Xoá minh chứng",
            "Xoá minh chứng đã đính kèm.", true, false),
        new("reminder.manage", "Minh chứng & tệp", "Đặt nhắc việc",
            "Bật/tắt và điều chỉnh nhắc việc liên tục cho công việc của mình.", true, true),

        // --- Không gian làm việc ---
        new("workspace.moveProject", "Không gian làm việc", "Chuyển dự án",
            "Di dời dự án sang không gian làm việc khác.", true, false),
        new("workspace.createProject", "Không gian làm việc", "Tạo dự án",
            "Tạo dự án mới trong không gian làm việc.", true, false),

        // --- Cài đặt dự án ---
        new("project.update", "Cài đặt dự án", "Sửa dự án",
            "Sửa thông tin dự án (tên, mô tả).", true, false),
        new("project.delete", "Cài đặt dự án", "Xoá dự án",
            "Xoá dự án cùng toàn bộ công việc và sprint của dự án.", true, false),
        new("project.github", "Cài đặt dự án", "Quản lý tích hợp GitHub",
            "Cài đặt kết nối GitHub của dự án.", true, false),
        new("project.settings", "Cài đặt dự án", "Mở cài đặt dự án",
            "Truy cập các thiết lập nâng cao của dự án.", true, false)
    ];

    private static readonly Dictionary<string, Definition> Index =
        All.ToDictionary(d => d.Key, StringComparer.OrdinalIgnoreCase);

    public static bool IsKnown(string key) => Index.ContainsKey(key);

    public static Definition? Find(string key)
        => Index.TryGetValue(key, out var definition) ? definition : null;

    /// Danh sách quyền mặc định theo vai trò trong dự án.
    public static IReadOnlyList<string> DefaultsFor(string role)
    {
        var isManager = role == "manager";
        return All
            .Where(d => isManager ? d.DefaultForManager : d.DefaultForMember)
            .Select(d => d.Key)
            .ToList();
    }

    /// Quyền mà mọi thành viên đều có, không thể tắt (để không tự khoá mình ra khỏi dự án).
    public static readonly string[] AlwaysGranted =
    [
        "project.view",
        "task.view",
        "member.view"
    ];
}
