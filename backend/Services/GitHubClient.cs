using System.Net.Http.Headers;
using System.Text.Json;

namespace QuanLyDuAn.Api.Services;

/// Gọi GitHub API để xác minh installation và repository trước khi liên kết.
/// Khóa app chỉ nằm ở cấu hình phía server.
/// </summary>
public class GitHubClient
{
    private readonly IConfiguration _config;
    private readonly ILogger<GitHubClient> _logger;

    public GitHubClient(IConfiguration config, ILogger<GitHubClient> logger)
    {
        _config = config;
        _logger = logger;
    }

    public record VerifiedRepository(long Id, long InstallationId, string FullName, string HtmlUrl);

    private string? AppPrivateKey => _config["GitHub:AppPrivateKey"];
    private string? AppId => _config["GitHub:AppId"];
    private string? AppSlug => _config["GitHub:AppSlug"];
    private string? AppClientId => _config["GitHub:AppClientId"];
    private string? AppClientSecret => _config["GitHub:AppClientSecret"];

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(AppId) && !string.IsNullOrWhiteSpace(AppClientId) && !string.IsNullOrWhiteSpace(AppClientSecret);

    /// Xác minh repository thuộc installation được cấp quyền.
    public async Task<VerifiedRepository?> GetRepositoryAsync(long installationId, long repositoryId, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            _logger.LogWarning("Chưa cấu hình GitHub App; không thể xác minh repository {RepositoryId}.", repositoryId);
            return null;
        }

        var accessToken = await GetInstallationTokenAsync(installationId, ct);
        if (accessToken is null) return null;

        using var http = new HttpClient();
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("QuanLyDuAn/1.0");

        using var response = await http.GetAsync($"https://api.github.com/repositories/{repositoryId}", ct);
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("GitHub trả về {Status} khi kiểm tra repository {RepositoryId}.", (int)response.StatusCode, repositoryId);
            return null;
        }

        var json = await response.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var htmlUrl = root.GetProperty("html_url").GetString() ?? string.Empty;
        var fullName = root.GetProperty("full_name").GetString() ?? string.Empty;

        // URL trả về từ GitHub phải là HTTPS và thuộc miền GitHub cho phép.
        if (!IsAllowedGitHubUrl(htmlUrl)) return null;

        return new VerifiedRepository(root.GetProperty("id").GetInt64(), installationId, fullName, htmlUrl);
    }

    public static bool IsAllowedGitHubUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttps) return false;
        return uri.Host is "github.com" or "www.github.com";
    }

    /// Đổi khóa riêng của GitHub App thành JWT rồi đổi installation token.
    private async Task<string?> GetInstallationTokenAsync(long installationId, CancellationToken ct)
    {
        var privateKey = AppPrivateKey?.Replace("\\n", "\n");
        if (string.IsNullOrWhiteSpace(privateKey) || string.IsNullOrWhiteSpace(AppId))
        {
            _logger.LogWarning("Chưa cấu hình khóa riêng hoặc AppId của GitHub App.");
            return null;
        }

        var jwt = GitHubJwt.Create(privateKey, AppId!, AppSlug);
        using var http = new HttpClient();
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", jwt);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("QuanLyDuAn/1.0");
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));

        using var response = await http.PostAsync(
            $"https://api.github.com/app/installations/{installationId}/access_tokens", null, ct);
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Không tạo được installation token {InstallationId}: {Status}.", installationId, (int)response.StatusCode);
            return null;
        }

        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return doc.RootElement.TryGetProperty("token", out var token) ? token.GetString() : null;
    }
}

/// Tạo JWT RS256 cho GitHub App.
public static class GitHubJwt
{
    public static string Create(string privateKeyPem, string appId, string? appSlug)
    {
        var issuedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var expiresAt = issuedAt + 540;
        var header = "{\"alg\":\"RS256\",\"typ\":\"JWT\"}";
        var payload = appSlug is null
            ? $"{{\"iat\":{issuedAt},\"exp\":{expiresAt},\"iss\":\"{appId}\"}}"
            : $"{{\"iat\":{issuedAt},\"exp\":{expiresAt},\"iss\":\"{appId}\"}}";
        var unsigned = $"{Base64Url(header)}.{Base64Url(payload)}";
        using var rsa = System.Security.Cryptography.RSA.Create();
        rsa.ImportFromPem(privateKeyPem);
        var signature = rsa.SignData(System.Text.Encoding.UTF8.GetBytes(unsigned), System.Security.Cryptography.HashAlgorithmName.SHA256, System.Security.Cryptography.RSASignaturePadding.Pkcs1);
        return $"{unsigned}.{Base64Url(signature)}";
    }

    private static string Base64Url(string value) =>
        Base64Url(System.Text.Encoding.UTF8.GetBytes(value));

    private static string Base64Url(byte[] value) =>
        Convert.ToBase64String(value).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
