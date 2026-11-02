$ErrorActionPreference = "Stop"
# Kiểm thử Sprint 3: ma tran phan quyen chi tiet, tuỳ biến dự án (sửa/xoá/chuyển),
# minh chứng hoàn thanh, module thong bao, nha viec lien tuc, loi moi du an
# va trang ho so + cau hinh tai khoan.
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "PASS  $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "FAIL  $name :: $extra" -ForegroundColor Red }
}

$script:csrf = $null
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($method, $path, $body, $useCsrf = $true) {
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

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$passw = "Str0ng!Passw0rd"

# ============ 1. nguoi quan tri du an ============
$ownerEmail = "s3o_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$ownerEmail; fullName="S3 Owner"; password=$passw }
$ownerId = (Json $r).id
Check "register owner" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Login $ownerEmail $passw
Check "login owner" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces" @{ name="S3 WS $stamp" }
$wsId = (Json $r).id
Check "create workspace" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces/$wsId/projects" @{ code="S3P"; name="S3 Project"; description="Du an kiem thu Sprint 3" }
$projectId = (Json $r).id
Check "create project" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# ============ 2. thanh vien ============
$memberEmail = "s3m_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$memberEmail; fullName="S3 Member"; password=$passw }
$memberId = (Json $r).id
Check "register member" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# ============ 3. ma tran phan quyen ============
# Thanh vien phai thuoc khong gian lam viec truoc, roi moi la thanh vien du an.
$r = Api "POST" "/api/workspaces/$wsId/members" @{ email=$memberEmail; role="member" }
Check "them thanh vien vao khong gian" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/projects/$projectId/members" @{ userId=$memberId; role="member" }
Check "them thanh vien du an" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/projects/$projectId/permissions"
$matrix = Json $r
Check "GET permissions matrix 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "matrix co dinh nghia quyen" ($matrix.definitions.Count -gt 20) "so dinh nghia=$($matrix.definitions.Count)"
Check "matrix co nhom quyen" ($matrix.groups.Count -ge 5) "so nhom=$($matrix.groups.Count)"
Check "matrix co hang thanh vien" ($matrix.rows.Count -ge 1) "so hang=$($matrix.rows.Count)"
Check "co quyen luon duoc cap" ($matrix.alwaysGranted.Count -gt 0) "always=$($matrix.alwaysGranted.Count)"

# tat quyen tao cong viec cua thanh vien
$denyList = @("task.create")
$r = Api "PUT" "/api/projects/$projectId/permissions/$memberId" @{ granted=@(); denied=$denyList }
Check "PUT permissions 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/projects/$projectId/permissions/$memberId"
$memberPerms = Json $r
$createCell = $memberPerms | Where-Object { $_.permission -eq "task.create" }
Check "quyen tao cong viec da bi tat" ($createCell.granted -eq $false) "granted=$($createCell.granted)"

# thanh vien khong tao duoc cong viec
SwitchTo $memberEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="Tu choi"; description="x"; priority="medium" }
Check "thanh vien thieu quyen bi tu choi 403" ($r.StatusCode -eq 403) "status=$($r.StatusCode)"

# dat lai quyen
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "POST" "/api/projects/$projectId/permissions/reset/$memberId" @{}
Check "reset permissions 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "GET" "/api/projects/$projectId/permissions/$memberId"
$memberPerms = Json $r
$createCell = $memberPerms | Where-Object { $_.permission -eq "task.create" }
Check "reset trai ve quyen mac dinh" ($createCell.granted -eq $true) "granted=$($createCell.granted)"

# ============ 4. minh chung hoan thanh ============
$r = Api "POST" "/api/projects/$projectId/tasks" @{ title="S3 Task co minh chung"; description="Can minh chung"; priority="medium"; assigneeId=$memberId }
$taskId = (Json $r).id
Check "create task" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# chuyen sang doing truoc
$r = Api "POST" "/api/tasks/$taskId/status" @{ status="doing"; version=1 }
Check "task doing 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$task = Json $r
$version = $task.version

# chuyen sang review khi chua co minh chung phai bi tu choi
$r = Api "POST" "/api/tasks/$taskId/status" @{ status="review"; version=$version }
Check "review thieu minh chung bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"
Check "ma loi EVIDENCE_REQUIRED" ($script:lastError -match "EVIDENCE_REQUIRED") $script:lastError

# tai lenh minh chung (1x1 png)
$png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$r = Api "POST" "/api/tasks/$taskId/attachments" @{ fileName="minh-chung.png"; contentType="image/png"; contentBase64=$png; note="Ket qua" }
Check "upload minh chung 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$attachment = Json $r
Check "minh chung co url" ($attachment.url -like "/api/tasks/*") "url=$($attachment.url)"
Check "minh chung loai image" ($attachment.kind -eq "image") "kind=$($attachment.kind)"

$r = Api "GET" "/api/tasks/$taskId/attachments"
$atts = Json $r
Check "GET attachments 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "danh sach minh chung co 1 muc" (@(Json $r).Count -eq 1) "count=$(@(Json $r).Count)"

