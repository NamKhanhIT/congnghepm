$ErrorActionPreference = "Stop"
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "PASS  $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "FAIL  $name :: $extra" -ForegroundColor Red }
}
# --- shared session ---
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrf = $null
function Api($method, $path, $body, $useCsrf = $true) {
  $h = @{ "Origin" = "http://localhost:3000" }
  if ($useCsrf -and $script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; WebSession = $script:session; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    # PowerShell 5.1 gửi string body theo ASCII, làm hỏng tiếng Việt -> phải ép UTF-8.
    $json = $body | ConvertTo-Json -Depth 8 -Compress
    $p["Body"] = [System.Text.Encoding]::UTF8.GetBytes($json)
    $p["ContentType"] = "application/json; charset=utf-8"
  }
  try { return Invoke-WebRequest @p -UseBasicParsing } catch {
    $resp = $_.Exception.Response
    $script:lastError = ""
    try {
      $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $script:lastError = $sr.ReadToEnd()
    } catch { }
    return $resp
  }
}
function Json($r) {
  try { return ($r.Content | ConvertFrom-Json) } catch { return $null }
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$email = "e2e_$stamp@example.com"
$passw = "Str0ng!Passw0rd"

# 1. register
$r = Api "POST" "/api/auth/register" @{ email=$email; fullName="E2E Tester"; password=$passw }
Check "register returns 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$userId = (Json $r).id

# 1b. duplicate register -> 409
$r = Api "POST" "/api/auth/register" @{ email=$email; fullName="E2E Tester"; password=$passw }
Check "duplicate register -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# 1c. weak password -> 400
$r = Api "POST" "/api/auth/register" @{ email="weak_$stamp@example.com"; fullName="W"; password="123" }
Check "weak password -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 2. login
$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
Check "login returns 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$body = Json $r
$script:csrf = $body.csrfToken
Check "login returns csrf token" (-not [string]::IsNullOrWhiteSpace($script:csrf)) "csrf empty"

# 2b. wrong password -> 401
$r = Api "POST" "/api/auth/login" @{ email=$email; password="wrongpass" } $false
Check "wrong password -> 401" ($r.StatusCode -eq 401) "status=$($r.StatusCode)"

# 3. me
$r = Api "GET" "/api/auth/me"
Check "me returns session" ($r.StatusCode -eq 200 -and (Json $r).user.email -eq $email) "status=$($r.StatusCode)"

# 4. missing csrf on write (đã đăng nhập) -> 403
# PowerShell 5.1 ghi -Headers vào WebRequestSession, nên phải dùng session riêng
# (sao chép cookie phiên) để không dính header X-CSRF-Token của lần gọi trước.
$noCsrfSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
foreach ($c in $session.Cookies.GetCookies($base)) { $noCsrfSession.Cookies.Add($c) }
$hdrs = @{ "Origin" = "http://localhost:3000" }
try {
  $r2 = Invoke-WebRequest -Uri "$base/api/workspaces" -Method POST -Body ([System.Text.Encoding]::UTF8.GetBytes((@{name="x"} | ConvertTo-Json))) -ContentType "application/json; charset=utf-8" -Headers $hdrs -WebSession $noCsrfSession -UseBasicParsing -ErrorAction Stop
  Check "write without csrf -> 403" $false "status=$($r2.StatusCode)"
} catch { Check "write without csrf -> 403" ($_.Exception.Response.StatusCode.value__ -eq 403) "status=$($_.Exception.Response.StatusCode.value__)" }

# 4b. unauthenticated write -> 401
$tmp = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
  $r2 = Invoke-WebRequest -Uri "$base/api/workspaces" -Method POST -Body ([System.Text.Encoding]::UTF8.GetBytes((@{name="x"} | ConvertTo-Json))) -ContentType "application/json; charset=utf-8" -Headers $hdrs -WebSession $tmp -UseBasicParsing -ErrorAction Stop
  Check "unauthenticated write -> 401" $false "status=$($r2.StatusCode)"
} catch { Check "unauthenticated write -> 401" ($_.Exception.Response.StatusCode.value__ -eq 401) "status=$($_.Exception.Response.StatusCode.value__)" }

