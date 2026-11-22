using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api/projects")]
public class ProjectsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly NotificationService _notifications;

    public ProjectsController(AppDbContext db, AccessService access, NotificationService notifications)
    {
        _db = db;
        _access = access;
        _notifications = notifications;
    }

    [HttpGet]
    // Danh sách dự án người dùng được phép truy cập, kèm số liệu công việc để dựng màn "Tổng quan".
    public async Task<ActionResult<IReadOnlyList<ProjectSummaryDto>>> List(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var now = DateTimeOffset.UtcNow;

        var rows = await (
            from pm in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on pm.ProjectId equals p.Id
            join w in _db.Workspaces.AsNoTracking() on p.WorkspaceId equals w.Id
            where pm.UserId == userId
            select new
            {
                p.Id,
                p.WorkspaceId,
                WorkspaceName = w.Name,
                p.Code,
                p.Name,
                p.Description,
                Role = pm.Role,
                TotalTasks = _db.Tasks.Count(t => t.ProjectId == p.Id),
                DoneTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status == "done"),
                OverdueTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status != "done" && t.DueAt != null && t.DueAt < now),
                MyTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.AssigneeId == userId && t.Status != "done")
            })
            .OrderBy(x => x.Name)
            .ToListAsync(ct);

        var items = rows.Select(x => new ProjectSummaryDto(
            x.Id, x.WorkspaceId, x.WorkspaceName, x.Code, x.Name, x.Description, x.Role,
            x.TotalTasks, x.DoneTasks, x.OverdueTasks, x.MyTasks)).ToList();
        return Ok(items);
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProjectDto>> Get(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var member = await _access.RequireProjectMemberAsync(id, userId, ct);
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        return Ok(new ProjectDto(project.Id, project.WorkspaceId, project.Code, project.Name, project.Description, member.Role, project.CreatedAt));
    }

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<ProjectDto>> Update(Guid id, [FromBody] UpdateProjectRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectManagerAsync(id, userId, ct);

        var project = await _db.Projects.FirstAsync(p => p.Id == id, ct);
        if (request.Name is not null)
        {
            var name = request.Name.Trim();
            if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên dự án không được để trống.");
            project.Name = name;
        }
        if (request.Description is not null) project.Description = request.Description.Trim();
        project.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new ProjectDto(project.Id, project.WorkspaceId, project.Code, project.Name, project.Description, "manager", project.CreatedAt));
    }

    [HttpGet("{id:guid}/members")]
    public async Task<ActionResult<IReadOnlyList<ProjectMemberDto>>> Members(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(id, userId, ct);

        var rows = await _db.ProjectMembers
            .Where(m => m.ProjectId == id)
            .Include(m => m.User)
            .OrderBy(m => m.Role).ThenBy(m => m.User!.FullName)
            .Select(m => new ProjectMemberDto(m.UserId, m.User!.FullName, m.User.Email, m.Role))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("{id:guid}/members")]
    public async Task<ActionResult<ProjectMemberDto>> AddMember(Guid id, [FromBody] AddProjectMemberRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectManagerAsync(id, userId, ct);

        var role = request.Role?.Trim().ToLowerInvariant() ?? string.Empty;
        if (role is not ("manager" or "member"))
            throw ApiException.BadRequest("INVALID_ROLE", "Vai trò phải là manager hoặc member.");

        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        // Chỉ thêm người đã thuộc workspace của dự án.
        var inWorkspace = await _db.WorkspaceMembers
            .AnyAsync(m => m.WorkspaceId == project.WorkspaceId && m.UserId == request.UserId, ct);
        if (!inWorkspace)
            throw ApiException.BadRequest("NOT_IN_WORKSPACE", "Người dùng chưa thuộc không gian làm việc của dự án.");

        var exists = await _db.ProjectMembers.AnyAsync(m => m.ProjectId == id && m.UserId == request.UserId, ct);
        if (exists) throw ApiException.Conflict("ALREADY_MEMBER", "Người dùng đã là thành viên của dự án.");

        var target = await _db.Users.AsNoTracking().FirstAsync(u => u.Id == request.UserId, ct);
        _db.ProjectMembers.Add(new ProjectMember
        {
            ProjectId = id,
            WorkspaceId = project.WorkspaceId,
            UserId = request.UserId,
            Role = role
        });
        await _db.SaveChangesAsync(ct);

        return Ok(new ProjectMemberDto(target.Id, target.FullName, target.Email, role));
    }

    [HttpDelete("{id:guid}/members/{userId:guid}")]
    // Gỡ thành viên khỏi dự án. Người bị gỡ mất quyền truy cập ngay ở request kế tiếp.
    public async Task<ActionResult> RemoveMember(Guid id, Guid userId, CancellationToken ct)
    {
        var currentUserId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectManagerAsync(id, currentUserId, ct);

        var membership = await _db.ProjectMembers
            .FirstOrDefaultAsync(m => m.ProjectId == id && m.UserId == userId, ct);
        if (membership is null)
            throw ApiException.NotFound("Người dùng này không phải thành viên của dự án.");

        // Không cho trưởng dự án tự gỡ mình khi đó là trưởng duy nhất,
        // nếu không dự án sẽ không còn ai quản lý được.
        if (membership.Role == "manager")
        {
            var otherManagers = await _db.ProjectMembers
                .AnyAsync(m => m.ProjectId == id && m.Role == "manager" && m.UserId != userId, ct);
            if (!otherManagers)
                throw ApiException.Conflict("LAST_MANAGER", "Dự án phải còn ít nhất một trưởng dự án.");
        }

        // Công việc đang giao cho người bị gỡ phải được trả về trạng thái "chưa giao"
        // trước khi xoá thành viên, vì khóa ngoại (project_id, assignee_id) tham chiếu tới
        // bảng thành viên dự án. Công việc vẫn giữ nguyên trong dự án.
        var affectedTasks = await _db.Tasks
            .Where(t => t.ProjectId == id && t.AssigneeId == userId)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.AssigneeId, (Guid?)null)
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), ct);

        _db.ProjectMembers.Remove(membership);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPatch("{id:guid}/members/{userId:guid}/role")]
    // Đổi vai trò của một thành viên. Khi nâng lên manager,
    public async Task<ActionResult<ProjectMemberDto>> ChangeRole(
        Guid id, Guid userId, [FromBody] ChangeProjectRoleRequest request, CancellationToken ct)
    {
        var currentUserId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(id, currentUserId, "member.changeRole", ct);

        var role = request.Role?.Trim().ToLowerInvariant() ?? string.Empty;
        if (role is not ("manager" or "member"))
            throw ApiException.BadRequest("INVALID_ROLE", "Vai trò phải là manager hoặc member.");

        var membership = await _db.ProjectMembers
            .FirstOrDefaultAsync(m => m.ProjectId == id && m.UserId == userId, ct);
        if (membership is null)
            throw ApiException.NotFound("Người dùng này không phải thành viên của dự án.");

        if (membership.Role == role) return Ok(ToMemberDto(membership));

        // Không cho bỏ vai trò trưởng của người duy nhất còn giữ vai trò này.
        if (membership.Role == "manager")
        {
            var otherManagers = await _db.ProjectMembers
                .AnyAsync(m => m.ProjectId == id && m.Role == "manager" && m.UserId != userId, ct);
            if (!otherManagers)
                throw ApiException.Conflict("LAST_MANAGER", "Dự án phải còn ít nhất một trưởng dự án.");
        }

        membership.Role = role;
        await _db.SaveChangesAsync(ct);

        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        await _notifications.CreateAsync(
            userId, "roleChanged",
            $"Vai trò của bạn trong {project.Name} đã đổi",
            role == "manager"
                ? $"Bạn được bổ nhiệm làm trưởng dự án “{project.Name}”."
                : $"Bạn được chuyển thành thành viên của dự án “{project.Name}”.",
            "project", project.Id, project.Id, currentUserId);
        await _db.SaveChangesAsync(ct);

        return Ok(ToMemberDto(membership));
    }

    [HttpPost("{id:guid}/transfer")]
    // Chuyển dự án sang không gian làm việc khác. Thành viên của dự án phải là thành viên của không gian đích,
    public async Task<ActionResult<ProjectDto>> Transfer(
        Guid id, [FromBody] TransferProjectRequest request, CancellationToken ct)
    {
        var currentUserId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(id, currentUserId, "workspace.moveProject", ct);

        var targetWorkspaceId = request.WorkspaceId;
        var project = await _db.Projects.FirstAsync(p => p.Id == id, ct);
        if (project.WorkspaceId == targetWorkspaceId)
            throw ApiException.BadRequest("SAME_WORKSPACE", "Dự án đã nằm trong không gian làm việc này.");

        // Người chuyển dự án phải là chủ sở hữu của không gian đích để quản lý được.
        await _access.RequireWorkspaceOwnerAsync(targetWorkspaceId, currentUserId, ct);

        var targetCode = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (!System.Text.RegularExpressions.Regex.IsMatch(targetCode, "^[A-Z][A-Z0-9]{1,9}$"))
            throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");

        var duplicated = await _db.Projects.AnyAsync(p => p.WorkspaceId == targetWorkspaceId && p.Code == targetCode, ct);
        if (duplicated) throw ApiException.Conflict("CODE_TAKEN", "Mã dự án đã tồn tại trong không gian đích.");

        var sourceWorkspaceId = project.WorkspaceId;
        var members = await _db.ProjectMembers.Where(m => m.ProjectId == id).ToListAsync(ct);

        // Thành viên không thuộc không gian đích sẽ không còn hợp lệ trong dự án.
        var targetMembers = await _db.WorkspaceMembers
            .Where(m => m.WorkspaceId == targetWorkspaceId)
            .Select(m => m.UserId)
            .ToListAsync(ct);

        // Chuyển dự án đổi đồng thời projects.workspace_id và project_members.workspace_id,
        // nên hai khoá ngoại composite của project_members phải được hoãn kiểm tra tới cuối.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {DeferrableConstraints.ProjectMembersConstraints} DEFERRED", ct);

        var removed = members
            .Where(m => !targetMembers.Contains(m.UserId))
            .Select(m => m.UserId)
            .ToList();

        if (removed.Count > 0)
        {
            await _db.Tasks
                .Where(t => t.ProjectId == id && removed.Contains(t.AssigneeId!.Value))
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(t => t.AssigneeId, (Guid?)null)
                    .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                    .SetProperty(t => t.Version, t => t.Version + 1), ct);
            await _db.ProjectMembers
                .Where(m => m.ProjectId == id && removed.Contains(m.UserId))
                .ExecuteDeleteAsync(ct);
        }

        // Đổi không gian của dự án bằng SQL trực tiếp: projects.workspace_id nằm trong
        // khoá phụ (ux_projects_id_workspace_id) nên EF không cho sửa qua thuộc tính.
        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE projects
               SET workspace_id = {targetWorkspaceId}, code = {targetCode}, updated_at = {DateTimeOffset.UtcNow}
             WHERE id = {id}
            """, ct);

        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE project_members
               SET workspace_id = {targetWorkspaceId}
             WHERE project_id = {id}
            """, ct);

        var projectName = project.Name;

        // Thông báo cho người bị gỡ khỏi dự án.
        var targetName = await _db.Workspaces.AsNoTracking()
            .Where(w => w.Id == targetWorkspaceId).Select(w => w.Name).FirstAsync(ct);
        foreach (var userId in removed)
        {
            await _notifications.CreateAsync(
                userId, "projectTransfer",
                $"Bạn không còn thuộc dự án {projectName}",
                $"Dự án “{projectName}” đã được chuyển sang không gian làm việc “{targetName}”. Bạn không thuộc không gian đó nên không còn là thành viên của dự án.",
                "project", id, id, currentUserId);
        }
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var moved = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        return Ok(new ProjectDto(moved.Id, moved.WorkspaceId, moved.Code, moved.Name, moved.Description, "manager", moved.CreatedAt));
    }

    [HttpDelete("{id:guid}")]
    // Xoá dự án cùng toàn bộ công việc, sprint và lịch sử của dự án.
    public async Task<ActionResult> Delete(
        Guid id, [FromBody] DeleteProjectRequest request, [FromServices] FileStorageService storage, CancellationToken ct)
    {
        var currentUserId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(id, currentUserId, "project.delete", ct);

        var confirm = (request.ConfirmCode ?? string.Empty).Trim();
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        if (!string.Equals(confirm, project.Code, StringComparison.OrdinalIgnoreCase))
            throw ApiException.BadRequest("INVALID_CONFIRM", "Mã xác nhận không đúng. Nhập chính xác mã dự án để xoá.");

        // Dữ liệu phụ thuộc phải xoá trước theo thứ tự khoá ngoại. Gói trong transaction để
        // không bao giờ còn dự án "xoá dở" nếu một bước lỗi.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.TaskAttachments.Where(a => a.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ReminderDeliveries.Where(d => _db.Tasks.Any(t => t.Id == d.TaskId && t.ProjectId == id)).ExecuteDeleteAsync(ct);
        await _db.TaskStatusHistories.Where(h => h.Task!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.TaskCommits.Where(c => c.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.TaskReminders.Where(r => r.Task!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Notifications.Where(n => n.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectInvitations.Where(i => i.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectPermissions.Where(p => p.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubCommits.Where(c => c.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubPushes.Where(p => p.Delivery!.Repository!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubDeliveries.Where(d => d.Repository!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubRepositories.Where(r => r.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Tasks.Where(t => t.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Sprints.Where(s => s.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectMembers.Where(m => m.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Projects.Where(p => p.Id == id).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);

        // Dọn tệp minh chứng trên đĩa sau khi dữ liệu đã xoá xong.
        storage.DeleteFolder(FileStorageService.ProjectFolder(id));
        return NoContent();
    }

    private static ProjectMemberDto ToMemberDto(ProjectMember membership) => new(
        membership.UserId, membership.User?.FullName ?? string.Empty, membership.User?.Email ?? string.Empty, membership.Role);
}
