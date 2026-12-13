using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api")]
public class GitHubController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly IConfiguration _config;
    private readonly GitHubClient _githubClient;
    private readonly GitHubWebhookService _webhookService;
    private readonly SecretProtector _protector;
    private readonly NotificationService _notifications;

    public GitHubController(
        AppDbContext db,
        AccessService access,
        IConfiguration config,
        GitHubClient githubClient,
        GitHubWebhookService webhookService,
        SecretProtector protector,
        NotificationService notifications)
    {
        _db = db;
        _access = access;
        _config = config;
        _githubClient = githubClient;
        _webhookService = webhookService;
        _protector = protector;
        _notifications = notifications;
    }

    [HttpGet("projects/{projectId:guid}/github")]
    public async Task<ActionResult<GitHubRepositoryDto>> GetRepository(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.view", ct);

        var repo = await _db.GitHubRepositories.AsNoTracking().FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");

        return Ok(await BuildRepoDtoAsync(repo, ct));
    }

    [HttpPost("projects/{projectId:guid}/github")]
    public async Task<ActionResult<ConnectGitHubResponse>> Connect(
        Guid projectId, [FromBody] ConnectGitHubRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.connect", ct);

        var existing = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);

        string? plainToken = null;
        if (!request.ClearAccessToken)
        {
            plainToken = !string.IsNullOrWhiteSpace(request.AccessToken)
                ? request.AccessToken.Trim()
                : _protector.Unprotect(existing?.AccessTokenEncrypted);
        }

        GitHubClient.VerifiedRepository verified;
        if (!string.IsNullOrWhiteSpace(request.Repo))
        {
            verified = await _githubClient.VerifyRepositoryAsync(request.Repo, plainToken, ct);
        }
        else if (request.InstallationId is > 0 && request.RepositoryId is > 0)
        {
            verified = await _githubClient.GetRepositoryAsync(request.InstallationId.Value, request.RepositoryId.Value, ct)
                ?? throw ApiException.BadRequest("GITHUB_VERIFY_FAILED", "Không xác minh được repository qua GitHub App.");
        }
        else
        {
            throw ApiException.BadRequest("REPO_REQUIRED", "Hãy nhập repository dạng owner/repo hoặc URL GitHub.");
        }

        // Chặn kết nối cùng một repository đang active ở hai dự án
        var usedByOther = await _db.GitHubRepositories
            .AnyAsync(r => r.GitHubRepositoryId == verified.Id && r.ProjectId != projectId && r.Status == "connected", ct);
        if (usedByOther)
            throw ApiException.Conflict("REPO_ALREADY_LINKED", "Repository này đang được kết nối với một dự án khác.");

        if (existing is null)
        {
            existing = new GitHubRepository
            {
                ProjectId = projectId,
                ConnectedBy = userId
            };
            _db.GitHubRepositories.Add(existing);
        }
        else
        {
            existing.ConnectedBy = userId;
        }

        existing.InstallationId = verified.InstallationId;
        existing.GitHubRepositoryId = verified.Id;
        existing.FullName = verified.FullName;
        existing.HtmlUrl = verified.HtmlUrl;
        existing.DefaultBranch = string.IsNullOrWhiteSpace(verified.DefaultBranch) ? "main" : verified.DefaultBranch;
        existing.Status = "connected";
        if (request.ClearAccessToken)
            existing.AccessTokenEncrypted = null;
        else if (!string.IsNullOrWhiteSpace(request.AccessToken))
            existing.AccessTokenEncrypted = _protector.Protect(request.AccessToken);

        var plainSecret = _protector.Unprotect(existing.WebhookSecretEncrypted);
        if (string.IsNullOrWhiteSpace(plainSecret))
        {
            plainSecret = SecretProtector.GenerateWebhookSecret();
            existing.WebhookSecretEncrypted = _protector.Protect(plainSecret);
        }
        existing.UpdatedAt = DateTimeOffset.UtcNow;

        await _db.SaveChangesAsync(ct);

        return Ok(new ConnectGitHubResponse(await BuildRepoDtoAsync(existing, ct), plainSecret));
    }

    [HttpDelete("projects/{projectId:guid}/github")]
    public async Task<IActionResult> Disconnect(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.connect", ct);

        var repo = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");

        repo.Status = "disconnected";
        repo.AccessTokenEncrypted = null;
        repo.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("projects/{projectId:guid}/github/secret")]
    public async Task<ActionResult<GitHubSecretDto>> GetSecret(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.connect", ct);

        var repo = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");

        var secret = _protector.Unprotect(repo.WebhookSecretEncrypted);
        if (string.IsNullOrWhiteSpace(secret))
        {
            var global = _config["GitHub:WebhookSecret"];
            if (!string.IsNullOrWhiteSpace(global))
                return Ok(new GitHubSecretDto(BuildWebhookUrl(projectId), null, true));

            secret = SecretProtector.GenerateWebhookSecret();
            repo.WebhookSecretEncrypted = _protector.Protect(secret);
            repo.UpdatedAt = DateTimeOffset.UtcNow;
            await _db.SaveChangesAsync(ct);
        }

        return Ok(new GitHubSecretDto(BuildWebhookUrl(projectId), secret, false));
    }

    [HttpPost("projects/{projectId:guid}/github/rotate-secret")]
    public async Task<ActionResult<GitHubSecretDto>> RotateSecret(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.connect", ct);

        var repo = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");

        var nextSecret = SecretProtector.GenerateWebhookSecret();
        repo.WebhookSecretEncrypted = _protector.Protect(nextSecret);
        repo.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new GitHubSecretDto(BuildWebhookUrl(projectId), nextSecret, false));
    }

    [HttpPost("projects/{projectId:guid}/github/sync")]
    // Kéo thủ công 30 commit mới nhất từ nhánh mặc định hoặc nhánh chỉ định
    public async Task<ActionResult<GitHubSyncResultDto>> SyncCommits(
        Guid projectId, [FromBody] GitHubSyncRequest? request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.connect", ct);

        var repo = await _db.GitHubRepositories.AsNoTracking().FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null || repo.Status != "connected")
            throw ApiException.BadRequest("REPO_NOT_CONNECTED", "Dự án chưa kết nối repository GitHub đang hoạt động.");

        var branch = string.IsNullOrWhiteSpace(request?.Branch) ? repo.DefaultBranch : request.Branch.Trim();
        var pat = _protector.Unprotect(repo.AccessTokenEncrypted);
        var fetched = await _githubClient.FetchRecentCommitsAsync(repo.FullName, branch, pat, 30, ct);
        var (added, links, syncedAt) = await _webhookService.SyncCommitsAsync(repo, fetched, userId, ct);

        return Ok(new GitHubSyncResultDto(added, links, syncedAt, branch));
    }

    [HttpGet("projects/{projectId:guid}/github/pushes")]
    public async Task<ActionResult<IReadOnlyList<GitHubPushDto>>> Pushes(
        Guid projectId, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.view", ct);

        page = Math.Max(1, page);
        var repoIds = _db.GitHubRepositories.AsNoTracking()
            .Where(r => r.ProjectId == projectId)
            .Select(r => r.Id);

        var rows = await _db.GitHubPushes.AsNoTracking()
            .Where(p => repoIds.Contains(p.RepositoryId))
            .OrderByDescending(p => p.ReceivedAt)
            .Skip((page - 1) * 20).Take(20)
            .Select(p => new GitHubPushDto(
                p.Id, p.Branch, p.BeforeSha, p.AfterSha, p.IsForced, p.IsDeleted,
                p.PusherName, p.CommitCount, p.ReceivedAt))
            .ToListAsync(ct);

        return Ok(rows);
    }

    [HttpGet("projects/{projectId:guid}/github/commits")]
    public async Task<ActionResult<IReadOnlyList<GitHubCommitDto>>> Commits(
        Guid projectId,
        [FromQuery] bool unlinked = false,
        [FromQuery] string? q = null,
        [FromQuery] int page = 1,
        CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.view", ct);

        page = Math.Max(1, page);
        var projectCode = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == projectId).Select(p => p.Code).FirstAsync(ct);

        var query = _db.GitHubCommits.AsNoTracking().Where(c => c.ProjectId == projectId);
        if (unlinked)
            query = query.Where(c => !_db.TaskCommits.Any(tc => tc.CommitId == c.Id));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var pattern = Paging.Like(q.Trim());
            query = query.Where(c =>
                EF.Functions.ILike(c.Sha, pattern, Paging.LikeEscape) ||
                EF.Functions.ILike(c.Message, pattern, Paging.LikeEscape) ||
                (c.AuthorName != null && EF.Functions.ILike(c.AuthorName, pattern, Paging.LikeEscape)));
        }

        var commits = await query
            .OrderByDescending(c => c.CommittedAt)
            .Skip((page - 1) * 20).Take(20)
            .ToListAsync(ct);

        var commitIds = commits.Select(c => c.Id).ToList();
        var linkRows = commitIds.Count == 0
            ? []
            : await (
                from tc in _db.TaskCommits.AsNoTracking()
                join t in _db.Tasks.AsNoTracking() on tc.TaskId equals t.Id
                where commitIds.Contains(tc.CommitId)
                select new { tc.CommitId, t.Number })
                .ToListAsync(ct);

        var map = linkRows
            .GroupBy(x => x.CommitId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<string>)g.Select(x => $"{projectCode}-{x.Number}").Distinct().OrderBy(s => s).ToList());

        return Ok(commits.Select(c =>
        {
            var codes = map.GetValueOrDefault(c.Id, []);
            return new GitHubCommitDto(c.Id, c.Sha, c.Message, c.AuthorName, c.CommittedAt, c.HtmlUrl, codes.Count > 0, codes);
        }).ToList());
    }

    [HttpGet("tasks/{taskId:guid}/commits")]
    public async Task<ActionResult<IReadOnlyList<GitHubCommitDto>>> TaskCommits(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireAnyPermissionAsync(task.ProjectId, userId, ["github.view", "task.view"], ct);

        var rows = await _db.TaskCommits.AsNoTracking()
            .Where(tc => tc.TaskId == taskId)
            .OrderByDescending(tc => tc.LinkedAt)
            .Select(tc => new GitHubCommitDto(
                tc.Commit!.Id, tc.Commit.Sha, tc.Commit.Message, tc.Commit.AuthorName,
                tc.Commit.CommittedAt, tc.Commit.HtmlUrl, true, null, tc.LinkSource))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("tasks/{taskId:guid}/commits")]
    public async Task<ActionResult<GitHubCommitDto>> LinkCommit(
        Guid taskId, [FromBody] LinkCommitRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "github.linkCommit", ct);

        var commit = await _db.GitHubCommits.AsNoTracking().FirstOrDefaultAsync(c => c.Id == request.CommitId, ct);
        if (commit is null) throw ApiException.NotFound("Không tìm thấy commit.");
        if (commit.ProjectId != task.ProjectId)
            throw ApiException.BadRequest("COMMIT_NOT_IN_PROJECT", "Commit thuộc dự án khác.");

        var existing = await _db.TaskCommits.AsNoTracking()
            .FirstOrDefaultAsync(tc => tc.TaskId == taskId && tc.CommitId == request.CommitId, ct);

        string source;
        if (existing is null)
        {
            source = "manual";
            _db.TaskCommits.Add(new TaskCommit
            {
                TaskId = taskId,
                CommitId = request.CommitId,
                ProjectId = task.ProjectId,
                LinkedBy = userId,
                LinkSource = source
            });

            var projectCode = await _db.Projects.AsNoTracking()
                .Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
            var shortSha = commit.Sha[..Math.Min(7, commit.Sha.Length)];
            var recipients = new List<Guid>();
            if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
            if (task.CreatedBy != userId) recipients.Add(task.CreatedBy);
            await _notifications.CreateManyAsync(
                recipients,
                "commitLinked",
                $"{projectCode}-{task.Number} · Commit {shortSha}",
                $"Commit {shortSha} đã được gắn thủ công vào công việc “{task.Title}”.",
                "task",
                task.Id,
                task.ProjectId,
                userId,
                ct);

            await _db.SaveChangesAsync(ct);
        }
        else
        {
            source = existing.LinkSource;
        }

        return Ok(new GitHubCommitDto(
            commit.Id, commit.Sha, commit.Message, commit.AuthorName, commit.CommittedAt, commit.HtmlUrl, true, null, source));
    }

    [HttpDelete("tasks/{taskId:guid}/commits/{commitId:guid}")]
    public async Task<IActionResult> UnlinkCommit(Guid taskId, Guid commitId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "github.linkCommit", ct);

        await _db.TaskCommits
            .Where(tc => tc.TaskId == taskId && tc.CommitId == commitId)
            .ExecuteDeleteAsync(ct);
        return NoContent();
    }

    private async Task<GitHubRepositoryDto> BuildRepoDtoAsync(GitHubRepository repo, CancellationToken ct)
    {
        var totalCommits = await _db.GitHubCommits.CountAsync(c => c.ProjectId == repo.ProjectId, ct);
        var linkedCommits = await _db.GitHubCommits
            .CountAsync(c => c.ProjectId == repo.ProjectId && _db.TaskCommits.Any(tc => tc.CommitId == c.Id), ct);
        var hasSecret = !string.IsNullOrWhiteSpace(repo.WebhookSecretEncrypted)
            || !string.IsNullOrWhiteSpace(_config["GitHub:WebhookSecret"]);

        return new GitHubRepositoryDto(
            repo.Id,
            repo.InstallationId,
            repo.GitHubRepositoryId,
            repo.FullName,
            repo.HtmlUrl,
            repo.Status,
            repo.CreatedAt,
            repo.DefaultBranch,
            !string.IsNullOrWhiteSpace(repo.AccessTokenEncrypted),
            BuildWebhookUrl(repo.ProjectId),
            hasSecret,
            repo.LastSyncedAt,
            repo.LastWebhookAt,
            totalCommits,
            linkedCommits);
    }

    // Ưu tiên địa chỉ public cấu hình (tunnel/domain) vì GitHub không gọi được localhost
    private string BuildWebhookUrl(Guid projectId)
    {
        var path = $"/api/webhooks/github/{projectId}";
        var publicBase = _config["GitHub:PublicWebhookBaseUrl"]?.Trim().TrimEnd('/');
        if (!string.IsNullOrEmpty(publicBase)
            && Uri.TryCreate(publicBase, UriKind.Absolute, out var baseUri)
            && (baseUri.Scheme == Uri.UriSchemeHttps || baseUri.Scheme == Uri.UriSchemeHttp))
            return publicBase + path;

        return Request is null ? path : $"{Request.Scheme}://{Request.Host}{path}";
    }
}
