$ErrorActionPreference = "Stop"
# Kịch bản thực tế: kiểm tra nhắc việc và thông báo trong dự án CNPM
$base = "http://localhost:5052"
$pass = 0; $fail = 0
function Check($name, $cond, $extra) {
  if ($cond) { $script:pass++; Write-Host "  ĐẠT   $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "  LỖI   $name :: $extra" -ForegroundColor Red }
}
$sessions = @{}
function Login($key, $email) {
  $s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $b = [Text.Encoding]::UTF8.GetBytes((@{ email = $email; password = "Demo@2026!" } | ConvertTo-Json -Compress))
  $r = Invoke-WebRequest -Uri "$base/api/auth/login" -Method POST -Headers @{ Origin = "http://localhost:3000" } -Body $b -ContentType "application/json" -WebSession $s -UseBasicParsing
  $csrf = ([Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json).csrfToken
  $sessions[$key] = @{ s = $s; csrf = $csrf }
}
function Api($who, $m, $p, $b) {
  $x = $sessions[$who]
  $h = @{ Origin = "http://localhost:3000"; "X-CSRF-Token" = $x.csrf }
  $a = @{ Uri = "$base$p"; Method = $m; Headers = $h; WebSession = $x.s; UseBasicParsing = $true }
  if ($null -ne $b) { $a.Body = [Text.Encoding]::UTF8.GetBytes(($b | ConvertTo-Json -Compress -Depth 5)); $a.ContentType = "application/json; charset=utf-8" }
  $r = Invoke-WebRequest @a
  $text = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
  if ($text) { return ($text | ConvertFrom-Json) } else { return $null }
}
function Notes($who, $taskId) {
  $d = Api $who GET "/api/notifications?pageSize=100" $null
  return @($d.items | Where-Object { $_.targetId -eq $taskId })
}
function CountKind($list, $kind) { return @($list | Where-Object { $_.kind -eq $kind }).Count }
function Tick() { return (Api "khanh" POST "/api/dev/reminders/tick" @{}).created }

Login "khanh" "namkhanh@cnpm.vn"
Login "mao" "symao@cnpm.vn"
Login "quyen" "huuquyen@cnpm.vn"
$project = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
$mao = "22222222-2222-4222-8222-222222222222"

Write-Host "`nBước 1. Trưởng dự án giao việc cho Sỹ Mao, hạn 3 giờ nữa" -ForegroundColor Cyan
$due = [DateTimeOffset]::UtcNow.AddHours(3)
$task = Api "khanh" POST "/api/projects/$project/tasks" @{
  title = "Kiểm thử thực tế: nhắc việc và thông báo"
  description = "Việc dùng để kiểm tra nhắc việc. Hạn chót 3 giờ sau khi giao. Mong đợi: (1) người được giao nhận thông báo giao việc; (2) nhắc sắp đến hạn đúng 1 lần; (3) bật nhắc 60 phút thì nhận nhắc theo chu kỳ, không gửi trùng; (4) đổi hạn thì có lượt nhắc mới; (5) quá hạn thì cả người phụ trách và người tạo nhận nhắc quá hạn, mỗi ngày 1 lần."
  priority = "high"; assigneeId = $mao; dueAt = $due.ToString("o")
}
Write-Host "  Đã tạo $($task.code), người phụ trách: $($task.assigneeName), hạn: $($due.ToOffset([TimeSpan]::FromHours(7)).ToString('dd/MM/yyyy HH:mm')) giờ VN"
$n = Notes "mao" $task.id
Check "Sỹ Mao nhận 1 thông báo giao việc" ((CountKind $n "taskAssigned") -eq 1) "taskAssigned=$(CountKind $n 'taskAssigned')"
Check "Trưởng dự án không tự nhận thông báo của chính mình" ((Notes "khanh" $task.id).Count -eq 0) "count=$((Notes 'khanh' $task.id).Count)"

Write-Host "`nBước 2. Sỹ Mao tự bật nhắc theo chu kỳ 60 phút" -ForegroundColor Cyan
$rem = Api "mao" PUT "/api/tasks/$($task.id)/reminder" @{ enabled = $true; intervalMinutes = 60; clearStart = $true }
Check "Bật nhắc thành công" ($rem.enabled -eq $true) "enabled=$($rem.enabled)"
Write-Host "  Lần nhắc tới (theo hệ thống): $($rem.nextAt)"

Write-Host "`nBước 3. Bộ quét chạy (giống tiến trình nền mỗi phút)" -ForegroundColor Cyan
$c1 = Tick
$n = Notes "mao" $task.id
Check "Sỹ Mao nhận đúng 1 nhắc sắp đến hạn" ((CountKind $n "taskDueSoon") -eq 1) "taskDueSoon=$(CountKind $n 'taskDueSoon')"
Check "Sỹ Mao nhận đúng 1 nhắc theo chu kỳ" ((CountKind $n "taskReminder") -eq 1) "taskReminder=$(CountKind $n 'taskReminder')"
$dueSoon = $n | Where-Object { $_.kind -eq "taskDueSoon" } | Select-Object -First 1
Write-Host "  Nội dung: $($dueSoon.title) / $($dueSoon.body)"

Write-Host "`nBước 4. Quét lại nhiều lần: không được gửi trùng" -ForegroundColor Cyan
Tick | Out-Null; Tick | Out-Null
$n = Notes "mao" $task.id
Check "Vẫn 1 nhắc sắp đến hạn" ((CountKind $n "taskDueSoon") -eq 1) "taskDueSoon=$(CountKind $n 'taskDueSoon')"
Check "Vẫn 1 nhắc theo chu kỳ" ((CountKind $n "taskReminder") -eq 1) "taskReminder=$(CountKind $n 'taskReminder')"

Write-Host "`nBước 5. Người không liên quan không nhận thông báo" -ForegroundColor Cyan
Check "Hữu Quyền không nhận gì về việc này" ((Notes "quyen" $task.id).Count -eq 0) "count=$((Notes 'quyen' $task.id).Count)"
Check "Trưởng dự án chưa nhận nhắc (chưa quá hạn)" ((Notes "khanh" $task.id).Count -eq 0) "count=$((Notes 'khanh' $task.id).Count)"

Write-Host "`nBước 6. Trưởng dự án lùi hạn thêm 1 giờ: phải có lượt nhắc mới" -ForegroundColor Cyan
$cur = Api "khanh" GET "/api/tasks/$($task.id)" $null
$due2 = $due.AddHours(1)
Api "khanh" PATCH "/api/tasks/$($task.id)" @{ dueAt = $due2.ToString("o"); version = $cur.version } | Out-Null
Tick | Out-Null; Tick | Out-Null
$n = Notes "mao" $task.id
Check "Có thêm đúng 1 nhắc sắp đến hạn theo hạn mới" ((CountKind $n "taskDueSoon") -eq 2) "taskDueSoon=$(CountKind $n 'taskDueSoon')"
Write-Host "  Hạn mới: $($due2.ToOffset([TimeSpan]::FromHours(7)).ToString('dd/MM/yyyy HH:mm')) giờ VN"

Write-Host "`nBước 7. Hộp thông báo và bộ lọc của Sỹ Mao" -ForegroundColor Cyan
$all = Api "mao" GET "/api/notifications?pageSize=5&filter=reminder" $null
Check "Tab Nhắc việc có các nhắc của việc này" (@($all.items | Where-Object { $_.targetId -eq $task.id }).Count -ge 2) "items=$(@($all.items).Count)"
Check "Số chưa đọc lớn hơn 0" ($all.unreadCount -gt 0) "unread=$($all.unreadCount)"
$found = Api "mao" GET "/api/notifications?q=Kiểm thử thực tế&pageSize=20" $null
Check "Tìm theo tên việc ra đúng các thông báo" ($found.total -ge 3) "total=$($found.total)"

Write-Host "`nKẾT QUẢ: $pass đạt, $fail lỗi. Việc: $($task.code) (id $($task.id))" -ForegroundColor $(if ($fail -eq 0) { "Green" } else { "Red" })
