// Sprache der Oberfläche: Deutsch (Quelle), Englisch (britische Formate: 24 Stunden, „Mon 21 Dec“) oder Hebräisch (he-IL, von rechts nach links: RTL).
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
import HE_DICT from "he";

export const LANGS = [["de", "Deutsch"], ["en", "English"], ["he", "עברית"]];
const IDS = LANGS.map(l => l[0]);
const TEST = /[?&]test\b/.test(location.search); // Selbsttest prüft deutsche Texte: dort immer Deutsch, außer mit ?test&lang=en
const forced = new URLSearchParams(location.search).get("lang");
const sys = () => { try { const l = (navigator.languages?.[0] || navigator.language || "de").toLowerCase(); return l.startsWith("de") ? "de" : l.startsWith("he") || l.startsWith("iw") ? "he" : "en"; } catch { return "de"; } };
export const LANG = IDS.includes(forced) ? forced : TEST ? "de" : IDS.includes(getSetting("lang")) ? getSetting("lang") : sys();
export const LOCALE = { de: "de-DE", en: "en-GB", he: "he-IL" }[LANG];
export const RTL = LANG === "he"; // von rechts nach links: Seiten, Wischen, Ziehen und Pfeile gespiegelt (dir="rtl" am <html>)
export const dirX = RTL ? -1 : 1; // Richtung auf der x-Achse: „vorwärts“ (nächster Tag, nächste Seite) ist im RTL links
export const EN = Object.assign({}, EN_SETTINGS, EN_SHEET, EN_VIEWS, EN_HELP, EN_NOTIFY);
export const HE = HE_DICT;
const DICT = LANG === "en" ? EN : LANG === "he" ? HE : null;
export const missing = new Set(); // in der gewählten Sprache ohne Eintrag gezeigt (Selbsttest)
const fill = (s, args) => args.length ? s.replace(/\{(\d)\}/g, (m, i) => args[i] ?? m) : s;
// Text in der gewählten Sprache. de: deutscher Text (Schlüssel), args: Werte für {0}, {1} …
export function T(de, ...args) {
  if (!DICT) return fill(de, args);
  const x = DICT[de];
  if (x == null) { missing.add(de); return fill(de, args); }
  return fill(x, args);
}
// Für Texte, die je nach Sprache ganz anders gebaut werden (Mehrzahl, Satzbau): tr({ de: …, en: …, he: … }). Fehlt die Sprache: Englisch, sonst Deutsch (im Selbsttest gemeldet)
export const tr = o => { if (o[LANG] != null) return o[LANG]; if (LANG !== "de") missing.add("tr: " + (o.de ?? "")); return o.en ?? o.de; };
// Woche: in Israel ab Sonntag, Wochenende Freitag und Samstag (Standard bei Hebräisch; der Wochenanfang bleibt einstellbar)
export const WEEK_START_DEFAULT = LANG === "he" ? 0 : 1;
export const WEEKEND = LANG === "he" ? [5, 6] : [0, 6];
// Jüdisches Datum (Hebräisch: klein unter der Tageszahl), z. B. „כ״ג בכסלו“
// Tag in hebräischen Zahlbuchstaben (Intl kann das nicht): 13 → י״ג, 15 → ט״ו, 16 → ט״ז, 20 → כ׳
const gem = n => { const t = ["", "י", "כ", "ל"][Math.floor(n / 10)], u = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"][n % 10]; let s = n === 15 ? "טו" : n === 16 ? "טז" : t + u; return s.length > 1 ? s.slice(0, -1) + "״" + s.slice(-1) : s + "׳"; };
const HEB = (() => { try { return new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { day: "numeric", month: "long" }); } catch { return null; } })();
export const hebDate = d => { if (!HEB) return ""; const p = HEB.formatToParts(d), day = +p.find(x => x.type === "day")?.value, mon = p.find(x => x.type === "month")?.value || ""; return day ? `${gem(day)} ב${mon}` : ""; };
// Jüdischer Tag klein unter der Tageszahl (nur Hebräisch, in den Einstellungen abschaltbar)
export const hebTag = d => RTL && getSetting("hebDate", true) ? `<i class="heb">${hebDay(d)}</i>` : "";
export const hebDay = d => { if (!HEB) return ""; const day = +HEB.formatToParts(d).find(x => x.type === "day")?.value; return day ? gem(day) : ""; }; // nur der Tag (eng: Wochenleiste)
document.documentElement.lang = LANG;
document.documentElement.dir = RTL ? "rtl" : "ltr";
