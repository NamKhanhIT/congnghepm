$ErrorActionPreference = "Stop"
# Tao du lieu mau cho prototype: 1 khong gian lam viec, 2 du an, nhieu task,
# 1 sprint da ket thuc va 1 sprint dang chay.
# Script idempotent: chay lai nhieu lan van khong tao trung du lieu.
$base = "http://localhost:5052"
$script:csrf = $null
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($method, $path, $body) {
  $h = @{ "Origin" = "http://localhost:3000" }
  if ($script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; Headers = $h; WebSession = $script:session; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $p["Body"] = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress))
    $p["ContentType"] = "application/json; charset=utf-8"
  }
  try { return Invoke-WebRequest @p -UseBasicParsing } catch {
    $resp = $_.Exception.Response
    try { $sr = New-Object System.IO.StreamReader($resp.GetResponseStream()); $script:lastError = $sr.ReadToEnd() } catch { $script:lastError = "" }
    return $resp
  }
}
function Json($r) { try { return ($r.Content | ConvertFrom-Json) } catch { return $null } }

$email = "demo@cnpm.vn"
$passw = "Str0ng!Passw0rd"

$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
if ($r.StatusCode -ne 200) {
  Api "POST" "/api/auth/register" @{ email=$email; fullName="Nguyen Sy Mao"; password=$passw } | Out-Null
  $r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
}
$script:csrf = (Json $r).csrfToken
$me = Json (Api "GET" "/api/auth/me")
$userId = $me.user.id
Write-Host "dang nhap: $($me.user.email)"

# --- khong gian lam viec (dung lai neu da co) ---
$wsName = "Nhom CNPM - K19"
$wsId = $null
foreach ($ws in @(Json (Api "GET" "/api/workspaces"))) {
  if ($ws.name -eq $wsName) { $wsId = $ws.id; break }
}
if (-not $wsId) {
  $wsId = (Json (Api "POST" "/api/workspaces" @{ name=$wsName })).id
  Write-Host "tao khong gian lam viec: $wsId"
} else {
  Write-Host "dung lai khong gian lam viec: $wsId"
}

# --- thanh vien mau ---
$members = @(
  @{ email="nguyen.van.a@cnpm.vn"; name="Nguyen Van A" },
  @{ email="tran.thi.b@cnpm.vn"; name="Tran Thi B" },
  @{ email="le.van.c@cnpm.vn"; name="Le Van C" }
)
$memberIds = @()
foreach ($m in $members) {
  $r = Api "POST" "/api/auth/register" @{ email=$m.email; fullName=$m.name; password=$passw }
  $id = (Json $r).id
  if (-not $id) {
    $id = (Json (Api "POST" "/api/auth/login" @{ email=$m.email; password=$passw })).id
  }
  $memberIds += $id
  Api "POST" "/api/workspaces/$wsId/members" @{ email=$m.email; role="member" } | Out-Null
}

# Đăng nhập lại tài khoản chủ: vòng lặp trên đã đổi cookie phiên sang tài khoản thành viên.
$r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
$script:csrf = (Json $r).csrfToken

# --- du an ---
$rawProjects = (Api "GET" "/api/projects").Content
$projectJson = $rawProjects | ConvertFrom-Json
$p1 = $null; $p2 = $null
foreach ($p in @($projectJson)) {
  if ($p.code -eq "DA") { $p1 = $p.id }
  if ($p.code -eq "APP") { $p2 = $p.id }
}
if (-not $p1) {
  $p1 = (Json (Api "POST" "/api/workspaces/$wsId/projects" @{ code="DA"; name="Website quan ly du an"; description="Xay dung web app quan ly du an cho nhom hoc tap." })).id
}
if (-not $p2) {
  $p2 = (Json (Api "POST" "/api/workspaces/$wsId/projects" @{ code="APP"; name="Ung dung di dong"; description="Prototype mobile cho doi marketing." })).id
}
Write-Host "du an: DA=$p1 APP=$p2"

foreach ($mid in $memberIds) {
  Api "POST" "/api/projects/$p1/members" @{ userId=$mid; role="member" } | Out-Null
}
Api "POST" "/api/projects/$p1/members" @{ userId=$memberIds[0]; role="manager" } | Out-Null
Api "POST" "/api/projects/$p2/members" @{ userId=$memberIds[0]; role="member" } | Out-Null

