# CI 用。最小限の USI エンジンの exe を作り、導入から削除までを通して確かめる。
# この PC に導入済みの設定を壊さないよう、既にある場合は何もせずに失敗する。
$ErrorActionPreference = "Stop"

$root = Join-Path $env:LOCALAPPDATA "ShogiHomeEngineRelay"
if (Test-Path $root) { throw "既に導入されています: $root" }

$dir = Join-Path ([System.IO.Path]::GetTempPath()) "engine relay test"
New-Item -ItemType Directory -Force $dir | Out-Null
$engine = Join-Path $dir "test engine.exe"
Add-Type -OutputType ConsoleApplication -OutputAssembly $engine -TypeDefinition @"
using System;
public static class Program {
  public static void Main() {
    string line;
    while ((line = Console.ReadLine()) != null) {
      if (line == "usi") {
        Console.WriteLine("id name TestEngine");
        Console.WriteLine("option name Threads type spin default 1 min 1 max 64");
        Console.WriteLine("usiok");
      } else if (line == "isready") {
        Console.WriteLine("readyok");
      } else if (line == "quit") {
        return;
      }
    }
  }
}
"@

function Test-Port {
  $client = New-Object System.Net.Sockets.TcpClient
  try { $client.Connect("127.0.0.1", 8765); return $true } catch { return $false } finally { $client.Dispose() }
}

& (Join-Path $PSScriptRoot "install.ps1") -EnginePath $engine -Threads 2
$config = Get-Content -Raw -Encoding UTF8 (Join-Path $root "config.json") | ConvertFrom-Json
if ($config.engines[0].name -ne "水匠10 (G10)") { throw "表示名が化けています: $($config.engines[0].name)" }
if ($config.engines[0].options.Threads -ne 2) { throw "スレッド数が設定されていません" }

# 自動起動で動いている中継プログラムにつなぎ、エンジンが応答することを確かめる。
$client = Join-Path $root "app\test-client.mjs"
@"
import fs from "node:fs";
import { WebSocket } from "ws";
const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ws = new WebSocket("ws://127.0.0.1:8765/engine", { origin: config.allowedOrigins[0] });
const send = (message) => ws.send(JSON.stringify(message));
ws.on("open", () => send({ type: "auth", token: config.token }));
ws.on("close", (code) => { console.log("closed", code); process.exit(1); });
ws.on("message", (data) => {
  const message = JSON.parse(data);
  console.log(message);
  if (message.type === "ready") send({ type: "launch", engine: "suisho10" });
  if (message.type === "launched") send({ type: "usi", line: "usi" });
  if (message.line === "usiok") process.exit(0);
});
setTimeout(() => process.exit(2), 10000);
"@ | Set-Content -Encoding ASCII $client
& node.exe $client (Join-Path $root "config.json")
if ($LASTEXITCODE -ne 0) { throw "中継プログラムを通してエンジンを使えません" }

# 入れ直しても合言葉は変わらない。
& (Join-Path $PSScriptRoot "install.ps1")
$again = Get-Content -Raw -Encoding UTF8 (Join-Path $root "config.json") | ConvertFrom-Json
if ($again.token -ne $config.token) { throw "合言葉が変わりました" }

& (Join-Path $PSScriptRoot "stop.ps1")
if (Test-Port) { throw "停止していません" }
& (Join-Path $PSScriptRoot "start.ps1")
& (Join-Path $PSScriptRoot "uninstall.ps1")
if (Test-Port) { throw "削除した後も動いています" }
if (Test-Path $root) { throw "フォルダが残っています" }
if (Get-ScheduledTask -TaskName "ShogiHomeEngineRelay" -ErrorAction SilentlyContinue) { throw "自動起動が残っています" }
Write-Host "OK"
exit 0
