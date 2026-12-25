# 中継プログラムと、そこから起動したエンジンを止める。次のログオンではまた自動で起動する。
$ErrorActionPreference = "Stop"

$relay = Join-Path $env:LOCALAPPDATA "ShogiHomeEngineRelay\app\relay.mjs"
$processes = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($relay) })
foreach ($process in $processes) {
  & taskkill.exe /PID $process.ProcessId /T /F | Out-Null
}
if ($processes.Count -gt 0) {
  Write-Host "中継プログラムを止めました。"
}
$global:LASTEXITCODE = 0
