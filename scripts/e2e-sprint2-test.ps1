$ErrorActionPreference = "Stop"
# Kiểm thử Sprint 2: tổng quan, việc của tôi, lọc task, gỡ thành viên,
# gỡ người phụ trách / hạn chót và các quy tắc chuyển trạng thái.
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "PASS  $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "FAIL  $name :: $extra" -ForegroundColor Red }
}

$script:csrf = $null
function Api($method, $path, $body, $useCsrf = $true) {
  $h = @{ "Origin" = "http://localhost:3000" }
  if ($useCsrf -and $script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $json = $body | ConvertTo-Json -Depth 8 -Compress
    $p["Body"] = [System.Text.Encoding]::UTF8.GetBytes($json)
    $p["ContentType"] = "application/json; charset=utf-8"
  }
  try { return Invoke-WebRequest @p -UseBasicParsing -WebSession $script:session } catch {
    $resp = $_.Exception.Response
    try {
      $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $script:lastError = $sr.ReadToEnd()
    } catch { }
    return $resp
  }
}
function Json($r) { try { return ($r.Content | ConvertFrom-Json) } catch { return $null } }

# --- phiên của trưởng dự án ---
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$email = "s2_$stamp@example.com"
$passw = "Str0ng!Passw0rd"

$r = Api "POST" "/api/auth/register" @{ email=$email; fullName="S2 Manager"; password=$passw }
Check "register manager 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$managerId = (Json $r).id

$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
$script:csrf = (Json $r).csrfToken
Check "login manager 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces" @{ name="S2 Workspace $stamp" }
$wsId = (Json $r).id
Check "create workspace 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="S2P"; name="S2 Project"; description="Du an kiem thu Sprint 2" }
$projectId = (Json $r).id
Check "create project 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# --- phiên của thành viên ---
$memberEmail = "s2m_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$memberEmail; fullName="S2 Member"; password=$passw }
$memberId = (Json $r).id

$memberSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$script:session = $memberSession
$r = Api "POST" "/api/auth/login" @{ email=$memberEmail; password=$passw }
$script:csrf = (Json $r).csrfToken
Check "login member 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# Trả về phiên quản lý
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
$script:csrf = (Json $r).csrfToken

# Trưởng thêm thành viên vào workspace rồi vào dự án
$r = Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail; role="member" }
Check "owner adds workspace member 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/projects/$projectId/members" @{ userId=$memberId; role="member" }
Check "owner adds project member 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# --- tạo task ---
$taskIds = @()
for ($i = 1; $i -le 3; $i++) {
  $r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S2 Task $i"; description="Mo ta"; priority="medium"; assigneeId=$memberId }
  Check "create task $i 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
  $taskIds += (Json $r).id
}
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S2 Task quá hạn"; priority="high"; assigneeId=$managerId; dueAt=(Get-Date).AddDays(-3).ToUniversalTime().ToString("o") }
$overdueTaskId = (Json $r).id
Check "create overdue task 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# --- US-06: lọc và trạng thái rỗng ---
$r = Api "GET" "/api/projects/$projectId/tasks?status=todo"
Check "filter status=todo -> 4" ((Json $r).total -eq 4) "total=$((Json $r).total)"

$r = Api "GET" "/api/projects/$projectId/tasks?priority=high"
Check "filter priority=high -> 1" ((Json $r).total -eq 1) "total=$((Json $r).total)"

$r = Api "GET" "/api/projects/$projectId/tasks?assigneeId=$managerId"
Check "filter assignee -> 1" ((Json $r).total -eq 1) "total=$((Json $r).total)"

$r = Api "GET" "/api/projects/$projectId/tasks?status=done"
Check "filter status=done -> 0 (empty result)" ((Json $r).total -eq 0) "total=$((Json $r).total)"

$r = Api "GET" "/api/projects/$projectId/tasks?unassigned=true"
Check "filter unassigned -> 0" ((Json $r).total -eq 0) "total=$((Json $r).total)"

# --- US-05 / US-06: quyền chuyển trạng thái ---
$r = Api "GET" "/api/tasks/$($taskIds[0])"
$t0 = Json $r

