# 中継プログラムを %LOCALAPPDATA%\ShogiHomeEngineRelay に入れ、ログオン時に自動で起動するようにする。
# 管理者権限は要らない。もう一度実行すると、設定と合言葉を残したままプログラムだけを入れ直す。
param(
  [string]$EnginePath,
  [string]$EngineId = "suisho10",
  [string]$EngineName = "水匠10 (G10)",
  [int]$Threads = 0,
  [int]$HashMB = 0
)
$ErrorActionPreference = "Stop"

$root = Join-Path $env:LOCALAPPDATA "ShogiHomeEngineRelay"
$app = Join-Path $root "app"
$config = Join-Path $root "config.json"
$log = Join-Path $root "relay.log"
$source = Split-Path -Parent $PSScriptRoot

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) {
  throw "Node.js がありません。先に winget install OpenJS.NodeJS.LTS を実行し、PowerShell を開き直してください。"
}
if (-not (Test-Path $config) -and -not $EnginePath) {
  throw "-EnginePath でエンジンの実行ファイル (.exe) を指定してください。"
}

& (Join-Path $PSScriptRoot "stop.ps1")

New-Item -ItemType Directory -Force $app | Out-Null
foreach ($file in "relay.mjs", "server.mjs", "engine.mjs", "config.mjs", "package.json", "package-lock.json", ".npmrc") {
  Copy-Item -Force (Join-Path $source $file) $app
}
Push-Location $app
try {
  & npm.cmd ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm ci に失敗しました。" }
} finally {
  Pop-Location
}

$relay = Join-Path $app "relay.mjs"
if (Test-Path $config) {
  Write-Host "既存の設定ファイルを使います: $config"
} else {
  $initArgs = @($relay, "init", "--config", $config, "--engine", $EnginePath, "--id", $EngineId, "--name", $EngineName)
  if ($Threads -gt 0) { $initArgs += @("--threads", "$Threads") }
  if ($HashMB -gt 0) { $initArgs += @("--hash", "$HashMB") }
  & $node @initArgs
  if ($LASTEXITCODE -ne 0) { throw "設定ファイルを作れませんでした。" }
}
Write-Host "エンジンの起動を確かめています..."
& $node $relay check --config $config
if ($LASTEXITCODE -ne 0) { throw "エンジンを起動できませんでした。設定ファイルを確認してください: $config" }

# conhost.exe --headless を挟むと、コンソールの窓を出さずに動かせる。
$action = New-ScheduledTaskAction -Execute "conhost.exe" -WorkingDirectory $app `
  -Argument "--headless `"$node`" `"$relay`" start --config `"$config`" --log `"$log`""
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -Force -TaskName "ShogiHomeEngineRelay" -Action $action -Trigger $trigger `
  -Principal $principal -Settings $settings | Out-Null

& (Join-Path $PSScriptRoot "start.ps1")
