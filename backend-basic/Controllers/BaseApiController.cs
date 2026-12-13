using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;

namespace QuanLyDuAn.Basic.Controllers;

// Lớp cha cho mọi controller: giữ DbContext và vài hàm kiểm tra quyền dùng chung
[ApiController]
public abstract class BaseApiController(BasicDbContext db) : ControllerBase
{
    protected readonly BasicDbContext Db = db;

    // Id người đang gọi API (middleware trong Program.cs đã đọc từ header X-User-Id)
    protected Guid Me => (Guid)HttpContext.Items["UserId"]!;

    // Có phải thành viên dự án không?
    protected Task<bool> IsMemberAsync(Guid projectId) =>
        Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == Me);

    // Có phải trưởng dự án (manager) không?
    protected Task<bool> IsManagerAsync(Guid projectId) =>
        Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == Me && m.Role == "manager");

    // Trả lỗi dạng { "message": "..." } cho gọn
    protected ObjectResult Error(int statusCode, string message) =>
        StatusCode(statusCode, new { message });
}