# 5. bad origin -> 403
$badOriginSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
foreach ($c in $session.Cookies.GetCookies($base)) { $badOriginSession.Cookies.Add($c) }
$hdrs2 = @{ "Origin" = "http://evil.example.com"; "X-CSRF-Token" = $script:csrf }
try {
  $r2 = Invoke-WebRequest -Uri "$base/api/workspaces" -Method POST -Body ([System.Text.Encoding]::UTF8.GetBytes((@{name="x"} | ConvertTo-Json))) -ContentType "application/json; charset=utf-8" -Headers $hdrs2 -WebSession $badOriginSession -UseBasicParsing -ErrorAction Stop
  Check "cross origin write -> 403" $false "status=$($r2.StatusCode)"
} catch { Check "cross origin write -> 403" ($_.Exception.Response.StatusCode.value__ -eq 403) "status=$($_.Exception.Response.StatusCode.value__)" }

# 6. create workspace
$r = Api "POST" "/api/workspaces" @{ name="Không gian E2E" }
Check "create workspace 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$ws = Json $r
$wsId = $ws.id
Check "workspace role = owner" ($ws.role -eq "owner") "role=$($ws.role)"

# 6b. empty name -> 400
$r = Api "POST" "/api/workspaces" @{ name="  " }
Check "empty workspace name -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 7. list workspaces
$r = Api "GET" "/api/workspaces"
Check "list workspaces contains new" ($r.StatusCode -eq 200 -and ($r.Content -like "*$wsId*")) "status=$($r.StatusCode)"

# 8. create project
$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="e2eproject"; name="Dự án E2E"; description="Mô tả" }
Check "create project 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$proj = Json $r
$projId = $proj.id

# 8b. invalid code -> 400
$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="1bad"; name="x"; description="" }
Check "invalid project code -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 8c. duplicate code -> 409
$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="E2EPROJECT"; name="x"; description="" }
Check "duplicate project code -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# 9. project members
$r = Api "GET" "/api/projects/$projId/members"
Check "project members list 200" ($r.StatusCode -eq 200 -and $r.Content -like "*$userId*") "status=$($r.StatusCode) $($r.Content)"

# 10. create tasks (atomic numbering)
$taskIds = @()
$taskNums = @()
1..5 | ForEach-Object {
  $r = Api "POST" "/api/projects/$projId/tasks" @{ title="Task $_"; description="d$_"; priority="medium" }
  if ($r.StatusCode -eq 200) { $t = Json $r; $taskIds += $t.id; $taskNums += $t.number }
}
Check "created 5 tasks" ($taskIds.Count -eq 5) "count=$($taskIds.Count)"
Check "task numbers are 1..5 unique" (($taskNums | Sort-Object) -join "," -eq "1,2,3,4,5") "nums=$($taskNums -join ',')"

# 11. task list
$r = Api "GET" "/api/projects/$projId/tasks"
$list = Json $r
Check "task list total = 5" ($list.total -eq 5) "total=$($list.total)"
Check "task code format E2EPROJECT-1" ($list.items[0].code -eq "E2EPROJECT-1") "code=$($list.items[0].code)"

# 12. status transitions
$tid = $taskIds[0]
$r = Api "GET" "/api/tasks/$tid"
$ver = (Json $r).version

$r = Api "POST" "/api/tasks/$tid/status" @{ status="doing"; version=$ver }
Check "todo -> doing" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$ver = (Json $r).version

# Tu Sprint 3: chuyen sang review can it nhat 1 minh chung (anh PNG 1x1).
$png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$r = Api "POST" "/api/tasks/$tid/attachments" @{ fileName="minh-chung.png"; contentType="image/png"; contentBase64=$png }
Check "upload evidence before review 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"

# 12b. stale version -> 409
$r = Api "POST" "/api/tasks/$tid/status" @{ status="review"; version=($ver-1) }
Check "stale version -> 409 VERSION_CONFLICT" ($r.StatusCode -eq 409) "status=$($r.StatusCode) $($r.Content)"

# 12c. todo -> review invalid
$r = Api "POST" "/api/tasks/$($taskIds[1])/status" @{ status="review"; version=0 }
Check "todo -> review rejected" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# 12d. invalid status value
$r = Api "POST" "/api/tasks/$tid/status" @{ status="archived"; version=$ver }
Check "invalid status -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 13. full flow to done
$r = Api "POST" "/api/tasks/$tid/status" @{ status="review"; version=$ver }; $ver = (Json $r).version
Check "doing -> review" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$r = Api "POST" "/api/tasks/$tid/status" @{ status="done"; version=$ver }
Check "review -> done (manager)" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$done = Json $r
Check "completedAt set on done" ($null -ne $done.completedAt) "completedAt=$($done.completedAt)"

