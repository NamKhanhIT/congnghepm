using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

public class KanbanController(BasicDbContext db) : BaseApiController(db)
{
    // 4 cột của bảng kanban, theo thứ tự từ trái sang phải
    static readonly string[] Columns = ["todo", "doing", "review", "done"];

    // Luật kéo thẻ: từ trạng thái nào được sang trạng thái nào
    static readonly Dictionary<string, string[]> AllowedMoves = new()
    {
        ["todo"] = ["doing"],
        ["doing"] = ["review", "todo"],
        ["review"] = ["done", "doing"],
        ["done"] = [],               // xong rồi thì không kéo ra nữa
    };

    // GET /api/projects/{projectId}/kanban?sprintId=... -> 4 cột, mỗi cột là danh sách thẻ
    [HttpGet("api/projects/{projectId:guid}/kanban")]
    public async Task<IActionResult> GetBoard(Guid projectId, [FromQuery] Guid? sprintId)
    {
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        // Bước 1: lấy tất cả thẻ của dự án (lọc theo sprint nếu có).
        // "join ... into ... DefaultIfEmpty()" là LEFT JOIN: việc chưa giao cho ai vẫn hiện ra.
        var cards = await (
            from t in Db.Tasks
            join p in Db.Projects on t.ProjectId equals p.Id
            join u in Db.Users on t.AssigneeId equals (Guid?)u.Id into assignees
            from u in assignees.DefaultIfEmpty()
            where t.ProjectId == projectId && (sprintId == null || t.SprintId == sprintId)
            orderby t.Number
            select new
            {
                t.Id,
                Code = p.Code + "-" + t.Number,
                t.Title,
                t.Status,
                t.Priority,
                t.DueAt,
                AssigneeName = u == null ? null : u.FullName
            }
        ).ToListAsync();

        // Bước 2: chia thẻ vào đúng cột theo Status (làm trong bộ nhớ, cột trống vẫn hiện)
        var board = Columns.Select(status => new
        {
            Status = status,
            Cards = cards.Where(c => c.Status == status).ToList()
        });

        return Ok(board);
    }

    // PUT /api/tasks/{id}/move -> kéo thẻ sang cột khác
    [HttpPut("api/tasks/{id:guid}/move")]
    public async Task<IActionResult> Move(Guid id, MoveTaskRequest req)
    {
        var task = await Db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task == null) return Error(404, "Không tìm thấy công việc.");
        if (!await IsMemberAsync(task.ProjectId)) return Error(403, "Bạn không phải thành viên dự án này.");
        if (!Columns.Contains(req.Status)) return Error(400, "Trạng thái phải là todo, doing, review hoặc done.");
        if (task.Status == req.Status) return Error(400, "Công việc đã ở trạng thái này rồi.");

        // Kiểm tra luật chuyển trạng thái
        if (!AllowedMoves[task.Status].Contains(req.Status))
            return Error(409, $"Không được chuyển từ {task.Status} sang {req.Status}.");

        // Backend thật bắt buộc có minh chứng (file/ảnh) trước khi chuyển sang review; bản rút gọn bỏ qua bước này.

        // Ghi lịch sử đổi trạng thái
        Db.TaskStatusHistory.Add(new TaskStatusHistory
        {
            TaskId = task.Id,
            ChangedBy = Me,
            OldStatus = task.Status,
            NewStatus = req.Status,
        });

        task.Status = req.Status;
        task.CompletedAt = req.Status == "done" ? DateTime.UtcNow : null; // xong thì ghi lại thời điểm hoàn thành
        task.UpdatedAt = DateTime.UtcNow;
        task.Version++;

        await Db.SaveChangesAsync(); // lưu cả task lẫn dòng lịch sử trong 1 transaction
        return Ok(new { task.Id, task.Status, task.CompletedAt });
    }
}
