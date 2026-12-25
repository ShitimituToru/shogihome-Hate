# 中継プログラムを起動し、待ち受けが始まるのを確かめる。
$ErrorActionPreference = "Stop"

$root = Join-Path $env:LOCALAPPDATA "ShogiHomeEngineRelay"
$port = (Get-Content -Raw -Encoding UTF8 (Join-Path $root "config.json") | ConvertFrom-Json).port
if (-not $port) { $port = 8765 }

Start-ScheduledTask -TaskName "ShogiHomeEngineRelay"
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect("127.0.0.1", $port)
    Write-Host "中継プログラムが動いています (127.0.0.1:$port)。"
    return
  } catch {
    # まだ起動していない。
  } finally {
    $client.Dispose()
  }
}
throw "中継プログラムが起動しませんでした。ログを確認してください: $(Join-Path $root 'relay.log')"
