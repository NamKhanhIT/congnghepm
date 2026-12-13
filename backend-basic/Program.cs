using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;

var builder = WebApplication.CreateBuilder(args);

// 1. Đăng ký các dịch vụ
builder.Services.AddControllers()
    // Body JSON sai kiểu/thiếu trường -> trả 400 kèm thông báo tiếng Việt
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = context =>
        new Microsoft.AspNetCore.Mvc.BadRequestObjectResult(new
        {
            message = "Dữ liệu gửi lên không hợp lệ.",
            fields = context.ModelState.Where(x => x.Value!.Errors.Count > 0).Select(x => x.Key)
        }));
builder.Services.AddDbContext<BasicDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default")));

// HttpClient dùng để gọi API công khai của GitHub (GitHub bắt buộc có User-Agent)
builder.Services.AddHttpClient("github", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["GitHubApiUrl"] ?? "https://api.github.com/");
    client.DefaultRequestHeaders.UserAgent.ParseAdd("QuanLyDuAn-Basic");
    client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
    client.Timeout = TimeSpan.FromSeconds(10);
});

// Cho phép frontend Next.js (cổng 3000) gọi sang
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:3000").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

// 2. Lỗi không lường trước thì trả JSON tiếng Việt thay vì trang lỗi
app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    context.Response.StatusCode = 500;
    await context.Response.WriteAsJsonAsync(new { message = "Lỗi máy chủ, xem log trong terminal để biết chi tiết." });
}));

app.UseCors();

// 3. Xác định "người đang dùng" từ header X-User-Id.
// Bản rút gọn nên không có đăng nhập. Backend thật đọc cookie phiên (session) sau khi đăng nhập.
app.Use(async (context, next) =>
{
    var header = context.Request.Headers["X-User-Id"].ToString();
    if (!Guid.TryParse(header, out var userId))
    {
        context.Response.StatusCode = 401;
        await context.Response.WriteAsJsonAsync(new { message = "Thiếu header X-User-Id (id người dùng)." });
        return;
    }

    var db = context.RequestServices.GetRequiredService<BasicDbContext>();
    if (!await db.Users.AnyAsync(u => u.Id == userId))
    {
        context.Response.StatusCode = 401;
        await context.Response.WriteAsJsonAsync(new { message = "Không tìm thấy người dùng có id này." });
        return;
    }

    context.Items["UserId"] = userId; // controller lấy ra qua thuộc tính Me
    await next();
});

app.MapControllers();
app.Run();
