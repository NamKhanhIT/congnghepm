using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Dữ liệu điều hướng gom trong một lần gọi: không gian, dự án, số đếm cho badge và cờ vai trò.
// Sidebar dùng endpoint này thay vì gọi nhiều API mỗi lần đổi trang.
[ApiController]
[Route("api/me")]
public class MeController : ControllerBase
{
    private readonly AppDbContext _db;

    public MeController(AppDbContext db) => _db = db;

    [HttpGet("nav")]
    public async Task<IActionResult> Nav(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var now = DateTimeOffset.UtcNow;
        var vnToday = now.ToOffset(TimeSpan.FromHours(7)).Date;
        // Npgsql chỉ nhận DateTimeOffset UTC cho timestamptz.
        var endOfToday = new DateTimeOffset(vnToday.AddDays(1), TimeSpan.FromHours(7)).ToUniversalTime();
        var email = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value ?? string.Empty;

        var workspaces = await _db.WorkspaceMembers.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderBy(m => m.Workspace!.Name)
            .Select(m => new
            {
                m.WorkspaceId,
                m.Workspace!.Name,
                m.Role,
                MemberCount = _db.WorkspaceMembers.Count(x => x.WorkspaceId == m.WorkspaceId),
                ProjectCount = _db.Projects.Count(p => p.WorkspaceId == m.WorkspaceId)
            })
            .ToListAsync(ct);

        var projects = await (
            from pm in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on pm.ProjectId equals p.Id
            where pm.UserId == userId
            orderby p.Name
            select new
            {
                p.Id,
                p.WorkspaceId,
                p.Code,
                p.Name,
                pm.Role,
                OpenTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status != "done"),
                ReviewTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status == "review"),
                ActiveSprint = _db.Sprints
                    .Where(s => s.ProjectId == p.Id && s.Status == "active")
                    .Select(s => new { s.Id, s.Name, s.EndDate })
                    .FirstOrDefault()
            })
            .ToListAsync(ct);

        var myOpen = _db.Tasks.AsNoTracking().Where(t => t.AssigneeId == userId && t.Status != "done"
            && _db.ProjectMembers.Any(m => m.ProjectId == t.ProjectId && m.UserId == userId));
        var myOverdue = await myOpen.CountAsync(t => t.DueAt != null && t.DueAt < now, ct);
        var myDueToday = await myOpen.CountAsync(t => t.DueAt != null && t.DueAt >= now && t.DueAt < endOfToday, ct);
        var myOpenCount = await myOpen.CountAsync(ct);

        var unread = await _db.Notifications.AsNoTracking().CountAsync(n => n.UserId == userId && !n.IsRead, ct);
        var invitations = string.IsNullOrEmpty(email) ? 0 : await _db.ProjectInvitations.AsNoTracking()
            .CountAsync(i => i.Email == email && i.Status == "pending" && i.ExpiresAt > now, ct);

        var managed = projects.Where(p => p.Role == "manager").ToList();

        return Ok(new
        {
            workspaces = workspaces.Select(w => new { id = w.WorkspaceId, name = w.Name, role = w.Role, w.MemberCount, w.ProjectCount }),
            projects,
            counts = new
            {
                unreadNotifications = unread,
                myOpen = myOpenCount,
                myOverdue,
                myDueToday,
                awaitingReview = managed.Sum(p => p.ReviewTasks),
                pendingInvitations = invitations
            },
            isManagerAnywhere = managed.Count > 0,
            isWorkspaceOwnerAnywhere = workspaces.Any(w => w.Role == "owner"),
            isSystemAdmin = User.IsSystemAdmin()
        });
    }

    // Công việc đang "Chờ duyệt" ở các dự án mình là trưởng dự án.
    [HttpGet("review-queue")]
    public async Task<IActionResult> ReviewQueue(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var rows = await (
            from t in _db.Tasks.AsNoTracking()
            join pm in _db.ProjectMembers.AsNoTracking() on t.ProjectId equals pm.ProjectId
            join p in _db.Projects.AsNoTracking() on t.ProjectId equals p.Id
            where pm.UserId == userId && pm.Role == "manager" && t.Status == "review"
            orderby t.UpdatedAt
            select new
            {
                t.Id,
                t.ProjectId,
                ProjectCode = p.Code,
                ProjectName = p.Name,
                t.Number,
                t.Title,
                t.Priority,
                t.DueAt,
                t.UpdatedAt,
                t.AssigneeId,
                AssigneeName = _db.Users.Where(u => u.Id == t.AssigneeId).Select(u => u.FullName).FirstOrDefault(),
                Evidence = _db.TaskAttachments.Count(a => a.TaskId == t.Id),
                Commits = _db.TaskCommits.Count(c => c.TaskId == t.Id)
            })
            .Take(100)
            .ToListAsync(ct);
        return Ok(rows);
    }

    // Hoạt động gần đây: các lần chuyển trạng thái trong những dự án mình là thành viên.
    [HttpGet("activity")]
    public async Task<IActionResult> Activity([FromQuery] Guid? projectId, [FromQuery] int take = 20, CancellationToken ct = default)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        take = Math.Clamp(take, 1, 100);
        var rows = await (
            from h in _db.TaskStatusHistories.AsNoTracking()
            join t in _db.Tasks.AsNoTracking() on h.TaskId equals t.Id
            join p in _db.Projects.AsNoTracking() on t.ProjectId equals p.Id
            where _db.ProjectMembers.Any(m => m.ProjectId == p.Id && m.UserId == userId)
                  && (projectId == null || p.Id == projectId)
            orderby h.ChangedAt descending
            select new
            {
                h.Id,
                h.ChangedAt,
                h.OldStatus,
                h.NewStatus,
                ActorId = h.ChangedBy,
                ActorName = h.ChangedByUser!.FullName,
                TaskId = t.Id,
                t.Number,
                t.Title,
                ProjectId = p.Id,
                ProjectCode = p.Code,
                ProjectName = p.Name
            })
            .Take(take)
            .ToListAsync(ct);
        return Ok(rows);
    }
}
