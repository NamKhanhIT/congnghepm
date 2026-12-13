using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

[Route("api/projects")]
public class ProjectsController(BasicDbContext db) : BaseApiController(db)
{
    // GET /api/projects -> các dự án mà mình là thành viên
    [HttpGet]
    public async Task<IActionResult> GetMyProjects()
    {
        // Cú pháp truy vấn LINQ (giống SQL): JOIN projects với project_members
        var projects = await (
            from p in Db.Projects
            join m in Db.ProjectMembers on p.Id equals m.ProjectId
            where m.UserId == Me
            orderby p.Name
            select new { p.Id, p.Code, p.Name, p.Description, MyRole = m.Role }
        ).ToListAsync();

        return Ok(projects);
    }

    // GET /api/projects/{id} -> chi tiết dự án + danh sách thành viên
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var project = await Db.Projects.FirstOrDefaultAsync(p => p.Id == id);
        if (project == null) return Error(404, "Không tìm thấy dự án.");
        if (!await IsMemberAsync(id)) return Error(403, "Bạn không phải thành viên dự án này.");

        var members = await (
            from m in Db.ProjectMembers
            join u in Db.Users on m.UserId equals u.Id
            where m.ProjectId == id
            select new { u.Id, u.FullName, u.Email, m.Role }
        ).ToListAsync();

        var taskCount = await Db.Tasks.CountAsync(t => t.ProjectId == id);

        return Ok(new { project.Id, project.WorkspaceId, project.Code, project.Name, project.Description, taskCount, members });
    }

    // POST /api/projects -> tạo dự án, người tạo thành trưởng dự án
    [HttpPost]
    public async Task<IActionResult> Create(CreateProjectRequest req)
    {
        var code = (req.Code ?? "").Trim().ToUpper();
        var name = (req.Name ?? "").Trim();
        if (name == "") return Error(400, "Tên dự án không được để trống.");
        if (!Regex.IsMatch(code, "^[A-Z][A-Z0-9]{1,9}$"))
            return Error(400, "Mã dự án gồm 2-10 ký tự, bắt đầu bằng chữ in hoa, chỉ có chữ và số (VD: CNPM).");

        // Phải là thành viên workspace thì mới tạo dự án trong đó
        var inWorkspace = await Db.WorkspaceMembers.AnyAsync(w => w.WorkspaceId == req.WorkspaceId && w.UserId == Me);
        if (!inWorkspace) return Error(403, "Bạn không thuộc không gian làm việc này.");

        // Mã dự án không được trùng trong cùng workspace
        var codeTaken = await Db.Projects.AnyAsync(p => p.WorkspaceId == req.WorkspaceId && p.Code == code);
        if (codeTaken) return Error(409, $"Mã dự án {code} đã tồn tại.");

        var project = new Project
        {
            WorkspaceId = req.WorkspaceId,
            Code = code,
            Name = name,
            Description = req.Description?.Trim() ?? "",
            CreatedBy = Me,
        };
        var member = new ProjectMember { ProjectId = project.Id, WorkspaceId = req.WorkspaceId, UserId = Me, Role = "manager" };

        // Thêm cả 2 rồi SaveChanges 1 lần -> EF gói trong 1 transaction, lỗi thì không lưu gì
        Db.Projects.Add(project);
        Db.ProjectMembers.Add(member);
        await Db.SaveChangesAsync();

        return StatusCode(201, new { project.Id, project.Code, project.Name, project.Description });
    }

    // PUT /api/projects/{id} -> đổi tên, mô tả (chỉ trưởng dự án)
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, UpdateProjectRequest req)
    {
        var project = await Db.Projects.FirstOrDefaultAsync(p => p.Id == id);
        if (project == null) return Error(404, "Không tìm thấy dự án.");
        if (!await IsManagerAsync(id)) return Error(403, "Chỉ trưởng dự án được sửa dự án.");

        var name = (req.Name ?? "").Trim();
        if (name == "") return Error(400, "Tên dự án không được để trống.");

        project.Name = name;
        project.Description = req.Description?.Trim() ?? "";
        project.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync(); // EF tự sinh câu UPDATE cho các cột đã đổi

        return Ok(new { project.Id, project.Code, project.Name, project.Description });
    }

    // DELETE /api/projects/{id} -> xoá dự án (chỉ trưởng dự án)
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var project = await Db.Projects.FirstOrDefaultAsync(p => p.Id == id);
        if (project == null) return Error(404, "Không tìm thấy dự án.");
        if (!await IsManagerAsync(id)) return Error(403, "Chỉ trưởng dự án được xoá dự án.");

        // Còn công việc thì không cho xoá: tránh mất dữ liệu và phải xoá dây chuyền quá nhiều bảng
        if (await Db.Tasks.AnyAsync(t => t.ProjectId == id))
            return Error(409, "Dự án vẫn còn công việc, hãy xoá hết công việc trước.");

        // Xoá bảng con trước, bảng cha sau. Dùng transaction để nếu lỗi giữa chừng thì hoàn tác hết.
        // (lời mời, phân quyền, thông báo có ON DELETE CASCADE nên PostgreSQL tự xoá theo)
        await using var tx = await Db.Database.BeginTransactionAsync();
        await Db.Sprints.Where(s => s.ProjectId == id).ExecuteDeleteAsync();
        await Db.GitHubRepositories.Where(r => r.ProjectId == id).ExecuteDeleteAsync();
        await Db.ProjectMembers.Where(m => m.ProjectId == id).ExecuteDeleteAsync();
        await Db.Projects.Where(p => p.Id == id).ExecuteDeleteAsync();
        await tx.CommitAsync();

        return NoContent();
    }
}
