namespace QuanLyDuAn.Api.Models;

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public string? Phone { get; set; }
    public string? AvatarUrl { get; set; }
    public string? AvatarStoragePath { get; set; }
    public DateTimeOffset? EmailVerifiedAt { get; set; }
    public string? EmailVerificationCodeHash { get; set; }
    public DateTimeOffset? EmailVerificationExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    // ---- Quản trị hệ thống (004_admin.sql) ----
    // 'user' hoặc 'admin'. Không ảnh hưởng quyền trong dự án: admin không mặc nhiên là thành viên dự án nào.
    public string SystemRole { get; set; } = "user";
    public bool MustChangePassword { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
    public DateTimeOffset? LastLoginAt { get; set; }
    public DateTimeOffset? DeactivatedAt { get; set; }
    public Guid? DeactivatedBy { get; set; }
    public string? DeactivationReason { get; set; }
    public Guid? CreatedBy { get; set; }

    public bool IsSystemAdmin => SystemRole == "admin";

    public ICollection<Session> Sessions { get; set; } = new List<Session>();
    public UserSettings? Settings { get; set; }
}

public class Session
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public string CsrfHash { get; set; } = string.Empty;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // ---- 004_admin.sql ----
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }
    // Hạn "chế độ quản trị" sau khi admin nhập lại mật khẩu.
    public DateTimeOffset? AdminElevatedUntil { get; set; }
}
