using Microsoft.AspNetCore.Mvc;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AuthService _auth;

    public AuthController(AuthService auth) => _auth = auth;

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
        var user = await _auth.GetUserAsync(userId.Value, ct);
        if (user is null) throw ApiException.Unauthorized();

        // Cookie CSRF đã cấp cho JavaScript đọc; backend tự kiểm tra hash khi ghi.
        var csrf = Request.Cookies[AuthService.CsrfCookieName] ?? string.Empty;
        return Ok(new SessionDto(user, csrf));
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
