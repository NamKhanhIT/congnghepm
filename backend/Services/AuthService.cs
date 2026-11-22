using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Quản lý tài khoản, phiên đăng nhập và CSRF. Chỉ lưu hash mật khẩu, hash token phiên và hash CSRF trong database.
public class AuthService
{
    public const string SessionCookieName = "qlda_session";
    public const string CsrfCookieName = "qlda_csrf";
    public const int MaxPasswordLength = 128;

    private readonly AppDbContext _db;
    private readonly SystemSettingsService _settings;
    private readonly AuditService _audit;
    private readonly IHttpContextAccessor _http;
    private readonly IPasswordHasher<User> _hasher = new PasswordHasher<User>();

    public AuthService(AppDbContext db, SystemSettingsService settings, AuditService audit, IHttpContextAccessor http)
    {
        _db = db;
        _settings = settings;
        _audit = audit;
        _http = http;
    }

    public static string HashToken(string token) => Sha256Hex(token);

    public static string Sha256Hex(string value)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    public static UserDto ToDto(User user, Session? session = null)
    {
        var elevated = user.IsSystemAdmin && session?.AdminElevatedUntil is { } until && until > DateTimeOffset.UtcNow;
        return new UserDto(
            user.Id, user.Email, user.FullName, user.AvatarUrl,
            user.SystemRole, user.MustChangePassword,
            elevated, elevated ? session!.AdminElevatedUntil : null);
    }

    public string HashPassword(User user, string password) => _hasher.HashPassword(user, password);

    // Kiểm tra độ dài theo OWASP: tối thiểu theo cấu hình, tối đa đủ dài cho passphrase, không ép tổ hợp ký tự.
    public static void ValidatePassword(string password, int minLength)
    {
        if (string.IsNullOrEmpty(password) || password.Length < minLength)
            throw ApiException.BadRequest("WEAK_PASSWORD", $"Mật khẩu phải có ít nhất {minLength} ký tự.");
        if (password.Length > MaxPasswordLength)
            throw ApiException.BadRequest("PASSWORD_TOO_LONG", $"Mật khẩu tối đa {MaxPasswordLength} ký tự.");
    }

    public async Task<AuthConfigDto> GetPublicConfigAsync(CancellationToken ct = default)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var all = await _settings.LoadAllAsync(ct);
        string Str(string key, string fallback) =>
            all.TryGetValue(key, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String ? v.GetString() ?? fallback : fallback;
        return new AuthConfigDto(
            security.AllowSelfSignup,
            security.MinPasswordLength,
            Str("general.system_name", "Hệ thống quản lý dự án"),
            Str("general.support_contact", "Liên hệ trưởng nhóm hoặc quản trị viên"));
    }

    public async Task<UserDto> RegisterAsync(RegisterRequest request, CancellationToken ct = default)
    {
        var security = await _settings.GetSecurityAsync(ct);
        if (!security.AllowSelfSignup)
            throw ApiException.Forbidden("Hệ thống đang tắt tự đăng ký. Hãy liên hệ quản trị viên để được cấp tài khoản.");

        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            throw ApiException.BadRequest("INVALID_EMAIL", "Email không hợp lệ.");
        if (!SystemSettingsService.EmailDomainAllowed(email, security.AllowedEmailDomains))
            throw ApiException.BadRequest("EMAIL_DOMAIN_NOT_ALLOWED", "Tên miền email này không được phép đăng ký.");
        if (string.IsNullOrWhiteSpace(request.FullName))
            throw ApiException.BadRequest("INVALID_NAME", "Họ tên không được để trống.");
        ValidatePassword(request.Password ?? string.Empty, security.MinPasswordLength);

        var exists = await _db.Users.AnyAsync(u => u.Email == email, ct);
        if (exists)
            throw ApiException.Conflict("EMAIL_TAKEN", "Không thể tạo tài khoản với email này.");

        var user = new User { Email = email, FullName = request.FullName.Trim() };
        user.PasswordHash = _hasher.HashPassword(user, request.Password!);
        _db.Users.Add(user);
        _audit.Add("auth.register", "user", user.Id.ToString(), user.Email, actorId: user.Id, actorLabel: $"{user.FullName} <{user.Email}>");
        await _db.SaveChangesAsync(ct);
        return ToDto(user);
    }

    public async Task<(UserDto User, string SessionToken, string CsrfToken)> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        var now = DateTimeOffset.UtcNow;

