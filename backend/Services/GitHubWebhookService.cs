using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Xử lý webhook push của GitHub
public class GitHubWebhookService
{
    // Mã task dạng DA-123
    private static readonly Regex TaskCodePattern = new(@"\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b", RegexOptions.Compiled);

    private readonly AppDbContext _db;

    public GitHubWebhookService(AppDbContext db) => _db = db;

    // Kiểm tra chữ ký HMAC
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

    // Lấy mã task trong commit message
    public static IReadOnlyList<string> ExtractTaskCodes(string message)
        => TaskCodePattern.Matches(message ?? string.Empty)
            .Select(m => $"{m.Groups[1].Value}-{m.Groups[2].Value}")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

    // Lưu delivery, push, commit
    public async Task<(int CommitsSaved, int LinksCreated)> ProcessPushAsync(
        GitHubRepository repository,
        string deliveryId,
        string eventType,
        string branch,
        string beforeSha,
        string afterSha,
        bool forced,
        bool deleted,
        IReadOnlyList<GitHubPayload.Commit> commits,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        // Chặn xử lý trùng
        var delivery = new GitHubDelivery
        {
            DeliveryId = deliveryId,
            RepositoryId = repository.Id,
            EventType = eventType
        };
        _db.GitHubDeliveries.Add(delivery);
        await _db.SaveChangesAsync(ct);

        _db.GitHubPushes.Add(new GitHubPush
        {
            DeliveryId = delivery.Id,
            RepositoryId = repository.Id,
            Branch = branch,
            BeforeSha = beforeSha,
            AfterSha = afterSha,
            IsForced = forced,
            IsDeleted = deleted
        });

        var saved = 0;
        var links = 0;
        foreach (var payload in commits)
        {
            var sha = payload.Sha?.Trim().ToLowerInvariant() ?? string.Empty;
            if (sha.Length != 40) continue;

            var exists = await _db.GitHubCommits
                .AnyAsync(c => c.RepositoryId == repository.Id && c.Sha == sha, ct);
            if (exists) continue;

            var commit = new GitHubCommit
            {
                RepositoryId = repository.Id,
                ProjectId = repository.ProjectId,
                Sha = sha,
                Message = payload.Message ?? string.Empty,
                AuthorName = payload.Author?.Name ?? payload.Author?.Email,
                // GitHub gửi giờ kèm múi giờ (+07:00), PostgreSQL chỉ nhận UTC
                CommittedAt = payload.CommittedAt?.ToUniversalTime() ?? DateTimeOffset.UtcNow,
                HtmlUrl = payload.HtmlUrl ?? string.Empty
            };
            _db.GitHubCommits.Add(commit);
            await _db.SaveChangesAsync(ct);
            saved++;

            links += await LinkCommitToTasksAsync(commit, ct);
        }

        await tx.CommitAsync(ct);
        return (saved, links);
    }

    // Liên kết commit với task
    private async Task<int> LinkCommitToTasksAsync(GitHubCommit commit, CancellationToken ct)
    {
        var codes = ExtractTaskCodes(commit.Message);
        if (codes.Count == 0) return 0;

        var projectCodeOfRepo = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == commit.ProjectId).Select(p => p.Code).FirstAsync(ct);

        var created = 0;
        foreach (var code in codes)
        {
            var parts = code.Split('-');
            var projectCode = parts[0].ToUpperInvariant();
            if (!int.TryParse(parts[1], out var number)) continue;

            // Chỉ nhận mã đúng của dự án này (tránh "UTF-8" bị hiểu thành task số 8)
            if (!string.Equals(projectCode, projectCodeOfRepo, StringComparison.OrdinalIgnoreCase)) continue;

            var task = await _db.Tasks
                .FirstOrDefaultAsync(t => t.ProjectId == commit.ProjectId && t.Number == number, ct);
            if (task is null) continue;

            var already = await _db.TaskCommits
                .AnyAsync(tc => tc.TaskId == task.Id && tc.CommitId == commit.Id, ct);
            if (already) continue;

            _db.TaskCommits.Add(new TaskCommit
            {
                TaskId = task.Id,
                CommitId = commit.Id,
                ProjectId = commit.ProjectId
            });
            await _db.SaveChangesAsync(ct);
            created++;
        }
        return created;
    }
}

// Payload push
public class GitHubPayload
{
    public string? Ref { get; set; }
    public string? Before { get; set; }
    public string? After { get; set; }
    public bool Forced { get; set; }
    public bool Deleted { get; set; }
    public RepositoryPayload? Repository { get; set; }
    public List<Commit> Commits { get; set; } = new();

    // Tên trường theo đúng JSON GitHub gửi (snake_case, id, timestamp, url)
    public class RepositoryPayload
    {
        public long Id { get; set; }
        [JsonPropertyName("full_name")] public string? FullName { get; set; }
        [JsonPropertyName("html_url")] public string? HtmlUrl { get; set; }
    }

    public class Commit
    {
        [JsonPropertyName("id")] public string? Sha { get; set; }
        public string? Message { get; set; }
        public Author? Author { get; set; }
        public Author? Committer { get; set; }
        [JsonPropertyName("timestamp")] public DateTimeOffset? CommittedAt { get; set; }
        [JsonPropertyName("url")] public string? HtmlUrl { get; set; }
    }

    public class Author
    {
        public string? Name { get; set; }
        public string? Email { get; set; }
    }
}
