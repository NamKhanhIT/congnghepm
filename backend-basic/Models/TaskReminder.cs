using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Cài đặt nhắc việc của 1 người cho 1 task (mỗi cặp task + user chỉ có 1 dòng)
[Table("task_reminders")]
public class TaskReminder
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("task_id")] public Guid TaskId { get; set; }
    [Column("user_id")] public Guid UserId { get; set; }
    [Column("enabled")] public bool Enabled { get; set; } = true;
    [Column("interval_minutes")] public int IntervalMinutes { get; set; } = 120; // nhắc lại sau bao nhiêu phút
    [Column("updated_at")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
