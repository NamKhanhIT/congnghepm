namespace QuanLyDuAn.Api.Models;

public class GitHubRepository
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }
    public long? InstallationId { get; set; }
    public long GitHubRepositoryId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string HtmlUrl { get; set; } = string.Empty;
    public string DefaultBranch { get; set; } = "main";
    public string? AccessTokenEncrypted { get; set; }
    public string? WebhookSecretEncrypted { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public DateTimeOffset? LastWebhookAt { get; set; }
    public string Status { get; set; } = "connected";
    public Guid ConnectedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<GitHubDelivery> Deliveries { get; set; } = new List<GitHubDelivery>();
    public ICollection<GitHubCommit> Commits { get; set; } = new List<GitHubCommit>();
}

public class GitHubDelivery
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string DeliveryId { get; set; } = string.Empty;
    public Guid RepositoryId { get; set; }
    public GitHubRepository? Repository { get; set; }
    public string EventType { get; set; } = string.Empty;
    public DateTimeOffset ProcessedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class GitHubCommit
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RepositoryId { get; set; }
    public GitHubRepository? Repository { get; set; }
    public Guid ProjectId { get; set; }
    public string Sha { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? AuthorName { get; set; }
    public DateTimeOffset CommittedAt { get; set; }
    public string HtmlUrl { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<TaskCommit> TaskCommits { get; set; } = new List<TaskCommit>();
}

public class GitHubPush
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DeliveryId { get; set; }
    public GitHubDelivery? Delivery { get; set; }
    public Guid RepositoryId { get; set; }
    public string Branch { get; set; } = string.Empty;
    public string BeforeSha { get; set; } = string.Empty;
    public string AfterSha { get; set; } = string.Empty;
    public bool IsForced { get; set; }
    public bool IsDeleted { get; set; }
    public string? PusherName { get; set; }
    public int CommitCount { get; set; }
    public DateTimeOffset ReceivedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class TaskCommit
{
    public Guid TaskId { get; set; }
    public TaskItem? Task { get; set; }
    public Guid CommitId { get; set; }
    public GitHubCommit? Commit { get; set; }
    public Guid ProjectId { get; set; }
    public Guid? LinkedBy { get; set; }
    public string LinkSource { get; set; } = "manual";
    public DateTimeOffset LinkedAt { get; set; } = DateTimeOffset.UtcNow;
}
