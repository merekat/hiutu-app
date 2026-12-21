# Touch-Ziehen mit echter Eingabe nachstellen (Edge headless über DevTools, Handy-Emulation). Start: powershell -File test\touch.ps1 [-Hash agenda|plan] [-Sel <Selektor>] [-HoldMs 600] [-Dy 90]
# Zeigt, ob der Chip gezogen wird, und die Ereignisfolge. Ersetzt keinen Test auf dem echten Handy (dort kommen z. B. contextmenu und Systemgesten dazu).
param([string]$Hash = "agenda", [string]$Sel = ".a-card[data-ev]:not(.is-task)", [int]$HoldMs = 500, [int]$Dy = 90, [int]$Dx = 0, [int]$Port = 8161, [int]$Debug = 9334)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$server = Start-Process powershell -ArgumentList @("-NoProfile", "-File", "$root\serve.ps1", "-Port", $Port) -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$prof = Join-Path $env:TEMP ("touch-" + [guid]::NewGuid().ToString("N"))
$proc = Start-Process -FilePath $edge -ArgumentList @("--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=$prof", "--remote-debugging-port=$Debug", "--remote-allow-origins=*", "about:blank") -PassThru
try {
  Start-Sleep -Seconds 3
  $targets = Invoke-RestMethod "http://127.0.0.1:$Debug/json"
  $page = $targets | Where-Object { $_.type -eq "page" } | Select-Object -First 1
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
  $script:id = 0
  function Recv {
    $buf = New-Object byte[] 262144; $sb = New-Object Text.StringBuilder
    do { $seg = New-Object ArraySegment[byte] (,$buf); $r = $ws.ReceiveAsync($seg, [Threading.CancellationToken]::None).Result; [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $r.Count)) } until ($r.EndOfMessage)
    return $sb.ToString() | ConvertFrom-Json
  }
  function Call($method, $params = @{}) {
    $script:id++; $my = $script:id
    $json = @{ id = $my; method = $method; params = $params } | ConvertTo-Json -Depth 12 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json); $seg = New-Object ArraySegment[byte] (,$bytes)
    $ws.SendAsync($seg, [Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait()
    while ($true) { $m = Recv; if ($m.id -eq $my) { return $m.result } }
  }
  function Js($expr) { $r = Call "Runtime.evaluate" @{ expression = $expr; returnByValue = $true; awaitPromise = $true }; return $r.result.value }
  function Touch($type, $x, $y) { $pts = @(); if ($type -ne "touchEnd") { $pts = @(@{ x = $x; y = $y; id = 1 }) }; [void](Call "Input.dispatchTouchEvent" @{ type = $type; touchPoints = $pts }) }
  [void](Call "Page.enable")
  [void](Call "Emulation.setDeviceMetricsOverride" @{ width = 412; height = 800; deviceScaleFactor = 2; mobile = $true })
  [void](Call "Emulation.setTouchEmulationEnabled" @{ enabled = $true; maxTouchPoints = 5 })
  [void](Call "Page.navigate" @{ url = "http://localhost:$Port/index.html#$Hash" })
  Start-Sleep -Seconds 3
  [void](Js @"
window.__log = []; const t0 = performance.now();
['pointerdown','pointermove','pointerup','pointercancel','contextmenu','dragstart','touchstart','touchend','touchcancel'].forEach(n => document.addEventListener(n, e => window.__log.push(Math.round(performance.now()-t0) + ' ' + n + (n==='pointermove'||n==='touchmove'? '' : ' ' + (e.pointerType||'')) ), true));
document.addEventListener('touchmove', e => window.__log.push(Math.round(performance.now()-t0) + ' touchmove cancelable=' + e.cancelable), { capture: true, passive: true });
window.addEventListener('error', e => window.__log.push('ERROR ' + e.message));
true
"@)
  $rect = Js "(() => { const el = document.querySelector('$Sel'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2), n: el.textContent.trim().slice(0,30) }; })()"
  if (-not $rect) { "Element nicht gefunden: $Sel"; return }
  "Ziel: $($rect.n) bei $($rect.x),$($rect.y)"
  Touch "touchStart" $rect.x $rect.y
  Start-Sleep -Milliseconds $HoldMs
  $steps = 9
  for ($i = 1; $i -le $steps; $i++) { Touch "touchMove" ($rect.x + [int]($Dx * $i / $steps)) ($rect.y + [int]($Dy * $i / $steps)); Start-Sleep -Milliseconds 40 }
  $mid = Js "({ ghost: !!document.querySelector('.g-ghost, .a-ghost'), dnd: document.body.classList.contains('is-dnd'), tip: document.querySelector('.g-tip')?.textContent || null, gstyle: (document.querySelector('.g-ghost, .a-ghost')||{}).style?.transform || null })"
  "Während des Ziehens: " + ($mid | ConvertTo-Json -Compress)
  Touch "touchEnd" 0 0
  Start-Sleep -Milliseconds 600
  $end = Js "({ ghost: !!document.querySelector('.g-ghost, .a-ghost'), dnd: document.body.classList.contains('is-dnd'), toast: document.querySelector('.undo')?.textContent || null })"
  "Nach dem Loslassen: " + ($end | ConvertTo-Json -Compress)
  "--- Ereignisse ---"
  (Js "window.__log.join('\n')")
} finally {
  try { $proc.Kill() } catch {}
  Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match "serve.ps1.*$Port" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($prof) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
  Remove-Item $prof -Recurse -Force -ErrorAction SilentlyContinue
}
