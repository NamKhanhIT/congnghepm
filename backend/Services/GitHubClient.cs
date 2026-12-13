using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace QuanLyDuAn.Api.Services;

// Gọi GitHub REST API và GitHub App API
public class GitHubClient
{
    private static readonly Regex OwnerPattern = new(@"^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$", RegexOptions.Compiled);
    private static readonly Regex RepoPattern = new(@"^[A-Za-z0-9._-]{1,100}$", RegexOptions.Compiled);

    private readonly IConfiguration _config;
    private readonly ILogger<GitHubClient> _logger;
    private readonly IHttpClientFactory _httpFactory;

    public GitHubClient(IConfiguration config, ILogger<GitHubClient> logger, IHttpClientFactory httpFactory)
    {
        _config = config;
        _logger = logger;
        _httpFactory = httpFactory;
    }

    public record VerifiedRepository(
        long Id,
        long? InstallationId,
        string FullName,
        string HtmlUrl,
        string DefaultBranch = "main",
        bool IsPrivate = false);

    public record FetchedCommit(
        string Sha,
        string Message,
        string? AuthorName,
        string? AuthorEmail,
        DateTimeOffset CommittedAt,
        string HtmlUrl);

    private string? AppPrivateKey => _config["GitHub:AppPrivateKey"];
    private string? AppId => _config["GitHub:AppId"];
    private string? AppSlug => _config["GitHub:AppSlug"];
    private string? AppClientId => _config["GitHub:AppClientId"];
    private string? AppClientSecret => _config["GitHub:AppClientSecret"];

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(AppId) && !string.IsNullOrWhiteSpace(AppClientId) && !string.IsNullOrWhiteSpace(AppClientSecret);

    // Chuẩn hoá input dạng owner/repo hoặc URL https://github.com/owner/repo(.git)
    public static string ParseRepoFullName(string raw)
    {
        var input = (raw ?? string.Empty).Trim();
        if (input.Length == 0)
            throw ApiException.BadRequest("INVALID_REPO_FORMAT", "Nhập repository dạng owner/repo hoặc URL https://github.com/owner/repo.");

        if (input.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
            || input.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
        {
            if (!Uri.TryCreate(input, UriKind.Absolute, out var uri)
                || uri.Scheme != Uri.UriSchemeHttps
                || uri.Host is not ("github.com" or "www.github.com"))
            {
                throw ApiException.BadRequest("INVALID_REPO_FORMAT", "Chỉ hỗ trợ URL HTTPS của github.com.");
            }
            input = uri.AbsolutePath.Trim('/');
        }
        else if (input.StartsWith("github.com/", StringComparison.OrdinalIgnoreCase))
        {
            input = input["github.com/".Length..].Trim('/');
        }

        if (input.EndsWith(".git", StringComparison.OrdinalIgnoreCase))
            input = input[..^4];

        var parts = input.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2)
            throw ApiException.BadRequest("INVALID_REPO_FORMAT", "Repository phải theo dạng owner/repo.");

        var owner = parts[0];
        var repo = parts[1];
        if (!OwnerPattern.IsMatch(owner) || !RepoPattern.IsMatch(repo) || repo is "." or "..")
            throw ApiException.BadRequest("INVALID_REPO_FORMAT", "Tên chủ sở hữu hoặc repository GitHub không hợp lệ.");

        return $"{owner}/{repo}";
    }

