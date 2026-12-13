using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Phân quyền dự án
[ApiController]
[Route("api/projects/{projectId:guid}/permissions")]
public class PermissionsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public PermissionsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    public async Task<ActionResult<PermissionMatrixDto>> GetMatrix(Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(projectId, userId, ct);

        var rows = await _access.GetMatrixAsync(projectId, ct);
        var definitions = ProjectPermissions.All
            .Select(d => new PermissionDefinitionDto(d.Key, d.Group, d.Label, d.Description, d.DefaultForManager, d.DefaultForMember))
            .ToList();

        return Ok(new PermissionMatrixDto(
            definitions,
            ProjectPermissions.Groups,
            rows.Select(r => new PermissionMatrixRowDto(
                r.UserId, r.FullName, r.Email, r.Role,
                r.Permissions.Select(p => new PermissionCellDto(p.Permission, p.Granted)).ToList())).ToList(),
            ProjectPermissions.AlwaysGranted));
    }

    [HttpGet("{userId:guid}")]
    // Quyền của thành viên
    public async Task<ActionResult<IReadOnlyList<PermissionCellDto>>> GetForMember(
        Guid projectId, Guid userId, CancellationToken ct)
    {
        var callerId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireProjectMemberAsync(projectId, callerId, ct);

        var member = await _access.RequireProjectMemberAsync(projectId, userId, ct);
        var map = await _access.GetEffectivePermissionsAsync(projectId, userId, member.Role, ct);
        return Ok(ProjectPermissions.All
            .Select(d => new PermissionCellDto(d.Key, map.GetValueOrDefault(d.Key, false)))
            .ToList());
    }

    [HttpPut("{userId:guid}")]
    // Lưu quyền của một thành viên
    public async Task<ActionResult<IReadOnlyList<PermissionCellDto>>> SetForMember(
        Guid projectId, Guid userId, [FromBody] SetPermissionsRequest request, CancellationToken ct)
    {
        var callerId = User.UserId() ?? throw ApiException.Unauthorized();
        var caller = await _access.RequirePermissionAsync(projectId, callerId, "member.managePermissions", ct);

        var member = await _access.RequireProjectMemberAsync(projectId, userId, ct);

        // Thành viên được giao quyền phân quyền không được tự nâng quyền cho mình hay sửa quyền trưởng dự án
        if (caller.Role != "manager" && (userId == callerId || member.Role == "manager"))
            throw ApiException.Forbidden("Chỉ trưởng dự án mới sửa được quyền của chính mình hoặc của trưởng dự án khác.");

        var granted = request.Granted?.Distinct(StringComparer.OrdinalIgnoreCase).ToList() ?? [];
        var denied = request.Denied?.Distinct(StringComparer.OrdinalIgnoreCase).ToList() ?? [];

        foreach (var key in granted.Concat(denied))
        {
            if (!ProjectPermissions.IsKnown(key))
                throw ApiException.BadRequest("UNKNOWN_PERMISSION", $"Quyền “{key}” không có trong danh mục.");
        }
        foreach (var key in granted.Intersect(denied, StringComparer.OrdinalIgnoreCase))
            throw ApiException.BadRequest("CONFLICTING_PERMISSION", $"Quyền “{key}” không thể vừa bật vừa tắt.");

        foreach (var key in ProjectPermissions.AlwaysGranted)
        {
            if (denied.Contains(key, StringComparer.OrdinalIgnoreCase))
                throw ApiException.BadRequest("PERMISSION_LOCKED", $"Quyền “{key}” luôn bật và không thể tắt.");
        }

        if (userId == callerId && member.Role == "manager"
            && !granted.Contains("member.managePermissions", StringComparer.OrdinalIgnoreCase))
            throw ApiException.Conflict("LAST_PERMISSION_ADMIN", "Bạn không thể tự tước quyền quản lý phân quyền của mình.");

        var existing = await _db.ProjectPermissions
            .Where(p => p.ProjectId == projectId && p.UserId == userId)
            .ToListAsync(ct);

        var wanted = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        foreach (var key in granted) wanted[key] = true;
        foreach (var key in denied) wanted[key] = false;

        foreach (var item in existing)
        {
            if (!wanted.TryGetValue(item.Permission, out var value))
            {
                _db.ProjectPermissions.Remove(item);
                continue;
            }
            if (item.Granted != value)
            {
                item.Granted = value;
                item.GrantedBy = callerId;
                item.GrantedAt = DateTimeOffset.UtcNow;
            }
            wanted.Remove(item.Permission);
        }

        foreach (var (key, value) in wanted)
        {
            _db.ProjectPermissions.Add(new Models.ProjectPermission
            {
                ProjectId = projectId,
                UserId = userId,
                Permission = key,
                Granted = value,
                GrantedBy = callerId,
                GrantedAt = DateTimeOffset.UtcNow
            });
        }

        await _db.SaveChangesAsync(ct);

        var map = await _access.GetEffectivePermissionsAsync(projectId, userId, member.Role, ct);
        return Ok(ProjectPermissions.All
            .Select(d => new PermissionCellDto(d.Key, map.GetValueOrDefault(d.Key, false)))
            .ToList());
    }

    [HttpPost("reset/{userId:guid}")]
    // Đặt lại quyền của một thành viên về mặc định theo vai trò
    public async Task<ActionResult<IReadOnlyList<PermissionCellDto>>> ResetMember(
        Guid projectId, Guid userId, CancellationToken ct)
    {
        var callerId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, callerId, "member.managePermissions", ct);
        var member = await _access.RequireProjectMemberAsync(projectId, userId, ct);

        var existing = await _db.ProjectPermissions
            .Where(p => p.ProjectId == projectId && p.UserId == userId)
            .ToListAsync(ct);
        if (existing.Count > 0)
        {
            _db.ProjectPermissions.RemoveRange(existing);
            await _db.SaveChangesAsync(ct);
        }

        var map = await _access.GetEffectivePermissionsAsync(projectId, userId, member.Role, ct);
        return Ok(ProjectPermissions.All
            .Select(d => new PermissionCellDto(d.Key, map.GetValueOrDefault(d.Key, false)))
            .ToList());
    }
}
