// Teamup-Feed: holt die eigenen Anmeldungen aus dem privaten iCal-Feed von Teamup (Registrierungen > Kalenderexport) und liefert sie wie Termine
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: direkt über core, importiert nur store (keine Oberfläche). Wer nach einem Abruf neu zeichnen will, meldet sich mit onFeed an (start.js).
// Die Adresse ist ein Geheimnis: sie liegt nur in den Einstellungen (settings-v1, "teamupUrl") dieses Browsers, nie im Code.
import { T } from "i18n";
import { fetchIcal, parseIcal } from "ical";
import { bumpData, getSetting } from "store";
import { kept, serviceOn } from "services";

const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Wochen-Kalender der Anmeldungen: Teamup-Einträge stehen immer im Kalender Sport (dort liegen auch die eigenen Crossfit-Termine, die sie bestätigen)
export const FEED_CAL = "Sport";

// Direktlink zum Termin bei Teamup: die UID im Feed ist "e" + die Nummer, die auch im Link als e=… steht; date= ist der Tag des Termins
export const TEAMUP_STUDIO = ""; // ohne Vorgabe: Adresse des Stundenplans in den Einstellungen (teamupStudio), z. B. https://goteamup.com/p/…/c/schedule
export const teamupLink = (uid, day) => { const id = /^e?(\d+)$/.exec(uid || "")?.[1], base = String(getSetting("teamupStudio", TEAMUP_STUDIO)).trim(); return id && /^https?:\/\/\S+$/i.test(base) ? `${base}?e=${id}&date=${day}` : undefined; };

