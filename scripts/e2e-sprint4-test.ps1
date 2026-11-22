$ErrorActionPreference = "Stop"
# Kiem thu Sprint 4: nhac viec & deadline (gan han / qua han / chu ky, khong gui trung),
# minh chung & tep (whitelist, magic bytes, gioi han, quyen, header an toan),
# ho so & cai dat (avatar, tuy chon nhac).
# Yeu cau: backend chay o moi truong Development (de co POST /api/dev/reminders/tick)
# va da chay database/005_sprint4.sql.
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "PASS  $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "FAIL  $name :: $extra" -ForegroundColor Red }
}

$script:csrf = $null
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($method, $path, $body, $useCsrf = $true) {
  $script:lastError = ""
  $h = @{ "Origin" = "http://localhost:3000" }
  if ($useCsrf -and $script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $json = $body | ConvertTo-Json -Depth 10 -Compress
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
function Login($email, $passw) {
  $r = Api "POST" "/api/auth/login" @{ email=$email; password=$passw }
  $script:csrf = (Json $r).csrfToken
  return $r
}
function SwitchTo($email, $passw) {
  $script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  return Login $email $passw
}
function B64($text) { return [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text)) }
function Tick() { return Api "POST" "/api/dev/reminders/tick" @{} }
# So thong bao cua nguoi dang dang nhap theo loai va cong viec dich.
function CountNotif($kind, $taskId) {
  $r = Api "GET" "/api/notifications?pageSize=100"
  return @((Json $r).items | Where-Object { $_.kind -eq $kind -and $_.targetId -eq $taskId }).Count
}
function IsoIn($minutes) { return [DateTimeOffset]::UtcNow.AddMinutes($minutes).ToString("o") }

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$passw = "Str0ng!Passw0rd"
$png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

# ============ 0. chuan bi: chu du an, thanh vien, nguoi ngoai ============
$ownerEmail = "s4o_$stamp@example.com"
$memberEmail = "s4m_$stamp@example.com"
$outsiderEmail = "s4x_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$ownerEmail; fullName="S4 Owner"; password=$passw }
Check "register owner" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "POST" "/api/auth/register" @{ email=$memberEmail; fullName="S4 Member"; password=$passw }
$memberId = (Json $r).id
Check "register member" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$r = Api "POST" "/api/auth/register" @{ email=$outsiderEmail; fullName="S4 Outsider"; password=$passw }
Check "register outsider" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

Login $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/workspaces" @{ name="S4 WS $stamp" }
$wsId = (Json $r).id
$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="S4P"; name="S4 Project"; description="Du an kiem thu Sprint 4" }
$projectId = (Json $r).id
Check "create project" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail; role="member" } | Out-Null
$r = Api "POST" "/api/projects/$projectId/members" @{ userId=$memberId; role="member" }
Check "them thanh vien du an" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Tick
Check "endpoint dev tick san sang (Development)" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

# ============ 1. chinh sach tep ============
$r = Api "GET" "/api/attachments/policy"
$policy = Json $r
Check "GET policy 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "policy 10 MB / tep" ($policy.maxFileBytes -eq 10485760) "max=$($policy.maxFileBytes)"
Check "policy khong cho svg" (-not ($policy.allowedExtensions -contains ".svg")) "ext=$($policy.allowedExtensions -join ',')"

# ============ 2. minh chung: loai tep & gioi han ============
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Evidence"; description="x"; priority="medium"; assigneeId=$memberId }
$evTaskId = (Json $r).id
Check "create task minh chung" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="anh.png"; contentType="image/png"; contentBase64=$png }
Check "upload png hop le 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$ownerAtt = Json $r
Check "MIME do server quyet dinh" ($ownerAtt.contentType -eq "image/png") "type=$($ownerAtt.contentType)"

