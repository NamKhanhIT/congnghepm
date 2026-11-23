namespace QuanLyDuAn.Api.DTOs;

// Phân quyền

// Định nghĩa quyền
public record PermissionDefinitionDto(
    string Key, string Group, string Label, string Description,
    bool DefaultForManager, bool DefaultForMember);

// Ô của bảng phân quyền
public record PermissionCellDto(string Permission, bool Granted);

// Hàng của bảng phân quyền
public record PermissionMatrixRowDto(
    Guid UserId, string FullName, string Email, string Role, IReadOnlyList<PermissionCellDto> Permissions);

// Ma trận phân quyền
public record PermissionMatrixDto(
    IReadOnlyList<PermissionDefinitionDto> Definitions,
    IReadOnlyList<string> Groups,
    IReadOnlyList<PermissionMatrixRowDto> Rows,
    IReadOnlyList<string> AlwaysGranted);

// Lưu quyền thành viên
public record SetPermissionsRequest(IReadOnlyList<string> Granted, IReadOnlyList<string> Denied);

// Đổi vai trò thành viên
public record ChangeProjectRoleRequest(string Role);

// Thông báo

public record NotificationDto(
    Guid Id, string Kind, string Title, string Body,
    string? TargetKind, Guid? TargetId, Guid? ProjectId,
    string? ActorName, bool IsRead, DateTimeOffset CreatedAt);

public record NotificationListResponse(
    IReadOnlyList<NotificationDto> Items, int UnreadCount, int Page, int PageSize,
    int Total = 0, int TotalPages = 1, IReadOnlyDictionary<string, int>? Counts = null);

public record MarkNotificationsReadRequest(IReadOnlyList<Guid>? Ids);

// Nhắc việc

public record TaskReminderDto(
    Guid TaskId, string TaskCode, string TaskTitle,
    bool Enabled, int IntervalMinutes, DateTimeOffset? StartAt, DateTimeOffset? DueAt,
    DateTimeOffset? NextAt = null, DateTimeOffset? LastSentAt = null,
    bool AutoDueSoon = true, bool AutoOverdue = true, int DueSoonMinutes = 1440);

public record SetTaskReminderRequest(
    bool Enabled, int IntervalMinutes, DateTimeOffset? StartAt, bool ClearStart = false);

// Lời mời dự án

public record ProjectInvitationDto(
    Guid Id, string Email, string Role, string Status,
    string? ProjectName, string? InvitedByName, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt);

public record InviteProjectMemberRequest(string Email, string Role);

public record RespondInvitationRequest(bool Accept);

public record InvitationLookupDto(
    Guid Id, string Email, string Role, string Status,
    string ProjectName, string ProjectCode, string? InvitedByName, DateTimeOffset ExpiresAt);

// Minh chứng

public record TaskAttachmentDto(
    Guid Id, Guid TaskId, string FileName, string ContentType, int SizeBytes,
    string Kind, string? Url, string Note, string? UploadedByName, DateTimeOffset CreatedAt,
    Guid? UploadedById = null, bool CanDelete = false);

// Giới hạn tải tệp
public record AttachmentPolicyDto(
    long MaxFileBytes, int MaxFilesPerTask, long MaxBytesPerTask,
    IReadOnlyList<string> AllowedExtensions, long AvatarMaxBytes, IReadOnlyList<string> AvatarExtensions);

public record UploadAttachmentRequest(string FileName, string ContentType, string ContentBase64, string? Note);

// Hồ sơ & cài đặt

public record ProfileDto(
    Guid Id, string Email, string FullName, string? Phone, string? AvatarUrl,
    bool EmailVerified, DateTimeOffset? EmailVerifiedAt, DateTimeOffset CreatedAt);

public record UpdateProfileRequest(string? FullName, string? Phone, string? AvatarUrl);

public record UserSettingsDto(
    bool NotifyInApp, bool NotifyEmail, bool NotifyReminder,
    int DefaultReminderMinutes, int ReminderStartBeforeMinutes,
    string? QuietHoursStart, string? QuietHoursEnd,
    bool NotifyDueSoon, int DueSoonMinutes, bool NotifyOverdue);

// Cập nhật cài đặt
public record UpdateUserSettingsRequest(
    bool NotifyInApp, bool NotifyEmail, bool NotifyReminder,
    int DefaultReminderMinutes, int ReminderStartBeforeMinutes,
    string? QuietHoursStart, string? QuietHoursEnd,
    bool? NotifyDueSoon = null, int? DueSoonMinutes = null, bool? NotifyOverdue = null);

// Chuyển dự án
public record TransferProjectRequest(Guid WorkspaceId, string Code);

// Xoá dự án
public record DeleteProjectRequest(string ConfirmCode);

// Tạo không gian kèm dự án
public record CreateWorkspaceWithProjectsRequest(
    string Name, IReadOnlyList<Guid>? ProjectIds, IReadOnlyDictionary<Guid, string>? Codes);

// Kết quả tạo không gian
public record CreateWorkspaceWithProjectsResponse(WorkspaceDto Workspace, IReadOnlyList<ProjectDto> Projects);

// Thêm dự án vào không gian
public record AttachProjectsRequest(IReadOnlyList<Guid>? ProjectIds, IReadOnlyDictionary<Guid, string>? Codes);

// Dự án có thể chuyển
public record TransferableProjectDto(Guid Id, string Code, string Name, string WorkspaceName, Guid WorkspaceId);

// Kết quả gửi mã xác thực email
public record EmailVerificationResultDto(
    bool Sent, string? Code, DateTimeOffset? ExpiresAt, string Message);

// Kết quả tải avatar
public record AvatarUploadResultDto(string Url, int SizeBytes);

// Tải avatar
public record UploadAvatarRequest(string FileName, string ContentType, string ContentBase64);
