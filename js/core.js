// Grundlagen: Datums-Helfer, Daten (Platzhalter, eigene Einträge, Aufgaben), Zurück-Geste, Links, Einträge einer Woche
// Unten in der Abhängigkeitskette: importiert nur store, cals, icons, templates und die Feeds (teamup, abo) (keine Oberfläche). Rückgängig steht in undo.js.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { subEntries } from "abo";
import { ALLDAY_CAL, calHidden, calName, calOrder, CAL_COLORS, HOLIDAY_CAL } from "cals";
import { holidaysOn } from "holidays";
import { titleIcon } from "icons";
import { bumpData, ensureIds, getSetting, onStoreReload, readStore, saveLocal, setSetting, trackIds } from "store";
import { serviceOn } from "services";
import { FEED_CAL, feedActive, feedTuples } from "teamup";
import { buildTemplates, TEMPLATES } from "templates";
import { LOCALE, T, WEEK_START_DEFAULT, WEEKEND } from "i18n";
// Visual-first Mockup: Daten sind erfunden und später durch die Google Calendar API ersetzbar.
// Struktur bewusst nah an Google: { title, calendar, day, start, end, allDay }

export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// Wochenanfang (Einstellung "weekStart": 1 = Montag, 0 = Sonntag); der Name bleibt, weil er überall im Code so heißt
export const mondayOf = d => { const x = startOfDay(d), ws = getSetting("weekStart", WEEK_START_DEFAULT); x.setDate(x.getDate() - ((x.getDay() - ws + 7) % 7)); return x; };
export const isWeekend = d => WEEKEND.includes(d.getDay()); // Hebräisch: Freitag und Samstag
export const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const mins = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

// Wochenmuster (Index 0 = Montag): [start, end | "allday", titel, kalender, status]
// 6. Feld (optional): eigenes Icon, schlägt die Icon-Regeln.
// status "planned" = selbst eingetragen, noch nicht im Crossfit-System bestätigt. Ohne Angabe = normaler Termin.
// Platzhalter, bis die Google Calendar API angebunden ist. Kalender: "Sport", "Arbeit", "Privat". Termine über Mitternacht sind je Tag aufgeteilt (bis "24:00" / ab "00:00").
let PATTERN = Array.from({ length: 7 }, () => []); // Wochenmuster: die App startet leer (früher Platzhalter-Termine); Eintrag je Wochentag, Index 0 = Montag
export const setPattern = p => { PATTERN = p; }; // nur für den Selbsttest (js/tests.js)
// Erinnerungen (Google): [uhrzeit, titel] je Wochentag, Index 0 = Montag
// (Die früheren Platzhalter-Erinnerungen und -Aufgaben sind entfernt; Aufgaben stehen in TASKS.)
const REMINDERS = [[], [], [], [], [], [], []];
// Demo-Tag mit eigenem Plan (ersetzt für dieses Datum das Wochenmuster): Termine wie PATTERN, Erinnerungen [uhrzeit, titel]
const DAY_DEMO = {};

