using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api")]
public class TasksController : ControllerBase
{
    private static readonly string[] Statuses = ["todo", "doing", "review", "done"];
    private static readonly string[] Priorities = ["low", "medium", "high"];

    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public TasksController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet("projects/{projectId:guid}/tasks")]
    public async Task<ActionResult<TaskListResponse>> List(
        Guid projectId,
        [FromQuery] string? status,
        [FromQuery] Guid? assigneeId,
        [FromQuery] Guid? sprintId,
        [FromQuery] string? priority,
        [FromQuery] bool unassigned = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(projectId, userId, ct);

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Tasks.AsNoTracking().Where(t => t.ProjectId == projectId);
        if (!string.IsNullOrEmpty(status)) query = query.Where(t => t.Status == status);
        if (assigneeId is not null) query = query.Where(t => t.AssigneeId == assigneeId);
        if (sprintId is not null) query = query.Where(t => t.SprintId == sprintId);
        if (!string.IsNullOrEmpty(priority)) query = query.Where(t => t.Priority == priority);
        if (unassigned) query = query.Where(t => t.AssigneeId == null);

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderBy(t => t.Number)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(t => new TaskDto(
                t.Id, t.ProjectId, t.SprintId, t.Number, "", t.Title, t.Description,
                t.Status, t.Priority, t.AssigneeId, t.AssigneeMembership!.User!.FullName, t.CreatedBy,
                t.DueAt, t.CompletedAt, t.CreatedAt, t.UpdatedAt, t.Version))
            .ToListAsync(ct);

        var code = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == projectId).Select(p => p.Code).FirstAsync(ct);

        var items = rows.Select(t => t with { Code = $"{code}-{t.Number}" }).ToList();
        return Ok(new TaskListResponse(items, page, pageSize, total));
    }

    [HttpGet("my/tasks")]
    /// Công việc được giao cho người đang đăng nhập, trên mọi dự án họ là thành viên.
    public async Task<ActionResult<MyTaskListResponse>> MyTasks(
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query =
            from t in _db.Tasks.AsNoTracking()
            join pm in _db.ProjectMembers.AsNoTracking() on t.ProjectId equals pm.ProjectId
            join p in _db.Projects.AsNoTracking() on t.ProjectId equals p.Id
            where pm.UserId == userId && t.AssigneeId == userId
            select new { Task = t, ProjectCode = p.Code, ProjectName = p.Name };

        if (!string.IsNullOrEmpty(status)) query = query.Where(x => x.Task.Status == status);

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(x => x.Task.Status == "done")
            .ThenBy(x => x.Task.DueAt ?? DateTimeOffset.MaxValue)
            .ThenBy(x => x.Task.Number)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new ProjectTaskDto(
                new TaskDto(
                    x.Task.Id, x.Task.ProjectId, x.Task.SprintId, x.Task.Number, "",
                    x.Task.Title, x.Task.Description, x.Task.Status, x.Task.Priority,
                    x.Task.AssigneeId, "", x.Task.CreatedBy, x.Task.DueAt, x.Task.CompletedAt,
                    x.Task.CreatedAt, x.Task.UpdatedAt, x.Task.Version),
                x.ProjectCode, x.ProjectName))
            .ToListAsync(ct);

        // Tên người phụ trách và mã task cần biết mã dự án, nên gán sau khi lấy danh sách.
        var codes = await _db.Projects.AsNoTracking()
            .Where(p => rows.Select(r => r.Task.ProjectId).Contains(p.Id))
            .Select(p => new { p.Id, p.Code })
            .ToDictionaryAsync(x => x.Id, x => x.Code, ct);

        var names = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.FullName)
            .FirstAsync(ct);

        var items = rows.Select(r => r with
        {
            Task = r.Task with
            {
                Code = $"{codes.GetValueOrDefault(r.Task.ProjectId, "")}-{r.Task.Number}",
                AssigneeName = names
            }
        }).ToList();

        return Ok(new MyTaskListResponse(items, page, pageSize, total));
    }

    [HttpPost("projects/{projectId:guid}/tasks")]
    public async Task<ActionResult<TaskDto>> Create(Guid projectId, [FromBody] CreateTaskRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(projectId, userId, ct);

        var title = request.Title?.Trim() ?? string.Empty;
        if (title.Length == 0) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề task không được để trống.");

        var priority = (request.Priority ?? "medium").Trim().ToLowerInvariant();
        if (!Priorities.Contains(priority))
            throw ApiException.BadRequest("INVALID_PRIORITY", "Ưu tiên phải là low, medium hoặc high.");

        if (request.AssigneeId is not null)
            await RequireProjectMemberAsync(projectId, request.AssigneeId.Value, ct);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        // Số task lấy bằng một lệnh atomic UPDATE ... RETURNING, không dùng MAX+1.
        var number = await NextTaskNumberAsync(projectId, ct);

        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == projectId, ct);
        var task = new TaskItem
        {
            ProjectId = projectId,
            Number = number,
            Title = title,
            Description = request.Description?.Trim() ?? string.Empty,
            Priority = priority,
            Status = "todo",
            AssigneeId = request.AssigneeId,
            CreatedBy = userId,
            DueAt = request.DueAt
        };
        _db.Tasks.Add(task);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(ToDto(task, project.Code, null));
    }

    [HttpGet("tasks/{id:guid}")]
    public async Task<ActionResult<TaskDto>> Get(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking()
            .Include(t => t.AssigneeMembership).ThenInclude(m => m!.User)
            .FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(task, code, task.AssigneeMembership?.User?.FullName));
    }

    [HttpPatch("tasks/{id:guid}")]
    public async Task<ActionResult<TaskDto>> Update(Guid id, [FromBody] UpdateTaskRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        // Phân công, ưu tiên và hạn chót là việc của trưởng dự án.
        var touchesManagerFields =
            request.AssigneeId is not null || request.Priority is not null || request.DueAt is not null
            || request.ClearAssignee || request.ClearDueDate;
        if (touchesManagerFields && !isManager)
            throw ApiException.Forbidden("Chỉ trưởng dự án mới phân công, đổi ưu tiên hoặc đổi hạn chót được.");

        if (request.Title is not null)
        {
            var title = request.Title.Trim();
            if (title.Length == 0) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề task không được để trống.");
            task.Title = title;
        }
        if (request.Description is not null) task.Description = request.Description.Trim();
        if (request.Priority is not null)
        {
            var priority = request.Priority.Trim().ToLowerInvariant();
            if (!Priorities.Contains(priority))
                throw ApiException.BadRequest("INVALID_PRIORITY", "Ưu tiên phải là low, medium hoặc high.");
            task.Priority = priority;
        }

        // Gỡ người phụ trách / hạn chót cần cờ tường minh vì null không phân biệt "không gửi".
        if (request.ClearAssignee) task.AssigneeId = null;
        else if (request.AssigneeId is not null)
        {
            await RequireProjectMemberAsync(task.ProjectId, request.AssigneeId.Value, ct);
            task.AssigneeId = request.AssigneeId;
        }

        if (request.ClearDueDate) task.DueAt = null;
        else if (request.DueAt is not null) task.DueAt = request.DueAt;

        // Cập nhật có điều kiện theo version, sau đó tăng một.
        var affected = await _db.Tasks
            .Where(t => t.Id == id && t.Version == request.Version)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.Title, task.Title)
                .SetProperty(t => t.Description, task.Description)
                .SetProperty(t => t.Priority, task.Priority)
                .SetProperty(t => t.AssigneeId, task.AssigneeId)
                .SetProperty(t => t.DueAt, task.DueAt)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpPost("tasks/{id:guid}/status")]
    public async Task<ActionResult<TaskDto>> ChangeStatus(Guid id, [FromBody] ChangeTaskStatusRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        var next = request.Status?.Trim().ToLowerInvariant() ?? string.Empty;
        if (!Statuses.Contains(next))
            throw ApiException.BadRequest("INVALID_STATUS", "Trạng thái phải là todo, doing, review hoặc done.");

        var current = task.Status;
        if (current == next)
            throw ApiException.Conflict("STATUS_UNCHANGED", "Task đã ở trạng thái này.");
        if (current == "done")
            throw ApiException.Conflict("TASK_DONE", "Task đã hoàn thành, không mở lại được trong MVP.");
        if (!IsKnownTransition(current, next))
            throw ApiException.Conflict("INVALID_TRANSITION", $"Không thể chuyển từ {current} sang {next}.");
        // Nghiệm thu và trả lại là việc của trưởng dự án, thiếu quyền thì 403 chứ không phải 409.
        if (RequiresManager(current, next) && !isManager)
            throw ApiException.Forbidden("Chỉ trưởng dự án mới xác nhận hoàn thành hoặc trả lại task đã ở review.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var affected = await _db.Tasks
            .Where(t => t.Id == id && t.Version == request.Version)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.Status, next)
                .SetProperty(t => t.CompletedAt, next == "done" ? DateTimeOffset.UtcNow : (DateTimeOffset?)null)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        _db.TaskStatusHistories.Add(new TaskStatusHistory
        {
            TaskId = id,
            ChangedBy = userId,
            OldStatus = current,
            NewStatus = next
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpGet("tasks/{id:guid}/history")]
    public async Task<ActionResult<IReadOnlyList<TaskStatusHistoryDto>>> History(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        var rows = await _db.TaskStatusHistories.AsNoTracking()
            .Where(h => h.TaskId == id)
            .Include(h => h.ChangedByUser)
            .OrderByDescending(h => h.ChangedAt)
            .Select(h => new TaskStatusHistoryDto(h.Id, h.OldStatus, h.NewStatus, h.ChangedByUser!.FullName, h.ChangedAt))
            .ToListAsync(ct);
        return Ok(rows);
    }

    private async Task RequireProjectMemberAsync(Guid projectId, Guid userId, CancellationToken ct)
    {
        var isMember = await _db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);
        if (!isMember)
            throw ApiException.BadRequest("ASSIGNEE_NOT_IN_PROJECT", "Người phụ trách phải là thành viên của dự án.");
    }

    /// Cấp số task atomic: UPDATE ... RETURNING chạy trong chính transaction hiện tại.
    /// Dùng ADO.NET trực tiếp vì SqlQuery của EF Core không chạy được câu lệnh DML có RETURNING.
    private async Task<int> NextTaskNumberAsync(Guid projectId, CancellationToken ct)
    {
        var connection = _db.Database.GetDbConnection();
        await using var command = connection.CreateCommand();
        command.CommandText =
            "UPDATE projects SET next_task_number = next_task_number + 1 WHERE id = @id RETURNING next_task_number - 1";
        var id = command.CreateParameter();
        id.ParameterName = "@id";
        id.Value = projectId;
        command.Parameters.Add(id);

        var current = _db.Database.CurrentTransaction;
        if (current is not null) command.Transaction = current.GetDbTransaction();

        var result = await command.ExecuteScalarAsync(ct);
        return Convert.ToInt32(result);
    }

    /// Các cặp trạng thái được phép đi qua. Quyền manager được kiểm tra riêng.
    private static bool IsKnownTransition(string current, string next)
        => (current, next) switch
        {
            ("todo", "doing") => true,
            ("doing", "review") => true,
            ("doing", "todo") => true,
            ("review", "done") => true,
            ("review", "doing") => true,
            _ => false
        };

    /// Chuyển trạng thái chỉ trưởng dự án mới làm được.
    private static bool RequiresManager(string current, string next)
        => (current, next) is ("review", "done") or ("review", "doing");

    private static TaskDto ToDto(TaskItem task, string projectCode, string? assigneeName) => new(
        task.Id, task.ProjectId, task.SprintId, task.Number, $"{projectCode}-{task.Number}",
        task.Title, task.Description, task.Status, task.Priority, task.AssigneeId, assigneeName,
        task.CreatedBy, task.DueAt, task.CompletedAt, task.CreatedAt, task.UpdatedAt, task.Version);
}
