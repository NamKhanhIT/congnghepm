using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Khu Quản trị hệ thống. Program.cs đã chặn mọi /api/admin/* nếu người gọi không phải
// admin hệ thống hoặc chưa nhập lại mật khẩu (chế độ quản trị).
// Nguyên tắc phân tách nhiệm vụ: API này KHÔNG BAO GIỜ trả về nội dung công việc
// (tiêu đề, mô tả, tệp) — chỉ siêu dữ liệu và số đếm.
[ApiController]
[Route("api/admin")]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuthService _auth;
    private readonly AuditService _audit;
    private readonly SystemSettingsService _settings;

    public AdminController(AppDbContext db, AuthService auth, AuditService audit, SystemSettingsService settings)
    {
        _db = db;
        _auth = auth;
        _audit = audit;
        _settings = settings;
    }

    private Guid Me => User.UserId() ?? throw ApiException.Unauthorized();

    // ================= Tổng quan =================

    [HttpGet("overview")]
    public async Task<IActionResult> Overview(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var weekAgo = now.AddDays(-7);
        var eightWeeks = now.AddDays(-56);

        var users = _db.Users.AsNoTracking();
        var userStats = new
        {
            total = await users.CountAsync(ct),
            active = await users.CountAsync(u => u.IsActive, ct),
            locked = await users.CountAsync(u => !u.IsActive, ct),
            tempLocked = await users.CountAsync(u => u.LockedUntil != null && u.LockedUntil > now, ct),
            unverified = await users.CountAsync(u => u.EmailVerifiedAt == null, ct),
            admins = await users.CountAsync(u => u.SystemRole == "admin" && u.IsActive, ct),
            newThisWeek = await users.CountAsync(u => u.CreatedAt >= weekAgo, ct),
            mustChange = await users.CountAsync(u => u.MustChangePassword, ct)
        };

        var logins7d = await _db.Sessions.AsNoTracking().CountAsync(s => s.CreatedAt >= weekAgo, ct);
        var activeSessions = await _db.Sessions.AsNoTracking().CountAsync(s => s.RevokedAt == null && s.ExpiresAt > now, ct);
        var failedLogins7d = await _db.AuditLogs.AsNoTracking()
            .CountAsync(a => a.OccurredAt >= weekAgo && (a.Action == "auth.login.failed" || a.Action == "auth.login.locked"), ct);

        var content = new
        {
            workspaces = await _db.Workspaces.AsNoTracking().CountAsync(ct),
            projects = await _db.Projects.AsNoTracking().CountAsync(ct),
            tasks = await _db.Tasks.AsNoTracking().CountAsync(ct),
            openTasks = await _db.Tasks.AsNoTracking().CountAsync(t => t.Status != "done", ct),
            overdueTasks = await _db.Tasks.AsNoTracking().CountAsync(t => t.Status != "done" && t.DueAt != null && t.DueAt < now, ct),
            activeSprints = await _db.Sprints.AsNoTracking().CountAsync(s => s.Status == "active", ct),
            storageBytes = await _db.TaskAttachments.AsNoTracking().SumAsync(a => (long?)a.SizeBytes, ct) ?? 0L,
            attachments = await _db.TaskAttachments.AsNoTracking().CountAsync(ct),
            invitationsPending = await _db.ProjectInvitations.AsNoTracking().CountAsync(i => i.Status == "pending" && i.ExpiresAt > now, ct),
            invitationsExpired = await _db.ProjectInvitations.AsNoTracking().CountAsync(i => i.Status == "pending" && i.ExpiresAt <= now, ct)
        };

        // Chuỗi theo tuần (8 tuần gần nhất) — tính trong bộ nhớ cho đơn giản và không phụ thuộc hàm SQL.
        var newUserDates = await users.Where(u => u.CreatedAt >= eightWeeks).Select(u => u.CreatedAt).ToListAsync(ct);
        var doneDates = await _db.Tasks.AsNoTracking()
            .Where(t => t.CompletedAt != null && t.CompletedAt >= eightWeeks)
            .Select(t => t.CompletedAt!.Value).ToListAsync(ct);
        var loginDates = await _db.Sessions.AsNoTracking().Where(s => s.CreatedAt >= eightWeeks).Select(s => s.CreatedAt).ToListAsync(ct);

        var weeks = Enumerable.Range(0, 8).Select(i =>
        {
            var start = now.AddDays(-7 * (8 - i));
            var end = start.AddDays(7);
            return new
            {
                label = end.ToOffset(TimeSpan.FromHours(7)).ToString("dd/MM", CultureInfo.InvariantCulture),
                newUsers = newUserDates.Count(d => d >= start && d < end),
                tasksDone = doneDates.Count(d => d >= start && d < end),
                logins = loginDates.Count(d => d >= start && d < end)
            };
        }).ToList();

        // Những điểm cần quản trị viên chú ý.
        var attention = new List<object>();
        if (userStats.unverified > 0)
            attention.Add(new { level = "info", text = $"{userStats.unverified} tài khoản chưa xác thực email", href = "/quan-tri/tai-khoan?status=unverified" });
        if (userStats.tempLocked > 0)
            attention.Add(new { level = "warning", text = $"{userStats.tempLocked} tài khoản đang bị khoá tạm do đăng nhập sai", href = "/quan-tri/tai-khoan?status=temp_locked" });
        if (failedLogins7d >= 10)
            attention.Add(new { level = "warning", text = $"{failedLogins7d} lần đăng nhập thất bại trong 7 ngày", href = "/quan-tri/nhat-ky?result=failure" });
        if (userStats.admins <= 1)
            attention.Add(new { level = "warning", text = "Chỉ còn 1 quản trị viên đang hoạt động — nên cấp thêm một người dự phòng", href = "/quan-tri/tai-khoan?status=admins" });
        if (SystemRuntime.ReminderLastRunAt is null || now - SystemRuntime.ReminderLastRunAt.Value > TimeSpan.FromMinutes(5))
            attention.Add(new { level = "danger", text = "Bộ nhắc việc chưa chạy trong 5 phút gần đây", href = "/quan-tri/he-thong" });
        if (content.invitationsExpired > 0)
            attention.Add(new { level = "info", text = $"{content.invitationsExpired} lời mời đã hết hạn chưa được xử lý", href = "/quan-tri/khong-gian" });

        var recent = await _db.AuditLogs.AsNoTracking()
            .OrderByDescending(a => a.OccurredAt).Take(10)
            .Select(a => new AuditLogDto(a.Id, a.OccurredAt, a.ActorId, a.ActorLabel, a.Action, a.TargetType, a.TargetId, a.TargetLabel, a.Ip, a.UserAgent, a.Metadata, a.Result))
            .ToListAsync(ct);

        var dbOk = await _db.Database.CanConnectAsync(ct);

        return Ok(new
        {
            users = userStats,
            logins7d,
            activeSessions,
            failedLogins7d,
            content,
            weeks,
            attention,
            recent,
            health = new
            {
                database = dbOk ? "healthy" : "unhealthy",
                reminder = ReminderState(now),
                startedAt = SystemRuntime.StartedAt
            }
        });
    }

    private static string ReminderState(DateTimeOffset now)
    {
        if (SystemRuntime.ReminderLastRunAt is null) return now - SystemRuntime.StartedAt > TimeSpan.FromMinutes(2) ? "degraded" : "healthy";
        if (SystemRuntime.ReminderLastStatus == "error") return "degraded";
        return now - SystemRuntime.ReminderLastRunAt.Value > TimeSpan.FromMinutes(5) ? "degraded" : "healthy";
    }

    // ================= Tài khoản =================

    // Lọc/sắp xếp trên IQueryable<User> TRƯỚC khi chiếu sang DTO để EF dịch được sang SQL.
    private IQueryable<AdminUserRowDto> UserRows(IQueryable<User> source, DateTimeOffset now) =>
        source.Select(u => new AdminUserRowDto(
            u.Id, u.FullName, u.Email, u.Phone, u.AvatarUrl,
            u.SystemRole, u.IsActive, u.LockedUntil != null && u.LockedUntil > now, u.EmailVerifiedAt != null, u.MustChangePassword,
            _db.WorkspaceMembers.Count(m => m.UserId == u.Id),
            _db.ProjectMembers.Count(m => m.UserId == u.Id),
            u.LastLoginAt, u.CreatedAt, u.DeactivatedAt, u.DeactivationReason));

    [HttpGet("users")]
    public async Task<ActionResult<AdminUserListResponse>> Users(
        [FromQuery] string? q, [FromQuery] string? status, [FromQuery] string? sort,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var cutoff90 = now.AddDays(-90);
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 5, 200);

        var query = _db.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(u => EF.Functions.ILike(u.Email, term) || EF.Functions.ILike(u.FullName, term) || (u.Phone != null && EF.Functions.ILike(u.Phone, term)));
        }

        query = status switch
        {
            "active" => query.Where(u => u.IsActive),
            "locked" => query.Where(u => !u.IsActive),
            "temp_locked" => query.Where(u => u.LockedUntil != null && u.LockedUntil > now),
            "unverified" => query.Where(u => u.EmailVerifiedAt == null),
            "admins" => query.Where(u => u.SystemRole == "admin"),
            "inactive90" => query.Where(u => u.IsActive && (u.LastLoginAt == null ? u.CreatedAt < cutoff90 : u.LastLoginAt < cutoff90)),
            _ => query
        };

        query = sort switch
        {
            "name" => query.OrderBy(u => u.FullName),
            "last_login" => query.OrderByDescending(u => u.LastLoginAt),
            "oldest" => query.OrderBy(u => u.CreatedAt),
            _ => query.OrderByDescending(u => u.CreatedAt)
        };

        var total = await query.CountAsync(ct);
        var ids = await query.Skip((page - 1) * pageSize).Take(pageSize).Select(u => u.Id).ToListAsync(ct);
        var rows = await UserRows(_db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)), now).ToListAsync(ct);
        var ordered = ids.Select(id => rows.First(r => r.Id == id)).ToList();

        var all = _db.Users.AsNoTracking();
        var counts = new AdminUserCounts(
            await all.CountAsync(ct),
            await all.CountAsync(u => u.IsActive, ct),
            await all.CountAsync(u => !u.IsActive, ct),
            await all.CountAsync(u => u.LockedUntil != null && u.LockedUntil > now, ct),
            await all.CountAsync(u => u.EmailVerifiedAt == null, ct),
            await all.CountAsync(u => u.SystemRole == "admin", ct),
            await all.CountAsync(u => u.IsActive && (u.LastLoginAt == null ? u.CreatedAt < cutoff90 : u.LastLoginAt < cutoff90), ct));

        return Ok(new AdminUserListResponse(ordered, page, pageSize, total, counts));
    }

    [HttpGet("users/export.csv")]
    public async Task<IActionResult> ExportUsers(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var rows = await UserRows(_db.Users.AsNoTracking().OrderBy(u => u.FullName), now).ToListAsync(ct);
        var sb = new StringBuilder();
        sb.AppendLine("ho_ten,email,so_dien_thoai,vai_tro,trang_thai,da_xac_thuc_email,so_khong_gian,so_du_an,dang_nhap_gan_nhat,ngay_tao");
        foreach (var r in rows)
        {
            sb.AppendLine(string.Join(',',
                Csv(r.FullName), Csv(r.Email), Csv(r.Phone), r.SystemRole,
                r.IsActive ? (r.TemporarilyLocked ? "khoa_tam" : "hoat_dong") : "da_khoa",
                r.EmailVerified ? "co" : "khong", r.WorkspaceCount, r.ProjectCount,
                r.LastLoginAt?.ToString("o") ?? "", r.CreatedAt.ToString("o")));
        }
        await _audit.LogAsync("admin.user.exported", "user", null, $"{rows.Count} tài khoản", ct: ct);
        return CsvFile(sb.ToString(), "tai-khoan.csv");
    }

    [HttpGet("users/{id:guid}")]
    public async Task<IActionResult> UserDetail(Guid id, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var row = await UserRows(_db.Users.AsNoTracking().Where(u => u.Id == id), now).FirstOrDefaultAsync(ct)
            ?? throw ApiException.NotFound("Không tìm thấy tài khoản.");
        var user = await _db.Users.AsNoTracking().FirstAsync(u => u.Id == id, ct);

        var workspaces = await (
            from m in _db.WorkspaceMembers.AsNoTracking()
            join w in _db.Workspaces.AsNoTracking() on m.WorkspaceId equals w.Id
            where m.UserId == id
            orderby w.Name
            select new { w.Id, w.Name, m.Role, m.JoinedAt }).ToListAsync(ct);

        var projects = await (
            from m in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on m.ProjectId equals p.Id
            join w in _db.Workspaces.AsNoTracking() on p.WorkspaceId equals w.Id
            where m.UserId == id
            orderby p.Name
            select new { p.Id, p.Code, p.Name, WorkspaceName = w.Name, m.Role, m.JoinedAt }).ToListAsync(ct);

        var sessions = await _db.Sessions.AsNoTracking()
            .Where(s => s.UserId == id && s.RevokedAt == null && s.ExpiresAt > now)
            .OrderByDescending(s => s.LastSeenAt ?? s.CreatedAt)
            .Select(s => new { s.Id, s.Ip, s.UserAgent, s.CreatedAt, s.LastSeenAt, s.ExpiresAt })
            .ToListAsync(ct);

        var idText = id.ToString();
        var logins = await _db.AuditLogs.AsNoTracking()
            .Where(a => a.TargetType == "user" && a.TargetId == idText && a.Action.StartsWith("auth.login"))
            .OrderByDescending(a => a.OccurredAt).Take(20)
            .Select(a => new { a.Id, a.OccurredAt, a.Action, a.Ip, a.UserAgent, a.Result })
            .ToListAsync(ct);

        var audit = await _db.AuditLogs.AsNoTracking()
            .Where(a => (a.TargetType == "user" && a.TargetId == idText && !a.Action.StartsWith("auth.login")) || a.ActorId == id)
            .OrderByDescending(a => a.OccurredAt).Take(30)
            .Select(a => new AuditLogDto(a.Id, a.OccurredAt, a.ActorId, a.ActorLabel, a.Action, a.TargetType, a.TargetId, a.TargetLabel, a.Ip, a.UserAgent, a.Metadata, a.Result))
            .ToListAsync(ct);

        var content = new
        {
            tasksCreated = await _db.Tasks.AsNoTracking().CountAsync(t => t.CreatedBy == id, ct),
            tasksAssigned = await _db.Tasks.AsNoTracking().CountAsync(t => t.AssigneeId == id && t.Status != "done", ct),
            attachments = await _db.TaskAttachments.AsNoTracking().CountAsync(a => a.UploadedBy == id, ct)
        };

        return Ok(new { user = row, lockedUntil = user.LockedUntil, createdBy = user.CreatedBy, workspaces, projects, sessions, logins, audit, content });
    }

    [HttpPost("users")]
    public async Task<ActionResult<AdminCreateUserResponse>> CreateUser([FromBody] AdminCreateUserRequest request, CancellationToken ct)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            throw ApiException.BadRequest("INVALID_EMAIL", "Email không hợp lệ.");
        if (string.IsNullOrWhiteSpace(request.FullName))
            throw ApiException.BadRequest("INVALID_NAME", "Họ tên không được để trống.");
        if (await _db.Users.AnyAsync(u => u.Email == email, ct))
            throw ApiException.Conflict("EMAIL_TAKEN", "Email này đã có tài khoản.");

        var role = NormalizeRole(request.SystemRole);
        string? temporary = null;
        var password = request.Password;
        if (string.IsNullOrEmpty(password))
        {
            temporary = GeneratePassword();
            password = temporary;
        }
        else
        {
            AuthService.ValidatePassword(password, security.MinPasswordLength);
        }

        var user = new User
        {
            Email = email,
            FullName = request.FullName.Trim(),
            Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(),
            SystemRole = role,
            MustChangePassword = temporary is not null || request.MustChangePassword,
            CreatedBy = Me
        };
        user.PasswordHash = _auth.HashPassword(user, password);
        _db.Users.Add(user);

        if (request.WorkspaceId is { } wsId)
        {
            var ws = await _db.Workspaces.FirstOrDefaultAsync(w => w.Id == wsId, ct)
                ?? throw ApiException.NotFound("Không tìm thấy không gian làm việc đã chọn.");
            _db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = ws.Id,
                UserId = user.Id,
                Role = request.WorkspaceRole == "owner" ? "owner" : "member"
            });
        }

        _audit.Add("admin.user.created", "user", user.Id.ToString(), user.Email,
            new { role, workspaceId = request.WorkspaceId, mustChangePassword = user.MustChangePassword, temporaryPassword = temporary is not null });
        await _db.SaveChangesAsync(ct);

        var row = await UserRows(_db.Users.AsNoTracking().Where(u => u.Id == user.Id), DateTimeOffset.UtcNow).FirstAsync(ct);
        return Ok(new AdminCreateUserResponse(row, temporary));
    }

    [HttpPatch("users/{id:guid}")]
    public async Task<ActionResult<AdminUserRowDto>> UpdateUser(Guid id, [FromBody] AdminUpdateUserRequest request, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        var changes = new Dictionary<string, object?>();

        if (request.FullName is not null)
        {
            if (string.IsNullOrWhiteSpace(request.FullName))
                throw ApiException.BadRequest("INVALID_NAME", "Họ tên không được để trống.");
            changes["fullName"] = new { before = user.FullName, after = request.FullName.Trim() };
            user.FullName = request.FullName.Trim();
        }
        if (request.Phone is not null)
        {
            changes["phone"] = new { before = user.Phone, after = request.Phone.Trim() };
            user.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        }
        if (request.SystemRole is not null)
        {
            var role = NormalizeRole(request.SystemRole);
            if (role != user.SystemRole)
            {
                if (user.Id == Me)
                    throw ApiException.BadRequest("SELF_ROLE", "Bạn không thể tự thay đổi vai trò hệ thống của mình.");
                if (user.SystemRole == "admin" && await IsLastActiveAdminAsync(user.Id, ct))
                    throw ApiException.BadRequest("LAST_ADMIN", "Không thể hạ quyền quản trị viên cuối cùng.");
                changes["systemRole"] = new { before = user.SystemRole, after = role };
                user.SystemRole = role;
                // Thay đổi đặc quyền: thu hồi các phiên để vai trò mới có hiệu lực ngay.
                await RevokeAllSessionsAsync(user.Id, ct);
            }
        }

        user.UpdatedAt = DateTimeOffset.UtcNow;
        _audit.Add(changes.ContainsKey("systemRole") ? "admin.user.role_changed" : "admin.user.updated", "user", user.Id.ToString(), user.Email, changes);
        await _db.SaveChangesAsync(ct);
        return Ok(await UserRows(_db.Users.AsNoTracking().Where(u => u.Id == id), DateTimeOffset.UtcNow).FirstAsync(ct));
    }

    [HttpPost("users/{id:guid}/lock")]
    public async Task<IActionResult> LockUser(Guid id, [FromBody] AdminLockRequest? request, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        if (user.Id == Me) throw ApiException.BadRequest("SELF_LOCK", "Bạn không thể tự khoá tài khoản của mình.");
        if (user.SystemRole == "admin" && await IsLastActiveAdminAsync(user.Id, ct))
            throw ApiException.BadRequest("LAST_ADMIN", "Không thể khoá quản trị viên cuối cùng.");

        user.IsActive = false;
        user.DeactivatedAt = DateTimeOffset.UtcNow;
        user.DeactivatedBy = Me;
        user.DeactivationReason = string.IsNullOrWhiteSpace(request?.Reason) ? null : request!.Reason!.Trim()[..Math.Min(300, request.Reason.Trim().Length)];
        user.UpdatedAt = DateTimeOffset.UtcNow;
        var revoked = await RevokeAllSessionsAsync(user.Id, ct);
        _audit.Add("admin.user.locked", "user", user.Id.ToString(), user.Email, new { reason = user.DeactivationReason, revokedSessions = revoked });
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("users/{id:guid}/unlock")]
    public async Task<IActionResult> UnlockUser(Guid id, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        user.IsActive = true;
        user.DeactivatedAt = null;
        user.DeactivatedBy = null;
        user.DeactivationReason = null;
        user.LockedUntil = null;
        user.FailedLoginCount = 0;
        user.UpdatedAt = DateTimeOffset.UtcNow;
        _audit.Add("admin.user.unlocked", "user", user.Id.ToString(), user.Email);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // Gỡ khoá tạm do đăng nhập sai nhiều lần (không đổi trạng thái hoạt động).
    [HttpPost("users/{id:guid}/clear-login-lock")]
    public async Task<IActionResult> ClearLoginLock(Guid id, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        user.LockedUntil = null;
        user.FailedLoginCount = 0;
        _audit.Add("admin.user.login_lock_cleared", "user", user.Id.ToString(), user.Email);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("users/{id:guid}/reset-password")]
    public async Task<ActionResult<AdminResetPasswordResponse>> ResetPassword(Guid id, [FromBody] AdminResetPasswordRequest? request, CancellationToken ct)
    {
        var security = await _settings.GetSecurityAsync(ct);
        var user = await FindUserAsync(id, ct);
        var password = request?.Password;
        if (string.IsNullOrEmpty(password)) password = GeneratePassword();
        else AuthService.ValidatePassword(password, security.MinPasswordLength);

        user.PasswordHash = _auth.HashPassword(user, password);
        user.MustChangePassword = true;
        user.LockedUntil = null;
        user.FailedLoginCount = 0;
        user.UpdatedAt = DateTimeOffset.UtcNow;
        // Đặt lại mật khẩu thì đăng xuất mọi thiết bị (OWASP / Google Workspace).
        var revoked = await RevokeAllSessionsAsync(user.Id, ct);
        _audit.Add("admin.user.password_reset", "user", user.Id.ToString(), user.Email, new { revokedSessions = revoked });
        await _db.SaveChangesAsync(ct);
        return Ok(new AdminResetPasswordResponse(password));
    }

    [HttpPost("users/{id:guid}/revoke-sessions")]
    public async Task<IActionResult> RevokeSessions(Guid id, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        var revoked = await RevokeAllSessionsAsync(user.Id, ct, keepCurrent: user.Id == Me);
        _audit.Add("admin.user.sessions_revoked", "user", user.Id.ToString(), user.Email, new { revokedSessions = revoked });
        await _db.SaveChangesAsync(ct);
        return Ok(new { revoked });
    }

    [HttpDelete("users/{id:guid}/sessions/{sessionId:guid}")]
    public async Task<IActionResult> RevokeSession(Guid id, Guid sessionId, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy phiên đăng nhập.");
        session.RevokedAt = DateTimeOffset.UtcNow;
        _audit.Add("admin.user.session_revoked", "user", user.Id.ToString(), user.Email, new { sessionId });
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("users/{id:guid}/verify-email")]
    public async Task<IActionResult> VerifyEmail(Guid id, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        user.EmailVerifiedAt ??= DateTimeOffset.UtcNow;
        user.EmailVerificationCodeHash = null;
        user.EmailVerificationExpiresAt = null;
        _audit.Add("admin.user.email_verified", "user", user.Id.ToString(), user.Email);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // Chỉ xoá được tài khoản chưa tạo dữ liệu; các trường hợp khác dùng "Khoá".
    [HttpDelete("users/{id:guid}")]
    public async Task<IActionResult> DeleteUser(Guid id, CancellationToken ct)
    {
        var user = await FindUserAsync(id, ct);
        if (user.Id == Me) throw ApiException.BadRequest("SELF_DELETE", "Bạn không thể xoá tài khoản của chính mình.");
        if (user.SystemRole == "admin" && await IsLastActiveAdminAsync(user.Id, ct))
            throw ApiException.BadRequest("LAST_ADMIN", "Không thể xoá quản trị viên cuối cùng.");

        var tasks = await _db.Tasks.CountAsync(t => t.CreatedBy == id || t.AssigneeId == id, ct);
        var memberships = await _db.WorkspaceMembers.CountAsync(m => m.UserId == id, ct)
                          + await _db.ProjectMembers.CountAsync(m => m.UserId == id, ct);
        var owned = await _db.Workspaces.CountAsync(w => w.CreatedBy == id, ct) + await _db.Projects.CountAsync(p => p.CreatedBy == id, ct);
        if (tasks + memberships + owned > 0)
        {
            var parts = new List<string>();
            if (tasks > 0) parts.Add($"{tasks} công việc");
            if (memberships > 0) parts.Add($"{memberships} thành viên không gian/dự án");
            if (owned > 0) parts.Add($"{owned} không gian/dự án đã tạo");
            throw ApiException.Conflict("USER_HAS_DATA", $"Tài khoản đã gắn với {string.Join(", ", parts)} — hãy Khoá thay vì Xoá.");
        }

        await _db.Sessions.Where(s => s.UserId == id).ExecuteDeleteAsync(ct);
        await _db.Notifications.Where(n => n.UserId == id).ExecuteDeleteAsync(ct);
        await _db.UserSettings.Where(s => s.UserId == id).ExecuteDeleteAsync(ct);
        _db.Users.Remove(user);
        _audit.Add("admin.user.deleted", "user", id.ToString(), user.Email, new { fullName = user.FullName });
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw ApiException.Conflict("USER_HAS_DATA", "Tài khoản còn dữ liệu liên quan — hãy Khoá thay vì Xoá.");
        }
        return NoContent();
    }

    // Nhập hàng loạt từ CSV: ho_ten,email,so_dien_thoai,vai_tro,khong_gian
    [HttpPost("users/import")]
    public async Task<ActionResult<AdminImportResponse>> Import([FromBody] AdminImportRequest request, CancellationToken ct)
    {
        var lines = (request.Csv ?? string.Empty).TrimStart('﻿').Replace("\r\n", "\n").Split('\n');
        if (lines.Length > 1001) throw ApiException.BadRequest("TOO_MANY_ROWS", "Mỗi lần nhập tối đa 1.000 dòng.");

        var existing = (await _db.Users.AsNoTracking().Select(u => u.Email).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var workspaces = await _db.Workspaces.AsNoTracking().Select(w => new { w.Id, w.Name }).ToListAsync(ct);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var rows = new List<AdminImportRow>();
        var toCreate = new List<(AdminImportRow Row, Guid? WorkspaceId)>();

        for (var i = 0; i < lines.Length; i++)
        {
            var raw = lines[i].Trim();
            if (raw.Length == 0) continue;
            var cells = ParseCsvLine(raw);
            if (i == 0 && cells.Count > 0 && cells[0].Trim().ToLowerInvariant().StartsWith("ho_ten")) continue;

            string Cell(int idx) => idx < cells.Count ? cells[idx].Trim() : string.Empty;
            var name = Cell(0);
            var email = Cell(1).ToLowerInvariant();
            var phone = Cell(2);
            var role = NormalizeRole(Cell(3));
            var wsName = Cell(4);
            string? error = null;
            Guid? wsId = null;

            if (name.Length == 0) error = "Thiếu họ tên";
            else if (email.Length == 0 || !email.Contains('@')) error = "Email không hợp lệ";
            else if (existing.Contains(email)) error = "Email đã có tài khoản";
            else if (!seen.Add(email)) error = "Email bị trùng trong tệp";
            else if (wsName.Length > 0)
            {
                var ws = workspaces.FirstOrDefault(w => string.Equals(w.Name, wsName, StringComparison.OrdinalIgnoreCase));
                if (ws is null) error = $"Không tìm thấy không gian “{wsName}”";
                else wsId = ws.Id;
            }

            var row = new AdminImportRow(i + 1, name, email, phone.Length == 0 ? null : phone, role, wsName.Length == 0 ? null : wsName,
                error is null ? "ok" : "error", error, null);
            rows.Add(row);
            if (error is null) toCreate.Add((row, wsId));
        }

        var created = 0;
        if (!request.DryRun && toCreate.Count > 0)
        {
            var result = new List<AdminImportRow>();
            foreach (var row in rows)
            {
                var item = toCreate.FirstOrDefault(x => x.Row.Line == row.Line);
                if (item.Row is null) { result.Add(row); continue; }
                var temp = GeneratePassword();
                var user = new User
                {
                    Email = row.Email,
                    FullName = row.FullName,
                    Phone = row.Phone,
                    SystemRole = row.SystemRole,
                    MustChangePassword = true,
                    CreatedBy = Me
                };
                user.PasswordHash = _auth.HashPassword(user, temp);
                _db.Users.Add(user);
                if (item.WorkspaceId is { } wsId)
                    _db.WorkspaceMembers.Add(new WorkspaceMember { WorkspaceId = wsId, UserId = user.Id, Role = "member" });
                result.Add(row with { Status = "created", TemporaryPassword = temp });
                created++;
            }
            _audit.Add("admin.user.imported", "user", null, $"{created} tài khoản", new { created, invalid = rows.Count - toCreate.Count });
            await _db.SaveChangesAsync(ct);
            rows = result;
        }

        return Ok(new AdminImportResponse(request.DryRun, toCreate.Count, rows.Count - toCreate.Count, created, rows));
    }

    // ================= Không gian & dự án (chỉ siêu dữ liệu) =================

    [HttpGet("workspaces")]
    public async Task<IActionResult> Workspaces([FromQuery] string? q, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var query = _db.Workspaces.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(w => EF.Functions.ILike(w.Name, $"%{q.Trim()}%"));

        var rows = await query.OrderBy(w => w.Name).Select(w => new
        {
            w.Id,
            w.Name,
            w.CreatedAt,
            Owners = _db.WorkspaceMembers.Where(m => m.WorkspaceId == w.Id && m.Role == "owner")
                .Select(m => new { m.UserId, m.User!.FullName, m.User.Email, m.User.IsActive }).ToList(),
            MemberCount = _db.WorkspaceMembers.Count(m => m.WorkspaceId == w.Id),
            ProjectCount = _db.Projects.Count(p => p.WorkspaceId == w.Id),
            TaskCount = _db.Tasks.Count(t => t.Project!.WorkspaceId == w.Id),
            OpenTasks = _db.Tasks.Count(t => t.Project!.WorkspaceId == w.Id && t.Status != "done"),
            OverdueTasks = _db.Tasks.Count(t => t.Project!.WorkspaceId == w.Id && t.Status != "done" && t.DueAt != null && t.DueAt < now),
            StorageBytes = _db.TaskAttachments.Where(a => a.Project!.WorkspaceId == w.Id).Sum(a => (long?)a.SizeBytes) ?? 0L,
            LastActivity = _db.Tasks.Where(t => t.Project!.WorkspaceId == w.Id).Max(t => (DateTimeOffset?)t.UpdatedAt)
        }).ToListAsync(ct);

        return Ok(rows);
    }

    [HttpGet("workspaces/{id:guid}")]
    public async Task<IActionResult> WorkspaceDetail(Guid id, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var ws = await _db.Workspaces.AsNoTracking().FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy không gian làm việc.");

        var members = await _db.WorkspaceMembers.AsNoTracking()
            .Where(m => m.WorkspaceId == id)
            .OrderBy(m => m.Role == "owner" ? 0 : 1).ThenBy(m => m.User!.FullName)
            .Select(m => new { m.UserId, m.User!.FullName, m.User.Email, m.User.IsActive, m.Role, m.JoinedAt })
            .ToListAsync(ct);

        var projects = await _db.Projects.AsNoTracking()
            .Where(p => p.WorkspaceId == id)
            .OrderBy(p => p.Name)
            .Select(p => new
            {
                p.Id, p.Code, p.Name, p.CreatedAt,
                Managers = _db.ProjectMembers.Where(m => m.ProjectId == p.Id && m.Role == "manager").Select(m => m.User!.FullName).ToList(),
                MemberCount = _db.ProjectMembers.Count(m => m.ProjectId == p.Id),
                TaskCount = _db.Tasks.Count(t => t.ProjectId == p.Id),
                OpenTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status != "done"),
                OverdueTasks = _db.Tasks.Count(t => t.ProjectId == p.Id && t.Status != "done" && t.DueAt != null && t.DueAt < now),
                ActiveSprint = _db.Sprints.Where(s => s.ProjectId == p.Id && s.Status == "active").Select(s => s.Name).FirstOrDefault(),
                StorageBytes = _db.TaskAttachments.Where(a => a.ProjectId == p.Id).Sum(a => (long?)a.SizeBytes) ?? 0L
            })
            .ToListAsync(ct);

        return Ok(new { ws.Id, ws.Name, ws.CreatedAt, members, projects });
    }

    [HttpPost("workspaces/{id:guid}/transfer-owner")]
    public async Task<IActionResult> TransferOwner(Guid id, [FromBody] AdminTransferOwnerRequest request, CancellationToken ct)
    {
        var ws = await _db.Workspaces.FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy không gian làm việc.");
        var target = await _db.WorkspaceMembers.Include(m => m.User).FirstOrDefaultAsync(m => m.WorkspaceId == id && m.UserId == request.UserId, ct)
            ?? throw ApiException.BadRequest("NOT_MEMBER", "Người nhận phải là thành viên của không gian này.");
        if (target.User is { IsActive: false })
            throw ApiException.BadRequest("USER_LOCKED", "Không thể chuyển quyền chủ cho tài khoản đang bị khoá.");

        var previousOwners = await _db.WorkspaceMembers.Where(m => m.WorkspaceId == id && m.Role == "owner" && m.UserId != request.UserId).ToListAsync(ct);
        foreach (var owner in previousOwners) owner.Role = "member";
        target.Role = "owner";
        _audit.Add("admin.workspace.owner_transferred", "workspace", ws.Id.ToString(), ws.Name,
            new { newOwner = target.User?.Email, previousOwners = previousOwners.Select(o => o.UserId).ToList() });
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ================= Thông báo hệ thống =================

    private static string AnnouncementState(SystemAnnouncement a, DateTimeOffset now)
    {
        if (!a.IsPublished) return "draft";
        if (a.StartsAt > now) return "scheduled";
        if (a.EndsAt is { } end && end <= now) return "expired";
        return "active";
    }

    [HttpGet("announcements")]
    public async Task<IActionResult> Announcements(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var rows = await (
            from a in _db.SystemAnnouncements.AsNoTracking()
            join u in _db.Users.AsNoTracking() on a.CreatedBy equals u.Id
            join w in _db.Workspaces.AsNoTracking() on a.WorkspaceId equals (Guid?)w.Id into ws
            from w in ws.DefaultIfEmpty()
            orderby a.CreatedAt descending
            select new { a, CreatedByName = u.FullName, WorkspaceName = w != null ? w.Name : null }).ToListAsync(ct);

        return Ok(rows.Select(x => new AdminAnnouncementDto(
            x.a.Id, x.a.Title, x.a.Body, x.a.Severity, x.a.Display, x.a.Audience, x.a.WorkspaceId, x.WorkspaceName,
            x.a.StartsAt, x.a.EndsAt, x.a.Dismissible, x.a.IsPublished, AnnouncementState(x.a, now),
            x.CreatedByName, x.a.CreatedAt, x.a.UpdatedAt)).ToList());
    }

    private static void ApplyAnnouncement(SystemAnnouncement target, AdminAnnouncementRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title)) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề không được để trống.");
        if (request.Title.Trim().Length > 160) throw ApiException.BadRequest("INVALID_TITLE", "Tiêu đề tối đa 160 ký tự.");
        if (string.IsNullOrWhiteSpace(request.Body)) throw ApiException.BadRequest("INVALID_BODY", "Nội dung không được để trống.");
        string[] severities = ["info", "warning", "maintenance", "critical"];
        string[] displays = ["banner", "bell", "both"];
        string[] audiences = ["all", "admins", "workspace"];
        if (!severities.Contains(request.Severity)) throw ApiException.BadRequest("INVALID_SEVERITY", "Mức độ không hợp lệ.");
        if (!displays.Contains(request.Display)) throw ApiException.BadRequest("INVALID_DISPLAY", "Kiểu hiển thị không hợp lệ.");
        if (!audiences.Contains(request.Audience)) throw ApiException.BadRequest("INVALID_AUDIENCE", "Đối tượng không hợp lệ.");
        if (request.Audience == "workspace" && request.WorkspaceId is null)
            throw ApiException.BadRequest("INVALID_AUDIENCE", "Hãy chọn không gian làm việc nhận thông báo.");
        var starts = (request.StartsAt ?? DateTimeOffset.UtcNow).ToUniversalTime();
        if (request.EndsAt is { } end && end <= starts)
            throw ApiException.BadRequest("INVALID_WINDOW", "Thời điểm kết thúc phải sau thời điểm bắt đầu.");

        target.Title = request.Title.Trim();
        target.Body = request.Body.Trim();
        target.Severity = request.Severity;
        target.Display = request.Display;
        target.Audience = request.Audience;
        target.WorkspaceId = request.Audience == "workspace" ? request.WorkspaceId : null;
        target.StartsAt = starts;
        target.EndsAt = request.EndsAt?.ToUniversalTime();
        target.Dismissible = request.Severity == "critical" ? false : request.Dismissible;
        target.IsPublished = request.IsPublished;
        target.UpdatedAt = DateTimeOffset.UtcNow;
    }

    [HttpPost("announcements")]
    public async Task<IActionResult> CreateAnnouncement([FromBody] AdminAnnouncementRequest request, CancellationToken ct)
    {
        var entity = new SystemAnnouncement { CreatedBy = Me };
        ApplyAnnouncement(entity, request);
        _db.SystemAnnouncements.Add(entity);
        _audit.Add(entity.IsPublished ? "admin.announcement.published" : "admin.announcement.created", "announcement", entity.Id.ToString(), entity.Title,
            new { entity.Severity, entity.Display, entity.Audience, entity.StartsAt, entity.EndsAt });
        await _db.SaveChangesAsync(ct);
        return Ok(new { entity.Id });
    }

    [HttpPut("announcements/{id:guid}")]
    public async Task<IActionResult> UpdateAnnouncement(Guid id, [FromBody] AdminAnnouncementRequest request, CancellationToken ct)
    {
        var entity = await _db.SystemAnnouncements.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy thông báo.");
        var wasPublished = entity.IsPublished;
        ApplyAnnouncement(entity, request);
        _audit.Add(!wasPublished && entity.IsPublished ? "admin.announcement.published" : "admin.announcement.updated", "announcement", entity.Id.ToString(), entity.Title,
            new { entity.Severity, entity.Display, entity.Audience, entity.StartsAt, entity.EndsAt, entity.IsPublished });
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpDelete("announcements/{id:guid}")]
    public async Task<IActionResult> DeleteAnnouncement(Guid id, CancellationToken ct)
    {
        var entity = await _db.SystemAnnouncements.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy thông báo.");
        _db.SystemAnnouncements.Remove(entity);
        _audit.Add("admin.announcement.deleted", "announcement", entity.Id.ToString(), entity.Title);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ================= Nhật ký kiểm toán =================

    private IQueryable<AuditLog> FilterAudit(DateTimeOffset? from, DateTimeOffset? to, string? q, string? action, string? result, Guid? actorId)
    {
        var query = _db.AuditLogs.AsNoTracking().AsQueryable();
        var start = (from ?? DateTimeOffset.UtcNow.AddDays(-7)).ToUniversalTime();
        query = query.Where(a => a.OccurredAt >= start);
        if (to is { } endRaw) { var end = endRaw.ToUniversalTime(); query = query.Where(a => a.OccurredAt <= end); }
        if (actorId is { } actor) query = query.Where(a => a.ActorId == actor);
        if (!string.IsNullOrWhiteSpace(action)) query = query.Where(a => a.Action.StartsWith(action));
        if (result is "success" or "failure") query = query.Where(a => a.Result == result);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(a => EF.Functions.ILike(a.ActorLabel, term)
                || (a.TargetLabel != null && EF.Functions.ILike(a.TargetLabel, term))
                || (a.Ip != null && EF.Functions.ILike(a.Ip, term)));
        }
        return query;
    }

    [HttpGet("audit-logs")]
    public async Task<ActionResult<AuditLogListResponse>> AuditLogs(
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] string? q,
        [FromQuery] string? action, [FromQuery] string? result, [FromQuery] Guid? actorId,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 10, 200);
        var query = FilterAudit(from, to, q, action, result, actorId);
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(a => a.OccurredAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(a => new AuditLogDto(a.Id, a.OccurredAt, a.ActorId, a.ActorLabel, a.Action, a.TargetType, a.TargetId, a.TargetLabel, a.Ip, a.UserAgent, a.Metadata, a.Result))
            .ToListAsync(ct);
        return Ok(new AuditLogListResponse(items, page, pageSize, total));
    }

    [HttpGet("audit-logs/export.csv")]
    public async Task<IActionResult> ExportAudit(
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] string? q,
        [FromQuery] string? action, [FromQuery] string? result, [FromQuery] Guid? actorId, CancellationToken ct)
    {
        var rows = await FilterAudit(from, to, q, action, result, actorId)
            .OrderByDescending(a => a.OccurredAt).Take(100_000).ToListAsync(ct);
        var sb = new StringBuilder();
        sb.AppendLine("thoi_gian,nguoi_thuc_hien,hanh_dong,doi_tuong,ma_doi_tuong,ip,ket_qua,chi_tiet");
        foreach (var a in rows)
            sb.AppendLine(string.Join(',', a.OccurredAt.ToString("o"), Csv(a.ActorLabel), a.Action, Csv(a.TargetLabel), Csv(a.TargetId), Csv(a.Ip), a.Result, Csv(a.Metadata)));
        await _audit.LogAsync("admin.audit.exported", "audit", null, $"{rows.Count} bản ghi", ct: ct);
        return CsvFile(sb.ToString(), "nhat-ky-kiem-toan.csv");
    }

    // ================= Tình trạng hệ thống =================

    [HttpGet("system/health")]
    public async Task<ActionResult<SystemHealthDto>> Health(
        [FromServices] FileStorageService storage, [FromServices] IConfiguration config, [FromServices] IWebHostEnvironment env,
        CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var checks = new List<HealthCheckDto>();

        // API
        var uptime = now - SystemRuntime.StartedAt;
        checks.Add(new HealthCheckDto("api", "Máy chủ API", "healthy", $"Đang chạy {FormatDuration(uptime)}", null,
            new Dictionary<string, string>
            {
                ["Môi trường"] = env.EnvironmentName,
                ["Khởi động lúc"] = SystemRuntime.StartedAt.ToString("o"),
                [".NET"] = RuntimeInformation.FrameworkDescription,
                ["Hệ điều hành"] = RuntimeInformation.OSDescription
            }, now));

        // Cơ sở dữ liệu
        var sw = Stopwatch.StartNew();
        try
        {
            var ok = await _db.Database.CanConnectAsync(ct);
            sw.Stop();
            var details = new Dictionary<string, string>();
            if (ok)
            {
                var version = await _db.Database.SqlQuery<string>($"SELECT version() AS \"Value\"").FirstAsync(ct);
                var size = await _db.Database.SqlQuery<long>($"SELECT pg_database_size(current_database()) AS \"Value\"").FirstAsync(ct);
                var hasAudit = await _db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'audit_logs'").FirstAsync(ct);
                var hasSprint3 = await _db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'task_attachments'").FirstAsync(ct);
                details["Phiên bản"] = version.Split(',')[0];
                details["Dung lượng"] = FormatBytes(size);
                details["Migration"] = string.Join(" · ", new[] { "001", hasSprint3 > 0 ? "002" : null, hasAudit > 0 ? "004" : null }.Where(x => x is not null));
            }
            var status = !ok ? "unhealthy" : sw.Elapsed.TotalMilliseconds > 500 ? "degraded" : "healthy";
            checks.Add(new HealthCheckDto("database", "Cơ sở dữ liệu (PostgreSQL)", status,
                ok ? $"Kết nối được · {sw.Elapsed.TotalMilliseconds:0} ms" : "Không kết nối được", sw.Elapsed.TotalMilliseconds, details, now));
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            checks.Add(new HealthCheckDto("database", "Cơ sở dữ liệu (PostgreSQL)", "unhealthy", $"Lỗi: {error.GetType().Name}", null,
                new Dictionary<string, string>(), now));
        }

        // Lưu trữ tệp
        try
        {
            var probe = Path.Combine(storage.RootPath, $".health-{Guid.NewGuid():N}");
            await System.IO.File.WriteAllTextAsync(probe, "ok", ct);
            System.IO.File.Delete(probe);
            var used = await _db.TaskAttachments.AsNoTracking().SumAsync(a => (long?)a.SizeBytes, ct) ?? 0L;
            var details = new Dictionary<string, string> { ["Thư mục"] = storage.RootPath, ["Tệp minh chứng"] = FormatBytes(used) };
            var status = "healthy";
            try
            {
                var drive = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(storage.RootPath))!);
                details["Còn trống"] = FormatBytes(drive.AvailableFreeSpace);
                if (drive.AvailableFreeSpace < 1L * 1024 * 1024 * 1024) status = "degraded";
            }
            catch (Exception) { /* Một số hệ thống không cho đọc DriveInfo */ }
            checks.Add(new HealthCheckDto("storage", "Lưu trữ tệp", status, status == "healthy" ? "Ghi/đọc được" : "Dung lượng trống dưới 1 GB", null, details, now));
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            checks.Add(new HealthCheckDto("storage", "Lưu trữ tệp", "unhealthy", $"Không ghi được: {error.GetType().Name}", null,
                new Dictionary<string, string> { ["Thư mục"] = storage.RootPath }, now));
        }

        // Bộ nhắc việc
        var reminderState = ReminderState(now);
        checks.Add(new HealthCheckDto("reminder", "Bộ nhắc việc (chạy nền mỗi phút)", reminderState,
            SystemRuntime.ReminderLastRunAt is { } last
                ? $"Lần chạy cuối {FormatDuration(now - last)} trước" + (SystemRuntime.ReminderLastStatus == "error" ? $" · lỗi {SystemRuntime.ReminderLastError}" : "")
                : "Chưa ghi nhận lần chạy nào",
            null, new Dictionary<string, string> { ["Trạng thái lần cuối"] = SystemRuntime.ReminderLastStatus }, now));

        // Webhook GitHub
        var dayAgo = now.AddDays(-1);
        var deliveries24h = await _db.GitHubDeliveries.AsNoTracking().CountAsync(d => d.ProcessedAt >= dayAgo, ct);
        var lastDelivery = await _db.GitHubDeliveries.AsNoTracking().MaxAsync(d => (DateTimeOffset?)d.ProcessedAt, ct);
        var repos = await _db.GitHubRepositories.AsNoTracking().CountAsync(ct);
        var hasSecret = !string.IsNullOrWhiteSpace(config["GitHub:WebhookSecret"]);
        checks.Add(new HealthCheckDto("github", "Webhook GitHub", repos == 0 ? "info" : hasSecret ? "healthy" : "degraded",
            repos == 0 ? "Chưa có kho mã nào được kết nối" : $"{deliveries24h} lần nhận trong 24 giờ",
            null, new Dictionary<string, string>
            {
                ["Kho đã kết nối"] = repos.ToString(),
                ["Lần nhận cuối"] = lastDelivery?.ToString("o") ?? "—",
                ["Secret webhook"] = hasSecret ? "Đã cấu hình" : "Chưa cấu hình"
            }, now));

        // Email
        var smtpHost = config["Smtp:Host"];
        checks.Add(new HealthCheckDto("email", "Gửi email (SMTP)", string.IsNullOrWhiteSpace(smtpHost) ? "info" : "healthy",
            string.IsNullOrWhiteSpace(smtpHost) ? "Chưa cấu hình — hệ thống không gửi email" : $"Máy chủ {smtpHost}",
            null, new Dictionary<string, string>(), now));

        var overall = checks.Any(c => c.Status == "unhealthy") ? "unhealthy"
            : checks.Any(c => c.Status == "degraded") ? "degraded" : "healthy";

        var info = new Dictionary<string, string>
        {
            ["Phiên bản API"] = typeof(AdminController).Assembly.GetName().Version?.ToString() ?? "—",
            [".NET"] = RuntimeInformation.FrameworkDescription,
            ["Giờ máy chủ (UTC)"] = now.ToString("yyyy-MM-dd HH:mm:ss"),
            ["Thời gian chạy"] = FormatDuration(uptime),
            ["Bộ nhớ đang dùng"] = FormatBytes(GC.GetTotalMemory(false))
        };

        return Ok(new SystemHealthDto(overall, checks, info));
    }

    // ================= Cấu hình =================

    [HttpGet("settings")]
    public async Task<ActionResult<AdminSettingsDto>> GetSettings(CancellationToken ct)
    {
        var s = await _settings.GetSecurityAsync(ct);
        var config = await _auth.GetPublicConfigAsync(ct);
        return Ok(new AdminSettingsDto(s.MinPasswordLength, s.MaxFailedLogins, s.LockoutMinutes, s.SessionHours, s.AdminElevationMinutes,
            s.AllowSelfSignup, s.AllowedEmailDomains, config.SystemName, config.SupportContact));
    }

    [HttpPut("settings")]
    public async Task<ActionResult<AdminSettingsDto>> SaveSettings([FromBody] AdminSettingsDto request, CancellationToken ct)
    {
        if (request.MinPasswordLength is < 8 or > 64) throw ApiException.BadRequest("INVALID_SETTING", "Độ dài mật khẩu tối thiểu phải từ 8 đến 64.");
        if (request.MaxFailedLogins is < 0 or > 50) throw ApiException.BadRequest("INVALID_SETTING", "Số lần sai tối đa phải từ 0 (tắt) đến 50.");
        if (request.LockoutMinutes is < 1 or > 1440) throw ApiException.BadRequest("INVALID_SETTING", "Thời gian khoá tạm phải từ 1 đến 1.440 phút.");
        if (request.SessionHours is < 1 or > 720) throw ApiException.BadRequest("INVALID_SETTING", "Thời hạn phiên phải từ 1 đến 720 giờ.");
        if (request.AdminElevationMinutes is < 5 or > 480) throw ApiException.BadRequest("INVALID_SETTING", "Thời hạn chế độ quản trị phải từ 5 đến 480 phút.");
        if (string.IsNullOrWhiteSpace(request.SystemName)) throw ApiException.BadRequest("INVALID_SETTING", "Tên hệ thống không được để trống.");

        var before = await GetSettings(ct);
        var me = Me;
        await _settings.SetAsync("security.min_password_length", request.MinPasswordLength, me, ct);
        await _settings.SetAsync("security.max_failed_logins", request.MaxFailedLogins, me, ct);
        await _settings.SetAsync("security.lockout_minutes", request.LockoutMinutes, me, ct);
        await _settings.SetAsync("security.session_hours", request.SessionHours, me, ct);
        await _settings.SetAsync("security.admin_elevation_minutes", request.AdminElevationMinutes, me, ct);
        await _settings.SetAsync("security.allow_self_signup", request.AllowSelfSignup, me, ct);
        await _settings.SetAsync("security.allowed_email_domains", (request.AllowedEmailDomains ?? string.Empty).Trim(), me, ct);
        await _settings.SetAsync("general.system_name", request.SystemName.Trim(), me, ct);
        await _settings.SetAsync("general.support_contact", (request.SupportContact ?? string.Empty).Trim(), me, ct);
        _audit.Add("admin.settings.updated", "settings", "security", "Bảo mật & đăng nhập",
            new { before = (before.Result as OkObjectResult)?.Value, after = request });
        await _db.SaveChangesAsync(ct);
        return await GetSettings(ct);
    }

    // ================= Tiện ích =================

    private async Task<User> FindUserAsync(Guid id, CancellationToken ct)
        => await _db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw ApiException.NotFound("Không tìm thấy tài khoản.");

    private async Task<bool> IsLastActiveAdminAsync(Guid userId, CancellationToken ct)
        => !await _db.Users.AnyAsync(u => u.Id != userId && u.SystemRole == "admin" && u.IsActive, ct);

    private async Task<int> RevokeAllSessionsAsync(Guid userId, CancellationToken ct, bool keepCurrent = false)
    {
        var current = User.SessionId();
        var now = DateTimeOffset.UtcNow;
        var sessions = await _db.Sessions.Where(s => s.UserId == userId && s.RevokedAt == null).ToListAsync(ct);
        var count = 0;
        foreach (var s in sessions)
        {
            if (keepCurrent && s.Id == current) continue;
            s.RevokedAt = now;
            count++;
        }
        return count;
    }

    private static string NormalizeRole(string? value)
    {
        var v = (value ?? string.Empty).Trim().ToLowerInvariant();
        return v is "admin" or "quản trị" or "quan_tri" or "quan tri" or "quản trị viên" ? "admin" : "user";
    }

    // Mật khẩu tạm 12 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/l/I).
    private static string GeneratePassword()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
        Span<char> chars = stackalloc char[12];
        for (var i = 0; i < chars.Length; i++) chars[i] = alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
        chars[4] = '-';
        return new string(chars);
    }

    private static List<string> ParseCsvLine(string line)
    {
        var result = new List<string>();
        var sb = new StringBuilder();
        var inQuotes = false;
        for (var i = 0; i < line.Length; i++)
        {
            var c = line[i];
            if (inQuotes)
            {
                if (c == '"' && i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; }
                else if (c == '"') inQuotes = false;
                else sb.Append(c);
            }
            else if (c == '"') inQuotes = true;
            else if (c == ',' || c == ';') { result.Add(sb.ToString()); sb.Clear(); }
            else sb.Append(c);
        }
        result.Add(sb.ToString());
        return result;
    }

    private static string Csv(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var needs = value.IndexOfAny([',', '"', '\n', '\r']) >= 0;
        var escaped = value.Replace("\"", "\"\"");
        return needs ? $"\"{escaped}\"" : escaped;
    }

    // UTF-8 có BOM để Excel giữ đúng dấu tiếng Việt.
    private FileContentResult CsvFile(string content, string fileName)
    {
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(content)).ToArray();
        return File(bytes, "text/csv; charset=utf-8", fileName);
    }

    private static string FormatBytes(long bytes)
    {
        string[] units = ["B", "KB", "MB", "GB", "TB"];
        double value = bytes;
        var unit = 0;
        while (value >= 1024 && unit < units.Length - 1) { value /= 1024; unit++; }
        return $"{value.ToString(unit == 0 ? "0" : "0.0", CultureInfo.GetCultureInfo("vi-VN"))} {units[unit]}";
    }

    private static string FormatDuration(TimeSpan span)
    {
        if (span.TotalMinutes < 1) return $"{Math.Max(0, (int)span.TotalSeconds)} giây";
        if (span.TotalHours < 1) return $"{(int)span.TotalMinutes} phút";
        if (span.TotalDays < 1) return $"{(int)span.TotalHours} giờ {span.Minutes} phút";
        return $"{(int)span.TotalDays} ngày {span.Hours} giờ";
    }
}

