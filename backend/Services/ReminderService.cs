using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Bộ nhắc việc (Sprint 4). Mỗi lượt quét tạo ba loại nhắc:
//   - taskDueSoon : công việc sắp đến hạn (theo "nhắc trước" trong cài đặt tài khoản), gửi 1 lần.
//   - taskOverdue : công việc đã quá hạn, gửi mỗi ngày 1 lần, tối đa OverdueDays ngày.
//   - taskReminder: nhắc theo chu kỳ mà người dùng tự bật cho từng công việc.
// Chống gửi trùng: mỗi lần gửi ghi một dòng reminder_deliveries với khoá duy nhất
// (task, user, kind, slot_key). slot_key chứa hạn chót nên đổi hạn thì nhắc được mở lại.
public class ReminderService
{
    public const int OverdueDays = 3;
    private const int DueSoonHorizonDays = 7;

    public static readonly TimeZoneInfo VietnamZone = ResolveVietnamZone();

    private readonly AppDbContext _db;
    private readonly ILogger<ReminderService> _logger;

    public ReminderService(AppDbContext db, ILogger<ReminderService> logger)
    {
        _db = db;
        _logger = logger;
    }

    private sealed record TaskInfo(
        Guid Id, Guid ProjectId, string ProjectCode, int Number, string Title, DateTimeOffset DueAt, Guid? AssigneeId, Guid CreatedBy)
    {
        public string Code => $"{ProjectCode}-{Number}";
    }

    private sealed record Candidate(
        TaskInfo Task, Guid UserId, string Kind, string SlotKey, string Title, string Body,
        TaskReminder? Rule = null, long Slot = -1);

