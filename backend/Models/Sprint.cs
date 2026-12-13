namespace QuanLyDuAn.Api.Models;

public class Sprint
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Goal { get; set; } = string.Empty;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string Status { get; set; } = "planned";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    // Điểm cam kết lúc bắt đầu và điểm làm xong lúc kết thúc
    public int? CommittedPoints { get; set; }
    public int? CompletedPoints { get; set; }

    public ICollection<TaskItem> Tasks { get; set; } = new List<TaskItem>();
}
