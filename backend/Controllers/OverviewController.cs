using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Màn "Tổng quan": gom số liệu công việc của mọi dự án người dùng là thành viên.
/// Chỉ đọc dữ liệu đã được phân quyền — không có đường tắt bỏ qua kiểm tra thành viên.
[ApiController]
[Route("api")]
public class OverviewController : ControllerBase
{
    private readonly AppDbContext _db;

    public OverviewController(AppDbContext db) => _db = db;

    [HttpGet("overview")]
    public async Task<ActionResult<OverviewDto>> Get(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var now = DateTimeOffset.UtcNow;

        var projectIds = await _db.ProjectMembers.AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.ProjectId)
            .ToListAsync(ct);

        var workspaceCount = await _db.WorkspaceMembers.AsNoTracking()
            .CountAsync(m => m.UserId == userId, ct);

        // Thống kê theo trạng thái trên toàn bộ task của các dự án được phép.
        var statusCounts = await _db.Tasks.AsNoTracking()
            .Where(t => projectIds.Contains(t.ProjectId))
            .GroupBy(t => t.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

        int CountOf(string status) => statusCounts.TryGetValue(status, out var count) ? count : 0;

        var totalTasks = await _db.Tasks.AsNoTracking()
            .CountAsync(t => projectIds.Contains(t.ProjectId), ct);

        var overdueTasks = await _db.Tasks.AsNoTracking()
            .CountAsync(t => projectIds.Contains(t.ProjectId) && t.Status != "done" && t.DueAt != null && t.DueAt < now, ct);

        var myTaskCount = await _db.Tasks.AsNoTracking()
            .CountAsync(t => projectIds.Contains(t.ProjectId) && t.AssigneeId == userId && t.Status != "done", ct);

        var myOverdueTasks = await _db.Tasks.AsNoTracking()
            .CountAsync(t => projectIds.Contains(t.ProjectId) && t.AssigneeId == userId && t.Status != "done" && t.DueAt != null && t.DueAt < now, ct);

        // Danh sách dự án kèm số liệu — dùng lại cùng một truy vấn với GET /api/projects.
        var projects = await (
            from pm in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on pm.ProjectId equals p.Id
            join w in _db.Workspaces.AsNoTracking() on p.WorkspaceId equals w.Id
            where pm.UserId == userId
            select new
            {
                p.Id,
                p.WorkspaceId,
                WorkspaceName = w.Name,
                p.Code,
                p.Name,
                p.Description,
                Role = pm.Role,
                TotalTasks = _db.Tasks.Count(t => t.ProjectId == p.Id),
                DoneTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status == "done"),
                OverdueTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status != "done" && t.DueAt != null && t.DueAt < now),
                MyTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.AssigneeId == userId && t.Status != "done")
            })
            .OrderBy(x => x.Name)
            .ToListAsync(ct);

        var projectSummaries = projects.Select(x => new ProjectSummaryDto(
            x.Id, x.WorkspaceId, x.WorkspaceName, x.Code, x.Name, x.Description, x.Role,
            x.TotalTasks, x.DoneTasks, x.OverdueTasks, x.MyTasks)).ToList();

        // Sprint đang chạy — mỗi dự án chỉ có tối đa một sprint active (ux_sprints_one_active).
        var activeSprints = await (
            from s in _db.Sprints.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on s.ProjectId equals p.Id
            where s.Status == "active" && projectIds.Contains(s.ProjectId)
            select new
            {
                s.Id,
                s.ProjectId,
                ProjectCode = p.Code,
                ProjectName = p.Name,
                s.Name,
                s.Goal,
                s.StartDate,
                s.EndDate,
                TotalTasks = _db.Tasks.Count(t => t.SprintId == s.Id),
                DoneTasks = _db.Tasks.Count(t => t.SprintId == s.Id && t.Status == "done")
            })
            .OrderBy(x => x.ProjectName)
            .ToListAsync(ct);

        var sprintDtos = activeSprints.Select(x => new ActiveSprintDto(
            x.Id, x.ProjectId, x.ProjectCode, x.ProjectName, x.Name, x.Goal,
            x.StartDate, x.EndDate, x.TotalTasks, x.DoneTasks)).ToList();

        return Ok(new OverviewDto(
            workspaceCount, projectSummaries.Count,
            totalTasks, CountOf("todo"), CountOf("doing"), CountOf("review"), CountOf("done"), overdueTasks,
            myTaskCount, myOverdueTasks,
            projectSummaries, sprintDtos));
    }
}
