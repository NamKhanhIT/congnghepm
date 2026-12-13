using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Data;
using QuanLyDuAn.Basic.Dtos;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Controllers;

// Kết nối repo GitHub công khai và đọc commit để liên kết với công việc.
// Backend thật dùng GitHub App + webhook (GitHub tự gửi commit sang); bản này tự gọi API công khai cho dễ hiểu.
[Route("api/projects/{projectId:guid}/github")]
public class GitHubController(BasicDbContext db, IHttpClientFactory httpFactory) : BaseApiController(db)
{
    // POST /api/projects/{projectId}/github -> kết nối repo
    [HttpPost]
    public async Task<IActionResult> Connect(Guid projectId, ConnectGitHubRequest req)
    {
        if (!await Db.Projects.AnyAsync(p => p.Id == projectId)) return Error(404, "Không tìm thấy dự án.");
        if (!await IsManagerAsync(projectId)) return Error(403, "Chỉ trưởng dự án được kết nối GitHub.");

        var owner = (req.Owner ?? "").Trim();
        var repo = (req.Repo ?? "").Trim();
        if (!Regex.IsMatch(owner, @"^[\w.-]+$") || !Regex.IsMatch(repo, @"^[\w.-]+$"))
            return Error(400, "Owner và tên repo không hợp lệ (VD: octocat / Hello-World).");

        // Gọi https://api.github.com/repos/{owner}/{repo} để kiểm tra repo có thật không
        JsonElement info;
        try
        {
            var client = httpFactory.CreateClient("github");
            var response = await client.GetAsync($"repos/{owner}/{repo}");
            if ((int)response.StatusCode == 404) return Error(404, "Không tìm thấy repo trên GitHub (hoặc repo đang để private).");
            if ((int)response.StatusCode == 403) return Error(502, "GitHub từ chối yêu cầu (có thể đã vượt giới hạn 60 lần gọi/giờ), thử lại sau.");
            if (!response.IsSuccessStatusCode) return Error(502, $"GitHub trả về lỗi {(int)response.StatusCode}.");
            info = await response.Content.ReadFromJsonAsync<JsonElement>();
        }
        catch (Exception)
        {
            return Error(502, "Không gọi được GitHub, kiểm tra kết nối mạng rồi thử lại.");
        }

        var githubId = info.GetProperty("id").GetInt64();
        var fullName = info.GetProperty("full_name").GetString()!;
        var htmlUrl = info.GetProperty("html_url").GetString()!;

        // 1 repo chỉ được gắn với 1 dự án
        if (await Db.GitHubRepositories.AnyAsync(r => r.GitHubRepositoryId == githubId && r.ProjectId != projectId))
            return Error(409, "Repo này đã được kết nối với dự án khác.");

        // Mỗi dự án có tối đa 1 dòng: có rồi thì cập nhật, chưa có thì thêm mới
        var saved = await Db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId);
        if (saved == null)
        {
            saved = new GitHubRepository { ProjectId = projectId };
            Db.GitHubRepositories.Add(saved);
        }
        saved.GitHubRepositoryId = githubId;
        saved.FullName = fullName;
        saved.HtmlUrl = htmlUrl;
        saved.InstallationId = 1; // giá trị giữ chỗ = "kết nối thủ công, không qua GitHub App" (cột này bắt buộc > 0)
        saved.Status = "connected";
        saved.ConnectedBy = Me;
        saved.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();

        return Ok(new { saved.FullName, saved.HtmlUrl, saved.Status });
    }

    // GET /api/projects/{projectId}/github -> repo đang gắn với dự án
    [HttpGet]
    public async Task<IActionResult> Get(Guid projectId)
    {
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var repo = await Db.GitHubRepositories
            .Where(r => r.ProjectId == projectId)
            .Select(r => new { r.FullName, r.HtmlUrl, r.Status, r.UpdatedAt })
            .FirstOrDefaultAsync();
        if (repo == null) return Error(404, "Dự án chưa kết nối GitHub.");
        return Ok(repo);
    }

    // DELETE /api/projects/{projectId}/github -> ngắt kết nối (chỉ đổi trạng thái, giữ lại dữ liệu cũ)
    [HttpDelete]
    public async Task<IActionResult> Disconnect(Guid projectId)
    {
        if (!await IsManagerAsync(projectId)) return Error(403, "Chỉ trưởng dự án được ngắt kết nối GitHub.");

        var repo = await Db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId);
        if (repo == null) return Error(404, "Dự án chưa kết nối GitHub.");

        repo.Status = "disconnected";
        repo.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();
        return NoContent();
    }

    // GET /api/projects/{projectId}/github/commits -> 10 commit mới nhất + mã công việc tìm thấy trong message
    [HttpGet("commits")]
    public async Task<IActionResult> GetCommits(Guid projectId)
    {
        if (!await IsMemberAsync(projectId)) return Error(403, "Bạn không phải thành viên dự án này.");

        var repo = await Db.GitHubRepositories.FirstOrDefaultAsync(r => r.ProjectId == projectId && r.Status == "connected");
        if (repo == null) return Error(404, "Dự án chưa kết nối GitHub.");
        var projectCode = await Db.Projects.Where(p => p.Id == projectId).Select(p => p.Code).FirstAsync();

        JsonElement commits;
        try
        {
            var client = httpFactory.CreateClient("github");
            var response = await client.GetAsync($"repos/{repo.FullName}/commits?per_page=10");
            if ((int)response.StatusCode == 403) return Error(502, "GitHub từ chối yêu cầu (có thể đã vượt giới hạn 60 lần gọi/giờ), thử lại sau.");
            if (!response.IsSuccessStatusCode) return Error(502, $"GitHub trả về lỗi {(int)response.StatusCode}.");
            commits = await response.Content.ReadFromJsonAsync<JsonElement>();
        }
        catch (Exception)
        {
            return Error(502, "Không gọi được GitHub, kiểm tra kết nối mạng rồi thử lại.");
        }

        // Liên kết commit với công việc: tìm chuỗi dạng "CNPM-12" trong message.
        // VD commit "CNPM-12 sửa lỗi đăng nhập" sẽ được gắn vào công việc CNPM-12.
        var taskCodePattern = new Regex($@"\b{projectCode}-\d+\b", RegexOptions.IgnoreCase);

        var result = commits.EnumerateArray().Select(c =>
        {
            var commit = c.GetProperty("commit");
            var message = commit.GetProperty("message").GetString() ?? "";
            return new
            {
                Sha = c.GetProperty("sha").GetString(),
                Message = message,
                Author = commit.GetProperty("author").GetProperty("name").GetString(),
                Date = commit.GetProperty("author").GetProperty("date").GetString(),
                TaskCodes = taskCodePattern.Matches(message).Select(m => m.Value.ToUpper()).Distinct().ToList()
            };
        }).ToList();

        return Ok(result);
    }
}
