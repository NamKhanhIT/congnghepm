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
}
