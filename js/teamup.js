// Teamup-Feed: holt die eigenen Anmeldungen aus dem privaten iCal-Feed von Teamup (Registrierungen > Kalenderexport) und liefert sie wie Termine
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: direkt über core, importiert nur store (keine Oberfläche). Wer nach einem Abruf neu zeichnen will, meldet sich mit onFeed an (start.js).
// Die Adresse ist ein Geheimnis: sie liegt nur in den Einstellungen (settings-v1, "teamupUrl") dieses Browsers, nie im Code.
import { bumpData, getSetting } from "store";

const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Wochen-Kalender der Anmeldungen: Teamup-Einträge stehen immer im Kalender Sport (dort liegen auch die eigenen Crossfit-Termine, die sie bestätigen)
export const FEED_CAL = "Sport";

// Direktlink zum Termin bei Teamup: die UID im Feed ist "e" + die Nummer, die auch im Link als e=… steht; date= ist der Tag des Termins
export const TEAMUP_STUDIO = ""; // ohne Vorgabe: Adresse des Stundenplans in den Einstellungen (teamupStudio), z. B. https://goteamup.com/p/…/c/schedule
export const teamupLink = (uid, day) => { const id = /^e?(\d+)$/.exec(uid || "")?.[1], base = String(getSetting("teamupStudio", TEAMUP_STUDIO)).trim(); return id && /^https?:\/\/\S+$/i.test(base) ? `${base}?e=${id}&date=${day}` : undefined; };

// iCal-Text -> [{ uid, title, s, e, loc, allDay }] (s/e in ms). Zeiten mit Z sind UTC, ohne Z lokale Zeit (TZID wird nicht ausgewertet: Teamup liefert UTC).
export function parseIcs(text) {
  const lines = String(text).replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n"); // gefaltete Zeilen zusammenfügen
  const out = [];
  let cur = null;
  const unesc = v => v.replace(/\\([nN,;\\])/g, (_, c) => c.toLowerCase() === "n" ? "\n" : c);
  const date = v => {
    let m = /^(\d{4})(\d\d)(\d\d)$/.exec(v);
    if (m) return { t: new Date(+m[1], m[2] - 1, +m[3]).getTime(), allDay: true };
    m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/.exec(v);
    if (!m) return null;
    const a = [+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)];
    return { t: m[7] ? Date.UTC(...a) : new Date(...a).getTime() };
  };
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { cur = {}; continue; }
    if (line === "END:VEVENT") { if (cur && cur.s != null) out.push({ uid: cur.uid || "", title: cur.title || "", s: cur.s, e: cur.e ?? cur.s + 36e5, loc: cur.loc || "", allDay: !!cur.allDay }); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(":"); if (i < 0) continue;
    const name = line.slice(0, i).split(";")[0].toUpperCase(), val = line.slice(i + 1);
    if (name === "UID") cur.uid = val;
    else if (name === "SUMMARY") cur.title = unesc(val).trim();
    else if (name === "LOCATION") cur.loc = unesc(val).trim();
    else if (name === "DTSTART") { const d = date(val); if (d) { cur.s = d.t; cur.allDay = d.allDay; } }
    else if (name === "DTEND") { const d = date(val); if (d) cur.e = d.t; }
  }
  return out;
}

// Aktueller Stand der Anmeldungen (Zwischenspeicher in localStorage, damit auch offline etwas da ist). Zuweisung nur über setFeed.
export let FEED = [];
let byDay = new Map(); // "2026-11-17" -> Einträge im Format der Wochenmuster in core.js: [start, ende, titel, kalender, status, icon, ort]
function index() {
  byDay = new Map();
  for (const x of FEED) {
    if (x.allDay) { // ganztägig: das Ende (DTEND) ist exklusiv
      for (let d = new Date(x.s); d.getTime() < Math.max(x.e, x.s + 1); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        const k = isoOf(d); if (!byDay.has(k)) byDay.set(k, []);
        byDay.get(k).push(["allday", "", x.title, FEED_CAL, undefined, undefined, x.loc || undefined]);
      }
      continue;
    }
    const s = new Date(x.s), e = new Date(x.e);
    // über Mitternacht je Tag geteilt (bis 24:00 / ab 00:00), wie bei den übrigen Terminen
    for (let d = new Date(s.getFullYear(), s.getMonth(), s.getDate()); d < e; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), a = s > d ? s : d, b = e < next ? e : next;
      if (b <= a) continue;
      const k = isoOf(d); if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push([hhmm(a), b.getTime() === next.getTime() ? "24:00" : hhmm(b), x.title, FEED_CAL, undefined, undefined, x.loc || undefined, x.uid]);
    }
  }
}
export function setFeed(list) { FEED = list; index(); bumpData(); }
try { const c = JSON.parse(localStorage.getItem("teamup-feed") || "[]"); if (Array.isArray(c)) { FEED = c; index(); } } catch {}

// Adresse aus den Einstellungen; webcal:// ist dasselbe wie https://
export const feedUrl = () => { const u = String(getSetting("teamupUrl", "")).trim().replace(/^webcal:\/\//i, "https://"); return /^https?:\/\/\S+$/i.test(u) ? u : ""; };
export const feedActive = () => !!feedUrl();
// Einträge eines Tages (Format der Wochenmuster); ohne Adresse leer
export const feedTuples = day => feedActive() ? (byDay.get(isoOf(day)) || []).map(t => [...t.slice(0, 7), teamupLink(t[7], isoOf(day))]) : []; // der Link entsteht erst hier, damit die Studio-Adresse aus den Einstellungen gilt

let status = null, lastTry = 0, busy = null;
const listeners = [];
export const onFeed = fn => { listeners.push(fn); };
export const feedStatus = () => status; // { at, ok, n } oder { at, ok: false, err }

// Feed abrufen (höchstens alle 5 Minuten, außer force). Bei Fehler bleibt der letzte Stand stehen.
export function loadFeed(force = false) {
  const url = feedUrl();
  if (!url) return Promise.resolve();
  if (busy) return busy;
  if (!force && Date.now() - lastTry < 5 * 60e3) return Promise.resolve();
  lastTry = Date.now();
  busy = (async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error("Antwort " + r.status);
      const text = await r.text();
      if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("keine Kalenderdatei");
      setFeed(parseIcs(text));
      try { localStorage.setItem("teamup-feed", JSON.stringify(FEED)); } catch {}
      status = { at: Date.now(), ok: true, n: FEED.length };
    } catch (e) {
      status = { at: Date.now(), ok: false, err: e instanceof TypeError ? "nicht erreichbar" : e.message };
    } finally { busy = null; }
    listeners.forEach(fn => fn());
  })();
  return busy;
}