# 13b. done -> todo rejected
$r = Api "POST" "/api/tasks/$tid/status" @{ status="todo"; version=$done.version }
Check "done -> todo rejected" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# 14. history
$r = Api "GET" "/api/tasks/$tid/history"
$hist = Json $r
Check "history has 3 entries" ($r.StatusCode -eq 200 -and $hist.Count -eq 3) "count=$($hist.Count)"

# 15. update task (version check)
$r = Api "PATCH" "/api/tasks/$($taskIds[2])" @{ title="Task 3 đổi tên"; description=""; priority="high"; version=(Json (Api "GET" "/api/tasks/$($taskIds[2])")).version }
Check "patch task 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"

# 16. sprints
$r = Api "POST" "/api/projects/$projId/sprints" @{ name="Sprint 1"; goal="g"; startDate="2026-01-05"; endDate="2026-01-16" }
Check "create sprint 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$sprint = Json $r
$sprintId = $sprint.id

# 16b. invalid range -> 400
$r = Api "POST" "/api/projects/$projId/sprints" @{ name="bad"; goal=""; startDate="2026-02-10"; endDate="2026-02-01" }
Check "sprint invalid range -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 16c. start sprint
$r = Api "POST" "/api/sprints/$sprintId/start"
Check "start sprint 200" ($r.StatusCode -eq 200 -and (Json $r).status -eq "active") "status=$($r.StatusCode) $($r.Content)"

# 16d. second sprint start -> 409
$r = Api "POST" "/api/projects/$projId/sprints" @{ name="Sprint 2"; goal=""; startDate="2026-01-17"; endDate="2026-01-28" }
$sprint2 = Json $r
$r = Api "POST" "/api/sprints/$($sprint2.id)/start"
Check "second active sprint -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode) $($r.Content)"

# 16e. assign task to sprint
$cur = Json (Api "GET" "/api/tasks/$($taskIds[3])")
$r = Api "PUT" "/api/tasks/$($taskIds[3])/sprint" @{ sprintId=$sprintId; version=$cur.version }
Check "assign task to sprint 200" ($r.StatusCode -eq 200 -and (Json $r).sprintId -eq $sprintId) "status=$($r.StatusCode) $($r.Content)"

# 16f. complete sprint
$r = Api "POST" "/api/sprints/$sprintId/complete"
Check "complete sprint 200" ($r.StatusCode -eq 200 -and (Json $r).status -eq "completed") "status=$($r.StatusCode)"

# 17. filter tasks by status
$r = Api "GET" "/api/projects/$projId/tasks?status=done"
$dl = Json $r
Check "filter status=done -> 1" ($dl.total -eq 1) "total=$($dl.total)"

# 18. 404 for unknown task
$r = Api "GET" "/api/tasks/00000000-0000-0000-0000-000000000001"
Check "unknown task -> 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

# ---------- Phan quyen: thanh vien khong phai manager ----------
# Session rieng cho user thu hai, khong dung chung session cua owner.
$memberSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$script:memberSession = $memberSession
$memberEmail = "member_$stamp@example.com"

$mp = @{ Uri = "$base/api/auth/register"; Method = "POST"; WebSession = $memberSession; Headers = @{ "Origin" = "http://localhost:3000" }; Body = [System.Text.Encoding]::UTF8.GetBytes((@{ email=$memberEmail; fullName="E2E Member"; password=$passw } | ConvertTo-Json -Compress)); ContentType = "application/json; charset=utf-8" }
try { $mr = Invoke-WebRequest @mp -UseBasicParsing } catch { $mr = $_.Exception.Response }
Check "register member 200" ($mr.StatusCode -eq 200) "status=$($mr.StatusCode)"
$memberId = ($mr.Content | ConvertFrom-Json).id