    // Xác minh repository công khai hoặc riêng tư qua GitHub REST API
    public async Task<VerifiedRepository> VerifyRepositoryAsync(string repoInput, string? accessToken, CancellationToken ct = default)
    {
        var fullName = ParseRepoFullName(repoInput);
        using var http = CreateApiClient(accessToken);

        HttpResponseMessage response;
        try
        {
            response = await SendGitHubGetAsync(http, $"https://api.github.com/repos/{fullName}", accessToken, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Không kết nối được GitHub API khi xác minh {Repo}.", fullName);
            throw ApiException.BadRequest("GITHUB_UNREACHABLE", "Không kết nối được tới GitHub API. Kiểm tra mạng và thử lại.");
        }

        using (response)
        {
            if (response.StatusCode == HttpStatusCode.NotFound && !string.IsNullOrWhiteSpace(accessToken))
                throw await DiagnoseNotFoundWithTokenAsync(fullName, accessToken, ct);
            if (!response.IsSuccessStatusCode)
                throw MapGitHubError(response, "xác minh repository", !string.IsNullOrWhiteSpace(accessToken));

            var json = await response.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            var htmlUrl = root.GetProperty("html_url").GetString() ?? string.Empty;
            var resolvedName = root.GetProperty("full_name").GetString() ?? fullName;
            var defaultBranch = root.TryGetProperty("default_branch", out var dbProp) ? dbProp.GetString() ?? "main" : "main";
            var isPrivate = root.TryGetProperty("private", out var privProp) && privProp.GetBoolean();

            if (!IsAllowedGitHubUrl(htmlUrl))
                throw ApiException.BadRequest("GITHUB_VERIFY_FAILED", "URL repository do GitHub trả về không hợp lệ.");

            return new VerifiedRepository(
                root.GetProperty("id").GetInt64(),
                null,
                resolvedName,
                htmlUrl,
                defaultBranch,
                isPrivate);
        }
    }

    // Lấy danh sách commit gần đây trên nhánh chỉ định
    public async Task<IReadOnlyList<FetchedCommit>> FetchRecentCommitsAsync(
        string fullName, string branch, string? accessToken, int limit = 30, CancellationToken ct = default)
    {
        var normalizedRepo = ParseRepoFullName(fullName);
        var shaParam = string.IsNullOrWhiteSpace(branch) ? "main" : branch.Trim();
        var perPage = Math.Clamp(limit, 1, 100);
        using var http = CreateApiClient(accessToken);

        HttpResponseMessage response;
        try
        {
            response = await SendGitHubGetAsync(
                http,
                $"https://api.github.com/repos/{normalizedRepo}/commits?sha={Uri.EscapeDataString(shaParam)}&per_page={perPage}",
                accessToken,
                ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Không kết nối được GitHub API khi đồng bộ {Repo}.", normalizedRepo);
            throw ApiException.BadRequest("GITHUB_UNREACHABLE", "Không kết nối được tới GitHub API. Kiểm tra mạng và thử lại.");
        }

        using (response)
        {
            // Kho mã vừa khởi tạo chưa có commit
            if (response.StatusCode == HttpStatusCode.Conflict)
                return [];

            if (!response.IsSuccessStatusCode)
                throw MapGitHubError(response, $"lấy commit nhánh {shaParam}", !string.IsNullOrWhiteSpace(accessToken));

            var json = await response.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];

            var items = new List<FetchedCommit>();
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                var sha = el.TryGetProperty("sha", out var sProp) ? sProp.GetString()?.Trim().ToLowerInvariant() : null;
                if (string.IsNullOrWhiteSpace(sha) || sha.Length != 40) continue;

                var htmlUrl = el.TryGetProperty("html_url", out var urlProp) ? urlProp.GetString() ?? $"https://github.com/{normalizedRepo}/commit/{sha}" : "";
                var commitObj = el.TryGetProperty("commit", out var cProp) ? cProp : default;
                var message = commitObj.ValueKind == JsonValueKind.Object && commitObj.TryGetProperty("message", out var mProp)
                    ? mProp.GetString() ?? string.Empty
                    : string.Empty;

                string? authorName = null;
                string? authorEmail = null;
                DateTimeOffset committedAt = DateTimeOffset.UtcNow;

                if (commitObj.ValueKind == JsonValueKind.Object && commitObj.TryGetProperty("author", out var aProp) && aProp.ValueKind == JsonValueKind.Object)
                {
                    authorName = aProp.TryGetProperty("name", out var nProp) ? nProp.GetString() : null;
                    authorEmail = aProp.TryGetProperty("email", out var eProp) ? eProp.GetString() : null;
                    if (aProp.TryGetProperty("date", out var dProp) && DateTimeOffset.TryParse(dProp.GetString(), out var parsedDate))
                        committedAt = parsedDate.ToUniversalTime();
                }

                if (string.IsNullOrWhiteSpace(authorName)
                    && el.TryGetProperty("author", out var ghAuthor)
                    && ghAuthor.ValueKind == JsonValueKind.Object
                    && ghAuthor.TryGetProperty("login", out var loginProp))
                {
                    authorName = loginProp.GetString();
                }

                items.Add(new FetchedCommit(sha, message, authorName, authorEmail, committedAt, htmlUrl));
            }
            return items;
        }
    }

