using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Lời mời tham gia dự án
[ApiController]
[Route("api")]
public class InvitationsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly NotificationService _notifications;

    public InvitationsController(AppDbContext db, AccessService access, NotificationService notifications)
    {
        _db = db;
        _access = access;
        _notifications = notifications;
    }

    [HttpPost("projects/{projectId:guid}/invitations")]
    // Gửi lời mời
    public async Task<ActionResult<ProjectInvitationDto>> Invite(
        Guid projectId, [FromBody] InviteProjectMemberRequest request, CancellationToken ct)
    {
        var inviterId = User.UserId() ?? throw ApiException.Unauthorized();
        var inviter = await _access.RequirePermissionAsync(projectId, inviterId, "member.invite", ct);

        var identifier = (request.Email ?? string.Empty).Trim();
        if (identifier.Length == 0)
            throw ApiException.BadRequest("INVALID_IDENTIFIER", "Nhập email hoặc tên đăng nhập của người được mời.");

        var role = (request.Role ?? "member").Trim().ToLowerInvariant();
        if (role is not ("manager" or "member"))
            throw ApiException.BadRequest("INVALID_ROLE", "Vai trò phải là manager hoặc member.");
        // Mời làm trưởng dự án thì cần thêm quyền đổi vai trò (tránh nâng quyền qua lời mời)
        if (role == "manager" && !await _access.HasPermissionAsync(projectId, inviterId, inviter.Role, "member.changeRole", ct))
            throw ApiException.Forbidden("Bạn không có quyền mời người với vai trò trưởng dự án.");

        // Tìm người dùng
        var target = await _db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email == identifier.ToLowerInvariant(), ct)
            ?? await _db.Users
                .AsNoTracking()
            .Where(u => u.FullName.ToLower() == identifier.ToLowerInvariant())
            .OrderBy(u => u.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (target is null)
            throw ApiException.NotFound("USER_NOT_FOUND", "Không tìm thấy tài khoản nào khớp với thông tin đã nhập.");

        if (!target.IsActive)
            throw ApiException.BadRequest("USER_INACTIVE", "Tài khoản này đã bị vô hiệu hoá.");

        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == projectId, ct);

        // Người được mời phải thuộc không gian làm việc
        var inWorkspace = await _db.WorkspaceMembers
            .AnyAsync(m => m.WorkspaceId == project.WorkspaceId && m.UserId == target.Id, ct);
        if (!inWorkspace)
            throw ApiException.BadRequest("NOT_IN_WORKSPACE", "Người được mời chưa thuộc không gian làm việc của dự án này.");

        var alreadyMember = await _db.ProjectMembers
            .AnyAsync(m => m.ProjectId == projectId && m.UserId == target.Id, ct);
        if (alreadyMember)
            throw ApiException.Conflict("ALREADY_MEMBER", "Người này đã là thành viên của dự án.");

        var pending = await _db.ProjectInvitations
            .Where(i => i.ProjectId == projectId && i.Email == target.Email && i.Status == "pending")
            .FirstOrDefaultAsync(ct);
        if (pending is not null)
            throw ApiException.Conflict("INVITATION_PENDING", "Đã có lời mời đang chờ với người này.");

        var token = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        var invitation = new ProjectInvitation
        {
            ProjectId = projectId,
            Email = target.Email,
            Role = role,
            TokenHash = HashToken(token),
            Status = "pending",
            InvitedBy = inviterId,
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(7)
        };
        _db.ProjectInvitations.Add(invitation);

        await _notifications.CreateAsync(
            target.Id,
            "projectInvitation",
            $"Lời mời tham gia dự án {project.Name}",
            $"{target.FullName}, bạn được mời tham gia dự án “{project.Name}” với vai trò {RoleLabel(role)}. Lời mời hết hạn sau 7 ngày.",
            "invitation",
            invitation.Id,
            projectId,
            inviterId);

        await _db.SaveChangesAsync(ct);

        return Ok(new ProjectInvitationDto(
            invitation.Id, invitation.Email, invitation.Role, invitation.Status,
            project.Name, null, invitation.CreatedAt, invitation.ExpiresAt));
    }

    [HttpGet("projects/{projectId:guid}/invitations")]
    // Danh sách lời mời của dự án
    public async Task<ActionResult<IReadOnlyList<ProjectInvitationDto>>> List(
        Guid projectId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "member.viewPermissions", ct);

        var rows = await _db.ProjectInvitations
            .AsNoTracking()
            .Where(i => i.ProjectId == projectId)
            .OrderByDescending(i => i.CreatedAt)
            .Select(i => new ProjectInvitationDto(
                i.Id, i.Email, i.Role, i.Status, i.Project!.Name, i.InvitedByUser!.FullName,
                i.CreatedAt, i.ExpiresAt))
            .ToListAsync(ct);

        return Ok(rows);
    }

    [HttpGet("invitations")]
    // Danh sách lời mời của người dùng
    public async Task<ActionResult<IReadOnlyList<InvitationLookupDto>>> MyInvitations(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var email = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.Email).FirstAsync(ct);

        var rows = await _db.ProjectInvitations
            .AsNoTracking()
            .Where(i => i.Email == email && i.Status == "pending")
            .OrderByDescending(i => i.CreatedAt)
            .Select(i => new InvitationLookupDto(
                i.Id, i.Email, i.Role, i.Status, i.Project!.Name, i.Project.Code,
                i.InvitedByUser!.FullName, i.ExpiresAt))
            .ToListAsync(ct);

        // Xoá lời mời hết hạn
        var expired = rows.Where(r => r.ExpiresAt < DateTimeOffset.UtcNow).Select(r => r.Id).ToList();
        if (expired.Count > 0)
        {
            await _db.ProjectInvitations
                .Where(i => expired.Contains(i.Id))
                .ExecuteUpdateAsync(setters => setters.SetProperty(i => i.Status, "expired"), ct);
            rows = rows.Where(r => r.ExpiresAt >= DateTimeOffset.UtcNow).ToList();
        }

        return Ok(rows);
    }

    [HttpPost("invitations/{id:guid}/respond")]
    // Phản hồi lời mời
    public async Task<ActionResult<IReadOnlyList<InvitationLookupDto>>> Respond(
        Guid id, [FromBody] RespondInvitationRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var email = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.Email).FirstAsync(ct);

        var invitation = await _db.ProjectInvitations
            .FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invitation is null) throw ApiException.NotFound("Không tìm thấy lời mời.");
        if (!string.Equals(invitation.Email, email, StringComparison.OrdinalIgnoreCase))
            throw ApiException.Forbidden("Lời mời này không dành cho tài khoản của bạn.");
        if (invitation.Status != "pending")
            throw ApiException.Conflict("INVITATION_CLOSED", "Lời mời này đã được xử lý.");
        if (invitation.ExpiresAt < DateTimeOffset.UtcNow)
        {
            invitation.Status = "expired";
            await _db.SaveChangesAsync(ct);
            throw ApiException.Conflict("INVITATION_EXPIRED", "Lời mời đã hết hạn.");
        }

        invitation.RespondedAt = DateTimeOffset.UtcNow;
        invitation.RespondedBy = userId;

        if (!request.Accept)
        {
            invitation.Status = "rejected";
            await _db.SaveChangesAsync(ct);
            return await MyInvitations(ct);
        }

        var project = await _db.Projects.FirstAsync(p => p.Id == invitation.ProjectId, ct);
        var alreadyMember = await _db.ProjectMembers
            .AnyAsync(m => m.ProjectId == invitation.ProjectId && m.UserId == userId, ct);
        if (!alreadyMember)
        {
            // Dự án có thể đã được chuyển sang không gian khác mà người này chưa thuộc
            var inWorkspace = await _db.WorkspaceMembers
                .AnyAsync(m => m.WorkspaceId == project.WorkspaceId && m.UserId == userId, ct);
            if (!inWorkspace)
            {
                invitation.Status = "expired";
                await _db.SaveChangesAsync(ct);
                throw ApiException.Conflict("NOT_IN_WORKSPACE",
                    "Dự án đã chuyển sang không gian làm việc khác nên lời mời không còn dùng được. Hãy nhờ người mời gửi lại.");
            }

            _db.ProjectMembers.Add(new ProjectMember
            {
                ProjectId = invitation.ProjectId,
                WorkspaceId = project.WorkspaceId,
                UserId = userId,
                Role = invitation.Role
            });
        }
        invitation.Status = "accepted";
        await _db.SaveChangesAsync(ct);

        // Gửi thông báo cho người mời
        await _notifications.CreateAsync(
            invitation.InvitedBy,
            "invitationAccepted",
            $"Lời mời được chấp nhận: {project.Name}",
            $"{email} đã chấp nhận lời mời tham gia dự án “{project.Name}”.",
            "project",
            project.Id,
            project.Id,
            userId);
        await _db.SaveChangesAsync(ct);

        return await MyInvitations(ct);
    }

    [HttpDelete("projects/{projectId:guid}/invitations/{invitationId:guid}")]
    // Thu hồi lời mời
    public async Task<ActionResult> Revoke(Guid projectId, Guid invitationId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequirePermissionAsync(projectId, userId, "member.invite", ct);

        var invitation = await _db.ProjectInvitations
            .FirstOrDefaultAsync(i => i.Id == invitationId && i.ProjectId == projectId, ct);
        if (invitation is null) throw ApiException.NotFound("Không tìm thấy lời mời.");
        if (invitation.Status != "pending")
            throw ApiException.Conflict("INVITATION_CLOSED", "Chỉ thu hồi được lời mời đang chờ.");

        invitation.Status = "rejected";
        invitation.RespondedAt = DateTimeOffset.UtcNow;
        invitation.RespondedBy = userId;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static string HashToken(string token)
        => Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token)));

    private static string RoleLabel(string role) => role == "manager" ? "trưởng dự án" : "thành viên";
}