// Thông báo hệ thống đang hiệu lực — mọi người dùng đã đăng nhập đều đọc được.
// Không đưa thông tin nhạy cảm vào thông báo (GitLab cũng cảnh báo điều này).
[ApiController]
[Route("api/announcements")]
public class AnnouncementsController : ControllerBase
{
    private readonly AppDbContext _db;

    public AnnouncementsController(AppDbContext db) => _db = db;

    [HttpGet("active")]
    public async Task<ActionResult<IReadOnlyList<ActiveAnnouncementDto>>> Active(CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var isAdmin = User.IsSystemAdmin();
        var now = DateTimeOffset.UtcNow;
        var workspaceIds = await _db.WorkspaceMembers.AsNoTracking().Where(m => m.UserId == userId).Select(m => m.WorkspaceId).ToListAsync(ct);

        var rows = await _db.SystemAnnouncements.AsNoTracking()
            .Where(a => a.IsPublished && a.StartsAt <= now && (a.EndsAt == null || a.EndsAt > now))
            .Where(a => a.Audience == "all"
                || (a.Audience == "admins" && isAdmin)
                || (a.Audience == "workspace" && a.WorkspaceId != null && workspaceIds.Contains(a.WorkspaceId.Value)))
            .OrderByDescending(a => a.Severity == "critical").ThenByDescending(a => a.StartsAt)
            .Select(a => new ActiveAnnouncementDto(a.Id, a.Title, a.Body, a.Severity, a.Display, a.Dismissible, a.StartsAt, a.EndsAt))
            .ToListAsync(ct);
        return Ok(rows);
    }
}