# tai lenh minh chung
$r = Api "GET" "/api/tasks/$taskId/attachments/$($attachment.id)"
Check "download minh chung 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# gio chuyen sang review
$r = Api "POST" "/api/tasks/$taskId/status" @{ status="review"; version=$version }
Check "task review 200 khi co minh chung" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$version = (Json $r).version

# ============ 5. module thong bao ============
$r = Api "GET" "/api/notifications"
$notif = Json $r
Check "GET notifications 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "co truong unreadCount" ($null -ne $notif.unreadCount) "unread=$($notif.unreadCount)"

$r = Api "GET" "/api/notifications/unread-count"
Check "GET unread-count 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# thanh vien nhan duoc thong bao khi task doi trang thai
SwitchTo $memberEmail $passw | Out-Null
$r = Api "GET" "/api/notifications"
$memberNotif = Json $r
Check "thanh vien nhan thong bao" ($memberNotif.items.Count -gt 0) "count=$($memberNotif.items.Count)"

$taskNotif = $memberNotif.items | Where-Object { $_.targetKind -eq "task" } | Select-Object -First 1
Check "thong bao tro toi cong viec" ($null -ne $taskNotif) "khong tim thay thong bao task"

if ($taskNotif) {
  $r = Api "POST" "/api/notifications/read" @{ ids=@($taskNotif.id) }
  Check "mark notification read 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
}

$r = Api "POST" "/api/notifications/read" @{ ids=@() }
Check "mark all read 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# ============ 6. nha viec lien tuc ============
$r = Api "GET" "/api/tasks/$taskId/reminder"
$reminder = Json $r
Check "GET reminder 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "reminder mac dinh 120 phut" ($reminder.intervalMinutes -eq 120) "interval=$($reminder.intervalMinutes)"

$r = Api "PUT" "/api/tasks/$taskId/reminder" @{ enabled=$true; intervalMinutes=30; clearStart=$true }
Check "PUT reminder 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "reminder da bat" ((Json $r).enabled -eq $true) "enabled=$((Json $r).enabled)"

$r = Api "PUT" "/api/tasks/$taskId/reminder" @{ enabled=$true; intervalMinutes=5 }
Check "chu ky nha khong hop le bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

$r = Api "DELETE" "/api/tasks/$taskId/reminder"
Check "DELETE reminder 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode)"

# ============ 7. loi moi du an ============
SwitchTo $ownerEmail $passw | Out-Null
# Nguoi duoc moi phai co tai khoan va thuoc khong gian lam viec cua du an.
$inviteeEmail = "s3i_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$inviteeEmail; fullName="S3 Invitee"; password=$passw }
$inviteeId = (Json $r).id
Check "register invitee" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces/$wsId/members" @{ email=$inviteeEmail; role="member" }
Check "them invitee vao khong gian" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "POST" "/api/projects/$projectId/invitations" @{ email=$inviteeEmail; role="member" }
Check "gui loi moi 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$invitation = Json $r
Check "loi moi co trang thai pending" ($invitation.status -eq "pending") "status=$($invitation.status)"

$r = Api "GET" "/api/projects/$projectId/invitations"
Check "GET invitations 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "danh sach loi moi co 1 muc" (@(Json $r).Count -eq 1) "count=$(@(Json $r).Count)"

# gui lai loi moi se bi tu choi
$r = Api "POST" "/api/projects/$projectId/invitations" @{ email=$inviteeEmail; role="member" }
Check "gui lai loi moi bi tu choi 409" ($r.StatusCode -eq 409) "status=$($r.StatusCode)"

# nguoi duoc moi phan hoi
SwitchTo $inviteeEmail $passw | Out-Null
$r = Api "GET" "/api/invitations"
Check "GET my invitations 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "co loi moi dang cho" (@(Json $r).Count -eq 1) "count=$(@(Json $r).Count)"

$r = Api "POST" "/api/invitations/$($invitation.id)/respond" @{ accept=$true }
Check "chap nhan loi moi 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/projects/$projectId/members"
$m = @(Json $r)
Check "nguoi duoc moi da la thanh vien" ((@($m | Where-Object { $_.userId -eq $inviteeId })).Count -eq 1) "khong tim thay"

# thong bao loi moi cho nguoi duoc moi
$r = Api "GET" "/api/notifications"
$invNotif = (Json $r).items | Where-Object { $_.kind -eq "projectInvitation" } | Select-Object -First 1
Check "nguoi duoc moi nhan thong bao loi moi" ($null -ne $invNotif) "khong tim thay"

# ============ 8. ho so va cau hinh tai khoan ============
SwitchTo $memberEmail $passw | Out-Null
$r = Api "GET" "/api/profile"
$profile = Json $r
Check "GET profile 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
Check "profile co email" ($profile.email -eq $memberEmail) "email=$($profile.email)"

