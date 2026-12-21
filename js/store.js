// Einstellungen (Schalter, Reihenfolgen, eigene Werte), lokal gespeichert unter "settings-v1"
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ganz unten in der Abhängigkeitskette: importiert nichts.
let settingsCache = null;
const readSettings = () => { if (!settingsCache) { try { settingsCache = JSON.parse(localStorage.getItem("settings-v1") || "{}"); } catch { settingsCache = {}; } } return settingsCache; };
export const getSetting = (key, def) => { const s = readSettings(); return key in s ? s[key] : def; };
export const setSetting = (key, val) => { const s = readSettings(); if (val === undefined) delete s[key]; else s[key] = val; bumpData(); try { saveLocal("settings-v1", JSON.stringify(s)); } catch {} };

// Datenstand: zählt jede Änderung an Terminen, Aufgaben, Vorlagen oder Einstellungen hoch. Wer etwas zwischenspeichert (z. B. der Suchindex), vergleicht damit.
export let DATA_V = 0;
export const bumpData = () => { DATA_V++; };

// Werte, die mit der Datenbank abgeglichen werden (db.js). saveLocal schreibt lokal, merkt sich den Zeitpunkt der Änderung ("db-meta") und meldet sie dem Abgleich.
// Nur diese Schlüssel gehen in die Datenbank; Oberflächenzustand (box-open, theme, ag-grid …) und Zwischenspeicher (teamup-feed, fired) bleiben lokal.
export const SYNC_KEYS = ["tasks-v2", "extra-entries", "hide-dummy", "settings-v1", "task-lists", "cal-colors-v1", "templates-v1", "icon-rules-v2", "icon-off-v1"];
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
export const saveLocal = (key, value) => { localStorage.setItem(key, value); if (SYNC_KEYS.includes(key)) { setStamp(key, Date.now()); saveHook?.(key, value); } };
