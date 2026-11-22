using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Models;

namespace QuanLyDuAn.Api.Data;

// Mapping bám sát database/001_init.sql : tên bảng, cột, khóa chính,
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<Workspace> Workspaces => Set<Workspace>();
    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectMember> ProjectMembers => Set<ProjectMember>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<TaskStatusHistory> TaskStatusHistories => Set<TaskStatusHistory>();
    public DbSet<Sprint> Sprints => Set<Sprint>();
    public DbSet<GitHubRepository> GitHubRepositories => Set<GitHubRepository>();
    public DbSet<GitHubDelivery> GitHubDeliveries => Set<GitHubDelivery>();
    public DbSet<GitHubCommit> GitHubCommits => Set<GitHubCommit>();
    public DbSet<GitHubPush> GitHubPushes => Set<GitHubPush>();
    public DbSet<TaskCommit> TaskCommits => Set<TaskCommit>();
    public DbSet<UserSettings> UserSettings => Set<UserSettings>();
    public DbSet<ProjectPermission> ProjectPermissions => Set<ProjectPermission>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<TaskReminder> TaskReminders => Set<TaskReminder>();
    public DbSet<ProjectInvitation> ProjectInvitations => Set<ProjectInvitation>();
    public DbSet<TaskAttachment> TaskAttachments => Set<TaskAttachment>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<SystemAnnouncement> SystemAnnouncements => Set<SystemAnnouncement>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<ReminderDelivery> ReminderDeliveries => Set<ReminderDelivery>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>(e =>
        {
            e.ToTable("users");
            e.HasKey(x => x.Id);
            e.Property(x => x.Email).HasMaxLength(254).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.PasswordHash).IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            // ux_users_email là UNIQUE INDEX theo biểu thức lower(trim(email)) — EF Core 10
            // không biểu đạt được index biểu thức, nên index này do 001_init.sql tạo.
            // Email luôn được chuẩn hoá (trim + lower) trước khi lưu nên tính duy nhất vẫn đúng.
            e.HasIndex(x => x.Email).HasDatabaseName("ix_users_email_lookup");
            e.Property(x => x.Phone).HasMaxLength(20);
            e.Property(x => x.AvatarUrl).HasColumnName("avatar_url");
            e.Property(x => x.AvatarStoragePath).HasColumnName("avatar_storage_path");
            e.Property(x => x.EmailVerificationCodeHash).HasColumnType("char(64)");
            e.Property(x => x.EmailVerifiedAt).HasColumnName("email_verified_at");
            e.Property(x => x.EmailVerificationCodeHash).HasColumnName("email_verification_code_hash");
            e.Property(x => x.EmailVerificationExpiresAt).HasColumnName("email_verification_expires_at");
            e.HasOne(x => x.Settings).WithOne(s => s!.User).HasForeignKey<UserSettings>(s => s.UserId);
        });

        b.Entity<UserSettings>(e =>
        {
            e.ToTable("user_settings");
            e.HasKey(x => x.UserId);
            e.Property(x => x.NotifyInApp).HasColumnName("notify_in_app");
            e.Property(x => x.NotifyEmail).HasColumnName("notify_email");
            e.Property(x => x.NotifyReminder).HasColumnName("notify_reminder");
            e.Property(x => x.DefaultReminderMinutes).HasColumnName("default_reminder_minutes");
            e.Property(x => x.ReminderStartBeforeMinutes).HasColumnName("reminder_start_before_minutes");
            e.Property(x => x.QuietHoursStart).HasColumnName("quiet_hours_start").HasColumnType("time");
            e.Property(x => x.QuietHoursEnd).HasColumnName("quiet_hours_end").HasColumnType("time");
            e.Property(x => x.NotifyDueSoon).HasColumnName("notify_due_soon");
            e.Property(x => x.DueSoonMinutes).HasColumnName("due_soon_minutes");
            e.Property(x => x.NotifyOverdue).HasColumnName("notify_overdue");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
        });

        // ---- Sprint 4 (database/005_sprint4.sql) ----
        b.Entity<ReminderDelivery>(e =>
        {
            e.ToTable("reminder_deliveries");
            e.HasKey(x => x.Id);
            e.Property(x => x.TaskId).HasColumnName("task_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Kind).HasMaxLength(30).IsRequired();
            e.Property(x => x.SlotKey).HasColumnName("slot_key").HasMaxLength(80).IsRequired();
            e.Property(x => x.SentAt).HasColumnName("sent_at");
            e.HasIndex(x => new { x.TaskId, x.UserId, x.Kind, x.SlotKey }).IsUnique()
                .HasDatabaseName("ux_reminder_deliveries_slot");
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<ProjectPermission>(e =>
        {
            e.ToTable("project_permissions");
            e.HasKey(x => x.Id);
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Permission).HasMaxLength(60).IsRequired();
            e.Property(x => x.GrantedBy).HasColumnName("granted_by");
            e.Property(x => x.GrantedAt).HasColumnName("granted_at");
            e.HasIndex(x => new { x.ProjectId, x.UserId, x.Permission }).IsUnique()
                .HasDatabaseName("ux_project_permissions_project_user_permission");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_project_permissions_project");
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_project_permissions_user");
            // FOREIGN KEY (project_id, user_id) REFERENCES project_members(project_id, user_id)
            // Dùng quan hệ tới ProjectMember vì khóa ngoại gộp chiếm ProjectId và UserId,
            // không thể map thêm quan hệ tới User với cùng cột khóa.
            e.HasOne<ProjectMember>()
                .WithMany()
                .HasForeignKey(x => new { x.ProjectId, x.UserId })
                .HasPrincipalKey(m => new { m.ProjectId, m.UserId })
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.GrantedByUser).WithMany().HasForeignKey(x => x.GrantedBy);
        });

        b.Entity<Notification>(e =>
        {
            e.ToTable("notifications");
            e.HasKey(x => x.Id);
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Kind).HasMaxLength(40).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Body).IsRequired();
            e.Property(x => x.TargetKind).HasColumnName("target_kind").HasMaxLength(30);
            e.Property(x => x.TargetId).HasColumnName("target_id");
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.ActorId).HasColumnName("actor_id");
            e.Property(x => x.IsRead).HasColumnName("is_read");
            e.Property(x => x.ReadAt).HasColumnName("read_at");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.HasIndex(x => new { x.UserId, x.CreatedAt }).IsDescending(false, true)
                .HasDatabaseName("ix_notifications_user_time");
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId);
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => x.ProjectId);
            e.HasOne(x => x.Actor).WithMany().HasForeignKey(x => x.ActorId);
        });

        b.Entity<TaskReminder>(e =>
        {
            e.ToTable("task_reminders");
            e.HasKey(x => x.Id);
            e.Property(x => x.TaskId).HasColumnName("task_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Enabled).HasColumnName("enabled");
            e.Property(x => x.IntervalMinutes).HasColumnName("interval_minutes");
            e.Property(x => x.StartAt).HasColumnName("start_at");
            e.Property(x => x.LastSlot).HasColumnName("last_slot");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasIndex(x => new { x.TaskId, x.UserId }).IsUnique().HasDatabaseName("ux_task_reminders_task_user");
            e.HasIndex(x => new { x.Enabled, x.UserId }).HasDatabaseName("ix_task_reminders_due");
            e.HasOne(x => x.Task).WithMany().HasForeignKey(x => x.TaskId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId);
        });

        b.Entity<ProjectInvitation>(e =>
        {
            e.ToTable("project_invitations");
            e.HasKey(x => x.Id);
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.Email).HasMaxLength(254).IsRequired();
            e.Property(x => x.Role).HasMaxLength(20).IsRequired();
            e.Property(x => x.TokenHash).HasColumnName("token_hash").HasColumnType("char(64)");
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.InvitedBy).HasColumnName("invited_by");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.ExpiresAt).HasColumnName("expires_at");
            e.Property(x => x.RespondedAt).HasColumnName("responded_at");
            e.Property(x => x.RespondedBy).HasColumnName("responded_by");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_project_invitations_project");
            e.HasIndex(x => x.Email).HasDatabaseName("ix_project_invitations_email");
            e.HasOne(x => x.Project).WithMany(p => p.Invitations).HasForeignKey(x => x.ProjectId);
            e.HasOne(x => x.InvitedByUser).WithMany().HasForeignKey(x => x.InvitedBy);
        });

        b.Entity<TaskAttachment>(e =>
        {
            e.ToTable("task_attachments");
            e.HasKey(x => x.Id);
            e.Property(x => x.TaskId).HasColumnName("task_id");
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.FileName).HasColumnName("file_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.ContentType).HasColumnName("content_type").HasMaxLength(120);
            e.Property(x => x.SizeBytes).HasColumnName("size_bytes");
            e.Property(x => x.StoragePath).HasColumnName("storage_path").IsRequired();
            e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
            e.Property(x => x.UploadedBy).HasColumnName("uploaded_by");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.HasIndex(x => x.TaskId).HasDatabaseName("ix_task_attachments_task");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_task_attachments_project");
            e.HasOne(x => x.Task).WithMany(t => t.Attachments).HasForeignKey(x => x.TaskId);
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => x.ProjectId);
            e.HasOne(x => x.UploadedByUser).WithMany().HasForeignKey(x => x.UploadedBy);
        });

        // ---- Quản trị hệ thống (database/004_admin.sql) ----
        b.Entity<AuditLog>(e =>
        {
            e.ToTable("audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.ActorLabel).HasMaxLength(200).IsRequired();
            e.Property(x => x.Action).HasMaxLength(60).IsRequired();
            e.Property(x => x.Metadata).HasColumnType("jsonb");
            e.HasIndex(x => x.OccurredAt).HasDatabaseName("ix_audit_time");
            // Khai báo khoá ngoại actor_id → users để EF ghi user trước rồi mới ghi nhật ký
            // (vd. khi đăng ký: bản ghi audit trỏ tới chính user vừa tạo trong cùng SaveChanges).
            e.HasOne<User>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<SystemAnnouncement>(e =>
        {
            e.ToTable("system_announcements");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(160).IsRequired();
            e.Property(x => x.Body).IsRequired();
        });

        b.Entity<SystemSetting>(e =>
        {
            e.ToTable("system_settings");
            e.HasKey(x => x.Key);
            e.Property(x => x.Value).HasColumnType("jsonb");
        });

        b.Entity<Session>(e =>
        {
            e.ToTable("sessions");
            e.HasKey(x => x.Id);
            e.Property(x => x.TokenHash).HasColumnType("char(64)").IsRequired();
            e.Property(x => x.CsrfHash).HasColumnType("char(64)").IsRequired();
            e.Property(x => x.ExpiresAt).HasColumnName("expires_at");
            e.Property(x => x.RevokedAt).HasColumnName("revoked_at");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_sessions_user_id");
            e.HasOne(x => x.User).WithMany(u => u.Sessions).HasForeignKey(x => x.UserId);
        });

        b.Entity<Workspace>(e =>
        {
            e.ToTable("workspaces");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy);
        });

        b.Entity<WorkspaceMember>(e =>
        {
            e.ToTable("workspace_members");
            e.HasKey(x => new { x.WorkspaceId, x.UserId });
            e.Property(x => x.Role).HasMaxLength(20).IsRequired();
            e.Property(x => x.JoinedAt).HasColumnName("joined_at");
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_workspace_members_user_id");
            e.HasOne(x => x.Workspace).WithMany(w => w.Members).HasForeignKey(x => x.WorkspaceId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId);
        });

        b.Entity<Project>(e =>
        {
            e.ToTable("projects");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(10).IsRequired();
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Description).IsRequired();
            e.Property(x => x.NextTaskNumber).HasColumnName("next_task_number");
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasIndex(x => new { x.WorkspaceId, x.Code }).IsUnique().HasDatabaseName("ix_projects_workspace_id_code");
            e.HasAlternateKey(x => new { x.Id, x.WorkspaceId }).HasName("ux_projects_id_workspace_id");
            e.HasOne(x => x.Workspace).WithMany(w => w.Projects).HasForeignKey(x => x.WorkspaceId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy);
        });

        b.Entity<ProjectMember>(e =>
        {
            e.ToTable("project_members");
            e.HasKey(x => new { x.ProjectId, x.UserId });
            e.Property(x => x.Role).HasMaxLength(20).IsRequired();
            e.Property(x => x.JoinedAt).HasColumnName("joined_at");
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_project_members_user_id");
            // FOREIGN KEY (project_id, workspace_id) REFERENCES projects(id, workspace_id)
            e.HasOne(x => x.Project).WithMany(p => p.Members)
                .HasForeignKey(x => new { x.ProjectId, x.WorkspaceId })
                .HasPrincipalKey(p => new { p.Id, p.WorkspaceId });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId);
            // FOREIGN KEY (workspace_id, user_id) REFERENCES workspace_members(workspace_id, user_id)
            e.HasOne<WorkspaceMember>()
                .WithMany()
                .HasForeignKey(x => new { x.WorkspaceId, x.UserId })
                .HasPrincipalKey(w => new { w.WorkspaceId, w.UserId });        });

        b.Entity<Sprint>(e =>
        {
            e.ToTable("sprints");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.Goal).IsRequired();
            e.Property(x => x.StartDate).HasColumnName("start_date").HasColumnType("date");
            e.Property(x => x.EndDate).HasColumnName("end_date").HasColumnType("date");
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_sprints_project_id");
            // ux_sprints_one_active ON sprints(project_id) WHERE status = 'active'
            e.HasIndex(x => x.ProjectId).IsUnique().HasDatabaseName("ux_sprints_one_active")
                .HasFilter("status = 'active'");
            e.HasAlternateKey(x => new { x.Id, x.ProjectId }).HasName("ux_sprints_id_project_id");
            e.HasOne(x => x.Project).WithMany(p => p.Sprints).HasForeignKey(x => x.ProjectId);
        });

        b.Entity<TaskItem>(e =>
        {
            e.ToTable("tasks");
            e.HasKey(x => x.Id);
            e.Property(x => x.Number).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).IsRequired();
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.Priority).HasMaxLength(10).IsRequired();
            e.Property(x => x.AssigneeId).HasColumnName("assignee_id");
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.DueAt).HasColumnName("due_at");
            e.Property(x => x.CompletedAt).HasColumnName("completed_at");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.Property(x => x.Version).IsRequired();
            e.HasIndex(x => new { x.ProjectId, x.Number }).IsUnique().HasDatabaseName("ix_tasks_project_id_number");
            e.HasAlternateKey(x => new { x.Id, x.ProjectId }).HasName("ux_tasks_id_project_id");
            e.HasIndex(x => new { x.ProjectId, x.Status }).HasDatabaseName("ix_tasks_project_status");
            e.HasIndex(x => x.SprintId).HasDatabaseName("ix_tasks_sprint_id");
            e.HasIndex(x => x.AssigneeId).HasDatabaseName("ix_tasks_assignee_id");
            e.HasOne(x => x.Project).WithMany(p => p.Tasks).HasForeignKey(x => x.ProjectId);
            // FOREIGN KEY (sprint_id, project_id) REFERENCES sprints(id, project_id)
            e.HasOne(x => x.Sprint).WithMany().HasForeignKey(x => new { x.SprintId, x.ProjectId })
                .HasPrincipalKey(s => new { s.Id, s.ProjectId });
            // FOREIGN KEY (project_id, assignee_id) REFERENCES project_members(project_id, user_id)
            e.HasOne(x => x.AssigneeMembership).WithMany()
                .HasForeignKey(x => new { x.ProjectId, x.AssigneeId })
                .HasPrincipalKey(m => new { m.ProjectId, m.UserId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy);
        });

        b.Entity<TaskStatusHistory>(e =>
        {
            e.ToTable("task_status_history");
            e.HasKey(x => x.Id);
            e.Property(x => x.ChangedBy).HasColumnName("changed_by");
            e.Property(x => x.OldStatus).HasColumnName("old_status").HasMaxLength(20).IsRequired();
            e.Property(x => x.NewStatus).HasColumnName("new_status").HasMaxLength(20).IsRequired();
            e.Property(x => x.ChangedAt).HasColumnName("changed_at");
            e.HasIndex(x => new { x.TaskId, x.ChangedAt }).HasDatabaseName("ix_task_history_task_time");
            e.HasOne(x => x.Task).WithMany(t => t.StatusHistory).HasForeignKey(x => x.TaskId);
            e.HasOne(x => x.ChangedByUser).WithMany().HasForeignKey(x => x.ChangedBy);
        });

        b.Entity<GitHubRepository>(e =>
        {
            e.ToTable("github_repositories");
            e.HasKey(x => x.Id);
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.InstallationId).HasColumnName("installation_id");
            e.Property(x => x.GitHubRepositoryId).HasColumnName("github_repository_id");
            e.Property(x => x.FullName).HasColumnName("full_name").HasMaxLength(250).IsRequired();
            e.Property(x => x.HtmlUrl).HasColumnName("html_url").IsRequired();
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.ConnectedBy).HasColumnName("connected_by");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasIndex(x => x.ProjectId).IsUnique().HasDatabaseName("ux_github_repositories_project_id");
            e.HasIndex(x => x.GitHubRepositoryId).IsUnique().HasDatabaseName("ux_github_repositories_github_repository_id");
            e.HasAlternateKey(x => new { x.Id, x.ProjectId }).HasName("ux_github_repositories_id_project_id");
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => x.ProjectId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.ConnectedBy);
        });

        b.Entity<GitHubDelivery>(e =>
        {
            e.ToTable("github_deliveries");
            e.HasKey(x => x.Id);
            e.Property(x => x.DeliveryId).HasColumnName("delivery_id").HasMaxLength(100).IsRequired();
            e.Property(x => x.RepositoryId).HasColumnName("repository_id");
            e.Property(x => x.EventType).HasColumnName("event_type").HasMaxLength(40).IsRequired();
            e.Property(x => x.ProcessedAt).HasColumnName("processed_at");
            e.HasIndex(x => x.DeliveryId).IsUnique().HasDatabaseName("ux_github_deliveries_delivery_id");
            e.HasAlternateKey(x => new { x.Id, x.RepositoryId }).HasName("ux_github_deliveries_id_repository_id");
            e.HasOne(x => x.Repository).WithMany(r => r.Deliveries).HasForeignKey(x => x.RepositoryId);
        });

        b.Entity<GitHubCommit>(e =>
        {
            e.ToTable("github_commits");
            e.HasKey(x => x.Id);
            e.Property(x => x.RepositoryId).HasColumnName("repository_id");
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.Sha).HasMaxLength(40).IsRequired();
            e.Property(x => x.Message).IsRequired();
            e.Property(x => x.AuthorName).HasColumnName("author_name").HasMaxLength(200);
            e.Property(x => x.CommittedAt).HasColumnName("committed_at");
            e.Property(x => x.HtmlUrl).HasColumnName("html_url").IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.HasIndex(x => new { x.RepositoryId, x.Sha }).IsUnique().HasDatabaseName("ux_github_commits_repository_id_sha");
            e.HasAlternateKey(x => new { x.Id, x.ProjectId }).HasName("ux_github_commits_id_project_id");
            e.HasIndex(x => new { x.ProjectId, x.CommittedAt }).HasDatabaseName("ix_github_commits_project_time");
            e.HasOne(x => x.Repository).WithMany(r => r.Commits)
                .HasForeignKey(x => new { x.RepositoryId, x.ProjectId })
                .HasPrincipalKey(r => new { r.Id, r.ProjectId });
        });

        b.Entity<GitHubPush>(e =>
        {
            e.ToTable("github_pushes");
            e.HasKey(x => x.Id);
            e.Property(x => x.DeliveryId).HasColumnName("delivery_id");
            e.Property(x => x.RepositoryId).HasColumnName("repository_id");
            e.Property(x => x.Branch).HasMaxLength(255).IsRequired();
            e.Property(x => x.BeforeSha).HasColumnName("before_sha").HasMaxLength(40).IsRequired();
            e.Property(x => x.AfterSha).HasColumnName("after_sha").HasMaxLength(40).IsRequired();
            e.Property(x => x.IsForced).HasColumnName("is_forced");
            e.Property(x => x.IsDeleted).HasColumnName("is_deleted");
            e.Property(x => x.ReceivedAt).HasColumnName("received_at");
            e.HasIndex(x => x.DeliveryId).IsUnique().HasDatabaseName("ux_github_pushes_delivery_id");
            // FOREIGN KEY (delivery_id, repository_id) REFERENCES github_deliveries(id, repository_id)
            e.HasOne(x => x.Delivery).WithMany()
                .HasForeignKey(x => new { x.DeliveryId, x.RepositoryId })
                .HasPrincipalKey(d => new { d.Id, d.RepositoryId });
            e.HasOne<GitHubRepository>().WithMany().HasForeignKey(x => x.RepositoryId);
        });

        b.Entity<TaskCommit>(e =>
        {
            e.ToTable("task_commits");
            e.HasKey(x => new { x.TaskId, x.CommitId });
            e.Property(x => x.ProjectId).HasColumnName("project_id");
            e.Property(x => x.LinkedBy).HasColumnName("linked_by");
            e.Property(x => x.LinkedAt).HasColumnName("linked_at");
            e.HasIndex(x => x.CommitId).HasDatabaseName("ix_task_commits_commit_id");
            // FOREIGN KEY (task_id, project_id) REFERENCES tasks(id, project_id)
            e.HasOne(x => x.Task).WithMany(t => t.TaskCommits)
                .HasForeignKey(x => new { x.TaskId, x.ProjectId })
                .HasPrincipalKey(t => new { t.Id, t.ProjectId });
            // FOREIGN KEY (commit_id, project_id) REFERENCES github_commits(id, project_id)
            e.HasOne(x => x.Commit).WithMany(c => c.TaskCommits)
                .HasForeignKey(x => new { x.CommitId, x.ProjectId })
                .HasPrincipalKey(c => new { c.Id, c.ProjectId });
        });

        ApplySnakeCaseColumns(b);
    }

    // 001_init.sql tạo cột theo quy ước snake_case (id, email, full_name...).
    private static void ApplySnakeCaseColumns(ModelBuilder b)
    {
        foreach (var entity in b.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                // Tên cột đang dùng mặc định (chưa map thủ công) mới cần chuyển.
                if (property.GetColumnName() != property.Name) continue;
                property.SetColumnName(ToSnakeCase(property.Name));
            }
        }
    }

    private static string ToSnakeCase(string name)
    {
        var chars = new List<char>(name.Length + 8);
        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            if (char.IsUpper(c) && i > 0)
            {
                var prev = name[i - 1];
                var next = i + 1 < name.Length ? name[i + 1] : '\0';
                if (!char.IsUpper(prev) || (next != '\0' && char.IsLower(next)))
                    chars.Add('_');
            }
            chars.Add(char.ToLowerInvariant(c));
        }
        return new string(chars.ToArray());
    }
}
