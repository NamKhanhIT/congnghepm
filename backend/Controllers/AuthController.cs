using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AuthService _auth;

    public AuthController(AuthService auth) => _auth = auth;

    // Cấu hình công khai cho trang đăng nhập: có cho tự đăng ký không, độ dài mật khẩu tối thiểu.
    [HttpGet("config")]
    public async Task<ActionResult<AuthConfigDto>> Config(CancellationToken ct)
        => Ok(await _auth.GetPublicConfigAsync(ct));

    [HttpPost("register")]
    public async Task<ActionResult<UserDto>> Register([FromBody] RegisterRequest request, CancellationToken ct)
    {
        var user = await _auth.RegisterAsync(request, ct);
        return Ok(user);
    }

    [HttpPost("login")]
    public async Task<ActionResult<SessionDto>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var (user, sessionToken, csrfToken) = await _auth.LoginAsync(request, ct);
        SetSessionCookies(sessionToken, csrfToken);
        return Ok(new SessionDto(user, csrfToken));
    }

    [HttpGet("me")]
    public async Task<ActionResult<SessionDto>> Me(CancellationToken ct)
    {
        var userId = User.UserId();
        if (userId is null) throw ApiException.Unauthorized();
        var user = await _auth.GetUserAsync(userId.Value, User.SessionId(), ct);
        if (user is null) throw ApiException.Unauthorized();

        // Cookie CSRF đã cấp cho JavaScript đọc; backend tự kiểm tra hash khi ghi.
        var csrf = Request.Cookies[AuthService.CsrfCookieName] ?? string.Empty;
        return Ok(new SessionDto(user, csrf));
    }

    // Đổi mật khẩu — dùng cho cả "bắt buộc đổi ở lần đăng nhập đầu" và tab Bảo mật.
    [HttpPost("change-password")]
    public async Task<ActionResult<UserDto>> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        return Ok(await _auth.ChangePasswordAsync(userId, User.SessionId(), request, ct));
    }

    // Phiên đăng nhập của chính người dùng (tab Bảo mật).
    [HttpGet("sessions")]
    public async Task<IActionResult> Sessions([FromServices] AppDbContext db, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var current = User.SessionId();
        var now = DateTimeOffset.UtcNow;
        var rows = await db.Sessions.AsNoTracking()
            .Where(s => s.UserId == userId && s.RevokedAt == null && s.ExpiresAt > now)
            .OrderByDescending(s => s.LastSeenAt ?? s.CreatedAt)
            .Select(s => new { s.Id, s.Ip, s.UserAgent, s.CreatedAt, s.LastSeenAt, s.ExpiresAt, Current = s.Id == current })
            .ToListAsync(ct);
        return Ok(rows);
    }

    [HttpDelete("sessions/{id:guid}")]
    public async Task<IActionResult> RevokeOwnSession(Guid id, [FromServices] AppDbContext db, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var session = await db.Sessions.FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId, ct)
            ?? throw ApiException.NotFound("Không tìm thấy phiên đăng nhập.");
        session.RevokedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // Vào chế độ quản trị: nhập lại mật khẩu.
    [HttpPost("elevate")]
    public async Task<ActionResult<UserDto>> Elevate([FromBody] ElevateRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var sessionId = User.SessionId() ?? throw ApiException.Unauthorized();
        return Ok(await _auth.ElevateAsync(userId, sessionId, request.Password, ct));
    }

    [HttpPost("leave-admin")]
    public async Task<IActionResult> LeaveAdmin(CancellationToken ct)
    {
        var sessionId = User.SessionId();
        if (sessionId is not null) await _auth.LeaveAdminModeAsync(sessionId.Value, ct);
        return NoContent();
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        var sessionId = User.SessionId();
        if (sessionId is not null) await _auth.RevokeSessionAsync(sessionId.Value, ct);
        Response.Cookies.Delete(AuthService.SessionCookieName);
        Response.Cookies.Delete(AuthService.CsrfCookieName);
        return NoContent();
    }

    private void SetSessionCookies(string sessionToken, string csrfToken)
    {
        var secure = Request.IsHttps;
        Response.Cookies.Append(AuthService.SessionCookieName, sessionToken, new CookieOptions
        {
            HttpOnly = true,
            Secure = secure,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            IsEssential = true
        });
        // Cookie CSRF cùng origin để JavaScript đọc và gửi kèm header.
        Response.Cookies.Append(AuthService.CsrfCookieName, csrfToken, new CookieOptions
        {
            HttpOnly = false,
            Secure = secure,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            IsEssential = true
        });
    }
}
