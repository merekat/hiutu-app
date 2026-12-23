// Sprache der Oberfläche: Deutsch (Quelle) oder Englisch (britische Formate: 24 Stunden, „Mon 21 Dec“).
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Importiert nur store und die Wörterbücher (en-*.js); jedes Modul darf es nutzen.
// So geht es: Texte stehen im Code weiter auf Deutsch und laufen durch T() (großes T: kleines t ist in vielen Dateien eine lokale Variable). Der deutsche Text ist der Schlüssel, die englische Fassung steht im Wörterbuch des Bereichs.
//   T("Rückgängig") → "Undo"; Platzhalter: T("„{0}“ gelöscht", name) → "“Joggen” deleted". Fehlt ein Eintrag, bleibt der deutsche Text (im Selbsttest gemeldet).
// Daten (Datum, Wochentag, Zahlen) über LOCALE, nie "de-DE" fest im Code.
// Wechsel der Sprache: Einstellung "lang" setzen und die Seite neu laden (settings.js); die Wahl gleicht wie andere Einstellungen ab.
import { getSetting } from "store";
import EN_SETTINGS from "en-settings";
import EN_SHEET from "en-sheet";
import EN_VIEWS from "en-views";
import EN_HELP from "en-help";
import EN_NOTIFY from "en-notify";

export const LANGS = [["de", "Deutsch"], ["en", "English"]];
const TEST = /[?&]test\b/.test(location.search); // Selbsttest prüft deutsche Texte: dort immer Deutsch, außer mit ?test&lang=en
const forced = new URLSearchParams(location.search).get("lang");
const sys = () => { try { return (navigator.languages?.[0] || navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en"; } catch { return "de"; } };
export const LANG = ["de", "en"].includes(forced) ? forced : TEST ? "de" : ["de", "en"].includes(getSetting("lang")) ? getSetting("lang") : sys();
export const LOCALE = LANG === "en" ? "en-GB" : "de-DE";
export const EN = Object.assign({}, EN_SETTINGS, EN_SHEET, EN_VIEWS, EN_HELP, EN_NOTIFY);
export const missing = new Set(); // im Englischen ohne Eintrag gezeigt (Selbsttest)
const fill = (s, args) => args.length ? s.replace(/\{(\d)\}/g, (m, i) => args[i] ?? m) : s;
// Text in der gewählten Sprache. de: deutscher Text (Schlüssel), args: Werte für {0}, {1} …
export function T(de, ...args) {
  if (LANG !== "en") return fill(de, args);
  const en = EN[de];
  if (en == null) { missing.add(de); return fill(de, args); }
  return fill(en, args);
}
// Für Texte, die je nach Sprache ganz anders gebaut werden (Mehrzahl, Satzbau): tr({ de: …, en: … })
export const tr = o => o[LANG] ?? o.de;
document.documentElement.lang = LANG;
