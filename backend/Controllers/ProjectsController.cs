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

    public ProjectsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    /// Danh sách dự án người dùng được phép truy cập, kèm số liệu công việc để dựng màn "Tổng quan".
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
    /// Gỡ thành viên khỏi dự án. Người bị gỡ mất quyền truy cập ngay ở request kế tiếp.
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
}
