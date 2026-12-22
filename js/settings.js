// Einstellungen: Farbschema, Tastenkürzel, Vorlagen, Symbol-Zuordnungen und die Ein/Aus-Schalter der Automatismen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { loadHours, planHours } from "views";
import {
  addCalendar,
  calHidden,
  calIcon,
  calName,
  calNameTaken,
  calOrder,
  calRemoved,
  CAL_COLORS,
  customCals,
  removeCalendar,
  renameCalendar
} from "cals";
import {
  closeLayer,
  esc,
  EXTRA,
  FLOW,
  layerClosed,
  layerOpen,
  listWindows,
  SUGGEST_OFF_DEFAULT,
  saveExtra,
  sheetIn,
  sheetOut,
  snap,
  taskDurs
} from "core";
import { tabs } from "dom";
import { TASK_LISTS } from "tasks";
import { openHelp } from "help";
import { icalEntries, parseIcal } from "ical";
import {
  iconHTML,
  ICON_DB,
  loadIconRules,
  saveIconRules,
  searchIcons,
  titleIcon
} from "icons";
import { listsClick, listsHTML, listsRename } from "panels";
import { reduced, xSVG } from "sheet";
import { renderTray, show, tintPast, trayOpen } from "shell";
import { getSetting, saveLocal, setSetting } from "store";
import { dbStatus, exportBackup, onDb, signIn, signOutDb, syncAgain } from "db";
import { feedStatus, feedUrl, loadFeed, onFeed, TEAMUP_STUDIO } from "teamup";
import { overlayState, requestOverlay } from "applinks";
import { buildTemplates, defaultTemplates, loadTemplates, saveTemplates } from "templates";
import { offerUndo } from "undo";

export let settingsOpen = false;
const $sscrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $set = Object.assign(document.createElement("section"), { className: "sheet panel settings", hidden: true });
document.body.append($sscrim, $set);
let page = "main", editIdx = null, mixCal = null, ruleEdit = null, calIconEdit = null, calNew = false; // mixCal: Kalender mit offenem Farbmischer; ruleEdit: Index der Regel im Bearbeiten (oder "new")
const hexToHsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; } return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)]; };
const hslToHex = (h, s, l) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return `#${f(0)}${f(8)}${f(4)}`; };
const mixTrack = (h, s, l) => ({ s: `linear-gradient(90deg, ${hslToHex(h, 0, l)}, ${hslToHex(h, 100, l)})`, l: `linear-gradient(90deg, ${hslToHex(h, s, 15)}, ${hslToHex(h, s, 55)}, ${hslToHex(h, s, 92)})` });
const autoHTML = `<span class="st-auto">Auto</span>`;
const penSVG = `<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>`; // page: main | colors | templates | tplEdit | icons | auto

// Designs (design.css, je ein Variablenblock; der erste ist der Standard in :root). Gespeichert lokal unter "design".
// sw: Vorschau (Grund, Reiter, Knopf, Tasks); pal: Vorschläge für Kalenderfarben
export const DESIGNS = [
  { id: "pastell", name: "Aquarell", sw: ["#f8fafd", "#4471c4", "#4471c4", "#e85d4d"], pal: ["#e3edf8", "#ffead9", "#e8def8", "#fef5c8", "#fbe6a2", "#d9f2e6", "#fad6db", "#f0f1f6", "#1d437a", "#c26435", "#4b2d6b", "#115234"] },
  { id: "koralle", name: "Koralle", sw: ["#ffffff", "#e2506a", "#e2506a", "#4a3a63"], pal: ["#8fa8ee", "#c48fda", "#d9c7cf", "#bba4af", "#f2c35b", "#f7c52d", "#e2506a", "#4a3a63", "#7bc4a8", "#f0a6b8", "#f28b3c", "#6f86d6"] },
  { id: "sonnenaufgang", name: "Sonnenaufgang", sw: ["#ffe4d3", "#8e2a73", "#f0704a", "#e9566e"], pal: ["#8fa8ee", "#c48fda", "#d9c7cf", "#bba4af", "#f2c35b", "#f7c52d", "#e9566e", "#f28b3c", "#4a3a63", "#8e2a73", "#7bc4a8", "#f0a6b8"] }
];
const currentDesign = () => document.documentElement.dataset.design || DESIGNS[0].id;
const curDesign = () => DESIGNS.find(d => d.id === currentDesign()) || DESIGNS[0];
function applyDesign(id) { // gleiche Regel wie das Skript im Kopf von index.html
  const r = document.documentElement;
  r.dataset.design = id;
  try { localStorage.setItem("design", id); } catch {}
}
// Eigene Kalenderfarben (überschreiben das Schema je Kalender), lokal gespeichert; die Variablen setzt auch ein kleines Skript in index.html vor dem ersten Zeichnen
const calOverrides = () => { try { return JSON.parse(localStorage.getItem("cal-colors-v1") || "{}"); } catch { return {}; } };
const lumOf = hex => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
function setCalColor(cal, hex) { // hex = eigene Farbe, null = Standard des Schemas
  if (cal in customCals()) { if (hex) { setSetting("customCals", { ...customCals(), [cal]: hex }); CAL_COLORS[cal] = hex; refreshViews(); } return; } // eigene Kalender tragen ihre Farbe selbst
  const o = calOverrides(), k = cal.toLowerCase(), root = document.documentElement.style;
  if (hex) { o[cal] = hex; root.setProperty(`--cal-${k}`, hex); root.setProperty(`--calfg-${k}`, lumOf(hex) < 0.45 ? "#fff" : "#2b0b3a"); root.setProperty(`--caldot-${k}`, hex); } // eigene Farbe: auch der Punkt
  else { delete o[cal]; root.removeProperty(`--cal-${k}`); root.removeProperty(`--calfg-${k}`); root.removeProperty(`--caldot-${k}`); }
  try { saveLocal("cal-colors-v1", JSON.stringify(o)); } catch {}
  requestAnimationFrame(tintPast); // vergangene Termine mischen sich mit der neuen Farbe
}
const calColor = cal => (cal in customCals() ? CAL_COLORS[cal] : calOverrides()[cal] || getComputedStyle(document.documentElement).getPropertyValue(`--cal-${cal.toLowerCase()}`)).trim();
const keepScroll = () => { const y = $set.scrollTop; render(); $set.scrollTop = y; };
const gearSVG = `<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;
export const settingsButtonHTML = `<button type="button" class="search-settings">${gearSVG}<span>Einstellungen</span></button>`;
const chev = `<svg class="st-chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`;
const GRIP = `<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>`; // Griff: Zeile ziehen zum Sortieren
const iconPickerHTML = (field, value) => `<div class="st-icon" data-picker="${field}">
  <div class="st-icon-row"><button type="button" class="st-icon-cur" data-act="pickClear" title="Zurücksetzen (Symbol automatisch)">${value ? iconHTML(value) : autoHTML}</button><input class="st-in" data-picksearch placeholder="Emoji suchen" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
  <div class="st-picks">${ICON_DB.slice(0, 31).map(x => x[0]).map(i => `<button type="button" class="st-pick${i === value ? " is-on" : ""}" data-pick="${esc(i)}">${iconHTML(i)}</button>`).join("")}</div>
  <input type="hidden" data-f="${field}" value="${esc(value || "")}"></div>`;
