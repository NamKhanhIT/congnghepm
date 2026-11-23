using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Services;

// Tham số chung cho mọi danh sách: ?page=&pageSize=&q=&filter=
public class ListQuery
{
    public const int MaxPageSize = 100;

    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string? Q { get; set; }
    public string? Filter { get; set; }

    public int SafePage => Math.Max(1, Page);
    public int SafePageSize => Math.Clamp(PageSize, 1, MaxPageSize);

    // Từ khoá đã chuẩn hoá, rỗng thì null
    public string? Term
    {
        get
        {
            var term = (Q ?? string.Empty).Trim();
            if (term.Length == 0) return null;
            return term.Length > 100 ? term[..100] : term;
        }
    }

    public string FilterKey => (Filter ?? "all").Trim().ToLowerInvariant();
}

// Kết quả một trang
public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total, int TotalPages);

public static class Paging
{
    // Đếm tổng rồi lấy đúng một trang; trang vượt quá thì về trang cuối
    public static async Task<PagedResult<TOut>> ToPagedAsync<T, TOut>(
        this IQueryable<T> ordered, ListQuery query, Expression<Func<T, TOut>> select, CancellationToken ct = default)
    {
        var size = query.SafePageSize;
        var total = await ordered.CountAsync(ct);
        var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)size));
        var page = Math.Min(query.SafePage, totalPages);

        var items = total == 0
            ? new List<TOut>()
            : await ordered.Skip((page - 1) * size).Take(size).Select(select).ToListAsync(ct);

        return new PagedResult<TOut>(items, page, size, total, totalPages);
    }

    // Mẫu ILIKE an toàn: escape %, _ và \
    public static string Like(string term)
        => "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";

    public const string LikeEscape = "\\";
}
