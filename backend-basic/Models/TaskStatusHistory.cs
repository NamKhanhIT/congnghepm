using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Lịch sử đổi trạng thái: mỗi lần kéo thẻ trên kanban thì ghi 1 dòng
[Table("task_status_history")]
public class TaskStatusHistory
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("task_id")] public Guid TaskId { get; set; }
    [Column("changed_by")] public Guid ChangedBy { get; set; }
    [Column("old_status")] public string OldStatus { get; set; } = "";
    [Column("new_status")] public string NewStatus { get; set; } = "";
    [Column("changed_at")] public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
}
