using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Thông báo cho người dùng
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

    // Nhóm loại thông báo cho bộ lọc
    private static readonly Dictionary<string, string[]> Groups = new()
    {
        ["task"] = ["taskAssigned", "taskUnassigned", "taskStatus", "attachmentAdded", "commitLinked"],
        ["reminder"] = ["taskReminder", "taskDueSoon", "taskOverdue"],
        ["project"] = ["projectInvitation", "invitationAccepted", "roleChanged", "projectTransfer", "projectUpdated", "memberRemoved"],
    };

    [HttpGet]
    // Danh sách có phân trang, tìm kiếm, lọc: ?page=&pageSize=&q=&filter=all|unread|task|reminder|project
    public async Task<ActionResult<NotificationListResponse>> List(
        [FromQuery] ListQuery query,
        [FromQuery] bool unreadOnly = false,
        CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();

        var mine = _db.Notifications.AsNoTracking().Where(n => n.UserId == userId);
        if (query.Term is { } term)
        {
            var pattern = Paging.Like(term);
            mine = mine.Where(n => EF.Functions.ILike(n.Title, pattern, Paging.LikeEscape)
                                || EF.Functions.ILike(n.Body, pattern, Paging.LikeEscape));
        }

        // Số đếm từng tab trong một truy vấn
        var byKind = await mine
            .GroupBy(n => new { n.Kind, n.IsRead })
            .Select(g => new { g.Key.Kind, g.Key.IsRead, Count = g.Count() })
            .ToListAsync(ct);
        var counts = new Dictionary<string, int>
        {
            ["all"] = byKind.Sum(x => x.Count),
            ["unread"] = byKind.Where(x => !x.IsRead).Sum(x => x.Count),
        };
        foreach (var (key, kinds) in Groups)
            counts[key] = byKind.Where(x => kinds.Contains(x.Kind)).Sum(x => x.Count);

        var filter = unreadOnly ? "unread" : query.FilterKey;
        var filtered = filter switch
        {
            "unread" => mine.Where(n => !n.IsRead),
            _ when Groups.TryGetValue(filter, out var kinds) => mine.Where(n => kinds.Contains(n.Kind)),
            _ => mine
        };

        var paged = await filtered
            .OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id)
            .ToPagedAsync(query, n => new NotificationDto(
                n.Id, n.Kind, n.Title, n.Body, n.TargetKind, n.TargetId, n.ProjectId,
                n.Actor!.FullName, n.IsRead, n.CreatedAt), ct);

        // Số chưa đọc toàn bộ, không phụ thuộc từ khoá
        var unreadCount = query.Term is null
            ? counts["unread"]
            : await _db.Notifications.CountAsync(n => n.UserId == userId && !n.IsRead, ct);

        return Ok(new NotificationListResponse(
            paged.Items, unreadCount, paged.Page, paged.PageSize, paged.Total, paged.TotalPages, counts));
    }

    [HttpGet("unread-count")]
    public async Task<ActionResult<int>> UnreadCount(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        return Ok(await _db.Notifications.CountAsync(n => n.UserId == userId && !n.IsRead, ct));
    }

    [HttpPost("read")]
    // Đánh dấu đã đọc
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
    // Chi tiết một thông báo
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
