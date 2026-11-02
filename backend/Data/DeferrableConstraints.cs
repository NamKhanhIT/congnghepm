using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Data;

/// <summary>
/// <para>
/// Khi chuyển một dự án sang không gian làm việc khác, bảng <c>project_members</c>
/// bị kẹp giữa hai khoá ngoại composite:
/// </para>
/// <list type="bullet">
///   <item><description><c>(project_id, workspace_id) → projects(id, workspace_id)</c></description></item>
///   <item><description><c>(workspace_id, user_id) → workspace_members(workspace_id, user_id)</c></description></item>
/// </list>
/// <para>
/// Nếu kiểm tra ngay lập tức, không có thứ tự cập nhật nào thỏa mãn cả hai: đổi
/// <c>projects.workspace_id</c> trước thì <c>project_members</c> hỏng khoá ngoại tới dự án,
/// đổi <c>project_members.workspace_id</c> trước thì hỏng khoá ngoại tới không gian.
/// </para>
/// <para>
/// Hai khoá ngoại này được khai báo <c>DEFERRABLE INITIALLY IMMEDIATE</c> trong database,
/// nên trong một transaction ta có thể hoãn kiểm tra tới lúc commit bằng
/// <c>SET CONSTRAINTS ... DEFERRED</c>.
/// </para>
/// </summary>
public static class DeferrableConstraints
{
    /// <summary>Các khoá ngoại được hoãn kiểm tra khi chuyển dự án giữa các không gian.</summary>
    public const string ProjectMembersConstraints =
        "project_members_project_id_workspace_id_fkey, project_members_workspace_id_user_id_fkey";

    /// <summary>
    /// Bắt đầu transaction và hoãn kiểm tra hai khoá ngoại composite của <c>project_members</c>.
    /// Phải dùng <c>await using</c> để transaction được commit/rollback đúng cách.
    /// </summary>
    public static async Task BeginDeferredProjectMoveAsync(
        AppDbContext db, CancellationToken ct = default)
    {
        var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {ProjectMembersConstraints} DEFERRED", ct);
        // tx được trả về qua CurrentTransaction của DbContext, caller chịu trách nhiệm commit.
    }
}
