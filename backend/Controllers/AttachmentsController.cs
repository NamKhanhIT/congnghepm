using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuanLyDuAn.Api.Data;
using QuanLyDuAn.Api.DTOs;
using QuanLyDuAn.Api.Models;
using QuanLyDuAn.Api.Services;

namespace QuanLyDuAn.Api.Controllers;

/// Minh chứng hoàn thành công việc: ảnh hoặc tệp đính kèm khi báo hoàn thành.
[ApiController]
[Route("api/tasks/{taskId:guid}/attachments")]
public class AttachmentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly FileStorageService _storage;

    public AttachmentsController(AppDbContext db, AccessService access, FileStorageService storage)
    {
        _db = db;
        _access = access;
        _storage = storage;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TaskAttachmentDto>>> List(Guid taskId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.view", ct);

        var rows = await _db.TaskAttachments
            .AsNoTracking()
            .Where(a => a.TaskId == taskId)
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => new TaskAttachmentDto(
                a.Id, a.TaskId, a.FileName, a.ContentType, a.SizeBytes, a.Kind, a.Url, a.Note,
                a.UploadedByUser!.FullName, a.CreatedAt))
            .ToListAsync(ct);

        return Ok(rows);
    }

    [HttpPost]
    /// Tải minh chứng lên. Dung lượng tối đa lấy từ cấu hình Storage.
    public async Task<ActionResult<TaskAttachmentDto>> Upload(
        Guid taskId, [FromBody] UploadAttachmentRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.upload", ct);

        if (task.Status == "done")
            throw ApiException.Conflict("TASK_DONE", "Công việc đã hoàn thành, không thể thêm minh chứng.");

        var base64 = request.ContentBase64 ?? string.Empty;
        if (base64.Length == 0)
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

        if (bytes.Length == 0)
            throw ApiException.BadRequest("FILE_REQUIRED", "Tệp rỗng, không thể tải lên.");
        if (bytes.Length > _storage.MaxFileBytes)
            throw ApiException.BadRequest(
                "FILE_TOO_LARGE",
                $"Kích thước tệp vượt quá giới hạn {_storage.MaxFileBytes / (1024 * 1024)} MB.");

        var fileName = FileStorageService.SanitizeFileName(request.FileName ?? "minh-chung");
        var contentType = (request.ContentType ?? "application/octet-stream").Trim();
        if (contentType.Length > 120) contentType = contentType[..120];

        // Tệp nằm trong thư mục theo dự án để dễ dọn dẹp khi xoá dự án.
        var relativePath = await _storage.SaveAsync(
            Path.Combine("projects", task.ProjectId.ToString("N"), "tasks", taskId.ToString("N")),
            fileName,
            new MemoryStream(bytes),
            ct);

        var kind = FileStorageService.GuessKind(contentType, fileName);
        var attachment = new TaskAttachment
        {
            TaskId = taskId,
            ProjectId = task.ProjectId,
            FileName = fileName,
            ContentType = contentType,
            SizeBytes = bytes.Length,
            StoragePath = relativePath,
            Kind = kind,
            Note = (request.Note ?? string.Empty).Trim(),
            UploadedBy = userId
        };

        _db.TaskAttachments.Add(attachment);
        await _db.SaveChangesAsync(ct);

        attachment.Url = $"/api/tasks/{taskId}/attachments/{attachment.Id}";
        await _db.SaveChangesAsync(ct);

        var uploader = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.FullName).FirstAsync(ct);

        return Ok(new TaskAttachmentDto(
            attachment.Id, taskId, attachment.FileName, attachment.ContentType, attachment.SizeBytes,
            attachment.Kind, attachment.Url, attachment.Note, uploader, attachment.CreatedAt));
    }

    [HttpGet("{attachmentId:guid}")]
    /// Tảy tệp minh chứng về máy.
    public async Task<IActionResult> Download(Guid taskId, Guid attachmentId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.view", ct);

        var attachment = await _db.TaskAttachments
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.TaskId == taskId, ct);
        if (attachment is null) throw ApiException.NotFound("Không tìm thấy minh chứng.");

        var stream = _storage.Open(attachment.StoragePath);
        if (stream is null) throw ApiException.NotFound("Không tìm thấy tệp minh chứng trên máy chủ.");

        // Tên tệp khi tải về phải an toàn cho header.
        var downloadName = attachment.FileName.Replace('"', '_');
        return File(stream, attachment.ContentType, downloadName);
    }

    [HttpDelete("{attachmentId:guid}")]
    public async Task<ActionResult> Delete(Guid taskId, Guid attachmentId, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) throw ApiException.NotFound("Không tìm thấy công việc.");
        await _access.RequirePermissionAsync(task.ProjectId, userId, "attachment.delete", ct);

        var attachment = await _db.TaskAttachments
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.TaskId == taskId, ct);
        if (attachment is null) throw ApiException.NotFound("Không tìm thấy minh chứng.");

        _db.TaskAttachments.Remove(attachment);
        await _db.SaveChangesAsync(ct);
        _storage.Delete(attachment.StoragePath);
        return NoContent();
    }
}
