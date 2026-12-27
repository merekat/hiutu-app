# Minimaler lokaler Dev-Server (nur für die Entwicklung). Start: powershell -File serve.ps1 [-Port 8080] [-Live]
# -Live: offene Tabs laden neu, sobald jemand http://localhost:<Port>/__reload aufruft (und nach einem Neustart des Servers)
param([int]$Port = 8080, [switch]$Live)
$root = $PSScriptRoot
$types = @{ ".html"="text/html; charset=utf-8"; ".css"="text/css; charset=utf-8"; ".js"="text/javascript; charset=utf-8";
            ".json"="application/json"; ".svg"="image/svg+xml"; ".png"="image/png"; ".ico"="image/x-icon" }
$stamp = [DateTime]::Now.Ticks
# Fragt jede Sekunde nach dem Stempel (nur im sichtbaren Tab); wartet mit dem Neuladen, solange in einem Feld Text steht und getippt wird. Nur ASCII: PowerShell 5 liest die Datei sonst falsch
$liveJs = @'
<script>(() => {
  let first = null, busy = false;
  const tick = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const s = await (await fetch("/__stamp", { cache: "no-store" })).text(), a = document.activeElement;
      if (first === null) first = s;
      else if (s !== first && !(a && a.matches("input, textarea") && a.value.trim())) location.reload();
    } catch {}
    busy = false;
  };
  tick(); setInterval(tick, 1000); document.addEventListener("visibilitychange", tick);
})();</script>
'@
$l = [System.Net.HttpListener]::new()
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "Kalender laeuft auf http://localhost:$Port/  (Strg+C zum Beenden)"
try {
  while ($l.IsListening) {
    $ctx = $l.GetContext()
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart("/"))
    if ($rel -eq "") { $rel = "index.html" }
    $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($Live -and ($rel -eq "__stamp" -or $rel -eq "__reload")) {
      if ($rel -eq "__reload") { $stamp = [DateTime]::Now.Ticks }
      $bytes = [Text.Encoding]::ASCII.GetBytes("$stamp")
      $ctx.Response.ContentType = "text/plain"
      $ctx.Response.Headers.Add("Cache-Control", "no-store")
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } elseif ($path.StartsWith($root) -and (Test-Path $path -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($path)
      $ext = [IO.Path]::GetExtension($path).ToLower()
      if ($Live -and $ext -eq ".html") { $bytes += [Text.Encoding]::ASCII.GetBytes($liveJs) }
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { "application/octet-stream" }
      $ctx.Response.Headers.Add("Cache-Control", "no-store")
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
    $ctx.Response.Close()
  }
} finally { $l.Stop() }
