using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Đặt tên TaskItem để không trùng với System.Threading.Tasks.Task
[Table("tasks")]
public class TaskItem
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("project_id")] public Guid ProjectId { get; set; }
    [Column("sprint_id")] public Guid? SprintId { get; set; }       // null = đang ở backlog
    [Column("number")] public int Number { get; set; }              // số thứ tự: CNPM-12 thì Number = 12
    [Column("title")] public string Title { get; set; } = "";
    [Column("description")] public string Description { get; set; } = "";
    [Column("status")] public string Status { get; set; } = "todo"; // todo | doing | review | done
    [Column("priority")] public string Priority { get; set; } = "medium"; // low | medium | high
    [Column("assignee_id")] public Guid? AssigneeId { get; set; }
    [Column("created_by")] public Guid CreatedBy { get; set; }
    [Column("due_at")] public DateTime? DueAt { get; set; }
    [Column("completed_at")] public DateTime? CompletedAt { get; set; }
    [Column("created_at")] public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column("updated_at")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    [Column("version")] public int Version { get; set; } = 1;     // backend thật dùng để chống ghi đè, mỗi lần sửa thì +1
}
