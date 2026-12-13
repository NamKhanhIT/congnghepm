using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Basic.Models;

namespace QuanLyDuAn.Basic.Data;

// DbContext = "cửa" để nói chuyện với PostgreSQL. Mỗi DbSet tương ứng 1 bảng.
public class BasicDbContext(DbContextOptions<BasicDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectMember> ProjectMembers => Set<ProjectMember>();
    public DbSet<Sprint> Sprints => Set<Sprint>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<TaskStatusHistory> TaskStatusHistory => Set<TaskStatusHistory>();
    public DbSet<TaskCommit> TaskCommits => Set<TaskCommit>();
    public DbSet<ProjectInvitation> ProjectInvitations => Set<ProjectInvitation>();
    public DbSet<TaskReminder> TaskReminders => Set<TaskReminder>();
    public DbSet<GitHubRepository> GitHubRepositories => Set<GitHubRepository>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Bảng có khoá chính gồm nhiều cột thì khai báo ở đây
        b.Entity<WorkspaceMember>().HasKey(x => new { x.WorkspaceId, x.UserId });
        b.Entity<ProjectMember>().HasKey(x => new { x.ProjectId, x.UserId });
        b.Entity<TaskCommit>().HasKey(x => new { x.TaskId, x.CommitId });

        // Khai báo khoá ngoại để EF biết phải INSERT bảng cha trước, bảng con sau
        b.Entity<ProjectMember>().HasOne<Project>().WithMany()
            .HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ProjectMember>().HasOne<WorkspaceMember>().WithMany()
            .HasForeignKey(x => new { x.WorkspaceId, x.UserId }).OnDelete(DeleteBehavior.Restrict);
    }
}
