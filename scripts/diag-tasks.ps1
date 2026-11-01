$ErrorActionPreference = "Stop"
$base = "http://localhost:5052"
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$script:csrf = $null
function Api($method, $path, $body, $useCsrf = $true) {
  $h = @{ "Origin" = "http://localhost:3000" }
  if ($useCsrf -and $script:csrf) { $h["X-CSRF-Token"] = $script:csrf }
  $p = @{ Uri = "$base$path"; Method = $method; WebSession = $script:session; Headers = $h; ErrorAction = "Stop" }
  if ($null -ne $body) {
    $p["Body"] = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress))
    $p["ContentType"] = "application/json; charset=utf-8"
  }
  try { return Invoke-WebRequest @p -UseBasicParsing } catch { return $_.Exception.Response }
}
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$email = "diag_$stamp@example.com"
$r = Api "POST" "/api/auth/register" @{ email=$email; fullName="Diag"; password="Str0ng!Passw0rd" } $false
$r = Api "POST" "/api/auth/login" @{ email=$email; password="Str0ng!Passw0rd" } $false
$script:csrf = ($r.Content | ConvertFrom-Json).csrfToken
$ws = (Api "POST" "/api/workspaces" @{ name="Diag WS" }).Content | ConvertFrom-Json
$wsId = $ws.id
$proj = (Api "POST" "/api/workspaces/$wsId/projects" @{ code="DIAGPRJ"; name="Diag"; description="" }).Content | ConvertFrom-Json
$projId = $proj.id

$taskIds = @()
1..5 | ForEach-Object {
  $r = Api "POST" "/api/projects/$projId/tasks" @{ title="Task $_"; description="d"; priority="medium" }
  Write-Host "create status=$($r.StatusCode) body=$($r.Content)"
  if ($r.StatusCode -eq 200) { $t = $r.Content | ConvertFrom-Json; $taskIds += $t.id }
}
Write-Host "taskIds count = $($taskIds.Count)"
$taskIds | ForEach-Object { Write-Host "  id=[$_] type=$($_.GetType().Name)" }
for ($i = 0; $i -lt $taskIds.Count; $i++) {
  $r = Api "GET" "/api/tasks/$($taskIds[$i])"
  Write-Host "GET task[$i] -> $($r.StatusCode)"
}