# Thành viên KHÔNG được đổi ưu tiên (403)
$script:session = $memberSession
$r = Api "POST" "/api/auth/login" @{ email=$memberEmail; password=$passw }
$script:csrf = (Json $r).csrfToken
$r = Api "PATCH" "/api/tasks/$($taskIds[0])" @{ title="S2 Task 1"; priority="high"; version=$t0.version }
Check "member changes priority -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# Thành viên được đổi tiêu đề (chỉ trưởng mới đổi được ưu tiên/người phụ trách/hạn)
$r = Api "PATCH" "/api/tasks/$($taskIds[0])" @{ title="S2 Task 1 edited"; version=$t0.version }
Check "member edits title -> 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# Thành viên chuyển todo -> doing
$r = Api "GET" "/api/tasks/$($taskIds[0])"
$t0 = Json $r
$r = Api "POST" "/api/tasks/$($taskIds[0])/status" @{ status="doing"; version=$t0.version }
Check "member todo -> doing 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# Thành viên KHÔNG được nghiệm thu (403 FORBIDDEN, không phải 409)
$r = Api "GET" "/api/tasks/$($taskIds[0])"
$t0 = Json $r
# Tu Sprint 3: chuyen sang review can it nhat 1 minh chung (anh PNG 1x1).
$png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$r = Api "POST" "/api/tasks/$($taskIds[0])/attachments" @{ fileName="minh-chung.png"; contentType="image/png"; contentBase64=$png }
Check "member upload evidence 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "POST" "/api/tasks/$($taskIds[0])/status" @{ status="review"; version=$t0.version }
Check "member doing -> review 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/tasks/$($taskIds[0])"
$t0 = Json $r
$r = Api "POST" "/api/tasks/$($taskIds[0])/status" @{ status="done"; version=$t0.version }
Check "member review -> done -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# Trở lại phiên trưởng
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
$script:csrf = (Json $r).csrfToken

$r = Api "GET" "/api/tasks/$($taskIds[0])"
$t0 = Json $r
$r = Api "POST" "/api/tasks/$($taskIds[0])/status" @{ status="done"; version=$t0.version }
Check "manager review -> done 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# --- US-06: gỡ người phụ trách và hạn chót bằng cờ tường minh ---
$r = Api "GET" "/api/tasks/$($taskIds[1])"
$t1 = Json $r
$r = Api "PATCH" "/api/tasks/$($taskIds[1])" @{ title=$t1.title; priority="low"; dueAt=(Get-Date).AddDays(5).ToUniversalTime().ToString("o"); assigneeId=$memberId; version=$t1.version }
Check "manager sets assignee + due 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$hasDue = (Json $r).dueAt -ne $null
Check "dueAt saved" $hasDue "dueAt null"

$r = Api "GET" "/api/tasks/$($taskIds[1])"
$t1 = Json $r
$r = Api "PATCH" "/api/tasks/$($taskIds[1])" @{ title=$t1.title; clearAssignee=$true; clearDueDate=$true; version=$t1.version }
Check "manager clears assignee + due 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$body = Json $r
Check "assigneeId cleared" ($null -eq $body.assigneeId) "assignee=$($body.assigneeId)"
Check "dueAt cleared" ($null -eq $body.dueAt) "dueAt=$($body.dueAt)"

# --- US-07: sprint ---
# Ngày phải gửi dạng chuỗi yyyy-MM-dd vì DateOnly không nhận giá trị có phần giờ.
$startDate = (Get-Date).Date.ToString("yyyy-MM-dd")
$endDate = (Get-Date).Date.AddDays(6).ToString("yyyy-MM-dd")
$r = Api "POST" "/api/projects/$projectId/sprints" @{ name="Sprint 2 Week 1"; goal="Hoan thanh cac task"; startDate=$startDate; endDate=$endDate }
$sprintId = (Json $r).id
Check "create sprint 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/tasks/$($taskIds[1])"
$t1 = Json $r
$r = Api "PUT" "/api/tasks/$($taskIds[1])/sprint" @{ sprintId=$sprintId; version=$t1.version }
Check "assign task to sprint 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/sprints/$sprintId/summary"
$summ = Json $r
Check "sprint summary total=1" ($summ.totalTasks -eq 1) "total=$($summ.totalTasks)"
Check "sprint summary open=1" ($summ.openTasks -eq 1) "open=$($summ.openTasks)"

