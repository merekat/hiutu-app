// Sprachfenster allein, über dem Startbildschirm: Mikrofon im Widget (VoiceActivity.java lädt dieselbe Seite durchsichtig, style.css .is-overlay zeigt nur das Fenster)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Im Browser zum Ansehen: index.html?overlay (sketch.html). Speichern geht den normalen Weg: gleicher Speicher wie die App, eine zugleich offene App übernimmt es über „storage“ (start.js).
import { dbStatus, dbWritten } from "db";
import { startDictation } from "dictate";
import { planAlarms } from "notify";
import { sheetOpen } from "sheet";
const OV = window.HiutuOverlay || (document.documentElement.classList.contains("is-overlay") ? { mode: () => new URLSearchParams(location.search).get("overlay") || "mic", closing: () => false, hide() {}, close: () => parent.postMessage("overlay-closed", "*") } : null);
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run() {
  if (!OV.closing()) { // schon geschlossen und nur neu geladen (Einstellungen vom Server, start.js): nicht noch einmal aufgehen
    for (let i = 0; i < 60 && OV.ready?.() === false; i++) await wait(16); // bis der Startbildschirm das Fenster nicht mehr bewegt (VoiceActivity)
    startDictation({ task: OV.mode() === "mic:task" }); // mic:task = beginnt als Task (Tasks-Widget)
    while (sheetOpen) await wait(80);
    await wait(380); // Ausblenden zu Ende laufen lassen
  }
  OV.hide(); // Startbildschirm wieder frei; der Rest läuft unsichtbar zu Ende (höchstens 10 s, VoiceActivity)
  await planAlarms(true).catch(() => {}); // Widgets und Alarme
  await wait(800); // Speichern sammelt 0,7 s (db.js)
  if (dbStatus().linked) await dbWritten().catch(() => {});
  OV.close();
}
if (OV) setTimeout(run, 0);
