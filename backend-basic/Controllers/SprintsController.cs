using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

// Vòng đời sprint: planned (lên kế hoạch) -> active (đang chạy) -> completed (đã xong)
public class SprintsController(BasicDbContext db) : BaseApiController(db)
{
    // GET /api/projects/{projectId}/sprints -> danh sách sprint kèm số việc
    [HttpGet("api/projects/{projectId:guid}/sprints")]
    public async Task<IActionResult> GetList(Guid projectId)
    {
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var sprints = await Db.Sprints
            .Where(s => s.ProjectId == projectId)
            .OrderBy(s => s.StartDate)
            .Select(s => new
            {
                s.Id, s.Name, s.Goal, s.StartDate, s.EndDate, s.Status,
                TaskCount = Db.Tasks.Count(t => t.SprintId == s.Id),
                DoneCount = Db.Tasks.Count(t => t.SprintId == s.Id && t.Status == "done")
            })
            .ToListAsync();

        return Ok(sprints);
    }

    // POST /api/projects/{projectId}/sprints -> tạo sprint mới (trạng thái planned)
    [HttpPost("api/projects/{projectId:guid}/sprints")]
    public async Task<IActionResult> Create(Guid projectId, SprintRequest req)
    {
        if (!await Db.Projects.AnyAsync(p => p.Id == projectId)) return Error(404, "Không tìm thấy dự án.");
        if (!await IsManagerAsync(projectId)) return Error(403, "Chỉ trưởng dự án được quản lý sprint.");

        var error = Validate(req);
        if (error != null) return Error(400, error);

        var sprint = new Sprint
        {
            ProjectId = projectId,
            Name = req.Name.Trim(),
            Goal = req.Goal?.Trim() ?? "",
            StartDate = req.StartDate,
            EndDate = req.EndDate,
        };
        Db.Sprints.Add(sprint);
        await Db.SaveChangesAsync();

        return StatusCode(201, sprint);
    }

    // PUT /api/sprints/{id} -> sửa tên, mục tiêu, ngày (sprint đã xong thì không sửa)
    [HttpPut("api/sprints/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, SprintRequest req)
    {
        var sprint = await Db.Sprints.FirstOrDefaultAsync(s => s.Id == id);
        if (sprint == null) return Error(404, "Không tìm thấy sprint.");
        if (!await IsManagerAsync(sprint.ProjectId)) return Error(403, "Chỉ trưởng dự án được quản lý sprint.");
        if (sprint.Status == "completed") return Error(409, "Sprint đã hoàn thành, không sửa được nữa.");

        var error = Validate(req);
        if (error != null) return Error(400, error);

        sprint.Name = req.Name.Trim();
        sprint.Goal = req.Goal?.Trim() ?? "";
        sprint.StartDate = req.StartDate;
        sprint.EndDate = req.EndDate;
        sprint.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();

        return Ok(sprint);
    }

    // DELETE /api/sprints/{id} -> chỉ xoá được sprint chưa bắt đầu
    [HttpDelete("api/sprints/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var sprint = await Db.Sprints.FirstOrDefaultAsync(s => s.Id == id);
        if (sprint == null) return Error(404, "Không tìm thấy sprint.");
        if (!await IsManagerAsync(sprint.ProjectId)) return Error(403, "Chỉ trưởng dự án được quản lý sprint.");
        if (sprint.Status != "planned") return Error(409, "Chỉ xoá được sprint chưa bắt đầu.");

        // Đưa các việc trong sprint về backlog (sprint_id = null) rồi mới xoá sprint
        await using var tx = await Db.Database.BeginTransactionAsync();
        await Db.Tasks.Where(t => t.SprintId == id)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.SprintId, (Guid?)null));
        await Db.Sprints.Where(s => s.Id == id).ExecuteDeleteAsync();
        await tx.CommitAsync();

        return NoContent();
    }

    // POST /api/sprints/{id}/start -> bắt đầu sprint
    [HttpPost("api/sprints/{id:guid}/start")]
    public async Task<IActionResult> Start(Guid id)
    {
        var sprint = await Db.Sprints.FirstOrDefaultAsync(s => s.Id == id);
        if (sprint == null) return Error(404, "Không tìm thấy sprint.");
        if (!await IsManagerAsync(sprint.ProjectId)) return Error(403, "Chỉ trưởng dự án được quản lý sprint.");
        if (sprint.Status != "planned") return Error(409, "Chỉ bắt đầu được sprint đang ở trạng thái planned.");

        // Mỗi dự án chỉ được 1 sprint đang chạy (database cũng có unique index chặn thêm 1 lớp)
        var hasActive = await Db.Sprints.AnyAsync(s => s.ProjectId == sprint.ProjectId && s.Status == "active");
        if (hasActive) return Error(409, "Dự án đang có sprint chạy, hãy hoàn thành sprint đó trước.");

        sprint.Status = "active";
        sprint.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();
        return Ok(new { sprint.Id, sprint.Status });
    }

    // POST /api/sprints/{id}/complete -> kết thúc sprint, việc chưa xong quay về backlog
    [HttpPost("api/sprints/{id:guid}/complete")]
    public async Task<IActionResult> Complete(Guid id)
    {
        var sprint = await Db.Sprints.FirstOrDefaultAsync(s => s.Id == id);
        if (sprint == null) return Error(404, "Không tìm thấy sprint.");
        if (!await IsManagerAsync(sprint.ProjectId)) return Error(403, "Chỉ trưởng dự án được quản lý sprint.");
        if (sprint.Status != "active") return Error(409, "Chỉ hoàn thành được sprint đang chạy.");

        // Lấy các việc chưa xong trong sprint rồi đưa về backlog
        var unfinished = await Db.Tasks.Where(t => t.SprintId == id && t.Status != "done").ToListAsync();
        foreach (var t in unfinished)
        {
            t.SprintId = null;
            t.UpdatedAt = DateTime.UtcNow;
            t.Version++;
        }

        sprint.Status = "completed";
        sprint.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync(); // sprint + các task được lưu cùng 1 transaction

        return Ok(new { sprint.Id, sprint.Status, MovedToBacklog = unfinished.Count });
    }

    // PUT /api/tasks/{id}/sprint -> gán task vào sprint, hoặc sprintId = null để đưa về backlog
    [HttpPut("api/tasks/{id:guid}/sprint")]
    public async Task<IActionResult> AssignTask(Guid id, AssignSprintRequest req)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        if (req.SprintId != null)
        {
            var sprint = await Db.Sprints.FirstOrDefaultAsync(s => s.Id == req.SprintId);
            // Sprint phải cùng dự án với task (database cũng có khoá ngoại (sprint_id, project_id) để chặn)
            if (sprint == null || sprint.ProjectId != task.ProjectId) return Error(400, "Sprint không thuộc dự án của công việc này.");
            if (sprint.Status == "completed") return Error(409, "Không thêm việc vào sprint đã hoàn thành.");
        }

        task.SprintId = req.SprintId;
        task.UpdatedAt = DateTime.UtcNow;
        task.Version++;
        await Db.SaveChangesAsync();
        return Ok(new { task.Id, task.SprintId });
    }

    // Kiểm tra dữ liệu sprint, trả về câu lỗi hoặc null nếu hợp lệ
    static string? Validate(SprintRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Name)) return "Tên sprint không được để trống.";
        if (req.EndDate < req.StartDate) return "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.";
        return null;
    }
}
