// Baut www/ für die Android-Hülle (Capacitor): kopiert die Web-App unverändert hinein.
// Phase 1 (PLAN.md): Startseite der Hülle ist der Alarm-Test (alarmtest.html), die App selbst liegt daneben als app.html.
// Aufruf: npm run sync (baut www/ und überträgt es nach android/)
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), out = path.join(root, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const copy = (from, to = from) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
["js", "icons", "style.css", "design.css", "manifest.json", "sw.js"].forEach(f => copy(f));
copy("index.html", "app.html");
copy("alarmtest.html", "index.html");
console.log("www/ gebaut");
