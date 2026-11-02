using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Nhắc việc liên tục cho một công việc. Mỗi người dùng tự đặt nhắc cho mình.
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
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        var code = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);

        var rule = await _db.TaskReminders
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == userId, ct);

        if (rule is null)
        {
            // Chưa đặt nhắc: trả về cấu hình mặc định của tài khoản để frontend hiển thị.
            var settings = await _db.UserSettings.AsNoTracking()
                .FirstOrDefaultAsync(s => s.UserId == userId, ct);
            return Ok(new TaskReminderDto(
                taskId, $"{code}-{task.Number}", task.Title, false,
                settings?.DefaultReminderMinutes ?? 120,
                task.DueAt?.AddMinutes(-(settings?.ReminderStartBeforeMinutes ?? 240)),
                task.DueAt));
        }

        return Ok(new TaskReminderDto(
            taskId, $"{code}-{task.Number}", task.Title, rule.Enabled,
            rule.IntervalMinutes, rule.StartAt, task.DueAt));
    }

    [HttpPut]
    /// Bật/tắt và điều chỉnh nhắc việc cho công việc hiện tại.
    public async Task<ActionResult<TaskReminderDto>> Set(
        Guid taskId, [FromBody] SetTaskReminderRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "reminder.manage", ct);

        if (request.Enabled && task.Status == "done")
            throw ApiException.Conflict("TASK_DONE", "Công việc đã hoàn thành, không cần nhắc nữa.");

        if (request.Enabled)
        {
            if (request.IntervalMinutes is < 15 or > 10080)
                throw ApiException.BadRequest("INVALID_INTERVAL", "Chu kỳ nhắc phải từ 15 đến 10080 phút.");
            if (task.DueAt is not null && request.StartAt is not null && request.StartAt >= task.DueAt)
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
        // Đổi cấu hình thì bộ đếm slot reset để nhắc lại ngay ở kỳ kế tiếp.
        rule.LastSlot = -1;
        rule.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        var code = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);

        return Ok(new TaskReminderDto(
            taskId, $"{code}-{task.Number}", task.Title, rule.Enabled,
            rule.IntervalMinutes, rule.StartAt, task.DueAt));
    }

    [HttpDelete]
    public async Task<ActionResult> Clear(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "reminder.manage", ct);

        var rule = await _db.TaskReminders
            .FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == userId, ct);
        if (rule is not null)
        {
            _db.TaskReminders.Remove(rule);
            await _db.SaveChangesAsync(ct);
        }
        return NoContent();
    }
}
