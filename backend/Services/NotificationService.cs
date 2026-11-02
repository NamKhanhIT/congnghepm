using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Tạo và phát thông báo trong ứng dụng.
/// Mọi thông báo đều có đích cụ thể để bấm vào mở thẳng công việc hoặc dự án.
public class NotificationService
{
    private readonly AppDbContext _db;

    public NotificationService(AppDbContext db) => _db = db;

    /// Ghi một thông báo cho một người nhận. Không gửi cho chính người gây ra sự kiện.
    public async Task<Notification?> CreateAsync(
        Guid userId,
        string kind,
        string title,
        string body,
        string? targetKind = null,
        Guid? targetId = null,
        Guid? projectId = null,
        Guid? actorId = null,
        CancellationToken ct = default)
    {
        if (userId == actorId) return null;

        // Người dùng tắt thông báo trong ứng dụng thì không tạo bản ghi.
        var settings = await _db.UserSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == userId, ct);
        if (settings is not null && !settings.NotifyInApp) return null;

        var notification = new Notification
        {
            UserId = userId,
            Kind = kind,
            Title = title.Length > 200 ? title[..200] : title,
            Body = body,
            TargetKind = targetKind,
            TargetId = targetId,
            ProjectId = projectId,
            ActorId = actorId
        };
        _db.Notifications.Add(notification);
        return notification;
    }

    /// Ghi nhiều thông báo cùng lúc (một sự kiện ảnh hưởng nhiều người).
    public async Task<int> CreateManyAsync(
        IEnumerable<Guid> userIds,
        string kind,
        string title,
        string body,
        string? targetKind = null,
        Guid? targetId = null,
        Guid? projectId = null,
        Guid? actorId = null,
        CancellationToken ct = default)
    {
        var recipients = userIds.Distinct().Where(id => id != actorId).ToList();
        if (recipients.Count == 0) return 0;

        var muted = await _db.UserSettings
            .AsNoTracking()
            .Where(s => recipients.Contains(s.UserId) && !s.NotifyInApp)
            .Select(s => s.UserId)
            .ToListAsync(ct);

        var created = 0;
        foreach (var userId in recipients.Where(id => !muted.Contains(id)))
        {
            _db.Notifications.Add(new Notification
            {
                UserId = userId,
                Kind = kind,
                Title = title.Length > 200 ? title[..200] : title,
                Body = body,
                TargetKind = targetKind,
                TargetId = targetId,
                ProjectId = projectId,
                ActorId = actorId
            });
            created++;
        }
        return created;
    }
}
