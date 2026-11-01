using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Kiểm tra quyền theo từng dự án và tài nguyên ở backend.
/// Workspace owner không tự động có quyền với project chưa được tham gia.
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
