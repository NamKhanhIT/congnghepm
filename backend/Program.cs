using Npgsql;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default")));
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<AccessService>();
builder.Services.AddScoped<GitHubWebhookService>();
builder.Services.AddScoped<GitHubClient>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddScoped<ReminderService>();
builder.Services.AddScoped<FileStorageService>();
builder.Services.AddScoped<SystemSettingsService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddHttpContextAccessor();

// Quét nhắc việc mỗi phút
builder.Services.AddHostedService<ReminderScheduler>();

// Lưu trữ tệp
builder.Services.Configure<StorageOptions>(builder.Configuration.GetSection("Storage"));

var app = builder.Build();

app.UseMiddleware<SessionMiddleware>();

app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? string.Empty;
    var isPublic = path.Equals("/api/health", StringComparison.OrdinalIgnoreCase)
        || path.Equals("/api/health/ready", StringComparison.OrdinalIgnoreCase)
        || path.StartsWith("/api/webhooks/", StringComparison.OrdinalIgnoreCase)
        || path.Equals("/api/auth/login", StringComparison.OrdinalIgnoreCase)
        || path.Equals("/api/auth/register", StringComparison.OrdinalIgnoreCase)
        || path.Equals("/api/auth/config", StringComparison.OrdinalIgnoreCase);

    try
    {
        if (!isPublic && context.User.Identity?.IsAuthenticated != true)
        {
            await ApiResults.ErrorAsync(context, 401, "UNAUTHENTICATED", "Bạn cần đăng nhập để tiếp tục.");
            return;
        }

        // Bắt buộc đổi mật khẩu tạm
        if (!isPublic && context.User.MustChangePassword()
            && !path.StartsWith("/api/auth/", StringComparison.OrdinalIgnoreCase))
        {
            await ApiResults.ErrorAsync(context, 403, "PASSWORD_CHANGE_REQUIRED", "Bạn cần đặt mật khẩu mới trước khi tiếp tục.");
            return;
        }

        // Khu quản trị
        if (path.StartsWith("/api/admin", StringComparison.OrdinalIgnoreCase))
        {
            if (!context.User.IsSystemAdmin())
            {
                await ApiResults.ErrorAsync(context, 404, "NOT_FOUND", "Không tìm thấy tài nguyên.");
                return;
            }
            if (!context.User.IsAdminElevated())
            {
                await ApiResults.ErrorAsync(context, 403, "ADMIN_ELEVATION_REQUIRED", "Nhập lại mật khẩu để vào chế độ quản trị.");
                return;
            }
        }

        if (IsWriteMethod(context.Request.Method))
        {
            // Kiểm tra Origin
            if (!HasSameOrigin(context.Request))
            {
                await ApiResults.ErrorAsync(context, 403, "ORIGIN_MISMATCH", "Yêu cầu đến từ nguồn khác không được phép.");
                return;
            }
            // Kiểm tra CSRF
            if (!isPublic)
            {
                var csrfHash = context.User.CsrfHash();
                var provided = context.Request.Headers["X-CSRF-Token"].FirstOrDefault();
                if (csrfHash is null || !AuthService.CsrfMatches(csrfHash, provided))
                {
                    await ApiResults.ErrorAsync(context, 403, "CSRF_INVALID", "Thiếu hoặc sai CSRF token. Tải lại trang và thử lại.");
                    return;
                }
            }
        }

        await next();
    }
    catch (ApiException error)
    {
        await ApiResults.ErrorAsync(context, error);
    }
    catch (Exception error) when (FindPostgresError(error) is { } pg && !context.Response.HasStarted)
    {
        // Phân loại lỗi PostgreSQL theo mã SqlState
        switch (pg.SqlState)
        {
            case PostgresErrorCodes.UniqueViolation:
                await ApiResults.ErrorAsync(context, 409, "CONFLICT", "Dữ liệu bị trùng với dữ liệu đã có. Hãy kiểm tra lại.");
                break;
            case PostgresErrorCodes.ForeignKeyViolation:
            case PostgresErrorCodes.CheckViolation:
            case PostgresErrorCodes.NotNullViolation:
                await ApiResults.ErrorAsync(context, 400, "INVALID_DATA", "Dữ liệu không hợp lệ hoặc tham chiếu tới bản ghi không còn tồn tại.");
                break;
            default:
                app.Logger.LogError(error, "Lỗi cơ sở dữ liệu");
                await ApiResults.ErrorAsync(context, 500, "DATABASE_ERROR", "Lỗi cơ sở dữ liệu. Hãy thử lại sau.");
                break;
        }
    }
    catch (DbUpdateException) when (!context.Response.HasStarted)
    {
        await ApiResults.ErrorAsync(context, 409, "CONFLICT", "Thao tác xung đột với dữ liệu hiện có. Hãy tải lại và thử lại.");
    }
    catch (Exception error) when (!context.Response.HasStarted && error is not OperationCanceledException)
    {
        // Lỗi chưa lường trước: ghi log, trả JSON gọn, không lộ stack trace
        app.Logger.LogError(error, "Lỗi không xử lý được");
        await ApiResults.ErrorAsync(context, 500, "SERVER_ERROR", "Máy chủ gặp lỗi. Hãy thử lại sau.");
    }
});

// Tìm PostgresException nằm trong lỗi (có thể bị bọc trong DbUpdateException)
static PostgresException? FindPostgresError(Exception error)
{
    for (var e = error; e is not null; e = e.InnerException)
        if (e is PostgresException pg) return pg;
    return null;
}

app.MapControllers();

app.Run();

static bool IsWriteMethod(string method) =>
    method is "POST" or "PUT" or "PATCH" or "DELETE";

// Kiểm tra Origin
static bool HasSameOrigin(HttpRequest request)
{
    var origin = request.Headers.Origin.FirstOrDefault();
    if (string.IsNullOrEmpty(origin)) return true;
    if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;

    if (string.Equals(uri.Host, request.Host.Host, StringComparison.OrdinalIgnoreCase)
        && uri.Port == request.Host.Port) return true;

    var allowed = request.HttpContext.RequestServices
        .GetRequiredService<IConfiguration>()
        .GetSection("App:PublicOrigins").Get<string[]>() ?? [];
    return allowed.Any(value => string.Equals(value?.TrimEnd('/'), uri.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase));
}
