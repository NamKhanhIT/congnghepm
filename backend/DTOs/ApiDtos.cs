namespace QuanLyDuAn.Api.DTOs;

// Cấu trúc lỗi trả về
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
    DateTimeOffset? DueAt, DateTimeOffset? CompletedAt, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, int Version,
    int AttachmentCount = 0, int CommitCount = 0);

// Cập nhật công việc
public record UpdateTaskRequest(
    string? Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt, int Version,
    bool ClearAssignee = false, bool ClearDueDate = false, Guid? SprintId = null, bool ClearSprint = false);

public record CreateTaskRequest(
    string Title, string? Description, string? Priority, Guid? AssigneeId, DateTimeOffset? DueAt, Guid? SprintId = null);
public record ChangeTaskStatusRequest(string Status, int Version);
public record TaskStatusHistoryDto(Guid Id, string OldStatus, string NewStatus, string ChangedByName, DateTimeOffset ChangedAt);

public record TaskListResponse(IReadOnlyList<TaskDto> Items, int Page, int PageSize, int Total);

public record SprintDto(Guid Id, Guid ProjectId, string Name, string Goal, DateOnly StartDate, DateOnly EndDate, string Status, DateTimeOffset CreatedAt);
public record CreateSprintRequest(string Name, string? Goal, DateOnly StartDate, DateOnly EndDate);
public record UpdateSprintRequest(string? Name, string? Goal, DateOnly? StartDate, DateOnly? EndDate);
public record CompleteSprintRequest(string? MoveUnfinishedTo = null, Guid? TargetSprintId = null);
public record BatchAssignSprintRequest(IReadOnlyList<Guid> TaskIds, Guid? SprintId);
public record BatchAssignResultDto(int UpdatedCount);
public record SetTaskSprintRequest(Guid? SprintId, int Version);

// Tiến độ sprint
public record SprintSummaryDto(
    Guid Id, Guid ProjectId, string Name, string Goal, DateOnly StartDate, DateOnly EndDate, string Status,
    int TotalTasks, int DoneTasks, int OpenTasks, int OverdueTasks);

public record GitHubRepositoryDto(
    Guid Id, long? InstallationId, long GitHubRepositoryId, string FullName, string HtmlUrl, string Status, DateTimeOffset ConnectedAt,
    string DefaultBranch = "main", bool HasAccessToken = false, string? WebhookUrl = null, bool HasWebhookSecret = false,
    DateTimeOffset? LastSyncedAt = null, DateTimeOffset? LastWebhookAt = null, int TotalCommits = 0, int LinkedCommits = 0);
public record ConnectGitHubRequest(
    string? Repo = null, string? AccessToken = null, long? InstallationId = null, long? RepositoryId = null, bool ClearAccessToken = false);
public record ConnectGitHubResponse(GitHubRepositoryDto Repository, string WebhookSecret);
public record GitHubSecretDto(string WebhookUrl, string? WebhookSecret, bool UsingGlobalFallback = false);
public record GitHubSyncRequest(string? Branch = null);
public record GitHubSyncResultDto(int CommitsAdded, int LinksCreated, DateTimeOffset LastSyncedAt, string Branch);
public record GitHubCommitDto(
    Guid Id, string Sha, string Message, string? AuthorName, DateTimeOffset CommittedAt, string HtmlUrl, bool Linked,
    IReadOnlyList<string>? LinkedTaskCodes = null, string? LinkSource = null);
public record GitHubPushDto(
    Guid Id, string Branch, string BeforeSha, string AfterSha, bool IsForced, bool IsDeleted,
    string? PusherName, int CommitCount, DateTimeOffset ReceivedAt);
public record LinkCommitRequest(Guid CommitId);

// Tổng hợp công việc

// Dự án kèm số liệu
public record ProjectSummaryDto(
    Guid Id, Guid WorkspaceId, string WorkspaceName, string Code, string Name, string Description, string Role,
    int TotalTasks, int DoneTasks, int OverdueTasks, int MyTasks);

// Sprint đang chạy
public record ActiveSprintDto(
    Guid Id, Guid ProjectId, string ProjectCode, string ProjectName,
    string Name, string Goal, DateOnly StartDate, DateOnly EndDate, int TotalTasks, int DoneTasks);

// Tổng quan
public record OverviewDto(
    int WorkspaceCount, int ProjectCount,
    int TotalTasks, int TodoTasks, int DoingTasks, int ReviewTasks, int DoneTasks, int OverdueTasks,
    int MyTaskCount, int MyOverdueTasks,
    IReadOnlyList<ProjectSummaryDto> Projects,
    IReadOnlyList<ActiveSprintDto> ActiveSprints);

// Việc của tôi
public record ProjectTaskDto(TaskDto Task, string ProjectCode, string ProjectName);
public record MyTaskListResponse(IReadOnlyList<ProjectTaskDto> Items, int Page, int PageSize, int Total);
