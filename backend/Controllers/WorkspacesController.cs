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
