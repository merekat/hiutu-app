// Symbole der Android-Meldungen. In einer Gruppe färbt Android alle Untermeldungen schwarz, wenn keine das Symbol der Sammelmeldung trägt; verglichen wird nur die
// Resource-ID, nicht die Stufe (level) darin. Darum:
// ic_notif.xml: gemeinsame Datei mit einer Stufe je gängigem Icon (0 = Hiutu-Logo, 1 = Sonne, 2 = Mond, ab 3 FA aus fa-icons.js und COMMON). Jede Meldung daraus passt zur Gruppe,
//   auch nachdem andere weggewischt sind. Nicht alle 1425 Icons: Das erste Laden dauerte 0,2 s (gemessen 2026-12-25) und hielte die Benachrichtigungsleiste auf.
// Übrige Icons zeichnet TaskAlarms.java selbst (smallIcon). Besteht eine Gruppe nur aus solchen, sind ihre Meldungen schwarz; je eine eigene Datei hätte die App um 0,8 MB vergrößert.
// hash = Java-hashCode des SVG-Pfads (hex): So findet TaskAlarms.java das Icon über den Pfad, den notify.js ohnehin mitschickt (Stufe als Zahl ic_l_{hash}).
// Wählt jemand oft ein seltenes Icon: Namen in COMMON ergänzen. Aufruf: npm run sync. Ziel android/app/src/main/res-icons (nicht im Repo, wie www/)
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), out = path.join(root, "android/app/src/main/res-icons/drawable");
const load = async f => import("data:text/javascript;base64," + fs.readFileSync(path.join(root, "js", f)).toString("base64"));
const COMMON = `snowflake hand-spock bowl-rice sack-dollar phone-volume glass-water chart-pie chart-line chart-simple chart-column phone mobile envelope message comment comments video camera image
music guitar headphones microphone film tv gamepad dice chess puzzle-piece palette paintbrush book book-open graduation-cap school chalkboard-user pen pencil pen-to-square note-sticky file file-lines folder clipboard list list-check
briefcase building house house-chimney city hospital store shop industry landmark hotel church mosque synagogue menorah star-of-david cross car car-side bus train-subway train-tram plane plane-departure ship ferry bicycle motorcycle taxi truck gas-pump charging-station
suitcase suitcase-rolling passport map map-location-dot location-dot compass mountain mountain-sun umbrella-beach campground tent tree leaf seedling sun moon cloud cloud-rain umbrella fire droplet water wind
utensils mug-hot mug-saucer coffee wine-glass martini-glass champagne-glasses beer-mug-empty burger pizza-slice ice-cream cake-candles cookie apple-whole carrot lemon pepper-hot bread-slice egg fish drumstick-bite bottle-water blender kitchen-set
cart-shopping basket-shopping bag-shopping gift tag tags money-bill money-bill-wave coins credit-card wallet piggy-bank receipt calculator scale-balanced gavel
dumbbell person-running person-walking person-hiking person-biking person-swimming person-skiing person-snowboarding person-skating person-praying spa futbol basketball volleyball baseball table-tennis-paddle-ball golf-ball-tee bowling-ball trophy medal stopwatch heart-pulse
heart star bolt bell flag thumbs-up face-smile face-grin hand hands handshake user users user-group people-group people-roof child children baby baby-carriage person person-dress dog cat paw horse dove
stethoscope user-doctor syringe pills capsules tooth eye glasses bandage kit-medical brain lungs bed bath shower toilet soap broom trash trash-can recycle shirt socks scissors couch chair lightbulb plug battery-full wrench screwdriver-wrench hammer toolbox key lock
laptop laptop-code computer desktop code bug database server wifi globe link print robot rocket magnifying-glass gear gears calendar calendar-day calendar-check calendar-days clock hourglass-half circle-check check circle-info circle-question triangle-exclamation
ticket masks-theater mask wand-magic-sparkles hat-wizard crown ring gem newspaper radio podcast bullhorn vial flask microscope atom satellite sailboat anchor life-ring box box-open truck-fast envelope-open pen-nib feather quote-left language infinity yin-yang om hands-praying ribbon candy-cane sleigh snowman holly-berry gifts`.split(/\s+/);
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16); };
// Bogen-Schalter ohne Trennzeichen („0 01-5“) versteht Androids Vektor-Parser nicht: jede Zahl einzeln schreiben
function norm(d) {
  let o = "";
  for (const [, c, args] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = []; let s = args;
    for (let k = 0; (s = s.replace(/^[\s,]+/, "")); k++) {
      const m = /a/i.test(c) && [3, 4].includes(k % 7) ? /^[01]/.exec(s) : /^[-+]?(?:\d+\.?\d*|\.\d+)/.exec(s);
      if (!m) throw new Error("Pfad: " + s.slice(0, 20));
      n.push(m[0]); s = s.slice(m[0].length);
    }
    o += c + n.join(" ");
  }
  return o;
}
(async () => {
  const { FA } = await load("fa-icons.js"), { FA_ALL } = await load("fa-all.js");
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const levels = new Map(), items = [], ref = (n, d) => items.push(`<item android:minLevel="${n}" android:maxLevel="${n}" android:drawable="@drawable/${d}"/>`);
  ref(0, "ic_stat_hiutu"); ref(1, "ic_stat_sun"); ref(2, "ic_stat_moon");
  const vector = ([w, h, d]) => { const box = Math.max(w, h) * 96 / 84; // Rand 6 von 96
    return `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="${box.toFixed(2)}" android:viewportHeight="${box.toFixed(2)}"><group android:translateX="${((box - w) / 2).toFixed(2)}" android:translateY="${((box - h) / 2).toFixed(2)}"><path android:fillColor="#FFFFFF" android:pathData="${norm(d)}"/></group></vector>`; };
  for (const x of [...Object.values(FA), ...COMMON.map(k => FA_ALL[k]).filter(Boolean)]) {
    const id = hash(x[2]); if (levels.has(id)) continue;
    const n = levels.size + 3; levels.set(id, n);
    fs.writeFileSync(path.join(out, `ic_n_${n}.xml`), vector(x));
    ref(n, "ic_n_" + n);
  }
  fs.writeFileSync(path.join(out, "ic_notif.xml"), `<level-list xmlns:android="http://schemas.android.com/apk/res/android">${items.join("\n")}</level-list>`);
  const values = path.join(out, "../values"); fs.mkdirSync(values);
  fs.writeFileSync(path.join(values, "ic_notif.xml"), `<resources>${[...levels].map(([id, n]) => `<integer name="ic_l_${id}">${n}</integer>`).join("\n")}</resources>`);
  console.log(`${levels.size} Meldungs-Symbole gebaut`);
})();
