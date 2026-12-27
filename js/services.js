// Integrationen (Einstellungen › Verbundene Apps): welche Dienste es gibt und welche gewählt sind. Ab Werk ist keiner gewählt.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: direkt über store, keine Oberfläche. Neuer Dienst: Eintrag hier, Seite "svc-{id}" und Zeile in settings.js; sein Modul fragt serviceOn, bevor es etwas abruft oder zeigt.
import { T } from "i18n";
import { getSetting, setSetting } from "store";
// had: Einstellungen, an denen man eine Einrichtung aus der Zeit vor der Auswahl erkennt (der Dienst gilt dann als gewählt)
// not: Dienste, die sich nicht zusammen verwenden lassen (gilt in beide Richtungen): Einschalten schaltet sie aus
// always: ohne Schalter, weil erst eine eingetragene Adresse etwas bewirkt (Kalender-Abos)
export const SERVICES = [
  { id: "ical", name: T("Kalender-Abos"), always: true, had: [], not: [] },
  { id: "teamup", name: "Teamup", had: ["teamupUrl", "teamupStudio"], not: [] },
  { id: "btwb", name: "Beyond the Whiteboard", had: ["btwbKey"], not: [] }
];
export const serviceOn = (id, list = SERVICES) => { const s = list.find(x => x.id === id); return !!(s?.always || getSetting("svc-" + id, !!s?.had?.some(k => String(getSetting(k, "")).trim()))); };
// Gewählte Dienste, die sich mit id ausschließen
export const serviceRivals = (id, list = SERVICES) => list.filter(s => s.id !== id && serviceOn(s.id, list) && (s.not?.includes(id) || list.find(x => x.id === id)?.not?.includes(s.id)));
export function setService(id, on, list = SERVICES) {
  if (on) serviceRivals(id, list).forEach(s => setSetting("svc-" + s.id, false));
  setSetting("svc-" + id, on);
}
// So lange halten die Dienste Vergangenes vor (Workouts, Ranking, Belegung). Älteres wird erst geladen, wenn man den Termin öffnet, und nicht gespeichert
export const KEEP_DAYS = 30;
export const kept = (k, now = new Date()) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS); return k >= `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }; // k = "2026-12-25"
