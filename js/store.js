// Einstellungen (Schalter, Reihenfolgen, eigene Werte), lokal gespeichert unter "settings-v1"
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ganz unten in der Abhängigkeitskette: importiert nichts.
// Zwischenspeicher gilt nur, solange der gespeicherte Text gleich ist: Kommt ein neuer Stand vom Server oder aus einem anderen Tab, wird neu gelesen.
let settingsCache = null, settingsRaw;
const readSettings = () => {
  const raw = readStore("settings-v1");
  if (!settingsCache || raw !== settingsRaw) { settingsRaw = raw; try { settingsCache = JSON.parse(raw || "{}") || {}; } catch { settingsCache = {}; } }
  return settingsCache;
};
export const getSetting = (key, def) => { const s = readSettings(); return key in s ? s[key] : def; };
export const setSetting = (key, val) => {
  const s = readSettings();
  if (val === undefined) { if (!(key in s)) return; delete s[key]; } else s[key] = val;
  bumpData();
  try { saveLocal("settings-v1", JSON.stringify(s)); settingsRaw = localStorage.getItem("settings-v1"); settingsCache = JSON.parse(settingsRaw || "{}") || {}; } catch {}
};

// ---------- Zusammenführen (Dreiwegevergleich) ----------
// base: der gemeinsame frühere Stand; mine/theirs: zwei Stände, die beide davon ausgingen. Was nur eine Seite geändert hat, gilt; was eine Seite gelöscht und die andere
// nicht angefasst hat, ist weg; ändern beide denselben Wert, gilt mine, wenn preferMine, sonst theirs. Objekte je Schlüssel, Listen je Element (id, name oder Inhalt).
// Ohne base (unbekannt) bleibt alles, was eine Seite hat. So kann kein Gerät und kein Tab mit altem Stand die Änderungen anderer überschreiben.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isObj = x => x != null && typeof x === "object" && !Array.isArray(x);
const elemId = x => isObj(x) ? (x.id != null ? "i:" + x.id : x.name != null ? "n:" + x.name : "j:" + JSON.stringify(x)) : "p:" + JSON.stringify(x);
export function merge3(base, mine, theirs, preferMine = true) {
  if (same(mine, theirs)) return mine;
  if (base !== undefined && same(mine, base)) return theirs;
  if (base !== undefined && same(theirs, base)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const inM = k in mine, inT = k in theirs, inB = k in b;
      if (inM && inT) out[k] = merge3(inB ? b[k] : undefined, mine[k], theirs[k], preferMine);
      else if (inM) { if (!(inB && same(mine[k], b[k]))) out[k] = mine[k]; } // die andere Seite hat es gelöscht und es wurde hier nicht geändert: weg
      else if (!(inB && same(theirs[k], b[k]))) out[k] = theirs[k];
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const B = Array.isArray(base) ? new Map(base.map(x => [elemId(x), x])) : new Map(), M = new Map(mine.map(x => [elemId(x), x])), T = new Map(theirs.map(x => [elemId(x), x]));
    const mineMoved = !Array.isArray(base) || !same([...M.keys()].filter(id => B.has(id)), [...B.keys()].filter(id => M.has(id)));
    const order = [...new Set(mineMoved ? [...M.keys(), ...T.keys()] : [...T.keys(), ...M.keys()])]; // Reihenfolge der Seite, die umsortiert hat
    const out = [];
    for (const id of order) {
      const inM = M.has(id), inT = T.has(id), inB = B.has(id);
      if (inM && inT) out.push(merge3(inB ? B.get(id) : undefined, M.get(id), T.get(id), preferMine));
      else if (inM) { if (!(inB && same(M.get(id), B.get(id)))) out.push(M.get(id)); }
      else if (!(inB && same(T.get(id), B.get(id)))) out.push(T.get(id));
    }
    return out;
  }
  return preferMine ? mine : theirs;
}

// ---------- Gespeicherte Werte je Tab ----------
// readStore merkt sich, welchen Stand dieser Tab gelesen hat. Hat sich der gespeicherte Stand seitdem geändert (anderer Tab, Server), führt saveLocal
// die eigene Änderung damit zusammen, statt ihn zu überschreiben, und lädt danach die Daten im Speicher neu (onStoreReload).
const tabRaw = {}, reloaders = {};
export const readStore = key => { let raw = null; try { raw = localStorage.getItem(key); } catch {} tabRaw[key] = raw; return raw; };
export const onStoreReload = (key, fn) => { (reloaders[key] ||= []).push(fn); };
export const reloadStore = key => { (reloaders[key] || []).forEach(f => f()); }; // Stand von außen geändert: Daten im Speicher neu laden
const parseRaw = raw => { if (raw == null) return undefined; try { return JSON.parse(raw); } catch { return undefined; } };
// Datenstand: zählt jede Änderung an Terminen, Aufgaben, Vorlagen oder Einstellungen hoch. Wer etwas zwischenspeichert (z. B. der Suchindex), vergleicht damit.
export let DATA_V = 0;
export const bumpData = () => { DATA_V++; };

