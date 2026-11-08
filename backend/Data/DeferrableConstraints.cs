using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Data;

// Hoãn kiểm tra khóa ngoại khi chuyển dự án giữa các không gian làm việc.
public static class DeferrableConstraints
{
    // Các khoá ngoại được hoãn kiểm tra khi chuyển dự án giữa các không gian.
    public const string ProjectMembersConstraints =
        "project_members_project_id_workspace_id_fkey, project_members_workspace_id_user_id_fkey";

    // Bắt đầu transaction và hoãn kiểm tra hai khóa ngoại của project_members.
    public static async Task BeginDeferredProjectMoveAsync(
        AppDbContext db, CancellationToken ct = default)
    {
        var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {ProjectMembersConstraints} DEFERRED", ct);
        // tx được trả về qua CurrentTransaction của DbContext, caller chịu trách nhiệm commit.
    }
}
