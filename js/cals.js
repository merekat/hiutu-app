// Kalender: feste ID (Schlüssel in allen Daten), änderbarer Name, Farbe, Reihenfolge, Ein-/Ausblenden, Symbol
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Die eingebauten Kalender haben ihren ursprünglichen Namen als ID (z. B. "Sport"); Termine, Vorlagen und Einstellungen speichern immer die ID.
// Angezeigt wird calName(id): der eigene Name aus den Einstellungen, sonst die ID. Umbenennen ändert also nur die Anzeige, nie die Daten.
import { getSetting, setSetting } from "store";
import { LANG } from "i18n";

export const CAL_COLORS = { Sport: "#8ab4f8", Arbeit: "#c9ccd3", Privat: "#7fd1b9", Tasks: "#e45f90", Seminare: "#a9aeb9", Reisen: "#f2c35b", Geburtstage: "#f7c52d" };
export const ALLDAY_CAL = "Geburtstage"; // Termine dieses Kalenders sind immer ganztägig
// Fallback-Icon je Kalender, wenn ein Termin kein eigenes hat; Seminare gehört zu Arbeit und erbt dessen Fallback-Icon
const CAL_PARENT = { Seminare: "Arbeit" };
export const CAL_ICONS = { Seminare: "🎓", Reisen: "🚅", Tasks: "🔔", Arbeit: "💼", Geburtstage: "🎂" };
export const FIXED_CAL_ICON = { Geburtstage: "🎂" }; // diese Kalender haben immer ihr Icon, egal was im Titel steht (nur ein eigenes Icon geht vor)

// Eigene Kalender { id: Farbe } kommen in CAL_COLORS; eingebaute lassen sich nur entfernen (calRemoved), nicht wirklich löschen
Object.assign(CAL_COLORS, getSetting("customCals", {}));
export const customCals = () => getSetting("customCals", {});
export const isCustomCal = id => id in customCals();
export const calRemoved = () => new Set(getSetting("calRemoved", []));
// Anzeigename der eingebauten Kalender in der gewählten Sprache (Englisch); die ID bleibt deutsch
const EN_CAL = { Privat: "Personal", Arbeit: "Work", Geburtstage: "Birthdays", Seminare: "Seminars", Reisen: "Travel" };
const defName = id => LANG === "en" && EN_CAL[id] || id;
export const calName = id => getSetting("calNames", {})[id] || defName(id);
export const calNameTaken = (name, except) => Object.keys(CAL_COLORS).some(id => id !== except && calName(id).toLowerCase() === name.trim().toLowerCase());
export function renameCalendar(id, name) { const o = { ...getSetting("calNames", {}) }; if (!name.trim() || name.trim() === id || name.trim() === defName(id)) delete o[id]; else o[id] = name.trim(); setSetting("calNames", o); }
// Reihenfolge (Standard unten); Tasks steht immer zuletzt
export const calOrder = () => {
  const o = getSetting("calOrder", ["Privat", "Sport", "Arbeit", "Seminare", "Reisen", "Geburtstage"]), rm = calRemoved();
  const all = [...o.filter(c => c in CAL_COLORS), ...Object.keys(CAL_COLORS).filter(c => !o.includes(c))].filter(c => c !== "Tasks" && !rm.has(c));
  return rm.has("Tasks") ? all : [...all, "Tasks"];
};
export const calHidden = () => new Set([...getSetting("calHidden", []), ...calRemoved()]);
export function addCalendar(name, color) {
  const id = "cal-" + Date.now().toString(36);
  setSetting("customCals", { ...customCals(), [id]: color }); CAL_COLORS[id] = color;
  renameCalendar(id, name);
  setSetting("calOrder", [...calOrder().filter(c => c !== "Tasks"), id]);
  return id;
}
// Entfernen; liefert, was "Rückgängig" zum Wiederherstellen braucht
export function removeCalendar(id) {
  const before = { custom: { ...customCals() }, removed: [...calRemoved()], order: getSetting("calOrder", null) };
  if (isCustomCal(id)) { const o = { ...customCals() }; delete o[id]; setSetting("customCals", o); delete CAL_COLORS[id]; }
  else setSetting("calRemoved", [...calRemoved(), id]);
  return () => { setSetting("customCals", before.custom); Object.assign(CAL_COLORS, before.custom); setSetting("calRemoved", before.removed); if (before.order) setSetting("calOrder", before.order); };
}
export const calIcon = c => { const i = getSetting("calIcons", {})[c]; return i === undefined ? CAL_ICONS[c] || CAL_ICONS[CAL_PARENT[c]] : i || undefined; }; // "" = bewusst kein Kalender-Symbol (dann gilt das Titel-Symbol)
