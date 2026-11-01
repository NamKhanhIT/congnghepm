using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Xử lý webhook push của GitHub: kiểm tra chữ ký, lưu delivery/push/commit và
/// liên kết commit với task theo mã DA-123 trong commit message.
/// </summary>
public class GitHubWebhookService
{
    // Mã task dạng DA-123, chỉ nhận chữ hoa và số.
    private static readonly Regex TaskCodePattern = new(@"\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b", RegexOptions.Compiled);

    private readonly AppDbContext _db;

    public GitHubWebhookService(AppDbContext db) => _db = db;

    /// So sánh HMAC SHA-256 an toàn trước khi parse hay ghi bất kỳ dữ liệu nào.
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

    /// Trả về mã task tìm thấy trong commit message.
    public static IReadOnlyList<string> ExtractTaskCodes(string message)
        => TaskCodePattern.Matches(message ?? string.Empty)
            .Select(m => $"{m.Groups[1].Value}-{m.Groups[2].Value}")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

    /// Ghi delivery, push, commit và liên kết task trong một transaction.
    /// Trả về số commit mới lưu và số liên kết tạo được.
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

        // Ràng buộc duy nhất trên delivery_id chặn xử lý trùng.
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
                CommittedAt = payload.CommittedAt ?? DateTimeOffset.UtcNow,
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

    /// Đối chiếu mã task trong commit message với task cùng dự án, rồi tạo task_commits.
    private async Task<int> LinkCommitToTasksAsync(GitHubCommit commit, CancellationToken ct)
    {
        var codes = ExtractTaskCodes(commit.Message);
        if (codes.Count == 0) return 0;

        var created = 0;
        foreach (var code in codes)
        {
            var parts = code.Split('-');
            var projectCode = parts[0].ToUpperInvariant();
            if (!int.TryParse(parts[1], out var number)) continue;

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

/// Cấu trúc payload push tối thiểu cần dùng từ GitHub.
public class GitHubPayload
{
    public string? Ref { get; set; }
    public string? Before { get; set; }
    public string? After { get; set; }
    public bool Forced { get; set; }
    public bool Deleted { get; set; }
    public RepositoryPayload? Repository { get; set; }
    public List<Commit> Commits { get; set; } = new();

    public class RepositoryPayload
    {
        public long Id { get; set; }
        public string? FullName { get; set; }
        public string? HtmlUrl { get; set; }
    }

    public class Commit
    {
        public string? Sha { get; set; }
        public string? Message { get; set; }
        public Author? Author { get; set; }
        public Author? Committer { get; set; }
        public DateTimeOffset? CommittedAt { get; set; }
        public string? HtmlUrl { get; set; }
    }

    public class Author
    {
        public string? Name { get; set; }
        public string? Email { get; set; }
    }
}