$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="bao-cao.pdf"; contentType="application/pdf"; contentBase64=(B64 "%PDF-1.4`n%%EOF") }
Check "upload pdf hop le 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="xss.html"; contentType="text/html"; contentBase64=(B64 "<script>alert(1)</script>") }
Check "chan .html 400" ($r.StatusCode -eq 400 -and $script:lastError -match "INVALID_TYPE") "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="logo.svg"; contentType="image/svg+xml"; contentBase64=(B64 "<svg onload='alert(1)'/>") }
Check "chan .svg 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="virus.png"; contentType="image/png"; contentBase64=(B64 "MZ fake exe content") }
Check "chan tep doi duoi (sai magic bytes) 400" ($r.StatusCode -eq 400 -and $script:lastError -match "INVALID_CONTENT") "status=$($r.StatusCode) $($script:lastError)"

$big = [Convert]::ToBase64String((New-Object byte[] (11 * 1024 * 1024)))
$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="lon.txt"; contentType="text/plain"; contentBase64=$big }
Check "chan tep > 10 MB 400" ($r.StatusCode -eq 400 -and $script:lastError -match "FILE_TOO_LARGE") "status=$($r.StatusCode) $($script:lastError)"
$big = $null

# ============ 3. tai ve: header an toan ============
$r = Api "GET" "/api/tasks/$evTaskId/attachments/$($ownerAtt.id)?download=1"
Check "download 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "header nosniff" ($r.Headers["X-Content-Type-Options"] -eq "nosniff") "h=$($r.Headers['X-Content-Type-Options'])"
Check "download=1 la attachment" ("$($r.Headers['Content-Disposition'])" -match "attachment") "cd=$($r.Headers['Content-Disposition'])"
$r = Api "GET" "/api/tasks/$evTaskId/attachments/$($ownerAtt.id)"
Check "anh mo inline" ("$($r.Headers['Content-Disposition'])" -match "inline") "cd=$($r.Headers['Content-Disposition'])"

# ============ 4. quyen truy cap tep ============
SwitchTo $outsiderEmail $passw | Out-Null
$r = Api "GET" "/api/tasks/$evTaskId/attachments"
Check "nguoi ngoai khong xem duoc danh sach" ($r.StatusCode -in 403, 404) "status=$($r.StatusCode)"
$r = Api "GET" "/api/tasks/$evTaskId/attachments/$($ownerAtt.id)"
Check "nguoi ngoai khong tai duoc tep" ($r.StatusCode -in 403, 404) "status=$($r.StatusCode)"
$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="a.png"; contentType="image/png"; contentBase64=$png }
Check "nguoi ngoai khong tai len duoc" ($r.StatusCode -in 403, 404) "status=$($r.StatusCode)"

SwitchTo $memberEmail $passw | Out-Null
$r = Api "POST" "/api/tasks/$evTaskId/attachments" @{ fileName="cua-toi.txt"; contentType="text/plain"; contentBase64=(B64 "ket qua cua thanh vien") }
Check "thanh vien upload txt 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$memberAtt = Json $r
Check "thanh vien duoc xoa tep cua minh (canDelete)" ($memberAtt.canDelete -eq $true) "canDelete=$($memberAtt.canDelete)"

$r = Api "GET" "/api/tasks/$evTaskId/attachments"
$ownerRow = @(Json $r) | Where-Object { $_.id -eq $ownerAtt.id }
Check "tep cua nguoi khac canDelete=false" ($ownerRow.canDelete -eq $false) "canDelete=$($ownerRow.canDelete)"

$r = Api "DELETE" "/api/tasks/$evTaskId/attachments/$($ownerAtt.id)"
Check "thanh vien khong xoa duoc tep cua nguoi khac 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"
$r = Api "DELETE" "/api/tasks/$evTaskId/attachments/$($memberAtt.id)"
Check "thanh vien xoa tep cua minh 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode) $($script:lastError)"

