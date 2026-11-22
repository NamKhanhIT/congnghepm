<#
.SYNOPSIS
    Dừng QuanLyDuAn.Api đang chạy trước khi build
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\stop-api.ps1
#>
[CmdletBinding()]
param(
    # Đường dẫn exe cần dừng (trống = dừng tất cả)
    [string]$ExePath = ''
)

$ErrorActionPreference = 'SilentlyContinue'

$processes = Get-Process -Name 'QuanLyDuAn.Api' -ErrorAction SilentlyContinue
if (-not $processes) {
    Write-Verbose 'Khong co tien trinh QuanLyDuAn.Api nao dang chay.'
    return
}

$stopped = 0
foreach ($process in $processes) {
    # Chỉ dừng đúng tiến trình
    if ($ExePath) {
        try {
            if ($process.Path -ne $ExePath) { continue }
        } catch {
            continue
        }
    }
    try {
        Stop-Process -Id $process.Id -Force -ErrorAction Stop
        $stopped++
    } catch {
        Write-Verbose "Khong dung duoc tien trinh $($process.Id)."
    }
}

if ($stopped -gt 0) {
    # Chờ giải phóng file
    Start-Sleep -Milliseconds 500
    Write-Verbose "Da dung $stopped tien trinh QuanLyDuAn.Api."
}
