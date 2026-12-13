using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Repo GitHub gắn với dự án (mỗi dự án tối đa 1 repo)
[Table("github_repositories")]
public class GitHubRepository
{
    [Column("id")] public Guid Id { get; set; } = Guid.NewGuid();
    [Column("project_id")] public Guid ProjectId { get; set; }
    [Column("installation_id")] public long InstallationId { get; set; }
    [Column("github_repository_id")] public long GitHubRepositoryId { get; set; } // id số của repo bên GitHub
    [Column("full_name")] public string FullName { get; set; } = "";               // VD: octocat/Hello-World
    [Column("html_url")] public string HtmlUrl { get; set; } = "";
    [Column("status")] public string Status { get; set; } = "connected";           // connected | disconnected
    [Column("connected_by")] public Guid ConnectedBy { get; set; }
    [Column("updated_at")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
