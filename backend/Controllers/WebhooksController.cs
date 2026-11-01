using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Nhận webhook GitHub. Endpoint này không dùng session cookie và bắt buộc xác minh chữ ký.
/// </summary>
[ApiController]
[Route("api/webhooks")]
public class WebhooksController : ControllerBase
{
    private const int MaxBodyBytes = 2 * 1024 * 1024;

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly ILogger<WebhooksController> _logger;

    public WebhooksController(AppDbContext db, IConfiguration config, ILogger<WebhooksController> logger)
    {
        _db = db;
        _config = config;
        _logger = logger;
    }

    [HttpPost("github")]
    public async Task<IActionResult> GitHub(CancellationToken ct)
    {
        var secret = _config["GitHub:WebhookSecret"];
        if (string.IsNullOrWhiteSpace(secret))
        {
            _logger.LogError("Chưa cấu hình GitHub:WebhookSecret; từ chối webhook.");
            return StatusCode(503, new { code = "WEBHOOK_NOT_CONFIGURED", message = "Webhook chưa được cấu hình." });
        }

        // Đọc raw body trước khi parse để kiểm tra HMAC trên đúng dữ liệu gốc.
        using var memory = new MemoryStream();
        var buffer = new byte[8192];
        int read;
        while ((read = await Request.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (memory.Length + read > MaxBodyBytes)
                return StatusCode(413, new { code = "PAYLOAD_TOO_LARGE", message = "Payload vượt quá kích thước cho phép." });
            memory.Write(buffer, 0, read);
        }
        var body = memory.ToArray();

        var signature = Request.Headers["X-Hub-Signature-256"].FirstOrDefault();
        if (!GitHubWebhookService.VerifySignature(secret, body, signature))
        {
            _logger.LogWarning("Từ chối webhook: chữ ký không hợp lệ.");
            return StatusCode(401, new { code = "INVALID_SIGNATURE", message = "Chữ ký webhook không hợp lệ." });
        }

        var eventType = Request.Headers["X-GitHub-Event"].FirstOrDefault() ?? string.Empty;
        if (eventType != "push")
            return Ok(new { ok = true, ignored = true, eventType });

        var deliveryId = Request.Headers["X-GitHub-Delivery"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(deliveryId))
            return StatusCode(400, new { code = "MISSING_DELIVERY_ID", message = "Thiếu X-GitHub-Delivery." });

        GitHubPayload? payload;
        try
        {
            payload = JsonSerializer.Deserialize<GitHubPayload>(body, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });
        }
        catch (JsonException)
        {
            return StatusCode(400, new { code = "INVALID_JSON", message = "Payload không phải JSON hợp lệ." });
        }

        if (payload?.Repository is null)
            return StatusCode(400, new { code = "INVALID_PAYLOAD", message = "Payload thiếu thông tin repository." });

        var repository = await _db.GitHubRepositories
            .FirstOrDefaultAsync(r => r.GitHubRepositoryId == payload.Repository.Id, ct);
        if (repository is null)
        {
            _logger.LogWarning("Từ chối webhook cho repository chưa kết nối {RepositoryId}.", payload.Repository.Id);
            return StatusCode(404, new { code = "REPO_NOT_CONNECTED", message = "Repository chưa được kết nối với dự án nào." });
        }
        if (repository.Status != "connected")
            return Ok(new { ok = true, ignored = true, reason = "repository_disconnected" });

        // Delivery đã xử lý rồi thì trả thành công để GitHub không gửi lại.
        if (await _db.GitHubDeliveries.AnyAsync(d => d.DeliveryId == deliveryId, ct))
            return Ok(new { ok = true, duplicate = true });

        var branch = (payload.Ref ?? string.Empty).Replace("refs/heads/", "");
        var commits = payload.Commits
            .Select(c => new GitHubPayload.Commit
            {
                Sha = c.Sha,
                Message = c.Message,
                Author = c.Author,
                Committer = c.Committer,
                CommittedAt = c.CommittedAt,
                HtmlUrl = c.HtmlUrl
            })
            .ToList();

        var service = new GitHubWebhookService(_db);
        try
        {
            var (saved, links) = await service.ProcessPushAsync(
                repository, deliveryId, eventType, branch,
                payload.Before ?? "", payload.After ?? "", payload.Forced, payload.Deleted, commits, ct);
            return Ok(new { ok = true, commitsSaved = saved, linksCreated = links });
        }
        catch (DbUpdateException)
        {
            // Ràng buộc duy nhất chặn xử lý trùng khi có race.
            _logger.LogInformation("Webhook {DeliveryId} đã được xử lý bởi request khác.", deliveryId);
            return Ok(new { ok = true, duplicate = true });
        }
    }
}
