// Tastenkürzel-Hilfe: „?“ zeigt eine Übersicht
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { layerClosed, layerOpen } from "core";
import { detailOpen } from "detail";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { reduced, sheetOpen } from "sheet";
export let helpOpen = false;
const HELP = [
  ["Überall", [["1 2 3", "Agenda · Plan · Tasks"], ["← →", "Seite wechseln"], ["+", "Plus-Menü öffnen"], ["Esc", "Rückgängig, Fenster schließen"], ["Strg Z", "Schritt für Schritt rückgängig (mehrfach)"], ["?", "Diese Übersicht"]]],
  ["Agenda", [["Umschalt ← →", "Tag wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Enter", "Eintrag öffnen"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Plan", [["Umschalt ← →", "Woche wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Tasks", [["↑ ↓", "Liste auf- und zuklappen"], ["Enter", "offene Liste sperren"], ["↑ ↓", "gesperrt: Eintrag wählen"], ["Enter", "gesperrt: erledigt"], ["Leertaste", "gesperrt: bearbeiten"], ["S", "gesperrt: Stern setzen"], ["Entf", "gesperrt: löschen"], ["Esc", "Sperre lösen"], ["N", "schnell neue Aufgabe"]]],
  ["Menü", [["Tab", "nächstes Feld"], ["Esc", "Auswahlfenster, dann Menü schließen"], ["Enter", "speichern (im Titel)"], ["Strg Enter", "speichern (überall)"], ["← →", "Termin ⇄ Tasks (leerer Titel, mit Alt immer)"], ["← →", "in Icon- und Chip-Reihen wandern"]]],
];
const $help = document.createElement("div");
$help.className = "help-scrim";
$help.hidden = true;
$help.innerHTML = `<div class="help" role="dialog" aria-label="Tastenkürzel"><button type="button" class="sh-x help-x" aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div class="help-head"><b>Tastenkürzel</b></div>${
  HELP.map(([h, rows]) => `<section><h3>${h}</h3>${rows.map(([k, t]) => `<div class="help-row"><span>${k.split(" ").map(x => `<kbd>${x}</kbd>`).join("")}</span><span>${t}</span></div>`).join("")}</section>`).join("")
}</div>`;
document.body.appendChild($help);
export function openHelp() {
  if (helpOpen) return;
  helpOpen = true;
  $help.hidden = false;
  layerOpen("help", closeHelp);
  if (!reduced()) $help.firstElementChild.animate([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2, .9, .25, 1)" });
}
function closeHelp() {
  if (!helpOpen) return;
  helpOpen = false;
  layerClosed("help");
  $help.hidden = true;
}
$help.addEventListener("click", e => { if (e.target === $help || e.target.closest(".help-x")) closeHelp(); });
// Capture, damit offen nichts anderes auf Tasten reagiert
document.addEventListener("keydown", e => {
  if (helpOpen) {
    if (e.key === "Escape" || e.key === "?" || e.key === "Enter") closeHelp();
    e.preventDefault(); e.stopImmediatePropagation();
    return;
  }
  if (e.key !== "?" || e.altKey || e.ctrlKey || e.metaKey || sheetOpen || detailOpen || panelOpen || searchOpen || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  e.preventDefault();
  openHelp();
}, true);
