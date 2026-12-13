using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Xử lý webhook push và đồng bộ commit từ GitHub
public class GitHubWebhookService
{
    // Mã task dạng DA-123
    private static readonly Regex TaskCodePattern = new(@"\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private readonly AppDbContext _db;
    private readonly NotificationService _notifications;

    public GitHubWebhookService(AppDbContext db, NotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    // Kiểm tra chữ ký HMAC-SHA256
    public static bool VerifySignature(string secret, byte[] body, string? signatureHeader)
    {
        if (string.IsNullOrWhiteSpace(signatureHeader)) return false;
        if (!signatureHeader.StartsWith("sha256=", StringComparison.Ordinal)) return false;
        var provided = signatureHeader["sha256=".Length..].Trim();
        if (provided.Length != 64) return false;

        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), body);
        var expectedHex = Convert.ToHexString(expected).ToLowerInvariant();
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expectedHex),
            Encoding.ASCII.GetBytes(provided.ToLowerInvariant()));
    }

    // Trích mã task xuất hiện trong commit message
    public static IReadOnlyList<string> ExtractTaskCodes(string message)
        => TaskCodePattern.Matches(message ?? string.Empty)
            .Select(m => $"{m.Groups[1].Value.ToUpperInvariant()}-{m.Groups[2].Value}")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

    // Lưu delivery, push, commit và tự động gắn task từ webhook push
    public async Task<(int CommitsSaved, int LinksCreated)> ProcessPushAsync(
        GitHubRepository repository,
        string deliveryId,
        string eventType,
        string branch,
        string beforeSha,
        string afterSha,
        bool forced,
        bool deleted,
        string? pusherName,
        IReadOnlyList<GitHubPayload.Commit> commits,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == repository.ProjectId, ct);

        // Ghi nhận delivery để chống xử lý trùng
        var delivery = new GitHubDelivery
        {
            DeliveryId = deliveryId,
            RepositoryId = repository.Id,
            EventType = eventType
        };
        _db.GitHubDeliveries.Add(delivery);
        await _db.SaveChangesAsync(ct);

        var now = DateTimeOffset.UtcNow;
        _db.GitHubPushes.Add(new GitHubPush
        {
            DeliveryId = delivery.Id,
            RepositoryId = repository.Id,
            Branch = branch,
            BeforeSha = beforeSha,
            AfterSha = afterSha,
            IsForced = forced,
            IsDeleted = deleted,
            PusherName = string.IsNullOrWhiteSpace(pusherName) ? null : pusherName.Trim(),
            CommitCount = commits.Count,
            ReceivedAt = now
        });

        await _db.GitHubRepositories
            .Where(r => r.Id == repository.Id)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(r => r.LastWebhookAt, now)
                .SetProperty(r => r.UpdatedAt, now), ct);

        var saved = 0;
        var links = 0;
        foreach (var payload in commits)
        {
            var sha = payload.Sha?.Trim().ToLowerInvariant() ?? string.Empty;
            if (sha.Length != 40) continue;

            var commit = await _db.GitHubCommits
                .FirstOrDefaultAsync(c => c.RepositoryId == repository.Id && c.Sha == sha, ct);
            if (commit is null)
            {
                commit = new GitHubCommit
                {
                    RepositoryId = repository.Id,
                    ProjectId = repository.ProjectId,
                    Sha = sha,
                    Message = payload.Message ?? string.Empty,
                    AuthorName = payload.Author?.Name ?? payload.Author?.Email,
                    CommittedAt = (payload.CommittedAt ?? payload.Timestamp ?? now).ToUniversalTime(),
                    HtmlUrl = payload.HtmlUrl ?? payload.Url ?? string.Empty
                };
                _db.GitHubCommits.Add(commit);
                await _db.SaveChangesAsync(ct);
                saved++;
            }

            links += await LinkCommitToTasksAsync(
                commit,
                project.Code,
                linkSource: "webhook",
                actorEmail: payload.Author?.Email ?? payload.Committer?.Email,
                actorUserId: null,
                ct);
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return (saved, links);
    }

    // Đồng bộ danh sách commit kéo trực tiếp từ GitHub REST API
    public async Task<(int CommitsAdded, int LinksCreated, DateTimeOffset LastSyncedAt)> SyncCommitsAsync(
        GitHubRepository repository,
        IReadOnlyList<GitHubClient.FetchedCommit> commits,
        Guid actorUserId,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == repository.ProjectId, ct);
        var now = DateTimeOffset.UtcNow;

        var added = 0;
        var links = 0;
        foreach (var item in commits)
        {
            var existing = await _db.GitHubCommits
                .FirstOrDefaultAsync(c => c.RepositoryId == repository.Id && c.Sha == item.Sha, ct);

            var commit = existing;
            if (commit is null)
            {
                commit = new GitHubCommit
                {
                    RepositoryId = repository.Id,
                    ProjectId = repository.ProjectId,
                    Sha = item.Sha,
                    Message = item.Message,
                    AuthorName = item.AuthorName ?? item.AuthorEmail,
                    CommittedAt = item.CommittedAt.ToUniversalTime(),
                    HtmlUrl = item.HtmlUrl
                };
                _db.GitHubCommits.Add(commit);
                await _db.SaveChangesAsync(ct);
                added++;
            }

            links += await LinkCommitToTasksAsync(
                commit,
                project.Code,
                linkSource: "sync",
                actorEmail: item.AuthorEmail,
                actorUserId: actorUserId,
                ct);
        }

        await _db.GitHubRepositories
            .Where(r => r.Id == repository.Id)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(r => r.LastSyncedAt, now)
                .SetProperty(r => r.UpdatedAt, now), ct);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return (added, links, now);
    }

    // Tự động liên kết commit với công việc theo mã CODE-123 của đúng dự án
    private async Task<int> LinkCommitToTasksAsync(
        GitHubCommit commit,
        string expectedProjectCode,
        string linkSource,
        string? actorEmail,
        Guid? actorUserId,
        CancellationToken ct)
    {
        var codes = ExtractTaskCodes(commit.Message);
        if (codes.Count == 0) return 0;

        var normalizedProjectCode = expectedProjectCode.ToUpperInvariant();
        Guid? resolvedActorId = actorUserId;
        if (resolvedActorId is null && !string.IsNullOrWhiteSpace(actorEmail))
        {
            var lowered = actorEmail.Trim().ToLowerInvariant();
            resolvedActorId = await _db.Users.AsNoTracking()
                .Where(u => u.Email.ToLower() == lowered)
                .Select(u => (Guid?)u.Id)
                .FirstOrDefaultAsync(ct);
        }

        var created = 0;
        var summary = FirstLine(commit.Message);
        foreach (var code in codes)
        {
            var parts = code.Split('-');
            if (!string.Equals(parts[0], normalizedProjectCode, StringComparison.OrdinalIgnoreCase)) continue;
            if (!int.TryParse(parts[1], out var number)) continue;

            var task = await _db.Tasks
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.ProjectId == commit.ProjectId && t.Number == number, ct);
            if (task is null) continue;

            var already = await _db.TaskCommits
                .AnyAsync(tc => tc.TaskId == task.Id && tc.CommitId == commit.Id, ct);
            if (already) continue;

            _db.TaskCommits.Add(new TaskCommit
            {
                TaskId = task.Id,
                CommitId = commit.Id,
                ProjectId = commit.ProjectId,
                LinkedBy = resolvedActorId,
                LinkSource = linkSource
            });
            created++;

            var recipients = new List<Guid>();
            if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
            if (recipients.Count == 0 || task.CreatedBy != task.AssigneeId) recipients.Add(task.CreatedBy);

            var shortSha = commit.Sha[..Math.Min(7, commit.Sha.Length)];
            await _notifications.CreateManyAsync(
                recipients,
                "commitLinked",
                $"{normalizedProjectCode}-{task.Number} · Commit {shortSha}",
                string.IsNullOrWhiteSpace(summary)
                    ? $"Commit {shortSha} đã được liên kết với công việc “{task.Title}”."
                    : $"Commit {shortSha} ({summary}) đã được liên kết với công việc “{task.Title}”.",
                "task",
                task.Id,
                task.ProjectId,
                resolvedActorId,
                ct);
        }

        if (created > 0)
            await _db.SaveChangesAsync(ct);
        return created;
    }

    private static string FirstLine(string text)
    {
        var line = (text ?? string.Empty).Split('\n')[0].Trim();
        return line.Length > 120 ? line[..117] + "…" : line;
    }
}

// Payload webhook push từ GitHub
public class GitHubPayload
{
    public string? Ref { get; set; }
    public string? Before { get; set; }
    public string? After { get; set; }
    public bool Forced { get; set; }
    public bool Deleted { get; set; }
    public RepositoryPayload? Repository { get; set; }
    public PusherPayload? Pusher { get; set; }
    public List<Commit> Commits { get; set; } = new();

    public class RepositoryPayload
    {
        public long Id { get; set; }
        public string? FullName { get; set; }
        public string? HtmlUrl { get; set; }
    }

    public class PusherPayload
    {
        public string? Name { get; set; }
        public string? Email { get; set; }
    }

    public class Commit
    {
        public string? Sha { get; set; }
        public string? Id { get; set; }
        public string? Message { get; set; }
        public Author? Author { get; set; }
        public Author? Committer { get; set; }
        public DateTimeOffset? CommittedAt { get; set; }
        public DateTimeOffset? Timestamp { get; set; }
        public string? HtmlUrl { get; set; }
        public string? Url { get; set; }
    }

    public class Author
    {
        public string? Name { get; set; }
        public string? Email { get; set; }
    }
}
