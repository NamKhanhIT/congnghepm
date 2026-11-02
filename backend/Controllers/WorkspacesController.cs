using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api/workspaces")]
public class WorkspacesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public WorkspacesController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<WorkspaceDto>>> List(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var rows = await _db.WorkspaceMembers
            .Where(m => m.UserId == userId)
            .Include(m => m.Workspace)
            .OrderBy(m => m.Workspace!.Name)
            .Select(m => new WorkspaceDto(
                m.Workspace!.Id, m.Workspace.Name, m.Role, m.Workspace.CreatedAt))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost]
    public async Task<ActionResult<WorkspaceDto>> Create([FromBody] CreateWorkspaceRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên không gian làm việc không được để trống.");

        var workspace = new Workspace { Name = name, CreatedBy = userId };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(ct);

        _db.WorkspaceMembers.Add(new WorkspaceMember
        {
            WorkspaceId = workspace.Id,
            UserId = userId,
            Role = "owner"
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new WorkspaceDto(workspace.Id, workspace.Name, "owner", workspace.CreatedAt));
    }

    [HttpPost("with-projects")]
    /// Tạo không gian làm việc mới kèm các dự án có sẵn được chọn.
    /// Dự án được thêm vào sẽ chuyển sang không gian mới, người tạo là trưởng dự án.
    public async Task<ActionResult<CreateWorkspaceWithProjectsResponse>> CreateWithProjects(
        [FromBody] CreateWorkspaceWithProjectsRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên không gian làm việc không được để trống.");

        var projectIds = (request.ProjectIds ?? []).Distinct().ToList();

        // Chỉ được thêm dự án mà người tạo đang là trưởng — tránh chiếm dự án của người khác.
        var ownedProjects = await _db.ProjectMembers
            .Where(m => m.UserId == userId && m.Role == "manager" && projectIds.Contains(m.ProjectId))
            .Select(m => new { m.ProjectId, m.Project!.Code, m.Project.Name })
            .ToListAsync(ct);

        if (ownedProjects.Count != projectIds.Count)
            throw ApiException.BadRequest("PROJECT_NOT_OWNED", "Chỉ thêm được dự án mà bạn đang là trưởng dự án.");

        // Mã dự án phải khác nhau trong phạm vi không gian mới.
        var codes = request.Codes is null
            ? new Dictionary<Guid, string>()
            : request.Codes.ToDictionary(c => c.Key, c => c.Value.Trim().ToUpperInvariant());
        if (codes.Count != projectIds.Count)
            throw ApiException.BadRequest("MISSING_CODE", "Mỗi dự án cần một mã riêng trong không gian mới.");
        foreach (var code in codes.Values)
        {
            if (!System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z][A-Z0-9]{1,9}$"))
                throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");
        }

        var workspace = new Workspace { Name = name, CreatedBy = userId };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        // Chuyển dự án đổi đồng thời projects.workspace_id và project_members.workspace_id,
        // nên hai khoá ngoại composite của project_members phải được hoãn kiểm tra tới cuối.
        await _db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {DeferrableConstraints.ProjectMembersConstraints} DEFERRED", ct);
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(ct);

        _db.WorkspaceMembers.Add(new WorkspaceMember
        {
            WorkspaceId = workspace.Id,
            UserId = userId,
            Role = "owner"
        });
        await _db.SaveChangesAsync(ct);

        var projects = await _db.Projects.Where(p => projectIds.Contains(p.Id)).ToListAsync(ct);

        // Mọi thành viên của dự án chuyển sang cũng phải là thành viên của không gian mới,
        // vì project_members tham chiếu workspace_members(workspace_id, user_id).
        var memberUserIds = await _db.ProjectMembers
            .Where(m => projectIds.Contains(m.ProjectId))
            .Select(m => m.UserId)
            .Distinct()
            .ToListAsync(ct);

        foreach (var memberUserId in memberUserIds)
        {
            var already = await _db.WorkspaceMembers
                .AnyAsync(m => m.WorkspaceId == workspace.Id && m.UserId == memberUserId, ct);
            if (already) continue;

            var role = await _db.ProjectMembers
                .AnyAsync(m => projectIds.Contains(m.ProjectId) && m.UserId == memberUserId && m.Role == "manager", ct)
                ? "owner"
                : "member";
            _db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = workspace.Id,
                UserId = memberUserId,
                Role = role
            });
        }
        await _db.SaveChangesAsync(ct);

        // Đổi không gian của dự án bằng SQL trực tiếp: projects.workspace_id nằm trong
        // khoá phụ (ux_projects_id_workspace_id) nên EF không cho sửa qua thuộc tính.
        // project_members.workspace_id cũng được đổi theo trong cùng transaction.
        foreach (var project in projects)
        {
            var newCode = codes.TryGetValue(project.Id, out var code) && code.Length > 0
                ? code
                : project.Code;

            await _db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE projects
                   SET workspace_id = {workspace.Id}, code = {newCode}, updated_at = {DateTimeOffset.UtcNow}
                 WHERE id = {project.Id}
                """, ct);

            await _db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE project_members
                   SET workspace_id = {workspace.Id}
                 WHERE project_id = {project.Id}
                """, ct);
        }

        var movedProjects = await _db.Projects.AsNoTracking()
            .Where(p => projectIds.Contains(p.Id))
            .ToListAsync(ct);
        await tx.CommitAsync(ct);

        var items = movedProjects.Select(p => new ProjectDto(
            p.Id, workspace.Id, p.Code, p.Name, p.Description, "manager", p.CreatedAt)).ToList();

        return Ok(new CreateWorkspaceWithProjectsResponse(
            new WorkspaceDto(workspace.Id, workspace.Name, "owner", workspace.CreatedAt), items));
    }

    [HttpPost("{id:guid}/members")]
    public async Task<ActionResult<WorkspaceDto>> AddMember(Guid id, [FromBody] AddWorkspaceMemberRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceOwnerAsync(id, userId, ct);

        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        if (email.Length == 0) throw ApiException.BadRequest("INVALID_EMAIL", "Email không được để trống.");

        var target = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        // Không tự tạo tài khoản thay cho người dùng.
        if (target is null)
            throw ApiException.BadRequest("USER_NOT_FOUND", "Người dùng chưa có tài khoản trong hệ thống.");

        var exists = await _db.WorkspaceMembers.AnyAsync(m => m.WorkspaceId == id && m.UserId == target.Id, ct);
        if (exists) throw ApiException.Conflict("ALREADY_MEMBER", "Người dùng đã là thành viên của không gian này.");

        _db.WorkspaceMembers.Add(new WorkspaceMember { WorkspaceId = id, UserId = target.Id, Role = "member" });
        await _db.SaveChangesAsync(ct);
        return Ok(new WorkspaceDto(id, string.Empty, "member", DateTimeOffset.UtcNow));
    }

    [HttpGet("{id:guid}/members")]
    public async Task<ActionResult<IReadOnlyList<WorkspaceMemberDto>>> Members(Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceMemberAsync(id, userId, ct);

        var rows = await _db.WorkspaceMembers
            .Where(m => m.WorkspaceId == id)
            .Include(m => m.User)
            .OrderBy(m => m.User!.FullName)
            .Select(m => new WorkspaceMemberDto(m.UserId, m.User!.FullName, m.User.Email, m.Role))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("{id:guid}/projects/attach")]
    /// Thêm dự án có sẵn (thuộc không gian khác) vào không gian này.
    /// Người thêm phải là trưởng của dự án đó, và dự án sẽ chuyển sang không gian mới.
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> AttachExistingProjects(
        Guid id, [FromBody] AttachProjectsRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceOwnerAsync(id, userId, ct);

        var projectIds = (request.ProjectIds ?? []).Distinct().ToList();
        if (projectIds.Count == 0)
            throw ApiException.BadRequest("NO_PROJECTS", "Chọn ít nhất một dự án để thêm.");

        var owned = await _db.ProjectMembers
            .Where(m => m.UserId == userId && m.Role == "manager" && projectIds.Contains(m.ProjectId))
            .Select(m => m.ProjectId)
            .ToListAsync(ct);
        if (owned.Count != projectIds.Count)
            throw ApiException.BadRequest("PROJECT_NOT_OWNED", "Chỉ thêm được dự án mà bạn đang là trưởng dự án.");

        var projects = await _db.Projects.Where(p => projectIds.Contains(p.Id)).ToListAsync(ct);
        if (projects.Count != projectIds.Count)
            throw ApiException.NotFound("PROJECT_NOT_FOUND", "Không tìm thấy một trong các dự án đã chọn.");

        var duplicated = projects.Any(p => p.WorkspaceId == id);
        if (duplicated)
            throw ApiException.Conflict("ALREADY_IN_WORKSPACE", "Dự án đã nằm trong không gian này.");

        // Mã dự án trong không gian mới không được trùng với dự án đang có.
        var targetCodes = new Dictionary<Guid, string>();
        foreach (var project in projects)
        {
            var targetCode = (request.Codes is not null && request.Codes.TryGetValue(project.Id, out var code) && code.Length > 0)
                ? code.Trim().ToUpperInvariant()
                : project.Code;
            if (!System.Text.RegularExpressions.Regex.IsMatch(targetCode, "^[A-Z][A-Z0-9]{1,9}$"))
                throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");

            var taken = await _db.Projects
                .AnyAsync(p => p.WorkspaceId == id && p.Code == targetCode && p.Id != project.Id, ct);
            if (taken) throw ApiException.Conflict("CODE_TAKEN", $"Mã dự án {targetCode} đã tồn tại trong không gian này.");
            targetCodes[project.Id] = targetCode;
        }

        // Thành viên của dự án được thêm vào cũng phải là thành viên của không gian đích,
        // vì project_members tham chiếu workspace_members(workspace_id, user_id).
        var memberUserIds = await _db.ProjectMembers
            .Where(m => projectIds.Contains(m.ProjectId))
            .Select(m => m.UserId)
            .Distinct()
            .ToListAsync(ct);

        // Chuyển dự án đổi đồng thời projects.workspace_id và project_members.workspace_id,
        // nên hai khoá ngoại composite của project_members phải được hoãn kiểm tra tới cuối.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {DeferrableConstraints.ProjectMembersConstraints} DEFERRED", ct);

        foreach (var memberUserId in memberUserIds)
        {
            var already = await _db.WorkspaceMembers
                .AnyAsync(m => m.WorkspaceId == id && m.UserId == memberUserId, ct);
            if (already) continue;

            _db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = id,
                UserId = memberUserId,
                Role = "member"
            });
        }
        await _db.SaveChangesAsync(ct);

        // Đổi không gian của dự án bằng SQL trực tiếp: projects.workspace_id nằm trong
        // khoá phụ (ux_projects_id_workspace_id) nên EF không cho sửa qua thuộc tính.
        foreach (var project in projects)
        {
            await _db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE projects
                   SET workspace_id = {id}, code = {targetCodes[project.Id]}, updated_at = {DateTimeOffset.UtcNow}
                 WHERE id = {project.Id}
                """, ct);

            await _db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE project_members
                   SET workspace_id = {id}
                 WHERE project_id = {project.Id}
                """, ct);
        }
        await tx.CommitAsync(ct);

        var moved = await _db.Projects.AsNoTracking()
            .Where(p => projectIds.Contains(p.Id))
            .ToListAsync(ct);

        return Ok(moved.Select(p => new ProjectDto(
            p.Id, id, p.Code, p.Name, p.Description, "manager", p.CreatedAt)).ToList());
    }

    [HttpGet("{id:guid}/available-projects")]
    /// Các dự án mà người dùng là trưởng và có thể chuyển vào không gian này.
    public async Task<ActionResult<IReadOnlyList<TransferableProjectDto>>> AvailableProjects(
        Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceMemberAsync(id, userId, ct);

        var rows = await (
            from pm in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on pm.ProjectId equals p.Id
            join w in _db.Workspaces.AsNoTracking() on p.WorkspaceId equals w.Id
            where pm.UserId == userId && pm.Role == "manager" && p.WorkspaceId != id
            select new { p.Id, p.Code, p.Name, WorkspaceName = w.Name, WorkspaceId = p.WorkspaceId })
            .OrderBy(x => x.Name)
            .Select(x => new TransferableProjectDto(x.Id, x.Code, x.Name, x.WorkspaceName, x.WorkspaceId))
            .ToListAsync(ct);

        return Ok(rows);
    }

    [HttpGet("{id:guid}/projects")]
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> Projects(Guid id, CancellationToken ct)    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        // Chỉ thấy dự án mà mình thực sự là thành viên.
        var rows = await _db.ProjectMembers
            .Where(m => m.WorkspaceId == id && m.UserId == userId)
            .Include(m => m.Project)
            .OrderBy(m => m.Project!.Name)
            .Select(m => new ProjectDto(
                m.Project!.Id, m.Project.WorkspaceId, m.Project.Code, m.Project.Name,
                m.Project.Description, m.Role, m.Project.CreatedAt))
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("{id:guid}/projects")]
    public async Task<ActionResult<ProjectDto>> CreateProject(Guid id, [FromBody] CreateProjectRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceOwnerAsync(id, userId, ct);

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        var name = (request.Name ?? string.Empty).Trim();
        if (!System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z][A-Z0-9]{1,9}$"))
            throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên dự án không được để trống.");

        var duplicated = await _db.Projects.AnyAsync(p => p.WorkspaceId == id && p.Code == code, ct);
        if (duplicated) throw ApiException.Conflict("CODE_TAKEN", "Mã dự án đã tồn tại trong không gian này.");

        var project = new Project
        {
            WorkspaceId = id,
            Code = code,
            Name = name,
            Description = request.Description?.Trim() ?? string.Empty,
            CreatedBy = userId
        };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Projects.Add(project);
        await _db.SaveChangesAsync(ct);

        // Người tạo trở thành manager của dự án.
        _db.ProjectMembers.Add(new ProjectMember
        {
            ProjectId = project.Id,
            WorkspaceId = id,
            UserId = userId,
            Role = "manager"
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new ProjectDto(project.Id, id, project.Code, project.Name, project.Description, "manager", project.CreatedAt));
    }
}
