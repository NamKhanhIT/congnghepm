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
    private static readonly string[] ItemTypes = ["story", "task", "bug"];
    private static readonly int[] StoryPointValues = [0, 1, 2, 3, 5, 8, 13, 21];

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly NotificationService _notifications;

    public TasksController(AppDbContext db, AccessService access, NotificationService notifications)
    {
        _db = db;
        _access = access;
        _notifications = notifications;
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
        // Bảng Kanban cần lấy đủ việc của dự án nên cho tối đa 500
        pageSize = Math.Clamp(pageSize, 1, 500);

        var query = _db.Tasks.AsNoTracking().Where(t => t.ProjectId == projectId);
        if (!string.IsNullOrEmpty(status)) query = query.Where(t => t.Status == status);
        if (assigneeId is not null) query = query.Where(t => t.AssigneeId == assigneeId);
        if (sprintId is not null) query = query.Where(t => t.SprintId == sprintId);
        if (!string.IsNullOrEmpty(priority)) query = query.Where(t => t.Priority == priority);
        if (unassigned) query = query.Where(t => t.AssigneeId == null);

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderBy(t => t.BacklogRank ?? t.Number)
            .ThenBy(t => t.Number)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(t => new TaskDto(
                t.Id, t.ProjectId, t.SprintId, t.Number, "", t.Title, t.Description,
                t.Status, t.Priority, t.AssigneeId, t.AssigneeMembership!.User!.FullName, t.CreatedBy,
                t.DueAt, t.CompletedAt, t.CreatedAt, t.UpdatedAt, t.Version,
                t.StoryPoints, t.ItemType, t.BacklogRank))
            .ToListAsync(ct);

        var code = await _db.Projects.AsNoTracking()
            .Where(p => p.Id == projectId).Select(p => p.Code).FirstAsync(ct);

        var items = rows.Select(t => t with { Code = $"{code}-{t.Number}" }).ToList();
        return Ok(new TaskListResponse(items, page, pageSize, total));
    }

    [HttpGet("my/tasks")]
    // Việc của tôi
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
            // Việc chưa xong lên trước, việc đã xong xuống cuối
            .OrderBy(x => x.Task.Status == "done")
            .ThenBy(x => x.Task.DueAt ?? DateTimeOffset.MaxValue)
            .ThenBy(x => x.Task.Number)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new ProjectTaskDto(
                new TaskDto(
                    x.Task.Id, x.Task.ProjectId, x.Task.SprintId, x.Task.Number, "",
                    x.Task.Title, x.Task.Description, x.Task.Status, x.Task.Priority,
                    x.Task.AssigneeId, "", x.Task.CreatedBy, x.Task.DueAt, x.Task.CompletedAt,
                    x.Task.CreatedAt, x.Task.UpdatedAt, x.Task.Version,
                    x.Task.StoryPoints, x.Task.ItemType, x.Task.BacklogRank),
                x.ProjectCode, x.ProjectName))
            .ToListAsync(ct);

        // Gán tên người phụ trách và mã task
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
        var member = await _access.RequirePermissionAsync(projectId, userId, "task.create", ct);
        var isManager = member.Role == "manager";

        var title = request.Title?.Trim() ?? string.Empty;
        if (title.Length == 0) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề task không được để trống.");

        var priority = (request.Priority ?? "medium").Trim().ToLowerInvariant();
        if (!Priorities.Contains(priority))
            throw ApiException.BadRequest("INVALID_PRIORITY", "Ưu tiên phải là low, medium hoặc high.");

        // Người được giao phải là thành viên dự án
        if (request.AssigneeId is not null)
            await RequireProjectMemberAsync(projectId, request.AssigneeId.Value, ct);

        // Kiểm tra quyền phân công, ưu tiên, hạn chót
        if (request.AssigneeId is not null && !await _access.HasPermissionAsync(projectId, userId, member.Role, "task.assign", ct))
            throw ApiException.Forbidden("Bạn không có quyền phân công công việc.");
        // Ưu tiên mặc định không cần quyền
        if (priority != "medium" && !await _access.HasPermissionAsync(projectId, userId, member.Role, "task.priority", ct))
            throw ApiException.Forbidden("Bạn không có quyền đặt ưu tiên cho công việc.");
        if (request.DueAt is not null && !await _access.HasPermissionAsync(projectId, userId, member.Role, "task.priority", ct))
            throw ApiException.Forbidden("Bạn không có quyền đặt hạn chót cho công việc.");

        var itemType = request.ItemType is null ? "task"
            : NormalizeItemType(request.ItemType)
              ?? throw ApiException.BadRequest("INVALID_ITEM_TYPE", "Loại công việc phải là story, task hoặc bug.");
        ValidateStoryPoints(request.StoryPoints);

        // Tạo thẳng vào sprint thì cần quyền gán sprint và sprint chưa kết thúc
        if (request.SprintId is not null)
        {
            if (!await _access.HasPermissionAsync(projectId, userId, member.Role, "sprint.assign", ct)
                && !await _access.HasPermissionAsync(projectId, userId, member.Role, "task.sprint", ct))
                throw ApiException.Forbidden("Bạn không có quyền đưa công việc vào Sprint.");
            var sprint = await _db.Sprints.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SprintId, ct);
            if (sprint is null || sprint.ProjectId != projectId)
                throw ApiException.BadRequest("SPRINT_NOT_IN_PROJECT", "Sprint phải thuộc cùng dự án với task.");
            if (sprint.Status == "completed")
                throw ApiException.Conflict("SPRINT_COMPLETED", "Sprint đã kết thúc, không thêm việc được nữa.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        // Cấp số task
        var number = await NextTaskNumberAsync(projectId, ct);

        // Việc mới nằm cuối backlog
        var maxRank = await _db.Tasks.Where(t => t.ProjectId == projectId).MaxAsync(t => (int?)(t.BacklogRank ?? t.Number), ct) ?? 0;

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
            DueAt = request.DueAt?.ToUniversalTime(),
            StoryPoints = request.StoryPoints,
            ItemType = itemType,
            BacklogRank = maxRank + 1,
            SprintId = request.SprintId
        };
        _db.Tasks.Add(task);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        // Thông báo cho người được giao
        if (request.AssigneeId is not null)
        {
            await _notifications.CreateAsync(
                request.AssigneeId.Value,
                "taskAssigned",
                $"Công việc mới: {title}",
                $"Bạn được giao công việc “{title}” trong dự án {project.Name} (mã {project.Code}-{number}).",
                "task",
                task.Id,
                projectId,
                userId);
            await _db.SaveChangesAsync(ct);
        }

        // Trả kèm tên người phụ trách
        var assigneeName = request.AssigneeId is null ? null
            : await _db.Users.AsNoTracking().Where(u => u.Id == request.AssigneeId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        return Ok(ToDto(task, project.Code, assigneeName));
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
        // Đọc không theo dõi để lần SaveChanges sau (thông báo) không ghi đè task bỏ qua version
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);

        // Sửa nội dung: có quyền sửa mọi việc, hoặc là việc của mình và có quyền sửa
        var touchesContent = request.Title is not null || request.Description is not null
            || request.StoryPoints is not null || request.ClearStoryPoints || request.ItemType is not null;
        if (touchesContent)
        {
            var canEditAny = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.editAll", ct);
            var isOwn = task.CreatedBy == userId || task.AssigneeId == userId;
            var canEdit = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.edit", ct);
            if (!canEditAny && !(isOwn && canEdit))
                throw ApiException.Forbidden("Bạn không có quyền sửa công việc này.");
        }

        // Kiểm tra quyền phân công, ưu tiên, hạn chót
        var touchesManagerFields =
            request.AssigneeId is not null || request.Priority is not null || request.DueAt is not null
            || request.ClearAssignee || request.ClearDueDate;
        if (touchesManagerFields)
        {
            if (request.AssigneeId is not null || request.ClearAssignee)
                await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.assign", ct);
            if (request.Priority is not null || request.DueAt is not null || request.ClearDueDate)
                await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.priority", ct);
        }

        var previousAssignee = task.AssigneeId;

        if (request.Title is not null)
        {
            var title = request.Title.Trim();
            if (title.Length == 0) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề task không được để trống.");
            task.Title = title;
        }
        if (request.Description is not null) task.Description = request.Description.Trim();
        if (request.ItemType is not null)
            task.ItemType = NormalizeItemType(request.ItemType)
                ?? throw ApiException.BadRequest("INVALID_ITEM_TYPE", "Loại công việc phải là story, task hoặc bug.");
        if (request.ClearStoryPoints) task.StoryPoints = null;
        else if (request.StoryPoints is not null)
        {
            ValidateStoryPoints(request.StoryPoints);
            task.StoryPoints = request.StoryPoints;
        }
        if (request.Priority is not null)
        {
            var priority = request.Priority.Trim().ToLowerInvariant();
            if (!Priorities.Contains(priority))
                throw ApiException.BadRequest("INVALID_PRIORITY", "Ưu tiên phải là low, medium hoặc high.");
            task.Priority = priority;
        }

        // Gỡ người phụ trách / hạn chót
        if (request.ClearAssignee) task.AssigneeId = null;
        else if (request.AssigneeId is not null)
        {
            await RequireProjectMemberAsync(task.ProjectId, request.AssigneeId.Value, ct);
            task.AssigneeId = request.AssigneeId;
        }

        if (request.ClearDueDate) task.DueAt = null;
        else if (request.DueAt is not null) task.DueAt = request.DueAt.Value.ToUniversalTime();

        // Cập nhật theo version
        var affected = await _db.Tasks
            .Where(t => t.Id == id && t.Version == request.Version)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.Title, task.Title)
                .SetProperty(t => t.Description, task.Description)
                .SetProperty(t => t.Priority, task.Priority)
                .SetProperty(t => t.AssigneeId, task.AssigneeId)
                .SetProperty(t => t.DueAt, task.DueAt)
                .SetProperty(t => t.StoryPoints, task.StoryPoints)
                .SetProperty(t => t.ItemType, task.ItemType)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        // Thông báo khi đổi người phụ trách
        if (task.AssigneeId != previousAssignee)
        {
            if (previousAssignee is not null)
            {
                await _notifications.CreateAsync(
                    previousAssignee.Value, "taskUnassigned",
                    $"Bạn không còn phụ trách: {task.Title}",
                    $"Công việc “{task.Title}” đã được giao cho người khác.",
                    "task", task.Id, task.ProjectId, userId);
            }
            if (task.AssigneeId is not null)
            {
                await _notifications.CreateAsync(
                    task.AssigneeId.Value, "taskAssigned",
                    $"Công việc được giao: {task.Title}",
                    $"Bạn được giao công việc “{task.Title}”.",
                    "task", task.Id, task.ProjectId, userId);
            }
            await _db.SaveChangesAsync(ct);
        }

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

        // Kiểm tra quyền đổi trạng thái
        await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.changeStatus", ct);

        // Việc đã giao cho người khác thì chỉ người phụ trách, người sửa được mọi việc
        // hoặc người duyệt (ở bước duyệt) mới được kéo
        if (task.AssigneeId is not null && task.AssigneeId != userId
            && !await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.editAll", ct)
            && !(RequiresManager(current, next)
                 && await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.approve", ct)))
            throw ApiException.Forbidden("Chỉ người phụ trách mới đổi được trạng thái công việc này.");

        // Kiểm tra quyền duyệt
        if (RequiresManager(current, next) && !await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.approve", ct))
            throw ApiException.Forbidden("Bạn không có quyền xác nhận hoàn thành hoặc trả lại công việc đang chờ duyệt.");

        // Kiểm tra minh chứng
        if (next == "review")
        {
            if (!await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "attachment.upload", ct))
                throw ApiException.Forbidden("Bạn không có quyền đính kèm minh chứng cho công việc này.");

            var evidenceCount = await _db.TaskAttachments.CountAsync(a => a.TaskId == id, ct);
            if (evidenceCount == 0)
                throw ApiException.BadRequest(
                    "EVIDENCE_REQUIRED",
                    "Cần đính kèm ít nhất một minh chứng (ảnh hoặc tệp) trước khi chuyển sang chờ duyệt.");
        }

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

        // Thông báo đổi trạng thái
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == task.ProjectId, ct);
        var code = $"{project.Code}-{task.Number}";
        var statusLabel = StatusLabel(next);

        var recipients = new List<Guid>();
        if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
        if (task.CreatedBy != userId) recipients.Add(task.CreatedBy);

        await _notifications.CreateManyAsync(
            recipients.Distinct(),
            "taskStatus",
            $"{code} · {statusLabel}",
            $"Công việc “{task.Title}” chuyển từ {StatusLabel(current)} sang {statusLabel}.",
            "task", task.Id, task.ProjectId, userId);
        await _db.SaveChangesAsync(ct);

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpDelete("tasks/{id:guid}")]
    // Xoá công việc (xoá luôn lịch sử, nhắc việc, minh chứng của việc đó)
    public async Task<ActionResult> Delete(Guid id, [FromServices] FileStorageService storage, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy task.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "task.delete", ct);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.TaskStatusHistories.Where(h => h.TaskId == id).ExecuteDeleteAsync(ct);
        await _db.TaskCommits.Where(c => c.TaskId == id).ExecuteDeleteAsync(ct);
        await _db.ReminderDeliveries.Where(d => d.TaskId == id).ExecuteDeleteAsync(ct);
        await _db.TaskReminders.Where(r => r.TaskId == id).ExecuteDeleteAsync(ct);
        await _db.TaskAttachments.Where(a => a.TaskId == id).ExecuteDeleteAsync(ct);
        await _db.Notifications.Where(n => n.TargetKind == "task" && n.TargetId == id).ExecuteDeleteAsync(ct);
        await _db.Tasks.Where(t => t.Id == id).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);

        // Xoá thư mục minh chứng sau khi DB đã xoá xong
        storage.DeleteFolder(FileStorageService.TaskFolder(task.ProjectId, id));
        return NoContent();
    }

    [HttpPut("projects/{projectId:guid}/backlog/order")]
    // Sắp lại thứ tự backlog theo danh sách id gửi lên
    public async Task<ActionResult> ReorderBacklog(Guid projectId, [FromBody] ReorderBacklogRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireAnyPermissionAsync(projectId, userId, ct, "task.priority", "sprint.assign", "task.sprint");

        var ids = request.TaskIds?.Distinct().ToList() ?? [];
        if (ids.Count == 0) return NoContent();

        var found = await _db.Tasks.Where(t => t.ProjectId == projectId && ids.Contains(t.Id)).CountAsync(ct);
        if (found != ids.Count)
            throw ApiException.BadRequest("TASK_NOT_IN_PROJECT", "Có công việc không thuộc dự án này.");

        // Giữ các việc được sắp ở đúng các vị trí cũ của chúng, chỉ đổi thứ tự bên trong
        var ranks = await _db.Tasks.Where(t => ids.Contains(t.Id))
            .Select(t => t.BacklogRank ?? t.Number)
            .OrderBy(r => r)
            .ToListAsync(ct);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        for (var i = 0; i < ids.Count; i++)
        {
            var taskId = ids[i];
            var rank = ranks[i];
            await _db.Tasks.Where(t => t.Id == taskId)
                .ExecuteUpdateAsync(setters => setters.SetProperty(t => t.BacklogRank, rank), ct);
        }
        await tx.CommitAsync(ct);
        return NoContent();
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

    // Kiểm tra quyền
    private async Task RequirePermissionAsync(Guid projectId, Guid userId, string role, string permission, CancellationToken ct)
    {
        if (!await _access.HasPermissionAsync(projectId, userId, role, permission, ct))
            throw ApiException.Forbidden($"Bạn không có quyền “{permission}” trong dự án này.");
    }

    private static string? NormalizeItemType(string? value)
    {
        if (value is null) return null;
        var type = value.Trim().ToLowerInvariant();
        return ItemTypes.Contains(type) ? type : null;
    }

    private static void ValidateStoryPoints(int? points)
    {
        if (points is not null && !StoryPointValues.Contains(points.Value))
            throw ApiException.BadRequest("INVALID_STORY_POINTS", "Story point phải là 0, 1, 2, 3, 5, 8, 13 hoặc 21.");
    }

    private static string StatusLabel(string status) => status switch
    {
        "todo" => "Chưa làm",
        "doing" => "Đang làm",
        "review" => "Chờ duyệt",
        "done" => "Hoàn thành",
        _ => status
    };

    // Cấp số task tăng dần
    private async Task<int> NextTaskNumberAsync(Guid projectId, CancellationToken ct)
    {
        var connection = _db.Database.GetDbConnection();
        await using var command = connection.CreateCommand();
        // Lấy số lớn hơn cả bộ đếm lẫn số lớn nhất đang có (phòng khi dữ liệu mẫu lệch bộ đếm)
        command.CommandText =
            "UPDATE projects SET next_task_number = GREATEST(next_task_number, " +
            "(SELECT COALESCE(MAX(number), 0) + 1 FROM tasks WHERE project_id = @id)) + 1 " +
            "WHERE id = @id RETURNING next_task_number - 1";
        var id = command.CreateParameter();
        id.ParameterName = "@id";
        id.Value = projectId;
        command.Parameters.Add(id);

        var current = _db.Database.CurrentTransaction;
        if (current is not null) command.Transaction = current.GetDbTransaction();

        var result = await command.ExecuteScalarAsync(ct);
        return Convert.ToInt32(result);
    }

    // Các bước chuyển trạng thái hợp lệ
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

    // Bước chỉ trưởng dự án làm được
    private static bool RequiresManager(string current, string next)
        => (current, next) is ("review", "done") or ("review", "doing");

    private static TaskDto ToDto(TaskItem task, string projectCode, string? assigneeName) => new(
        task.Id, task.ProjectId, task.SprintId, task.Number, $"{projectCode}-{task.Number}",
        task.Title, task.Description, task.Status, task.Priority, task.AssigneeId, assigneeName,
        task.CreatedBy, task.DueAt, task.CompletedAt, task.CreatedAt, task.UpdatedAt, task.Version,
        task.StoryPoints, task.ItemType, task.BacklogRank);

    // Dùng chung cho SprintsController
    internal static TaskDto ToTaskDto(TaskItem task, string projectCode, string? assigneeName)
        => ToDto(task, projectCode, assigneeName);
}