// Werte, die mit der Datenbank abgeglichen werden (db.js). saveLocal schreibt lokal, merkt sich den Zeitpunkt der Änderung ("db-meta") und meldet sie dem Abgleich.
// Nur diese Schlüssel gehen in die Datenbank; Oberflächenzustand (box-open, theme, ag-grid …) und Zwischenspeicher (teamup-feed, fired) bleiben lokal.
export const SYNC_KEYS = ["tasks-v2", "extra-entries", "hide-dummy", "settings-v1", "task-lists", "cal-colors-v1", "templates-v1", "icon-rules-v2", "icon-off-v1", "btwb-sex", "ical-cache"];
export const NO_BACKUP = ["btwb-sex", "ical-cache"]; // abgeglichen, aber nie in Sicherungen: Angaben über andere Personen (btwb.js), beim Abmelden von BTWB müssen sie überall weg sein; Termine abonnierter Kalender (abo.js) kommen beim nächsten Abruf wieder
const readMeta = () => { try { return JSON.parse(localStorage.getItem("db-meta") || "{}"); } catch { return {}; } };
export const getStamp = key => readMeta()[key] || 0;
export const setStamp = (key, t) => { const m = readMeta(); m[key] = t; try { localStorage.setItem("db-meta", JSON.stringify(m)); } catch {} };
let saveHook = null;
export const setSaveHook = fn => { saveHook = fn; }; // db.js meldet sich hier an (eine importierte Variable darf nur ihre eigene Datei zuweisen)
// Jeder Task und jeder Termin braucht eine eigene, eindeutige ID (je Eintrag ein Dokument in der Datenbank). Fehlende oder doppelte IDs (Kopien mit {...x}) bekommen eine neue; die erste behält ihre.
export function ensureIds(list, prefix) {
  const seen = new Set(); let changed = false;
  list.forEach(x => {
    if (x.id == null || seen.has(String(x.id))) { x.id = prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); changed = true; }
    seen.add(String(x.id));
  });
  return changed;
}
// Gelöschte Tasks und Termine ausdrücklich merken. Jeder Tab weiß, welche IDs seine eigene Liste zuletzt hatte (seen); fehlt beim Speichern eine davon,
// hat dieser Tab sie gelöscht ("db-deleted"). Nur diese IDs löscht der Abgleich auf dem Server. Fehlt einer Liste etwas, das sie nie hatte
// (veralteter Tab, alter Stand), bleibt es erhalten. Am 2026-12-22 hat genau das 98 Termine gelöscht.
const seen = {};
const readDeleted = () => { try { return JSON.parse(localStorage.getItem("db-deleted") || "{}"); } catch { return {}; } };
const writeDeleted = d => { try { localStorage.setItem("db-deleted", JSON.stringify(d)); } catch {} };
export const deletedIds = key => new Set(readDeleted()[key] || []);
export function trackIds(key, list, saving = true) { // saving: die Liste dieses Tabs wird gespeichert; sonst kam sie von außen (Laden, anderes Gerät oder Tab)
  const now = new Set(list.map(x => String(x.id))), d = readDeleted(), del = new Set(d[key] || []);
  if (saving && seen[key]) seen[key].forEach(id => { if (!now.has(id)) del.add(id); });
  now.forEach(id => del.delete(id)); // wieder da (z. B. Rückgängig): nicht mehr gelöscht
  seen[key] = now;
  if (del.size || d[key]) { d[key] = [...del]; writeDeleted(d); }
}
export function clearDeleted(key, ids) { // auf dem Server gelöscht: nicht mehr vormerken
  const d = readDeleted(); if (!d[key]) return;
  const rm = new Set(ids.map(String)); d[key] = d[key].filter(id => !rm.has(id)); writeDeleted(d);
}
export const saveLocal = (key, value) => {
  let merged = false;
  if (SYNC_KEYS.includes(key) && key in tabRaw) {
    const cur = localStorage.getItem(key), base = tabRaw[key];
    if (cur !== base && cur !== value && cur != null) { // seit dem Lesen hat jemand anders gespeichert: nur die eigene Änderung übernehmen
      const m = merge3(parseRaw(base), parseRaw(value), parseRaw(cur), true);
      if (m !== undefined) { value = JSON.stringify(m); merged = true; }
    }
  }
  localStorage.setItem(key, value); tabRaw[key] = value;
  if (SYNC_KEYS.includes(key)) { setStamp(key, Date.now()); saveHook?.(key, value); }
  if (merged) reloadStore(key);
};
