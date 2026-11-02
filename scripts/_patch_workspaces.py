import io

p = r'e:\University\CNPM\QuanLyDuAn\backend\Controllers\WorkspacesController.cs'
s = io.open(p, encoding='utf-8').read()

old = """    [HttpPost]
    public async Task<ActionResult<WorkspaceDto>> Create([FromBody] CreateWorkspaceRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên không gian làm việc không được để trống.");

        var workspace = new Workspace { Name = name, CreatedBy = userId };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(ct);

        _db.WorkspaceMembers.Add(new WorkspaceMember
        {
            WorkspaceId = workspace.Id,
            UserId = userId,
            Role = "owner"
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new WorkspaceDto(workspace.Id, workspace.Name, "owner", workspace.CreatedAt));
    }
"""

new = """    [HttpPost]
    public async Task<ActionResult<WorkspaceDto>> Create([FromBody] CreateWorkspaceRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên không gian làm việc không được để trống.");

        var workspace = new Workspace { Name = name, CreatedBy = userId };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(ct);

        _db.WorkspaceMembers.Add(new WorkspaceMember
        {
            WorkspaceId = workspace.Id,
            UserId = userId,
            Role = "owner"
        });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new WorkspaceDto(workspace.Id, workspace.Name, "owner", workspace.CreatedAt));
    }

    [HttpPost("with-projects")]
    /// Tạo không gian làm việc mới kèm các dự án có sẵn được chọn.
    /// Dự án được thêm vào sẽ chuyển sang không gian mới, người tạo là trưởng dự án.
    public async Task<ActionResult<CreateWorkspaceWithProjectsResponse>> CreateWithProjects(
        [FromBody] CreateWorkspaceWithProjectsRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) throw ApiException.BadRequest("INVALID_NAME", "Tên không gian làm việc không được để trống.");

        var projectIds = (request.ProjectIds ?? []).Distinct().ToList();

        // Chỉ được thêm dự án mà người tạo đang là trưởng — tránh chiếm dự án của người khác.
        var ownedProjects = await _db.ProjectMembers
            .Where(m => m.UserId == userId && m.Role == "manager" && projectIds.Contains(m.ProjectId))
            .Select(m => new { m.ProjectId, m.Project!.Code, m.Project.Name })
            .ToListAsync(ct);

        if (ownedProjects.Count != projectIds.Count)
            throw ApiException.BadRequest("PROJECT_NOT_OWNED", "Chỉ thêm được dự án mà bạn đang là trưởng dự án.");

        // Mã dự án phải khác nhau trong phạm vi không gian mới.
        var codes = (request.Codes ?? []).ToDictionary(c => c.ProjectId, c => c.Code.Trim().ToUpperInvariant());
        if (codes.Count != projectIds.Count)
            throw ApiException.BadRequest("MISSING_CODE", "Mỗi dự án cần một mã riêng trong không gian mới.");

        var workspace = new Workspace { Name = name, CreatedBy = userId };
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(ct);

        _db.WorkspaceMembers.Add(new WorkspaceMember
        {
            WorkspaceId = workspace.Id,
            UserId = userId,
            Role = "owner"
        });
        await _db.SaveChangesAsync(ct);

        var members = await _db.ProjectMembers.Where(m => projectIds.Contains(m.ProjectId)).ToListAsync(ct);
        foreach (var member in members) member.WorkspaceId = workspace.Id;
        await _db.SaveChangesAsync(ct);

        var projects = await _db.Projects.Where(p => projectIds.Contains(p.Id)).ToListAsync(ct);
        foreach (var project in projects)
        {
            if (codes.TryGetValue(project.Id, out var code) && code.Length > 0)
            {
                if (!System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z][A-Z0-9]{1,9}$"))
                    throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");
                project.Code = code;
            }
            project.UpdatedAt = DateTimeOffset.UtcNow;
        }
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var items = projects.Select(p => new ProjectDto(
            p.Id, workspace.Id, p.Code, p.Name, p.Description, "manager", p.CreatedAt)).ToList();

        return Ok(new CreateWorkspaceWithProjectsResponse(
            new WorkspaceDto(workspace.Id, workspace.Name, "owner", workspace.CreatedAt), items));
    }
"""

assert old in s
s = s.replace(old, new, 1)