# Cong viec dang cho duyet phai giu it nhat 1 minh chung.
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Review"; description="x"; priority="medium"; assigneeId=$memberId }
$rvTaskId = (Json $r).id
SwitchTo $memberEmail $passw | Out-Null
$r = Api "POST" "/api/tasks/$rvTaskId/attachments" @{ fileName="duy-nhat.png"; contentType="image/png"; contentBase64=$png }
$onlyAtt = Json $r
$r = Api "POST" "/api/tasks/$rvTaskId/status" @{ status="doing"; version=1 }
$v = (Json $r).version
$r = Api "POST" "/api/tasks/$rvTaskId/status" @{ status="review"; version=$v }
Check "chuyen sang review 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "DELETE" "/api/tasks/$rvTaskId/attachments/$($onlyAtt.id)"
Check "khong xoa minh chung cuoi khi review 409" ($r.StatusCode -eq 409 -and $script:lastError -match "EVIDENCE_REQUIRED") "status=$($r.StatusCode) $($script:lastError)"

# Gioi han so tep moi cong viec.
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Nhieu tep"; description="x"; priority="low" }
$manyTaskId = (Json $r).id
$okCount = 0
for ($i = 1; $i -le $policy.maxFilesPerTask; $i++) {
  $r = Api "POST" "/api/tasks/$manyTaskId/attachments" @{ fileName="f$i.txt"; contentType="text/plain"; contentBase64=(B64 "tep $i") }
  if ($r.StatusCode -eq 200) { $okCount++ }
}
Check "tai du $($policy.maxFilesPerTask) tep" ($okCount -eq $policy.maxFilesPerTask) "ok=$okCount"
$r = Api "POST" "/api/tasks/$manyTaskId/attachments" @{ fileName="thua.txt"; contentType="text/plain"; contentBase64=(B64 "thua") }
Check "vuot so tep bi chan 409" ($r.StatusCode -eq 409 -and $script:lastError -match "TOO_MANY_FILES") "status=$($r.StatusCode) $($script:lastError)"

# ============ 5. nhac gan han: gui 1 lan, khong trung ============
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Sap den han"; description="x"; priority="high"; assigneeId=$memberId; dueAt=(IsoIn 30) }
$soonTask = Json $r
Check "create task han +30 phut" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

Tick | Out-Null
Tick | Out-Null
SwitchTo $memberEmail $passw | Out-Null
Check "thanh vien nhan dung 1 nhac gan han" ((CountNotif "taskDueSoon" $soonTask.id) -eq 1) "count=$(CountNotif 'taskDueSoon' $soonTask.id)"

# Doi han -> la mot luot nhac moi.
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "PATCH" "/api/tasks/$($soonTask.id)" @{ dueAt=(IsoIn 50); version=$soonTask.version }
Check "doi han chot 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Tick | Out-Null
Tick | Out-Null
SwitchTo $memberEmail $passw | Out-Null
Check "doi han thi nhac lai dung 1 lan nua" ((CountNotif "taskDueSoon" $soonTask.id) -eq 2) "count=$(CountNotif 'taskDueSoon' $soonTask.id)"

# ============ 6. nhac theo chu ky ============
$r = Api "PUT" "/api/tasks/$($soonTask.id)/reminder" @{ enabled=$true; intervalMinutes=15; clearStart=$true }
Check "bat nhac chu ky 15 phut 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Tick | Out-Null
Tick | Out-Null
Check "nhac chu ky gui dung 1 lan trong slot" ((CountNotif "taskReminder" $soonTask.id) -eq 1) "count=$(CountNotif 'taskReminder' $soonTask.id)"
$r = Api "GET" "/api/tasks/$($soonTask.id)/reminder"
$rem = Json $r
Check "reminder co lastSentAt" ($null -ne $rem.lastSentAt) "last=$($rem.lastSentAt)"
Check "reminder co nextAt" ($null -ne $rem.nextAt) "next=$($rem.nextAt)"
$r = Api "PUT" "/api/tasks/$($soonTask.id)/reminder" @{ enabled=$true; intervalMinutes=5; clearStart=$true }
Check "chu ky 5 phut bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# ============ 7. nhac qua han ============
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Qua han"; description="x"; priority="high"; assigneeId=$memberId; dueAt=(IsoIn -120) }
$lateTask = Json $r
Check "create task da qua han" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Tick | Out-Null
Tick | Out-Null
Check "nguoi tao nhan 1 nhac qua han" ((CountNotif "taskOverdue" $lateTask.id) -eq 1) "count=$(CountNotif 'taskOverdue' $lateTask.id)"
SwitchTo $memberEmail $passw | Out-Null
Check "nguoi phu trach nhan 1 nhac qua han" ((CountNotif "taskOverdue" $lateTask.id) -eq 1) "count=$(CountNotif 'taskOverdue' $lateTask.id)"
Check "task qua han khong nhan nhac gan han" ((CountNotif "taskDueSoon" $lateTask.id) -eq 0) "count=$(CountNotif 'taskDueSoon' $lateTask.id)"

