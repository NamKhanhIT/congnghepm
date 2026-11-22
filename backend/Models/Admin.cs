namespace QuanLyDuAn.Api.Models;

// Nhật ký kiểm toán: ai làm gì, với đối tượng nào, khi nào, từ đâu.
public class AuditLog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTimeOffset OccurredAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? ActorId { get; set; }
    public string ActorLabel { get; set; } = "Hệ thống";
    public string Action { get; set; } = string.Empty;
    public string? TargetType { get; set; }
    public string? TargetId { get; set; }
    public string? TargetLabel { get; set; }
    public Guid? WorkspaceId { get; set; }
    public Guid? ProjectId { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    // JSON (jsonb) — giá trị trước/sau, lý do...
    public string Metadata { get; set; } = "{}";
    public string Result { get; set; } = "success";
}

// Thông báo toàn hệ thống: banner đầu trang và/hoặc chuông thông báo.
public class SystemAnnouncement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string Severity { get; set; } = "info";      // info | warning | maintenance | critical
    public string Display { get; set; } = "banner";     // banner | bell | both
    public string Audience { get; set; } = "all";       // all | admins | workspace
    public Guid? WorkspaceId { get; set; }
    public DateTimeOffset StartsAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? EndsAt { get; set; }
    public bool Dismissible { get; set; } = true;
    public bool IsPublished { get; set; }
    public Guid CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// Cấu hình hệ thống dạng khoá / giá trị JSON.
public class SystemSetting
{
    public string Key { get; set; } = string.Empty;
    public string Value { get; set; } = "null";
    public Guid? UpdatedBy { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
