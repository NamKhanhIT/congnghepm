using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Quét các quy tắc nhắc việc và tạo thông báo nhắc việc liên tục.
///
/// Quy tắc: mỗi (task, user) có một chu kỳ nhắc. Mỗi chu kỳ chỉ sinh một thông báo
/// cho mỗi "slot" (số nguyên = số chu kỳ đã trôi qua), nên không gửi trùng.
/// Nhắc dừng khi công việc đã xong, quá hạn, hoặc rơi vào khung giờ im lặng.
public class ReminderService
{
    private readonly AppDbContext _db;

    public ReminderService(AppDbContext db) => _db = db;

    /// Sinh thông báo nhắc việc cho các quy tắc đến hạn. Trả về số thông báo đã tạo.
    public async Task<int> TickAsync(CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;

        var rules = await _db.TaskReminders
            .Where(r => r.Enabled)
            .ToListAsync(ct);
        if (rules.Count == 0) return 0;

        var taskIds = rules.Select(r => r.TaskId).Distinct().ToList();
        var tasks = await _db.Tasks
            .AsNoTracking()
            .Where(t => taskIds.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, ct);

        var userIds = rules.Select(r => r.UserId).Distinct().ToList();
        var settings = await _db.UserSettings
            .AsNoTracking()
            .Where(s => userIds.Contains(s.UserId))
            .ToDictionaryAsync(s => s.UserId, ct);

        var userNames = await _db.Users
            .AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var created = 0;
        foreach (var rule in rules)
        {
            if (!tasks.TryGetValue(rule.TaskId, out var task)) continue;
            if (task.Status == "done") continue;
            if (task.DueAt is null) continue;
            if (task.DueAt <= now) continue;
            if (!userNames.ContainsKey(rule.UserId)) continue;

            var prefs = settings.GetValueOrDefault(rule.UserId);
            if (prefs is not null && !prefs.NotifyReminder) continue;
            if (prefs is not null && IsQuietHour(prefs, now)) continue;

            var interval = rule.IntervalMinutes;
            if (interval is < 15 or > 10080) continue;

            // Bắt đầu nhắc: hoặc theo quy tắc riêng, hoặc theo cấu hình mặc định của tài khoản.
            var start = rule.StartAt
                        ?? (prefs is null
                            ? now
                            : task.DueAt.Value.AddMinutes(-prefs.ReminderStartBeforeMinutes));
            if (now < start) continue;
            if (now > task.DueAt.Value) continue;

            var slot = (long)Math.Floor((now - start).TotalMinutes / interval);
            if (slot <= rule.LastSlot) continue;

            rule.LastSlot = slot;
            rule.UpdatedAt = now;

            _db.Notifications.Add(new Notification
            {
                UserId = rule.UserId,
                Kind = "taskReminder",
                Title = $"Nhắc việc: {task.Title}",
                Body = task.DueAt is null
                    ? "Công việc đang được theo dõi định kỳ."
                    : $"Hạn chót: {task.DueAt.Value:dd/MM/yyyy HH:mm} (giờ Việt Nam).",
                TargetKind = "task",
                TargetId = task.Id,
                ProjectId = task.ProjectId
            });
            created++;
        }

        if (created > 0) await _db.SaveChangesAsync(ct);
        return created;
    }

    /// Khung giờ im lặng không gửi thông báo. Khoảng qua đêm được hiểu là khoảng nằm gọn.
    private static bool IsQuietHour(UserSettings settings, DateTimeOffset now)
    {
        if (settings.QuietHoursStart is null || settings.QuietHoursEnd is null) return false;
        var local = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh"));
        var current = local.TimeOfDay;
        var start = settings.QuietHoursStart.Value.ToTimeSpan();
        var end = settings.QuietHoursEnd.Value.ToTimeSpan();
        return start <= end
            ? current >= start && current < end
            : current >= start || current < end;
    }
}

/// Tiến trình nền quét nhắc việc mỗi phút.
public class ReminderScheduler : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<ReminderScheduler> _logger;

    public ReminderScheduler(IServiceProvider services, ILogger<ReminderScheduler> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            try
            {
                using var scope = _services.CreateScope();
                var reminders = scope.ServiceProvider.GetRequiredService<ReminderService>();
                await reminders.TickAsync(stoppingToken);
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                // Không log nội dung nhạy cảm, chỉ ghi loại lỗi.
                _logger.LogError("Không xử lý được nhắc việc. Loại lỗi: {ErrorType}", error.GetType().Name);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
