using Microsoft.Extensions.Options;

namespace QuanLyDuAn.Api.Services;

// Cấu hình lưu trữ tệp minh chứng (mục "Storage" trong appsettings).
public class StorageOptions
{
    // Thư mục gốc lưu tệp. Đường dẫn tương đối được tính từ thư mục ứng dụng.
    public string Root { get; set; } = "storage";

    // Kích thước tối đa cho một tệp (byte).
    public int MaxFileBytes { get; set; } = 10 * 1024 * 1024;

    // Số tệp và tổng dung lượng tối đa của một công việc.
    public int MaxFilesPerTask { get; set; } = 20;
    public long MaxBytesPerTask { get; set; } = 50L * 1024 * 1024;

    // Ảnh đại diện.
    public int AvatarMaxBytes { get; set; } = 2 * 1024 * 1024;
}

// Kết quả kiểm tra một tệp tải lên: loại MIME do máy chủ quyết định, không tin client.
public sealed record ValidatedFile(string FileName, string Extension, string ContentType, string Kind);

// Lưu tệp minh chứng trên đĩa, ngoài thư mục ứng dụng để không bị ghi đè khi deploy.
public class FileStorageService
{
    // Danh sách đuôi được phép (whitelist) → MIME chuẩn. Cố ý KHÔNG có svg/html/js/exe…
    private static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif",
        [".webp"] = "image/webp",
        [".pdf"] = "application/pdf",
        [".doc"] = "application/msword",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xls"] = "application/vnd.ms-excel",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".ppt"] = "application/vnd.ms-powerpoint",
        [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        [".txt"] = "text/plain; charset=utf-8",
        [".csv"] = "text/csv; charset=utf-8",
        [".zip"] = "application/zip",
    };

    public static readonly string[] ImageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

    private readonly StorageOptions _options;
    private readonly string _root;

    public FileStorageService(IOptions<StorageOptions> options)
    {
        _options = options.Value;
        _root = Path.IsPathRooted(_options.Root)
            ? _options.Root
            : Path.Combine(AppContext.BaseDirectory, _options.Root);
        Directory.CreateDirectory(_root);
    }

    public StorageOptions Options => _options;
    public int MaxFileBytes => _options.MaxFileBytes;

    // Thư mục gốc lưu tệp — dùng cho màn Tình trạng hệ thống.
    public string RootPath => _root;

    public static IReadOnlyList<string> AllowedExtensions => AllowedTypes.Keys.OrderBy(x => x).ToList();

    // Kiểm tra đuôi tệp nằm trong whitelist VÀ nội dung khớp chữ ký (magic bytes) của loại đó.
    // onlyImages = true dùng cho ảnh đại diện.
    public static ValidatedFile Validate(string? rawName, byte[] bytes, bool onlyImages = false)
    {
        var fileName = SanitizeFileName(rawName ?? "minh-chung");
        var ext = Path.GetExtension(fileName).ToLowerInvariant();

        if (onlyImages ? !ImageExtensions.Contains(ext) : !AllowedTypes.ContainsKey(ext))
            throw ApiException.BadRequest(
                "INVALID_TYPE",
                onlyImages
                    ? "Ảnh đại diện chỉ nhận PNG, JPG, GIF hoặc WEBP."
                    : $"Loại tệp “{(ext.Length == 0 ? "không có đuôi" : ext)}” không được phép. Chỉ nhận: {string.Join(", ", AllowedExtensions)}.");

        if (!MatchesSignature(ext, bytes))
            throw ApiException.BadRequest("INVALID_CONTENT", "Nội dung tệp không khớp với định dạng của đuôi tệp.");

        var contentType = AllowedTypes[ext];
        var kind = ImageExtensions.Contains(ext) ? "image" : "file";
        return new ValidatedFile(fileName, ext, contentType, kind);
    }

    private static bool MatchesSignature(string ext, byte[] b)
    {
        static bool StartsWith(byte[] data, params byte[] sig) => data.Length >= sig.Length && data.AsSpan(0, sig.Length).SequenceEqual(sig);
        static bool Ascii(byte[] data, int offset, string text) =>
            data.Length >= offset + text.Length && data.AsSpan(offset, text.Length).SequenceEqual(System.Text.Encoding.ASCII.GetBytes(text));

        return ext switch
        {
            ".png" => StartsWith(b, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A),
            ".jpg" or ".jpeg" => StartsWith(b, 0xFF, 0xD8, 0xFF),
            ".gif" => Ascii(b, 0, "GIF87a") || Ascii(b, 0, "GIF89a"),
            ".webp" => Ascii(b, 0, "RIFF") && Ascii(b, 8, "WEBP"),
            ".pdf" => Ascii(b, 0, "%PDF-"),
            ".docx" or ".xlsx" or ".pptx" or ".zip" => StartsWith(b, 0x50, 0x4B, 0x03, 0x04) || StartsWith(b, 0x50, 0x4B, 0x05, 0x06),
            ".doc" or ".xls" or ".ppt" => StartsWith(b, 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1),
            // Văn bản thuần: không được chứa byte NUL (dấu hiệu tệp nhị phân đổi đuôi).
            ".txt" or ".csv" => !b.AsSpan(0, Math.Min(b.Length, 8192)).Contains((byte)0),
            _ => false
        };
    }

