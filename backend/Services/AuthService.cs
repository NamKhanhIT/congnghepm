using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

/// Quản lý tài khoản, phiên đăng nhập và CSRF.
/// Chỉ lưu hash mật khẩu, hash token phiên và hash CSRF trong database.
/// </summary>
public class AuthService
{
    public const string SessionCookieName = "qlda_session";
    public const string CsrfCookieName = "qlda_csrf";
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(12);

    private readonly AppDbContext _db;
    private readonly IPasswordHasher<User> _hasher = new PasswordHasher<User>();

    public AuthService(AppDbContext db) => _db = db;

    public static string HashToken(string token) => Sha256Hex(token);

    public static string Sha256Hex(string value)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    public async Task<UserDto> RegisterAsync(RegisterRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            throw ApiException.BadRequest("INVALID_EMAIL", "Email không hợp lệ.");
        if (string.IsNullOrWhiteSpace(request.FullName))
            throw ApiException.BadRequest("INVALID_NAME", "Họ tên không được để trống.");
        if (request.Password.Length < 8)
            throw ApiException.BadRequest("WEAK_PASSWORD", "Mật khẩu phải có ít nhất 8 ký tự.");

        var exists = await _db.Users.AnyAsync(u => u.Email == email, ct);
        if (exists)
            throw ApiException.Conflict("EMAIL_TAKEN", "Email này đã được dùng để đăng ký.");

        var user = new User { Email = email, FullName = request.FullName.Trim() };
        user.PasswordHash = _hasher.HashPassword(user, request.Password);
        _db.Users.Add(user);
        await _db.SaveChangesAsync(ct);
        return new UserDto(user.Id, user.Email, user.FullName, user.AvatarUrl);
    }

    public async Task<(UserDto User, string SessionToken, string CsrfToken)> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        // Thông báo chung cho sai email lẫn sai mật khẩu, không tiết lộ tài khoản tồn tại.
        var invalid = ApiException.Unauthorized("Email hoặc mật khẩu không đúng.");
        if (user is null) throw invalid;
        if (!user.IsActive) throw ApiException.Forbidden("Tài khoản đã bị vô hiệu hóa.");
        if (_hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password) == PasswordVerificationResult.Failed)
            throw invalid;

        var sessionToken = NewToken();
        var csrfToken = NewToken();
        _db.Sessions.Add(new Session
        {
            UserId = user.Id,
            TokenHash = HashToken(sessionToken),
            CsrfHash = HashToken(csrfToken),
            ExpiresAt = DateTimeOffset.UtcNow.Add(SessionLifetime)
        });
        await _db.SaveChangesAsync(ct);
        return (new UserDto(user.Id, user.Email, user.FullName, user.AvatarUrl), sessionToken, csrfToken);
    }

    public async Task<Session?> FindActiveSessionAsync(string sessionToken, CancellationToken ct = default)
    {
        var hash = HashToken(sessionToken);
        var now = DateTimeOffset.UtcNow;
        return await _db.Sessions
            .Include(s => s.User)
            .FirstOrDefaultAsync(s => s.TokenHash == hash && s.RevokedAt == null && s.ExpiresAt > now, ct);
    }

    public async Task<UserDto?> GetUserAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        return user is null ? null : new UserDto(user.Id, user.Email, user.FullName, user.AvatarUrl);
    }

    public async Task RevokeSessionAsync(Guid sessionId, CancellationToken ct = default)
    {
        var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct);
        if (session is null) return;
        session.RevokedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
    }

    /// So khớp CSRF bằng hash, dùng phép so sánh cố định thời gian.
    public static bool CsrfMatches(string expectedHash, string? providedToken)
    {
        if (string.IsNullOrEmpty(providedToken)) return false;
        var providedHash = Sha256Hex(providedToken);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expectedHash),
            Encoding.ASCII.GetBytes(providedHash));
    }
}