// iCal-Text -> [{ uid, title, s, e, loc, allDay }] (s/e in ms). Gelesen wird wie bei jeder Kalenderdatei (ical.js).
export const parseIcs = text => parseIcal(text).map(x => ({ uid: x.uid, title: x.title, s: x.s.getTime(), e: x.e.getTime(), loc: x.loc, allDay: !!x.allDay }));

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
export const feedUrl = () => { if (!serviceOn("teamup")) return ""; const u = String(getSetting("teamupUrl", "")).trim().replace(/^webcal:\/\//i, "https://"); return /^https?:\/\/\S+$/i.test(u) ? u : ""; };
export const feedActive = () => !!feedUrl();
// Einträge eines Tages (Format der Wochenmuster); ohne Adresse leer
export const feedTuples = day => feedActive() ? (byDay.get(isoOf(day)) || []).map(t => [...t.slice(0, 7), teamupLink(t[7], isoOf(day)), t[7]]) : []; // zuletzt die UID (für automatisch angelegte eigene Termine) // der Link entsteht erst hier, damit die Studio-Adresse aus den Einstellungen gilt

let status = null, lastTry = 0, busy = null;
const listeners = [];
export const onFeed = fn => { listeners.push(fn); };
export const feedStatus = () => status; // { at, ok, n } oder { at, ok: false, err }

// Fehler von fetchIcal als Text
export const icalError = m => /^status /.test(m) ? T("Antwort {0}", m.slice(7)) : m === "noical" ? T("Unter der Adresse liegt kein Kalender") : m === "net" ? T("nicht erreichbar") : m;
// Direkt an- oder abgemeldet (tubook.js): Der Feed zieht womöglich erst später nach. Bis er es bestätigt, höchstens eine halbe Stunde, gilt der neue Stand. entry null = abgemeldet
// Liegt im Speicher des Geräts: Gebucht wird auch ohne offene App (BookJob.java), sie übernimmt es beim nächsten Blick
const AHEAD = "teamup-ahead"; let aheadSeen = localStorage.getItem(AHEAD);
const readAhead = () => { try { return Object.entries(JSON.parse(localStorage.getItem(AHEAD) || "{}")).filter(([, a]) => a.until > Date.now()); } catch { return []; } };
const store = () => { try { localStorage.setItem("teamup-feed", JSON.stringify(FEED)); } catch {} };
export function patchFeed(uid, entry) { aheadSeen = JSON.stringify({ ...Object.fromEntries(readAhead()), [uid]: { entry, until: Date.now() + 30 * 60e3 } }); try { localStorage.setItem(AHEAD, aheadSeen); } catch {} setFeed(withAhead(FEED)); store(); listeners.forEach(fn => fn()); }
function withAhead(list) {
  for (const [uid, a] of readAhead()) {
    list = list.filter(x => x.uid !== uid); if (a.entry) list = [...list, a.entry];
  }
  return list;
}
const lookAhead = () => { const s = localStorage.getItem(AHEAD); if (s === aheadSeen) return; aheadSeen = s; setFeed(withAhead(FEED)); listeners.forEach(fn => fn()); };
addEventListener("storage", e => { if (e.key === AHEAD) lookAhead(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) lookAhead(); });
// Feed abrufen (höchstens alle 5 Minuten, außer force). Bei Fehler bleibt der letzte Stand stehen.
export function loadFeed(force = false) {
  const url = feedUrl();
  if (!url) return Promise.resolve();
  if (busy) return busy;
  if (!force && Date.now() - lastTry < 5 * 60e3) return Promise.resolve();
  lastTry = Date.now();
  busy = (async () => {
    try {
      setFeed(withAhead(parseIcs(await fetchIcal(url)))); store();
      status = { at: Date.now(), ok: true, n: FEED.length };
    } catch (e) {
      status = { at: Date.now(), ok: false, err: icalError(e.message) };
    } finally { busy = null; }
    listeners.forEach(fn => fn());
  })();
  return busy;
}

// ---------- Kurse mit Belegung (öffentliche Schnittstelle, ohne Anmeldung; CORS erlaubt) ----------
// Für die Details von Crossfit und Endurance: Belegung, Warteliste, ab wann die Anmeldung offen ist. Die Studio-ID steht in der Adresse des Stundenplans
// (Einstellungen › teamupStudio, …/p/{ID}-name/…), nie im Code. Zwischenspeicher je Tag (lokal, 30 Tage zurück, services.js), Belegung nach 2 Minuten neu, vergangene Tage nur einmal.
const CLASSES = "teamup-classes", CL_FRESH = 2 * 60e3;
export const studioId = () => serviceOn("teamup") && /\/p\/(\d+)/.exec(String(getSetting("teamupStudio", TEAMUP_STUDIO)))?.[1] || "";
let classes = {};
try { classes = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(CLASSES) || "{}") || {}).filter(([k]) => kept(k))); } catch { classes = {}; }
const clBusy = new Map(), clListeners = [], clFailed = new Map(), CL_RETRY = 60e3; // nach einem Fehler (kein Netz) denselben Tag erst nach einer Minute wieder abrufen: sonst lädt jede Meldung (onClasses) gleich neu, eine Endlosschleife
export const onClasses = fn => { clListeners.push(fn); };
const ms = s => Date.parse(s) || 0;
// Kurs zum eigenen Termin: gleiche Startzeit, Name passend zur Art. Crossfit: Workouts of the Day und TeamWODs („WOD“, „TeamWOD“), nie Endurance;
// Endurance: nur Endurance-Kurse („Endurance WOD“); Yoga: Yoga-Kurse
const KIND_RE = { crossfit: /^(?!.*endurance).*wod/i, endurance: /endurance/i, yoga: /yoga/i };
export const classKind = (name, kind) => !!KIND_RE[kind]?.test(name || "");
export function classFor(day, start, kind) {
  const c = classes[isoOf(day)], [h, m] = String(start || "").split(":").map(Number);
  if (!c || !KIND_RE[kind] || isNaN(h)) return null;
  const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m || 0).getTime();
  return c.list.find(x => x.start === t && KIND_RE[kind].test(x.name)) || null;
}
// Alle Kurse dieser Art an dem Tag (für „Kein Kurs um 15:00“ mit den Zeiten des Tages); null, solange der Tag nicht geladen ist
export function classesOn(day, kind) {
  const c = classes[isoOf(day)];
  return c && KIND_RE[kind] ? c.list.filter((x, i, l) => KIND_RE[kind].test(x.name) && l.findIndex(y => y.id === x.id) === i).sort((a, b) => a.start - b.start) : null; // jeder Kurs nur einmal (ältere Zwischenspeicher hatten Doppel)
}
// In der Android-Hülle die Teamup-App (am Gerät geprüft), im Browser die Kursseite (leitet weiter)
// Kurse eines Tages direkt setzen (Selbsttest; list wie aus loadClasses, null entfernt den Tag)
export const setClassesDay = (k, list) => { if (list) classes[k] = { at: Date.now(), list }; else delete classes[k]; };
export const classLink = id => `https://goteamup.com/p/${studioId()}/e/${id}/`; // in der Android-Hülle macht applinks.js daraus den Link in die Teamup-App
// Adresse für die alte Teamup-App (com.goteamup.app.customer) zu einem goteamup.com-Link: Kurs (/p/{Studio}…/e/{Kurs}…) oder Stundenplan des Studios; sonst null
export function teamupAppUrl(href) {
  const m = /^https?:\/\/(?:www\.)?goteamup\.com\/p\/(\d+)[^/?#]*(?:\/e\/(\d+))?/i.exec(String(href));
  if (!m) return null;
  const ev = m[2] || /[?&]e=(\d+)/.exec(String(href))?.[1]; // Feed-Links: …/c/schedule?e={Kurs}&date=…
  return `teamup:///business/${m[1]}/schedule${ev ? `/event/${ev}` : ""}`;
}
// Noch gültig? Nach Ende des Tages abgerufen: endgültig, sonst zwei Minuten
const clFresh = k => !!classes[k] && (classes[k].at >= new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + 1).getTime() || Date.now() - classes[k].at < CL_FRESH);
// Tage laden, falls nötig (ein Abruf für die ganze Spanne); meldet sich danach bei onClasses mit jedem Tag
export function loadClasses(days) {
  const id = studioId();
  const keys = [...new Set(days.map(isoOf))].filter(k => !clBusy.has(k) && !clFresh(k) && !(Date.now() - (clFailed.get(k) || 0) < CL_RETRY)).sort();
  if (!id || !keys.length) return Promise.resolve();
  const from = new Date(+keys[0].slice(0, 4), +keys[0].slice(5, 7) - 1, +keys[0].slice(8, 10)), last = keys.at(-1);
  const to = new Date(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10) + 1);
  const p = (async () => {
    try {
      const list = [];
      let url = `https://goteamup.com/api/v2/events?${new URLSearchParams({ provider_ids: id, starts_at_gte: from.toISOString(), starts_at_lte: new Date(to - 1000).toISOString(), page_size: "100" })}`; // starts_at_lt kennt die Schnittstelle nicht (liefert dann alles)
      for (let page = 0; url && page < 10; page++) { // mehrere Seiten, falls es viele Kurse sind
        const r = await fetch(url, { cache: "no-store", headers: { "Teamup-Provider-ID": id } });
        if (!r.ok) throw new Error(T("Antwort {0}", r.status));
        const j = await r.json();
        list.push(...(j.results || []));
        url = j.next || "";
      }
      const at = Date.now(); // jeder Tag der Spanne neu (auch die zwischen den angefragten): sonst kämen Kurse doppelt in eine alte Liste
      for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) classes[isoOf(d)] = { at, list: [] };
      for (const x of list) {
        if (x.status && x.status !== "active") continue;
        const s = ms(x.starts_at), k = isoOf(new Date(s));
        if (classes[k]?.list.some(y => y.id === x.id)) continue;
        classes[k]?.list.push({ id: x.id, name: x.name || "", start: s, end: ms(x.ends_at), n: x.attending_count || 0, max: x.max_occupancy || 0, wait: x.waiting_count || 0, opens: ms(x.registrations_open_at), closes: ms(x.registrations_close_at), cancel: ms(x.late_cancel_deadline) });
      }
      try { localStorage.setItem(CLASSES, JSON.stringify(Object.fromEntries(Object.entries(classes).filter(([k]) => kept(k))))); } catch {} // ältere Tage bleiben nur bis zum Neustart im Speicher
      keys.forEach(k => clFailed.delete(k));
    } catch { keys.forEach(k => clFailed.set(k, Date.now())); } // ohne Verbindung bleibt der letzte Stand (oder nichts)
    finally { keys.forEach(k => clBusy.delete(k)); }
    keys.forEach(k => clListeners.forEach(fn => fn(k)));
  })();
  keys.forEach(k => clBusy.set(k, p));
  return p;
}