    // Quét và gửi nhắc việc. Trả về số thông báo đã tạo.
    public async Task<int> TickAsync(CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var candidates = new List<Candidate>();

        // ---- 1. Gần hạn & quá hạn: chỉ lấy công việc chưa xong có hạn trong cửa sổ cần xét ----
        var horizon = now.AddDays(DueSoonHorizonDays);
        var overdueFloor = now.AddDays(-OverdueDays);
        var deadlineTasks = await _db.Tasks.AsNoTracking()
            .Where(t => t.Status != "done" && t.DueAt != null && t.DueAt < horizon && t.DueAt >= overdueFloor)
            .Select(t => new TaskInfo(t.Id, t.ProjectId, t.Project!.Code, t.Number, t.Title,
                t.DueAt!.Value, t.AssigneeId, t.CreatedBy))
            .ToListAsync(ct);

        foreach (var task in deadlineTasks)
        {
            var dueKey = task.DueAt.UtcTicks.ToString();
            if (task.DueAt > now)
            {
                // Gần hạn: báo cho người phụ trách (chưa giao thì báo người tạo).
                var target = task.AssigneeId ?? task.CreatedBy;
                candidates.Add(new Candidate(task, target, ReminderKinds.DueSoon, dueKey,
                    $"Sắp đến hạn: {task.Code} {task.Title}",
                    $"Hạn chót {FormatVn(task.DueAt)} (còn {FormatRemaining(task.DueAt - now)})."));
            }
            else
            {
                // Quá hạn: báo người phụ trách và người tạo, mỗi ngày quá hạn một lần.
                var day = (int)Math.Floor((now - task.DueAt).TotalDays);
                var recipients = new HashSet<Guid> { task.CreatedBy };
                if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
                foreach (var userId in recipients)
                {
                    candidates.Add(new Candidate(task, userId, ReminderKinds.Overdue, $"{dueKey}:{day}",
                        $"Quá hạn: {task.Code} {task.Title}",
                        $"Đã quá hạn từ {FormatVn(task.DueAt)} ({day + 1} ngày). Hãy cập nhật tiến độ hoặc xin gia hạn."));
                }
            }
        }

        // ---- 2. Nhắc theo chu kỳ do người dùng tự bật ----
        var rules = await _db.TaskReminders
            .Where(r => r.Enabled && r.Task!.Status != "done" && r.Task.DueAt != null && r.Task.DueAt > now)
            .Select(r => new
            {
                Rule = r,
                Info = new TaskInfo(r.Task!.Id, r.Task.ProjectId, r.Task.Project!.Code, r.Task.Number,
                    r.Task.Title, r.Task.DueAt!.Value, r.Task.AssigneeId, r.Task.CreatedBy)
            })
            .ToListAsync(ct);

        var userIds = candidates.Select(c => c.UserId).Concat(rules.Select(r => r.Rule.UserId)).Distinct().ToList();
        if (userIds.Count == 0) return 0;

        var settings = await _db.UserSettings.AsNoTracking()
            .Where(s => userIds.Contains(s.UserId))
            .ToDictionaryAsync(s => s.UserId, ct);

        foreach (var item in rules)
        {
            var rule = item.Rule;
            var prefs = settings.GetValueOrDefault(rule.UserId) ?? new UserSettings();
            var next = ComputeNextSlot(rule, item.Info.DueAt, prefs, now);
            if (next is null) continue;
            var (slot, start) = next.Value;

            // Khoá chứa hạn, chu kỳ và mốc bắt đầu: đổi cấu hình là sang dãy slot mới.
            candidates.Add(new Candidate(item.Info, rule.UserId, ReminderKinds.Periodic,
                $"{item.Info.DueAt.UtcTicks}:{rule.IntervalMinutes}:{start.UtcTicks}:{slot}",
                $"Nhắc việc: {item.Info.Code} {item.Info.Title}",
                $"Hạn chót {FormatVn(item.Info.DueAt)} (còn {FormatRemaining(item.Info.DueAt - now)}).",
                rule, slot));
        }

        if (candidates.Count == 0) return 0;

        // ---- 3. Lọc theo cài đặt cá nhân, tư cách thành viên và sổ đã gửi ----
        var projectIds = candidates.Select(c => c.Task.ProjectId).Distinct().ToList();
        var members = (await _db.ProjectMembers.AsNoTracking()
                .Where(m => projectIds.Contains(m.ProjectId))
                .Select(m => new { m.ProjectId, m.UserId })
                .ToListAsync(ct))
            .Select(m => (m.ProjectId, m.UserId))
            .ToHashSet();

        var activeUsers = (await _db.Users.AsNoTracking()
                .Where(u => userIds.Contains(u.Id) && u.IsActive && u.DeactivatedAt == null)
                .Select(u => u.Id)
                .ToListAsync(ct))
            .ToHashSet();

        var taskIds = candidates.Select(c => c.Task.Id).Distinct().ToList();
        var sent = (await _db.ReminderDeliveries.AsNoTracking()
                .Where(d => taskIds.Contains(d.TaskId))
                .Select(d => new { d.TaskId, d.UserId, d.Kind, d.SlotKey })
                .ToListAsync(ct))
            .Select(d => Key(d.TaskId, d.UserId, d.Kind, d.SlotKey))
            .ToHashSet();

        var toSend = new List<Candidate>();
        foreach (var c in candidates)
        {
            if (!activeUsers.Contains(c.UserId)) continue;
            if (!members.Contains((c.Task.ProjectId, c.UserId))) continue;
            if (!sent.Add(Key(c.Task.Id, c.UserId, c.Kind, c.SlotKey))) continue;

            var prefs = settings.GetValueOrDefault(c.UserId) ?? new UserSettings();
            if (!IsWanted(prefs, c, now)) continue;
            // Giờ im lặng: hoãn lại (chưa ghi sổ) để gửi ở lượt quét sau giờ im lặng.
            if (IsQuietHour(prefs, now)) continue;
            toSend.Add(c);
        }

        if (toSend.Count == 0) return 0;

        foreach (var c in toSend)
        {
            Stage(c);
            // Ghi slot đã nhắc để giao diện hiển thị được lần nhắc kế tiếp.
            if (c.Rule is not null && c.Slot > c.Rule.LastSlot)
            {
                c.Rule.LastSlot = c.Slot;
                c.Rule.UpdatedAt = now;
            }
        }

        try
        {
            await _db.SaveChangesAsync(ct);
            return toSend.Count;
        }
        catch (DbUpdateException)
        {
            // Có tiến trình khác vừa gửi cùng lượt (vi phạm khoá duy nhất). Lưu lại từng cái một.
            _db.ChangeTracker.Clear();
            var created = 0;
            foreach (var c in toSend)
            {
                Stage(c);
                try
                {
                    await _db.SaveChangesAsync(ct);
                    created++;
                }
                catch (DbUpdateException)
                {
                    _db.ChangeTracker.Clear();
                }
            }
            _logger.LogInformation("Bỏ qua {Skipped} nhắc việc đã được gửi bởi tiến trình khác.", toSend.Count - created);
            return created;
        }
    }

    private void Stage(Candidate c)
    {
        _db.ReminderDeliveries.Add(new ReminderDelivery
        {
            TaskId = c.Task.Id,
            UserId = c.UserId,
            Kind = c.Kind,
            SlotKey = c.SlotKey
        });
        _db.Notifications.Add(new Notification
        {
            UserId = c.UserId,
            Kind = c.Kind,
            Title = c.Title.Length > 200 ? c.Title[..200] : c.Title,
            Body = c.Body,
            TargetKind = "task",
            TargetId = c.Task.Id,
            ProjectId = c.Task.ProjectId
        });
    }

