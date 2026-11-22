namespace QuanLyDuAn.Api.Models;

// Một lần đã gửi nhắc việc. Khoá (TaskId, UserId, Kind, SlotKey) là duy nhất nên
// cùng một lượt nhắc không bao giờ được gửi hai lần, kể cả khi chạy nhiều tiến trình.
public class ReminderDelivery
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = string.Empty;
    public string SlotKey { get; set; } = string.Empty;
    public DateTimeOffset SentAt { get; set; } = DateTimeOffset.UtcNow;
}

// Các loại nhắc việc.
public static class ReminderKinds
{
    public const string Periodic = "taskReminder";
    public const string DueSoon = "taskDueSoon";
    public const string Overdue = "taskOverdue";
}
