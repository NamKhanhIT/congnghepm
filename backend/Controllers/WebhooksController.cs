using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Webhook GitHub (hỗ trợ URL theo dự án và URL chung)
[ApiController]
[Route("api/webhooks")]
public class WebhooksController : ControllerBase
{
    private const int MaxBodyBytes = 2 * 1024 * 1024;
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly ILogger<WebhooksController> _logger;
    private readonly GitHubWebhookService _webhookService;
    private readonly SecretProtector _protector;

    public WebhooksController(
        AppDbContext db,
        IConfiguration config,
        ILogger<WebhooksController> logger,
        GitHubWebhookService webhookService,
        SecretProtector protector)
    {
        _db = db;
        _config = config;
        _logger = logger;
        _webhookService = webhookService;
        _protector = protector;
    }

    [HttpPost("github")]
    public Task<IActionResult> GitHub(CancellationToken ct)
        => HandleWebhookAsync(null, ct);

    [HttpPost("github/{projectId:guid}")]
    public Task<IActionResult> GitHubForProject(Guid projectId, CancellationToken ct)
        => HandleWebhookAsync(projectId, ct);

    private async Task<IActionResult> HandleWebhookAsync(Guid? projectId, CancellationToken ct)
    {
        var body = await ReadBodyAsync(ct);
        if (body is null)
            return StatusCode(413, new { code = "PAYLOAD_TOO_LARGE", message = "Payload vượt quá kích thước cho phép." });

        var signature = Request.Headers["X-Hub-Signature-256"].FirstOrDefault();
        var eventType = Request.Headers["X-GitHub-Event"].FirstOrDefault() ?? string.Empty;
        var globalSecret = _config["GitHub:WebhookSecret"];

        GitHubRepository? repository = null;
        if (projectId is not null)
        {
            repository = await _db.GitHubRepositories
                .FirstOrDefaultAsync(r => r.ProjectId == projectId.Value, ct);
            if (repository is null)
                return StatusCode(404, new { code = "REPO_NOT_CONNECTED", message = "Dự án chưa kết nối repository GitHub." });

            var projectSecret = _protector.Unprotect(repository.WebhookSecretEncrypted);
            var effectiveSecret = !string.IsNullOrWhiteSpace(projectSecret) ? projectSecret : globalSecret;
            if (string.IsNullOrWhiteSpace(effectiveSecret))
            {
                _logger.LogError("Dự án {ProjectId} chưa có secret webhook GitHub.", projectId);
                return StatusCode(503, new { code = "WEBHOOK_NOT_CONFIGURED", message = "Webhook chưa được cấu hình." });
            }
            if (!GitHubWebhookService.VerifySignature(effectiveSecret, body, signature))
            {
                _logger.LogWarning("Từ chối webhook dự án {ProjectId}: chữ ký không hợp lệ.", projectId);
                return StatusCode(401, new { code = "INVALID_SIGNATURE", message = "Chữ ký webhook không hợp lệ." });
            }
        }
        else
        {
            // Tương thích route cũ: ưu tiên global secret, hoặc kiểm tra theo secret riêng của repository trong payload
            var globalMatched = !string.IsNullOrWhiteSpace(globalSecret)
                && GitHubWebhookService.VerifySignature(globalSecret, body, signature);

            if (!globalMatched)
            {
                var repoFromPayload = TryExtractRepositoryId(body);
                if (repoFromPayload is > 0)
                {
                    repository = await _db.GitHubRepositories
                        .OrderByDescending(r => r.Status == "connected")
                        .FirstOrDefaultAsync(r => r.GitHubRepositoryId == repoFromPayload.Value, ct);
                }

                var repoSecret = _protector.Unprotect(repository?.WebhookSecretEncrypted);
                if (string.IsNullOrWhiteSpace(repoSecret) && string.IsNullOrWhiteSpace(globalSecret))
                {
                    _logger.LogError("Chưa cấu hình GitHub:WebhookSecret; từ chối webhook.");
                    return StatusCode(503, new { code = "WEBHOOK_NOT_CONFIGURED", message = "Webhook chưa được cấu hình." });
                }
                if (string.IsNullOrWhiteSpace(repoSecret) || !GitHubWebhookService.VerifySignature(repoSecret, body, signature))
                {
                    _logger.LogWarning("Từ chối webhook: chữ ký không hợp lệ.");
                    return StatusCode(401, new { code = "INVALID_SIGNATURE", message = "Chữ ký webhook không hợp lệ." });
                }
            }
        }

        if (eventType == "ping")
            return Ok(new { ok = true, eventType = "ping" });

        if (eventType != "push")
            return Ok(new { ok = true, ignored = true, eventType });

        var deliveryId = Request.Headers["X-GitHub-Delivery"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(deliveryId))
            return StatusCode(400, new { code = "MISSING_DELIVERY_ID", message = "Thiếu X-GitHub-Delivery." });

        GitHubPayload? payload;
        try
        {
            payload = JsonSerializer.Deserialize<GitHubPayload>(body, JsonOptions);
        }
        catch (JsonException)
        {
            return StatusCode(400, new { code = "INVALID_JSON", message = "Payload không phải JSON hợp lệ." });
        }

        if (payload?.Repository is null)
            return StatusCode(400, new { code = "INVALID_PAYLOAD", message = "Payload thiếu thông tin repository." });

        if (repository is null)
        {
            repository = await _db.GitHubRepositories
                .OrderByDescending(r => r.Status == "connected")
                .FirstOrDefaultAsync(r => r.GitHubRepositoryId == payload.Repository.Id, ct);
            if (repository is null)
            {
                _logger.LogWarning("Từ chối webhook cho repository chưa kết nối {RepositoryId}.", payload.Repository.Id);
                return StatusCode(404, new { code = "REPO_NOT_CONNECTED", message = "Repository chưa được kết nối với dự án nào." });
            }
        }
        else if (payload.Repository.Id > 0 && payload.Repository.Id != repository.GitHubRepositoryId)
        {
            return StatusCode(400, new { code = "REPOSITORY_MISMATCH", message = "Repository trong payload không khớp cấu hình dự án." });
        }

        if (repository.Status != "connected")
            return Ok(new { ok = true, ignored = true, reason = "repository_disconnected" });

        if (await _db.GitHubDeliveries.AnyAsync(d => d.DeliveryId == deliveryId, ct))
            return Ok(new { ok = true, duplicate = true });

        var branch = (payload.Ref ?? string.Empty).Replace("refs/heads/", "");
        var pusherName = payload.Pusher?.Name ?? payload.Pusher?.Email;
        var commits = payload.Commits
            .Select(c => new GitHubPayload.Commit
            {
                Sha = string.IsNullOrWhiteSpace(c.Sha) ? c.Id : c.Sha,
                Message = c.Message,
                Author = c.Author,
                Committer = c.Committer,
                CommittedAt = c.CommittedAt ?? c.Timestamp,
                Timestamp = c.Timestamp,
                HtmlUrl = c.HtmlUrl ?? c.Url,
                Url = c.Url
            })
            .ToList();

        try
        {
            var (saved, links) = await _webhookService.ProcessPushAsync(
                repository, deliveryId, eventType, branch,
                payload.Before ?? "", payload.After ?? "", payload.Forced, payload.Deleted, pusherName, commits, ct);
            return Ok(new { ok = true, commitsSaved = saved, linksCreated = links });
        }
        catch (DbUpdateException)
        {
            _logger.LogInformation("Webhook {DeliveryId} đã được xử lý bởi request khác.", deliveryId);
            return Ok(new { ok = true, duplicate = true });
        }
    }

    private async Task<byte[]?> ReadBodyAsync(CancellationToken ct)
    {
        using var memory = new MemoryStream();
        var buffer = new byte[8192];
        int read;
        while ((read = await Request.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (memory.Length + read > MaxBodyBytes) return null;
            memory.Write(buffer, 0, read);
        }
        return memory.ToArray();
    }

    private static long? TryExtractRepositoryId(byte[] body)
    {
        try
        {
            var payload = JsonSerializer.Deserialize<GitHubPayload>(body, JsonOptions);
            return payload?.Repository?.Id;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
