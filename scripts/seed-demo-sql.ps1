<#
.SYNOPSIS
    Nạp dữ liệu mẫu (demo) vào cơ sở dữ liệu PostgreSQL của dự án.

.DESCRIPTION
    Gọi psql để chạy database/003_seed_demo.sql. Script tự dò đường dẫn psql,
    đọc mật khẩu từ user-secrets của backend (không hard-code), và bỏ qua
    tệp pgpass.conf để tránh nó ghi đè mật khẩu đúng.

    Sau khi nạp xong, đăng nhập được bằng 3 tài khoản:
      namkhanh@cnpm.vn  - Nguyễn Nam Khánh  - trưởng dự án
      symao@cnpm.vn    - Nguyễn Sỹ Mao    - thành viên
      huuquyen@cnpm.vn - Nguyễn Hữu Quyền - thành viên
    Mật khẩu chung: Demo@2026!

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\seed-demo-sql.ps1
#>
[CmdletBinding()]
param(
    [string]$Database = 'quanlyduan_dev',
    [string]$Host_ = '127.0.0.1',
    [int]$Port = 5432,
    [string]$User = 'qlda_app',
    [switch]$SkipConnectionCheck
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$sqlFile = Join-Path $root 'database\003_seed_demo.sql'
if (-not (Test-Path $sqlFile)) { throw "Không tìm thấy file seed: $sqlFile" }

# --- Tìm psql ---
$psqlExe = $null
$cmd = Get-Command psql -ErrorAction SilentlyContinue | Select-Object -First 1
if ($cmd) { $psqlExe = $cmd.Source }
if (-not $psqlExe) {
    $candidate = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1
    if ($candidate) { $psqlExe = $candidate.FullName }
}
if (-not $psqlExe) { throw 'Không tìm thấy psql.exe. Cài PostgreSQL hoặc thêm vào PATH.' }

# --- Lấy mật khẩu từ user-secrets của backend ---
$secret = & dotnet user-secrets list --project (Join-Path $root 'backend\QuanLyDuAn.Api.csproj') 2>$null |
    Where-Object { $_ -like 'ConnectionStrings:Default*' } |
    Select-Object -First 1
if (-not $secret) { throw 'Không đọc được ConnectionStrings:Default từ user-secrets. Chạy trong thư mục backend trước.' }

$conn = ($secret -split '=', 2)[1]
$password = ($conn -split ';' | Where-Object { $_ -like 'Password=*' } | Select-Object -First 1) -replace '^Password=', ''
if (-not $password) { throw 'Không tìm thấy Password trong chuỗi kết nối.' }

# --- Chạy psql ---
# PGPASSWORDFILE=NUL để pgpass.conf không ghi đè mật khẩu đúng.
$env:PGPASSWORD = $password
$env:PGPASSWORDFILE = 'NUL'

Write-Host "==> Nap du lieu mau vao $Database tren ${Host_}:$Port bang tai khoan $User" -ForegroundColor Cyan

if (-not $SkipConnectionCheck) {
    & $psqlExe -h $Host_ -p $Port -U $User -d $Database -w -tAc 'select 1' | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Khong ket noi duoc PostgreSQL. Kiem tra mat khau cho tai khoan '$User'."
    }
}

& $psqlExe -h $Host_ -p $Port -U $User -d $Database -w -v ON_ERROR_STOP=1 -f $sqlFile
if ($LASTEXITCODE -ne 0) { throw 'Nap du lieu that bai.' }

Write-Host ""
Write-Host "==> Seed xong. Dang nhap voi 3 tai khoan sau (mat khau chung: Demo@2026!):" -ForegroundColor Green
Write-Host "    namkhanh@cnpm.vn  - Nguyen Nam Khanh  - truong du an"
Write-Host "    symao@cnpm.vn    - Nguyen Sy Mao    - thanh vien"
Write-Host "    huuquyen@cnpm.vn - Nguyen Huu Quyen - thanh vien"
Write-Host "    admin@cnpm.vn    - Quan tri he thong - can chay database/004_admin.sql (bang superuser) truoc"
