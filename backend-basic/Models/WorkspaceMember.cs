using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Bảng workspace_members: ai thuộc không gian làm việc nào (khoá chính gồm 2 cột)
[Table("workspace_members")]
public class WorkspaceMember
{
    [Column("workspace_id")] public Guid WorkspaceId { get; set; }
    [Column("user_id")] public Guid UserId { get; set; }
    [Column("role")] public string Role { get; set; } = "member"; // owner | member
    [Column("joined_at")] public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
}
