// Vorlagen: häufige Termine (Leiste im Plan, Einstellungen > Vorlagen). Standardliste hier, Änderungen lokal unter "templates-v1"
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { bumpData, readStore, saveLocal } from "store";
import { T } from "i18n";

// Vorlagen: häufige Termine. Standardliste hier, danach in den Einstellungen änderbar (lokal gespeichert, "templates-v1")
const DEFAULT_TEMPLATES = [
    { title: T("Crossfit"), calendar: "Sport", status: "planned", dur: 60, notify: 45 },
    { title: T("Joggen"), calendar: "Sport", dur: 90, notify: 0 },
    { title: T("Einkaufen"), calendar: "Privat", dur: 45, notify: 0 },
    { title: T("Meal Prep"), calendar: "Privat", dur: 120, notify: 0 },
    { title: T("Call"), calendar: "Arbeit", dur: 30, notify: 0, icon: "📞" },
    { title: T("Friseur"), calendar: "Privat", dur: 30, notify: 60, icon: "💇🏻‍♂️" },
    { title: T("Zahnarzt"), calendar: "Privat", dur: 60, notify: 1440, icon: "🦷" },
];
let tplCache = null, tplRaw; // gilt, solange der gespeicherte Text gleich bleibt (sonst neu lesen: anderer Tab oder Konto)
export const loadTemplates = () => {
  const raw = readStore("templates-v1");
  if (tplCache && raw === tplRaw) return tplCache;
  tplRaw = raw; tplCache = null;
  try { const v = JSON.parse(raw); if (Array.isArray(v)) tplCache = v; } catch {}
  if (!tplCache) tplCache = DEFAULT_TEMPLATES.map(t => ({ ...t }));
  return tplCache;
};
export const saveTemplates = list => { bumpData(); try { saveLocal("templates-v1", JSON.stringify(list)); } catch {} tplCache = null; loadTemplates(); buildTemplates(); };
export const defaultTemplates = () => DEFAULT_TEMPLATES.map(t => ({ ...t }));
export let TEMPLATES = [];
export function buildTemplates() { TEMPLATES = loadTemplates(); }
