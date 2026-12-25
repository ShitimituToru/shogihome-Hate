# 中継プログラム、設定 (合言葉を含む)、ログ、自動起動を全て削除する。エンジン本体には触らない。
$ErrorActionPreference = "Stop"

& (Join-Path $PSScriptRoot "stop.ps1")
if (Get-ScheduledTask -TaskName "ShogiHomeEngineRelay" -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName "ShogiHomeEngineRelay" -Confirm:$false
}
$root = Join-Path $env:LOCALAPPDATA "ShogiHomeEngineRelay"
if (Test-Path $root) {
  Remove-Item -Recurse -Force $root
}
Write-Host "削除しました。Tailscale の公開を止めるには tailscale serve --https=443 off を実行してください。"
