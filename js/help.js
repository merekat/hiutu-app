// Tastenkürzel: Übersicht als Seite der Einstellungen (settings.js zeichnet sie, „?“ öffnet sie dort)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Außerdem localizeStatic(): übersetzt die festen Texte aus index.html (start.js ruft es vor der ersten Ansicht auf).
import { desk } from "dom";
import { RTL, T } from "i18n";
// Tastennamen: "Umschalt ← →" → einzelne Tasten, jede für sich übersetzt (Strg → Ctrl …)
const keys = k => k.split(" ").map(x => /^(Strg|Umschalt|Leertaste|Entf)$/.test(x) ? T(x) : x).join(" ");
const GROUPS = [
  ["Drei Spalten", [["N", "Plus-Menü öffnen"], ["T", "Zurück zu heute"], [RTL ? "→ ←" : "← →", "Plan: vor und zurück"], ["W M", "Plan: Woche oder Monat zeigen"], ["Umschalt ← →", "Agenda: Tag wechseln"], ["P", "Tasks einplanen"], ["V", "Vorlagen einplanen"], ["E", "Erledigte Tasks zeigen"], ["/", "Suche"], [",", "Einstellungen"], ["Tab Enter", "Eintrag öffnen"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"], ["Esc", "Rückgängig, Fenster schließen"], ["Strg Z", "Schritt für Schritt rückgängig (mehrfach)"], ["?", "Diese Übersicht"]]],
  ["Überall", [["1 2 3", "Agenda · Plan · Tasks"], ["← →", "Seite wechseln"], ["+", "Plus-Menü öffnen"], ["Esc", "Rückgängig, Fenster schließen"], ["Strg Z", "Schritt für Schritt rückgängig (mehrfach)"], ["?", "Diese Übersicht"]]],
  ["Agenda", [["Umschalt ← →", "Tag wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Enter", "Eintrag öffnen"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Plan", [["Umschalt ← →", "Woche wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Tasks", [["↑ ↓", "Liste auf- und zuklappen"], ["Enter", "offene Liste sperren"], ["↑ ↓", "gesperrt: Eintrag wählen"], ["Enter", "gesperrt: erledigt"], ["Leertaste", "gesperrt: bearbeiten"], ["S", "gesperrt: Stern setzen"], ["Entf", "gesperrt: löschen"], ["Esc", "Sperre lösen"], ["N", "schnell neue Aufgabe"]]],
  ["Menü", [["Tab", "nächstes Feld"], ["Esc", "Auswahlfenster, dann Menü schließen"], ["Enter", "speichern (im Titel)"], ["Strg Enter", "speichern (überall)"], ["← →", "Termin ⇄ Tasks (leerer Titel, mit Alt immer)"], ["← →", "in Icon- und Chip-Reihen wandern"]]],
];
// Nebeneinander (desktop.js) gelten andere Tasten als mit Reitern: nur die jeweils gültigen Gruppen
export const helpGroups = () => GROUPS.filter(([h]) => desk() ? !["Überall", "Agenda", "Plan"].includes(h) : h !== "Drei Spalten").map(([h, rows]) => [T(h), rows.map(([k, t]) => [keys(k), T(t)])]);

// Feste Texte aus index.html (Knopfbeschriftungen, aria-label, title, placeholder) in die gewählte Sprache; der deutsche Text bleibt im Markup die Quelle.
// Nur Elemente außerhalb von #view: alles dort zeichnen die Ansichten selbst. data-view und IDs bleiben unberührt.
export function localizeStatic() {
  const els = [...document.querySelectorAll("body > header, body > nav")].flatMap(r => [r, ...r.querySelectorAll("*")]);
  for (const el of els) {
    for (const a of ["aria-label", "title", "placeholder"]) if (el.hasAttribute(a)) el.setAttribute(a, T(el.getAttribute(a)));
    if (el.matches("button, [role=tab]")) for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), T(n.nodeValue.trim()));
  }
}
