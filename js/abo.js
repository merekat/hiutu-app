// Abonnierte Kalender (iCal-Adressen von Google, Microsoft, Apple, Vereinen …): abrufen, zwischenspeichern, als nur lesbare Einträge liefern
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: wie teamup unter core, keine Oberfläche. Die Adressen sind Geheimnisse: Sie stehen nur in den Einstellungen (settings-v1, "subs"), nie im Code.
// subs = [{ id, url, cal: Kalender-ID, name?: eigener Name, notify?: Erinnerungen übernehmen }]
// Google, Microsoft und Apple sperren den Abruf aus Webseiten (CORS, bei Google am 2026-12-27 geprüft): Dort ruft nur die Android-App ab (auch im Hintergrund, SyncJob.java),
// andere Geräte bekommen den Zwischenspeicher "ical-cache" über den Abgleich. Er wird nur geschrieben, wenn sich an den Terminen etwas geändert hat.
import { fetchIcal, icalEntries, parseIcal } from "ical";
import { serviceOn } from "services";
import { bumpData, DATA_V, getSetting, onStoreReload, readStore, saveLocal, setSetting } from "store";

export const CACHE = "ical-cache", BACK = 60, AHEAD = 366, MAX = 1500; // so weit zurück und voraus (Tage), höchstens so viele Einträge je Abo (Firestore: 1 MB je Dokument)
const STATUS = "ical-status", FRESH = 5 * 60e3; // Stand des letzten Abrufs, nur auf diesem Gerät
export const subList = () => getSetting("subs", []);
const active = () => serviceOn("ical") ? subList() : [];

// { Abo-ID: Text aus { name, items } }: je Abo ein Text, damit beim Abgleich immer ein ganzer Stand gewinnt und nie zwei gemischt werden
let cache = {}, status = {}, parsed = new Map();
const readCache = () => { try { cache = JSON.parse(readStore(CACHE) || "{}") || {}; } catch { cache = {}; } parsed = new Map(); bumpData(); };
readCache(); onStoreReload(CACHE, readCache);
try { status = JSON.parse(localStorage.getItem(STATUS) || "{}") || {}; } catch {}
function stored(id) {
  if (!parsed.has(id)) { let v = null; try { v = JSON.parse(cache[id] || "null"); } catch {} parsed.set(id, v); }
  return parsed.get(id);
}
function writeCache(id, value) { // value null: Abo entfernt
  if (value == null) { if (!(id in cache)) return false; delete cache[id]; } else { if (cache[id] === value) return false; cache[id] = value; }
  parsed.delete(id); bumpData();
  try { saveLocal(CACHE, JSON.stringify(cache)); } catch {}
  return true;
}
const setStatus = (id, s) => { if (s) status[id] = s; else delete status[id]; try { localStorage.setItem(STATUS, JSON.stringify(status)); } catch {} };

// Eingefügte Adresse in die abrufbare Form bringen: webcal:// ist https://, Outlook gibt neben dem ICS-Link einen HTML-Link aus. "" = keine Adresse
export function cleanUrl(v) {
  const u = String(v || "").trim().replace(/^webcals?:\/\//i, "https://").replace(/^(https:\/\/outlook\.[^?#]*\/calendar)\.html(?=$|[?#])/i, "$1.ics");
  return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(u) ? u : "";
}
export const provider = url => { let h = ""; try { h = new URL(url).hostname; } catch {} return /(^|\.)google\.com$/.test(h) ? "Google" : /(^|\.)(outlook|office365|office)\.\w+$|(^|\.)live\.com$/.test(h) ? "Outlook" : /(^|\.)icloud\.com$/.test(h) ? "iCloud" : h.replace(/^www\./, ""); };
export const subName = s => s.name || stored(s.id)?.name || provider(s.url);
export const subInfo = s => ({ n: stored(s.id)?.items.length ?? null, status: status[s.id] || null }); // n null: noch nie geladen

// Einträge aller Abos im Format von EXTRA (core.js), dazu sub (Abo-ID). Gleiche Objekte, bis sich etwas ändert
let memo = [], memoV = -1;
export function subEntries() {
  if (memoV === DATA_V) return memo;
  memoV = DATA_V;
  return memo = active().flatMap(s => (stored(s.id)?.items || []).map(x => ({ ...x, calendar: s.cal, sub: s.id, notify: s.notify ? x.notify : undefined })));
}
// Kalendertext in den Zwischenspeicher; true = etwas hat sich geändert
export function storeIcal(id, text, today = new Date()) {
  const ev = parseIcal(text), at = x => x.dateEnd || x.date, t0 = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  let items = icalEntries(ev, undefined, { today, back: BACK, ahead: AHEAD }).entries.map(({ calendar, ...x }) => x).sort((a, b) => (a.date + (a.start || "") + a.ics).localeCompare(b.date + (b.start || "") + b.ics));
  if (items.length > MAX) items = [...items.filter(x => x.repeat || at(x) >= t0), ...items.filter(x => !x.repeat && at(x) < t0).reverse()].slice(0, MAX); // zu viele: Serien und Kommendes zuerst
  return writeCache(id, JSON.stringify({ name: ev.name || undefined, items }));
}

const listeners = [];
export const onSubs = fn => { listeners.push(fn); };
let busy = null;
// Abrufen: alle Abos, jedes höchstens alle 5 Minuten (force: sofort). Bei Fehler bleibt der letzte Stand stehen
export function loadSubs(force = false) {
  if (busy) return force ? busy.then(() => loadSubs(true)) : busy;
  const due = active().filter(s => force || Date.now() - (status[s.id]?.at || 0) >= FRESH);
  if (!due.length) return Promise.resolve();
  busy = Promise.all(due.map(async s => {
    try {
      const text = await fetchIcal(s.url);
      if (!subList().some(x => x.id === s.id)) return; // inzwischen entfernt
      storeIcal(s.id, text); setStatus(s.id, { at: Date.now(), ok: true });
    } catch (e) { setStatus(s.id, { at: Date.now(), ok: false, err: e.message }); }
  })).then(() => { busy = null; listeners.forEach(fn => fn()); });
  return busy;
}
// Neues Abo. Fehler: "url" (keine Adresse), "twice" (schon abonniert), "noical", "status …"; darf der Browser nicht abrufen ("net"), wird trotzdem abonniert (die Android-App holt es)
export async function addSub(input, cal) {
  const url = cleanUrl(input);
  if (!url) throw new Error("url");
  if (subList().some(s => s.url === url)) throw new Error("twice");
  let text = null;
  try { text = await fetchIcal(url); } catch (e) { if (e.message !== "net" || window.Capacitor?.isNativePlatform?.()) throw e; }
  const s = { id: "abo-" + Date.now().toString(36), url, cal };
  if (text != null) storeIcal(s.id, text);
  setStatus(s.id, text != null ? { at: Date.now(), ok: true } : { at: Date.now(), ok: false, err: "net" });
  setSetting("subs", [...subList(), s]);
  return s;
}
export function changeSub(id, patch) { setSetting("subs", subList().map(s => s.id === id ? { ...s, ...patch } : s)); }
// Entfernen; liefert die Funktion zum Wiederherstellen
export function removeSub(id) {
  const list = subList(), had = cache[id], st = status[id];
  setSetting("subs", list.filter(s => s.id !== id)); writeCache(id, null); setStatus(id, null);
  return () => { setSetting("subs", list); if (had) writeCache(id, had); setStatus(id, st); };
}
