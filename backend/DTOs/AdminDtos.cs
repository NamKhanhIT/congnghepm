namespace QuanLyDuAn.Api.DTOs;

// ---------- Quản trị hệ thống ----------

public record AdminUserRowDto(
    Guid Id, string FullName, string Email, string? Phone, string? AvatarUrl,
    string SystemRole, bool IsActive, bool TemporarilyLocked, bool EmailVerified, bool MustChangePassword,
    int WorkspaceCount, int ProjectCount,
    DateTimeOffset? LastLoginAt, DateTimeOffset CreatedAt, DateTimeOffset? DeactivatedAt, string? DeactivationReason);

public record AdminUserListResponse(IReadOnlyList<AdminUserRowDto> Items, int Page, int PageSize, int Total, AdminUserCounts Counts);
public record AdminUserCounts(int All, int Active, int Locked, int TempLocked, int Unverified, int Admins, int Inactive90);

public record AdminCreateUserRequest(
    string FullName, string Email, string? Phone, string? SystemRole,
    Guid? WorkspaceId, string? WorkspaceRole,
    string? Password, bool MustChangePassword = true);

public record AdminCreateUserResponse(AdminUserRowDto User, string? TemporaryPassword);
public record AdminUpdateUserRequest(string? FullName, string? Phone, string? SystemRole);
public record AdminLockRequest(string? Reason);
public record AdminResetPasswordRequest(string? Password);
public record AdminResetPasswordResponse(string TemporaryPassword);
public record AdminImportRequest(string Csv, bool DryRun = true);
public record AdminImportRow(int Line, string FullName, string Email, string? Phone, string SystemRole, string? Workspace, string Status, string? Message, string? TemporaryPassword);
public record AdminImportResponse(bool DryRun, int Valid, int Invalid, int Created, IReadOnlyList<AdminImportRow> Rows);

public record AdminTransferOwnerRequest(Guid UserId);

public record AdminAnnouncementDto(
    Guid Id, string Title, string Body, string Severity, string Display, string Audience, Guid? WorkspaceId, string? WorkspaceName,
    DateTimeOffset StartsAt, DateTimeOffset? EndsAt, bool Dismissible, bool IsPublished, string State,
    string CreatedByName, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public record AdminAnnouncementRequest(
    string Title, string Body, string Severity, string Display, string Audience, Guid? WorkspaceId,
    DateTimeOffset? StartsAt, DateTimeOffset? EndsAt, bool Dismissible, bool IsPublished);

public record ActiveAnnouncementDto(Guid Id, string Title, string Body, string Severity, string Display, bool Dismissible, DateTimeOffset StartsAt, DateTimeOffset? EndsAt);

public record AuditLogDto(
    Guid Id, DateTimeOffset OccurredAt, Guid? ActorId, string ActorLabel, string Action,
    string? TargetType, string? TargetId, string? TargetLabel, string? Ip, string? UserAgent, string Metadata, string Result);

public record AuditLogListResponse(IReadOnlyList<AuditLogDto> Items, int Page, int PageSize, int Total);

public record HealthCheckDto(string Key, string Name, string Status, string Summary, double? LatencyMs, IReadOnlyDictionary<string, string> Details, DateTimeOffset CheckedAt);
public record SystemHealthDto(string Overall, IReadOnlyList<HealthCheckDto> Checks, IReadOnlyDictionary<string, string> Info);

public record AdminSettingsDto(
    int MinPasswordLength, int MaxFailedLogins, int LockoutMinutes, int SessionHours, int AdminElevationMinutes,
    bool AllowSelfSignup, string AllowedEmailDomains, string SystemName, string SupportContact);
