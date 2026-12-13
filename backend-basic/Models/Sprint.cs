using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

[Table("sprints")]
public class Sprint
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("project_id")] public Guid ProjectId { get; set; }
    [Column("name")] public string Name { get; set; } = "";
    [Column("goal")] public string Goal { get; set; } = "";
    [Column("start_date")] public DateOnly StartDate { get; set; }   // cột kiểu date
    [Column("end_date")] public DateOnly EndDate { get; set; }
    [Column("status")] public string Status { get; set; } = "planned"; // planned | active | completed
    [Column("updated_at")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