const refreshViews = () => show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);

const dbSub = () => { const s = dbStatus(); return s.state === "in" ? s.email : s.state === "error" ? "Fehler beim Abgleich" : s.linked ? "Abgemeldet" : "Nicht verbunden"; };
const TITLES = { main: "Einstellungen", general: "Allgemein", cals: "Kalender", colors: "Farbschema", lists: "Aufgabenlisten", templates: "Vorlagen", tplEdit: "Vorlage", icons: "Symbol-Zuordnungen", auto: "Automatismen", import: "Import", sync: "Konto &amp; Abgleich" };
let lastPage = "main";
const pageRank = p => p === "main" ? 0 : p === "tplEdit" ? 2 : 1;
function render() {
  const h0 = $set.hidden ? 0 : $set.offsetHeight; // Höhe vor dem Seitenwechsel: das Fenster wächst bzw. schrumpft weich auf die neue Höhe
  const back = page !== "main" ? `<button type="button" class="st-back" data-go="${page === "tplEdit" ? "templates" : "main"}" aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>` : "";
  queueMicrotask(showOverlay);
  $set.innerHTML = `<div class="st-top"><div class="sh-grab"></div><div class="pn-head">${back}<b>${TITLES[page]}</b><button type="button" class="sh-x" data-close aria-label="Schließen">${xSVG}</button></div></div><div class="st-body">${PAGES[page]()}</div>`;
  if (page !== lastPage) { // Seitenwechsel: Inhalt gleitet von oben nach unten herein
    lastPage = page; $set.scrollTop = 0;
    const h1 = $set.offsetHeight;
    if (h0 && h1 !== h0 && !reduced()) $set.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
    if (!reduced()) $set.querySelector(".st-body").animate([{ opacity: 0, transform: "translateY(-14px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
}
// Erlaubnis „Über anderen Apps einblenden“ (nur in der Hülle): Stand und Knopf, auch nach der Rückkehr aus den Systemeinstellungen
async function showOverlay() {
  const hint = $set.querySelector("[data-ov]");
  if (!hint) return;
  const s = await overlayState();
  hint.textContent = s === "on" ? "Erlaubt" : "Nicht erlaubt";
  $set.querySelector("[data-ov-act]").hidden = s === "on";
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) showOverlay(); });
// Einstellungs-Bausteine: Auswahl-Reihe (seg), Zahl/Zeit/Text-Feld, Schalter
const seg = (key, opts, def) => { const cur = JSON.stringify(getSetting(key, def)); return `<div class="st-seg" data-sseg="${key}">${opts.map(([l, v]) => `<button type="button" class="${JSON.stringify(v) === cur ? "is-on" : ""}" data-v="${esc(JSON.stringify(v))}">${l}</button>`).join("")}</div>`; };
const setBox = (title, sub, ctrl) => `<div class="st-set"><span class="st-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>${ctrl}</div>`;
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const numIn = (key, val, min, max, unit = "") => `<span class="st-unit"><input class="st-in st-num" type="number" data-sk="${key}" data-kind="num" min="${min}" max="${max}" value="${val}">${unit}</span>`;
const nestIn = (key, path, kind, val) => kind === "min" ? `<input class="st-in st-num" type="time" data-sk="${key}" data-sp="${path}" data-kind="min" value="${hhmm(val)}">` : `<input class="st-in st-num" type="number" data-sk="${key}" data-sp="${path}" data-kind="num" min="5" step="5" value="${val}">`;
const switchRow = (key, title, sub, def = true) => `<div class="st-sw-row"><span class="st-txt"><b>${title}</b><small>${sub}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${getSetting(key, def)}" data-set="${key}" data-def="${def}"><i></i></button></div>`;
const row = (go, icon, title, sub) => `<button type="button" class="st-row" data-go="${go}"><i class="st-ico">${icon}</i><span class="st-txt"><b>${title}</b><small>${sub}</small></span>${chev}</button>`;

const PAGES = {
  main() {
    const th = curDesign().name;
    const own = loadIconRules().length;
    return `<div class="st-list">
      ${row("colors", `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/></svg>`, "Farbschema", th)}
      ${row("general", `<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>`, "Allgemein", "Wochenanfang, Startseite und Tag im Plan")}
      ${row("cals", `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3"/></svg>`, "Kalender", "Reihenfolge, Ein-/Ausblenden, Symbol")}
      <button type="button" class="st-row" data-act="help"><i class="st-ico"><svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="17" height="10" rx="2.5"/><path d="M7 10.5h.01M10 10.5h.01M13 10.5h.01M16 10.5h.01M8 14h8"/></svg></i><span class="st-txt"><b>Tastenkürzel</b><small>Übersicht anzeigen</small></span>${chev}</button>
      ${row("templates", `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3M12 13v4M10 15h4"/></svg>`, "Vorlagen", `${loadTemplates().length} Vorlagen für die Menüleiste im Plan`)}
      ${row("lists", `<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>`, "Aufgabenlisten", "Anlegen, umbenennen, sortieren, Farbe")}
      ${row("icons", `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2c1 1.5 2.2 2.2 3.5 2.2s2.5-.7 3.5-2.2M9 9.8h.01M15 9.8h.01"/></svg>`, "Symbol-Zuordnungen", `${own} Zuordnungen`)}
      ${row("auto", `<svg viewBox="0 0 24 24"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/></svg>`, "Automatismen", "Was die App von selbst erledigt")}
      ${row("import", `<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/></svg>`, "Import", "Termine aus Google Calendar (.ics)")}
      ${row("sync", `<svg viewBox="0 0 24 24"><path d="M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9z"/><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/></svg>`, "Konto &amp; Abgleich", dbSub())}
    </div>`;
  },
  sync() {
    const s = dbStatus();
    const line = s.state === "in" ? `Angemeldet als ${esc(s.email)}.${s.lastSync ? ` Zuletzt abgeglichen um ${new Date(s.lastSync).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr.` : ""}`
      : s.state === "loading" ? "Verbinde …" : s.state === "error" ? `Fehler: ${esc(s.error)}` : s.linked ? "Abgemeldet. Änderungen bleiben nur auf diesem Gerät, bis du dich wieder anmeldest." : "Nicht verbunden. Die Daten liegen nur auf diesem Gerät.";
    return `<p class="pn-hint">${line}</p>
      <div class="st-actions">${s.uid ? `<button type="button" class="st-save" data-act="dbNow">Jetzt abgleichen</button><button type="button" class="st-link" data-act="dbOut">Abmelden</button>` : `<button type="button" class="st-save" data-act="dbIn"${s.state === "loading" ? " disabled" : ""}>Mit Google anmelden</button>`}</div>
      <p class="st-sec">Sicherung</p>
      <p class="pn-hint">Lädt alle Termine, Aufgaben und Einstellungen dieses Geräts als Datei herunter. Beim ersten Verbinden eines Geräts wird vor der Übernahme der Serverdaten still eine Sicherung im Browser abgelegt, ohne Download.</p>
      <div class="st-actions"><button type="button" class="st-link" data-act="dbBackup">Sicherung herunterladen</button></div>
      ${s.uid ? `<p class="st-sec">Konto-Kennung</p><p class="pn-hint">Für die Firestore-Regeln: <code>${esc(s.uid)}</code></p>` : ""}`;
  },
  import() {
    const cals = calOrder().filter(c => c !== "Tasks"), saved = getSetting("icsCal", ""), def = cals.includes(saved) ? saved : cals.includes("Privat") ? "Privat" : cals[0];
    return `<p class="pn-hint">Termine aus Google Calendar übernehmen: Dort unter Einstellungen › Importieren &amp; Exportieren › Exportieren die ZIP-Datei laden und entpacken (je Kalender eine .ics-Datei). Hier den Ziel-Kalender wählen, die Datei auswählen und importieren. Einfache Serien bleiben Serien, kompliziertere (z. B. alle zwei Wochen) werden bis in ein Jahr als Einzeltermine angelegt. Einzeltermine, die über ein Jahr vorbei sind, entfallen. Ein zweiter Import legt nichts doppelt an.</p>
      <div class="st-form">
        <div class="st-field"><span>In diesen Kalender importieren</span><div class="st-chips" data-f="icsCal" data-val="${esc(def)}">${cals.map(c => `<button type="button" class="st-chip is-cal${c === def ? " is-on" : ""}" data-chip="${c}" data-cal="${c}" style="--c:${calColor(c)}">${esc(calName(c))}</button>`).join("")}</div></div>
        <label>.ics-Dateien<input class="st-in" type="file" data-f="icsFiles" accept=".ics,text/calendar" multiple></label>
        <div class="st-actions"><button type="button" class="st-save" data-act="icsImport">Importieren</button></div>
        <p class="pn-hint" data-ics-result></p>
      </div>
      ${EXTRA.some(x => x.ics) ? `<div class="st-actions"><button type="button" class="st-link" data-act="icsClear">Alle importierten Einträge löschen (${EXTRA.filter(x => x.ics).length})</button></div>` : ""}`;
  },
  general() {
    return `${setBox("Woche beginnt am", "Gilt für Plan, Agenda-Leiste und Monatsansicht.", seg("weekStart", [["Montag", 1], ["Sonntag", 0]], 1))}
      ${setBox("Startseite", "Welche Seite beim Öffnen der App erscheint.", seg("startView", [["Agenda", "today"], ["Plan", "week"], ["Tasks", "future"]], "today"))}
      ${setBox("Tag im Plan", "Welche Stunden der Plan zeigt. Frühere und spätere Termine bleiben erreichbar.", `<span class="st-range">${numIn("planStart", planHours()[0], 0, 22, "Uhr")}<span>bis</span>${numIn("planEnd", planHours()[1], 2, 24, "Uhr")}</span>`)}`;
  },
  cals() {
    const order = calOrder(), hid = calHidden(), nOthers = order.filter(c => c !== "Tasks").length;
    const iconEditHTML = c => `<div class="st-iconedit"> <!-- Symbol-Auswahl direkt unter dem Kalender, der gerade bearbeitet wird -->
      <div class="st-iconedit-h"><b>Symbol für ${esc(calName(c))}</b><button type="button" class="st-link" data-act="calIconNone">Kein Symbol</button></div>
      <p class="pn-hint">Auto nimmt das Standard-Symbol des Kalenders. Bei „Kein Symbol“ zeigt jeder Titel sein eigenes.</p>
      ${iconPickerHTML("calicon", getSetting("calIcons", {})[c] || "")}</div>`;
    return `<button type="button" class="pn-add" data-act="calNew">+ Neuer Kalender</button>
      ${calNew ? `<div class="st-form st-addrule"><label>Name<input class="st-in" data-f="calname" maxlength="24" autocomplete="off" placeholder="z. B. Familie"></label><div class="st-actions"><button type="button" class="st-save" data-act="calAdd">Hinzufügen</button><button type="button" class="st-link" data-act="calNew">Abbrechen</button></div></div>` : ""}
      <p class="pn-hint">Ausgeblendete Kalender verschwinden aus Plan, Agenda und Suche, entfernte auch aus der Auswahl beim Anlegen. Farben stehen unter Farbschema.</p>
      <div class="st-list">${order.map((c, i) => `<div class="st-rule st-calrow${hid.has(c) ? " is-off" : ""}${calIconEdit === c ? " is-editing" : ""}"><i class="st-dot" style="background:${calColor(c)}"></i><input class="st-in st-calname" data-cal-name="${c}" value="${esc(calName(c))}" maxlength="24" autocomplete="off" aria-label="Name des Kalenders">
        <button type="button" class="st-icon-btn${calIconEdit === c ? " is-on" : ""}" data-act="calIcon" data-c="${c}" title="Symbol ändern">${calIcon(c) ? iconHTML(calIcon(c)) : "–"}</button>
        <button type="button" class="pn-ico" data-act="calUp" data-c="${c}" ${i && c !== "Tasks" ? "" : "disabled"} aria-label="Nach oben"><svg viewBox="0 0 24 24"><path d="M7 14l5-5 5 5"/></svg></button>
        <button type="button" class="pn-ico" data-act="calDown" data-c="${c}" ${c !== "Tasks" && i < nOthers - 1 ? "" : "disabled"} aria-label="Nach unten"><svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></button>
        <button type="button" class="st-switch" role="switch" aria-checked="${!hid.has(c)}" data-act="calVis" data-c="${c}" aria-label="Sichtbar"><i></i></button>${c === "Tasks" ? `<button type="button" class="pn-ico is-del" disabled style="visibility:hidden" aria-hidden="true">${xSVG}</button>` : `<button type="button" class="pn-ico is-del" data-act="calDel" data-c="${c}" aria-label="Kalender entfernen">${xSVG}</button>`}</div>${calIconEdit === c ? iconEditHTML(c) : ""}`).join("")}</div>
      ${calRemoved().size ? `<button type="button" class="st-link" data-act="calRestore">Entfernte Kalender wiederherstellen (${calRemoved().size})</button>` : ""}`;
  },
  colors() {
    const over = calOverrides(), dz = curDesign(), pal = dz.pal;
    const mixHTML = (c, cur) => { const [h, s, l] = hexToHsl(cur), tr = mixTrack(h, s, l); return `<div class="st-mix" data-mix="${c}"><label><span>Farbton</span><input type="range" class="st-rng st-hue" min="0" max="359" value="${h}" data-mix-h></label><label><span>Sättigung</span><input type="range" class="st-rng" min="0" max="100" value="${s}" data-mix-s style="background:${tr.s}"></label><label><span>Helligkeit</span><input type="range" class="st-rng" min="15" max="92" value="${l}" data-mix-l style="background:${tr.l}"></label></div>`; };
    const cal = c => { const cur = calColor(c).toLowerCase(); return `<div class="st-cal"><div class="st-cal-h"><i class="st-dot" style="background:${cur}"></i><b>${esc(calName(c))}</b>${over[c] ? `<button type="button" class="st-link" data-cal-reset="${c}">Standard</button>` : ""}</div>
      <div class="st-swatches">${pal.map(p => `<button type="button" class="st-swatch${p.toLowerCase() === cur ? " is-on" : ""}" data-cal-set="${c}" data-color="${p}" style="background:${p}" aria-label="${p}"></button>`).join("")}<button type="button" class="st-custom${pal.every(p => p.toLowerCase() !== cur) ? " is-on" : ""}" data-cal-mix="${c}" title="Eigene Farbe mischen" aria-label="Eigene Farbe mischen"></button></div>${mixCal === c ? mixHTML(c, cur) : ""}</div>`; };
    return `<p class="st-sec">Design</p><p class="pn-hint">Farben, Formen und Schrift. Gilt sofort und bleibt gespeichert.</p><div class="st-themes">${DESIGNS.map(d => `<button type="button" class="st-theme${d.id === currentDesign() ? " is-on" : ""}" data-design="${d.id}"><span class="st-sw" style="--g1:${d.sw[0]};--g2:${d.sw[0]};--a1:${d.sw[1]};--a2:${d.sw[1]};--w1:${d.sw[2]};--w2:${d.sw[2]};--t:${d.sw[3]}"><i></i><i></i><i></i></span><b>${d.name}</b></button>`).join("")}</div>
      <p class="st-sec">Kalenderfarben</p><p class="pn-hint">Vorschläge passend zum Design „${dz.name}“, mit dem Farbkreis ganz rechts eine eigene Farbe mischen.</p>
      <div class="st-cals">${[...calOrder().filter(c => c !== "Tasks"), "Tasks"].map(cal).join("")}</div>`;
  },
  lists() { return listsHTML(); },
  templates() {
    const list = loadTemplates();
    return `<p class="pn-hint">Vorlagen erscheinen in der Menüleiste im Plan und lassen sich in den Kalender ziehen. Termine mit gleichem Titel übernehmen Ort, Link und Vorlauf.</p>
      <button type="button" class="pn-add" data-edit="new">+ Neue Vorlage</button>
      <div class="st-list st-sortable">${list.map((t, i) => `<button type="button" class="st-row" data-edit="${i}"><span class="st-grip" title="Ziehen zum Sortieren" aria-hidden="true">${GRIP}</span><i class="st-ico" style="--c:${CAL_COLORS[t.calendar] || "#ccc"}">${iconHTML(t.icon || titleIcon(t.title) || "⭐")}</i><span class="st-txt"><b>${esc(t.title)}</b><small>${esc(calName(t.calendar))} · ${t.dur || 60} Min.${t.status === "planned" ? " · offen bis Teamup bestätigt" : ""}</small></span>${chev}</button>`).join("")}</div>
      <div class="st-actions"><button type="button" class="st-link" data-act="resetTpl">Standardliste wiederherstellen</button></div>`;
  },
  tplEdit() {
    const t = editIdx === "new" ? { title: "", calendar: "Privat", dur: 60 } : loadTemplates()[editIdx] || {};
    const leads = t.notify == null ? "" : [].concat(t.notify).join(", ");
    return `<div class="st-form">
      <label>Titel<input class="st-in" data-f="title" value="${esc(t.title || "")}" maxlength="60" autocomplete="off"></label>
      <div class="st-field"><span>Kalender</span><div class="st-chips" data-f="calendar" data-val="${esc(t.calendar)}">${calOrder().map(c => `<button type="button" class="st-chip is-cal${c === t.calendar ? " is-on" : ""}" data-chip="${c}" data-cal="${c}" style="--c:${calColor(c)}">${esc(calName(c))}</button>`).join("")}</div></div>
      <label>Dauer in Minuten<input class="st-in" data-f="dur" type="number" min="5" step="5" value="${t.dur || 60}"></label>
      <label>Benachrichtigung (Minuten vorher, mehrere mit Komma; 0 = zum Beginn; leer = Standard)<input class="st-in" data-f="notify" value="${esc(leads)}" inputmode="numeric" autocomplete="off"></label>
      <div class="st-field"><span>Symbol (Auto = aus dem Titel)</span>${iconPickerHTML("icon", t.icon || "")}</div>
      <label>Ort<input class="st-in" data-f="loc" value="${esc(t.loc || "")}" autocomplete="off"></label>
      <label>Link<input class="st-in" data-f="link" value="${esc(t.link || "")}" autocomplete="off"></label>
      <div class="st-sw-row"><span class="st-txt"><b>Offen, bis Teamup bestätigt</b><small>Der Termin erscheint blass als „offen“, bis ein passender Teamup-Eintrag (z. B. WOD) ihn bestätigt.</small></span><button type="button" class="st-switch" role="switch" aria-checked="${t.status === "planned"}" data-f="open" data-togl><i></i></button></div>
      <div class="st-actions"><button type="button" class="st-save" data-act="saveTpl">Speichern</button>${editIdx === "new" ? "" : `<button type="button" class="st-del" data-act="delTpl">Löschen</button>`}</div>
    </div>`;
  },
  icons() {
    const rules = loadIconRules(), re = ruleEdit === "new" || ruleEdit == null ? null : rules[ruleEdit];
    const rowHTML = (ico, label, editAttr, delAttr, cls = "") => `<div class="st-rule${cls}"><i class="st-ico">${iconHTML(ico)}</i><span class="st-txt"><b>${esc(label)}</b></span><button type="button" class="pn-ico" data-act="${editAttr[0]}" ${editAttr[1]} aria-label="Zuordnung bearbeiten">${penSVG}</button><button type="button" class="pn-ico is-del" data-act="${delAttr[0]}" ${delAttr[1]} aria-label="Zuordnung löschen">${xSVG}</button></div>`;
    return `<p class="pn-hint">Kommt eines der Wörter im Titel vor, bekommt der Eintrag dieses Symbol. Ein Wort trifft nur als ganzes Wort, mit * am Ende alles, was so beginnt (einkauf* trifft auch Einkaufen). Weiter oben stehende Zuordnungen gehen vor.</p>
      <button type="button" class="pn-add" data-act="ruleNew">+ Neue Zuordnung</button>
      ${ruleEdit == null ? "" : `<div class="st-form st-addrule">
        <label>${re ? "Zuordnung bearbeiten" : "Neue Zuordnung"}: Wörter (mit Komma getrennt)<input class="st-in" data-f="words" placeholder="z. B. Tim, Felix" autocomplete="off" value="${esc(re ? re.words.join(", ") : "")}"></label>
        <div class="st-field"><span>Symbol</span>${iconPickerHTML("ricon", re ? re.icon : "")}</div>
        <div class="st-actions"><button type="button" class="st-save" data-act="addRule">${re ? "Speichern" : "Hinzufügen"}</button><button type="button" class="st-link" data-act="cancelRule">Abbrechen</button></div>
      </div>`}
      <p class="st-sec">Alle Zuordnungen <span>${rules.length}</span></p>
      <div class="st-list">${rules.map((r, i) => rowHTML(r.icon, (r.words || []).join(", "), ["editRule", `data-i="${i}"`], ["delRule", `data-i="${i}"`], i === ruleEdit ? " is-editing" : "")).join("")}</div>
      <div class="st-form"><label>Probieren: welcher Titel bekommt welches Symbol?<input class="st-in" data-f="probe" placeholder="Titel eingeben" autocomplete="off"></label><div class="st-probe"></div></div>`;
  },
  auto() {
    const feedLine = () => {
      const s = feedStatus();
      if (!feedUrl()) return "Keine Adresse eingetragen.";
      if (!s) return "Noch nicht abgerufen.";
      const t = new Date(s.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      return s.ok ? `Zuletzt abgerufen um ${t} Uhr: ${s.n} Einträge.` : `Abruf um ${t} Uhr fehlgeschlagen: ${s.err}.`;
    };
    const sw = (key, title, sub) => `<div class="st-sw-row"><span class="st-txt"><b>${title}</b><small>${sub}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${getSetting(key, true)}" data-set="${key}"><i></i></button></div>`;
    const info = (title, sub) => `<div class="st-sw-row is-info"><span class="st-txt"><b>${title}</b><small>${sub}</small></span><span class="st-on">immer an</span></div>`;
    return `<p class="st-sec st-sec-first">Automatisch</p>
      <div class="st-list">
        ${sw("teamup", "Teamup bestätigt eigene Termine", "Ein Teamup-Eintrag mit einem der Stichwörter zur selben Zeit macht einen offenen eigenen Termin zum bestätigten (ein Eintrag statt zwei). Auch doppelte Einträge mit gleichem Titel und Beginn werden zusammengeführt.")}
        ${setBox("Teamup-Kalenderadresse", "Teamup › Registrierungen › Kalenderexport: die private Adresse hier einfügen. Die App holt daraus deine Anmeldungen (WOD, Yoga …). Die Adresse bleibt nur in diesem Browser. Ohne Adresse zeigt die App Platzhalter.", `<input class="st-in" data-sk="teamupUrl" data-kind="text" placeholder="https://goteamup.com/users/ical/…" value="${esc(getSetting("teamupUrl", ""))}" autocomplete="off" autocapitalize="off" spellcheck="false"><p class="pn-hint">${esc(feedLine())}</p>${feedUrl() ? `<div class="st-actions"><button type="button" class="st-link" data-act="teamupFetch">Jetzt abrufen</button></div>` : ""}`)}
        ${setBox("Stichwörter für bestätigte Termine", "Ein Teamup-Eintrag mit einem dieser Wörter im Titel bestätigt den eigenen Termin zur selben Zeit. Mehrere mit Komma.", `<input class="st-in" data-sk="teamupWords" data-kind="text" value="${esc(getSetting("teamupWords", "WOD"))}" autocomplete="off">`)}
        ${setBox("Eigene Titel, die bis zur Anmeldung offen sind", "Importierte Termine mit diesen Titeln (z. B. aus Google) zeigt die App transparent, bis Teamup eine passende Anmeldung liefert. Mehrere mit Komma.", `<input class="st-in" data-sk="teamupOwn" data-kind="text" value="${esc(getSetting("teamupOwn", "Crossfit, Endurance, Yoga"))}" autocomplete="off">`)}
        ${setBox("Kalender für Teamup-Termine", "Name des Kalenders, in dem die Anmeldungen stehen und den die eigenen Termine oben haben müssen.", `<input class="st-in" data-sk="teamupCal" data-kind="text" value="${esc(getSetting("teamupCal", "Sport"))}" autocomplete="off">`)}
        ${setBox("Teamup-Studio für Links", "Adresse des Stundenplans deines Studios. Daraus baut die App den Link zu jedem Teamup-Termin.", `<input class="st-in" data-sk="teamupStudio" data-kind="text" value="${esc(getSetting("teamupStudio", TEAMUP_STUDIO))}" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
        ${window.Capacitor?.isNativePlatform?.() ? setBox("Teamup-Kurs aus Benachrichtigungen öffnen", "„Anmelden“ in einer Benachrichtigung öffnet den Kurs in der Teamup-App. Ohne die Android-Erlaubnis „Über anderen Apps einblenden“ zeigt Teamup oft nur den Stundenplan von heute.", `<p class="pn-hint" data-ov>…</p><div class="st-actions" data-ov-act hidden><button type="button" class="st-link" data-act="overlay">Erlauben</button></div>`) : ""}
        ${setBox("Workout of the Day: BTWB-Schlüssel", "Zeigt das Workout deiner Box (Beyond the Whiteboard) in den Details von Crossfit und Endurance. Schlüssel und Track stehen im Quelltext der WOD-Seite deiner Box (btwb_config: data-api_key und data-track_ids).", `<input class="st-in" data-sk="btwbKey" data-kind="text" value="${esc(getSetting("btwbKey", ""))}" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
        ${setBox("Workout of the Day: BTWB-Track", "Nummer des Tracks, z. B. 123456; mehrere mit Komma.", `<input class="st-in" data-sk="btwbTrack" data-kind="text" inputmode="numeric" value="${esc(getSetting("btwbTrack", ""))}" autocomplete="off">`)}
        ${sw("rollover", "Aufgaben ziehen um Mitternacht nach", "Nicht erledigte Aufgaben mit vergangenem Datum rücken auf heute (Wiederkehrende auf den nächsten Termin, im Kalender ausgeblendete werden abgehakt). Wie oft eine Aufgabe nachrückt, zählt für die Altlasten.")}
        ${sw("tplApply", "Termine übernehmen ihre Vorlage", "Ein Termin, dessen Titel einer Vorlage entspricht, bekommt deren Ort, Link, Symbol und Benachrichtigung.")}
      </div>
      <p class="st-sec">Altlasten und Vorschläge</p>
      <div class="st-list">
        ${setBox("Altlast ab", "So oft nachgerückt, dann erscheint die Aufgabe unter Altlasten.", numIn("staleMin", getSetting("staleMin", 3), 1, 30, "×"))}
        ${(() => { const W = listWindows(); return setBox("Arbeit: Vorschlagsfenster", "Aufgaben der Liste Arbeit werden nur in dieser Zeit vorgeschlagen.", `<div class="st-pair">${nestIn("windows", "Arbeit.from", "min", W.Arbeit.from)}<span>bis</span>${nestIn("windows", "Arbeit.to", "min", W.Arbeit.to)}</div>`) + switchRow("workdaysOnly", "Arbeit nur werktags", "Am Wochenende keine Arbeits-Vorschläge.") + setBox("Shopping: Vorschlagsfenster", "Ladenöffnungszeiten für Shopping-Aufgaben.", `<div class="st-pair">${nestIn("windows", "Shopping.from", "min", W.Shopping.from)}<span>bis</span>${nestIn("windows", "Shopping.to", "min", W.Shopping.to)}</div>`); })()}
        ${setBox("Listen für Vorschläge", "Aus ausgeschalteten Listen schlägt die Agenda nichts vor.", "") + TASK_LISTS.map(l => switchRow("suggest-" + l, l, "Aufgaben dieser Liste vorschlagen.", !SUGGEST_OFF_DEFAULT.includes(l))).join("")}
        ${(() => { const D = taskDurs(); return setBox("Geschätzte Dauer (Minuten)", "Kurz: Anrufe, Nachrichten. Normal: alles andere. Lang: Steuer, Reparatur, Planen.", `<div class="st-pair">${["short", "normal", "long"].map(k => `<span class="st-unit">${{ short: "kurz", normal: "normal", long: "lang" }[k]}${nestIn("durs", k, "num", D[k])}</span>`).join("")}</div>`); })()}
      </div>
      <p class="st-sec">Immer aktiv</p>
      <div class="st-list">
        ${info("Symbol aus dem Titel", "Deine Zuordnungen, dann Wörter aus der Symbol-Suche.")}
        ${info("Geburtstage", "Kalender Geburtstage: immer ganztägig und jährlich wiederkehrend.")}
        ${info("Altlasten", "Aufgaben, die drei- oder mehrmals automatisch nachgerückt sind, erscheinen unter Tasks (Flamme).")}
        ${info("Vorschläge in der Agenda", "Dauer aus dem Titel, Arbeit nur werktags 9 bis 17 Uhr, Shopping 10 bis 20 Uhr, Sport nach Sport-Terminen, wichtige zuerst.")}
        ${info("Links erkennen", "Web-Adressen in Notizen und Orten werden anklickbar, Karten-Links zeigen die Adresse.")}
        ${info("Rückgängig", "Bis zu 40 Schritte mit Strg+Z, der Knopf bleibt 5 Sekunden.")}
      </div>`;
  }
};

function saveCalIcon(box) { // Kalender-Symbol: leer = Standard
  const o = { ...getSetting("calIcons", {}) }, v = box.querySelector("input[type=hidden]").value;
  if (v) o[calIconEdit] = v; else delete o[calIconEdit];
  setSetting("calIcons", o); refreshViews(); keepScroll();
}
function fieldVal(name) { return $set.querySelector(`[data-f="${name}"]`); }
// Auf- und Zuklappen eines Einschubs (Höhe samt Innenabstand und Deckkraft)
function growIn(el) {
  const h = el.offsetHeight, pad = getComputedStyle(el).paddingTop;
  el.style.overflow = "hidden";
  el.animate([{ height: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 }, { height: h + "px", paddingTop: pad, paddingBottom: pad, opacity: 1 }], { duration: FLOW.ms - 100, easing: FLOW.ease }).onfinish = () => { el.style.overflow = ""; };
}
function shrinkOut(el, done) {
  el.style.overflow = "hidden";
  const a = el.animate([{ height: el.offsetHeight + "px", opacity: 1 }, { height: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 }], { duration: 240, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" });
  a.onfinish = a.oncancel = done;
}
// .ics-Dateien einlesen und als eigene Einträge in den gewählten Kalender legen (Rückgängig bietet die Leiste an)
async function importIcs() {
  const files = [...(fieldVal("icsFiles")?.files || [])], out = $set.querySelector("[data-ics-result]"), cal = fieldVal("icsCal").dataset.val;
  if (!files.length) { out.textContent = "Bitte zuerst eine .ics-Datei auswählen."; return; }
  const before = snap(), st = { series: 0, resolved: 0, expanded: 0, old: 0, single: 0 };
  let added = 0, dup = 0;
  for (const f of files) {
    let text;
    try { text = await f.text(); } catch { out.textContent = `„${f.name}“ konnte nicht gelesen werden.`; return; }
    if (!/BEGIN:VCALENDAR/.test(text)) { out.textContent = `„${f.name}“ ist keine Kalenderdatei (.ics).`; return; }
    const { entries, stats } = icalEntries(parseIcal(text), cal), have = new Set(EXTRA.map(x => x.ics).filter(Boolean));
    entries.forEach(en => { if (have.has(en.ics)) dup++; else { EXTRA.push(en); have.add(en.ics); added++; } });
    Object.keys(st).forEach(k => { st[k] += stats[k]; });
  }
  saveExtra(); setSetting("icsCal", cal); refreshViews();
  const parts = [`${added} Einträge angelegt`, st.series && `${st.series} Serien übernommen`, st.resolved && `${st.resolved} Serien in ${st.expanded} Einzeltermine aufgelöst`, st.old && `${st.old} ältere übersprungen`, dup && `${dup} schon vorhanden`].filter(Boolean);
  out.textContent = parts.join(", ") + ".";
  if (added) offerUndo(`${added} Einträge importiert`, before);
}
function saveTemplate() {
  const title = fieldVal("title").value.trim();
  if (!title) { fieldVal("title").focus(); fieldVal("title").classList.add("is-bad"); return; }
  const list = loadTemplates().map(t => ({ ...t })), old = editIdx === "new" ? {} : list[editIdx] || {};
  const leads = fieldVal("notify").value.split(/[,;\s]+/).filter(Boolean).map(Number).filter(n => !isNaN(n) && n >= 0);
  const loc = fieldVal("loc").value.trim(), link = fieldVal("link").value.trim(), icon = fieldVal("icon").value.trim();
  const t = { ...old, title, calendar: fieldVal("calendar").dataset.val, dur: Math.max(5, Number(fieldVal("dur").value) || 60), notify: leads.length ? (leads.length === 1 ? leads[0] : leads) : undefined,
    icon: icon || undefined, loc: loc || undefined, locLink: loc && loc === old.loc ? old.locLink : undefined, link: link || undefined, status: fieldVal("open").getAttribute("aria-checked") === "true" ? "planned" : undefined };
  if (editIdx === "new") list.push(t); else list[editIdx] = t;
  saveTemplates(list); buildTemplates(); if (trayOpen) renderTray();
  page = "templates"; editIdx = null; render();
}
function probe() {
  const v = fieldVal("probe")?.value.trim(), out = $set.querySelector(".st-probe");
  if (out) out.innerHTML = v ? `<i class="st-ico">${iconHTML(titleIcon(v) || "⭐")}</i><span>${esc(v)}</span>` : "";
}
function fillPicks(box, query, value) { // Ergebnisse der Emoji-Suche (ohne Suchbegriff: die häufigsten)
  const list = query.trim().length >= 2 ? searchIcons(query.trim()).slice(0, 48) : ICON_DB.slice(0, 31).map(x => x[0]);
  box.innerHTML = list.length ? list.map(i => `<button type="button" class="st-pick${i === value ? " is-on" : ""}" data-pick="${esc(i)}">${iconHTML(i)}</button>`).join("") : `<span class="st-none">Nichts gefunden</span>`;
}
function setPicked(box, icon) { // gewähltes Symbol in das versteckte Feld und die Vorschau übernehmen
  const hid = box.querySelector("input[type=hidden]"); hid.value = icon;
  box.querySelector(".st-icon-cur").innerHTML = icon ? iconHTML(icon) : autoHTML;
  box.querySelectorAll(".st-pick").forEach(b => b.classList.toggle("is-on", b.dataset.pick === icon));
}

// Vorlagen sortieren: am Griff ziehen; die anderen Zeilen weichen aus, beim Loslassen gilt die neue Reihenfolge (auch für die Chips in der Menüleiste)
let sortDrag = null;
$set.addEventListener("pointerdown", e => {
  const grip = e.target.closest(".st-sortable .st-grip");
  if (!grip || e.button > 0) return;
  e.preventDefault();
  const row = grip.closest(".st-row"), rows = [...row.parentElement.children], i = rows.indexOf(row);
  const step = rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top : row.offsetHeight;
  sortDrag = { row, rows, i, to: i, y0: e.clientY, step };
  row.classList.add("is-drag");
  rows.forEach(r => { if (r !== row) r.style.transition = "transform .18s ease"; });
  grip.setPointerCapture?.(e.pointerId);
});
$set.addEventListener("pointermove", e => {
  if (!sortDrag) return;
  const d = sortDrag, dy = e.clientY - d.y0;
  d.row.style.transform = `translateY(${dy}px)`;
  d.to = Math.max(0, Math.min(d.rows.length - 1, d.i + Math.round(dy / d.step)));
  d.rows.forEach((r, k) => { if (r !== d.row) r.style.transform = k > d.i && k <= d.to ? `translateY(${-d.step}px)` : k < d.i && k >= d.to ? `translateY(${d.step}px)` : ""; });
});
const endSort = () => {
  if (!sortDrag) return;
  const { i, to } = sortDrag;
  sortDrag = null;
  if (to !== i) { const list = loadTemplates(), [t] = list.splice(i, 1); list.splice(to, 0, t); saveTemplates(list); buildTemplates(); if (trayOpen) renderTray(); }
  keepScroll();
};
$set.addEventListener("pointerup", endSort);
$set.addEventListener("pointercancel", endSort);
$set.addEventListener("click", e => {
  const t = e.target;
  if (t.closest(".st-sortable .st-grip")) return; // Griff öffnet nicht die Vorlage
  if (t.closest("[data-close]")) return closeSettings();
  const go = t.closest("[data-go]"); if (go) { page = go.dataset.go; editIdx = null; ruleEdit = null; mixCal = null; calIconEdit = null; calNew = false; return render(); }
  const ed = t.closest("[data-edit]"); if (ed) { editIdx = ed.dataset.edit === "new" ? "new" : Number(ed.dataset.edit); page = "tplEdit"; return render(); }
  const mx = t.closest("[data-cal-mix]"); if (mx) { mixCal = mixCal === mx.dataset.calMix ? null : mx.dataset.calMix; return keepScroll(); }
  const chip = t.closest("[data-chip]"); if (chip) { const box = chip.parentElement; box.dataset.val = chip.dataset.chip; box.querySelectorAll(".st-chip").forEach(b => b.classList.toggle("is-on", b === chip)); return; }
  const cs = t.closest("[data-cal-set]"); if (cs) { setCalColor(cs.dataset.calSet, cs.dataset.color); return keepScroll(); }
  const cr = t.closest("[data-cal-reset]"); if (cr) { setCalColor(cr.dataset.calReset, null); return keepScroll(); }
  const dg = t.closest(".st-theme[data-design]"); // nicht [data-design]: das trägt auch <html>
  if (dg) { applyDesign(dg.dataset.design); render(); requestAnimationFrame(tintPast); return; }
  const sw = t.closest("[data-set]");
  if (sw) { const k = sw.dataset.set, v = !getSetting(k, sw.dataset.def !== "false"); setSetting(k, v); sw.setAttribute("aria-checked", String(v)); refreshViews(); return; }
  const pk = t.closest("[data-pick]"); if (pk) { const box = pk.closest(".st-icon"); setPicked(box, box.querySelector("input[type=hidden]").value === pk.dataset.pick ? "" : pk.dataset.pick); if (box.dataset.picker === "calicon") saveCalIcon(box); return; }
  const sg = t.closest("[data-sseg] button"); if (sg) { const k = sg.parentElement.dataset.sseg; setSetting(k, JSON.parse(sg.dataset.v)); if (k === "weekStart") refreshViews(); return keepScroll(); }
  const tg = t.closest("[data-togl]"); if (tg) { tg.setAttribute("aria-checked", String(tg.getAttribute("aria-checked") !== "true")); return; }
  if (page === "lists" && listsClick(t, keepScroll)) return;
  const act = t.closest("[data-act]")?.dataset.act;
  if (act === "help") { openHelp(); return; }
  if (act === "teamupFetch") { loadFeed(true); return; }
  if (act === "overlay") { requestOverlay(); return; }
  if (act === "dbIn") { signIn(); return; }
  if (act === "dbOut") { signOutDb(); return; }
  if (act === "dbNow") { syncAgain(); return; }
  if (act === "dbBackup") { exportBackup(); return; }
  if (act === "icsImport") { importIcs(); return; }
  if (act === "icsClear") { const before = snap(), n = EXTRA.filter(x => x.ics).length; EXTRA.splice(0, EXTRA.length, ...EXTRA.filter(x => !x.ics)); saveExtra(); refreshViews(); render(); offerUndo(`${n} importierte Einträge gelöscht`, before); return; } // nur Einträge aus dem Import (haben ics); selbst angelegte bleiben
  if (act === "calNew") { calNew = !calNew; render(); return fieldVal("calname")?.focus(); }
  if (act === "calAdd") {
    const name = fieldVal("calname").value.trim();
    if (!name || calNameTaken(name)) { fieldVal("calname").classList.add("is-bad"); fieldVal("calname").focus(); return; }
    const used = new Set(Object.values(CAL_COLORS).map(v => v.toLowerCase())), pal = curDesign().pal;
    addCalendar(name, pal.find(p => !used.has(p.toLowerCase())) || pal[0]); calNew = false; refreshViews(); return render();
  }
  if (act === "calDel") { // entfernen ohne Rückfrage, dafür mit Rückgängig wie überall
    const c = t.closest("[data-c]").dataset.c, name = calName(c), restore = removeCalendar(c);
    refreshViews(); keepScroll();
    return offerUndo(`„${name}“ entfernt`, () => { restore(); refreshViews(); if (settingsOpen && page === "cals") keepScroll(); });
  }
  if (act === "calRestore") { setSetting("calRemoved", []); refreshViews(); return keepScroll(); }
  if (act === "calUp" || act === "calDown") { const c = t.closest("[data-c]").dataset.c, o = calOrder().filter(x => x !== "Tasks"), i = o.indexOf(c), j = i + (act === "calUp" ? -1 : 1); if (j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; setSetting("calOrder", o); } return keepScroll(); }
  if (act === "calVis") { const c = t.closest("[data-c]").dataset.c, h = calHidden(); h.has(c) ? h.delete(c) : h.add(c); setSetting("calHidden", [...h]); refreshViews(); return keepScroll(); }
  if (act === "calIcon") { // Symbol-Auswahl klappt unter der Zeile auf bzw. zu (ein offener Editor eines anderen Kalenders klappt erst zu)
    const c = t.closest("[data-c]").dataset.c, next = calIconEdit === c ? null : c, open = $set.querySelector(".st-iconedit");
    const swap = () => { calIconEdit = next; keepScroll(); const ed = $set.querySelector(".st-iconedit"); if (ed && !reduced()) growIn(ed); };
    if (open && !reduced()) return shrinkOut(open, swap);
    return swap();
  }
  if (act === "calIconNone") { const o = { ...getSetting("calIcons", {}) }; o[calIconEdit] = ""; setSetting("calIcons", o); refreshViews(); return keepScroll(); }
  if (act === "pickClear") { const box = t.closest(".st-icon"); setPicked(box, ""); if (box.dataset.picker === "calicon") saveCalIcon(box); return; }
  if (act === "saveTpl") return saveTemplate();
  if (act === "delTpl") { const list = loadTemplates().filter((_, i) => i !== editIdx); saveTemplates(list); buildTemplates(); if (trayOpen) renderTray(); page = "templates"; editIdx = null; return render(); }
  if (act === "resetTpl") { saveTemplates(defaultTemplates()); buildTemplates(); if (trayOpen) renderTray(); return render(); }
  if (act === "delRule") { saveIconRules(loadIconRules().filter((_, i) => i !== Number(t.closest("[data-i]").dataset.i))); ruleEdit = null; refreshViews(); return render(); }
  if (act === "editRule") { ruleEdit = Number(t.closest("[data-i]").dataset.i); render(); return $set.querySelector(".st-addrule").scrollIntoView({ block: "center" }); }
  if (act === "ruleNew") { ruleEdit = ruleEdit === "new" ? null : "new"; render(); return $set.querySelector(".st-addrule")?.scrollIntoView({ block: "center" }); }
  if (act === "cancelRule") { ruleEdit = null; return render(); }
  if (act === "addRule") {
    const words = fieldVal("words").value.split(",").map(s => s.trim()).filter(Boolean), icon = fieldVal("ricon").value.trim();
    if (!words.length || !icon) { (words.length ? fieldVal("ricon") : fieldVal("words")).focus(); return; }
    const list = loadIconRules().map(r => ({ ...r }));
    if (ruleEdit != null && ruleEdit !== "new" && list[ruleEdit]) list[ruleEdit] = { words, icon }; else list.push({ words, icon });
    ruleEdit = null; saveIconRules(list); refreshViews(); render();
  }
});
$set.addEventListener("input", e => {
  if (e.target.matches('[data-f="probe"]')) probe();
  else if (e.target.matches("[data-picksearch]")) { const box = e.target.closest(".st-icon"); fillPicks(box.querySelector(".st-picks"), e.target.value, box.querySelector("input[type=hidden]").value); }
  else if (e.target.matches('[data-f="words"]')) { const box = $set.querySelector(".st-icon"), q = e.target.value.split(",")[0].trim(); if (box && !box.querySelector("[data-picksearch]").value) fillPicks(box.querySelector(".st-picks"), q, box.querySelector("input[type=hidden]").value); } // Wörter vorschlagen
  else e.target.classList.remove("is-bad");
});
$set.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches(".pn-name")) { e.target.blur(); return; } if (e.key === "Enter" && e.target.matches("input.st-in") && page === "tplEdit") { e.preventDefault(); saveTemplate(); } });
$set.addEventListener("input", e => { // Farbmischer: Farbe live übernehmen, ohne neu zu zeichnen
  const m = e.target.closest("[data-mix]"); if (!m || !e.target.matches(".st-rng")) return;
  const v = a => Number(m.querySelector(`[data-mix-${a}]`).value), h = v("h"), s = v("s"), l = v("l"), hex = hslToHex(h, s, l), tr = mixTrack(h, s, l);
  setCalColor(m.dataset.mix, hex); m.closest(".st-cal").querySelector(".st-dot").style.background = hex;
  m.querySelector("[data-mix-s]").style.background = tr.s; m.querySelector("[data-mix-l]").style.background = tr.l;
});
$set.addEventListener("change", e => {
  if (e.target.closest("[data-mix]")) keepScroll();
  if (e.target.matches(".pn-name")) return listsRename(e.target, keepScroll);
  const cn = e.target.closest("[data-cal-name]");
  if (cn) { // Kalender umbenennen: leer oder doppelt geht nicht (zurück und kurz wackeln)
    const id = cn.dataset.calName, name = cn.value.trim();
    if (!name || calNameTaken(name, id)) { cn.value = calName(id); cn.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 260 }); return; }
    renameCalendar(id, name); refreshViews(); return;
  }
  const el = e.target.closest("[data-sk]"); if (!el) return;
  const k = el.dataset.sk, kind = el.dataset.kind;
  let v = kind === "min" ? (() => { const [h, m] = el.value.split(":").map(Number); return h * 60 + m; })() : kind === "num" ? Math.max(Number(el.min) || 0, Number(el.value) || 0) : el.value.trim();
  if (el.dataset.sp) { const base = k === "windows" ? listWindows() : k === "durs" ? taskDurs() : getSetting(k, {}), o = JSON.parse(JSON.stringify(base)), ps = el.dataset.sp.split("."); let tg = o; ps.slice(0, -1).forEach(p => { tg = tg[p] ??= {}; }); tg[ps.at(-1)] = v; setSetting(k, o); }
  else setSetting(k, v);
  if (k === "teamupUrl") loadFeed(true); // neue Adresse: sofort abrufen
  if (k === "planStart" || k === "planEnd") { loadHours(); keepScroll(); } // Tag im Plan: Raster neu, Felder zeigen die gültigen Werte
  refreshViews();
});
onFeed(() => { if (settingsOpen && page === "auto") keepScroll(); }); // Stand des Abrufs aktualisieren
onDb(() => { if (settingsOpen && (page === "sync" || page === "main")) keepScroll(); }); // Anmelde- und Abgleichstand aktualisieren
$sscrim.addEventListener("click", closeSettings);

export function openSettings(quiet = false) { // quiet: Übergabe von einem anderen Fenster, der abgedunkelte Hintergrund bleibt ruhig stehen
  if (settingsOpen) return;
  settingsOpen = true; page = "main"; editIdx = null; lastPage = "main";
  render();
  $sscrim.hidden = $set.hidden = false;
  layerOpen("settings", () => closeSettings());
  if (!reduced()) { if (quiet !== true) $sscrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }); sheetIn($set); }
}
export function closeSettings(instant = false) {
  if (!settingsOpen) return;
  settingsOpen = false;
  layerClosed("settings");
  const done = () => { if (!settingsOpen) $sscrim.hidden = $set.hidden = true; };
  if (instant === true || reduced()) return done();
  // Endzustand halten, bis alles versteckt ist (sonst blitzt der Hintergrund nach dem Ausblenden kurz wieder auf)
  closeLayer($sscrim, $set, done);
}
// Esc: erst eine Unterseite zurück, dann schließen (nach dem Hilfefenster, das darüber liegen kann)
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !settingsOpen || document.querySelector(".help-scrim:not([hidden])")) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (page === "main") closeSettings(); else { page = page === "tplEdit" ? "templates" : "main"; editIdx = null; render(); }
}, true);