    // Xác minh repository theo GitHub App (tương thích ngược)
    public async Task<VerifiedRepository?> GetRepositoryAsync(long installationId, long repositoryId, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            _logger.LogWarning("Chưa cấu hình GitHub App; không thể xác minh repository {RepositoryId}.", repositoryId);
            return null;
        }

        var accessToken = await GetInstallationTokenAsync(installationId, ct);
        if (accessToken is null) return null;

        using var http = CreateApiClient(accessToken);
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
        var defaultBranch = root.TryGetProperty("default_branch", out var dbProp) ? dbProp.GetString() ?? "main" : "main";
        var isPrivate = root.TryGetProperty("private", out var privProp) && privProp.GetBoolean();

        if (!IsAllowedGitHubUrl(htmlUrl)) return null;

        return new VerifiedRepository(root.GetProperty("id").GetInt64(), installationId, fullName, htmlUrl, defaultBranch, isPrivate);
    }

    public static bool IsAllowedGitHubUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttps) return false;
        return uri.Host is "github.com" or "www.github.com";
    }

    private static string? NormalizeToken(string? accessToken)
    {
        var token = accessToken?.Trim();
        if (string.IsNullOrWhiteSpace(token)) return null;
        if (token.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            token = token["Bearer ".Length..].Trim();
        else if (token.StartsWith("token ", StringComparison.OrdinalIgnoreCase))
            token = token["token ".Length..].Trim();
        return token.Length == 0 ? null : token;
    }

    private HttpClient CreateApiClient(string? accessToken)
    {
        var http = _httpFactory.CreateClient();
        http.Timeout = TimeSpan.FromSeconds(15);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("QuanLyDuAn/1.0");
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        var cleanToken = NormalizeToken(accessToken);
        if (cleanToken is not null)
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cleanToken);
        return http;
    }

    // Theo dõi tối đa 2 lần chuyển hướng của api.github.com mà không làm rơi Authorization header (repo vừa đổi tên)
    private static async Task<HttpResponseMessage> SendGitHubGetAsync(
        HttpClient http, string url, string? accessToken, CancellationToken ct)
    {
        var current = url;
        var cleanToken = NormalizeToken(accessToken);
        for (var i = 0; i < 3; i++)
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, current);
            if (cleanToken is not null)
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cleanToken);

            var res = await http.SendAsync(req, ct);
            var code = (int)res.StatusCode;
            if (code is 301 or 302 or 307 or 308 && res.Headers.Location is { } loc)
            {
                var nextUri = loc.IsAbsoluteUri ? loc : new Uri(new Uri(current), loc);
                if (nextUri.Scheme == Uri.UriSchemeHttps && nextUri.Host == "api.github.com")
                {
                    res.Dispose();
                    current = nextUri.ToString();
                    continue;
                }
            }
            return res;
        }
        return await http.GetAsync(current, ct);
    }

    // Kiểm tra chi tiết nguyên nhân 404 khi đã có PAT
    private async Task<ApiException> DiagnoseNotFoundWithTokenAsync(string fullName, string accessToken, CancellationToken ct)
    {
        try
        {
            using var probeClient = CreateApiClient(accessToken);
            using var userRes = await probeClient.GetAsync("https://api.github.com/user", ct);
            if (userRes.StatusCode == HttpStatusCode.Unauthorized)
                return ApiException.BadRequest("GITHUB_TOKEN_INVALID", "Personal Access Token không hợp lệ hoặc đã hết hạn.");

            var scopes = userRes.Headers.TryGetValues("X-OAuth-Scopes", out var vals)
                ? string.Join(", ", vals).Trim()
                : null;

            string? login = null;
            if (userRes.IsSuccessStatusCode)
            {
                using var doc = JsonDocument.Parse(await userRes.Content.ReadAsStringAsync(ct));
                login = doc.RootElement.TryGetProperty("login", out var lProp) ? lProp.GetString() : null;
            }

            if (scopes is not null && !scopes.Split(',', StringSplitOptions.TrimEntries).Any(s => string.Equals(s, "repo", StringComparison.OrdinalIgnoreCase)))
            {
                var scopeNote = string.IsNullOrWhiteSpace(scopes) ? "trống" : scopes;
                return ApiException.BadRequest(
                    "GITHUB_TOKEN_MISSING_SCOPE",
                    $"Classic PAT của {(login is null ? "bạn" : $"@{login}")} thiếu quyền 'repo' (hiện chỉ có: {scopeNote}) nên GitHub ẩn repo private “{fullName}”.");
            }

            var who = login is not null ? $"tài khoản @{login}" : "PAT đã nhập";
            return ApiException.BadRequest(
                "GITHUB_REPO_NOT_FOUND",
                $"Đã xác thực {who} nhưng GitHub vẫn trả về 404 cho “{fullName}”. Hãy kiểm tra: (1) ở mục Repository access của Fine-grained PAT không để 'Public Repositories' mà phải chọn 'All repositories' hoặc 'Only select repositories' kèm repo này; (2) bật Repository permissions: Metadata (Read-only) + Contents (Read-only); (3) nếu repo nằm trong Organization/nhóm, Resource owner phải là Organization đó (hoặc dùng Classic PAT tick scope 'repo'); (4) kiểm tra đúng tên owner/repo.");
        }
        catch
        {
            return ApiException.BadRequest(
                "GITHUB_REPO_NOT_FOUND",
                $"Không tìm thấy repository “{fullName}” trên GitHub, hoặc PAT chưa được cấp quyền đọc repository này.");
        }
    }

    private static ApiException MapGitHubError(HttpResponseMessage response, string action, bool hasToken)
    {
        return response.StatusCode switch
        {
            HttpStatusCode.NotFound => ApiException.BadRequest(
                "GITHUB_REPO_NOT_FOUND",
                hasToken
                    ? $"Không tìm thấy repository/nhánh trên GitHub khi {action}, hoặc PAT chưa có quyền truy cập."
                    : $"Không tìm thấy repository trên GitHub khi {action}. Nếu đây là repository private, hãy nhập Personal Access Token (PAT)."),
            HttpStatusCode.Unauthorized => ApiException.BadRequest(
                "GITHUB_TOKEN_INVALID",
                "Personal Access Token không hợp lệ hoặc đã hết hạn."),
            HttpStatusCode.Forbidden => ApiException.BadRequest(
                "GITHUB_RATE_LIMIT",
                hasToken
                    ? "PAT thiếu quyền đọc repository hoặc đã chạm giới hạn GitHub API."
                    : "GitHub từ chối truy cập hoặc tạm hết giới hạn API ẩn danh. Hãy thêm Personal Access Token (PAT) và thử lại."),
            _ => ApiException.BadRequest(
                "GITHUB_API_ERROR",
                $"GitHub trả về mã lỗi {(int)response.StatusCode} khi {action}.")
        };
    }

    // Lấy installation token
    private async Task<string?> GetInstallationTokenAsync(long installationId, CancellationToken ct)
    {
        var privateKey = AppPrivateKey?.Replace("\\n", "\n");
        if (string.IsNullOrWhiteSpace(privateKey) || string.IsNullOrWhiteSpace(AppId))
        {
            _logger.LogWarning("Chưa cấu hình khóa riêng hoặc AppId của GitHub App.");
            return null;
        }

        var jwt = GitHubJwt.Create(privateKey, AppId!, AppSlug);
        using var http = CreateApiClient(jwt);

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

// Tạo JWT cho GitHub App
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
