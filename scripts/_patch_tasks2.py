import io

p = r'e:\University\CNPM\QuanLyDuAn\backend\Controllers\TasksController.cs'
s = io.open(p, encoding='utf-8').read()

old = """        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        var next = request.Status?.Trim().ToLowerInvariant() ?? string.Empty;
        if (!Statuses.Contains(next))
            throw ApiException.BadRequest("INVALID_STATUS", "Trạng thái phải là todo, doing, review hoặc done.");

        var current = task.Status;
        if (current == next)
            throw ApiException.Conflict("STATUS_UNCHANGED", "Task đã ở trạng thái này.");
        if (current == "done")
            throw ApiException.Conflict("TASK_DONE", "Task đã hoàn thành, không mở lại được trong MVP.");
        if (!IsKnownTransition(current, next))
            throw ApiException.Conflict("INVALID_TRANSITION", $"Không thể chuyển từ {current} sang {next}.");
        // Nghiệm thu và trả lại là việc của trưởng dự án, thiếu quyền thì 403 chứ không phải 409.
        if (RequiresManager(current, next) && !isManager)
            throw ApiException.Forbidden("Chỉ trưởng dự án mới xác nhận hoàn thành hoặc trả lại task đã ở review.");
"""

new = """        var member = await _access.RequireProjectMemberAsync(task.ProjectId, userId, ct);
        var isManager = member.Role == "manager";

        var next = request.Status?.Trim().ToLowerInvariant() ?? string.Empty;
        if (!Statuses.Contains(next))
            throw ApiException.BadRequest("INVALID_STATUS", "Trạng thái phải là todo, doing, review hoặc done.");

        var current = task.Status;
        if (current == next)
            throw ApiException.Conflict("STATUS_UNCHANGED", "Task đã ở trạng thái này.");
        if (current == "done")
            throw ApiException.Conflict("TASK_DONE", "Task đã hoàn thành, không mở lại được trong MVP.");
        if (!IsKnownTransition(current, next))
            throw ApiException.Conflict("INVALID_TRANSITION", $"Không thể chuyển từ {current} sang {next}.");

        // Đổi trạng thái nói chung cần quyền task.changeStatus.
        await RequirePermissionAsync(task.ProjectId, userId, member.Role, "task.changeStatus", ct);

        // Nghiệm thu và trả lại là việc của người có quyền duyệt, thiếu quyền thì 403 chứ không phải 409.
        if (RequiresManager(current, next) && !await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "task.approve", ct))
            throw ApiException.Forbidden("Bạn không có quyền xác nhận hoàn thành hoặc trả lại công việc đang chờ duyệt.");

        // Báo hoàn thành cần có minh chứng kèm theo.
        if (next == "review" && !await _access.HasPermissionAsync(task.ProjectId, userId, member.Role, "attachment.upload", ct))
            throw ApiException.Forbidden("Bạn không có quyền đính kèm minh chứng cho công việc này.");
"""

assert old in s, 'khong tim thay status'
s = s.replace(old, new, 1)

old2 = """        _db.TaskStatusHistories.Add(new TaskStatusHistory
        {
            TaskId = id,
            ChangedBy = userId,
            OldStatus = current,
            NewStatus = next
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
"""

new2 = """        _db.TaskStatusHistories.Add(new TaskStatusHistory
        {
            TaskId = id,
            ChangedBy = userId,
            OldStatus = current,
            NewStatus = next
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        // Người phụ trách và người tạo được báo khi trạng thái công việc thay đổi.
        var project = await _db.Projects.AsNoTracking().FirstAsync(p => p.Id == task.ProjectId, ct);
        var code = $"{project.Code}-{task.Number}";
        var statusLabel = StatusLabel(next);

        var recipients = new List<Guid>();
        if (task.AssigneeId is not null) recipients.Add(task.AssigneeId.Value);
        if (task.CreatedBy != userId) recipients.Add(task.CreatedBy);

        await _notifications.CreateManyAsync(
            recipients.Distinct(),
            "taskStatus",
            $"{code} · {statusLabel}",
            $"Công việc “{task.Title}” chuyển từ {StatusLabel(current)} sang {statusLabel}.",
            "task", task.Id, task.ProjectId, userId);
        await _db.SaveChangesAsync(ct);
"""

assert old2 in s, 'khong tim thay history'
s = s.replace(old2, new2, 1)

old3 = """        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        var code = await _db.Projects.AsNoTracking().Where(p => p.Id == task.ProjectId).Select(p => p.Code).FirstAsync(ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpGet("tasks/{id:guid}/history")]"""

new3 = """        var updated = await _db.Tasks.AsNoTracking().Include(t => t.AssigneeMembership).ThenInclude(m => m!.User).FirstAsync(t => t.Id == id, ct);
        return Ok(ToDto(updated, code, updated.AssigneeMembership?.User?.FullName));
    }

    [HttpGet("tasks/{id:guid}/history")]"""

assert old3 in s, 'khong tim thay status return'
s = s.replace(old3, new3, 1)

# Thêm helper RequirePermissionAsync và StatusLabel
old4 = """    private async Task RequireProjectMemberAsync(Guid projectId, Guid userId, CancellationToken ct)
    {
        var isMember = await _db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);
        if (!isMember)
            throw ApiException.BadRequest("ASSIGNEE_NOT_IN_PROJECT", "Người phụ trách phải là thành viên của dự án.");
    }
"""

new4 = """    private async Task RequireProjectMemberAsync(Guid projectId, Guid userId, CancellationToken ct)
    {
        var isMember = await _db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);
        if (!isMember)
            throw ApiException.BadRequest("ASSIGNEE_NOT_IN_PROJECT", "Người phụ trách phải là thành viên của dự án.");
    }

    /// Kiểm tra một quyền cụ thể theo ma trận phân quyền của dự án.
    private async Task RequirePermissionAsync(Guid projectId, Guid userId, string role, string permission, CancellationToken ct)
    {
        if (!await _access.HasPermissionAsync(projectId, userId, role, permission, ct))
            throw ApiException.Forbidden($"Bạn không có quyền “{permission}” trong dự án này.");
    }

    private static string StatusLabel(string status) => status switch
    {
        "todo" => "Chưa làm",
        "doing" => "Đang làm",
        "review" => "Chờ duyệt",
        "done" => "Hoàn thành",
        _ => status
    };
"""

assert old4 in s, 'khong tim thay helper'
s = s.replace(old4, new4, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
