using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Kiểm tra quyền theo từng dự án và tài nguyên ở backend.
/// Workspace owner không tự động có quyền với project chưa được tham gia.
///
/// Ma trận phân quyền chi tiết: quyền mặc định lấy từ vai trò (manager/member),
/// sau đó bảng project_permissions ghi đè từng quyền cho từng thành viên.
/// </summary>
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

    /// Yêu cầu người dùng có một quyền cụ thể trong dự án.
    /// Kiểm tra cả quyền mặc định theo vai trò lẫn ghi đè trong ma trận phân quyền.
    public async Task<ProjectMember> RequirePermissionAsync(
        Guid projectId, Guid userId, string permission, CancellationToken ct = default)
    {
        var member = await RequireProjectMemberAsync(projectId, userId, ct);
        var granted = await HasPermissionAsync(projectId, userId, member.Role, permission, ct);
        if (!granted)
            throw ApiException.Forbidden($"Bạn không có quyền “{Describe(permission)}” trong dự án này.");
        return member;
    }

    /// Kiểm tra một quyền cụ thể mà không ném lỗi.
    public async Task<bool> HasPermissionAsync(
        Guid projectId, Guid userId, string role, string permission, CancellationToken ct = default)
    {
        // Quyền nền tảng không thể bị tắt.
        if (ProjectPermissions.AlwaysGranted.Contains(permission, StringComparer.OrdinalIgnoreCase))
            return true;

        var definition = ProjectPermissions.Find(permission);
        if (definition is null) return false;

        var defaultGranted = role == "manager" ? definition.DefaultForManager : definition.DefaultForMember;
        if (!defaultGranted) return false;

        // Ghi đè tường minh trong ma trận phân quyền được ưu tiên.
        var grantedOverride = await _db.ProjectPermissions
            .AsNoTracking()
            .Where(p => p.ProjectId == projectId && p.UserId == userId && p.Permission == permission)
            .Select(p => (bool?)p.Granted)
            .FirstOrDefaultAsync(ct);

        return grantedOverride ?? true;
    }

    /// Ma trận quyền đầy đủ của một thành viên: quyền mặc định theo vai trò
    /// kèm ghi đè của chính thành viên đó.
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

        // Quyền nền tảng luôn bật.
        foreach (var key in ProjectPermissions.AlwaysGranted) result[key] = true;
        return result;
    }

    /// Ma trận phân quyền của cả dự án: mỗi thành viên một hàng quyền.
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

/// Một hàng của bảng phân quyền: thành viên và trạng thái từng quyền.
public record ProjectPermissionMatrixRow(
    Guid UserId, string FullName, string Email, string Role, IReadOnlyList<ProjectPermissionCell> Permissions);

public record ProjectPermissionCell(string Permission, bool Granted);
