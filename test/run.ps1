# Selbsttest der App. Start: powershell -File test\run.ps1
# 1. Statische Prüfung: jeder importierte Name wird vom genannten Modul exportiert, jedes Modul steht in der Import-Map (index.html).
# 2. Laufzeit: startet den lokalen Server, öffnet index.html?test in Edge (headless, leeres Profil) und liest das Ergebnis von js/tests.js.
# Rückgabewert 0 = alles bestanden, 1 = Fehler.
param([int]$Port = 8131)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$fail = @()

# ---------- 1. Statische Prüfung ----------
$files = @{}
Get-ChildItem "$root\js\*.js" | ForEach-Object { $files[$_.BaseName] = $_.FullName }
$exports = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
foreach ($m in $files.Keys) {
  $names = New-Object System.Collections.Generic.HashSet[string]([StringComparer]::Ordinal)
  foreach ($line in ([IO.File]::ReadAllText($files[$m], [Text.Encoding]::UTF8) -split "`n")) {
    $mm = [regex]::Match($line, '^export\s+(?:async\s+)?(?:function\*?|class)\s+([\w$]+)')
    if ($mm.Success) { [void]$names.Add($mm.Groups[1].Value); continue }
    $mm = [regex]::Match($line, '^export\s+(?:let|const|var)\s+(.*)$')
    if (-not $mm.Success) { continue }
    $s = $mm.Groups[1].Value; $depth = 0; $start = 0; $parts = @()
    for ($k = 0; $k -lt $s.Length; $k++) {
      $ch = $s[$k]
      if ('([{'.Contains($ch)) { $depth++ } elseif (')]}'.Contains($ch)) { $depth-- }
      elseif ($ch -eq ',' -and $depth -eq 0) { $parts += $s.Substring($start, $k - $start); $start = $k + 1 }
      elseif ($ch -eq '"' -or $ch -eq "'" -or $ch -eq '`') { $q = $ch; $k++; while ($k -lt $s.Length -and $s[$k] -ne $q) { if ($s[$k] -eq '\') { $k++ }; $k++ } }
      elseif ($ch -eq ';' -and $depth -eq 0) { break }
    }
    $parts += $s.Substring($start)
    foreach ($p in $parts) { $nm = [regex]::Match($p.Trim(), '^([\w$]+)\s*(=|$)'); if ($nm.Success) { [void]$names.Add($nm.Groups[1].Value) } }
  }
  $exports[$m] = $names
}
$index = [IO.File]::ReadAllText("$root\index.html", [Text.Encoding]::UTF8)
$listed = [regex]::Match($index, 'const MODULES = \[([^\]]*)\]').Groups[1].Value -split ',' | ForEach-Object { $_.Trim().Trim('"') } | Where-Object { $_ }
foreach ($m in $files.Keys) {
  if ($m -notin @("tests", "voice-corpus") -and $listed -notcontains $m) { $fail += "index.html: Modul '$m' fehlt in MODULES" }
  $src = [IO.File]::ReadAllText($files[$m], [Text.Encoding]::UTF8)
  foreach ($x in [regex]::Matches($src, '(?<![\w.$])import\s*\{([^}]*)\}\s*from\s*"([\w-]+)"')) {
    $from = $x.Groups[2].Value
    if (-not $exports.ContainsKey($from)) { $fail += "${m}: importiert aus unbekanntem Modul '$from'"; continue }
    foreach ($n in ($x.Groups[1].Value -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
      if (-not $exports[$from].Contains($n)) { $fail += "${m}: '$n' wird von '$from' nicht exportiert" }
    }
  }
  foreach ($x in [regex]::Matches($src, '(?m)^[^\n]*;[ \t]*import\b[^\n]*$')) { $fail += "${m}: import steht nicht am Zeilenanfang: $($x.Value.Trim())" }
  foreach ($x in [regex]::Matches($src, '(?<![\w.$])import\s*"([\w-]+)"')) { if (-not $exports.ContainsKey($x.Groups[1].Value)) { $fail += "${m}: import `"$($x.Groups[1].Value)`" unbekannt" } }
}
# CSS-Dateien: Kommentare dürfen nicht vorzeitig enden (ein */ im Text verschluckt sonst die folgenden Regeln); nach den Kommentaren muss ein Selektor mit { folgen
foreach ($cf in Get-ChildItem "$root\*.css") {
  $raw = [IO.File]::ReadAllText($cf.FullName, [Text.Encoding]::UTF8)
  $plain = [regex]::Replace($raw, '/\*[\s\S]*?\*/', '')
  if ($plain -match '^\s*[^{}]*\*/') { $fail += "$($cf.Name): ein Kommentar endet zu früh" }
  $open = ([regex]::Matches($plain, '\{')).Count; $close = ([regex]::Matches($plain, '\}')).Count
  if ($open -ne $close) { $fail += "$($cf.Name): geschweifte Klammern passen nicht ($open auf, $close zu)" }
  if ($cf.Name -eq "style.css" -and $plain.TrimStart() -notmatch '^:root\s*\{') { $fail += "style.css: beginnt nicht mit :root (Kommentar zu früh beendet?)" }
}
# CSS-Variablen: jede ohne Ersatzwert benutzte Variable muss definiert sein (im CSS oder per JS, z. B. style="--c:…" oder setProperty)
$cssText = (Get-ChildItem "$root\*.css" | ForEach-Object { [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8) }) -join "`n"
$jsText = (Get-ChildItem "$root\js\*.js" | ForEach-Object { [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8) }) -join "`n"
$defined = New-Object System.Collections.Generic.HashSet[string]
foreach ($x in [regex]::Matches($cssText + "`n" + $jsText, '(--[\w-]+)\s*:')) { [void]$defined.Add($x.Groups[1].Value) }
foreach ($x in [regex]::Matches($jsText, 'setProperty\(\s*[`"'']((--[\w-]+?))(\$\{|[`"''])')) { [void]$defined.Add($x.Groups[1].Value) }
foreach ($x in [regex]::Matches($jsText, '--cal(fg)?-\$\{')) { [void]$defined.Add("--cal-*") }
$used = [regex]::Matches($cssText, 'var\(\s*(--[\w-]+)\s*\)') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
foreach ($v in $used) { if (-not $defined.Contains($v) -and -not ($v -like "--cal-*" -or $v -like "--calfg-*")) { $fail += "CSS: var($v) wird benutzt, aber nirgends definiert" } }
# Verwendete, aber nicht importierte Namen: jeder Export eines Moduls, der in einer anderen Datei als freier Name vorkommt, dort aber weder importiert noch selbst deklariert ist
foreach ($m in $files.Keys) {
  $src = [IO.File]::ReadAllText($files[$m], [Text.Encoding]::UTF8)
  $code = [regex]::Replace([regex]::Replace($src, '/\*[\s\S]*?\*/', ''), '(?m)//[^\n]*$', '')
  $code = [regex]::Replace($code, '"(?:[^"\\\n]|\\.)*"|''(?:[^''\\\n]|\\.)*''', '""') # Zeichenketten leeren; `…`-Vorlagen bleiben (dort stehen ${…}-Ausdrücke)
  $imported = New-Object System.Collections.Generic.HashSet[string]
  foreach ($x in [regex]::Matches($code, '(?ms)import\s*\{([^}]*)\}')) { foreach ($n in ($x.Groups[1].Value -split ',')) { [void]$imported.Add($n.Trim()) } }
  foreach ($from in $exports.Keys) {
    if ($from -eq $m) { continue }
    foreach ($n in $exports[$from]) {
      if ($n.Length -lt 5 -or $imported.Contains($n)) { continue }
      $e = [regex]::Escape($n)
      $used = [regex]::IsMatch($code, '(?<![\w.$@#-])' + $e + '(?![\w$:-])\s*[\(\.\[,;)\]\s=?]')
      $declared = [regex]::IsMatch($code, '(?<![\w.$])(?:const|let|var|function|class)\s+' + $e + '\b') -or [regex]::IsMatch($code, '[(,]\s*' + $e + '\s*[,)]\s*=>|\b' + $e + '\s*=>')
      if ($used -and -not $declared) {
        $fail += "${m}: benutzt '$n' (aus '$from'), importiert es aber nicht"
      }

    }
  }
}
if ($fail) { "Statische Prüfung: FEHLER"; $fail | ForEach-Object { "  $_" } } else { "Statische Prüfung: ok ($($files.Count) Module)" }

# ---------- 2. Laufzeit ----------
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1 # Edge, sonst Chrome (gleiche Schalter)
if (-not $edge) { "Weder Edge noch Chrome gefunden: Laufzeittest übersprungen"; exit 1 }
$profileDir = Join-Path $env:TEMP ("kalender-test-" + [guid]::NewGuid().ToString("N"))
$server = Start-Process powershell -ArgumentList @("-NoProfile", "-File", "$root\serve.ps1", "-Port", $Port) -PassThru -WindowStyle Hidden
try {
  Start-Sleep -Seconds 2
  # Zwei Durchläufe gleichzeitig: schmal (alles außer der Desktop-Ansicht) und breit (js/desktop.js)
  $runs = @(@{ name = "schmal"; size = "480,900"; query = "test" }, @{ name = "breit"; size = "1500,950"; query = "test=desktop" })
  foreach ($r in $runs) { $r.file = Join-Path $env:TEMP ("kalender-test-" + [guid]::NewGuid().ToString("N") + ".html"); $r.done = $false }
  # Chrome bleibt im Headless-Betrieb gelegentlich stehen (nicht die App): nach 40 s beenden und neu versuchen, höchstens dreimal
  foreach ($try in 1..3) {
    $open = @($runs | Where-Object { -not $_.done }); if (-not $open) { break }
    foreach ($r in $open) {
      $r.proc = Start-Process -FilePath $edge -ArgumentList @("--headless=new", "--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion", "--user-data-dir=$profileDir-$($r.name)-$try", "--window-size=$($r.size)", "--virtual-time-budget=90000", "--dump-dom", "http://localhost:$Port/index.html?$($r.query)") -RedirectStandardOutput $r.file -RedirectStandardError "$($r.file).err" -PassThru -NoNewWindow
      $null = $r.proc.Handle
    }
    $end = (Get-Date).AddSeconds(40)
    foreach ($r in $open) {
      if ($r.proc.WaitForExit([Math]::Max(1, [int]($end - (Get-Date)).TotalMilliseconds))) { $r.done = $true; continue }
      "Browser ($($r.name)) nach 40 s ohne Ergebnis (Versuch $try von 3)"
      Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(chrome|msedge)\.exe$' -and $_.CommandLine -like "*$(Split-Path $profileDir -Leaf)-$($r.name)-$try*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Milliseconds 500
    }
  }
  foreach ($r in $runs) {
    $dom = ""; foreach ($i in 1..40) { try { $dom = [IO.File]::ReadAllText($r.file, [Text.Encoding]::UTF8); break } catch { Start-Sleep -Milliseconds 250 } } # Chrome gibt die Datei erst kurz nach dem Beenden frei
    Remove-Item $r.file, "$($r.file).err" -ErrorAction SilentlyContinue
    $m = [regex]::Match($dom, '<pre id="test-result" data-status="(\w+)"[^>]*>([\s\S]*?)</pre>')
    "`nLaufzeit, $($r.name):"
    if (-not $m.Success) { "kein Ergebnis (App lädt nicht oder der Test hängt)"; $fail += "kein Laufzeitergebnis ($($r.name))" }
    else {
      [System.Net.WebUtility]::HtmlDecode($m.Groups[2].Value)
      if ($m.Groups[1].Value -ne "PASS") { $fail += "Laufzeittest ($($r.name))" }
    }
  }
} finally {
  Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match "serve.ps1.*$Port" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Remove-Item "$profileDir-*" -Recurse -Force -ErrorAction SilentlyContinue
}
if ($fail) { "`nERGEBNIS: FEHLER"; exit 1 } else { "`nERGEBNIS: alles bestanden"; exit 0 }
