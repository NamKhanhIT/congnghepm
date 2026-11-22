using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Nhắc việc theo chu kỳ cho một công việc. Mỗi người dùng tự đặt nhắc cho mình.
// Nhắc gần hạn / quá hạn chạy tự động theo cài đặt tài khoản, không cần bật ở đây.
[ApiController]
[Route("api/tasks/{taskId:guid}/reminder")]
public class RemindersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public RemindersController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    public async Task<ActionResult<TaskReminderDto>> Get(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        var rule = await _db.TaskReminders.AsNoTracking()
            .FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == userId, ct);
        return Ok(await BuildDtoAsync(task, userId, rule, ct));
    }

    [HttpPut]
    // Bật/tắt và điều chỉnh nhắc việc cho công việc hiện tại.
    public async Task<ActionResult<TaskReminderDto>> Set(
        Guid taskId, [FromBody] SetTaskReminderRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        await _access.RequirePermissionAsync(task.ProjectId, userId, "reminder.manage", ct);

        if (request.Enabled)
        {
            if (task.Status == "done")
                throw ApiException.Conflict("TASK_DONE", "Công việc đã hoàn thành, không cần nhắc nữa.");
            // Chưa có hạn chót vẫn cho bật: quy tắc được lưu và bắt đầu chạy khi công việc có hạn.
            if (request.IntervalMinutes is < 15 or > 10080)
                throw ApiException.BadRequest("INVALID_INTERVAL", "Chu kỳ nhắc phải từ 15 đến 10080 phút.");
            if (!request.ClearStart && request.StartAt is not null && request.StartAt >= task.DueAt)
                throw ApiException.BadRequest("INVALID_START", "Thời điểm bắt đầu nhắc phải trước hạn công việc.");
        }

        var rule = await _db.TaskReminders
            .FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == userId, ct);
        if (rule is null)
        {
            rule = new TaskReminder { TaskId = taskId, UserId = userId };
            _db.TaskReminders.Add(rule);
        }

        rule.Enabled = request.Enabled;
        rule.IntervalMinutes = request.IntervalMinutes is < 15 or > 10080 ? 120 : request.IntervalMinutes;
        rule.StartAt = request.ClearStart ? null : request.StartAt;
        // Đổi cấu hình thì bắt đầu dãy slot mới (khoá chống trùng cũng đổi theo).
        rule.LastSlot = -1;
        rule.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(await BuildDtoAsync(task, userId, rule, ct));
    }

    [HttpDelete]
    public async Task<ActionResult> Clear(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        await _access.RequirePermissionAsync(task.ProjectId, userId, "reminder.manage", ct);

        await _db.TaskReminders
            .Where(r => r.TaskId == taskId && r.UserId == userId)
            .ExecuteDeleteAsync(ct);
        return NoContent();
    }

    private async Task<TaskItem> FindTaskAsync(Guid taskId, CancellationToken ct)
    {
        var task = await _db.Tasks.AsNoTracking().Include(t => t.Project).FirstOrDefaultAsync(t => t.Id == taskId, ct);
        return task ?? throw ApiException.NotFound("Không tìm thấy công việc.");
    }

    private async Task<TaskReminderDto> BuildDtoAsync(TaskItem task, Guid userId, TaskReminder? rule, CancellationToken ct)
    {
        var prefs = await _db.UserSettings.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == userId, ct)
                    ?? new UserSettings();
        var lastSent = await _db.ReminderDeliveries.AsNoTracking()
            .Where(d => d.TaskId == task.Id && d.UserId == userId)
            .MaxAsync(d => (DateTimeOffset?)d.SentAt, ct);
        var code = $"{task.Project!.Code}-{task.Number}";
        var now = DateTimeOffset.UtcNow;

        // Chưa đặt nhắc: trả về cấu hình mặc định của tài khoản để frontend hiển thị.
        var effective = rule ?? new TaskReminder
        {
            Enabled = false,
            IntervalMinutes = prefs.DefaultReminderMinutes,
            StartAt = task.DueAt?.AddMinutes(-prefs.ReminderStartBeforeMinutes)
        };

        return new TaskReminderDto(
            task.Id, code, task.Title, effective.Enabled, effective.IntervalMinutes, effective.StartAt, task.DueAt,
            task.Status == "done" ? null : ReminderService.NextPeriodicAt(effective, task.DueAt, prefs, now),
            lastSent,
            prefs.NotifyReminder && prefs.NotifyDueSoon,
            prefs.NotifyReminder && prefs.NotifyOverdue,
            prefs.DueSoonMinutes);
    }
}

// Tiện ích chỉ dùng ở môi trường phát triển để demo / kiểm thử nhắc việc mà không phải chờ 1 phút.
[ApiController]
[Route("api/dev")]
public class DevController : ControllerBase
{
    [HttpPost("reminders/tick")]
    public async Task<ActionResult<object>> TickReminders(
        [FromServices] IWebHostEnvironment env, [FromServices] ReminderService reminders, CancellationToken ct)
    {
        if (!env.IsDevelopment()) throw ApiException.NotFound("Không tìm thấy tài nguyên.");
        var created = await reminders.TickAsync(ct);
        return Ok(new { created });
    }
}