        // Thông báo chung cho sai email, sai mật khẩu và tài khoản đã khoá — không tiết lộ tài khoản tồn tại.
        var invalid = ApiException.Unauthorized("Email hoặc mật khẩu không đúng.");
        if (user is null) throw invalid;

        // Khoá tạm theo tài khoản (không theo IP) sau nhiều lần sai liên tiếp.
        if (user.LockedUntil is { } lockedUntil && lockedUntil > now)
            throw new ApiException(429, "TOO_MANY_ATTEMPTS", "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.");

        var verify = _hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password ?? string.Empty);
        if (verify == PasswordVerificationResult.Failed)
        {
            user.FailedLoginCount += 1;
            var locked = false;
            if (security.MaxFailedLogins > 0 && user.FailedLoginCount >= security.MaxFailedLogins)
            {
                user.LockedUntil = now.AddMinutes(Math.Max(1, security.LockoutMinutes));
                user.FailedLoginCount = 0;
                locked = true;
            }
            _audit.Add(locked ? "auth.login.locked" : "auth.login.failed", "user", user.Id.ToString(), user.Email,
                result: "failure", actorId: user.Id, actorLabel: $"{user.FullName} <{user.Email}>");
            await _db.SaveChangesAsync(ct);
            throw invalid;
        }

        if (!user.IsActive)
        {
            _audit.Add("auth.login.blocked", "user", user.Id.ToString(), user.Email,
                result: "failure", actorId: user.Id, actorLabel: $"{user.FullName} <{user.Email}>");
            await _db.SaveChangesAsync(ct);
            throw invalid;
        }

        if (verify == PasswordVerificationResult.SuccessRehashNeeded)
            user.PasswordHash = _hasher.HashPassword(user, request.Password!);

        user.FailedLoginCount = 0;
        user.LockedUntil = null;
        user.LastLoginAt = now;

        var context = _http.HttpContext;
        var sessionToken = NewToken();
        var csrfToken = NewToken();
        var session = new Session
        {
            UserId = user.Id,
            TokenHash = HashToken(sessionToken),
            CsrfHash = HashToken(csrfToken),
            ExpiresAt = now.AddHours(Math.Clamp(security.SessionHours, 1, 24 * 30)),
            Ip = AuditService.ClientIp(context),
            UserAgent = AuditService.ClientAgent(context),
            LastSeenAt = now
        };
        _db.Sessions.Add(session);
        _audit.Add("auth.login", "user", user.Id.ToString(), user.Email, actorId: user.Id, actorLabel: $"{user.FullName} <{user.Email}>");
        await _db.SaveChangesAsync(ct);
        return (ToDto(user, session), sessionToken, csrfToken);
    }

    public async Task<Session?> FindActiveSessionAsync(string sessionToken, CancellationToken ct = default)
    {
        var hash = HashToken(sessionToken);
        var now = DateTimeOffset.UtcNow;
        return await _db.Sessions
            .Include(s => s.User)
            .FirstOrDefaultAsync(s => s.TokenHash == hash && s.RevokedAt == null && s.ExpiresAt > now, ct);
    }

    public async Task<UserDto?> GetUserAsync(Guid userId, Guid? sessionId = null, CancellationToken ct = default)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return null;
        Session? session = null;
        if (sessionId is not null)
            session = await _db.Sessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sessionId, ct);
        return ToDto(user, session);
    }

    // Người dùng tự đổi mật khẩu (kể cả khi đang bị buộc đổi ở lần đăng nhập đầu).
    // Các phiên khác bị thu hồi; phiên hiện tại được giữ lại.
    public async Task<UserDto> ChangePasswordAsync(Guid userId, Guid? currentSessionId, ChangePasswordRequest request, CancellationToken ct = default)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct) ?? throw ApiException.Unauthorized();
        await VerifyPasswordWithLockoutAsync(user, request.CurrentPassword, security, currentSessionId,
            "auth.password.change_failed", "Mật khẩu hiện tại không đúng.", ct);
        ValidatePassword(request.NewPassword ?? string.Empty, security.MinPasswordLength);
        if (request.NewPassword == request.CurrentPassword)
            throw ApiException.BadRequest("SAME_PASSWORD", "Mật khẩu mới phải khác mật khẩu hiện tại.");

        user.PasswordHash = _hasher.HashPassword(user, request.NewPassword!);
        user.MustChangePassword = false;
        user.UpdatedAt = DateTimeOffset.UtcNow;

        var now = DateTimeOffset.UtcNow;
        var others = await _db.Sessions
            .Where(s => s.UserId == userId && s.RevokedAt == null && s.Id != currentSessionId)
            .ToListAsync(ct);
        foreach (var s in others) s.RevokedAt = now;

        _audit.Add("auth.password.changed", "user", user.Id.ToString(), user.Email, new { revokedSessions = others.Count });
        await _db.SaveChangesAsync(ct);
        Session? current = currentSessionId is null ? null : await _db.Sessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == currentSessionId, ct);
        return ToDto(user, current);
    }

    // Vào "chế độ quản trị": admin nhập lại mật khẩu, phiên được đánh dấu nâng quyền có thời hạn.
    public async Task<UserDto> ElevateAsync(Guid userId, Guid sessionId, string password, CancellationToken ct = default)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct) ?? throw ApiException.Unauthorized();
        if (!user.IsSystemAdmin)
            throw ApiException.Forbidden("Tài khoản này không có vai trò quản trị hệ thống.");
        var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct) ?? throw ApiException.Unauthorized();

        await VerifyPasswordWithLockoutAsync(user, password, security, sessionId, "admin.elevate", "Mật khẩu không đúng.", ct);

        session.AdminElevatedUntil = DateTimeOffset.UtcNow.AddMinutes(Math.Clamp(security.AdminElevationMinutes, 5, 8 * 60));
        _audit.Add("admin.elevate", "user", user.Id.ToString(), user.Email, new { until = session.AdminElevatedUntil });
        await _db.SaveChangesAsync(ct);
        return ToDto(user, session);
    }

    // Kiểm tra lại mật khẩu khi đã đăng nhập (vào chế độ quản trị, đổi mật khẩu).
    // Dùng chung bộ đếm sai và khoá tạm với đăng nhập; khi bị khoá thì thu hồi luôn phiên hiện tại
    // để kẻ đã chiếm phiên không thể dò mật khẩu tiếp.
    private async Task VerifyPasswordWithLockoutAsync(
        User user, string? password, SecuritySettings security, Guid? sessionId,
        string failureAction, string wrongMessage, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        if (user.LockedUntil is { } lockedUntil && lockedUntil > now)
            throw new ApiException(429, "TOO_MANY_ATTEMPTS", "Bạn đã nhập sai quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.");

        if (_hasher.VerifyHashedPassword(user, user.PasswordHash, password ?? string.Empty) != PasswordVerificationResult.Failed)
        {
            if (user.FailedLoginCount != 0) user.FailedLoginCount = 0;
            return;
        }

        user.FailedLoginCount += 1;
        var locked = security.MaxFailedLogins > 0 && user.FailedLoginCount >= security.MaxFailedLogins;
        if (locked)
        {
            user.LockedUntil = now.AddMinutes(Math.Max(1, security.LockoutMinutes));
            user.FailedLoginCount = 0;
            if (sessionId is not null)
            {
                var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct);
                if (session is not null) session.RevokedAt = now;
            }
        }
        _audit.Add(failureAction, "user", user.Id.ToString(), user.Email, new { locked }, result: "failure");
        await _db.SaveChangesAsync(ct);

        if (locked)
            throw new ApiException(429, "TOO_MANY_ATTEMPTS", "Bạn đã nhập sai quá nhiều lần nên phiên đã bị đăng xuất. Vui lòng đợi vài phút rồi đăng nhập lại.");
        throw ApiException.BadRequest("WRONG_PASSWORD", wrongMessage);
    }

    public async Task LeaveAdminModeAsync(Guid sessionId, CancellationToken ct = default)
    {
        var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct);
        if (session is null) return;
        session.AdminElevatedUntil = null;
        await _db.SaveChangesAsync(ct);
    }

    public async Task RevokeSessionAsync(Guid sessionId, CancellationToken ct = default)
    {
        var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct);
        if (session is null) return;
        session.RevokedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
    }

    // So khớp CSRF bằng hash, dùng phép so sánh cố định thời gian.
    public static bool CsrfMatches(string expectedHash, string? providedToken)
    {
        if (string.IsNullOrEmpty(providedToken)) return false;
        var providedHash = Sha256Hex(providedToken);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expectedHash),
            Encoding.ASCII.GetBytes(providedHash));
    }
}
