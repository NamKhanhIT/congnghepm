using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Bảng nối task <-> commit GitHub (chỉ cần để xoá khi xoá task)
[Table("task_commits")]
public class TaskCommit
{
    [Column("task_id")] public Guid TaskId { get; set; }
    [Column("commit_id")] public Guid CommitId { get; set; }
    [Column("project_id")] public Guid ProjectId { get; set; }
}
