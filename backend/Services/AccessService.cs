using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Kiểm tra quyền trong dự án
public class AccessService
{
    private readonly AppDbContext _db;

    public AccessService(AppDbContext db) => _db = db;

    public async Task<ProjectMember?> GetProjectMembershipAsync(Guid projectId, Guid userId, CancellationToken ct = default)
        => await _db.ProjectMembers
            .Include(m => m.User)
            .FirstOrDefaultAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);

    public async Task<ProjectMember> RequireProjectMemberAsync(Guid projectId, Guid userId, CancellationToken ct = default)
        => await GetProjectMembershipAsync(projectId, userId, ct)
           ?? throw ApiException.NotFound("Không tìm thấy dự án hoặc bạn không thuộc dự án này.");

    public async Task<ProjectMember> RequireProjectManagerAsync(Guid projectId, Guid userId, CancellationToken ct = default)
    {
        var member = await RequireProjectMemberAsync(projectId, userId, ct);
        if (member.Role != "manager")
            throw ApiException.Forbidden("Chỉ trưởng dự án mới thực hiện được thao tác này.");
        return member;
    }

    // Yêu cầu một quyền
    public async Task<ProjectMember> RequirePermissionAsync(
        Guid projectId, Guid userId, string permission, CancellationToken ct = default)
    {
        var member = await RequireProjectMemberAsync(projectId, userId, ct);
        var granted = await HasPermissionAsync(projectId, userId, member.Role, permission, ct);
        if (!granted)
            throw ApiException.Forbidden($"Bạn không có quyền “{Describe(permission)}” trong dự án này.");
        return member;
    }

    // Yêu cầu ít nhất một trong các quyền tương đương
    public async Task<ProjectMember> RequireAnyPermissionAsync(
        Guid projectId, Guid userId, params string[] permissions)
        => await RequireAnyPermissionAsync(projectId, userId, permissions, CancellationToken.None);

    public async Task<ProjectMember> RequireAnyPermissionAsync(
        Guid projectId, Guid userId, IReadOnlyList<string> permissions, CancellationToken ct)
    {
        var member = await RequireProjectMemberAsync(projectId, userId, ct);
        if (!await HasAnyPermissionAsync(projectId, userId, member.Role, permissions, ct))
        {
            var label = permissions.Count > 0 ? Describe(permissions[0]) : string.Empty;
            throw ApiException.Forbidden($"Bạn không có quyền “{label}” trong dự án này.");
        }
        return member;
    }

    public async Task<bool> HasAnyPermissionAsync(
        Guid projectId, Guid userId, string role, IReadOnlyList<string> permissions, CancellationToken ct = default)
    {
        foreach (var permission in permissions)
        {
            if (await HasPermissionAsync(projectId, userId, role, permission, ct))
                return true;
        }
        return false;
    }

    // Kiểm tra một quyền
    public async Task<bool> HasPermissionAsync(
        Guid projectId, Guid userId, string role, string permission, CancellationToken ct = default)
    {
        // Quyền luôn bật
        if (ProjectPermissions.AlwaysGranted.Contains(permission, StringComparer.OrdinalIgnoreCase))
            return true;

        var definition = ProjectPermissions.Find(permission);
        if (definition is null) return false;

        var defaultGranted = role == "manager" ? definition.DefaultForManager : definition.DefaultForMember;

        // Ưu tiên ghi đè trong ma trận
        var grantedOverride = await _db.ProjectPermissions
            .AsNoTracking()
            .Where(p => p.ProjectId == projectId && p.UserId == userId && p.Permission == permission)
            .Select(p => (bool?)p.Granted)
            .FirstOrDefaultAsync(ct);

        return grantedOverride ?? defaultGranted;
    }

    // Quyền của một thành viên
    public async Task<IReadOnlyDictionary<string, bool>> GetEffectivePermissionsAsync(
        Guid projectId, Guid userId, string role, CancellationToken ct = default)
    {
        var defaults = ProjectPermissions.DefaultsFor(role);
        var overrides = await _db.ProjectPermissions
            .AsNoTracking()
            .Where(p => p.ProjectId == projectId && p.UserId == userId)
            .ToDictionaryAsync(p => p.Permission, p => p.Granted, ct);

        var result = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        foreach (var key in defaults) result[key] = true;
        foreach (var (key, granted) in overrides) result[key] = granted;

        // Quyền luôn bật
        foreach (var key in ProjectPermissions.AlwaysGranted) result[key] = true;
        return result;
    }

    // Ma trận phân quyền của dự án
    public async Task<IReadOnlyList<ProjectPermissionMatrixRow>> GetMatrixAsync(
        Guid projectId, CancellationToken ct = default)
    {
        var members = await _db.ProjectMembers
            .AsNoTracking()
            .Where(m => m.ProjectId == projectId)
            .Select(m => new { m.UserId, m.Role, FullName = m.User!.FullName, Email = m.User.Email })
            .ToListAsync(ct);

        var overrides = await _db.ProjectPermissions
            .AsNoTracking()
            .Where(p => p.ProjectId == projectId)
            .ToListAsync(ct);

        var rows = new List<ProjectPermissionMatrixRow>();
        foreach (var member in members)
        {
            var defaults = ProjectPermissions.DefaultsFor(member.Role);
            var map = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            foreach (var key in defaults) map[key] = true;
            foreach (var item in overrides.Where(o => o.UserId == member.UserId))
                map[item.Permission] = item.Granted;
            foreach (var key in ProjectPermissions.AlwaysGranted) map[key] = true;

            var cells = ProjectPermissions.All
                .Select(d => new ProjectPermissionCell(d.Key, map.GetValueOrDefault(d.Key, false)))
                .ToList();

            rows.Add(new ProjectPermissionMatrixRow(member.UserId, member.FullName, member.Email, member.Role, cells));
        }
        return rows;
    }

    private static string Describe(string permission)
        => ProjectPermissions.Find(permission)?.Label ?? permission;

    public async Task<WorkspaceMember> RequireWorkspaceOwnerAsync(Guid workspaceId, Guid userId, CancellationToken ct = default)
    {
        var member = await _db.WorkspaceMembers
            .FirstOrDefaultAsync(m => m.WorkspaceId == workspaceId && m.UserId == userId, ct);
        if (member is null)
            throw ApiException.NotFound("Không tìm thấy không gian làm việc hoặc bạn không thuộc không gian này.");
        if (member.Role != "owner")
            throw ApiException.Forbidden("Chỉ chủ sở hữu không gian làm việc mới thực hiện được thao tác này.");
        return member;
    }

    public async Task<bool> IsWorkspaceMemberAsync(Guid workspaceId, Guid userId, CancellationToken ct = default)
        => await _db.WorkspaceMembers.AnyAsync(m => m.WorkspaceId == workspaceId && m.UserId == userId, ct);

    public async Task<WorkspaceMember> RequireWorkspaceMemberAsync(Guid workspaceId, Guid userId, CancellationToken ct = default)
        => await _db.WorkspaceMembers
               .FirstOrDefaultAsync(m => m.WorkspaceId == workspaceId && m.UserId == userId, ct)
           ?? throw ApiException.NotFound("Không tìm thấy không gian làm việc hoặc bạn không thuộc không gian này.");

    public async Task<bool> IsProjectMemberAsync(Guid projectId, Guid userId, CancellationToken ct = default)
        => await _db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);
}

// Hàng của bảng phân quyền
public record ProjectPermissionMatrixRow(
    Guid UserId, string FullName, string Email, string Role, IReadOnlyList<ProjectPermissionCell> Permissions);

public record ProjectPermissionCell(string Permission, bool Granted);
