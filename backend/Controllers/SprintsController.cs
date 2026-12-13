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
        await _access.RequirePermissionAsync(projectId, userId, "sprint.view", ct);

        var rows = await _db.Sprints.AsNoTracking()
            .Where(s => s.ProjectId == projectId)
            .OrderByDescending(s => s.StartDate)
            .Select(s => new SprintDto(s.Id, s.ProjectId, s.Name, s.Goal, s.StartDate, s.EndDate, s.Status, s.CreatedAt,
                s.CommittedPoints, s.CompletedPoints))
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
            .Select(t => new { t.Status, t.DueAt, t.StoryPoints })
            .ToListAsync(ct);

        return Ok(new SprintSummaryDto(
            sprint.Id, sprint.ProjectId, sprint.Name, sprint.Goal, sprint.StartDate, sprint.EndDate, sprint.Status,
            tasks.Count,
            tasks.Count(t => t.Status == "done"),
            tasks.Count(t => t.Status != "done"),
            tasks.Count(t => t.Status != "done" && t.DueAt != null && t.DueAt < now),
            tasks.Sum(t => t.StoryPoints ?? 0),
            tasks.Where(t => t.Status == "done").Sum(t => t.StoryPoints ?? 0)));
    }

    [HttpGet("projects/{projectId:guid}/velocity")]
    // Velocity: điểm cam kết và điểm làm xong của các sprint đã kết thúc
    public async Task<ActionResult<IReadOnlyList<VelocityPointDto>>> Velocity(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "sprint.view", ct);

        var rows = await _db.Sprints.AsNoTracking()
            .Where(s => s.ProjectId == projectId && s.Status == "completed")
            .OrderBy(s => s.EndDate)
            .Select(s => new VelocityPointDto(s.Id, s.Name, s.EndDate, s.CommittedPoints ?? 0, s.CompletedPoints ?? 0))
            .ToListAsync(ct);
        return Ok(rows);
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
    // Sửa tên, mục tiêu, ngày của sprint chưa kết thúc
    public async Task<ActionResult<SprintDto>> Update(Guid id, [FromBody] UpdateSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.edit", ct);

        if (sprint.Status == "completed")
            throw ApiException.Conflict("SPRINT_COMPLETED", "Sprint đã kết thúc, không sửa được nữa.");

        if (request.Name is not null)
        {
            var name = request.Name.Trim();
            if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên Sprint không được để trống.");
            sprint.Name = name;
        }
        if (request.Goal is not null) sprint.Goal = request.Goal.Trim();
        if (request.StartDate is not null) sprint.StartDate = request.StartDate.Value;
        if (request.EndDate is not null) sprint.EndDate = request.EndDate.Value;
        if (sprint.EndDate < sprint.StartDate)
            throw ApiException.BadRequest("INVALID_RANGE", "Ngày kết thúc phải không trước ngày bắt đầu.");

        sprint.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Ok(ToDto(sprint));
    }

    [HttpDelete("sprints/{id:guid}")]
    // Xoá sprint chưa bắt đầu, việc trong đó quay về backlog
    public async Task<ActionResult> Delete(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.delete", ct);

        if (sprint.Status != "planned")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ xoá được Sprint chưa bắt đầu.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.Tasks.Where(t => t.SprintId == id)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, (Guid?)null)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);
        await _db.Sprints.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpPost("sprints/{id:guid}/start")]
    public async Task<ActionResult<SprintDto>> Start(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.start", ct);

        if (sprint.Status != "planned")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint ở trạng thái planned mới bắt đầu được.");

        // Điểm cam kết = tổng story point lúc bắt đầu
        var committed = await _db.Tasks.Where(t => t.SprintId == id).SumAsync(t => t.StoryPoints ?? 0, ct);

        // Chặn hai sprint chạy cùng lúc
        try
        {
            var affected = await _db.Sprints
                .Where(s => s.Id == id && s.Status == "planned")
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(s => s.Status, "active")
                    .SetProperty(s => s.CommittedPoints, committed)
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
    // Kết thúc sprint: việc chưa xong chuyển về backlog hoặc sang sprint chưa bắt đầu
    public async Task<ActionResult<SprintDto>> Complete(Guid id, [FromBody] CompleteSprintRequest? request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (sprint is null) throw ApiException.NotFound("Không tìm thấy Sprint.");
        await _access.RequirePermissionAsync(sprint.ProjectId, userId, "sprint.complete", ct);

        if (sprint.Status != "active")
            throw ApiException.Conflict("INVALID_STATUS", "Chỉ Sprint đang hoạt động mới kết thúc được.");

        var moveTo = request?.MoveToSprintId;
        if (moveTo is not null)
        {
            var target = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == moveTo, ct);
            if (target is null || target.ProjectId != sprint.ProjectId || target.Id == id)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint nhận việc phải là Sprint khác trong cùng dự án.");
            if (target.Status != "planned")
                throw ApiException.Conflict("INVALID_STATUS", "Chỉ chuyển việc sang Sprint chưa bắt đầu.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var completedPoints = await _db.Tasks
            .Where(t => t.SprintId == id && t.Status == "done")
            .SumAsync(t => t.StoryPoints ?? 0, ct);

        var affected = await _db.Sprints
            .Where(s => s.Id == id && s.Status == "active")
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(s => s.Status, "completed")
                .SetProperty(s => s.CompletedPoints, completedPoints)
                .SetProperty(s => s.UpdatedAt, DateTimeOffset.UtcNow), ct);
        if (affected == 0)
            throw ApiException.Conflict("INVALID_STATUS", "Sprint đã được kết thúc bởi người khác.");

        // Chuyển việc dở
        await _db.Tasks
            .Where(t => t.SprintId == id && t.Status != "done")
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.SprintId, moveTo)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        await tx.CommitAsync(ct);

        var updated = await _db.Sprints.AsNoTracking().FirstAsync(s => s.Id == id, ct);
        return Ok(ToDto(updated));
    }

    [HttpPut("tasks/{id:guid}/sprint")]
    public async Task<ActionResult<TaskDto>> SetTaskSprint(Guid id, [FromBody] SetTaskSprintRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireAnyPermissionAsync(task.ProjectId, userId, ct, "sprint.assign", "task.sprint");

        // Không gỡ việc khỏi sprint đã kết thúc (giữ đúng lịch sử)
        if (task.SprintId is not null && task.SprintId != request.SprintId)
        {
            var current = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == task.SprintId, ct);
            if (current?.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Việc đang nằm trong Sprint đã kết thúc.");
        }

        if (request.SprintId is not null)
        {
            var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SprintId, ct);
            if (sprint is null || sprint.ProjectId != task.ProjectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint phải thuộc cùng dự án với task.");
            if (sprint.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Sprint đã kết thúc, không thêm việc được nữa.");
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
        return Ok(TasksController.ToTaskDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    private static SprintDto ToDto(Sprint s) => new(
        s.Id, s.ProjectId, s.Name, s.Goal, s.StartDate, s.EndDate, s.Status, s.CreatedAt,
        s.CommittedPoints, s.CompletedPoints);
}
