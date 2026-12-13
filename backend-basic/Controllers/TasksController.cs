using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

public class TasksController(BasicDbContext db) : BaseApiController(db)
{
    static readonly string[] Statuses = ["todo", "doing", "review", "done"];
    static readonly string[] Priorities = ["low", "medium", "high"];

    // GET /api/projects/{projectId}/tasks?status=todo -> danh sách công việc, lọc theo trạng thái nếu có
    [HttpGet("api/projects/{projectId:guid}/tasks")]
    public async Task<IActionResult> GetList(Guid projectId, [FromQuery] string? status)
    {
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");
        if (status != null && !Statuses.Contains(status)) return Error(400, "Trạng thái phải là todo, doing, review hoặc done.");

        // Cú pháp phương thức LINQ: ghép dần Where / OrderBy rồi mới chạy ToListAsync
        var query = Db.Tasks.Where(t => t.ProjectId == projectId);
        if (status != null) query = query.Where(t => t.Status == status);

        var code = await Db.Projects.Where(p => p.Id == projectId).Select(p => p.Code).FirstAsync();
        var tasks = await query
            .OrderBy(t => t.Number)
            .Select(t => new
            {
                t.Id,
                Code = code + "-" + t.Number,
                t.Title, t.Status, t.Priority, t.AssigneeId, t.SprintId, t.DueAt
            })
            .ToListAsync();

        return Ok(tasks);
    }

    // GET /api/tasks/{id} -> chi tiết 1 công việc
    [HttpGet("api/tasks/{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var code = await Db.Projects.Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync();
        return Ok(new { Code = $"{code}-{task.Number}", task });
    }

    // POST /api/projects/{projectId}/tasks -> tạo công việc mới
    [HttpPost("api/projects/{projectId:guid}/tasks")]
    public async Task<IActionResult> Create(Guid projectId, CreateTaskRequest req)
    {
        var project = await Db.Projects.FirstOrDefaultAsync(p => p.Id == projectId);
        if (project == null) return Error(404, "Không tìm thấy dự án.");
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var title = (req.Title ?? "").Trim();
        var priority = req.Priority ?? "medium";
        if (title == "") return Error(400, "Tiêu đề công việc không được để trống.");
        if (title.Length > 200) return Error(400, "Tiêu đề tối đa 200 ký tự.");
        if (!Priorities.Contains(priority)) return Error(400, "Độ ưu tiên phải là low, medium hoặc high.");
        if (req.AssigneeId != null && !await Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == req.AssigneeId))
            return Error(400, "Người được giao phải là thành viên dự án.");

        // Số thứ tự = số lớn nhất hiện có + 1 (dự án chưa có việc nào thì bắt đầu từ 1).
        // Backend thật lấy projects.next_task_number và tăng nó trong 1 câu UPDATE để 2 người tạo cùng lúc không bị trùng số.
        var maxNumber = await Db.Tasks.Where(t => t.ProjectId == projectId).MaxAsync(t => (int?)t.Number) ?? 0;
        var number = maxNumber + 1;
        // Dùng chung database với backend thật nên phải khớp next_task_number của nó (số đã cấp thì không cấp lại)
        if (number < project.NextTaskNumber) number = project.NextTaskNumber;
        project.NextTaskNumber = number + 1;

        var task = new TaskItem
        {
            ProjectId = projectId,
            Number = number,
            Title = title,
            Description = req.Description?.Trim() ?? "",
            Priority = priority,
            AssigneeId = req.AssigneeId,
            DueAt = req.DueAt?.UtcDateTime, // PostgreSQL lưu timestamptz theo giờ UTC
            CreatedBy = Me,
        };
        Db.Tasks.Add(task);
        await Db.SaveChangesAsync();

        return StatusCode(201, new { task.Id, Code = $"{project.Code}-{task.Number}", task.Title, task.Status, task.Priority });
    }

    // PUT /api/tasks/{id} -> sửa tiêu đề, mô tả, độ ưu tiên, người làm, hạn chót
    [HttpPut("api/tasks/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, UpdateTaskRequest req)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var title = (req.Title ?? "").Trim();
        if (title == "") return Error(400, "Tiêu đề công việc không được để trống.");
        if (title.Length > 200) return Error(400, "Tiêu đề tối đa 200 ký tự.");
        if (!Priorities.Contains(req.Priority)) return Error(400, "Độ ưu tiên phải là low, medium hoặc high.");
        if (req.AssigneeId != null && !await Db.ProjectMembers.AnyAsync(m => m.ProjectId == task.ProjectId && m.UserId == req.AssigneeId))
            return Error(400, "Người được giao phải là thành viên dự án.");

        task.Title = title;
        task.Description = req.Description?.Trim() ?? "";
        task.Priority = req.Priority;
        task.AssigneeId = req.AssigneeId;
        task.DueAt = req.DueAt?.UtcDateTime;
        task.UpdatedAt = DateTime.UtcNow;
        task.Version++;
        await Db.SaveChangesAsync();

        return Ok(new { task.Id, task.Title, task.Priority, task.AssigneeId, task.DueAt });
    }

    // DELETE /api/tasks/{id} -> xoá công việc (trưởng dự án hoặc người tạo)
    [HttpDelete("api/tasks/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (task.CreatedBy != Me && !await IsManagerAsync(task.ProjectId))
            return Error(403, "Chỉ trưởng dự án hoặc người tạo được xoá công việc.");

        // Xoá các bảng con đang trỏ tới task trước, nếu không PostgreSQL báo lỗi khoá ngoại.
        // task_attachments và reminder_deliveries có ON DELETE CASCADE nên tự xoá theo
        // (bản rút gọn không xoá file minh chứng trên ổ đĩa như backend thật).
        await using var tx = await Db.Database.BeginTransactionAsync();
        await Db.TaskStatusHistory.Where(h => h.TaskId == id).ExecuteDeleteAsync();
        await Db.TaskCommits.Where(c => c.TaskId == id).ExecuteDeleteAsync();
        await Db.TaskReminders.Where(r => r.TaskId == id).ExecuteDeleteAsync();
        await Db.Tasks.Where(t => t.Id == id).ExecuteDeleteAsync();
        await tx.CommitAsync();

        return NoContent();
    }
}