// Zeitfenster der Task-Vorschläge und geschätzte Dauern (Einstellungen > Automatismen)
export const LIST_WINDOWS_DEFAULT = { Arbeit: { from: 9 * 60, to: 17 * 60, weekdays: true }, Shopping: { from: 10 * 60, to: 20 * 60 } };
export const listWindows = () => { const w = { ...LIST_WINDOWS_DEFAULT, ...getSetting("windows", {}) }; w.Arbeit = { ...w.Arbeit, weekdays: getSetting("workdaysOnly", true) }; return w; };
export const SUGGEST_OFF_DEFAULT = ["Geschenke"]; // Listen, aus denen die Agenda standardmäßig nichts vorschlägt
export const COUNT_OFF_DEFAULT = ["Geschenke", "Wünsche"]; // Listen, bei denen unter Tasks standardmäßig keine Anzahl steht
export const countsList = l => getSetting("count-" + l, !COUNT_OFF_DEFAULT.includes(l));
export const suggestsList = l => getSetting("suggest-" + l, !SUGGEST_OFF_DEFAULT.includes(l));
export const DURS_DEFAULT = { short: 15, normal: 30, long: 60 };
export const taskDurs = () => ({ ...DURS_DEFAULT, ...getSetting("durs", {}) });
// Selbst angelegte Einträge (über das Plus-Menü), lokal gespeichert
export let EXTRA = [];
try { EXTRA = JSON.parse(localStorage.getItem("extra-entries") || "[]"); } catch {}
if (!Array.isArray(EXTRA)) EXTRA = [];
if (ensureIds(EXTRA, "e")) try { localStorage.setItem("extra-entries", JSON.stringify(EXTRA)); } catch {} // ältere Einträge ohne ID: einmal nachtragen
trackIds("extra-entries", EXTRA, false); readStore("extra-entries");
// Ausgeblendete Vorkommen der Platzhalter-Daten (wenn sie verschoben wurden): "titel|tag|start"
export let HIDE = new Set();
const loadHide = () => { let a = []; try { a = JSON.parse(readStore("hide-dummy") || "[]"); } catch {} HIDE.clear(); (Array.isArray(a) ? a : []).forEach(h => HIDE.add(h)); bumpData(); };
loadHide(); onStoreReload("hide-dummy", loadHide); // derselbe Set bleibt (andere Module halten ihn)
export const saveHide = () => { bumpData(); try { saveLocal("hide-dummy", JSON.stringify([...HIDE])); } catch {} };
export const saveExtra = () => { bumpData(); ensureIds(EXTRA, "e"); trackIds("extra-entries", EXTRA); try { saveLocal("extra-entries", JSON.stringify(EXTRA)); } catch {} };
// Aufgaben (Seite 3 / Wochenplanung). planned = schon als Termin in die Woche gezogen
export let TASKS = null;
export const setTasks = v => { TASKS = v; }; // eine importierte Variable darf nur ihre eigene Datei zuweisen: andere nutzen diese Funktion
try { TASKS = JSON.parse(localStorage.getItem("tasks-v2")); } catch {}
if (!Array.isArray(TASKS)) TASKS = [];
if (ensureIds(TASKS, "t")) try { localStorage.setItem("tasks-v2", JSON.stringify(TASKS)); } catch {}
trackIds("tasks-v2", TASKS, false); readStore("tasks-v2");
TASKS.forEach(t => { if (t.done && t.doneAt == null) t.doneAt = 0; }); // vor dem Erledigt-Archiv abgehakt: Zeitpunkt unbekannt
// Speichern stempelt neu Abgehakte mit dem Zeitpunkt (für das Erledigt-Archiv) und entfernt ihn beim Zurückholen
export const saveTasks = () => { const now = Date.now(); ensureIds(TASKS, "t"); trackIds("tasks-v2", TASKS); TASKS.forEach(t => { if (t.done && t.doneAt == null) t.doneAt = now; else if (!t.done && t.doneAt != null) delete t.doneAt; }); bumpData(); try { saveLocal("tasks-v2", JSON.stringify(TASKS)); } catch {} };
// Zurück-Geste (Android): schließt das oberste Menü statt die App. Jedes offene Menü belegt einen Verlaufseintrag.
const layers = [];
let layerViaPop = false, layerSkip = 0, layerBack = null;
export function layerOpen(id, close) {
  try {
    if (layerBack) { clearTimeout(layerBack); layerBack = null; history.replaceState({ layer: id }, ""); } // Menüwechsel: Eintrag wiederverwenden
    else history.pushState({ layer: id }, "");
  } catch {}
  layers.push({ id, close });
}
export const layerCount = () => layers.length;
// Alle offenen Menüs schließen, das oberste zuerst (Tipp auf Widget oder Meldung, während in der App noch eins offen ist): ohne Ausblenden, sonst sähe man das alte Fenster noch zugehen
let closeNow = false;
export function closeLayers() {
  closeNow = true;
  try {
    while (layers.length) { const top = layers[layers.length - 1]; top.close(); const i = layers.indexOf(top); if (i >= 0) layers.splice(i, 1); }
  } finally { closeNow = false; }
}
// Termin über Mitternacht: Ende vor dem Beginn heißt „am nächsten Tag“ (00:00 als Ende bleibt „bis Mitternacht“)
export const isNight = x => !!x && !x.allDay && !x.reminder && x.calendar !== ALLDAY_CAL && !!x.start && !!x.end && x.end > "00:00" && x.end < x.start && !(x.dateEnd > x.date);
// Mehrere Tage mit Uhrzeit (date, start bis dateEnd, end), z. B. eine Reise: ein Eintrag. Er steht in Plan und Agenda wie ein ganztägiger Termin an jedem Tag oben (long), erinnert aber zum echten Beginn
export const isLong = x => !!x && !x.allDay && !x.reminder && x.calendar !== ALLDAY_CAL && !!x.start && !!x.end && !!x.dateEnd && x.dateEnd > x.date;
export const longEnd = e => addDays(parseDay(e.occ), Math.round((parseDay(e.extra.dateEnd) - parseDay(e.extra.date)) / 864e5)); // letzter Tag dieses Vorkommens
const dayMonth = d => d.toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
export const longText = e => T("{0}, {1} – {2}, {3} Uhr", dayMonth(parseDay(e.occ)), e.extra.start, dayMonth(longEnd(e)), e.extra.end);
export const longPart = e => !e.long ? "" : isoDay(e.day) === e.occ ? T("ab {0}", e.extra.start) : sameDay(e.day, longEnd(e)) ? T("bis {0}", e.extra.end) : ""; // am ersten und letzten Tag
export const leadBase = e => e.long ? mins(e.extra.start) : e.allDay ? 9 * 60 : mins(e.start); // Bezug der Erinnerungen: ganztägig zählt ab 9 Uhr
export function layerClosed(id) {
  const i = layers.findIndex(l => l.id === id);
  if (i < 0) return;
  layers.splice(i, 1);
  if (layerViaPop) return;
  layerBack = setTimeout(() => { layerBack = null; layerSkip++; history.back(); }, 0);
}
addEventListener("popstate", () => {
  if (layerSkip) { layerSkip--; return; }
  const top = layers[layers.length - 1];
  if (!top) return;
  layerViaPop = true;
  try { top.close(); } finally { layerViaPop = false; }
  const i = layers.indexOf(top); if (i >= 0) layers.splice(i, 1);
});
// Touch: so lange (ms) muss man auf einem Eintrag, einer Aufgabe oder einer leeren Stelle halten, bevor Ziehen beginnt (davor bewegt sich nichts)
export const OVERLAY = document.documentElement.classList.contains("is-overlay"); // nur das Eingabefenster über dem Startbildschirm (overlay.js)
export const HOLD_MS = 400;
// Gemeinsame Bewegung beim Wechsel von Tag (Agenda) und Woche (Plan): Inhalt blendet von unten ein
export const FLOW = { ms: 420, ease: "cubic-bezier(.2, .8, .2, 1)", dy: 14, pillMs: 480 };
// Ein-/Ausblend-Animation der Menüs: schmal gleiten sie von unten, breit (dort stehen sie mittig) blenden sie auf
export const sheetIn = el => el.animate(matchMedia("(min-width: 700px)").matches ? [{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }] : [{ transform: "translateY(" + (el.classList.contains("sheet-top") ? "-100%" : "100%") + ")" }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2, .9, .25, 1)" });
export const sheetOut = el => el.animate(matchMedia("(min-width: 700px)").matches ? [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }] : [{ transform: "none" }, { transform: "translateY(" + (el.classList.contains("sheet-top") ? "-100%" : "100%") + ")" }], { duration: 240, easing: "ease-in" });
// Menü samt abgedunkeltem Hintergrund ausblenden. Beide halten ihren Endzustand, bis beide fertig sind: sonst ist der Hintergrund nach 200 ms schon aus, das Menü braucht aber 240 ms, und er blitzt kurz wieder auf.
export function closeLayer(scrim, el, done) {
  if (closeNow) return done();
  const a = scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards" }), b = sheetOut(el);
  b.effect.updateTiming({ fill: "forwards" });
  b.onfinish = () => { done(); a.cancel(); b.cancel(); };
}
// Herunterziehen (Touch, schmal; Details und Fenster unter Tasks): ganz oben gescrollt folgt das Fenster dem Finger; weit genug oder schnell gezogen schließt es, sonst federt es zurück.
// Der Versatz steht in translate, nicht in transform: die Schließ-Animation (transform) setzt so an der Fingerposition an.
export function pullClose(el, scrim, close) {
  let pull = null;
  el.addEventListener("touchstart", e => {
    pull = e.touches.length === 1 && el.scrollTop <= 0 && matchMedia("(max-width: 699px)").matches && !e.target.closest("input, textarea, select, .rk-wheel") ? { y: e.touches[0].clientY, t: e.timeStamp, dy: 0, on: false } : null;
  }, { passive: true });
  el.addEventListener("touchmove", e => {
    if (!pull) return;
    const dy = e.touches[0].clientY - pull.y;
    if (!pull.on) { if (dy < -4 || el.scrollTop > 0) { pull = null; return; } if (dy < 8) return; pull.on = true; pull.y += 8; pull.t = e.timeStamp; }
    e.preventDefault();
    pull.dy = Math.max(0, dy - 8); pull.v = pull.dy / Math.max(1, e.timeStamp - pull.t);
    el.style.translate = `0 ${pull.dy}px`; scrim.style.opacity = String(Math.max(0, 1 - pull.dy / 400));
  }, { passive: false });
  el.addEventListener("touchend", () => {
    if (!pull?.on) { pull = null; return; }
    const shut = pull.dy > 110 || (pull.dy > 30 && pull.v > .6);
    pull = null;
    if (shut) { close(); setTimeout(() => { el.style.translate = scrim.style.opacity = ""; }, 300); return; }
    const from = el.style.translate;
    el.style.translate = scrim.style.opacity = "";
    el.animate([{ translate: from }, { translate: "0 0" }], { duration: 220, easing: "cubic-bezier(.2, .9, .25, 1)" });
  });
  el.addEventListener("touchcancel", () => { if (pull?.on) el.style.translate = scrim.style.opacity = ""; pull = null; });
}
// Zustand für "Rückgängig" (undo.js): Termine, ausgeblendete Platzhalter, Aufgaben
export const snap = () => { ensureIds(EXTRA, "e"); ensureIds(TASKS, "t"); return JSON.stringify([EXTRA, [...HIDE], TASKS]); };
// Rückgängig: mit after (Stand direkt nach der Änderung) nimmt es nur diese Änderung zurück. Was seitdem dazukam oder sich änderte (anderes Gerät, anderer Tab), bleibt.
// Ohne after: ganzer Stand von damals (nur für den Selbsttest, der seine Testdaten so wieder entfernt).
export function restoreSnap(before, after) {
  const [bx, bh, bt] = JSON.parse(before);
  if (!after) { EXTRA = bx; HIDE.clear(); bh.forEach(h => HIDE.add(h)); TASKS = bt; }
  else {
    const [ax, ah, at] = JSON.parse(after);
    EXTRA = undoList(EXTRA, bx, ax); TASKS = undoList(TASKS, bt, at);
    ah.filter(h => !bh.includes(h)).forEach(h => HIDE.delete(h)); bh.filter(h => !ah.includes(h)).forEach(h => HIDE.add(h));
  }
  saveExtra(); saveHide(); saveTasks();
}
export function undoList(cur, before, after) { // cur ohne die Änderung before → after: neu Angelegte weg, Geänderte zurück, Gelöschte an ihrer alten Stelle wieder da
  const id = x => String(x.id), B = new Map(before.map(x => [id(x), x])), A = new Map(after.map(x => [id(x), x]));
  const out = cur.filter(x => !(A.has(id(x)) && !B.has(id(x)))).map(x => { const b = B.get(id(x)), a = A.get(id(x)); return b && a && JSON.stringify(a) !== JSON.stringify(b) ? b : x; });
  before.forEach((b, i) => { if (!A.has(id(b)) && !out.some(x => id(x) === id(b))) out.splice(Math.min(i, out.length), 0, b); });
  return out;
}
// Änderungen von anderen Geräten (db.js hat sie in localStorage geschrieben) sofort in die Listen im Speicher übernehmen. Sonst schreibt das nächste Speichern
// die alte Liste zurück und löscht damit, was gerade angekommen ist. Einträge mit gleicher ID bleiben dasselbe Objekt (offene Menüs halten Verweise darauf).
export function reloadItems(key) {
  let fresh; try { fresh = JSON.parse(readStore(key)); } catch {}
  if (!Array.isArray(fresh)) return;
  const old = key === "tasks-v2" ? TASKS : key === "extra-entries" ? EXTRA : null;
  if (!old) return;
  const byId = new Map(old.map(x => [String(x.id), x]));
  const next = fresh.map(f => { const o = byId.get(String(f.id)); if (!o) return f; Object.keys(o).forEach(k => delete o[k]); return Object.assign(o, f); });
  if (key === "tasks-v2") TASKS = next; else EXTRA = next;
  trackIds(key, next, false);
  bumpData();
}
onStoreReload("extra-entries", () => reloadItems("extra-entries"));
onStoreReload("tasks-v2", () => reloadItems("tasks-v2"));
// Nur http(s)-Links zulassen
export function safeUrl(s) {
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; }
}
// Link eines Termins: das Feld Link, sonst eine Web-Adresse unter "Ort" (Google legt Zoom-/Teams-Links oft dort ab; Karten-Links bleiben Ort)
export const isMapsUrl = s => /^(https?:\/\/)?((www\.)?google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple\.com)/i.test(s);
export const isWebUrl = s => /^https?:\/\/\S+$/i.test(s);
export const locIsLink = e => { const l = (e.loc || "").trim(); return !e.link && isWebUrl(l) && !isMapsUrl(l); };
export const eventLink = e => { const l = e.link || (locIsLink(e) ? e.loc.trim() : ""); return l ? safeUrl(l) : null; };
// Videocall-Link (Zoom, Teams, Meet, Webex …): bekommt den Knopf "Beitreten"
export const isVideoUrl = url => !!url && /(^|\.)(zoom\.us|zoom\.com|teams\.microsoft\.com|teams\.live\.com|meet\.google\.com|webex\.com|whereby\.com|meet\.jit\.si|gotomeeting\.com|meet\.goto\.com|join\.skype\.com)$/i.test(url.hostname);
// Ort als Telefonnummer ("+49 211 123456", "Tel. 0211/12 34 56"): Wählnummer für tel:, sonst ""
export const locPhone = loc => { const m = /^(?:tel(?:efon)?\.?:?\s*)?(\+?[\d\s()\/.-]+)$/i.exec((loc || "").trim()); const n = m ? m[1].replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "") : ""; return n.replace("+", "").length >= 5 ? n : ""; };
// Art des Orts fürs Symbol: phone, video (Videocall-Link), link (andere Web-Adresse), place (Adresse, Karten-Link), "" (leer)
export const locKind = loc => { const l = (loc || "").trim(); if (!l) return ""; if (locPhone(l)) return "phone"; if (isWebUrl(l) && !isMapsUrl(l)) return isVideoUrl(safeUrl(l)) ? "video" : "link"; return "place"; };
// Benachrichtigung: eine Vorlaufzeit (Zahl, Minuten) oder mehrere (Liste)
export const leads = n => n == null ? [] : Array.isArray(n) ? n : [n];
// Links in Freitext (Notizen): http(s)://, www. und einfache Domains wie google.com (nur gängige Endungen, damit "z.B." kein Link wird; E-Mail-Adressen nicht)
export const LINK_RE = /((?:https?:\/\/|www\.)[^\s<>"]+|(?<![@\w.\/-])(?:[a-z0-9-]+\.)+(?:com|de|org|net|io|eu|info|app|dev|co|uk|at|ch|fr|nl|it|es|me|tv|ai|edu|gov|biz|shop|news|online|berlin)(?![\w-])(?:\/[^\s<>"]*)?)/gi;
// Zerlegt Text in Stücke { t: Text, url?: Adresse }; Satzzeichen am Ende gehören nicht zum Link
export function splitLinks(text) {
  return text.split(LINK_RE).flatMap((part, i) => {
    if (i % 2 === 0) return part ? [{ t: part }] : [];
    const m = part.match(/^(.*?)([.,;:!?)\]]*)$/), url = safeUrl(m[1]);
    return url ? [{ t: m[1], url: url.href }, ...(m[2] ? [{ t: m[2] }] : [])] : [{ t: part }];
  });
}
// Markup in Notizen: **fett**, *kursiv* oder _kursiv_, ~~durchgestrichen~~, „# Überschrift“. link(p) zeichnet die Links; keep: Zeichen bleiben stehen, nur blass (Notizfeld beim Schreiben)
const MD = /(\*\*|~~)(?=\S)(.+?)(?<=\S)\1|(?<![\p{L}\p{N}*])(\*)(?=[^\s*])([^*]+?)(?<=\S)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])(_)(?=[^\s_])([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/u;
export function markup(text, link = p => esc(p.t), keep = false) {
  const urls = [], src = splitLinks(text).map(p => p.url ? String.fromCharCode(0xE000 + urls.push(p) - 1) : p.t).join(""); // Links als ein Zeichen: Sterne und Striche in Adressen sind kein Markup
  const leaf = s => s.split(/([\uE000-\uE3FF])/).map((x, i) => i % 2 && urls[x.charCodeAt(0) - 0xE000] ? link(urls[x.charCodeAt(0) - 0xE000]) : esc(x)).join("");
  const sign = s => keep ? `<span class="md-s">${s}</span>` : "";
  const inline = s => {
    const m = MD.exec(s);
    if (!m) return leaf(s);
    const c = m[1] || m[3] || m[5], tag = c === "**" ? "strong" : c === "~~" ? "s" : "em";
    return leaf(s.slice(0, m.index)) + `<${tag}>${sign(c)}${inline(m[2] || m[4] || m[6])}${sign(c)}</${tag}>` + inline(s.slice(m.index + m[0].length));
  };
  return src.split("\n").map(l => { const h = /^(#{1,3}\s+)(\S.*)$/.exec(l); return h ? `<strong class="md-h">${sign(h[1])}${inline(h[2])}</strong>` : inline(l); }).join("\n");
}
// Kurzform für die Anzeige: nur der Host (ohne www.), "/…" wenn es mehr Pfad gibt
export function shortLink(href) {
  try { const u = new URL(href); return u.host.replace(/^www\./, "") + (u.pathname.length > 1 || u.search || u.hash ? "/…" : ""); } catch { return href; }
}
export const pad2 = n => String(n).padStart(2, "0");
export const isoDay = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const parseDay = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

export const isDemoTask = t => /^[ds]\d+$/.test(t.id); // frühere Beispiel-Aufgaben hatten die Kennungen d0…, s0…; selbst angelegte beginnen mit "t"
// Einmalig: die früheren Beispiel-Aufgaben entfernen. Neue Geräte starten leer.
try {
  if (localStorage.getItem("demo-cleaned") !== "1") {
    const n = TASKS.length;
    TASKS = TASKS.filter(t => !/^[ds]\d+$/.test(t.id));
    if (TASKS.length !== n) saveTasks();
    localStorage.setItem("demo-cleaned", "1"); localStorage.removeItem("tasks-seed");
  }
} catch {}
// Beginnt ein Eintrag mit Wiederholungsregel am Tag s? (daily/weekly/monthly/yearly; ohne Regel nur am Starttag)
// x.skip = einzeln gelöschte Termine (ISO-Tage), x.until = letzter Starttag der Serie
// Eigene Wiederholung steht als Text in repeat: Zahl + d/w/m (Tage/Wochen/Monate), bei Wochen optional ":" + Wochentage (0 = So … 6 = Sa), z. B. "2w" (alle 2 Wochen), "1w:135" (jede Woche Mo, Mi, Fr)
export const parseRepeat = r => { const m = /^(\d+)([dwm])(?::([0-6]+|L))?$/.exec(r || ""); return m && +m[1] > 0 && !(m[3] === "L" && m[2] !== "m") ? { n: +m[1], unit: m[2], last: m[3] === "L", days: m[3] && m[3] !== "L" ? [...new Set([...m[3]].map(Number))] : null } : null; }; // "…m:L" = jeweils am letzten Tag des Monats
export const buildRepeat = (n, unit, days, last) => `${n}${unit}${unit === "w" && days?.length ? ":" + [...days].sort().join("") : unit === "m" && last ? ":L" : ""}`;
const monthEnd = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
// Monatstag einer Serie im Monat von s: am letzten Tag begonnen = immer der Monatsletzte; sonst derselbe Tag, in kürzeren Monaten der Monatsletzte (31. → 30.4., 28.2.)
const sameMonthDay = (first, s) => first.getDate() === monthEnd(first) ? s.getDate() === monthEnd(s) : s.getDate() === Math.min(first.getDate(), monthEnd(s));
const mondayIdx = d => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime() / 864e5); // Tagesnummer des Montags der Woche (unabhängig von der Wochenstart-Einstellung)
const customHits = (c, first, s) => c.unit === "d" ? Math.round((s - first) / 864e5) % c.n === 0
  : c.unit === "w" ? ((mondayIdx(s) - mondayIdx(first)) / 7) % c.n === 0 && (c.days || [first.getDay()]).includes(s.getDay())
  : ((s.getFullYear() - first.getFullYear()) * 12 + s.getMonth() - first.getMonth()) % c.n === 0 && (c.last ? s.getDate() === monthEnd(s) : sameMonthDay(first, s));
// Trifft die Wiederholungsregel (ohne Ende/Ausnahmen) am Tag s, wenn die Serie am Tag first beginnt? Nur für Tage ab first sinnvoll.
export const repeatHits = (repeat, first, s) => {
  const c = parseRepeat(repeat);
  return !repeat ? sameDay(s, first)
    : c ? customHits(c, first, s)
    : repeat === "daily" ? true
    : repeat === "weekly" ? s.getDay() === first.getDay()
    : repeat === "monthly" ? sameMonthDay(first, s)
    : s.getMonth() === first.getMonth() && (first.getMonth() === 1 ? sameMonthDay(first, s) : s.getDate() === first.getDate()); // 29.2. → in anderen Jahren 28.2.
};
const startsOn = (x, first, s) => s >= first && (!x.until || isoDay(s) <= x.until) && !(x.skip && x.skip.includes(isoDay(s))) && repeatHits(x.repeat, first, s);
// Startet an oder vor Tag d ein Vorkommen, das d noch belegt (mehrtägige Einträge belegen span+1 Tage)? Liefert dessen Starttag.
export const occurrenceStart = (x, first, span, d) => { for (let k = 0; k <= span; k++) { const s = addDays(d, -k); if (startsOn(x, first, s)) return s; } return null; };

// Kalender der Teamup-Einträge (Einstellung "teamupCal": Name oder Kennung), sonst Sport
export const feedCal = () => { const n = String(getSetting("teamupCal", FEED_CAL)).trim().toLowerCase(); return calOrder().find(id => id.toLowerCase() === n || calName(id).toLowerCase() === n) || FEED_CAL; };

// Einträge (Format von EXTRA) in die Woche legen: Wiederholungen, mehrere Tage, über Mitternacht. more: Zusätze für jeden Termin (abonnierte Kalender)
function placeEntries(list, monday, out, more) {
  const w0 = isoDay(addDays(monday, -1)), w1 = isoDay(addDays(monday, 6));
  list.forEach(x0 => {
    if (x0.done) return; // in Google abgehakte Erinnerungen zeigen wir nicht an
    const x = x0.calendar === ALLDAY_CAL ? { ...x0, repeat: "yearly" } : x0; // Geburtstage wiederholen sich immer jährlich
    if (x.date > w1 || !x.repeat && (x.dateEnd || x.date) < w0) return; // liegt ganz außerhalb der Woche (w0: der Vortag, für Termine über Mitternacht)
    const first = parseDay(x.date), span = x.dateEnd ? Math.round((parseDay(x.dateEnd) - first) / 864e5) : 0;
    const night = isNight(x), long = isLong(x), full = !!x.allDay || x.calendar === ALLDAY_CAL || long; // über Mitternacht: am ersten Tag bis 24:00, am nächsten ab 00:00 (cont), gespeichert als ein Eintrag
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      const prev = night && occurrenceStart(x, first, span, addDays(d, -1));
      if (prev) out.push({ title: x.title, calendar: x.calendar, status: x.status, icon: x.icon, repeat: x.repeat, notify: x.notify, loc: x.loc, locLink: x.locLink, link: x.link, extra: x0, hideInWeek: x0.inCal === false, occ: isoDay(prev), day: d, allDay: false, reminder: false,
        start: "00:00", end: x.end, night: true, cont: true, ...more });
      const occ = occurrenceStart(x, first, span, d);
      if (!occ) continue;
      out.push({ night: night || undefined, long: long || undefined, title: x.title, calendar: x.calendar, status: x.status, icon: x.icon, repeat: x.repeat, notify: x.reminder ? 0 : x.notify, loc: x.loc, locLink: x.locLink, link: x.link, extra: x0, hideInWeek: x0.inCal === false, occ: isoDay(occ), day: d, allDay: full, reminder: !!x.reminder,
        start: full ? null : x.start, end: x.reminder ? x.start : (x.end > x.start ? x.end : "24:00"), ...more });
    }
  });
}
export function eventsForWeek(monday) {
  const out = [];
  Array.from({ length: 7 }, (_, k) => addDays(monday, k)).forEach(day => { // Wochenmuster nach echtem Wochentag (egal, wo die Woche beginnt)
    // Mit Teamup-Adresse ersetzen die echten Anmeldungen die Platzhalter, die Teamup nachstellen (Einträge mit Ort); die eigenen Platzhalter-Termine bleiben
    const list = [...PATTERN[(day.getDay() + 6) % 7].filter(x => !(feedActive() && x[6])), ...feedTuples(day).map(t => [t[0], t[1], t[2], feedCal(), ...t.slice(4, 8), true, t[8]])]; // dahinter: kommt aus dem Teamup-Feed, UID
    (DAY_DEMO[isoDay(day)]?.events || list).forEach(([s, e, title, calendar, status, icon, loc, feedLink, fromFeed, feedUid]) => {
      if (!fromFeed && HIDE.has(`${title}|${isoDay(day)}|${s}`)) return; // Anmeldungen aus dem Feed lassen sich nicht ausblenden (früher Gelöschte kommen zurück)
      buildTemplates();
      const tt = fromFeed ? feedOwnTitle(title) || title : title; // Teamup-Eintrag ohne eigenen Termin: Werte der Vorlage des eigenen Titels (WOD → Crossfit)
      const t = (getSetting("tplApply", true) && TEMPLATES.find(t => t.title === tt)) || {}; // Demo-Termine übernehmen Ort, Link und Benachrichtigung ihrer Vorlage (abschaltbar)
      if (fromFeed) { loc = undefined; feedLink = undefined; } // Ort und Link aus Teamup nicht zeigen: nur, was die Vorlage hat
      icon = icon || t.icon || (t.title ? titleIcon(title) : undefined); // Vorlagen-Termine behalten ihr Titel-Icon, auch wenn der Kalender ein eigenes hat
      out.push({ title, calendar, status, icon, repeat: calendar === ALLDAY_CAL ? "yearly" : undefined, notify: t.notify, loc: loc || t.loc, locLink: loc ? undefined : t.locLink, link: feedLink || t.link, feed: fromFeed || undefined, feedUid, day, allDay: s === "allday" || calendar === ALLDAY_CAL, start: s === "allday" || calendar === ALLDAY_CAL ? null : s, end: e });
    });
  });
  placeEntries(EXTRA, monday, out);
  // Aufgaben mit Datum und Uhrzeit sind wie Erinnerungen terminiert. hideInWeek ("Im Kalender" = Nein): nur die Wochenansicht blendet sie aus, sonst bleiben sie normale Einträge (Sync mit Google unabhängig davon)
  TASKS.forEach(t => {
    if (t.done || !t.due || !t.time) return;
    const first = parseDay(t.due), x = { repeat: t.repeat, skip: t.skip, until: t.until };
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      if (occurrenceStart(x, first, 0, d)) out.push({ title: t.title, calendar: "Tasks", reminder: true, icon: t.icon, notify: 0, task: t, repeat: t.repeat, occ: isoDay(d), hideInWeek: t.inCal === false, day: d, allDay: false, start: t.time, end: t.time });
    }
  });
  Array.from({ length: 7 }, (_, k) => addDays(monday, k)).forEach(day => {
    const list = REMINDERS[(day.getDay() + 6) % 7];
    (DAY_DEMO[isoDay(day)]?.reminders || list).forEach(([start, title]) => { if (!HIDE.has(`${title}|${isoDay(day)}|${start}`)) out.push({ title, calendar: "Tasks", reminder: true, notify: 0, day, allDay: false, start, end: start }); });
  });
  if (serviceOn("teamup") && getSetting("teamup", true)) { // Teamup-Zusammenführung (nur mit der Integration, dort abschaltbar)
    // Trägt Teamup einen WOD- bzw. Endurance-WOD-Termin ein, bestätigt er den eigenen Termin zur selben Zeit: ein Eintrag, nicht mehr "offen" (transparent)
    const wodWords = getSetting("teamupWords", "WOD").split(/[,;]+/).map(s => s.trim()).filter(Boolean).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const wodRe = new RegExp(`\\b(?:${wodWords.join("|") || "wod"})\\b`, "i");
    const isWod = e => wodRe.test(e.title);
    const own = new Set(getSetting("teamupOwn", "Crossfit, Endurance, Yoga").split(/[,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean));
    // Eigene und importierte Termine mit diesen Titeln (Einstellung "teamupOwn") sind erst einmal offen (transparent), auch nach dem Verschieben auf eine andere Zeit: bestätigt sind nur die, zu denen eine Anmeldung im Feed passt (Teamup öffnet sie etwa zehn Tage vorher). Vergangene bleiben, wie sie sind.
    if (feedActive()) { const t0 = startOfDay(new Date()); out.forEach(e => { if (!e.feed && e.calendar === feedCal() && own.has(e.title.trim().toLowerCase()) && !e.reminder && !e.allDay && e.start && e.status === undefined && e.day >= t0) e.status = "planned"; }); }
    out.filter(w => isWod(w) && !w.reminder && !w.allDay).forEach(w => {
      const mine = out.find(e => e !== w && !isWod(e) && !e.reminder && !e.allDay && e.calendar === w.calendar && sameDay(e.day, w.day) && e.start === w.start);
      if (!mine) return;
      mine.status = undefined; mine.booked = true; // booked: angemeldet (Details). Ort und Link bleiben die des eigenen Termins (nicht die aus Teamup)
      out.splice(out.indexOf(w), 1);
    });
    // Gleicher Titel, gleicher Beginn, gleicher Kalender (z. B. Yoga von Teamup neben dem eigenen): ein Eintrag, bestätigt
    const seen = new Map();
    for (const e of [...out]) {
      if (e.reminder || e.allDay || !e.start) continue;
      const k = `${e.title}|${isoDay(e.day)}|${e.start}|${e.calendar}`, first = seen.get(k);
      if (!first) { seen.set(k, e); continue; }
      const booked = !!(first.feed || e.feed); // einer davon kommt aus dem Teamup-Feed: angemeldet
      const [keep, drop] = first.feed && !e.feed ? [e, first] : [first, e]; // der eigene Termin bleibt, mit seinem Ort und Link
      if (booked) keep.booked = true;
      if (booked || first.status !== "planned" || e.status !== "planned") keep.status = undefined; // zwei offene eigene (doppelt eingetragen): bleibt offen
      out.splice(out.indexOf(drop), 1);
      if (keep !== first) seen.set(k, keep);
    }
  }
  // Abonnierte Kalender (abo.js): ro = nur lesen (extra ist der Eintrag aus dem Zwischenspeicher, nie in EXTRA). Steht derselbe Termin schon da (gleicher Titel, Tag und Beginn, z. B. früher importiert), bleibt es bei dem
  const abo = [], akey = e => `${e.title.trim().toLowerCase()}|${isoDay(e.day)}|${e.start || ""}`, have = new Set();
  placeEntries(subEntries(), monday, abo, { ro: true });
  if (abo.length) { out.forEach(e => { if (!e.task) have.add(akey(e)); }); abo.forEach(e => { const k = akey(e); if (!have.has(k)) { have.add(k); out.push(e); } }); }
  if (HOLIDAY_CAL in CAL_COLORS) for (let i = 0; i < 7; i++) { const d = addDays(monday, i); holidaysOn(d).forEach(n => out.push({ title: T(n), calendar: HOLIDAY_CAL, holiday: true, icon: "🕎", day: d, occ: isoDay(d), allDay: true, start: null, end: null })); } // Feiertage: nur lesen
  const hid = calHidden(); // ausgeblendete und gelöschte Kalender
  return out.filter(e => !hid.has(e.calendar) && e.calendar in CAL_COLORS).sort((a, b) => a.day - b.day || (a.start || "").localeCompare(b.start || ""));
}

export const fmtDay = d => d.toLocaleDateString(LOCALE, { weekday: "short" }).replace(".", "").replace(/^יום /, ""); // Hebräisch: „א׳“ statt „יום א׳“ (passt in die schmalen Köpfe)
const fmtLong = d => d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
export const fmtShort = d => d.toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
// Jedes gezeichnete Ereignis bekommt eine Nummer, damit ein Tipp darauf die Details öffnen kann
export let EVREFS = [];
export const resetEvrefs = () => { EVREFS = []; };
export const ref = e => EVREFS.push(e) - 1;
export const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Anmeldungen aus dem Teamup-Feed ohne eigenen Termin: die App legt den eigenen Termin selbst an (WOD/TeamWOD → Crossfit, Endurance WOD → Endurance, Yoga → Yoga),
// mit Ort, Link und Benachrichtigung der gleichnamigen Vorlage. Danach bestätigt der Feed ihn wie jeden eigenen Termin. Nur ab heute; jede Anmeldung höchstens einmal
// (Einstellung "feedAdopted": wer den angelegten Termin löscht, bekommt ihn nicht wieder). Aufruf nach jedem Abruf (start.js).
export const feedOwnTitle = name => /endurance/i.test(name) ? "Endurance" : /yoga/i.test(name) ? "Yoga" : /wod/i.test(name) ? "Crossfit" : "";
// Feste ID je Feed-Termin ("f-" + UID): Legen zwei Geräte ihn gleichzeitig an, bleibt es ein Termin.
export function adoptFeed(feed) {
  if (!feedActive()) return 0;
  const today = startOfDay(new Date()), done = new Set(getSetting("feedAdopted", [])), weeks = new Set();
  for (const x of feed) if (!x.allDay && x.s >= today.getTime() && feedOwnTitle(x.title) && !done.has(x.uid)) { const d = new Date(x.s); weeks.add(isoDay(addDays(startOfDay(d), -((d.getDay() + 6) % 7)))); }
  let n = 0;
  for (const w of weeks) for (const e of eventsForWeek(parseDay(w))) { // übrig gebliebene Feed-Einträge = ohne eigenen Termin zur selben Zeit
    if (!e.feed || !e.feedUid || done.has(e.feedUid) || e.day < today || EXTRA.some(x => x.feedUid === e.feedUid)) continue;
    const title = feedOwnTitle(e.title);
    if (!title) continue;
    buildTemplates();
    const t = TEMPLATES.find(t => t.title === title) || {};
    EXTRA.push({ id: "f-" + e.feedUid, title, calendar: e.calendar, icon: t.icon, notify: t.notify, loc: t.loc, locLink: t.locLink, link: t.link, date: isoDay(e.day), start: e.start, end: e.end, feedUid: e.feedUid });
    done.add(e.feedUid); n++;
  }
  if (n) { saveExtra(); setSetting("feedAdopted", [...done].slice(-300)); }
  return n;
}
