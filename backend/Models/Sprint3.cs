namespace QuanLyDuAn.Api.Models;

// Hồ sơ và cấu hình cá nhân của một tài khoản.
public class UserSettings
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public bool NotifyInApp { get; set; } = true;
    public bool NotifyEmail { get; set; }
    public bool NotifyReminder { get; set; } = true;
    public int DefaultReminderMinutes { get; set; } = 120;
    public int ReminderStartBeforeMinutes { get; set; } = 240;
    public TimeOnly? QuietHoursStart { get; set; }
    public TimeOnly? QuietHoursEnd { get; set; }
    // Sprint 4: nhắc gần hạn / quá hạn tự động cho người phụ trách.
    public bool NotifyDueSoon { get; set; } = true;
    public int DueSoonMinutes { get; set; } = 1440;
    public bool NotifyOverdue { get; set; } = true;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// Ghi đè một quyền cụ thể cho một thành viên trong một dự án.
public class ProjectPermission
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Permission { get; set; } = string.Empty;
    public bool Granted { get; set; } = true;
    public Guid? GrantedBy { get; set; }
    public User? GrantedByUser { get; set; }
    public DateTimeOffset GrantedAt { get; set; } = DateTimeOffset.UtcNow;
}

// Thông báo trong ứng dụng. Bấm vào sẽ mở thẳng tài nguyên đích.
public class Notification
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Kind { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string? TargetKind { get; set; }
    public Guid? TargetId { get; set; }
    public Guid? ProjectId { get; set; }
    public Project? Project { get; set; }
    public Guid? ActorId { get; set; }
    public User? Actor { get; set; }
    public bool IsRead { get; set; }
    public DateTimeOffset? ReadAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// Nhắc việc liên tục cho một người dùng trên một công việc.
public class TaskReminder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TaskId { get; set; }
    public TaskItem? Task { get; set; }
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public bool Enabled { get; set; } = true;
    public int IntervalMinutes { get; set; } = 120;
    public DateTimeOffset? StartAt { get; set; }
    public long LastSlot { get; set; } = -1;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// Lời mời tham gia dự án, gửi qua module thông báo.
public class ProjectInvitation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }
    public string Email { get; set; } = string.Empty;
    public string Role { get; set; } = "member";
    public string TokenHash { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public Guid InvitedBy { get; set; }
    public User? InvitedByUser { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RespondedAt { get; set; }
    public Guid? RespondedBy { get; set; }
}

// Minh chứng kèm theo khi báo hoàn thành công việc (ảnh hoặc tệp).
public class TaskAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TaskId { get; set; }
    public TaskItem? Task { get; set; }
    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public int SizeBytes { get; set; }
    public string StoragePath { get; set; } = string.Empty;
    public string Kind { get; set; } = "file";
    public string? Url { get; set; }
    public string Note { get; set; } = string.Empty;
    public Guid UploadedBy { get; set; }
    public User? UploadedByUser { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
