using System.Text.Json;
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
    private readonly ILogger<GitHubController> _logger;
    private readonly GitHubClient _githubClient;

    public GitHubController(
        AppDbContext db,
        AccessService access,
        IConfiguration config,
        ILogger<GitHubController> logger,
        GitHubClient githubClient)
    {
        _db = db;
        _access = access;
        _config = config;
        _logger = logger;
        _githubClient = githubClient;
    }

    [HttpGet("projects/{projectId:guid}/github")]
    public async Task<ActionResult<GitHubRepositoryDto>> GetRepository(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.view", ct);

        var repo = await _db.GitHubRepositories.AsNoTracking().FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");
        return Ok(ToDto(repo));
    }

    [HttpPost("projects/{projectId:guid}/github")]
    public async Task<ActionResult<GitHubRepositoryDto>> Connect(Guid projectId, [FromBody] ConnectGitHubRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireAnyPermissionAsync(projectId, userId, ct, "github.connect", "project.github");

        var client = _githubClient;
        var verified = await client.GetRepositoryAsync(request.InstallationId, request.RepositoryId, ct);
        if (verified is null)
            throw ApiException.BadRequest("GITHUB_VERIFY_FAILED", "Không xác minh được repository với GitHub. Kiểm tra lại installation và repository.");

        // Ràng buộc repo với dự án
        var usedByOther = await _db.GitHubRepositories
            .AnyAsync(r => r.GitHubRepositoryId == verified.Id && r.ProjectId != projectId, ct);
        if (usedByOther)
            throw ApiException.Conflict("REPO_ALREADY_LINKED", "Repository này đã được liên kết với dự án khác.");

        var existing = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (existing is null)
        {
            existing = new GitHubRepository
            {
                ProjectId = projectId,
                ConnectedBy = userId
            };
            _db.GitHubRepositories.Add(existing);
        }
        existing.InstallationId = verified.InstallationId;
        existing.GitHubRepositoryId = verified.Id;
        existing.FullName = verified.FullName;
        existing.HtmlUrl = verified.HtmlUrl;
        existing.Status = "connected";
        existing.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(ToDto(existing));
    }

    [HttpDelete("projects/{projectId:guid}/github")]
    public async Task<IActionResult> Disconnect(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireAnyPermissionAsync(projectId, userId, ct, "github.connect", "project.github");

        var repo = await _db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId, ct);
        if (repo is null) throw ApiException.NotFound("Dự án chưa kết nối repository GitHub.");

        repo.Status = "disconnected";
        repo.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("projects/{projectId:guid}/github/commits")]
    public async Task<ActionResult<IReadOnlyList<GitHubCommitDto>>> Commits(Guid projectId, [FromQuery] bool unlinked = false, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "github.view", ct);

        page = Math.Max(1, page);
        var query = _db.GitHubCommits.AsNoTracking().Where(c => c.ProjectId == projectId);
        if (unlinked)
            query = query.Where(c => !_db.TaskCommits.Any(tc => tc.CommitId == c.Id));

        var rows = await query
            .OrderByDescending(c => c.CommittedAt)
            .Skip((page - 1) * 20).Take(20)
            .Select(c => new GitHubCommitDto(
                c.Id, c.Sha, c.Message, c.AuthorName, c.CommittedAt, c.HtmlUrl,
                _db.TaskCommits.Any(tc => tc.CommitId == c.Id)))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("tasks/{taskId:guid}/commits")]
    public async Task<ActionResult<IReadOnlyList<GitHubCommitDto>>> TaskCommits(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        var rows = await _db.TaskCommits.AsNoTracking()
            .Where(tc => tc.TaskId == taskId)
            .OrderByDescending(tc => tc.LinkedAt)
            .Select(tc => new GitHubCommitDto(
                tc.Commit!.Id, tc.Commit.Sha, tc.Commit.Message, tc.Commit.AuthorName,
                tc.Commit.CommittedAt, tc.Commit.HtmlUrl, true))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("tasks/{taskId:guid}/commits")]
    public async Task<ActionResult<GitHubCommitDto>> LinkCommit(Guid taskId, [FromBody] LinkCommitRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "github.linkCommit", ct);

        var commit = await _db.GitHubCommits.AsNoTracking().FirstOrDefaultAsync(c => c.Id == request.CommitId, ct);
        if (commit is null) throw ApiException.NotFound("Không tìm thấy commit.");
        if (commit.ProjectId != task.ProjectId)
            throw ApiException.BadRequest("COMMIT_NOT_IN_PROJECT", "Commit thuộc dự án khác.");

        var exists = await _db.TaskCommits.AnyAsync(tc => tc.TaskId == taskId && tc.CommitId == request.CommitId, ct);
        if (!exists)
        {
            _db.TaskCommits.Add(new TaskCommit
            {
                TaskId = taskId,
                CommitId = request.CommitId,
                ProjectId = task.ProjectId,
                LinkedBy = userId
            });
            await _db.SaveChangesAsync(ct);
        }

        return Ok(new GitHubCommitDto(commit.Id, commit.Sha, commit.Message, commit.AuthorName, commit.CommittedAt, commit.HtmlUrl, true));
    }

    private static GitHubRepositoryDto ToDto(GitHubRepository repo) => new(
        repo.Id, repo.InstallationId, repo.GitHubRepositoryId, repo.FullName, repo.HtmlUrl, repo.Status, repo.CreatedAt);
}
