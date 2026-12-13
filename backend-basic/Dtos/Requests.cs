namespace QuanLyDuAn.Basic.Dtos;

// Dữ liệu client gửi lên (body JSON). Dùng DateTimeOffset để nhận được cả giờ có múi giờ.
public record CreateProjectRequest(Guid WorkspaceId, string Code, string Name, string? Description);
public record UpdateProjectRequest(string Name, string? Description);

public record CreateTaskRequest(string Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt);
public record UpdateTaskRequest(string Title, string? Description, string Priority, Guid? AssigneeId, DateTimeOffset? DueAt);

public record MoveTaskRequest(string Status);

public record SprintRequest(string Name, string? Goal, DateOnly StartDate, DateOnly EndDate);
public record AssignSprintRequest(Guid? SprintId);   // null = đưa task về backlog

public record InviteRequest(string Email, string? Role);

public record ReminderRequest(bool Enabled, int IntervalMinutes);

public record ConnectGitHubRequest(string Owner, string Repo);
