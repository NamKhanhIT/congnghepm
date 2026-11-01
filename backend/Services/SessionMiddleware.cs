using System.Security.Claims;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Services;

/// Đọc session từ cookie, gắn user vào HttpContext.User và kiểm tra CSRF cho request ghi.
/// </summary>
public class SessionMiddleware
{
    private readonly RequestDelegate _next;

    public SessionMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext context, AppDbContext db)
    {
        var sessionToken = context.Request.Cookies[AuthService.SessionCookieName];
        if (!string.IsNullOrEmpty(sessionToken))
        {
            var session = await db.Sessions
                .Include(s => s.User)
                .FirstOrDefaultAsync(s =>
                    s.TokenHash == AuthService.HashToken(sessionToken)
                    && s.RevokedAt == null
                    && s.ExpiresAt > DateTimeOffset.UtcNow);

            if (session?.User is { IsActive: true })
            {
                var claims = new List<Claim>
                {
                    new(ClaimTypes.NameIdentifier, session.User.Id.ToString()),
                    new(ClaimTypes.Name, session.User.FullName),
                    new(ClaimTypes.Email, session.User.Email)
                };
                claims.Add(new Claim("session_id", session.Id.ToString()));
                claims.Add(new Claim("csrf_hash", session.CsrfHash));
                context.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "session"));
            }
        }

        await _next(context);
    }
}

public static class SessionAccessor
{
    public static Guid? UserId(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static Guid? SessionId(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue("session_id");
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static string? CsrfHash(this ClaimsPrincipal user) => user.FindFirstValue("csrf_hash");
}
