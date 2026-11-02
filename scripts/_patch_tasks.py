import io

p = r'e:\University\CNPM\QuanLyDuAn\backend\Controllers\TasksController.cs'
s = io.open(p, encoding='utf-8').read()

old = """        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        // Phân công, ưu tiên và hạn chót là việc của trưởng dự án.
        var touchesManagerFields =
            request.AssigneeId is not null || request.Priority is not null || request.DueAt is not null
            || request.ClearAssignee || request.ClearDueDate;
        if (touchesManagerFields && !isManager)
            throw ApiException.Forbidden("Chỉ trưởng dự án mới phân công, đổi ưu tiên hoặc đổi hạn chót được.");
"""

new = """        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        // Người tạo hoặc người phụ trách được sửa; quyền "sửa mọi công việc" cho phép sửa của người khác.
        var canEditAny = await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.editAll", ct);
        var isOwn = task.CreatedBy == userId || task.AssigneeId == userId;
        if (!canEditAny && !isOwn && !await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.edit", ct))
            throw ApiException.Forbidden("Bạn không có quyền sửa công việc này.");

        // Phân công, ưu tiên và hạn chót là việc của người có quyền tương ứng.
        var touchesManagerFields =
            request.AssigneeId is not null || request.Priority is not null || request.DueAt is not null
            || request.ClearAssignee || request.ClearDueDate;
        if (touchesManagerFields)
        {
            if (request.AssigneeId is not null || request.ClearAssignee)
                await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.assign", ct);
            if (request.Priority is not null || request.DueAt is not null || request.ClearDueDate)
                await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.priority", ct);
        }

        var previousAssignee = task.AssigneeId;
"""

assert old in s, 'khong tim thay khoi update'
s = s.replace(old, new, 1)

old2 = """        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpPost("tasks/{id:guid}/status")]"""

new2 = """        if (affected == 0)
            throw ApiException.Conflict("VERSION_CONFLICT", "Task đã bị người khác cập nhật. Hãy tải lại rồi thực hiện lại.");

        // Đổi người phụ trách thì người mới nhận thông báo, người cũ được báo đã gỡ.
        if (task.AssigneeId != previousAssignee)
        {
            if (previousAssignee is not null)
            {
                await _notifications.CreateAsync(
                    previousAssignee.Value, "taskUnassigned",
                    $"Bạn không còn phụ trách: {task.Title}",
                    $"Công việc “{task.Title}” đã được giao cho người khác.",
                    "task", task.Id, task.ProjectId, userId);
            }
            if (task.AssigneeId is not null)
            {
                await _notifications.CreateAsync(
                    task.AssigneeId.Value, "taskAssigned",
                    $"Công việc được giao: {task.Title}",
                    $"Bạn được giao công việc “{task.Title}”.",
                    "task", task.Id, task.ProjectId, userId);
            }
            await _db.SaveChangesAsync(ct);
        }

        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpPost("tasks/{id:guid}/status")]"""

assert old2 in s, 'khong tim thay khoi update 2'
s = s.replace(old2, new2, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