    // Lưu nội dung tệp và trả về đường dẫn tương đối để ghi vào cơ sở dữ liệu.
    public async Task<string> SaveAsync(string relativeFolder, string fileName, Stream content, CancellationToken ct = default)
    {
        var folder = Path.Combine(_root, relativeFolder);
        Directory.CreateDirectory(folder);

        // Tên lưu trữ luôn là GUID để tránh trùng và tránh đường dẫn do tên tệp tạo ra.
        var stored = $"{Guid.NewGuid():N}{Path.GetExtension(fileName).ToLowerInvariant()}";
        var full = Path.Combine(folder, stored);

        await using (var stream = new FileStream(full, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
        {
            await content.CopyToAsync(stream, ct);
        }
        return Path.Combine(relativeFolder, stored);
    }

    // Mở tệp để tải về. Trả về null nếu đường dẫn không tồn tại.
    public Stream? Open(string relativePath)
    {
        var full = ResolvePath(relativePath);
        return File.Exists(full) ? File.OpenRead(full) : null;
    }

    public bool Exists(string relativePath) => File.Exists(ResolvePath(relativePath));

    public void Delete(string relativePath)
    {
        var full = ResolvePath(relativePath);
        if (File.Exists(full)) File.Delete(full);
    }

    // Xoá cả một thư mục (vd. khi xoá công việc / dự án). Không ném lỗi nếu thư mục không tồn tại.
    public void DeleteFolder(string relativeFolder)
    {
        try
        {
            var full = ResolvePath(relativeFolder);
            if (Directory.Exists(full)) Directory.Delete(full, recursive: true);
        }
        catch (IOException) { /* tệp đang bị mở: để lại, không chặn thao tác chính */ }
        catch (UnauthorizedAccessException) { }
    }

    public static string TaskFolder(Guid projectId, Guid taskId)
        => Path.Combine("projects", projectId.ToString("N"), "tasks", taskId.ToString("N"));

    public static string ProjectFolder(Guid projectId) => Path.Combine("projects", projectId.ToString("N"));

    // Chặn đường dẫn trồi ra ngoài thư mục lưu trữ.
    private string ResolvePath(string relativePath)
    {
        var full = Path.GetFullPath(Path.Combine(_root, relativePath));
        var root = Path.GetFullPath(_root);
        var relative = Path.GetRelativePath(root, full);
        if (relative == "." || relative == ".." || relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
            || Path.IsPathRooted(relative))
            throw new InvalidOperationException("Đường dẫn tệp không hợp lệ.");
        return full;
    }

    // MIME chuẩn theo đuôi tệp đã lưu (dùng khi trả tệp cũ được tải lên trước Sprint 4).
    public static string ContentTypeFor(string pathOrName)
        => AllowedTypes.GetValueOrDefault(Path.GetExtension(pathOrName), "application/octet-stream");

    // Kiểm tra tên tệp an toàn để lưu và hiển thị.
    public static string SanitizeFileName(string name)
    {
        var clean = Path.GetFileName(name.Replace('\\', '/')).Trim();
        if (clean.Length == 0) clean = "minh-chung";
        var invalid = Path.GetInvalidFileNameChars();
        clean = new string(clean.Select(ch => invalid.Contains(ch) || char.IsControl(ch) ? '_' : ch).ToArray());
        if (clean.Length <= 200) return clean;
        // Cắt bớt nhưng giữ đuôi tệp.
        var ext = Path.GetExtension(clean);
        return clean[..(200 - ext.Length)] + ext;
    }
}

// Thêm các header an toàn cho phản hồi tệp do người dùng tải lên.
public static class FileResponseHeaders
{
    public static void Apply(HttpResponse response, string? contentType = null)
    {
        response.Headers["X-Content-Type-Options"] = "nosniff";
        // Trình xem PDF tích hợp của Chromium không chạy trong tài liệu bị sandbox / default-src 'none',
        // nên PDF (đã kiểm tra chữ ký %PDF-) không gắn CSP này; mọi loại khác vẫn bị sandbox.
        if (!string.Equals(contentType, "application/pdf", StringComparison.OrdinalIgnoreCase))
            response.Headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
        response.Headers["Cache-Control"] = "private, max-age=300";
        response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
    }
}