$r = Api "POST" "/api/sprints/$sprintId/start"
Check "start sprint 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# Task chưa hoàn thành giữ nguyên khi kết thúc sprint
$r = Api "GET" "/api/tasks/$($taskIds[1])"
$t1 = Json $r
$r = Api "POST" "/api/sprints/$sprintId/complete"
Check "complete sprint 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "GET" "/api/tasks/$($taskIds[1])"
$t1after = Json $r
Check "unfinished task keeps sprint" ($t1after.sprintId -eq $sprintId) "sprintId=$($t1after.sprintId)"
Check "unfinished task keeps status" ($t1after.status -eq "todo") "status=$($t1after.status)"

$r = Api "GET" "/api/projects/$projectId/sprints"
$sprints = @(Json $r)
Check "sprint history retained" ($sprints.Count -ge 1) "count=$($sprints.Count)"
Check "sprint marked completed" (($sprints | Where-Object { $_.id -eq $sprintId }).status -eq "completed") "status"

# --- Tổng quan và việc của tôi ---
$r = Api "GET" "/api/overview"
$ov = Json $r
Check "overview 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "overview projectCount=1" ($ov.projectCount -eq 1) "projectCount=$($ov.projectCount)"
Check "overview workspaceCount=1" ($ov.workspaceCount -eq 1) "workspaceCount=$($ov.workspaceCount)"
Check "overview totalTasks=4" ($ov.totalTasks -eq 4) "totalTasks=$($ov.totalTasks)"
Check "overview doneTasks=1" ($ov.doneTasks -eq 1) "doneTasks=$($ov.doneTasks)"
Check "overview overdueTasks=1" ($ov.overdueTasks -eq 1) "overdueTasks=$($ov.overdueTasks)"
Check "overview myTaskCount=1" ($ov.myTaskCount -eq 1) "myTaskCount=$($ov.myTaskCount)"
Check "overview projects list non-empty" ($ov.projects.Count -ge 1) "count=$($ov.projects.Count)"

$r = Api "GET" "/api/projects"
$plist = Json $r
Check "GET /api/projects 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "GET /api/projects returns summary" ($plist[0].totalTasks -ge 0) "shape"

# Việc của tôi (đang quản lý: task giao cho mình)
$r = Api "GET" "/api/my/tasks"
$mine = Json $r
Check "my tasks 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "my tasks returns items array" ($null -ne $mine.items) "items null"

# Việc của tôi (thành viên)
$script:session = $memberSession
$r = Api "POST" "/api/auth/login" @{ email=$memberEmail; password=$passw }
$script:csrf = (Json $r).csrfToken
$r = Api "GET" "/api/my/tasks"
$mine2 = Json $r
Check "member my tasks 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "member sees assigned tasks" ($mine2.total -ge 2) "total=$($mine2.total)"

# Thành viên không xem được dự án khác
$r = Api "GET" "/api/overview"
$ov2 = Json $r
Check "member overview projectCount=1" ($ov2.projectCount -eq 1) "projectCount=$($ov2.projectCount)"

# --- US-03: gỡ thành viên khỏi dự án ---
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
$script:csrf = (Json $r).csrfToken

$r = Api "DELETE" "/api/projects/$projectId/members/$managerId"
Check "cannot remove last manager -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

$r = Api "DELETE" "/api/projects/$projectId/members/$memberId"
Check "remove project member 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"

$script:session = $memberSession
$r = Api "POST" "/api/auth/login" @{ email=$memberEmail; password=$passw }
$script:csrf = (Json $r).csrfToken
$r = Api "GET" "/api/projects/$projectId"
Check "removed member cannot read project -> 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

$r = Api "GET" "/api/overview"
$ov3 = Json $r
Check "removed member overview projectCount=0" ($ov3.projectCount -eq 0) "projectCount=$($ov3.projectCount)"

Write-Host ""
Write-Host "=================================="
Write-Host "Sprint 2 -> PASS: $pass   FAIL: $fail"
Write-Host "=================================="
if ($fail -gt 0) { exit 1 }
