using Microsoft.EntityFrameworkCore;

namespace QuanLyDuAn.Api.Data;

// Hoãn kiểm tra khoá ngoại
public static class DeferrableConstraints
{
    // Khoá ngoại được hoãn
    public const string ProjectMembersConstraints =
        "project_members_project_id_workspace_id_fkey, project_members_workspace_id_user_id_fkey";

    // Mở transaction và hoãn khoá ngoại
    public static async Task BeginDeferredProjectMoveAsync(
        AppDbContext db, CancellationToken ct = default)
    {
        var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            $"SET CONSTRAINTS {ProjectMembersConstraints} DEFERRED", ct);
    }
}