$mp = @{ Uri = "$base/api/auth/login"; Method = "POST"; WebSession = $memberSession; Headers = @{ "Origin" = "http://localhost:3000" }; Body = [System.Text.Encoding]::UTF8.GetBytes((@{ email=$memberEmail; password=$passw } | ConvertTo-Json -Compress)); ContentType = "application/json; charset=utf-8" }
try { $mr = Invoke-WebRequest @mp -UseBasicParsing } catch { $mr = $_.Exception.Response }
Check "login member 200" ($mr.StatusCode -eq 200) "status=$($mr.StatusCode)"
$script:memberCsrf = ($mr.Content | ConvertFrom-Json).csrfToken

function MemberApi($method, $path, $body) {
  $h = @{ "Origin" = "http://localhost:3000"; "X-CSRF-Token" = $script:memberCsrf }
  $p = @{ Uri = "$base$path"; Method = $method; WebSession = $script:memberSession; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $p["Body"] = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress))
    $p["ContentType"] = "application/json; charset=utf-8"
  }
  try { return Invoke-WebRequest @p -UseBasicParsing } catch { return $_.Exception.Response }
}

# 21. them member vao workspace (chi owner duoc)
$r = Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail }
Check "owner adds workspace member 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"

# 21b. them lai -> 409
$r = Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail }
Check "duplicate workspace member -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# 21c. email chua co tai khoan -> 400
$r = Api "POST" "/api/workspaces/$wsId/members" @{ email="khong_ton_tai_$stamp@example.com" }
Check "unknown email -> 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# 22. member khong duoc tao project trong workspace
$r = MemberApi "POST" "/api/workspaces/$wsId/projects" @{ code="MEMBERPRJ"; name="x"; description="" }
Check "member creates project -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# 23. owner them member vao project voi vai tro member
$r = Api "POST" "/api/projects/$projId/members" @{ userId=$memberId; role="member" }
Check "owner adds project member 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"

# 24. member thay project -> 403
$r = MemberApi "PATCH" "/api/projects/$projId" @{ name="doi ten"; description="" }
Check "member updates project -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# 25. member duoc tao task (tu Sprint 3 khong tu dat priority: can quyen task.priority)
$r = MemberApi "POST" "/api/projects/$projId/tasks" @{ title="Task cua member"; description="" }
Check "member creates task 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$memberTask = Json $r

# 26. member khong duoc doi uu tien (chi manager)
$r = MemberApi "PATCH" "/api/tasks/$($memberTask.id)" @{ title="Task cua member"; description=""; priority="high"; version=$memberTask.version }
Check "member changes priority -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# 27. member khong duoc tao sprint
$r = MemberApi "POST" "/api/projects/$projId/sprints" @{ name="Sprint member"; goal=""; startDate="2026-03-01"; endDate="2026-03-14" }
Check "member creates sprint -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# 28. member khong duoc review -> done (chi manager)
$mt = Json (Api "GET" "/api/tasks/$($memberTask.id)")
$r = MemberApi "POST" "/api/tasks/$($memberTask.id)/status" @{ status="doing"; version=$mt.version }
Check "member moves task to doing 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($r.Content)"
$mt = Json $r
$r = MemberApi "POST" "/api/tasks/$($memberTask.id)/attachments" @{ fileName="minh-chung.png"; contentType="image/png"; contentBase64=$png }
Check "member uploads evidence 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$r = MemberApi "POST" "/api/tasks/$($memberTask.id)/status" @{ status="review"; version=$mt.version }
Check "member moves task to review 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$mt = Json $r
$r = MemberApi "POST" "/api/tasks/$($memberTask.id)/status" @{ status="done"; version=$mt.version }
Check "member moves task to done -> 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# 29. user la ngoai du an khong thay task
$r = MemberApi "GET" "/api/tasks/$($taskIds[0])"
Check "member reads own project task 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# 30. tao project rieng cho member de kiem tra cross-project
$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="OTHERPRJ"; name="Khac"; description="" }
$otherProj = Json $r
$r = MemberApi "GET" "/api/projects/$($otherProj.id)/tasks"
Check "member cannot read other project -> 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

# 31. logout (dat cuoi de khong thu hoi session giua chung)
$r = Api "POST" "/api/auth/logout" $null
Check "logout 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"

# 32. after logout me -> 401
$r = Api "GET" "/api/auth/me"
Check "me after logout -> 401" ($r.StatusCode -eq 401) "status=$($r.StatusCode)"

Write-Host ""
Write-Host "=================================="
Write-Host "PASS: $pass   FAIL: $fail"
Write-Host "=================================="
if ($fail -gt 0) { exit 1 }
