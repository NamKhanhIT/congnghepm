import io

p = r'e:\University\CNPM\QuanLyDuAn\backend\Controllers\ProjectsController.cs'
s = io.open(p, encoding='utf-8').read()

# 1. them dependency NotificationService
old = """    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public ProjectsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }
"""
new = """    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly NotificationService _notifications;

    public ProjectsController(AppDbContext db, AccessService access, NotificationService notifications)
    {
        _db = db;
        _access = access;
        _notifications = notifications;
    }
"""
assert old in s
s = s.replace(old, new, 1)

# 2. them using
old = "using QuanLyDuAn.Api.Services;\n"
new = "using QuanLyDuAn.Api.Services;\n"
assert old in s

# 3. them cac endpoint moi truoc dong } cuoi file
old = """        _db.ProjectMembers.Remove(membership);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}
"""
new = """        _db.ProjectMembers.Remove(membership);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPatch("{id:guid}/members/{userId:guid}/role")]
    /// Đổi vai trò của một thành viên. Khi nâng lên manager, quyền mặc định
    /// của vai trò mới sẽ áp dụng trong khi các ghi đè còn lại giữ nguyên.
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
    /// Chuyển dự án sang không gian làm việc khác.
    /// Thành viên của dự án phải là thành viên của không gian đích, nếu không sẽ bị gỡ.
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

        var removed = new List<Guid>();
        foreach (var member in members)
        {
            if (targetMembers.Contains(member.UserId))
            {
                member.WorkspaceId = targetWorkspaceId;
                continue;
            }
            removed.Add(member.UserId);
        }

        if (removed.Count > 0)
        {
            await _db.Tasks
                .Where(t => t.ProjectId == id && removed.Contains(t.AssigneeId!.Value))
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(t => t.AssigneeId, (Guid?)null)
                    .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow)
                    .SetProperty(t => t.Version, t => t.Version + 1), ct);
            _db.ProjectMembers.RemoveRange(members.Where(m => removed.Contains(m.UserId)));
        }

        project.WorkspaceId = targetWorkspaceId;
        project.Code = targetCode;
        project.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        // Thông báo cho người bị gỡ khỏi dự án.
        var targetName = await _db.Workspaces.AsNoTracking()
            .Where(w => w.Id == targetWorkspaceId).Select(w => w.Name).FirstAsync(ct);
        foreach (var userId in removed)
        {
            await _notifications.CreateAsync(
                userId, "projectTransfer",
                $"Bạn không còn thuộc dự án {project.Name}",
                $"Dự án “{project.Name}” đã được chuyển sang không gian làm việc “{targetName}”. Bạn không thuộc không gian đó nên không còn là thành viên của dự án.",
                "project", project.Id, project.Id, currentUserId);
        }
        await _db.SaveChangesAsync(ct);

        return Ok(new ProjectDto(project.Id, project.WorkspaceId, project.Code, project.Name, project.Description, "manager", project.CreatedAt));
    }

    [HttpDelete("{id:guid}")]
    /// Xoá dự án cùng toàn bộ công việc, sprint và lịch sử của dự án.
    /// Đây là thao tác không thể hoàn tác nên yêu cầu xác nhận rõ ràng.
    public async Task<ActionResult> Delete(Guid id, [FromBody] DeleteProjectRequest request, CancellationToken ct)
    {
        var currentUserId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(id, currentUserId, "project.delete", ct);

        var confirm = (request.ConfirmCode ?? string.Empty).Trim();
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == id, ct);
        if (!string.Equals(confirm, project.Code, StringComparison.OrdinalIgnoreCase))
            throw ApiException.BadRequest("INVALID_CONFIRM", "Mã xác nhận không đúng. Nhập chính xác mã dự án để xoá.");

        // Dữ liệu phụ thuộc phải xoá trước theo thứ tự khoá ngoại.
        await _db.TaskAttachments.Where(a => a.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.TaskStatusHistories.Where(h => h.Task!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.TaskCommits.Where(c => c.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.TaskReminders.Where(r => r.Task!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Notifications.Where(n => n.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectInvitations.Where(i => i.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectPermissions.Where(p => p.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubCommits.Where(c => c.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubPushes.Where(p => p.Project!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubDeliveries.Where(d => d.Repository!.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.GitHubRepositories.Where(r => r.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Tasks.Where(t => t.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Sprints.Where(s => s.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.ProjectMembers.Where(m => m.ProjectId == id).ExecuteDeleteAsync(ct);
        await _db.Projects.Where(p => p.Id == id).ExecuteDeleteAsync(ct);

        return NoContent();
    }

    private static ProjectMemberDto ToMemberDto(ProjectMember membership) => new(
        membership.UserId, membership.User?.FullName ?? string.Empty, membership.User?.Email ?? string.Empty, membership.Role);
}
"""
assert old in s
s = s.replace(old, new, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
