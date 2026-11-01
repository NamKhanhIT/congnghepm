using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api")]
public class SprintsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public SprintsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet("projects/{projectId:guid}/sprints")]
    public async Task<ActionResult<IReadOnlyList<SprintDto>>> List(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(projectId, userId, ct);

        var rows = await _db.Sprints.AsNoTracking()
            .Where(s => s.ProjectId == projectId)
            .OrderByDescending(s => s.StartDate)
            .Select(s => new SprintDto(s.Id, s.ProjectId, s.Name, s.Goal, s.StartDate, s.EndDate, s.Status, s.CreatedAt))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("sprints/{id:guid}/summary")]
    /// Tiến độ của một sprint: tổng số việc, đã xong, còn dở, quá hạn.
    public async Task<ActionResult<SprintSummaryDto>> Summary(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequireProjectMemberAsync(sprint.ProjectId, userId, ct);

        var now = DateTimeOffset.UtcNow;
        var tasks = await _db.Tasks.AsNoTracking()
            .Where(t => t.SprintId == id)
            .Select(t => new { t.Status, t.DueAt })
            .ToListAsync(ct);

        return Ok(new SprintSummaryDto(
            sprint.Id, sprint.ProjectId, sprint.Name, sprint.Goal, sprint.StartDate, sprint.EndDate, sprint.Status,
            tasks.Count,
            tasks.Count(t => t.Status == "done"),
            tasks.Count(t => t.Status != "done"),
            tasks.Count(t => t.Status != "done" && t.DueAt != null && t.DueAt < now)));
    }

    [HttpPost("projects/{projectId:guid}/sprints")]
    public async Task<ActionResult<SprintDto>> Create(Guid projectId, [FromBody] CreateSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectManagerAsync(projectId, userId, ct);

        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên Sprint không được để trống.");
        if (request.EndDate < request.StartDate)
            throw ApiException.BadRequest("INVALID_RANGE", "Ngày kết thúc phải không trước ngày bắt đầu.");

        var sprint = new Sprint
        {
            ProjectId = projectId,
            Name = name,
            Goal = request.Goal?.Trim() ?? string.Empty,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Status = "planned"
        };
        _db.Sprints.Add(sprint);
        await _db.SaveChangesAsync(ct);

        return Ok(new SprintDto(sprint.Id, projectId, sprint.Name, sprint.Goal, sprint.StartDate, sprint.EndDate, sprint.Status, sprint.CreatedAt));
    }

    [HttpPost("sprints/{id:guid}/start")]
    public async Task<ActionResult<SprintDto>> Start(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequireProjectManagerAsync(sprint.ProjectId, userId, ct);

        if (sprint.Status != "planned")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint ở trạng thái planned mới bắt đầu được.");

        // Ràng buộc duy nhất ux_sprints_one_active chặn có hai Sprint active cùng lúc.
        // Index là partial unique nên Postgres chặn ngay khi UPDATE, phải bắt lỗi chuyển thành 409.
        try
        {
            var affected = await _db.Sprints
                .Where(s => s.Id == id && s.Status == "planned")
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(s => s.Status, "active")
                    .SetProperty(s => s.UpdatedAt, DateTimeOffset.UtcNow), ct);

            if (affected == 0)
                throw ApiException.Conflict("INVALID_STATUS", "Sprint đã được bắt đầu bởi người khác.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("SPRINT_ALREADY_ACTIVE", "Dự án đã có Sprint đang hoạt động.");
        }

        var updated = await _db.Sprints.AsNoTracking().FirstAsync(s => s.Id == id, ct);
        return Ok(new SprintDto(updated.Id, updated.ProjectId, updated.Name, updated.Goal, updated.StartDate, updated.EndDate, updated.Status, updated.CreatedAt));
    }

    [HttpPost("sprints/{id:guid}/complete")]
    public async Task<ActionResult<SprintDto>> Complete(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequireProjectManagerAsync(sprint.ProjectId, userId, ct);

        if (sprint.Status != "active")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint đang hoạt động mới kết thúc được.");

        // Task chưa hoàn thành giữ nguyên trạng thái và vẫn thuộc Sprint này,
        // nên lịch sử sprint và danh sách việc dở đều được giữ nguyên.
        await _db.Sprints.Where(s => s.Id == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(s => s.Status, "completed")
            .SetProperty(s => s.UpdatedAt, DateTimeOffset.UtcNow), ct);

        var updated = await _db.Sprints.AsNoTracking().FirstAsync(s => s.Id == id, ct);
        return Ok(new SprintDto(updated.Id, updated.ProjectId, updated.Name, updated.Goal, updated.StartDate, updated.EndDate, updated.Status, updated.CreatedAt));
    }

    [HttpPut("tasks/{id:guid}/sprint")]
    public async Task<ActionResult<TaskDto>> SetTaskSprint(Guid id, [FromBody] SetTaskSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireProjectManagerAsync(task.ProjectId, userId, ct);

        if (request.SprintId is not null)
        {
            var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SprintId, ct);
            if (sprint is null || sprint.ProjectId != task.ProjectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint phải thuộc cùng dự án với task.");
        }

        var affected = await _db.Tasks
            .Where(t => t.Id == id && t.Version == request.Version)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, request.SprintId)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(new TaskDto(
            updated.Id, updated.ProjectId, updated.SprintId, updated.Number, $"{code}-{updated.Number}",
            updated.Title, updated.Description, updated.Status, updated.Priority, updated.AssigneeId,
            updated.AssigneeMembership?.User?.FullName, updated.CreatedBy, updated.DueAt, updated.CompletedAt,
            updated.CreatedAt, updated.UpdatedAt, updated.Version));
    }
}
