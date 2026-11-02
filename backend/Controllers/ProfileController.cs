using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Hồ sơ cá nhân và cấu hình tài khoản: avatar, điện thoại, xác thực email,
/// tuỳ chỉnh thông báo và nhắc việc.
[ApiController]
[Route("api/profile")]
public class ProfileController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly FileStorageService _storage;

    public ProfileController(AppDbContext db, FileStorageService storage)
    {
        _db = db;
        _storage = storage;
    }

    private const long AvatarMaxBytes = 2 * 1024 * 1024;

    [HttpPost("avatar")]
    /// Tải ảnh đại diện của tài khoản lên. Trả về đường dẫn để frontend đưa vào hồ sơ.
    public async Task<ActionResult<AvatarUploadResultDto>> UploadAvatar(
        [FromBody] UploadAvatarRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw ApiException.NotFound("Không tìm thấy tài khoản.");

        var base64 = request.ContentBase64 ?? string.Empty;
        if (base64.Length == 0)
            throw ApiException.BadRequest("FILE_REQUIRED", "Chưa có nội dung ảnh để tải lên.");

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(base64);
        }
        catch (FormatException)
        {
            throw ApiException.BadRequest("INVALID_FILE", "Nội dung ảnh không hợp lệ.");
        }

        if (bytes.Length == 0) throw ApiException.BadRequest("FILE_REQUIRED", "Ảnh rỗng, không thể tải lên.");
        if (bytes.Length > AvatarMaxBytes)
            throw ApiException.BadRequest("FILE_TOO_LARGE", "Ảnh đại diện phải nhỏ hơn 2 MB.");

        var contentType = (request.ContentType ?? "image/png").Trim();
        if (!contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            throw ApiException.BadRequest("INVALID_TYPE", "Ảnh đại diện phải là tệp ảnh.");

        var fileName = FileStorageService.SanitizeFileName(request.FileName ?? "avatar");
        var relativePath = await _storage.SaveAsync(
            Path.Combine("avatars", userId.ToString("N")),
            fileName,
            new MemoryStream(bytes),
            ct);

        // Xoá ảnh cũ để không tích tụ tệp rác.
        if (!string.IsNullOrEmpty(user.AvatarStoragePath))
        {
            try { _storage.Delete(user.AvatarStoragePath); } catch { /* tệp cũ đã mất, không chặn việc lưu ảnh mới */ }
        }

        user.AvatarStoragePath = relativePath;
        user.AvatarUrl = $"/api/profile/avatar/{userId}?v={Guid.NewGuid():N}";
        user.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new AvatarUploadResultDto(user.AvatarUrl, bytes.Length));
    }

    [HttpGet("avatar/{userId:guid}")]
    /// Trả về ảnh đại diện để hiển thị trực tiếp trong thẻ <img>.
    public async Task<IActionResult> GetAvatar(Guid userId, CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || string.IsNullOrEmpty(user.AvatarStoragePath))
            throw ApiException.NotFound("Không tìm thấy ảnh đại diện.");

        var stream = _storage.Open(user.AvatarStoragePath);
        if (stream is null) throw ApiException.NotFound("Không tìm thấy ảnh đại diện trên máy chủ.");

        var contentType = Path.GetExtension(user.AvatarStoragePath).ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            ".svg" => "image/svg+xml",
            _ => "application/octet-stream"
        };

        return File(stream, contentType);
    }

    [HttpGet]
    public async Task<ActionResult<ProfileDto>> Get(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw ApiException.NotFound("Không tìm thấy tài khoản.");

        return Ok(new ProfileDto(
            user.Id, user.Email, user.FullName, user.Phone, user.AvatarUrl,
            user.EmailVerifiedAt is not null, user.EmailVerifiedAt, user.CreatedAt));
    }

    [HttpPatch]
    public async Task<ActionResult<ProfileDto>> Update([FromBody] UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw ApiException.NotFound("Không tìm thấy tài khoản.");

        if (request.FullName is not null)
        {
            var name = request.FullName.Trim();
            if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Họ tên không được để trống.");
            if (name.Length > 120) throw ApiException.BadRequest("INVALID_NAME", "Họ tên quá dài.");
            user.FullName = name;
        }

        if (request.Phone is not null)
        {
            var phone = request.Phone.Trim();
            if (phone.Length > 0)
            {
                var digits = phone.Where(char.IsDigit).ToArray();
                if (digits.Length < 8 || digits.Length > 15)
                    throw ApiException.BadRequest("INVALID_PHONE", "Số điện thoại không hợp lệ.");
            }
            user.Phone = phone.Length == 0 ? null : phone;
        }

        if (request.AvatarUrl is not null)
        {
            var url = request.AvatarUrl.Trim();
            if (url.Length > 0 && !url.StartsWith("/api/", StringComparison.Ordinal) && !url.StartsWith("data:image/", StringComparison.Ordinal))
                throw ApiException.BadRequest("INVALID_AVATAR", "Ảnh đại diện phải là tệp đã tải lên trong hệ thống.");
            if (url.Length > 2048) throw ApiException.BadRequest("INVALID_AVATAR", "Đường dẫn ảnh đại diện quá dài.");
            user.AvatarUrl = url.Length == 0 ? null : url;
        }

        user.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new ProfileDto(
            user.Id, user.Email, user.FullName, user.Phone, user.AvatarUrl,
            user.EmailVerifiedAt is not null, user.EmailVerifiedAt, user.CreatedAt));
    }

    [HttpGet("settings")]
    public async Task<ActionResult<UserSettingsDto>> GetSettings(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var settings = await GetOrCreateSettingsAsync(userId, ct);
        return Ok(ToDto(settings));
    }

    [HttpPut("settings")]
    public async Task<ActionResult<UserSettingsDto>> UpdateSettings(
        [FromBody] UpdateUserSettingsRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var settings = await GetOrCreateSettingsAsync(userId, ct);

        settings.NotifyInApp = request.NotifyInApp;
        settings.NotifyEmail = request.NotifyEmail;
        settings.NotifyReminder = request.NotifyReminder;

        if (request.DefaultReminderMinutes is < 15 or > 10080)
            throw ApiException.BadRequest("INVALID_REMINDER_INTERVAL", "Chu kỳ nhắc phải từ 15 đến 10080 phút.");
        settings.DefaultReminderMinutes = request.DefaultReminderMinutes;

        if (request.ReminderStartBeforeMinutes is < 0 or > 20160)
            throw ApiException.BadRequest("INVALID_REMINDER_START", "Thời điểm bắt đầu nhắc không hợp lệ.");
        settings.ReminderStartBeforeMinutes = request.ReminderStartBeforeMinutes;

        settings.QuietHoursStart = ParseTime(request.QuietHoursStart, "quietHoursStart");
        settings.QuietHoursEnd = ParseTime(request.QuietHoursEnd, "quietHoursEnd");

        // Chỉ một đầu khung giờ im lặng thì không có tác dụng.
        if (settings.QuietHoursStart is null || settings.QuietHoursEnd is null)
        {
            settings.QuietHoursStart = null;
            settings.QuietHoursEnd = null;
        }

        settings.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Ok(ToDto(settings));
    }

    [HttpPost("email-verification/send")]
    /// Tạo mã xác thực email. Mã trả về cho frontend chỉ ở môi trường phát triển,
    /// vì hệ thống chưa cấu hình dịch vụ gửi email.
    public async Task<ActionResult<EmailVerificationResultDto>> SendEmailVerification(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw ApiException.NotFound("Không tìm thấy tài khoản.");

        if (user.EmailVerifiedAt is not null)
            return Ok(new EmailVerificationResultDto(false, null, null, "Email của bạn đã được xác thực."));

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var hash = Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code)));
        var expires = DateTimeOffset.UtcNow.AddMinutes(15);

        user.EmailVerificationCodeHash = hash;
        user.EmailVerificationExpiresAt = expires;
        user.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        var isDevelopment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") == "Development";
        return Ok(new EmailVerificationResultDto(
            true,
            isDevelopment ? code : null,
            expires,
            isDevelopment
                ? "Mã xác thực đã được tạo (môi trường phát triển). Nhập mã này để xác thực email."
                : "Mã xác thực đã được tạo. Hệ thống chưa cấu hình dịch vụ gửi email, hãy liên hệ quản trị viên."));
    }

    [HttpPost("email-verification/confirm")]
    public async Task<ActionResult<ProfileDto>> ConfirmEmailVerification(
        [FromBody] ConfirmEmailRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw ApiException.NotFound("Không tìm thấy tài khoản.");

        if (user.EmailVerifiedAt is not null)
            throw ApiException.Conflict("ALREADY_VERIFIED", "Email của bạn đã được xác thực.");

        var code = (request.Code ?? string.Empty).Trim();
        if (code.Length != 6 || !code.All(char.IsDigit))
            throw ApiException.BadRequest("INVALID_CODE", "Mã xác thực gồm 6 chữ số.");

        if (user.EmailVerificationExpiresAt is null || user.EmailVerificationExpiresAt < DateTimeOffset.UtcNow)
            throw ApiException.Conflict("CODE_EXPIRED", "Mã xác thực đã hết hạn. Hãy yêu cầu mã mới.");

        var hash = Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code)));
        if (user.EmailVerificationCodeHash is null || !CryptographicOperations.FixedTimeEquals(
                Convert.FromHexString(user.EmailVerificationCodeHash),
                Convert.FromHexString(hash)))
            throw ApiException.BadRequest("INVALID_CODE", "Mã xác thực không đúng.");

        user.EmailVerifiedAt = DateTimeOffset.UtcNow;
        user.EmailVerificationCodeHash = null;
        user.EmailVerificationExpiresAt = null;
        user.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new ProfileDto(
            user.Id, user.Email, user.FullName, user.Phone, user.AvatarUrl,
            true, user.EmailVerifiedAt, user.CreatedAt));
    }

    private async Task<UserSettings> GetOrCreateSettingsAsync(Guid userId, CancellationToken ct)
    {
        var settings = await _db.UserSettings.FirstOrDefaultAsync(s => s.UserId == userId, ct);
        if (settings is not null) return settings;

        settings = new UserSettings { UserId = userId };
        _db.UserSettings.Add(settings);
        await _db.SaveChangesAsync(ct);
        return settings;
    }

    private static TimeOnly? ParseTime(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (TimeOnly.TryParse(value.Trim(), out var parsed)) return parsed;
        throw ApiException.BadRequest("INVALID_TIME", $"Giờ trong “{field}” không hợp lệ.");
    }

    private static UserSettingsDto ToDto(UserSettings settings) => new(
        settings.NotifyInApp, settings.NotifyEmail, settings.NotifyReminder,
        settings.DefaultReminderMinutes, settings.ReminderStartBeforeMinutes,
        settings.QuietHoursStart?.ToString("HH:mm"), settings.QuietHoursEnd?.ToString("HH:mm"));
}

public record ConfirmEmailRequest(string Code);
