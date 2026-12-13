using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

[Table("project_invitations")]
public class ProjectInvitation
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("project_id")] public Guid ProjectId { get; set; }
    [Column("email")] public string Email { get; set; } = "";
    [Column("role")] public string Role { get; set; } = "member";
    [Column("token_hash")] public string TokenHash { get; set; } = "";  // chỉ lưu mã băm, không lưu token gốc
    [Column("status")] public string Status { get; set; } = "pending"; // pending | accepted | rejected | expired
    [Column("invited_by")] public Guid InvitedBy { get; set; }
    [Column("created_at")] public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column("expires_at")] public DateTime ExpiresAt { get; set; }
    [Column("responded_at")] public DateTime? RespondedAt { get; set; }
    [Column("responded_by")] public Guid? RespondedBy { get; set; }
}
