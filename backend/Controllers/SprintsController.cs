using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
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
        await _access.RequirePermissionAsync(projectId, userId, "sprint.view", ct);

        var rows = await _db.Sprints.AsNoTracking()
            .Where(s => s.ProjectId == projectId)
            .OrderByDescending(s => s.StartDate)
            .Select(s => ToDto(s))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("sprints/{id:guid}/summary")]
    // Tiến độ sprint
    public async Task<ActionResult<SprintSummaryDto>> Summary(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.view", ct);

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
        await _access.RequirePermissionAsync(projectId, userId, "sprint.create", ct);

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

        return Ok(ToDto(sprint));
    }

    [HttpPatch("sprints/{id:guid}")]
    // Cập nhật thông tin Sprint
    public async Task<ActionResult<SprintDto>> Update(Guid id, [FromBody] UpdateSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.edit", ct);

        if (request.Name is not null)
        {
            var name = request.Name.Trim();
            if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên Sprint không được để trống.");
            sprint.Name = name;
        }
        if (request.Goal is not null) sprint.Goal = request.Goal.Trim();

        var nextStart = request.StartDate ?? sprint.StartDate;
        var nextEnd = request.EndDate ?? sprint.EndDate;
        var datesChanged = nextStart != sprint.StartDate || nextEnd != sprint.EndDate;
        if (datesChanged)
        {
            if (sprint.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Không thể đổi ngày của Sprint đã kết thúc.");
            if (nextEnd < nextStart)
                throw ApiException.BadRequest("INVALID_RANGE", "Ngày kết thúc phải không trước ngày bắt đầu.");
            sprint.StartDate = nextStart;
            sprint.EndDate = nextEnd;
        }

        sprint.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Ok(ToDto(sprint));
    }

    [HttpDelete("sprints/{id:guid}")]
    // Xoá Sprint và đưa công việc về Backlog
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.edit", ct);

        if (sprint.Status == "active")
            throw ApiException.Conflict("SPRINT_ACTIVE", "Không thể xoá Sprint đang chạy. Hãy kết thúc Sprint trước.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var now = DateTimeOffset.UtcNow;
        await _db.Tasks
            .Where(t => t.SprintId == id)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, (Guid?)null)
                .SetProperty(t => t.UpdatedAt, now)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);
        await _db.Sprints.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpPost("sprints/{id:guid}/start")]
    public async Task<ActionResult<SprintDto>> Start(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.start", ct);

        if (sprint.Status != "planned")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint ở trạng thái planned mới bắt đầu được.");

        // Chặn hai sprint chạy cùng lúc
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
        return Ok(ToDto(updated));
    }

    [HttpPost("sprints/{id:guid}/complete")]
    public async Task<ActionResult<SprintDto>> Complete(
        Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] CompleteSprintRequest? request,
        CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.complete", ct);

        if (sprint.Status != "active")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint đang hoạt động mới kết thúc được.");

        var moveMode = (request?.MoveUnfinishedTo ?? "keep").Trim().ToLowerInvariant();
        if (moveMode is not ("keep" or "backlog" or "sprint"))
            throw ApiException.BadRequest("INVALID_MOVE_TARGET", "Tuỳ chọn xử lý công việc chưa xong phải là keep, backlog hoặc sprint.");

        Guid? targetSprintId = null;
        if (moveMode == "sprint")
        {
            if (request?.TargetSprintId is null)
                throw ApiException.BadRequest("TARGET_SPRINT_REQUIRED", "Cần chọn Sprint đích để chuyển công việc còn dở.");
            if (request.TargetSprintId == id)
                throw ApiException.BadRequest("INVALID_TARGET_SPRINT", "Không thể chuyển sang chính Sprint đang kết thúc.");

            var target = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.TargetSprintId, ct);
            if (target is null || target.ProjectId != sprint.ProjectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint đích phải thuộc cùng dự án.");
            if (target.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Không thể chuyển công việc sang Sprint đã kết thúc.");
            targetSprintId = target.Id;
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var now = DateTimeOffset.UtcNow;

        var affected = await _db.Sprints
            .Where(s => s.Id == id && s.Status == "active")
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(s => s.Status, "completed")
                .SetProperty(s => s.UpdatedAt, now), ct);
        if (affected == 0)
            throw ApiException.Conflict("INVALID_STATUS", "Sprint đã thay đổi trạng thái bởi người khác.");

        if (moveMode == "backlog")
        {
            await _db.Tasks
                .Where(t => t.SprintId == id && t.Status != "done")
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(t => t.SprintId, (Guid?)null)
                    .SetProperty(t => t.UpdatedAt, now)
                    .SetProperty(t => t.Version, t => t.Version + 1), ct);
        }
        else if (moveMode == "sprint")
        {
            await _db.Tasks
                .Where(t => t.SprintId == id && t.Status != "done")
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(t => t.SprintId, targetSprintId)
                    .SetProperty(t => t.UpdatedAt, now)
                    .SetProperty(t => t.Version, t => t.Version + 1), ct);
        }

        await tx.CommitAsync(ct);

        var updated = await _db.Sprints.AsNoTracking().FirstAsync(s => s.Id == id, ct);
        return Ok(ToDto(updated));
    }

    [HttpPost("projects/{projectId:guid}/sprints/assign-tasks")]
    // Gán hàng loạt công việc vào Sprint hoặc đưa về Backlog
    public async Task<ActionResult<BatchAssignResultDto>> AssignTasksBatch(
        Guid projectId, [FromBody] BatchAssignSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireAnyPermissionAsync(projectId, userId, ["sprint.assign", "task.sprint"], ct);

        var ids = request.TaskIds?.Distinct().ToList() ?? [];
        if (ids.Count == 0)
            throw ApiException.BadRequest("TASKS_REQUIRED", "Cần chọn ít nhất một công việc.");

        if (request.SprintId is not null)
        {
            var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SprintId, ct);
            if (sprint is null || sprint.ProjectId != projectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint phải thuộc cùng dự án.");
            if (sprint.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Không thể đưa công việc vào Sprint đã kết thúc.");
        }

        var matchingCount = await _db.Tasks.CountAsync(t => t.ProjectId == projectId && ids.Contains(t.Id), ct);
        if (matchingCount != ids.Count)
            throw ApiException.BadRequest("TASK_NOT_IN_PROJECT", "Có công việc không tồn tại hoặc không thuộc dự án này.");

        var now = DateTimeOffset.UtcNow;
        var updatedCount = await _db.Tasks
            .Where(t => t.ProjectId == projectId && ids.Contains(t.Id))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, request.SprintId)
                .SetProperty(t => t.UpdatedAt, now)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        return Ok(new BatchAssignResultDto(updatedCount));
    }

    [HttpPut("tasks/{id:guid}/sprint")]
    public async Task<ActionResult<TaskDto>> SetTaskSprint(Guid id, [FromBody] SetTaskSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireAnyPermissionAsync(task.ProjectId, userId, ["sprint.assign", "task.sprint"], ct);

        if (request.SprintId is not null)
        {
            var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SprintId, ct);
            if (sprint is null || sprint.ProjectId != task.ProjectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint phải thuộc cùng dự án với task.");
            if (sprint.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Không thể đưa công việc vào Sprint đã kết thúc.");
        }

        var affected = await _db.Tasks
            .Where(t => t.Id == id && t.Version == request.Version)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, request.SprintId)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        return Ok(await TasksController.LoadTaskDtoAsync(_db, id, ct));
    }

    private static SprintDto ToDto(Sprint s) => new(s.Id, s.ProjectId, s.Name, s.Goal, s.StartDate, s.EndDate, s.Status, s.CreatedAt);
}
