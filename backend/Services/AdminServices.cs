using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Services;

// Trạng thái chạy của tiến trình — dùng cho màn "Tình trạng hệ thống".
public static class SystemRuntime
{
    public static readonly DateTimeOffset StartedAt = DateTimeOffset.UtcNow;
    public static DateTimeOffset? ReminderLastRunAt { get; set; }
    public static string ReminderLastStatus { get; set; } = "unknown";
    public static string? ReminderLastError { get; set; }
}

// Cấu hình bảo mật & đăng nhập đọc từ bảng system_settings.
public record SecuritySettings(
    int MinPasswordLength,
    int MaxFailedLogins,
    int LockoutMinutes,
    int SessionHours,
    int AdminElevationMinutes,
    bool AllowSelfSignup,
    string AllowedEmailDomains);

public class SystemSettingsService
{
    public static readonly SecuritySettings Defaults = new(8, 5, 15, 12, 30, true, "");

    private readonly AppDbContext _db;

    public SystemSettingsService(AppDbContext db) => _db = db;

    public async Task<Dictionary<string, JsonElement>> LoadAllAsync(CancellationToken ct = default)
    {
        var rows = await _db.SystemSettings.AsNoTracking().ToListAsync(ct);
        var result = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in rows)
        {
            try { result[row.Key] = JsonDocument.Parse(row.Value).RootElement.Clone(); }
            catch (JsonException) { /* bỏ qua giá trị hỏng, dùng mặc định */ }
        }
        return result;
    }

    public async Task<SecuritySettings> GetSecurityAsync(CancellationToken ct = default)
    {
        var all = await LoadAllAsync(ct);
        int Int(string key, int fallback) =>
            all.TryGetValue(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : fallback;
        bool Bool(string key, bool fallback) =>
            all.TryGetValue(key, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : fallback;
        string Str(string key, string fallback) =>
            all.TryGetValue(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? fallback : fallback;

        return new SecuritySettings(
            Int("security.min_password_length", Defaults.MinPasswordLength),
            Int("security.max_failed_logins", Defaults.MaxFailedLogins),
            Int("security.lockout_minutes", Defaults.LockoutMinutes),
            Int("security.session_hours", Defaults.SessionHours),
            Int("security.admin_elevation_minutes", Defaults.AdminElevationMinutes),
            Bool("security.allow_self_signup", Defaults.AllowSelfSignup),
            Str("security.allowed_email_domains", Defaults.AllowedEmailDomains));
    }

    public async Task SetAsync(string key, object value, Guid? userId, CancellationToken ct = default)
    {
        var json = JsonSerializer.Serialize(value);
        var row = await _db.SystemSettings.FirstOrDefaultAsync(s => s.Key == key, ct);
        if (row is null)
        {
            _db.SystemSettings.Add(new SystemSetting { Key = key, Value = json, UpdatedBy = userId, UpdatedAt = DateTimeOffset.UtcNow });
        }
        else
        {
            row.Value = json;
            row.UpdatedBy = userId;
            row.UpdatedAt = DateTimeOffset.UtcNow;
        }
    }

    // Email có thuộc các tên miền được phép không (rỗng = cho phép tất cả).
    public static bool EmailDomainAllowed(string email, string allowedDomains)
    {
        if (string.IsNullOrWhiteSpace(allowedDomains)) return true;
        var domain = email[(email.LastIndexOf('@') + 1)..].Trim().ToLowerInvariant();
        return allowedDomains
            .Split([',', ';', ' ', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(d => d.TrimStart('@').ToLowerInvariant())
            .Any(d => d == domain);
    }
}

// Ghi nhật ký kiểm toán. Không bao giờ ghi mật khẩu, token phiên hay nội dung công việc.
public class AuditService
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor _http;

    public AuditService(AppDbContext db, IHttpContextAccessor http)
    {
        _db = db;
        _http = http;
    }

    public static string? ClientIp(HttpContext? context)
    {
        if (context is null) return null;
        var forwarded = context.Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(forwarded))
        {
            var first = forwarded.Split(',')[0].Trim();
            if (first.Length > 0) return first.Length > 64 ? first[..64] : first;
        }
        return context.Connection.RemoteIpAddress?.ToString();
    }

    public static string? ClientAgent(HttpContext? context)
    {
        var agent = context?.Request.Headers.UserAgent.ToString();
        if (string.IsNullOrWhiteSpace(agent)) return null;
        return agent.Length > 400 ? agent[..400] : agent;
    }

    // Thêm bản ghi vào DbContext; người gọi chịu trách nhiệm SaveChanges (cùng giao dịch với thao tác).
    public AuditLog Add(
        string action,
        string? targetType = null,
        string? targetId = null,
        string? targetLabel = null,
        object? metadata = null,
        string result = "success",
        Guid? actorId = null,
        string? actorLabel = null)
    {
        var context = _http.HttpContext;
        var principal = context?.User;
        var resolvedActorId = actorId ?? principal?.UserId();
        var resolvedLabel = actorLabel
            ?? (principal?.Identity?.IsAuthenticated == true
                ? $"{principal.FindFirstValue(ClaimTypes.Name)} <{principal.FindFirstValue(ClaimTypes.Email)}>"
                : "Hệ thống");

        var log = new AuditLog
        {
            ActorId = resolvedActorId,
            ActorLabel = resolvedLabel.Length > 200 ? resolvedLabel[..200] : resolvedLabel,
            Action = action,
            TargetType = targetType,
            TargetId = targetId,
            TargetLabel = targetLabel is { Length: > 300 } ? targetLabel[..300] : targetLabel,
            Ip = ClientIp(context),
            UserAgent = ClientAgent(context),
            Metadata = metadata is null ? "{}" : JsonSerializer.Serialize(metadata),
            Result = result
        };
        _db.AuditLogs.Add(log);
        return log;
    }

    public async Task LogAsync(
        string action,
        string? targetType = null,
        string? targetId = null,
        string? targetLabel = null,
        object? metadata = null,
        string result = "success",
        Guid? actorId = null,
        string? actorLabel = null,
        CancellationToken ct = default)
    {
        Add(action, targetType, targetId, targetLabel, metadata, result, actorId, actorLabel);
        await _db.SaveChangesAsync(ct);
    }
}
