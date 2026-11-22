using System.Security.Claims;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Services;

// Đọc session từ cookie, gắn user vào HttpContext.User và kiểm tra CSRF cho request ghi.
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
                var now = DateTimeOffset.UtcNow;
                var claims = new List<Claim>
                {
                    new(ClaimTypes.NameIdentifier, session.User.Id.ToString()),
                    new(ClaimTypes.Name, session.User.FullName),
                    new(ClaimTypes.Email, session.User.Email)
                };
                claims.Add(new Claim("session_id", session.Id.ToString()));
                claims.Add(new Claim("csrf_hash", session.CsrfHash));
                claims.Add(new Claim("system_role", session.User.SystemRole));
                if (session.User.MustChangePassword) claims.Add(new Claim("must_change_password", "true"));
                if (session.User.IsSystemAdmin && session.AdminElevatedUntil is { } until && until > now)
                    claims.Add(new Claim("admin_elevated", "true"));
                context.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "session"));

                // Cập nhật "hoạt động lần cuối" tối đa 5 phút/lần để không ghi DB ở mọi request.
                if (session.LastSeenAt is null || now - session.LastSeenAt.Value > TimeSpan.FromMinutes(5))
                {
                    await db.Sessions.Where(s => s.Id == session.Id)
                        .ExecuteUpdateAsync(u => u.SetProperty(s => s.LastSeenAt, now));
                }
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

    public static bool IsSystemAdmin(this ClaimsPrincipal user) => user.FindFirstValue("system_role") == "admin";

    // Admin đã nhập lại mật khẩu và còn trong thời hạn chế độ quản trị.
    public static bool IsAdminElevated(this ClaimsPrincipal user) => user.IsSystemAdmin() && user.FindFirstValue("admin_elevated") == "true";

    public static bool MustChangePassword(this ClaimsPrincipal user) => user.FindFirstValue("must_change_password") == "true";
}
