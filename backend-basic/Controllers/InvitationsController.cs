using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

// Luồng mời: trưởng dự án gửi lời mời theo email -> người được mời xem lời mời của mình -> chấp nhận / từ chối
public class InvitationsController(BasicDbContext db) : BaseApiController(db)
{
    // POST /api/projects/{projectId}/invitations -> gửi lời mời
    [HttpPost("api/projects/{projectId:guid}/invitations")]
    public async Task<IActionResult> Invite(Guid projectId, InviteRequest req)
    {
        if (!await Db.Projects.AnyAsync(p => p.Id == projectId)) return Error(404, "Không tìm thấy dự án.");
        if (!await IsManagerAsync(projectId)) return Error(403, "Chỉ trưởng dự án được mời thành viên.");

        var email = (req.Email ?? "").Trim().ToLower();
        var role = req.Role ?? "member";
        if (!email.Contains('@')) return Error(400, "Email không hợp lệ.");
        if (role != "member" && role != "manager") return Error(400, "Vai trò phải là member hoặc manager.");

        // Đã là thành viên rồi thì không mời nữa
        var alreadyMember = await (
            from m in Db.ProjectMembers
            join u in Db.Users on m.UserId equals u.Id
            where m.ProjectId == projectId && u.Email.ToLower() == email
            select m
        ).AnyAsync();
        if (alreadyMember) return Error(409, "Người này đã là thành viên dự án.");

        // Đang có lời mời chờ trả lời thì không gửi trùng
        var hasPending = await Db.ProjectInvitations.AnyAsync(i =>
            i.ProjectId == projectId && i.Email.ToLower() == email && i.Status == "pending" && i.ExpiresAt > DateTime.UtcNow);
        if (hasPending) return Error(409, "Đã có lời mời đang chờ cho email này.");

        // Tạo token ngẫu nhiên rồi chỉ lưu mã băm SHA-256 của nó.
        // Token gốc nằm trong link gửi qua email; lỡ lộ database thì kẻ xấu cũng không có token để dùng.
        // (Bản rút gọn không gửi email, người được mời chấp nhận theo id lời mời.)
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var tokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLower();

        var invitation = new ProjectInvitation
        {
            ProjectId = projectId,
            Email = email,
            Role = role,
            TokenHash = tokenHash,
            InvitedBy = Me,
            ExpiresAt = DateTime.UtcNow.AddDays(7), // hết hạn sau 7 ngày
        };
        Db.ProjectInvitations.Add(invitation);
        await Db.SaveChangesAsync();

        return StatusCode(201, new { invitation.Id, invitation.Email, invitation.Role, invitation.Status, invitation.ExpiresAt });
    }

    // GET /api/invitations/mine -> các lời mời đang chờ gửi tới email của mình
    [HttpGet("api/invitations/mine")]
    public async Task<IActionResult> GetMine()
    {
        var myEmail = await Db.Users.Where(u => u.Id == Me).Select(u => u.Email.ToLower()).FirstAsync();

        var invitations = await (
            from i in Db.ProjectInvitations
            join p in Db.Projects on i.ProjectId equals p.Id
            join inviter in Db.Users on i.InvitedBy equals inviter.Id
            where i.Email.ToLower() == myEmail && i.Status == "pending" && i.ExpiresAt > DateTime.UtcNow
            orderby i.CreatedAt descending
            select new { i.Id, ProjectName = p.Name, ProjectCode = p.Code, i.Role, InvitedBy = inviter.FullName, i.ExpiresAt }
        ).ToListAsync();

        return Ok(invitations);
    }

    // POST /api/invitations/{id}/accept -> chấp nhận lời mời
    [HttpPost("api/invitations/{id:guid}/accept")]
    public async Task<IActionResult> Accept(Guid id)
    {
        var (invitation, error) = await LoadMyPendingInvitation(id);
        if (error != null) return error;

        var project = await Db.Projects.FirstAsync(p => p.Id == invitation!.ProjectId);

        if (await Db.ProjectMembers.AnyAsync(m => m.ProjectId == project.Id && m.UserId == Me))
            return Error(409, "Bạn đã là thành viên dự án này.");

        // project_members có khoá ngoại tới workspace_members, nên phải vào workspace trước rồi mới vào dự án
        var inWorkspace = await Db.WorkspaceMembers.AnyAsync(w => w.WorkspaceId == project.WorkspaceId && w.UserId == Me);
        if (!inWorkspace)
            Db.WorkspaceMembers.Add(new WorkspaceMember { WorkspaceId = project.WorkspaceId, UserId = Me, Role = "member" });

        Db.ProjectMembers.Add(new ProjectMember
        {
            ProjectId = project.Id,
            WorkspaceId = project.WorkspaceId,
            UserId = Me,
            Role = invitation!.Role,
        });

        invitation.Status = "accepted";
        invitation.RespondedAt = DateTime.UtcNow;
        invitation.RespondedBy = Me;

        await Db.SaveChangesAsync(); // 3 thay đổi trên được lưu cùng lúc trong 1 transaction
        return Ok(new { message = $"Đã tham gia dự án {project.Name}.", projectId = project.Id });
    }

    // POST /api/invitations/{id}/decline -> từ chối lời mời
    [HttpPost("api/invitations/{id:guid}/decline")]
    public async Task<IActionResult> Decline(Guid id)
    {
        var (invitation, error) = await LoadMyPendingInvitation(id);
        if (error != null) return error;

        invitation!.Status = "rejected";
        invitation.RespondedAt = DateTime.UtcNow;
        invitation.RespondedBy = Me;
        await Db.SaveChangesAsync();
        return Ok(new { message = "Đã từ chối lời mời." });
    }

    // Dùng chung cho accept/decline: lời mời phải tồn tại, đúng email của mình, còn pending và chưa hết hạn
    async Task<(ProjectInvitation?, IActionResult?)> LoadMyPendingInvitation(Guid id)
    {
        var invitation = await Db.ProjectInvitations.FirstOrDefaultAsync(i => i.Id == id);
        if (invitation == null) return (null, Error(404, "Không tìm thấy lời mời."));

        var myEmail = await Db.Users.Where(u => u.Id == Me).Select(u => u.Email).FirstAsync();
        if (!string.Equals(invitation.Email, myEmail.Trim(), StringComparison.OrdinalIgnoreCase))
            return (null, Error(403, "Lời mời này không gửi cho bạn."));

        if (invitation.Status != "pending") return (null, Error(409, "Lời mời đã được xử lý rồi."));

        if (invitation.ExpiresAt < DateTime.UtcNow)
        {
            invitation.Status = "expired"; // đánh dấu hết hạn luôn
            await Db.SaveChangesAsync();
            return (null, Error(410, "Lời mời đã hết hạn."));
        }

        return (invitation, null);
    }
}
