using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Module thông báo trong ứng dụng: công việc đến, công việc được giao,
/// lời mời dự án và nhắc việc liên tục. Bấm vào thông báo sẽ mở thẳng tài nguyên đích.
[ApiController]
[Route("api/notifications")]
public class NotificationsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public NotificationsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    public async Task<ActionResult<NotificationListResponse>> List(
        [FromQuery] bool unreadOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 30,
        CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Notifications.AsNoTracking().Where(n => n.UserId == userId);
        if (unreadOnly) query = query.Where(n => !n.IsRead);

        var unreadCount = await _db.Notifications
            .CountAsync(n => n.UserId == userId && !n.IsRead, ct);

        var rows = await query
            .OrderByDescending(n => n.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(n => new NotificationDto(
                n.Id, n.Kind, n.Title, n.Body, n.TargetKind, n.TargetId, n.ProjectId,
                n.Actor!.FullName, n.IsRead, n.CreatedAt))
            .ToListAsync(ct);

        return Ok(new NotificationListResponse(rows, unreadCount, page, pageSize));
    }

    [HttpGet("unread-count")]
    public async Task<ActionResult<int>> UnreadCount(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        return Ok(await _db.Notifications.CountAsync(n => n.UserId == userId && !n.IsRead, ct));
    }

    [HttpPost("read")]
    /// Đánh dấu đã đọc. Gửi danh sách rỗng nghĩa là đánh dấu toàn bộ.
    public async Task<ActionResult<int>> MarkRead([FromBody] MarkNotificationsReadRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var now = DateTimeOffset.UtcNow;

        var query = _db.Notifications.Where(n => n.UserId == userId && !n.IsRead);
        if (request.Ids is { Count: > 0 }) query = query.Where(n => request.Ids.Contains(n.Id));

        var count = await query.ExecuteUpdateAsync(setters => setters
            .SetProperty(n => n.IsRead, true)
            .SetProperty(n => n.ReadAt, now), ct);

        return Ok(count);
    }

    [HttpGet("{id:guid}")]
    /// Chi tiết một thông báo, kèm đường dẫn điều hướng tới tài nguyên đích.
    public async Task<ActionResult<NotificationDto>> Get(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var row = await _db.Notifications
            .AsNoTracking()
            .Where(n => n.Id == id && n.UserId == userId)
            .Select(n => new NotificationDto(
                n.Id, n.Kind, n.Title, n.Body, n.TargetKind, n.TargetId, n.ProjectId,
                n.Actor!.FullName, n.IsRead, n.CreatedAt))
            .FirstOrDefaultAsync(ct);

        if (row is null) throw ApiException.NotFound("Không tìm thấy thông báo.");
        return Ok(row);
    }

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult> Delete(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var row = await _db.Notifications
            .FirstOrDefaultAsync(n => n.Id == id && n.UserId == userId, ct);
        if (row is null) throw ApiException.NotFound("Không tìm thấy thông báo.");

        _db.Notifications.Remove(row);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}
