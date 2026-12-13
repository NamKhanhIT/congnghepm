using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Bảng project_members: thành viên dự án, khoá chính (project_id, user_id)
[Table("project_members")]
public class ProjectMember
{
    [Column("project_id")] public Guid ProjectId { get; set; }
    [Column("workspace_id")] public Guid WorkspaceId { get; set; }
    [Column("user_id")] public Guid UserId { get; set; }
    [Column("role")] public string Role { get; set; } = "member"; // manager | member
    [Column("joined_at")] public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
}
