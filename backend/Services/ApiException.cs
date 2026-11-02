using Microsoft.AspNetCore.Mvc;
using QuanLyDuAn.Api.DTOs;

namespace QuanLyDuAn.Api.Services;

/// Lỗi nghiệp vụ có mã và thông điệp rõ ràng, trả về cho client dưới dạng JSON.
/// </summary>
public class ApiException : Exception
{
    public int StatusCode { get; }
    public string Code { get; }

    public ApiException(int statusCode, string code, string message) : base(message)
    {
        StatusCode = statusCode;
        Code = code;
    }

    public static ApiException BadRequest(string code, string message) => new(400, code, message);
    public static ApiException Unauthorized(string message = "Bạn cần đăng nhập để tiếp tục.") => new(401, "UNAUTHENTICATED", message);
    public static ApiException Forbidden(string message = "Bạn không có quyền thực hiện thao tác này.") => new(403, "FORBIDDEN", message);
    public static ApiException NotFound(string message = "Không tìm thấy tài nguyên.") => new(404, "NOT_FOUND", message);
    public static ApiException NotFound(string code, string message) => new(404, code, message);
    public static ApiException Conflict(string code, string message) => new(409, code, message);
}

public static class ApiResults
{
    public static Task ErrorAsync(HttpContext context, int statusCode, string code, string message)
    {
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json; charset=utf-8";
        return context.Response.WriteAsJsonAsync(new { code, message });
    }

    public static Task ErrorAsync(HttpContext context, ApiException error)
        => ErrorAsync(context, error.StatusCode, error.Code, error.Message);
}
