using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

// Minh chứng & tệp đính kèm của công việc (Sprint 3 → hoàn thiện ở Sprint 4).
// Quy tắc:
//   - Chỉ nhận đuôi tệp trong whitelist và nội dung phải khớp chữ ký của đuôi đó.
//   - Giới hạn kích thước một tệp, số tệp và tổng dung lượng mỗi công việc (cấu hình "Storage").
//   - Người tải lên được xoá tệp của mình khi công việc chưa hoàn thành; người có quyền
//     "attachment.delete" xoá được mọi tệp. Không cho xoá minh chứng cuối cùng khi đang chờ duyệt.
[ApiController]
[Route("api/tasks/{taskId:guid}/attachments")]
public class AttachmentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly FileStorageService _storage;
    private readonly NotificationService _notifications;

    public AttachmentsController(
        AppDbContext db, AccessService access, FileStorageService storage, NotificationService notifications)
    {
        _db = db;
        _access = access;
        _storage = storage;
        _notifications = notifications;
    }

    [HttpGet("/api/attachments/policy")]
    // Giới hạn tải tệp — frontend dùng để kiểm tra trước, khỏi hard-code.
    public ActionResult<AttachmentPolicyDto> Policy()
    {
        var o = _storage.Options;
        return Ok(new AttachmentPolicyDto(
            o.MaxFileBytes, o.MaxFilesPerTask, o.MaxBytesPerTask,
            FileStorageService.AllowedExtensions, o.AvatarMaxBytes, FileStorageService.ImageExtensions));
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TaskAttachmentDto>>> List(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        var member = await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.view", ct);
        var canDeleteAny = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "attachment.delete", ct);

        var rows = await _db.TaskAttachments
            .AsNoTracking()
            .Where(a => a.TaskId == taskId)
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => new
            {
                a.Id, a.TaskId, a.FileName, a.ContentType, a.SizeBytes, a.Kind, a.Url, a.Note,
                UploaderName = a.UploadedByUser!.FullName, a.CreatedAt, a.UploadedBy
            })
            .ToListAsync(ct);

        return Ok(rows.Select(a => new TaskAttachmentDto(
            a.Id, a.TaskId, a.FileName, a.ContentType, a.SizeBytes, a.Kind, a.Url, a.Note,
            a.UploaderName, a.CreatedAt, a.UploadedBy,
            CanDelete(task, userId, a.UploadedBy, canDeleteAny))).ToList());
    }

    [HttpPost]
    // Tải minh chứng lên (nội dung base64 trong JSON).
    public async Task<ActionResult<TaskAttachmentDto>> Upload(
        Guid taskId, [FromBody] UploadAttachmentRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        var member = await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.upload", ct);

        if (task.Status == "done")
            throw ApiException.Conflict("TASK_DONE", "Công việc đã hoàn thành, không thể thêm minh chứng.");

        var bytes = DecodeBase64(request.ContentBase64);
        var options = _storage.Options;
        if (bytes.Length > options.MaxFileBytes)
            throw ApiException.BadRequest("FILE_TOO_LARGE", $"Kích thước tệp vượt quá giới hạn {ToMb(options.MaxFileBytes)} MB.");

        var file = FileStorageService.Validate(request.FileName, bytes);

        // Giới hạn theo công việc.
        var usage = await _db.TaskAttachments.Where(a => a.TaskId == taskId)
            .GroupBy(a => a.TaskId)
            .Select(g => new { Count = g.Count(), Bytes = g.Sum(a => (long)a.SizeBytes) })
            .FirstOrDefaultAsync(ct);
        if (usage is not null && usage.Count >= options.MaxFilesPerTask)
            throw ApiException.Conflict("TOO_MANY_FILES", $"Mỗi công việc tối đa {options.MaxFilesPerTask} tệp minh chứng.");
        if ((usage?.Bytes ?? 0) + bytes.Length > options.MaxBytesPerTask)
            throw ApiException.Conflict("TASK_STORAGE_FULL", $"Tổng dung lượng minh chứng của công việc vượt quá {ToMb(options.MaxBytesPerTask)} MB.");

        var note = (request.Note ?? string.Empty).Trim();
        if (note.Length > 500) note = note[..500];

        // Tệp nằm trong thư mục theo dự án để dễ dọn dẹp khi xoá dự án.
        var relativePath = await _storage.SaveAsync(
            FileStorageService.TaskFolder(task.ProjectId, taskId), file.FileName, new MemoryStream(bytes), ct);

        var attachment = new TaskAttachment
        {
            TaskId = taskId,
            ProjectId = task.ProjectId,
            FileName = file.FileName,
            ContentType = file.ContentType,
            SizeBytes = bytes.Length,
            StoragePath = relativePath,
            Kind = file.Kind,
            Note = note,
            UploadedBy = userId
        };
        attachment.Url = $"/api/tasks/{taskId}/attachments/{attachment.Id}";
        _db.TaskAttachments.Add(attachment);

        // Người tạo / người phụ trách được báo có minh chứng mới (trừ chính người tải lên).
        var uploader = await _db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.FullName).FirstAsync(ct);
        var recipients = new List<Guid> { task.CreatedBy };
        if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
        await _notifications.CreateManyAsync(
            recipients, "attachmentAdded",
            $"Minh chứng mới: {task.Project!.Code}-{task.Number} {task.Title}",
            $"{uploader} đã đính kèm “{file.FileName}”.",
            "task", task.Id, task.ProjectId, userId, ct);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch
        {
            // Lưu DB thất bại thì xoá tệp vừa ghi để không để lại tệp mồ côi.
            _storage.Delete(relativePath);
            throw;
        }

        var canDeleteAny = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "attachment.delete", ct);
        return Ok(new TaskAttachmentDto(
            attachment.Id, taskId, attachment.FileName, attachment.ContentType, attachment.SizeBytes,
            attachment.Kind, attachment.Url, attachment.Note, uploader, attachment.CreatedAt,
            userId, CanDelete(task, userId, userId, canDeleteAny)));
    }

    [HttpGet("{attachmentId:guid}")]
    // Mở (ảnh/PDF) hoặc tải tệp minh chứng về máy. ?download=1 luôn tải về.
    public async Task<IActionResult> Download(Guid taskId, Guid attachmentId, [FromQuery(Name = "download")] string? downloadFlag, CancellationToken ct)
    {
        // Nhận cả ?download=1 và ?download=true (bool của ASP.NET không đọc được "1").
        var download = downloadFlag is "1" || string.Equals(downloadFlag, "true", StringComparison.OrdinalIgnoreCase);
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.view", ct);

        var attachment = await _db.TaskAttachments
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.TaskId == taskId, ct);
        if (attachment is null) throw ApiException.NotFound("Không tìm thấy minh chứng.");

        var stream = _storage.Open(attachment.StoragePath);
        if (stream is null) throw ApiException.NotFound("Không tìm thấy tệp minh chứng trên máy chủ.");

        // MIME luôn suy từ đuôi tệp đã lưu (whitelist), không dùng giá trị client gửi lên trước đây.
        var contentType = FileStorageService.ContentTypeFor(attachment.StoragePath);
        var inlineAllowed = contentType.StartsWith("image/", StringComparison.Ordinal) || contentType == "application/pdf";

        FileResponseHeaders.Apply(Response);
        if (download || !inlineAllowed)
            return File(stream, contentType, attachment.FileName);

        var disposition = new ContentDispositionHeaderValue("inline");
        disposition.SetHttpFileName(attachment.FileName);
        Response.Headers[HeaderNames.ContentDisposition] = disposition.ToString();
        return File(stream, contentType);
    }

    [HttpDelete("{attachmentId:guid}")]
    public async Task<ActionResult> Delete(Guid taskId, Guid attachmentId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await FindTaskAsync(taskId, ct);
        var member = await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.view", ct);

        var attachment = await _db.TaskAttachments
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.TaskId == taskId, ct);
        if (attachment is null) throw ApiException.NotFound("Không tìm thấy minh chứng.");

        var canDeleteAny = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "attachment.delete", ct);
        if (!CanDelete(task, userId, attachment.UploadedBy, canDeleteAny))
            throw ApiException.Forbidden(task.Status == "done"
                ? "Công việc đã hoàn thành, chỉ người có quyền xoá minh chứng mới được xoá."
                : "Bạn chỉ được xoá minh chứng do chính mình tải lên.");

        // Đang chờ duyệt thì phải còn ít nhất một minh chứng.
        if (task.Status == "review")
        {
            var count = await _db.TaskAttachments.CountAsync(a => a.TaskId == taskId, ct);
            if (count <= 1)
                throw ApiException.Conflict("EVIDENCE_REQUIRED", "Công việc đang chờ duyệt cần giữ ít nhất một minh chứng.");
        }

        _db.TaskAttachments.Remove(attachment);
        await _db.SaveChangesAsync(ct);
        _storage.Delete(attachment.StoragePath);
        return NoContent();
    }

    private static bool CanDelete(TaskItem task, Guid userId, Guid uploadedBy, bool canDeleteAny)
        => canDeleteAny || (uploadedBy == userId && task.Status != "done");

    private async Task<TaskItem> FindTaskAsync(Guid taskId, CancellationToken ct)
    {
        var task = await _db.Tasks.AsNoTracking().Include(t => t.Project).FirstOrDefaultAsync(t => t.Id == taskId, ct);
        return task ?? throw ApiException.NotFound("Không tìm thấy công việc.");
    }

    private static byte[] DecodeBase64(string? base64)
    {
        if (string.IsNullOrEmpty(base64))
            throw ApiException.BadRequest("FILE_REQUIRED", "Chưa có nội dung tệp để tải lên.");
        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(base64);
        }
        catch (FormatException)
        {
            throw ApiException.BadRequest("INVALID_FILE", "Nội dung tệp không hợp lệ.");
        }
        if (bytes.Length == 0) throw ApiException.BadRequest("FILE_REQUIRED", "Tệp rỗng, không thể tải lên.");
        return bytes;
    }

    private static string ToMb(long bytes) => (bytes / (1024.0 * 1024)).ToString("0.#");
}