$r = Api "PATCH" "/api/profile" @{ fullName="S3 Member Updated"; phone="0912345678" }
Check "PATCH profile 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "cap nhat ho so thanh cong" ((Json $r).fullName -eq "S3 Member Updated") "name=$((Json $r).fullName)"
Check "cap nhat so dien thoai" ((Json $r).phone -eq "0912345678") "phone=$((Json $r).phone)"

$r = Api "PATCH" "/api/profile" @{ phone="123" }
Check "so dien thoai khong hop le bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

$r = Api "GET" "/api/profile/settings"
Check "GET settings 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"
$settings = Json $r
Check "settings mac dinh bat thong bao" ($settings.notifyInApp -eq $true) "inApp=$($settings.notifyInApp)"

$r = Api "PUT" "/api/profile/settings" @{ notifyInApp=$true; notifyEmail=$true; notifyReminder=$true; defaultReminderMinutes=60; reminderStartBeforeMinutes=180; quietHoursStart="22:00"; quietHoursEnd="07:00" }
Check "PUT settings 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "settings da luu" ((Json $r).defaultReminderMinutes -eq 60) "interval=$((Json $r).defaultReminderMinutes)"

$r = Api "POST" "/api/profile/email-verification/send" @{}
Check "send email verification 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$verify = Json $r
Check "co ma xac thuc" ($null -ne $verify.code) "code=$($verify.code)"

if ($verify.code) {
  $r = Api "POST" "/api/profile/email-verification/confirm" @{ code=$verify.code }
  Check "confirm email verification 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
  Check "email da xac thuc" ((Json $r).emailVerified -eq $true) "verified=$((Json $r).emailVerified)"
}

# tai anh dai dien
$avatarPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$r = Api "POST" "/api/profile/avatar" @{ fileName="avatar.png"; contentType="image/png"; contentBase64=$avatarPng }
Check "upload avatar 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/profile/avatar/$memberId"
Check "GET avatar 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

# ============ 9. doi vai tro thanh vien ============
# Chay truoc khi du an bi chuyen sang khong gian moi va bi xoa o cac buoc 10-11.
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "PATCH" "/api/projects/$projectId/members/$memberId/role" @{ role="manager" }
Check "doi vai trong 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "vai tro da doi" ((Json $r).role -eq "manager") "role=$((Json $r).role)"

# ============ 10. tao khong gian kem du an co san ============
SwitchTo $ownerEmail $passw | Out-Null
$r = Api "GET" "/api/workspaces/$wsId/available-projects"
Check "GET available projects 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode)"

$r = Api "POST" "/api/workspaces/with-projects" @{ name="S3 WS moi $stamp"; projectIds=@($projectId); codes=@{ $projectId = "S3Q" } }
Check "create workspace with projects 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
$newWs = (Json $r).workspace
Check "khong gian moi co du an" ((@((Json $r).projects)).Count -eq 1) "count=$(@((Json $r).projects).Count)"
Check "ma du an da doi" ((Json $r).projects[0].code -eq "S3Q") "code=$((Json $r).projects[0].code)"

$r = Api "GET" "/api/workspaces/$($newWs.id)/projects"
Check "du an da chuyen sang khong gian moi" ((@(Json $r)).Count -eq 1) "count=$(@(Json $r).Count)"
$newProjectId = @(Json $r)[0].id

# ============ 10. sua va xoa du an ============
$r = Api "PATCH" "/api/projects/$newProjectId" @{ name="S3 Project da doi ten"; description="Mo ta moi" }
Check "PATCH project 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "ten du an da doi" ((Json $r).name -eq "S3 Project da doi ten") "name=$((Json $r).name)"

# xoa voi ma xac nhan sai
$r = Api "DELETE" "/api/projects/$newProjectId" @{ confirmCode="SAI" }
Check "xoa du an sai ma bi tu choi 400" ($r.StatusCode -eq 400) "status=$($r.StatusCode)"

# chuyen du an sang khong gian khac
$r = Api "POST" "/api/projects/$newProjectId/transfer" @{ workspaceId=$wsId; code="S3T" }
Check "chuyen du an 200" ($r.StatusCode -eq 200) "status=$($r.StatusCode) $($script:lastError)"
Check "du an da doi ma" ((Json $r).code -eq "S3T") "code=$((Json $r).code)"

# xoa du an voi ma dung
$r = Api "DELETE" "/api/projects/$newProjectId" @{ confirmCode="S3T" }
Check "xoa du an 204" ($r.StatusCode -eq 204) "status=$($r.StatusCode) $($script:lastError)"

$r = Api "GET" "/api/projects/$newProjectId"
Check "du an da bi xoa 404" ($r.StatusCode -eq 404) "status=$($r.StatusCode)"

# ============ ket qua ============
Write-Host "KET QUA: $pass pass, $fail fail" -ForegroundColor $(if ($fail -eq 0) { "Green" } else { "Red" })
if ($fail -gt 0) { exit 1 }