# them endpoint them du an co san vao khong gian
old2 = """    [HttpGet("{id:guid}/projects")]
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> Projects(Guid id, CancellationToken ct)    {"""

new2 = """    [HttpPost("{id:guid}/projects/attach")]
    /// Thêm dự án có sẵn (thuộc không gian khác) vào không gian này.
    /// Người thêm phải là trưởng của dự án đó, và dự án sẽ chuyển sang không gian mới.
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> AttachExistingProjects(
        Guid id, [FromBody] AttachProjectsRequest request, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceOwnerAsync(id, userId, ct);

        var projectIds = (request.ProjectIds ?? []).Distinct().ToList();
        if (projectIds.Count == 0)
            throw ApiException.BadRequest("NO_PROJECTS", "Chọn ít nhất một dự án để thêm.");

        var owned = await _db.ProjectMembers
            .Where(m => m.UserId == userId && m.Role == "manager" && projectIds.Contains(m.ProjectId))
            .Select(m => m.ProjectId)
            .ToListAsync(ct);
        if (owned.Count != projectIds.Count)
            throw ApiException.BadRequest("PROJECT_NOT_OWNED", "Chỉ thêm được dự án mà bạn đang là trưởng dự án.");

        var projects = await _db.Projects.Where(p => projectIds.Contains(p.Id)).ToListAsync(ct);
        if (projects.Count != projectIds.Count)
            throw ApiException.NotFound("PROJECT_NOT_FOUND", "Không tìm thấy một trong các dự án đã chọn.");

        var duplicated = projects.Any(p => p.WorkspaceId == id);
        if (duplicated)
            throw ApiException.Conflict("ALREADY_IN_WORKSPACE", "Dự án đã nằm trong không gian này.");

        // Mã dự án trong không gian mới không được trùng với dự án đang có.
        foreach (var project in projects)
        {
            var targetCode = (request.Codes is not null && request.Codes.TryGetValue(project.Id, out var code) && code.Length > 0)
                ? code.Trim().ToUpperInvariant()
                : project.Code;
            if (!System.Text.RegularExpressions.Regex.IsMatch(targetCode, "^[A-Z][A-Z0-9]{1,9}$"))
                throw ApiException.BadRequest("INVALID_CODE", "Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.");

            var taken = await _db.Projects
                .AnyAsync(p => p.WorkspaceId == id && p.Code == targetCode && p.Id != project.Id, ct);
            if (taken) throw ApiException.Conflict("CODE_TAKEN", $"Mã dự án {targetCode} đã tồn tại trong không gian này.");
            project.Code = targetCode;
            project.UpdatedAt = DateTimeOffset.UtcNow;
        }

        var members = await _db.ProjectMembers.Where(m => projectIds.Contains(m.ProjectId)).ToListAsync(ct);
        foreach (var member in members) member.WorkspaceId = id;
        await _db.SaveChangesAsync(ct);

        return Ok(projects.Select(p => new ProjectDto(
            p.Id, id, p.Code, p.Name, p.Description, "manager", p.CreatedAt)).ToList());
    }

    [HttpGet("{id:guid}/available-projects")]
    /// Các dự án mà người dùng là trưởng và có thể chuyển vào không gian này.
    public async Task<ActionResult<IReadOnlyList<TransferableProjectDto>>> AvailableProjects(
        Guid id, CancellationToken ct)
    {
        var userId = User.UserId() ?? throw ApiException.Unauthorized();
        await _access.RequireWorkspaceMemberAsync(id, userId, ct);

        var rows = await (
            from pm in _db.ProjectMembers.AsNoTracking()
            join p in _db.Projects.AsNoTracking() on pm.ProjectId equals p.Id
            join w in _db.Workspaces.AsNoTracking() on p.WorkspaceId equals w.Id
            where pm.UserId == userId && pm.Role == "manager" && p.WorkspaceId != id
            select new TransferableProjectDto(p.Id, p.Code, p.Name, w.Name, p.WorkspaceId))
            .OrderBy(x => x.Name)
            .ToListAsync(ct);

        return Ok(rows);
    }

    [HttpGet("{id:guid}/projects")]
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> Projects(Guid id, CancellationToken ct)    {"""

assert old2 in s
s = s.replace(old2, new2, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
