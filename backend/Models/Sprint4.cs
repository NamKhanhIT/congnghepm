namespace QuanLyDuAn.Api.Models;

// Lần gửi nhắc việc
public class ReminderDelivery
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = string.Empty;
    public string SlotKey { get; set; } = string.Empty;
    public DateTimeOffset SentAt { get; set; } = DateTimeOffset.UtcNow;
}

// Loại nhắc việc
public static class ReminderKinds
{
    public const string Periodic = "taskReminder";
    public const string DueSoon = "taskDueSoon";
    public const string Overdue = "taskOverdue";
}
