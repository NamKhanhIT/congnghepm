using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

// Nhắc việc: mỗi người tự bật/tắt nhắc cho từng task, và xem các việc sắp đến hạn / quá hạn
public class RemindersController(BasicDbContext db) : BaseApiController(db)
{
    // GET /api/tasks/{taskId}/reminder -> cài đặt nhắc việc của mình cho task này
    [HttpGet("api/tasks/{taskId:guid}/reminder")]
    public async Task<IActionResult> Get(Guid taskId)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var reminder = await Db.TaskReminders.FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == Me);
        if (reminder == null) return Ok(new { taskId, enabled = false, intervalMinutes = 120, saved = false });

        return Ok(new { taskId, reminder.Enabled, reminder.IntervalMinutes, saved = true });
    }

    // PUT /api/tasks/{taskId}/reminder -> bật/tắt và đặt chu kỳ nhắc (có rồi thì sửa, chưa có thì thêm = "upsert")
    [HttpPut("api/tasks/{taskId:guid}/reminder")]
    public async Task<IActionResult> Save(Guid taskId, ReminderRequest req)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");
        if (req.IntervalMinutes < 15 || req.IntervalMinutes > 10080)
            return Error(400, "Chu kỳ nhắc phải từ 15 phút đến 10080 phút (7 ngày).");

        var reminder = await Db.TaskReminders.FirstOrDefaultAsync(r => r.TaskId == taskId && r.UserId == Me);
        if (reminder == null)
        {
            reminder = new TaskReminder { TaskId = taskId, UserId = Me };
            Db.TaskReminders.Add(reminder);
        }

        reminder.Enabled = req.Enabled;
        reminder.IntervalMinutes = req.IntervalMinutes;
        reminder.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();

        return Ok(new { taskId, reminder.Enabled, reminder.IntervalMinutes, saved = true });
    }

    // GET /api/reminders/due -> việc của mình chưa xong, sắp đến hạn trong 24 giờ hoặc đã quá hạn.
    // Backend thật có 1 tiến trình nền chạy mỗi phút, dùng logic tương tự để tạo thông báo nhắc việc.
    [HttpGet("api/reminders/due")]
    public async Task<IActionResult> GetDue()
    {
        var now = DateTime.UtcNow;
        var limit = now.AddHours(24);

        var tasks = await (
            from t in Db.Tasks
            join p in Db.Projects on t.ProjectId equals p.Id
            where t.AssigneeId == Me
                  && t.Status != "done"
                  && t.DueAt != null
                  && t.DueAt <= limit          // hạn chót trước mốc 24h tới (gồm cả việc đã quá hạn)
            orderby t.DueAt
            select new
            {
                t.Id,
                Code = p.Code + "-" + t.Number,
                t.Title,
                t.Status,
                t.DueAt,
                IsOverdue = t.DueAt < now      // true = quá hạn, false = sắp đến hạn
            }
        ).ToListAsync();

        return Ok(tasks);
    }
}
