namespace QuanLyDuAn.Api.DTOs;

// Mọi lỗi trả về dùng cùng một cấu trúc, không chứa stack trace.
public record ApiError(string Code, string Message);

public record RegisterRequest(string Email, string FullName, string Password);
public record LoginRequest(string Email, string Password);

public record UserDto(Guid Id, string Email, string FullName, string? AvatarUrl = null, string SystemRole = "user", bool MustChangePassword = false, bool AdminElevated = false, DateTimeOffset? AdminElevatedUntil = null);
public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public record ElevateRequest(string Password);
public record AuthConfigDto(bool AllowSelfSignup, int MinPasswordLength, string SystemName, string SupportContact);
public record SessionDto(UserDto User, string CsrfToken);

public record WorkspaceDto(Guid Id, string Name, string Role, DateTimeOffset CreatedAt);
public record CreateWorkspaceRequest(string Name);
public record AddWorkspaceMemberRequest(string Email);
public record WorkspaceMemberDto(Guid UserId, string FullName, string Email, string Role);

public record ProjectDto(Guid Id, Guid WorkspaceId, string Code, string Name, string Description, string Role, DateTimeOffset CreatedAt);
public record CreateProjectRequest(string Code, string Name, string Description);
public record UpdateProjectRequest(string? Name, string? Description);
public record ProjectMemberDto(Guid UserId, string FullName, string Email, string Role);
public record AddProjectMemberRequest(Guid UserId, string Role);

public record TaskDto(
    Guid Id, Guid ProjectId, Guid? SprintId, int Number, string Code, string Title, string Description,
    string Status, string Priority, Guid? AssigneeId, string? AssigneeName, Guid CreatedBy,
    DateTimeOffset? DueAt, DateTimeOffset? CompletedAt, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, int Version);

// ClearAssignee / ClearDueDate cho phép gỡ người phụ trách và hạn chót.
// Vì "null" trong JSON không phân biệt được với "không gửi trường", hai cờ này
// làm rõ ý định khi cần xoá giá trị đang có.
public record UpdateTaskRequest(
    string? Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt, int Version,
    bool ClearAssignee = false, bool ClearDueDate = false);

public record CreateTaskRequest(string Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt);
public record ChangeTaskStatusRequest(string Status, int Version);
public record TaskStatusHistoryDto(Guid Id, string OldStatus, string NewStatus, string ChangedByName, DateTimeOffset ChangedAt);

public record TaskListResponse(IReadOnlyList<TaskDto> Items, int Page, int PageSize, int Total);

public record SprintDto(Guid Id, Guid ProjectId, string Name, string Goal, DateOnly StartDate, DateOnly EndDate, string Status, DateTimeOffset CreatedAt);
public record CreateSprintRequest(string Name, string? Goal, DateOnly StartDate, DateOnly EndDate);
public record SetTaskSprintRequest(Guid? SprintId, int Version);

// Tiến độ sprint: tổng số việc, đã xong, còn dở, quá hạn.
public record SprintSummaryDto(
    Guid Id, Guid ProjectId, string Name, string Goal, DateOnly StartDate, DateOnly EndDate, string Status,
    int TotalTasks, int DoneTasks, int OpenTasks, int OverdueTasks);

public record GitHubRepositoryDto(Guid Id, long InstallationId, long GitHubRepositoryId, string FullName, string HtmlUrl, string Status, DateTimeOffset ConnectedAt);
public record ConnectGitHubRequest(long InstallationId, long RepositoryId);
public record GitHubCommitDto(Guid Id, string Sha, string Message, string? AuthorName, DateTimeOffset CommittedAt, string HtmlUrl, bool Linked);
public record LinkCommitRequest(Guid CommitId);

// ---------- Sprint 2: tổng hợp công việc ----------

// Dự án kèm số liệu công việc, dùng cho danh sách dự án và màn "Tổng quan".
public record ProjectSummaryDto(
    Guid Id, Guid WorkspaceId, string WorkspaceName, string Code, string Name, string Description, string Role,
    int TotalTasks, int DoneTasks, int OverdueTasks, int MyTasks);

// Sprint đang chạy của một dự án, kèm tiến độ để theo dõi theo tuần.
public record ActiveSprintDto(
    Guid Id, Guid ProjectId, string ProjectCode, string ProjectName,
    string Name, string Goal, DateOnly StartDate, DateOnly EndDate, int TotalTasks, int DoneTasks);

// Tổng hợp cho màn "Tổng quan" — chỉ tính dữ liệu của các dự án người dùng là thành viên.
public record OverviewDto(
    int WorkspaceCount, int ProjectCount,
    int TotalTasks, int TodoTasks, int DoingTasks, int ReviewTasks, int DoneTasks, int OverdueTasks,
    int MyTaskCount, int MyOverdueTasks,
    IReadOnlyList<ProjectSummaryDto> Projects,
    IReadOnlyList<ActiveSprintDto> ActiveSprints);

// Công việc kèm thông tin dự án, dùng cho màn "Việc của tôi".
public record ProjectTaskDto(TaskDto Task, string ProjectCode, string ProjectName);
public record MyTaskListResponse(IReadOnlyList<ProjectTaskDto> Items, int Page, int PageSize, int Total);