# ============ 8. tuy chon nhac trong cai dat ============
$settingsBody = @{ notifyInApp=$true; notifyEmail=$false; notifyReminder=$true; defaultReminderMinutes=120; reminderStartBeforeMinutes=240; quietHoursStart=$null; quietHoursEnd=$null; notifyDueSoon=$true; dueSoonMinutes=1440; notifyOverdue=$false }
$r = Api "PUT" "/api/profile/settings" $settingsBody
Check "tat nhac qua han 200" ($r.StatusCode -eq 200 -and (Json $r).notifyOverdue -eq $false) "status=$($r.StatusCode) $($script:lastError)"

$settingsBody.dueSoonMinutes = 30
$r = Api "PUT" "/api/profile/settings" $settingsBody
Check "dueSoonMinutes < 60 bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

SwitchTo $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S4 Qua han 2"; description="x"; priority="high"; assigneeId=$memberId; dueAt=(IsoIn -60) }
$lateTask2 = Json $r
Tick | Out-Null
SwitchTo $memberEmail $passw | Out-Null
Check "da tat nhac qua han thi khong nhan" ((CountNotif "taskOverdue" $lateTask2.id) -eq 0) "count=$(CountNotif 'taskOverdue' $lateTask2.id)"

# ============ 9. ho so: anh dai dien ============
$r = Api "POST" "/api/profile/avatar" @{ fileName="a.svg"; contentType="image/svg+xml"; contentBase64=(B64 "<svg onload='alert(1)'/>") }
Check "avatar svg bi chan 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"
$r = Api "POST" "/api/profile/avatar" @{ fileName="gia.png"; contentType="image/png"; contentBase64=(B64 "khong phai anh") }
Check "avatar sai noi dung bi chan 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"
$r = Api "POST" "/api/profile/avatar" @{ fileName="avatar.png"; contentType="image/png"; contentBase64=$png }
Check "upload avatar png 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "GET" "/api/profile"
Check "avatar ap dung ngay" ("$((Json $r).avatarUrl)" -like "/api/profile/avatar/$memberId*") "url=$((Json $r).avatarUrl)"
$r = Api "GET" "/api/profile/avatar/$memberId"
Check "GET avatar 200 + nosniff" ($r.StatusCode -eq 200 -and $r.Headers["X-Content-Type-Options"] -eq "nosniff") "status=$($r.StatusCode)"
$r = Api "PATCH" "/api/profile" @{ avatarUrl="https://evil.example/x.png" }
Check "PATCH avatar url ngoai bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"
$r = Api "DELETE" "/api/profile/avatar"
Check "go avatar 200" ($r.StatusCode -eq 200 -and $null -eq (Json $r).avatarUrl) "status=$($r.StatusCode) $($script:lastError)"
$r = Api "GET" "/api/profile/avatar/$memberId"
Check "avatar da go 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

# ============ 10. don dep: xoa du an ============
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "DELETE" "/api/projects/$projectId" @{ confirmCode="S4P" }
Check "xoa du an (kem tep, nhac) 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode) $($script:lastError)"

# ============ ket qua ============
Write-Host "KET QUA: $pass pass, $fail fail" -ForegroundColor $(if ($fail -eq 0) { "Green" } else { "Red" })
if ($fail -gt 0) { exit 1 }
