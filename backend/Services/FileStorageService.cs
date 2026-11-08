using Microsoft.Extensions.Options;

namespace QuanLyDuAn.Api.Services;

// Cấu hình lưu trữ tệp minh chứng.
public class StorageOptions
{
    // Thư mục gốc lưu tệp. Đường dẫn tương đối được tính từ thư mục ứng dụng.
    public string Root { get; set; } = "storage";

    // Kích thước tối đa cho một tệp (byte).
    public int MaxFileBytes { get; set; } = 10 * 1024 * 1024;
}

// Lưu tệp minh chứng trên đĩa, ngoài thư mục ứng dụng để không bị ghi đè khi deploy.
public class FileStorageService
{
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

    public int MaxFileBytes => _options.MaxFileBytes;

    // Lưu nội dung tệp và trả về đường dẫn tương đối để ghi vào cơ sở dữ liệu.
    public async Task<string> SaveAsync(string relativeFolder, string fileName, Stream content, CancellationToken ct = default)
    {
        var folder = Path.Combine(_root, relativeFolder);
        Directory.CreateDirectory(folder);

        // Tên lưu trữ luôn là GUID để tránh trùng và tránh đường dẫn do tên tệp tạo ra.
        var stored = $"{Guid.NewGuid():N}{Path.GetExtension(fileName)}";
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

    // Chặn đường dẫn trồi ra ngoài thư mục lưu trữ.
    private string ResolvePath(string relativePath)
    {
        var full = Path.GetFullPath(Path.Combine(_root, relativePath));
        var root = Path.GetFullPath(_root);
        var relative = Path.GetRelativePath(root, full);
        if (relative == ".." || relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal))
            throw new InvalidOperationException("Đường dẫn tệp không hợp lệ.");
        return full;
    }

    // Đoán loại tệp để hiển thị đúng (ảnh hay tệp thường).
    public static string GuessKind(string contentType, string fileName)
    {
        if (contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)) return "image";
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        return ext is ".png" or ".jpg" or ".jpeg" or ".gif" or ".webp" or ".bmp" or ".svg" ? "image" : "file";
    }

    // Kiểm tra tên tệp an toàn để lưu và hiển thị.
    public static string SanitizeFileName(string name)
    {
        var clean = Path.GetFileName(name.Replace('\\', '/')).Trim();
        if (clean.Length == 0) clean = "minh-chung";
        var invalid = Path.GetInvalidFileNameChars();
        clean = new string(clean.Select(ch => invalid.Contains(ch) ? '_' : ch).ToArray());
        return clean.Length > 200 ? clean[..200] : clean;
    }
}
