// Baut www/ für die Android-Hülle (Capacitor): kopiert die Web-App unverändert hinein.
// Startseite der Hülle ist die App; der Alarm-Test aus Phase 1 liegt daneben als alarmtest.html.
// Aufruf: npm run sync (baut www/ und überträgt es nach android/)
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), out = path.join(root, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const copy = (from, to = from) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
["js", "icons", "style.css", "design.css", "desktop.css", "manifest.json", "sw.js"].forEach(f => copy(f));
copy("index.html");
copy("alarmtest.html");
console.log("www/ gebaut");
