using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace QuanLyDuAn.Api.Services;

// Mã hoá và giải mã token/secret GitHub bằng Data Protection
public class SecretProtector
{
    private readonly IDataProtector _protector;
    private readonly ILogger<SecretProtector> _logger;

    public SecretProtector(IDataProtectionProvider provider, ILogger<SecretProtector> logger)
    {
        _protector = provider.CreateProtector("QuanLyDuAn.GitHubSecrets.v1");
        _logger = logger;
    }

    public string? Protect(string? plainText)
    {
        if (string.IsNullOrWhiteSpace(plainText)) return null;
        return _protector.Protect(plainText.Trim());
    }

    public string? Unprotect(string? protectedText)
    {
        if (string.IsNullOrWhiteSpace(protectedText)) return null;
        try
        {
            return _protector.Unprotect(protectedText);
        }
        catch (CryptographicException ex)
        {
            _logger.LogWarning(ex, "Không giải mã được secret GitHub (khoá DataProtection đã thay đổi hoặc dữ liệu lỗi).");
            return null;
        }
    }

    public static string GenerateWebhookSecret()
        => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
}
