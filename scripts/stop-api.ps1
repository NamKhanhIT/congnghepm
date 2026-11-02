<#
.SYNOPSIS
    Dừng tiến trình QuanLyDuAn.Api đang chạy để giải phóng file .exe bị khoá.

.DESCRIPTION
    Khi `dotnet build` hoặc `dotnet run` chạy trong khi bản build trước còn đang
    chạy nền, Windows khoá file `QuanLyDuAn.Api.exe` và build thất bại với
    MSB3027 / MSB3021. Script này dừng đúng tiến trình đang giữ file đó
    (đối chiếu theo đường dẫn đầy đủ nên không đụng tới tiến trình khác),
    rồi chờ một chút cho hệ điều hành giải phóng khoá.

    Script được build của backend gọi tự động qua MSBuild target
    `StopStaleApiProcess`, và cũng có thể chạy tay:

        powershell -ExecutionPolicy Bypass -File .\scripts\stop-api.ps1
#>
[CmdletBinding()]
param(
    # Đường dẫn tới file .exe cần dừng. Bỏ trống để dừng mọi QuanLyDuAn.Api.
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
    # Chỉ dừng tiến trình giữ đúng file đang bị khoá.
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
    # Chờ hệ điều hành thu hồi khoá file trước khi build tiếp.
    Start-Sleep -Milliseconds 500
    Write-Verbose "Da dung $stopped tien trinh QuanLyDuAn.Api."
}
