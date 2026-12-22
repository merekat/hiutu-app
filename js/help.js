// Tastenkürzel: Übersicht als Seite der Einstellungen (settings.js zeichnet sie, „?“ öffnet sie dort)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
export const HELP = [
  ["Überall", [["1 2 3", "Agenda · Plan · Tasks"], ["← →", "Seite wechseln"], ["+", "Plus-Menü öffnen"], ["Esc", "Rückgängig, Fenster schließen"], ["Strg Z", "Schritt für Schritt rückgängig (mehrfach)"], ["?", "Diese Übersicht"]]],
  ["Agenda", [["Umschalt ← →", "Tag wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Enter", "Eintrag öffnen"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Plan", [["Umschalt ← →", "Woche wechseln"], ["Leertaste Leertaste", "Zurück zu heute (schnell zweimal)"], ["Tab Alt ↑ ↓", "Eintrag um 15 Min. verschieben"], ["Tab Alt ← →", "Eintrag auf Vortag / Folgetag schieben"]]],
  ["Tasks", [["↑ ↓", "Liste auf- und zuklappen"], ["Enter", "offene Liste sperren"], ["↑ ↓", "gesperrt: Eintrag wählen"], ["Enter", "gesperrt: erledigt"], ["Leertaste", "gesperrt: bearbeiten"], ["S", "gesperrt: Stern setzen"], ["Entf", "gesperrt: löschen"], ["Esc", "Sperre lösen"], ["N", "schnell neue Aufgabe"]]],
  ["Menü", [["Tab", "nächstes Feld"], ["Esc", "Auswahlfenster, dann Menü schließen"], ["Enter", "speichern (im Titel)"], ["Strg Enter", "speichern (überall)"], ["← →", "Termin ⇄ Tasks (leerer Titel, mit Alt immer)"], ["← →", "in Icon- und Chip-Reihen wandern"]]],
];
