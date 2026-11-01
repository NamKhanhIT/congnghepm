namespace QuanLyDuAn.Api.DTOs;

/// Mọi lỗi trả về dùng cùng một cấu trúc, không chứa stack trace.
public record ApiError(string Code, string Message);

public record RegisterRequest(string Email, string FullName, string Password);
public record LoginRequest(string Email, string Password);

public record UserDto(Guid Id, string Email, string FullName);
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

public record CreateTaskRequest(string Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt);
public record UpdateTaskRequest(string? Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt, int Version);
public record ChangeTaskStatusRequest(string Status, int Version);
public record TaskStatusHistoryDto(Guid Id, string OldStatus, string NewStatus, string ChangedByName, DateTimeOffset ChangedAt);

public record TaskListResponse(IReadOnlyList<TaskDto> Items, int Page, int PageSize, int Total);

public record SprintDto(Guid Id, Guid ProjectId, string Name, string Goal, DateOnly StartDate, DateOnly EndDate, string Status, DateTimeOffset CreatedAt);
public record CreateSprintRequest(string Name, string? Goal, DateOnly StartDate, DateOnly EndDate);
public record SetTaskSprintRequest(Guid? SprintId, int Version);

public record GitHubRepositoryDto(Guid Id, long InstallationId, long GitHubRepositoryId, string FullName, string HtmlUrl, string Status, DateTimeOffset ConnectedAt);
public record ConnectGitHubRequest(long InstallationId, long RepositoryId);
public record GitHubCommitDto(Guid Id, string Sha, string Message, string? AuthorName, DateTimeOffset CommittedAt, string HtmlUrl, bool Linked);
public record LinkCommitRequest(Guid CommitId);