    private static bool IsWanted(UserSettings prefs, Candidate c, DateTimeOffset now)
    {
        if (!prefs.NotifyInApp || !prefs.NotifyReminder) return false;
        return c.Kind switch
        {
            ReminderKinds.DueSoon => prefs.NotifyDueSoon && c.Task.DueAt - now <= TimeSpan.FromMinutes(prefs.DueSoonMinutes),
            ReminderKinds.Overdue => prefs.NotifyOverdue,
            _ => true
        };
    }

    private static string Key(Guid taskId, Guid userId, string kind, string slot) => $"{taskId:N}|{userId:N}|{kind}|{slot}";

    // Thời điểm bắt đầu nhắc của một quy tắc: quy tắc riêng, hoặc theo cài đặt tài khoản.
    public static DateTimeOffset StartOf(TaskReminder rule, DateTimeOffset dueAt, UserSettings prefs)
        => rule.StartAt ?? dueAt.AddMinutes(-prefs.ReminderStartBeforeMinutes);

    // Slot hiện tại của quy tắc (null nếu chưa tới giờ bắt đầu hoặc đã qua hạn).
    private static (long Slot, DateTimeOffset Start)? ComputeNextSlot(
        TaskReminder rule, DateTimeOffset dueAt, UserSettings prefs, DateTimeOffset now)
    {
        if (rule.IntervalMinutes is < 15 or > 10080) return null;
        var start = StartOf(rule, dueAt, prefs);
        if (now < start || now > dueAt) return null;
        var slot = (long)Math.Floor((now - start).TotalMinutes / rule.IntervalMinutes);
        return (slot, start);
    }

    // Thời điểm dự kiến của lần nhắc theo chu kỳ tiếp theo, để hiển thị trên giao diện.
    public static DateTimeOffset? NextPeriodicAt(TaskReminder rule, DateTimeOffset? dueAt, UserSettings prefs, DateTimeOffset now)
    {
        if (!rule.Enabled || dueAt is null || dueAt <= now) return null;
        var start = StartOf(rule, dueAt.Value, prefs);
        if (now < start) return start;
        var next = start.AddMinutes((rule.LastSlot + 1) * (double)rule.IntervalMinutes);
        if (next < now) next = now;
        return next <= dueAt ? next : null;
    }

    // Khung giờ im lặng. Khoảng qua đêm (vd. 22:00–07:00) cũng được hỗ trợ.
    public static bool IsQuietHour(UserSettings settings, DateTimeOffset now)
    {
        if (settings.QuietHoursStart is null || settings.QuietHoursEnd is null) return false;
        var current = TimeZoneInfo.ConvertTime(now, VietnamZone).TimeOfDay;
        var start = settings.QuietHoursStart.Value.ToTimeSpan();
        var end = settings.QuietHoursEnd.Value.ToTimeSpan();
        return start <= end
            ? current >= start && current < end
            : current >= start || current < end;
    }

    public static string FormatVn(DateTimeOffset value)
        => TimeZoneInfo.ConvertTime(value, VietnamZone).ToString("dd/MM/yyyy HH:mm") + " (giờ VN)";

    private static string FormatRemaining(TimeSpan span)
    {
        if (span.TotalMinutes < 60) return $"{Math.Max(1, (int)span.TotalMinutes)} phút";
        if (span.TotalHours < 48) return $"{(int)span.TotalHours} giờ";
        return $"{(int)span.TotalDays} ngày";
    }

    private static TimeZoneInfo ResolveVietnamZone()
    {
        foreach (var id in new[] { "Asia/Ho_Chi_Minh", "SE Asia Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }
        }
        return TimeZoneInfo.CreateCustomTimeZone("VN", TimeSpan.FromHours(7), "Việt Nam", "Việt Nam");
    }
}

// Tiến trình nền quét nhắc việc mỗi phút.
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
                SystemRuntime.ReminderLastRunAt = DateTimeOffset.UtcNow;
                SystemRuntime.ReminderLastStatus = "ok";
                SystemRuntime.ReminderLastError = null;
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                SystemRuntime.ReminderLastRunAt = DateTimeOffset.UtcNow;
                SystemRuntime.ReminderLastStatus = "error";
                SystemRuntime.ReminderLastError = error.GetType().Name;
                // Không log nội dung nhạy cảm, chỉ ghi loại lỗi.
                _logger.LogError("Không xử lý được nhắc việc. Loại lỗi: {ErrorType}", error.GetType().Name);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