# --- task ---
$now = Get-Date
$existing = @(Json (Api "GET" "/api/projects/$p1/tasks?pageSize=100")).items
if ($existing.Count -eq 0) {
  $tasks = @(
    @{ t="Thiet ke man hinh dang nhap"; p="high"; a=$memberIds[0]; d=1 },
    @{ t="Xay dung API dang ky va dang nhap"; p="high"; a=$memberIds[1]; d=3 },
    @{ t="Thiet ke luoc do co so du lieu"; p="medium"; a=$memberIds[2]; d=5 },
    @{ t="Viet tai lieu dac ta yeu cau"; p="medium"; a=$userId; d=7 },
    @{ t="Dung pipeline CI cho frontend"; p="low"; a=$memberIds[1]; d=10 },
    @{ t="Toi uu truy van bang cong viec"; p="high"; a=$memberIds[0]; d=-2 },
    @{ t="Hoan thien bang Kanban"; p="medium"; a=$memberIds[2]; d=-1 },
    @{ t="Viet test cho luong phan quyen"; p="medium"; a=$memberIds[1]; d=4 },
    @{ t="Thiet ke lai thanh dieu huong"; p="low"; a=$userId; d=6 }
  )
  $taskIds = @()
  foreach ($t in $tasks) {
    $due = $now.AddDays($t.d).ToUniversalTime().ToString("o")
    $r = Api "POST" "/api/projects/$p1/tasks" @{ title=$t.t; description="Mo ta cong viec: $($t.t)."; priority=$t.p; assigneeId=$t.a; dueAt=$due }
    $taskIds += (Json $r).id
  }
  Write-Host "tao $($taskIds.Count) task"
} else {
  $taskIds = @($existing | ForEach-Object { $_.id })
  Write-Host "dung lai $($taskIds.Count) task"
}

$existing2 = @(Json (Api "GET" "/api/projects/$p2/tasks?pageSize=100")).items
if ($existing2.Count -eq 0) {
  foreach ($t in @(
    @{ t="Khao sat nhu cau nguoi dung"; p="medium" },
    @{ t="Wireframe man hinh chinh"; p="low" }
  )) {
    Api "POST" "/api/projects/$p2/tasks" @{ title=$t.t; description=""; priority=$t.p; assigneeId=$memberIds[0] } | Out-Null
  }
}

# --- chuyen trang thai theo chuoi hop le ---
function SetStatus($taskId, $target) {
  $guard = 0
  while ($guard -lt 5) {
    $guard++
    $t = Json (Api "GET" "/api/tasks/$taskId")
    if (-not $t -or $t.status -eq $target) { break }
    $next = $null
    if ($t.status -eq "todo" -and @("doing", "review", "done") -contains $target) { $next = "doing" }
    elseif ($t.status -eq "doing" -and @("review", "done") -contains $target) { $next = "review" }
    elseif ($t.status -eq "review" -and $target -eq "done") { $next = "done" }
    if (-not $next) { break }
    Api "POST" "/api/tasks/$taskId/status" @{ status=$next; version=$t.version } | Out-Null
  }
}
$statusMap = @{ 0="todo"; 1="doing"; 2="review"; 3="todo"; 4="todo"; 5="doing"; 6="todo"; 7="done"; 8="done" }
foreach ($idx in ($statusMap.Keys | Sort-Object)) {
  SetStatus $taskIds[$idx] $statusMap[$idx]
}

# --- sprint ---
$today = $now.Date
$sprints = @(Json (Api "GET" "/api/projects/$p1/sprints"))
$s1 = ($sprints | Where-Object { $_.name -eq "Sprint 1" } | Select-Object -First 1).id
$s2 = ($sprints | Where-Object { $_.name -eq "Sprint 2" } | Select-Object -First 1).id

if (-not $s1) {
  $s1 = (Json (Api "POST" "/api/projects/$p1/sprints" @{ name="Sprint 1"; goal="Hoan thien luong dang nhap va dang ky."; startDate=$today.AddDays(-14).ToString("yyyy-MM-dd"); endDate=$today.AddDays(-7).ToString("yyyy-MM-dd") })).id
  Api "POST" "/api/sprints/$s1/start" | Out-Null
  $cur = Json (Api "GET" "/api/tasks/$($taskIds[7])")
  Api "PUT" "/api/tasks/$($taskIds[7])/sprint" @{ sprintId=$s1; version=$cur.version } | Out-Null
  Api "POST" "/api/sprints/$s1/complete" | Out-Null
}
if (-not $s2) {
  $s2 = (Json (Api "POST" "/api/projects/$p1/sprints" @{ name="Sprint 2"; goal="Hoan thien dashboard tong quan va bang Kanban."; startDate=$today.ToString("yyyy-MM-dd"); endDate=$today.AddDays(6).ToString("yyyy-MM-dd") })).id
  Api "POST" "/api/sprints/$s2/start" | Out-Null
  foreach ($idx in 0,1,2,3,5,6) {
    $cur = Json (Api "GET" "/api/tasks/$($taskIds[$idx])")
    Api "PUT" "/api/tasks/$($taskIds[$idx])/sprint" @{ sprintId=$s2; version=$cur.version } | Out-Null
  }
}

Write-Host ""
Write-Host "Seed xong:"
Write-Host "  email    : $email"
Write-Host "  password : $passw"
