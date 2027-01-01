// Start: erste Ansicht zeigen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Einstiegspunkt: lädt alle Module (auch die, die nur Ereignisse anmelden) und startet erst danach. Er wird von keinem anderen Modul importiert, läuft also als letztes.
import "debug";
import { localizeStatic } from "help";
import "task-gestures";
import "month";
import "dnd";
import { launched } from "notify";
import "background";
import "overlay";
import "search";
import "panels";
import "agenda";
import "settings";
import { initGate } from "gate";
import "icsin";
import "applinks";
import "dictate";
import "desktop";
import { CACHE, loadSubs, onSubs } from "abo";
import { adoptFeed, isoDay, layerCount } from "core";
import { dbStatus, initDb, ITEM_KEYS, onDb, onRemote, setAutoChange } from "db";
import { detailOpen } from "detail";
import { monthOpen } from "month";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { settingsOpen } from "settings";
import { desk, tabs } from "dom";
import { sheetOpen } from "sheet";
import { clockTick, show, trayOpen, VIEW_HASH } from "shell";
import { getSetting, reloadStore, SYNC_KEYS } from "store";
import { loadAllIcons, onAllIcons } from "icons";
import { FEED, loadFeed, onFeed } from "teamup";
import "quota";
import { cancelAdd, onlyRolled, rolloverTasks } from "tasks";
import { VIEWS } from "views";
// Rahmen (--bw, 1,5px) auf ganze Bildschirmpixel runden: bei 100 % oder 125 % Skalierung zeichnet der Browser halbe Pixel sonst verschwommen
const snapBorders = () => {
  const r = devicePixelRatio || 1;
  document.documentElement.style.setProperty("--bw", Math.max(1, Math.floor(1.5 * r + .25)) / r + "px");
  matchMedia(`(resolution: ${r}dppx)`).addEventListener("change", snapBorders, { once: true }); // Zoom oder anderer Bildschirm
};
snapBorders();
const initial = Object.keys(VIEW_HASH).find(v => VIEW_HASH[v] === location.hash.slice(1));
const DEFAULT_VIEW = getSetting("startView", "today"); // Startseite (Einstellungen): today | week | future
setAutoChange(onlyRolled);
rolloverTasks(); // Aufgaben vom Vortag (oder länger) nachziehen, bevor etwas gezeichnet wird
localizeStatic(); // feste Texte aus index.html in die gewählte Sprache
if (!launched || !await launched) show(desk() ? "week" : VIEWS[initial] ? initial : DEFAULT_VIEW);

// Tageswechsel, während die App offen ist: einmal pro Minute prüfen und beim Zurückkehren in die App
let lastDay = isoDay(new Date());
function checkDayChange() {
  const d = isoDay(new Date());
  if (d === lastDay) return;
  lastDay = d;
  if (rolloverTasks() && !sheetOpen && !detailOpen) show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
}
setInterval(checkDayChange, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkDayChange(); loadFeed(); loadSubs(); } });

// Uhrzeit: vergangene, laufende und nächste Termine und die Jetzt-Linie nachziehen, sobald eine neue Minute beginnt (Plan und Agenda),
// und sofort beim Zurückkehren in die App (im Hintergrund laufen keine Zeitgeber). Nicht, solange ein Menü offen ist, gezogen oder getippt wird
setInterval(() => clockTick(), 5000);
document.addEventListener("visibilitychange", () => clockTick());

// Teamup-Feed (nur mit Adresse in den Einstellungen): beim Start und beim Zurückkehren abrufen, danach neu zeichnen
// Anmeldungen ohne eigenen Termin bekommen einen (core.js, adoptFeed); mit Abgleich erst, wenn die Termine vom Server da sind, sonst entstünden Doppel
const dataReady = () => { const d = dbStatus(); return !d.linked || (d.state === "in" && d.lastSync > 0); };
onFeed(() => { if (dataReady()) adoptFeed(FEED); if (!sheetOpen && !detailOpen) show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); });
onDb(() => { if (dataReady() && adoptFeed(FEED) && !sheetOpen && !detailOpen) show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); });
// alle Font-Awesome-Icons kurz nach dem Start nachladen; danach neu zeichnen, falls Einträge Icons aus dem großen Satz tragen
onAllIcons(() => { if (!sheetOpen && !detailOpen) show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); });
setTimeout(loadAllIcons, 1200);
loadFeed();
// Abonnierte Kalender (abo.js): wie der Teamup-Feed; offen dazu alle 15 Minuten
onSubs(() => { renderPending = true; catchUp(); });
setInterval(() => { if (!document.hidden) loadSubs(); }, 15 * 60e3);

// Datenbank: war das Gerät schon verbunden, melden wir uns still wieder an. Ändert ein anderes Gerät Daten:
// Tasks und Termine kommen sofort in die Listen im Speicher und die Ansicht wird neu gezeichnet, sobald kein Menü offen ist;
// andere Werte (Einstellungen, Vorlagen …) laden die Seite neu, sobald nichts gerade bearbeitet wird.
let remotePending = false, renderPending = false;
const idle = () => !sheetOpen && !detailOpen && !settingsOpen && !panelOpen && !searchOpen && !monthOpen && !trayOpen && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName);
const catchUp = () => {
  if (remotePending) { if (idle()) location.reload(); return; }
  if (renderPending && !sheetOpen && !detailOpen) { renderPending = false; show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); }
};
const fromOutside = keys => { // Stand vom Server oder aus einem anderen Tab: Daten im Speicher sofort neu laden, dann neu zeichnen bzw. (Einstellungen …) neu laden
  keys.forEach(reloadStore);
  if (keys.every(k => k in ITEM_KEYS || k === "btwb-sex" || k === CACHE)) renderPending = true; else remotePending = true;
  catchUp();
};
onRemote(fromOutside);
setInterval(catchUp, 2000);
// Anderer Tab derselben Adresse hat Tasks oder Termine gespeichert: sofort in die eigene Liste übernehmen (sonst speichert dieser Tab später einen veralteten Stand)
addEventListener("storage", e => { if (SYNC_KEYS.includes(e.key)) fromOutside([e.key]); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) catchUp(); }); // Hintergrund-Tabs drosseln Zeitgeber: beim Zurückkehren gleich nachziehen
initDb();
initGate(); // Anmelden und Registrieren, solange niemand angemeldet ist
loadSubs();


// Zurück-Geste in der Android-Hülle: schließt das oberste Menü (Verlaufseintrag, core.js layerOpen); ohne offenes Menü geht die App in den Hintergrund wie jede Android-App
window.Capacitor?.Plugins?.App?.addListener?.("backButton", () => { if (cancelAdd()) return; if (layerCount()) history.back(); else window.Capacitor.Plugins.App.minimizeApp(); }); // Zurück: erst die Eingabe in einer Liste abbrechen (wie Esc)
