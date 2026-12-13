$ErrorActionPreference = "Stop"
# Kiểm thử Sprint 5: Scrum hoàn chỉnh, tích hợp GitHub & sửa lỗi thực tế (cần 006_sprint5.sql)
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "PASS  $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "FAIL  $name :: $extra" -ForegroundColor Red }
}

$script:csrf = $null
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($method, $path, $body = $null, $useCsrf = $true, $extraHeaders = @{}) {
  $script:lastError = ""
  $h = @{ "Origin" = "http://localhost:3000" }
  foreach ($k in $extraHeaders.Keys) { $h[$k] = $extraHeaders[$k] }
  if ($useCsrf -and $script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $json = if ($body -is [string]) { $body } else { $body | ConvertTo-Json -Depth 10 -Compress }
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
function WebhookPost($path, $rawJson, $secret, $eventType, $deliveryId, $baseUrl = $base) {
  $script:lastError = ""
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($rawJson)
  $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($secret))
  $sig = "sha256=" + ([BitConverter]::ToString($hmac.ComputeHash($bytes)) -replace "-", "").ToLowerInvariant()
  $h = @{
    "X-Hub-Signature-256" = $sig
    "X-GitHub-Event" = $eventType
    "X-GitHub-Delivery" = $deliveryId
  }
  $p = @{ Uri = "$baseUrl$path"; Method = "POST"; Headers = $h; Body = $bytes; ContentType = "application/json; charset=utf-8"; ErrorAction = "Stop" }
  try { return Invoke-WebRequest @p -UseBasicParsing } catch {
    $resp = $_.Exception.Response
    try {
      $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $script:lastError = $sr.ReadToEnd()
    } catch { }
    return $resp
  }
}
function Json($r) { try { return ($r.Content | ConvertFrom-Json) } catch { return $null } }
function Login($email, $passw) {
  $r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
  $script:csrf = (Json $r).csrfToken
  return $r
}
function SwitchTo($email, $passw) {
  $script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  return Login $email $passw
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$passw = "Str0ng!Passw0rd"
$png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

# 0. Tạo người dùng, workspace và 2 dự án
$ownerEmail = "s5o_$stamp@example.com"
$memberEmail = "s5m_$stamp@example.com"
Api "POST" "/api/auth/register" @{ email=$ownerEmail; fullName="S5 Owner"; password=$passw } | Out-Null
$r = Api "POST" "/api/auth/register" @{ email=$memberEmail; fullName="S5 Member"; password=$passw }
$memberId = (Json $r).id

Login $ownerEmail $passw | Out-Null
$wsId = (Json (Api "POST" "/api/workspaces" @{ name="S5 WS $stamp" })).id
$p1 = Json (Api "POST" "/api/workspaces/$wsId/projects" @{ code="SP5"; name="Sprint 5 Main"; description="Scrum & GitHub" })
$p2 = Json (Api "POST" "/api/workspaces/$wsId/projects" @{ code="OTHER"; name="Sprint 5 Second"; description="Test repo uniqueness" })
$projectId = $p1.id
$project2Id = $p2.id
Check "tao du an SP5 thanh cong" ($null -ne $projectId) ""

Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail; role="member" } | Out-Null
$r = Api "POST" "/api/projects/$projectId/members" @{ userId=$memberId; role="member" }
Check "them member vao du an 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# 1. Đổi vai trò trả đủ họ tên & email
$r = Api "PATCH" "/api/projects/$projectId/members/$memberId/role" @{ role="manager" }
$roleDto = Json $r
Check "ChangeRole tra du fullName va email" ($r.StatusCode -eq 200 -and $roleDto.fullName -eq "S5 Member" -and $roleDto.email -eq $memberEmail) "body=$($r.Content)"
Api "PATCH" "/api/projects/$projectId/members/$memberId/role" @{ role="member" } | Out-Null

# 2. Vòng đời Scrum hoàn chỉnh (Edit, Delete, Complete + move, Batch assign)
$spA = Json (Api "POST" "/api/projects/$projectId/sprints" @{ name="Sprint A"; goal="Muc tieu A"; startDate="2026-04-01"; endDate="2026-04-14" })
$spB = Json (Api "POST" "/api/projects/$projectId/sprints" @{ name="Sprint B"; goal="Muc tieu B"; startDate="2026-04-15"; endDate="2026-04-28" })
$spC = Json (Api "POST" "/api/projects/$projectId/sprints" @{ name="Sprint C"; goal="Muc tieu C"; startDate="2026-04-29"; endDate="2026-05-12" })
Check "tao 3 sprint planned" ($spA.status -eq "planned" -and $spB.status -eq "planned") ""

# Tạo task gắn sẵn sprintId và task trong Backlog
$t1 = Json (Api "POST" "/api/projects/$projectId/tasks" @{ title="Task 1 xong trong A"; description="x"; priority="medium"; assigneeId=$memberId; sprintId=$spA.id })
$t2 = Json (Api "POST" "/api/projects/$projectId/tasks" @{ title="Task 2 do dang trong A"; description="x"; priority="high"; sprintId=$spA.id })
$t3 = Json (Api "POST" "/api/projects/$projectId/tasks" @{ title="Task 3 backlog"; description="x"; priority="low" })
$tDel = Json (Api "POST" "/api/projects/$projectId/tasks" @{ title="Task se xoa"; description="temp"; priority="medium" })
Check "tao task voi sprintId va backlog" ($t1.sprintId -eq $spA.id -and $null -eq $t3.sprintId) "t1.sprint=$($t1.sprintId)"

# Đưa t1 qua done kèm minh chứng
Api "POST" "/api/tasks/$($t1.id)/status" @{ status="doing"; version=1 } | Out-Null
Api "POST" "/api/tasks/$($t1.id)/attachments" @{ fileName="proof.png"; contentType="image/png"; contentBase64=$png } | Out-Null
$t1r = Json (Api "POST" "/api/tasks/$($t1.id)/status" @{ status="review"; version=2 })
Api "POST" "/api/tasks/$($t1.id)/status" @{ status="done"; version=$t1r.version } | Out-Null
$t1Check = Json (Api "GET" "/api/tasks/$($t1.id)")
Check "TaskDto tra ve attachmentCount = 1" ($t1Check.attachmentCount -eq 1) "att=$($t1Check.attachmentCount)"

# Sửa & phân quyền Sprint
SwitchTo $memberEmail $passw | Out-Null
$r = Api "PATCH" "/api/sprints/$($spA.id)" @{ name="Hack"; goal="" }
Check "member khong co sprint.edit bi 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"
$r = Api "DELETE" "/api/tasks/$($tDel.id)"
Check "member khong co task.delete bi 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

SwitchTo $ownerEmail $passw | Out-Null
Api "PUT" "/api/projects/$projectId/permissions/$memberId" @{ granted=@("sprint.edit"); denied=@() } | Out-Null
SwitchTo $memberEmail $passw | Out-Null
$r = Api "PATCH" "/api/sprints/$($spA.id)" @{ name="Sprint A Edited"; goal="Updated goal" }
Check "member duoc cap sprint.edit sua duoc sprint 200" ($r.StatusCode -eq 200 -and (Json $r).name -eq "Sprint A Edited") "status=$($r.StatusCode) $($script:lastError)"
SwitchTo $ownerEmail $passw | Out-Null
Api "POST" "/api/projects/$projectId/permissions/reset/$memberId" @{} | Out-Null

# Start Sprint A -> không xoá được khi active
Api "POST" "/api/sprints/$($spA.id)/start" | Out-Null
$r = Api "DELETE" "/api/sprints/$($spA.id)"
Check "chan xoa sprint active -> 409" ($r.StatusCode -eq 409 -and $script:lastError -match "SPRINT_ACTIVE") "status=$($r.StatusCode) $($script:lastError)"

# Complete Sprint A và chuyển việc còn dở về Backlog
$r = Api "POST" "/api/sprints/$($spA.id)/complete" @{ moveUnfinishedTo="backlog" }
Check "complete sprint + chuyen viec do ve backlog -> 200" ($r.StatusCode -eq 200 -and (Json $r).status -eq "completed") "status=$($r.StatusCode)"
$t1After = Json (Api "GET" "/api/tasks/$($t1.id)")
$t2After = Json (Api "GET" "/api/tasks/$($t2.id)")
Check "viec done giu trong Sprint A, viec chua xong ve Backlog" ($t1After.sprintId -eq $spA.id -and $null -eq $t2After.sprintId) "t1=$($t1After.sprintId) t2=$($t2After.sprintId)"

# Không cho gán task vào sprint completed
$r = Api "PUT" "/api/tasks/$($t2.id)/sprint" @{ sprintId=$spA.id; version=$t2After.version }
Check "chan gan task vao sprint da ket thuc -> 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# Batch assign vào Sprint B và hoàn thành chuyển sang Sprint C
$r = Api "POST" "/api/projects/$projectId/sprints/assign-tasks" @{ taskIds=@($t2.id, $t3.id); sprintId=$spB.id }
Check "batch assign 2 task vao Sprint B -> 200" ($r.StatusCode -eq 200 -and (Json $r).updatedCount -eq 2) "body=$($r.Content)"
Api "POST" "/api/sprints/$($spB.id)/start" | Out-Null
$r = Api "POST" "/api/sprints/$($spB.id)/complete" @{ moveUnfinishedTo="sprint"; targetSprintId=$spC.id }
Check "complete Sprint B chuyen viec do sang Sprint C -> 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$t2InC = Json (Api "GET" "/api/tasks/$($t2.id)")
Check "t2 da nam trong Sprint C" ($t2InC.sprintId -eq $spC.id) "t2.sprint=$($t2InC.sprintId)"

# Xoá Sprint B (completed) -> giữ nguyên task khác, xoá Sprint C (planned) -> trả t2/t3 về Backlog
$r = Api "DELETE" "/api/sprints/$($spC.id)"
Check "xoa Sprint C planned -> 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"
$t2Backlog = Json (Api "GET" "/api/tasks/$($t2.id)")
Check "sau khi xoa Sprint C, t2 quay ve Backlog" ($null -eq $t2Backlog.sprintId) "t2.sprint=$($t2Backlog.sprintId)"

# Xoá công việc (kèm minh chứng)
Api "POST" "/api/tasks/$($tDel.id)/attachments" @{ fileName="del.png"; contentType="image/png"; contentBase64=$png } | Out-Null
$r = Api "DELETE" "/api/tasks/$($tDel.id)"
Check "owner xoa task kem minh chung -> 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "GET" "/api/tasks/$($tDel.id)"
Check "task da xoa -> 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

# 3. Sửa lỗi múi giờ +07:00 cho Nhắc việc & Hạn chót
$dueIso = "2026-12-20T17:00:00+07:00"
$tTime = Json (Api "POST" "/api/projects/$projectId/tasks" @{ title="Task check +07:00"; description="tz"; priority="medium"; dueAt=$dueIso })
Check "dueAt +07:00 luu dung UTC (10:00Z)" ([DateTimeOffset]::Parse($tTime.dueAt).UtcDateTime.Hour -eq 10) "dueAt=$($tTime.dueAt)"
$r = Api "PUT" "/api/tasks/$($tTime.id)/reminder" @{ enabled=$true; intervalMinutes=60; startAt="2026-12-20T09:00:00+07:00" }
Check "Reminders Set voi offset +07:00 khong loi Npgsql -> 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# 4. Tích hợp GitHub: kết nối URL/owner-repo, sync thật, webhook HMAC, commitLinked, unlink, ngắt & nối lại
$r = Api "POST" "/api/projects/$projectId/github" @{ repo="sai dinh dang" }
Check "repo sai dinh dang -> 400" ($r.StatusCode -eq 400 -and $script:lastError -match "INVALID_REPO_FORMAT") "status=$($r.StatusCode)"

$r = Api "POST" "/api/projects/$projectId/github" @{ repo="https://github.com/octocat/Hello-World" }
$conn = Json $r
$ghRepoId = $conn.repository.gitHubRepositoryId
$whSecret = $conn.webhookSecret
Check "ket noi public repo octocat/Hello-World -> 200" ($r.StatusCode -eq 200 -and $conn.repository.fullName -eq "octocat/Hello-World" -and -not [string]::IsNullOrWhiteSpace($whSecret)) "status=$($r.StatusCode) $($script:lastError)"

# Kiểm tra không cho dự án khác kết nối cùng repo khi đang active
$r = Api "POST" "/api/projects/$project2Id/github" @{ repo="octocat/Hello-World" }
Check "du an thu 2 bi chan khi repo dang active o du an 1 -> 409" ($r.StatusCode -eq 409 -and $script:lastError -match "REPO_ALREADY_LINKED") "status=$($r.StatusCode) $($script:lastError)"

# Đồng bộ commit trực tiếp từ GitHub REST API
$r = Api "POST" "/api/projects/$projectId/github/sync" @{}
$syncRes = Json $r
Check "manual sync tu GitHub API -> 200 va lay duoc commit" ($r.StatusCode -eq 200 -and $syncRes.commitsAdded -ge 1) "status=$($r.StatusCode) $($r.Content) $($script:lastError)"

# Xoay vòng secret webhook
$r = Api "POST" "/api/projects/$projectId/github/rotate-secret" @{}
$rotated = (Json $r).webhookSecret
Check "rotate webhook secret -> 200 va doi secret" ($r.StatusCode -eq 200 -and $rotated -ne $whSecret) "status=$($r.StatusCode)"

# Webhook Ping & Sai chữ ký
$r = WebhookPost "/api/webhooks/github/$projectId" '{"zen":"Keep it logically awesome."}' $rotated "ping" "ping-$stamp"
Check "webhook ping hop le -> 200" ($r.StatusCode -eq 200 -and (Json $r).eventType -eq "ping") "status=$($r.StatusCode) $($script:lastError)"
$r = WebhookPost "/api/webhooks/github/$projectId" '{"zen":"bad"}' "wrong-secret" "ping" "ping-bad-$stamp"
Check "webhook sai chu ky -> 401" ($r.StatusCode -eq 401) "status=$($r.StatusCode)"

# Webhook Push tự gắn SP5-2, bỏ qua OTHER-1 (khác mã dự án), giữ nguyên status todo
$sha1 = ("a1b2c3d4" + $stamp.ToString()).PadRight(40, "0").Substring(0, 40)
$sha2 = ("f9e8d7c6" + $stamp.ToString()).PadRight(40, "0").Substring(0, 40)
$pushBody = @{
  ref = "refs/heads/main"
  before = ("0" * 40)
  after = $sha2
  forced = $false
  deleted = $false
  pusher = @{ name = "Nguyen Dev"; email = "dev_$stamp@example.com" }
  repository = @{ id = $ghRepoId; full_name = "octocat/Hello-World"; html_url = "https://github.com/octocat/Hello-World" }
  commits = @(
    @{
      sha = $sha1
      message = "feat: hoan thien $($t2.code) giao dien bang Sprint"
      author = @{ name = "Nguyen Dev"; email = "dev_$stamp@example.com" }
      committedAt = [DateTimeOffset]::UtcNow.ToString("o")
      htmlUrl = "https://github.com/octocat/Hello-World/commit/$sha1"
    },
    @{
      sha = $sha2
      message = "chore: sua OTHER-$($t3.number) khong duoc gan nham vao du an nay"
      author = @{ name = "Nguyen Dev"; email = "dev_$stamp@example.com" }
      committedAt = [DateTimeOffset]::UtcNow.ToString("o")
      htmlUrl = "https://github.com/octocat/Hello-World/commit/$sha2"
    }
  )
} | ConvertTo-Json -Depth 10 -Compress

$delivery1 = [Guid]::NewGuid().ToString()
$r = WebhookPost "/api/webhooks/github/$projectId" $pushBody $rotated "push" $delivery1
$pushRes = Json $r
Check "webhook push luu 2 commit, chi link 1 task dung ma du an" ($r.StatusCode -eq 200 -and $pushRes.commitsSaved -eq 2 -and $pushRes.linksCreated -eq 1) "body=$($r.Content) $($script:lastError)"

# Kiểm tra redelivery idempotency
$r = WebhookPost "/api/webhooks/github/$projectId" $pushBody $rotated "push" $delivery1
Check "redelivery cung deliveryId bi bo qua idempotent" ($r.StatusCode -eq 200 -and (Json $r).duplicate -eq $true) "body=$($r.Content)"

# Route webhook chung (dò repo theo repository.id, dùng secret riêng của dự án)
$legacyPing = @{ zen = "legacy"; repository = @{ id = $ghRepoId; full_name = "octocat/Hello-World" } } | ConvertTo-Json -Compress
$r = WebhookPost "/api/webhooks/github" $legacyPing $rotated "ping" "legacy-ping-$stamp"
Check "webhook route chung voi secret du an -> 200" ($r.StatusCode -eq 200 -and (Json $r).eventType -eq "ping") "status=$($r.StatusCode) $($script:lastError)"

# Webhook đi qua proxy Next.js (địa chỉ public thường trỏ vào frontend) phải giữ header chữ ký
$frontend = if ($env:FRONTEND_URL) { $env:FRONTEND_URL.TrimEnd("/") } else { "http://localhost:3000" }
$frontendUp = $false
try { Invoke-WebRequest -Uri "$frontend/" -UseBasicParsing -TimeoutSec 5 | Out-Null; $frontendUp = $true } catch { if ($_.Exception.Response) { $frontendUp = $true } }
if ($frontendUp) {
  $r = WebhookPost "/api/webhooks/github/$projectId" '{"zen":"via proxy"}' $rotated "ping" "proxy-ping-$stamp" $frontend
  Check "webhook ping qua proxy frontend giu chu ky -> 200" ($r.StatusCode -eq 200 -and (Json $r).eventType -eq "ping") "status=$($r.StatusCode) $($script:lastError)"
  $r = WebhookPost "/api/webhooks/github/$projectId" $pushBody $rotated "push" $delivery1 $frontend
  Check "redelivery qua proxy frontend giu X-GitHub-Delivery" ($r.StatusCode -eq 200 -and (Json $r).duplicate -eq $true) "status=$($r.StatusCode) $($r.Content) $($script:lastError)"
} else {
  Write-Host "SKIP  webhook qua proxy frontend: khong ket noi duoc $frontend (dat FRONTEND_URL neu chay cong khac)" -ForegroundColor Yellow
}

# Kiểm tra trạng thái task không tự đổi + notification commitLinked được bắn + lịch sử push
$t2Now = Json (Api "GET" "/api/tasks/$($t2.id)")
$t3Now = Json (Api "GET" "/api/tasks/$($t3.id)")
Check "push khong tu dong doi trang thai task va t3 khong bi gan nham" ($t2Now.status -eq "todo" -and $t2Now.commitCount -eq 1 -and $t3Now.commitCount -eq 0) "t2.status=$($t2Now.status) t2.commits=$($t2Now.commitCount) t3.commits=$($t3Now.commitCount)"

$notifs = (Json (Api "GET" "/api/notifications?filter=task&pageSize=20")).items
Check "thong bao commitLinked duoc tao cho task lien ket" (@($notifs | Where-Object { $_.kind -eq "commitLinked" -and $_.targetId -eq $t2.id }).Count -ge 1) "count=$((@($notifs | Where-Object { $_.kind -eq 'commitLinked' })).Count)"

$pushes = @(Json (Api "GET" "/api/projects/$projectId/github/pushes"))
Check "lich su push luu dung pusher va commitCount" ($pushes.Count -ge 1 -and $pushes[0].commitCount -eq 2 -and $pushes[0].pusherName -eq "Nguyen Dev") "pushes=$($pushes | ConvertTo-Json -Compress)"

# Gắn thủ công & gỡ liên kết commit
$allCommits = @(Json (Api "GET" "/api/projects/$projectId/github/commits?unlinked=true"))
$c2 = $allCommits | Where-Object { $_.sha -eq $sha2 } | Select-Object -First 1
$r = Api "POST" "/api/tasks/$($t3.id)/commits" @{ commitId=$c2.id }
Check "gan commit thu cong -> 200" ($r.StatusCode -eq 200 -and (Json $r).linkSource -eq "manual") "status=$($r.StatusCode) $($script:lastError)"
$r = Api "DELETE" "/api/tasks/$($t3.id)/commits/$($c2.id)"
Check "go lien ket commit khoi task -> 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"
$t3AfterUnlink = Json (Api "GET" "/api/tasks/$($t3.id)")
Check "sau khi go, commitCount cua t3 ve 0" ($t3AfterUnlink.commitCount -eq 0) "commits=$($t3AfterUnlink.commitCount)"

# Ngắt kết nối dự án 1 -> lịch sử còn & dự án 2 kết nối được cùng repo
$r = Api "DELETE" "/api/projects/$projectId/github"
Check "ngat ket noi repo -> 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"
Check "lich su commit van con sau khi ngat ket noi" ((Json (Api "GET" "/api/projects/$projectId/github/commits")).Count -ge 2) ""

$r = Api "POST" "/api/projects/$project2Id/github" @{ repo="octocat/Hello-World" }
Check "du an 2 ket noi duoc repo sau khi du an 1 ngat ket noi -> 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# Xoá dự án 1 có dữ liệu GitHub + Sprint -> không lỗi FK
$r = Api "DELETE" "/api/projects/$projectId" @{ confirmCode="SP5" }
Check "xoa du an co du lieu Sprint 5 sach se -> 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode) $($script:lastError)"
Api "DELETE" "/api/projects/$project2Id" @{ confirmCode="OTHER" } | Out-Null

Write-Host "`nTong ket Sprint 5 E2E: PASS=$pass, FAIL=$fail"
if ($fail -gt 0) { exit 1 }
