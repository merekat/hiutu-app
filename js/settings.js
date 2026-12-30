// Einstellungen: Allgemein, Design, Tastenkürzel, Tastenkürzel, Vorlagen, Symbol-Zuordnungen und die Ein/Aus-Schalter der Automatismen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { LANG, LANGS, LOCALE, RTL, T, tr, WEEK_START_DEFAULT } from "i18n";
import { loadHours, planHours } from "views";
import { toggleWidgetButton, widgetButtons } from "widget";
import {
  addCalendar,
  calHidden,
  calIcon,
  calName,
  calNameTaken,
  calOrder,
  HOLIDAY_CAL,
  calRemoved,
  CAL_COLORS,
  customCals,
  removeCalendar,
  renameCalendar,
  writableCals
} from "cals";
import {
  feedCal,
  parseDay, addDays,
  closeLayer,
  esc,
  eventsForWeek,
  EXTRA,
  FLOW,
  layerClosed,
  layerOpen,
  listWindows,
  leads,
  mondayOf,
  COUNT_OFF_DEFAULT,
  SUGGEST_OFF_DEFAULT,
  saveExtra,
  saveTasks,
  sheetIn,
  sheetOut,
  snap,
  TASKS,
  taskDurs,
  isoDay
} from "core";
import { tabs } from "dom";
import { listName, TASK_COLORS, TASK_LISTS } from "tasks";
import { helpGroups } from "help";
import { detailOpen } from "detail";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { openIcsFiles } from "icsin";
import {
  iconFor,
  iconHTML,
  ICON_DB,
  loadIconRules,
  saveIconRules,
  searchIcons,
  titleIcon
} from "icons";
import { GRIP, LIST_PALETTE, listsClick, listsColor, listsDelete, listsHTML, listsMove, listsRename } from "panels";
import { dpHTML, fmtLead, NOTIFS, reduced, sheetOpen, xSVG } from "sheet";
import { initWheels, pickRow, wheelHTML, wheelInput } from "wheel";
import { renderTray, show, tintPast, trayOpen } from "shell";
import { getSetting, readStore, saveLocal, setSetting } from "store";
import { backupText, dbStatus, listBackups, onDb, signOutDb, syncAgain } from "db";
import { accountBusy, accountClick, accountHTML, resetAccount } from "gate";
import { serviceOn, serviceRivals, SERVICES, setService } from "services";
import { btwbLogin, btwbMe, btwbNames, btwbReady, btwbSignIn, btwbSignOut, canLogin, findBtwb, isMe, resetBtwb } from "btwb";
import { addSub, changeSub, loadSubs, onSubs, removeSub, subInfo, subList, subName } from "abo";
import { bookLogin, bookSignIn, bookSignOut, canBook } from "tubook";
import { PERS, teamupQuota } from "quota";
import { feedStatus, feedUrl, icalError, loadFeed, onFeed, studioId, TEAMUP_STUDIO } from "teamup";
import { overlayState, requestOverlay } from "applinks";
import { buildTemplates, defaultTemplates, loadTemplates, saveTemplates } from "templates";
import { csvOut, icsOut, saveFile } from "transfer";
import { offerUndo, showNote } from "undo";

export let settingsOpen = false;
const $sscrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $set = Object.assign(document.createElement("section"), { className: "sheet panel settings", hidden: true });
document.body.append($sscrim, $set);
let backups = null; // Sicherungen in der Datenbank: null = nicht geladen, "loading", Fehlertext oder Liste
let delAsk = null; // Rückfrage beim Löschen: { kind: "cal" | "list", id }
let page = "main", editIdx = null, mixCal = null, ruleEdit = null, calIconEdit = null, calNew = false; // mixCal: Kalender mit offenem Farbmischer; ruleEdit: Index der Regel im Bearbeiten (oder "new")
const hexToHsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; } return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)]; };
const hslToHex = (h, s, l) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return `#${f(0)}${f(8)}${f(4)}`; };
const mixTrack = (h, s, l) => ({ s: `linear-gradient(90deg, ${hslToHex(h, 0, l)}, ${hslToHex(h, 100, l)})`, l: `linear-gradient(90deg, ${hslToHex(h, s, 15)}, ${hslToHex(h, s, 55)}, ${hslToHex(h, s, 92)})` });
const autoHTML = `<span class="st-auto">${T("Auto")}</span>`;
const penSVG = `<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>`; // page: main | colors | templates | tplEdit | icons | auto

// Designs (design.css, je ein Variablenblock; der erste ist der Standard in :root). Gespeichert lokal unter "design".
// sw: Vorschau (Grund, Reiter, Knopf, Tasks); pal: Vorschläge für Kalenderfarben
export const DESIGNS = [
  { id: "pastell", name: T("Aquarell"), sw: ["#f8fafd", "#4471c4", "#4471c4", "#e85d4d"], pal: ["#e3edf8", "#ffead9", "#e8def8", "#fef5c8", "#fbe6a2", "#d9f2e6", "#fad6db", "#f0f1f6", "#1d437a", "#c26435", "#4b2d6b", "#115234"] },
  { id: "koralle", name: T("Koralle"), sw: ["#ffffff", "#e2506a", "#e2506a", "#4a3a63"], pal: ["#8fa8ee", "#c48fda", "#d9c7cf", "#bba4af", "#f2c35b", "#f7c52d", "#e2506a", "#4a3a63", "#7bc4a8", "#f0a6b8", "#f28b3c", "#6f86d6"] },
  { id: "sonnenaufgang", name: T("Sonnenaufgang"), sw: ["#ffe4d3", "#8e2a73", "#f0704a", "#e9566e"], pal: ["#8fa8ee", "#c48fda", "#d9c7cf", "#bba4af", "#f2c35b", "#f7c52d", "#e9566e", "#f28b3c", "#4a3a63", "#8e2a73", "#7bc4a8", "#f0a6b8"] }
];
const currentDesign = () => document.documentElement.dataset.design || DESIGNS[0].id;
const curDesign = () => DESIGNS.find(d => d.id === currentDesign()) || DESIGNS[0];
function applyDesign(id) { // gleiche Regel wie das Skript im Kopf von index.html
  const r = document.documentElement;
  r.dataset.design = id;
  try { localStorage.setItem("design", id); } catch {}
}
// Eigene Kalenderfarben (überschreiben das Schema je Kalender), lokal gespeichert; die Variablen setzt auch ein kleines Skript in index.html vor dem ersten Zeichnen
const calOverrides = () => { try { return JSON.parse(readStore("cal-colors-v1") || "{}"); } catch { return {}; } };
const lumOf = hex => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
function setCalColor(cal, hex, quiet) { // hex = eigene Farbe, null = Standard des Schemas; "list:Name" = Farbe einer Aufgabenliste
  if (cal.startsWith("list:")) return listsColor(cal.slice(5), hex, quiet);
  if (cal in customCals()) { if (hex) { setSetting("customCals", { ...customCals(), [cal]: hex }); CAL_COLORS[cal] = hex; refreshViews(); } return; } // eigene Kalender tragen ihre Farbe selbst
  const o = calOverrides(), k = cal.toLowerCase(), root = document.documentElement.style;
  if (hex) { o[cal] = hex; root.setProperty(`--cal-${k}`, hex); root.setProperty(`--calfg-${k}`, lumOf(hex) < 0.45 ? "#fff" : "#2b0b3a"); root.setProperty(`--caldot-${k}`, hex); } // eigene Farbe: auch der Punkt
  else { delete o[cal]; root.removeProperty(`--cal-${k}`); root.removeProperty(`--calfg-${k}`); root.removeProperty(`--caldot-${k}`); }
  try { saveLocal("cal-colors-v1", JSON.stringify(o)); } catch {}
  requestAnimationFrame(tintPast); // vergangene Termine mischen sich mit der neuen Farbe
}
const calColor = cal => (cal in customCals() ? CAL_COLORS[cal] : calOverrides()[cal] || getComputedStyle(document.documentElement).getPropertyValue(`--cal-${cal.toLowerCase()}`)).trim();
// Neu zeichnen auf derselben Seite: Scrollstelle bleibt, und das Fenster wächst nicht (z. B. neue Ausnahme): der Inhalt scrollt stattdessen; erst ein Seitenwechsel gibt die Höhe frei
// Neu zeichnen auf derselben Seite: Scrollstand und Höhe des Fensters bleiben (genau, auch beim Schrumpfen; sonst rückt das mittig stehende Fenster auf dem Desktop um Bruchteile von Pixeln)
const keepScroll = () => { const y = $set.scrollTop, h = $set.getBoundingClientRect().height; render(); if (Math.abs($set.getBoundingClientRect().height - h) > .1) $set.style.height = h + "px"; $set.scrollTop = y; };
const gearSVG = `<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;
export const settingsButtonHTML = `<button type="button" class="search-settings">${gearSVG}<span>${T("Einstellungen")}</span></button>`;
const chev = `<svg class="st-chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`;
const iconPickerHTML = (field, value) => `<div class="st-icon" data-picker="${field}">
  <div class="st-icon-row"><button type="button" class="st-icon-cur" data-act="pickClear" title="${T("Zurücksetzen (Symbol automatisch)")}">${value ? iconHTML(value) : autoHTML}</button><input class="st-in" data-picksearch placeholder="${T("Emoji suchen")}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
  <div class="st-picks">${ICON_DB.slice(0, 31).map(x => x[0]).map(i => `<button type="button" class="st-pick${i === value ? " is-on" : ""}" data-pick="${esc(i)}">${iconHTML(i)}</button>`).join("")}</div>
  <input type="hidden" data-f="${field}" value="${esc(value || "")}"></div>`;
const refreshViews = () => show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);

const TITLES = { main: T("Einstellungen"), general: T("Allgemein"), cals: T("Kalender und Listen"), colors: T("Design"), templates: T("Vorlagen und Symbole"), tplEdit: T("Vorlage"), auto: T("Automatismen"), links: T("Verbundene Apps"), widgets: T("Widgets"), ...Object.fromEntries(SERVICES.map(s => ["svc-" + s.id, s.name])), notify: T("Benachrichtigungen"), keys: T("Tastenkürzel"), sync: T("Konto") };
let lastPage = "main";
const parentOf = p => p === "tplEdit" ? "templates" : p.startsWith("svc-") ? "links" : "main"; // wohin „Zurück“ führt
function render() {
  const h0 = $set.hidden ? 0 : $set.offsetHeight; // Höhe vor dem Seitenwechsel: das Fenster wächst bzw. schrumpft weich auf die neue Höhe
  const back = page !== "main" ? `<button type="button" class="st-back" data-go="${parentOf(page)}" aria-label="${T("Zurück")}"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>` : "";
  queueMicrotask(showOverlay);
  $set.innerHTML = `<div class="st-top"><div class="sh-grab"></div><div class="pn-head">${back}<b>${TITLES[page]}</b><button type="button" class="sh-x" data-close aria-label="${T("Schließen")}">${xSVG}</button></div></div><div class="st-body">${PAGES[page]()}</div>`;
  if (page !== lastPage) { // Seitenwechsel: Inhalt gleitet von oben nach unten herein
    lastPage = page; $set.scrollTop = 0; $set.style.height = "";
    const h1 = $set.offsetHeight;
    if (h0 && h1 !== h0 && !reduced()) $set.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
    if (!reduced()) $set.querySelector(".st-body").animate([{ opacity: 0, transform: "translateY(-14px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
  initWheels($set, pickTime);
}
// Zeitrad gedreht: Wert ins versteckte Feld, Knopf zeigt ihn, gespeichert über "change"
function pickTime(col, idx) {
  const box = col.closest(".st-tw"), inp = box.querySelector("input[type=hidden]"), v = Number(col.children[idx].dataset.v);
  let [h, m] = inp.value.split(":").map(Number);
  if (col.dataset.k === "h") h = v; else m = v;
  inp.value = hhmm(h * 60 + m);
  box.querySelector(".st-time").innerHTML = twLabel(inp.value);
  [...col.children].forEach((c, i) => c.classList.toggle("is-sel", i === idx));
  inp.dispatchEvent(new Event("change", { bubbles: true }));
}
wheelInput($set);
// Tastatur (Handy): Die Hülle verkleinert die Seite, das Fenster säße sofort an neuer Stelle (auch der Browser scrollt das Feld ins Bild). Stattdessen gleitet es dorthin:
// Lage eines Ankers (Feld mit Fokus, sonst das Fenster) vor jeder möglichen Änderung merken, nach der Größenänderung den Unterschied weich auflösen.
let kbMark = null;
const kbAnchor = () => $set.contains(document.activeElement) ? document.activeElement : $set;
const kbShift = () => { const tf = getComputedStyle($set).transform; return tf && tf !== "none" ? new DOMMatrix(tf).m42 : 0; }; // laufende Verschiebung
const kbNote = () => { if (settingsOpen) { const a = kbAnchor(), t = kbShift(); kbMark = { a, y: a.getBoundingClientRect().top - t, top: $set.getBoundingClientRect().top - t }; } };
["touchstart", "touchend", "focusin"].forEach(ev => $set.addEventListener(ev, kbNote, { passive: true, capture: true }));
$set.addEventListener("scrollend", kbNote);
let kbUntil = 0, kbTouch = false; // kurz nach der Größenänderung scrollt der Browser das Feld ins Bild: auch das gleitet
$set.addEventListener("touchstart", () => { kbTouch = true; }, { passive: true });
$set.addEventListener("touchend", () => { kbTouch = false; }, { passive: true });
function kbGlide() {
  const m = kbMark; if (!settingsOpen || !m) return;
  const cur = $set.getAnimations().find(a => a.id === "kb"), from = cur ? kbShift() : 0; // läuft schon eine: von der aktuellen Lage weiter
  cur?.cancel(); // erst ohne Verschiebung messen (Merkpunkte sind Lagen ohne Verschiebung)
  const d = m.a.isConnected && m.a !== $set ? m.y - m.a.getBoundingClientRect().top : m.top - $set.getBoundingClientRect().top;
  kbNote();
  if (Math.abs(d + from) < 2 || reduced()) return;
  $set.animate([{ transform: `translateY(${d + from}px)` }, { transform: "none" }], { id: "kb", duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
}
addEventListener("resize", () => { kbUntil = performance.now() + 700; if (settingsOpen) $set.style.height = ""; kbGlide(); }); // gehaltene Höhe gilt nur für dieselbe Fenstergröße (sonst bliebe das Fenster nach dem Schließen der Tastatur so niedrig wie mit ihr)
$set.addEventListener("scroll", () => { if (performance.now() < kbUntil && !kbTouch) kbGlide(); }, { passive: true });
// Erlaubnis „Über anderen Apps einblenden“ (nur in der Hülle): Stand und Knopf, auch nach der Rückkehr aus den Systemeinstellungen
async function showOverlay() {
  const hint = $set.querySelector("[data-ov]");
  if (!hint) return;
  const s = await overlayState();
  hint.textContent = s === "on" ? T("Erlaubt") : T("Nicht erlaubt");
  $set.querySelector("[data-ov-act]").hidden = s === "on";
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) showOverlay(); });
// Einstellungs-Bausteine: Auswahl-Reihe (seg), Zahl/Zeit/Text-Feld, Schalter
const seg = (key, opts, def) => { const cur = JSON.stringify(getSetting(key, def)); return `<div class="st-seg" data-sseg="${key}">${opts.map(([l, v]) => `<button type="button" class="${JSON.stringify(v) === cur ? "is-on" : ""}" data-v="${esc(JSON.stringify(v))}">${l}</button>`).join("")}</div>`; };
// Kalender wählen: Chips in Kalenderfarbe, attr = data-Attribut mit der Kalender-ID (Klick-Handler unten)
const calChips = (sel, attr) => `<div class="st-chips">${writableCals().map(c => `<button type="button" class="st-chip is-cal${c === sel ? " is-on" : ""}" aria-pressed="${c === sel}" ${attr}="${esc(c)}" data-cal="${esc(c)}" style="--c:${calColor(c)}">${esc(calName(c))}</button>`).join("")}</div>`;
// Der eine Baustein für Eingabefelder mit Vorschlagsliste: Verhalten je Feld in COMBOS, nie <datalist> oder <select> (die zeichnet das System, nicht das Design)
const comboIn = (id, attrs) => `<div class="st-combo"><input class="st-in" data-combo="${id}" ${attrs} autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="sugg-${id}"><div class="st-sugg" id="sugg-${id}" role="listbox" hidden></div></div>`;
// Zeile zum Aufklappen: geschlossen Titel und Kurzfassung, offen darunter der Rest. edit: Feld, das offen an der Stelle des Titels steht. Von jeder Gruppe (Teil vor dem Doppelpunkt) ist höchstens eine offen
let folds = {};
const foldOpen = id => { const [g, x] = id.split(/:(.*)/s); return folds[g] === x; };
const foldHTML = (id, title, body, lead = "", edit = "") => { const on = foldOpen(id), btn = `data-fold="${esc(id)}" aria-expanded="${on}"`; return `<div class="st-fold${on ? " is-open" : ""}">${on && edit ? `<div class="st-row">${lead}${edit}<button type="button" class="st-foldx" ${btn} aria-label="${T("Zuklappen")}">${chev}</button></div>` : `<button type="button" class="st-row" ${btn}>${lead}<span class="st-txt">${title}</span>${chev}</button>`}${on ? `<div class="st-foldbody">${body}</div>` : ""}</div>`; };
// Zuklappen: gezeichnet wird sofort der neue Stand, ein Abbild des alten Inhalts (el) klappt am selben Platz weich weg. Ergebnis: Funktion, die das Abbild in host einsetzt
function foldAway(el) {
  if (!el || reduced()) return () => {};
  const g = el.cloneNode(true); g.inert = true; g.setAttribute("aria-hidden", "true"); g.querySelectorAll("[id]").forEach(x => x.removeAttribute("id"));
  return (host, before = null) => { if (host) { host.insertBefore(g, before); g.style.overflow = "hidden"; shrinkOut(g, () => g.remove()); } };
}
// Zeitrad: blendet auf und wieder weg; das Abbild behält die gedrehte Stellung
const TW_IN = [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }];
function drawTw(next) {
  const old = $set.querySelector(".st-tp"), id = old?.closest(".st-tw").querySelector("[data-tw]").dataset.tw, g = old && !reduced() && old.cloneNode(true), tops = g && [...old.querySelectorAll("*")].map(x => x.scrollTop);
  twOpen = next; keepScroll();
  const host = g && $set.querySelector(`[data-tw="${CSS.escape(id)}"]`)?.closest(".st-tw");
  if (host) { g.inert = true; host.append(g); [...g.querySelectorAll("*")].forEach((x, i) => { x.scrollTop = tops[i]; }); g.animate(TW_IN, { duration: 140, direction: "reverse", easing: "ease-in", fill: "forwards" }).onfinish = () => g.remove(); }
}
// Umschalter (.st-seg): Die blaue Fläche gleitet zur neuen Wahl, auch wenn die Seite dabei neu gezeichnet wird (gemessen vor dem Klick, bewegt vor dem nächsten Bild)
$set.addEventListener("click", e => {
  const seg = e.target.closest(".st-seg"), from = seg?.querySelector(".is-on"); if (!from || reduced()) return;
  const i = [...$set.querySelectorAll(".st-seg:not([aria-hidden] *)")].indexOf(seg), k = [...seg.children].indexOf(from), at = { left: from.offsetLeft + "px", width: from.offsetWidth + "px" };
  requestAnimationFrame(() => {
    const now = [...$set.querySelectorAll(".st-seg:not([aria-hidden] *)")][i], to = now?.querySelector(".is-on"); if (!to || [...now.querySelectorAll("button")].indexOf(to) === k) return;
    const pill = document.createElement("i"); pill.className = "st-pill"; now.append(pill); now.classList.add("is-sliding");
    pill.animate([at, { left: to.offsetLeft + "px", width: to.offsetWidth + "px" }], { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "forwards" }).onfinish = () => { now.classList.remove("is-sliding"); pill.remove(); };
  });
}, true);
const turnChev = (row, from) => { if (!reduced()) row?.querySelector(".st-chev")?.animate([{ transform: `rotate(${from}deg)` }, {}], { duration: 240, easing: "ease" }); };
function toggleFold(id) {
  const [g, x] = id.split(/:(.*)/s), on = !foldOpen(id), y = $set.scrollTop, was = folds[g] != null ? g + ":" + folds[g] : null, at = k => $set.querySelector(`[data-fold="${CSS.escape(k)}"]`)?.closest(".st-fold");
  const away = foldAway(was && at(was)?.querySelector(".st-foldbody"));
  folds[g] = on ? x : null; $set.style.height = ""; render();
  if (was) { away(at(was)); turnChev(at(was), -90); } if (on) turnChev(at(id), 90);
  $set.scrollTop = y;
  const box = $set.querySelector(`[data-fold="${CSS.escape(id)}"]`), body = box?.closest(".st-fold").querySelector(".st-foldbody"); box?.focus({ preventScroll: true });
  if (on && body && !reduced()) growIn(body);
}
const setBox = (title, sub, ctrl) => `<div class="st-set"><span class="st-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>${ctrl}</div>`;
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const numIn = (key, val, min, max, unit = "") => `<span class="st-unit"><input class="st-in st-num" type="number" data-sk="${key}" data-kind="num" min="${min}" max="${max}" value="${val}">${unit}</span>`;
// Uhrzeit: Knopf mit der Zeit, darunter auf Tipp das Zeitrad der App (wheel.js); das Rad schreibt ins versteckte Feld und löst "change" aus (gespeichert wie jedes Feld)
let twOpen = null; // offenes Rad: "Seite|Feld"
// hours: nur volle Stunden (val in Stunden, gespeichert als Zahl), Rad 0 … hours-1
const clockSVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`;
const twLabel = t => `${clockSVG}<b>${t}</b>${tr({ de: "<small>Uhr</small>", en: "", he: "" })}`;
const timeIn = (id, attrs, val, hours = 0) => { const on = twOpen === page + "|" + id, t = hhmm(hours ? val * 60 : val); return `<span class="st-tw"><button type="button" class="st-in st-num st-time${on ? " is-on" : ""}" data-tw="${id}" aria-expanded="${on}" aria-label="${tr({ de: t + " Uhr", en: t, he: t })}">${twLabel(t)}</button><input type="hidden" ${attrs} data-kind="${hours ? "hr" : "min"}" value="${t}">${on ? `<div class="tp st-tp${hours ? " is-hr" : ""}">${wheelHTML(t, hours)}<button type="button" class="tp-ok" data-tw-ok>${T("Fertig")}</button></div>` : ""}</span>`; };
const nestIn = (key, path, kind, val) => kind === "min" ? timeIn(key + "." + path, `data-sk="${key}" data-sp="${path}"`, val) : `<input class="st-in st-num" type="number" data-sk="${key}" data-sp="${path}" data-kind="num" min="5" step="5" value="${val}">`;
const switchRow = (key, title, sub, def = true) => `<div class="st-sw-row"><span class="st-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><button type="button" class="st-switch" role="switch" aria-checked="${getSetting(key, def)}" data-set="${key}" data-def="${def}"><i></i></button></div>`;
const askHTML = (name, sub, attr) => `<div class="st-rule st-ask" ${attr}><span class="st-txt"><b>${T("„{0}“ löschen?", esc(name))}</b>${sub ? `<small>${sub}</small>` : ""}</span><button type="button" class="st-link" data-act="delNo">${T("Abbrechen")}</button><button type="button" class="st-del" data-act="delOk">${T("Löschen")}</button></div>`; // Rückfrage in der Zeile
const row = (go, icon, title, sub, state = "") => `<button type="button" class="st-row" data-go="${go}"><i class="st-ico">${icon}</i><span class="st-txt"><b>${title}</b><small>${sub}</small></span>${state ? `<span class="st-state">${state}</span>` : ""}${chev}</button>`;

// Benachrichtigung der Vorlage: Chips wie im Plus-Menü (mehrere wählbar), dazu eigene Zeiten mit Einheit; leer = Standard
const TN_UNITS = [[T("Min."), 1], [T("Stunden"), 60], [T("Tage"), 1440]];
const tnLabel = n => { if (n && n % 10080 === 0) return fmtLead(n); const u = n && n % 1440 === 0 ? 1440 : n && n % 60 === 0 ? 60 : 1; return n === 0 ? T("Startzeit") : `${n / u} ${u === 1440 ? (n === 1440 ? T("Tag") : T("Tage")) : u === 60 ? (n === 60 ? T("Stunde") : T("Stunden")) : T("Min.")}`; };
function tnHTML(sel, adding = false) {
  const vals = [...new Set([...NOTIFS.filter(([v]) => v !== "").map(([v]) => v), ...sel])].sort((a, b) => a - b);
  return `<div class="st-chips st-tn" data-f="notify" data-val="${esc(JSON.stringify(sel))}">
    <button type="button" class="st-chip is-sm${sel.length ? "" : " is-on"}" data-tn="">${T("Keine")}</button>${vals.map(v => `<button type="button" class="st-chip is-sm${sel.includes(v) ? " is-on" : ""}" data-tn="${v}">${tnLabel(v)}</button>`).join("")}
    ${adding ? "" : `<button type="button" class="st-chip is-sm" data-act="tnAdd"><span aria-hidden="true">+</span>${T("Andere Zeit")}</button>`}</div>
    ${adding ? `<div class="st-tnadd"><input class="st-in st-num" type="number" min="1" data-tn-n aria-label="${T("Wie lange vorher")}"><div class="st-seg st-seg-sm">${TN_UNITS.map(([l, f], i) => `<button type="button" class="${i === 1 ? "is-on" : ""}" data-tn-u="${f}">${l}</button>`).join("")}</div><button type="button" class="st-save st-save-sm" data-act="tnOk">${T("Hinzufügen")}</button><button type="button" class="st-link" data-act="tnNo">${T("Abbrechen")}</button></div>` : ""}`;
}
function tnRedraw(sel, adding) { // nur den Baustein neu zeichnen, die übrigen Felder der Vorlage bleiben
  const box = fieldVal("notify").parentElement;
  box.innerHTML = `<span>${T("Benachrichtigung")}</span>${tnHTML(sel, adding)}`;
  if (adding) box.querySelector("[data-tn-n]").focus();
}
// Mitgliedschaft einer App (quota.js): unbegrenzt, Limits je Zeitraum (mehrere zugleich) oder Kurskarte
let cardCal = null; // offener Kalender für „Gültig bis“: angezeigter Monat
const segIn = (attr, cur, list) => `<div class="st-seg">${list.map(([v, t]) => `<button type="button" ${attr}="${v}" class="${v === cur ? "is-on" : ""}" aria-pressed="${v === cur}">${t}</button>`).join("")}</div>`;
const qNum = (key, val, min, max, label) => `<input class="st-in st-num" type="number" inputmode="numeric" data-q="${key}" min="${min}" max="${max}" value="${val}" aria-label="${label}">`;
const QUOTAS = { "svc-teamup": teamupQuota }; // Seite → Mitgliedschaft: jede App mit Buchungen hat ihre eigene
function planHTML(q) {
  const p = q.plan(), per = { day: tr({ de: "Tag", en: "Day", he: "יום" }), week: T("Woche"), month: T("Monat"), year: T("Jahr") }, now = { day: T("Heute"), week: T("Diese Woche"), month: T("Dieser Monat"), year: T("Dieses Jahr") }, name = { "": T("Alle Kurse"), crossfit: "Crossfit", endurance: "Endurance", yoga: "Yoga" };
  const lim = (l, i) => `<div class="st-set st-lim" data-lim="${l.id}"><div class="st-limh"><b>${i ? T("Zusätzlich höchstens") : T("Höchstens")}</b>${i ? `<button type="button" class="st-link" data-act="limDel">${T("Entfernen")}</button>` : ""}</div>
    <div class="st-pair">${qNum("n", l.n, 1, 999, T("Anzahl der Kurse"))}<span>${T("pro")}</span>${segIn("data-qper", l.per, PERS.map(k => [k, per[k]]))}</div>
    ${l.per === "month" ? `<div class="st-pair st-from"><span>${T("Der Monat beginnt am Tag")}</span>${qNum("from", l.from || 1, 1, 28, T("Der Monat beginnt am Tag"))}</div>` : ""}
    <div class="st-chips">${["", ...q.kinds].map(k => `<button type="button" class="st-chip is-sm${k === (l.for || "") ? " is-on" : ""}" aria-pressed="${k === (l.for || "")}" data-qfor="${k}">${name[k]}</button>`).join("")}</div>
    <div class="st-pair st-limu"><span>${now[l.per]}</span>${qNum("used", q.used(l), 0, 999, T("Verbraucht"))}<span>${T("von {0} verbraucht", l.n)}</span></div></div>`;
  const c = p.card, until = c?.until;
  return `<p class="st-sec">${T("Mitgliedschaft")}</p>
    <div class="st-list">
      <div class="st-set">${segIn("data-qm", p.model, [["free", T("Unbegrenzt")], ["limit", T("Mit Limit")], ["card", T("Kurskarte")]])}</div>
      <div class="st-planbody st-list">${p.model === "limit" ? `${p.limits.map(lim).join("")}<button type="button" class="st-link st-limadd" data-act="limAdd">${T("Weiteres Limit")}</button>` : p.model === "card" && c ? `<div class="st-set st-lim"><div class="st-pair"><span>${T("Noch")}</span>${qNum("left", q.cardLeft(), 0, 999, T("Übrige Kurse"))}<span>${T("von")}</span>${qNum("total", c.total, 1, 999, T("Kurse auf der Karte"))}</div>
        <div class="st-pair"><span>${T("Gültig bis")}</span><button type="button" class="st-in st-until" data-act="cardCal" aria-expanded="${!!cardCal}">${until ? parseDay(until).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" }) : T("ohne Ablauf")}</button>${until ? `<button type="button" class="st-link" data-act="cardNo">${T("Entfernen")}</button>` : ""}</div>${cardCal ? `<div class="st-cardcal">${dpHTML({ calView: cardCal, date: until || "" })}</div>` : ""}</div>` : ""}
      ${p.model === "free" ? "" : `<div class="st-sw-row"><span class="st-txt"><b>${T("Zu spät abgesagte zählen mit")}</b><small>${T("Hiutu merkt sich Kurse, die du nach der Absagefrist absagst. Stimmt der Stand nicht, ändere die Zahl oben.")}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${p.late}" aria-label="${T("Zu spät abgesagte zählen mit")}" data-act="qLate"><i></i></button></div>`}</div>
    </div>`;
}
// Neu zeichnen: das Fenster richtet sich nach dem Inhalt, die Lage bleibt. swap: Element, das dabei verschwindet oder erscheint (Selektor); es klappt weich zu bzw. auf
function redrawTo(swap = "", root = () => $set) {
  const away = foldAway(swap && root()?.querySelector(swap)), y = $set.scrollTop; $set.style.height = ""; render();
  const box = swap && root(), el = box && box.querySelector(swap); if (box) away(el ? el.parentElement : box, el?.nextSibling);
  $set.scrollTop = y; if (el?.offsetHeight && !reduced()) growIn(el);
}
function planClick(t, act) { // true: erledigt
  const Q = QUOTAS[page], id = t.closest("[data-lim]")?.dataset.lim, q = k => t.closest(`[data-${k}]`)?.dataset[k];
  const m = q("qm"); if (m === Q.plan().model) return true;
  if (m) { Q.setPlan({ model: m }); if (m === "limit" && !Q.plan().limits.length) Q.addLimit(); if (m === "card" && !Q.plan().card) Q.setCard({}); cardCal = null; redrawTo(".st-planbody"); $set.querySelector(`[data-qm="${m}"]`)?.focus({ preventScroll: true }); return true; }
  if (id && q("qper")) { const was = Q.plan().limits.find(l => l.id === id).per, per = q("qper"); if (per === was) return true; Q.changeLimit(id, { per }); redrawTo((per === "month") !== (was === "month") ? ".st-from" : "", () => $set.querySelector(`[data-lim="${id}"]`)); return true; }
  if (id && q("qfor") != null) { Q.changeLimit(id, { for: q("qfor") }); keepScroll(); return true; }
  if (act === "limAdd") { Q.addLimit({ n: 1, per: "day" }); redrawTo(); const el = [...$set.querySelectorAll("[data-lim]")].at(-1); if (!reduced()) growIn(el); return true; }
  if (act === "limDel") { const el = t.closest("[data-lim]"), done = () => { Q.removeLimit(id); redrawTo(); }; if (reduced()) done(); else { el.inert = true; $set.style.height = ""; shrinkOut(el, done); } return true; }
  if (act === "qLate") { Q.setPlan({ late: !Q.plan().late }); keepScroll(); return true; }
  const day = t.closest(".st-cardcal [data-date]"), nav = t.closest(".st-cardcal [data-m]");
  if (nav) { cardCal = new Date(cardCal.getFullYear(), cardCal.getMonth() + Number(nav.dataset.m), 1); keepScroll(); return true; }
  if (act === "cardNo") { Q.setCard({ until: undefined }); keepScroll(); return true; }
  if (day || act === "cardCal") {
    const away = foldAway($set.querySelector(".st-cardcal")), y = $set.scrollTop, open = !day && !cardCal, u = Q.plan().card.until ? parseDay(Q.plan().card.until) : new Date();
    if (day) Q.setCard({ until: day.dataset.date });
    cardCal = open ? new Date(u.getFullYear(), u.getMonth(), 1) : null; $set.style.height = ""; render(); if (!open) away($set.querySelector(".st-until")?.closest(".st-lim")); $set.scrollTop = y;
    const el = open && $set.querySelector(".st-cardcal"); if (el && !reduced()) growIn(el); return true;
  }
  return false;
}
function planInput(el) {
  const Q = QUOTAS[page], k = el.dataset.q, l = Q.plan().limits.find(x => x.id === el.closest("[data-lim]")?.dataset.lim), v = Math.min(Number(el.max), Math.max(Number(el.min), Math.round(Number(el.value)) || 0));
  if (el.value.trim() !== "") { if (k === "used") Q.setUsed(l, v); else if (k === "left" || k === "total") Q.setCard({ [k]: v }); else Q.changeLimit(l.id, { [k]: v }); }
  setTimeout(() => { if (settingsOpen && QUOTAS[page] === Q && !$set.querySelector(".st-in:focus")) keepScroll(); }, 0); // Stand daneben nachziehen, ohne ein anderes Feld zu verlieren
}
// Integrationen (services.js): Zeile auf der Seite „Verbundene Apps“, Optionen auf einer eigenen Seite und erst sichtbar, wenn der Dienst eingeschaltet ist
const SVC = {
  ical: { sub: T("Google, Outlook, Apple und andere"), icon: `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3M12 12.5v4.5M9.9 15l2.1 2.1 2.1-2.1"/></svg>` },
  teamup: { sub: T("Kurse und Anmeldungen"), icon: `<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9" r="2.6"/><path d="M15.5 14.2c2.4.1 4.3 1.7 4.9 4.8"/></svg>` },
  btwb: { sub: T("Workout of the Day deiner Box"), icon: `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M7 9h6M7 12.5h9M9 21l3-4 3 4"/></svg>` }
};
const svcPage = (id, text, options) => {
  const s = SERVICES.find(x => x.id === id), on = serviceOn(id), rivals = serviceRivals(id).map(x => x.name).join(", ");
  if (s.always) return `<p class="pn-hint">${text}</p>${options()}`;
  return `<p class="pn-hint">${text}</p>
    <div class="st-list"><div class="st-sw-row"><span class="st-txt"><b>${T("{0} verwenden", s.name)}</b><small>${on ? T("Beim Ausschalten bleiben deine Angaben gespeichert.") : rivals ? T("Schaltet {0} aus: Beides zusammen geht nicht.", rivals) : T("Danach erscheinen hier die Einstellungen.")}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${on}" aria-label="${T("{0} verwenden", s.name)}" data-svc="${id}"><i></i></button></div></div>${on ? options() : ""}`;
};
const PAGES = {
  main() { // Untertitel: eine Zeile, was man darunter einstellt (kein Stand, keine Zahlen)
    return `<div class="st-list is-menu">
      ${row("general", `<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>`, T("Allgemein"), T("Wochenanfang, Startseite, Sprache"))}
      ${row("colors", `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/></svg>`, T("Design"), T("Farbschema und Farben"))}
      ${row("cals", `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3"/></svg>`, T("Kalender und Listen"), T("Anlegen, sortieren, ausblenden"))}
      ${row("templates", `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3M12 13v4M10 15h4"/></svg>`, T("Vorlagen und Symbole"), T("Vorlagen anlegen, Icons wählen"))}
      ${row("auto", `<svg class="is-gears" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M11.8 13.2L12.4 15.3L10.6 16.0L9.6 14.1L7.6 14.1L6.6 16.0L4.8 15.3L5.4 13.2L4.0 11.8L1.9 12.4L1.2 10.6L3.1 9.6L3.1 7.6L1.2 6.6L1.9 4.8L4.0 5.4L5.4 4.0L4.8 1.9L6.6 1.2L7.6 3.1L9.6 3.1L10.6 1.2L12.4 1.9L11.8 4.0L13.2 5.4L15.3 4.8L16.0 6.6L14.1 7.6L14.1 9.6L16.0 10.6L15.3 12.4L13.2 11.8zM6.2 8.6a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0zM13.7 15.2L12.1 13.6L13.6 12.1L15.2 13.7L17.0 13.2L17.7 11.0L19.6 11.6L19.1 13.8L20.4 15.1L22.6 14.6L23.2 16.5L21.0 17.2L20.5 19.0L22.1 20.6L20.6 22.1L19.0 20.5L17.2 21.0L16.5 23.2L14.6 22.6L15.1 20.4L13.8 19.1L11.6 19.6L11.0 17.7L13.2 17.0zM15.4 17.1a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0z"/></svg>`, T("Automatismen"), T("Nachrücken und Vorschläge"))}
      ${row("links", `<svg viewBox="0 0 24 24"><path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1"/></svg>`, T("Verbundene Apps"), T("Google, Outlook, Teamup, BTWB"))}
      ${row("widgets", `<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="9" rx="2.5"/><rect x="4" y="16" width="7" height="4" rx="1.5"/><rect x="14" y="16" width="6" height="4" rx="1.5"/></svg>`, T("Widgets"), T("Knöpfe im Widget wählen"))}
      ${row("notify", `<svg viewBox="0 0 24 24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>`, T("Benachrichtigungen"), T("Termine, Überblick, Rückblick"))}
      ${row("keys", `<svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="17" height="10" rx="2.5"/><path d="M7 10.5h.01M10 10.5h.01M13 10.5h.01M16 10.5h.01M8 14h8"/></svg>`, T("Tastenkürzel"), T("Bedienung am Rechner"))}
      ${row("sync", `<svg viewBox="0 0 24 24"><path d="M7.5 19.5a4.5 4.5 0 0 1-.9-8.9 6 6 0 0 1 11.6-1 5 5 0 0 1-.7 9.9z"/><path d="M12 10.5v4.6M9.9 13l2.1 2.1 2.1-2.1"/></svg>`, T("Konto"), T("Anmeldung, Import, Export"))}
    </div>`;
  },
  sync() { // Konto: Anmeldung, Sicherungen, Import, Export. Abgeglichen wird von selbst (db.js); einen Knopf dafür gibt es nur nach einem Fehler
    const s = dbStatus(), btn = (cls, act, label, more = "") => `<button type="button" class="${cls}" data-act="${act}"${more}>${label}</button>`;
    const line = s.state === "error" ? T("Fehler: {0}", esc(s.error)) : s.uid ? T("Angemeldet als {0}.", esc(s.email)) : s.state === "loading" ? T("Verbinde …") : s.linked ? T("Abgemeldet. Änderungen bleiben nur auf diesem Gerät, bis du dich wieder anmeldest.") : T("Nicht verbunden. Die Daten liegen nur auf diesem Gerät.");
    return `<p class="st-sec st-sec-first">${T("Anmeldung")}</p>
      <p class="pn-hint">${line}</p>
      ${s.uid ? accountHTML() : ""}
      ${s.uid || s.state === "error" ? `<div class="dt-actions ac-out">${s.state === "error" ? btn("bt-soft", "dbNow", T("Erneut versuchen")) : ""}${s.uid ? btn("bt-red", "dbOut", T("Abmelden")) : ""}</div>` : ""}<!-- abgemeldet steht das Anmeldefenster davor (gate.js) -->
      ${s.uid ? backupsHTML() : ""}
      <p class="st-sec">${T("Import")}</p>
      <p class="pn-hint">${T("Termine aus Google, Outlook oder Apple (.ics, .vcs, .csv) und Tasks aus Google Tasks, Todoist oder TickTick (.json, .csv), auch als ZIP.")}</p>
      <div class="dt-actions"><label class="bt-soft"><input type="file" data-f="icsFiles" accept=".ics,.vcs,.ical,.icalendar,.csv,.json,.zip,text/calendar,text/x-vcalendar,text/csv,text/comma-separated-values,application/json,application/zip" multiple hidden>${T("Datei auswählen")}</label></div>
      ${EXTRA.some(x => x.ics) ? `<div class="st-actions"><button type="button" class="st-link" data-act="icsClear">${T("Alle importierten Einträge löschen ({0})", EXTRA.filter(x => x.ics).length)}</button></div>` : ""}
      <p class="st-sec">${T("Export")}</p>
      <p class="pn-hint">${T("Zum Mitnehmen in eine andere App. „Alles“ sichert zusätzlich deine Einstellungen; beim Import ergänzt Hiutu daraus fehlende Termine und Tasks.")}</p>
      <div class="dt-actions">${btn("bt-soft", "outIcs", T("Termine") + " <small dir=\"ltr\">.ics</small>")}${btn("bt-soft", "outCsv", T("Tasks") + " <small dir=\"ltr\">.csv</small>")}${btn("bt-soft", "outAll", T("Alles") + " <small dir=\"ltr\">.json</small>")}</div>`;
  },
  general() {
    return `${setBox(T("Sprache"), T("Sprache der App."), seg("lang", LANGS.map(([id, name]) => [name, id]), LANG))}
      ${setBox(T("Woche beginnt am"), T("Gilt für Plan, Agenda-Leiste und Monatsansicht."), seg("weekStart", [[T("Montag"), 1], [T("Sonntag"), 0]], WEEK_START_DEFAULT))}
      ${LANG === "he" ? switchRow("hebDate", T("Jüdisches Datum"), T("Klein unter dem Tag in Agenda, Plan und Monatsansicht.")) : ""}
      ${setBox(T("Startseite"), T("Welche Seite beim Öffnen der App erscheint."), seg("startView", [[T("Agenda"), "today"], [T("Plan"), "week"], [T("Tasks"), "future"]], "today"))}
      ${setBox(T("Tag im Plan"), T("Welche Stunden der Plan zeigt. Frühere und spätere Termine bleiben erreichbar."), `<div class="st-pair">${timeIn("planStart", `data-sk="planStart"`, planHours()[0], 25)}<span>${T("bis")}</span>${timeIn("planEnd", `data-sk="planEnd"`, planHours()[1], 25)}</div>`)}`;
  },
  widgets() { // Knöpfe unten rechts je Widget (widget.js widgetButtons gibt sie weiter, AgendaWidget.button zeichnet sie)
    const on = widgetButtons(), chips = (w, sel) => `<div class="st-chips">${[["search", T("Suche")], ["mic", T("Mikrofon")], ["plus", T("Plus")]].map(([k, l]) => `<button type="button" class="st-chip${sel.includes(k) ? " is-on" : ""}" aria-pressed="${sel.includes(k)}" data-wbtn="${w}" data-k="${k}">${l}</button>`).join("")}</div>`;
    return `<p class="pn-hint">${T("Knöpfe unten rechts im Widget: Suche öffnet die Suche in der App, Mikrofon die Spracheingabe, Plus das Fenster zum Eintippen.")}</p>
      <div class="st-list">${setBox(T("Agenda-Widget"), "", chips("agenda", on.agenda))}
      ${setBox(T("Tasks-Widget"), T("Mehrere Knöpfe können Listenpunkte verdecken."), chips("list", on.list))}</div>`;
  },
  cals() {
    const order = calOrder(), hid = calHidden();
    const iconEditHTML = c => `<div class="st-iconedit"> <!-- Symbol-Auswahl direkt unter dem Kalender, der gerade bearbeitet wird -->
      <div class="st-iconedit-h"><b>${T("Symbol für {0}", esc(calName(c)))}</b><button type="button" class="st-link" data-act="calIconNone">${T("Kein Symbol")}</button></div>
      <p class="pn-hint">${T("Auto nimmt das Standard-Symbol des Kalenders. Bei „Kein Symbol“ zeigt jeder Titel sein eigenes.")}</p>
      ${iconPickerHTML("calicon", getSetting("calIcons", {})[c] || "")}</div>`;
    return `<p class="st-sec st-sec-first">${T("Kalender")}</p>
      <button type="button" class="pn-add" data-act="calNew">${T("+ Neuer Kalender")}</button>
      ${calNew ? `<div class="st-form st-addrule"><label>${T("Name")}<input class="st-in" data-f="calname" maxlength="24" autocomplete="off" placeholder="${T("z. B. Familie")}"></label><div class="st-actions"><button type="button" class="st-save" data-act="calAdd">${T("Hinzufügen")}</button><button type="button" class="st-link" data-act="calNew">${T("Abbrechen")}</button></div></div>` : ""}
      <div class="st-list st-sortable" data-sort="cal">${order.map(c => delAsk?.kind === "cal" && delAsk.id === c ? askHTML(calName(c), T("Seine Termine werden ausgeblendet. Wiederherstellen geht unten."), `data-c="${c}"`) : `<div class="st-rule st-calrow${hid.has(c) ? " is-off" : ""}${calIconEdit === c ? " is-editing" : ""}">${c === "Tasks" ? `<span class="st-grip-ph"></span>` : `<span class="st-grip" title="${T("Ziehen zum Sortieren")}" aria-hidden="true">${GRIP}</span>`}<i class="st-dot" style="background:${calColor(c)}"></i><input class="st-in st-calname" data-cal-name="${c}" value="${esc(calName(c))}" maxlength="24" autocomplete="off" aria-label="${T("Name des Kalenders")}">
        <button type="button" class="st-icon-btn${calIconEdit === c ? " is-on" : ""}" data-act="calIcon" data-c="${c}" title="${T("Symbol ändern")}">${calIcon(c) ? iconHTML(calIcon(c)) : "–"}</button>
        <button type="button" class="st-switch" role="switch" aria-checked="${!hid.has(c)}" data-act="calVis" data-c="${c}" aria-label="${T("Sichtbar")}"><i></i></button>${c === "Tasks" ? `<button type="button" class="pn-ico is-del" disabled style="visibility:hidden" aria-hidden="true">${xSVG}</button>` : `<button type="button" class="pn-ico is-del" data-act="calDel" data-c="${c}" aria-label="${T("Kalender entfernen")}">${xSVG}</button>`}</div>${calIconEdit === c ? iconEditHTML(c) : ""}`).join("")}</div>
      ${calRemoved().size ? `<button type="button" class="st-link" data-act="calRestore">${T("Entfernte Kalender wiederherstellen ({0})", calRemoved().size)}</button>` : ""}
      <p class="st-sec">${T("Aufgabenlisten")}</p>
      ${listsHTML(delAsk?.kind === "list" ? delAsk.id : null, askHTML)}
      <div class="st-list">
        ${setBox(T("Anzahl offener Tasks"), T("Zeigt unter Tasks neben dem Namen der Liste, wie viele offen sind."), "") + TASK_LISTS.map(l => switchRow("count-" + l, esc(listName(l)), "", !COUNT_OFF_DEFAULT.includes(l))).join("")}
      </div>`;
  },
  colors() { // Farben zum Aufklappen
    const head = (title, cs) => `<b>${title}</b><span class="st-dots" aria-hidden="true">${cs.map(c => `<i class="st-dot" style="background:${c}"></i>`).join("")}</span>`, cals = [...calOrder().filter(c => c !== "Tasks"), "Tasks"];
    const over = calOverrides(), dz = curDesign(), pal = dz.pal;
    const mixHTML = (c, cur) => { const [h, s, l] = hexToHsl(cur), tr = mixTrack(h, s, l); return `<div class="st-mix" data-mix="${esc(c)}"><label><span>${T("Farbton")}</span><input type="range" class="st-rng st-hue" min="0" max="359" value="${h}" data-mix-h></label><label><span>${T("Sättigung")}</span><input type="range" class="st-rng" min="0" max="100" value="${s}" data-mix-s style="background:${tr.s}"></label><label><span>${T("Helligkeit")}</span><input type="range" class="st-rng" min="15" max="92" value="${l}" data-mix-l style="background:${tr.l}"></label></div>`; };
    const cal = c => { const cur = calColor(c).toLowerCase(); return `<div class="st-cal"><div class="st-cal-h"><i class="st-dot" style="background:${cur}"></i><b>${esc(calName(c))}</b>${over[c] ? `<button type="button" class="st-link" data-cal-reset="${c}">${T("Standard")}</button>` : ""}</div>
      <div class="st-swatches">${pal.map(p => `<button type="button" class="st-swatch${p.toLowerCase() === cur ? " is-on" : ""}" data-cal-set="${c}" data-color="${p}" style="background:${p}" aria-label="${p}"></button>`).join("")}<button type="button" class="st-custom${pal.every(p => p.toLowerCase() !== cur) ? " is-on" : ""}" data-cal-mix="${c}" title="${T("Eigene Farbe mischen")}" aria-label="${T("Eigene Farbe mischen")}"></button></div>${mixCal === c ? mixHTML(c, cur) : ""}</div>`; };
    return `<p class="st-sec st-sec-first">${T("Design")}</p><div class="st-themes">${DESIGNS.map(d => `<button type="button" class="st-theme${d.id === currentDesign() ? " is-on" : ""}" data-design="${d.id}"><span class="st-sw" style="--g1:${d.sw[0]};--g2:${d.sw[0]};--a1:${d.sw[1]};--a2:${d.sw[1]};--w1:${d.sw[2]};--w2:${d.sw[2]};--t:${d.sw[3]}"><i></i><i></i><i></i></span><b>${d.name}</b></button>`).join("")}</div>
      <p class="st-sec">${T("Farben")}</p>
      <div class="st-list">${foldHTML("farben:cals", head(T("Kalenderfarben"), cals.map(calColor)), `<div class="st-cals">${cals.map(cal).join("")}</div>`)}
      ${foldHTML("farben:lists", head(T("Listenfarben"), TASK_LISTS.map(n => TASK_COLORS[n] || "#999999")), `<div class="st-cals">${TASK_LISTS.map(n => { const cur = (TASK_COLORS[n] || "#999999").toLowerCase(), key = "list:" + n; return `<div class="st-cal"><div class="st-cal-h"><i class="st-dot" style="background:${cur}"></i><b>${esc(listName(n))}</b></div>
      <div class="st-swatches">${LIST_PALETTE.map(p => `<button type="button" class="st-swatch${p.toLowerCase() === cur ? " is-on" : ""}" data-cal-set="${esc(key)}" data-color="${p}" style="background:${p}" aria-label="${p}"></button>`).join("")}<button type="button" class="st-custom${LIST_PALETTE.every(p => p.toLowerCase() !== cur) ? " is-on" : ""}" data-cal-mix="${esc(key)}" title="${T("Eigene Farbe mischen")}" aria-label="${T("Eigene Farbe mischen")}"></button></div>${mixCal === key ? mixHTML(key, cur) : ""}</div>`; }).join("")}</div>`)}</div>`;
  },
  templates() {
    const list = loadTemplates();
    return `<p class="st-sec st-sec-first">${T("Vorlagen")}</p><p class="pn-hint">${T("Vorlagen erscheinen in der Menüleiste im Plan und lassen sich in den Kalender ziehen. Termine mit gleichem Titel übernehmen Ort, Link und Vorlauf.")}</p>
      <button type="button" class="pn-add" data-edit="new">${T("+ Neue Vorlage")}</button>
      <div class="st-list st-sortable" data-sort="tpl">${list.map((t, i) => `<button type="button" class="st-row" data-edit="${i}"><span class="st-grip" title="${T("Ziehen zum Sortieren")}" aria-hidden="true">${GRIP}</span><i class="s-ico" data-cal="${esc(t.calendar)}" style="--c:${CAL_COLORS[t.calendar] || "#ccc"}">${iconHTML(t.icon || titleIcon(t.title) || iconFor(t))}</i><span class="st-txt"><b>${esc(t.title)}</b><small>${esc(calName(t.calendar))} · ${t.dur || 60} ${T("Min.")}${t.status === "planned" ? " · " + T("offen bis Teamup bestätigt") : ""}</small></span>${chev}</button>`).join("")}</div>
      <div class="st-actions"><button type="button" class="st-link" data-act="resetTpl">${T("Standardliste wiederherstellen")}</button></div>
      <p class="st-sec">${T("Symbol-Zuordnungen")}</p>${PAGES.icons()}`;
  },
  keys() {
    return helpGroups().map(([h, rows], i) => `<p class="st-sec${i ? "" : " st-sec-first"}">${h}</p><div class="st-list">${rows.map(([k, t]) => `<div class="st-key"><span class="st-kbd">${k.split(" ").map(x => `<kbd>${x}</kbd>`).join("")}</span><span>${t}</span></div>`).join("")}</div>`).join("");
  },
  tplEdit() {
    const t = editIdx === "new" ? { title: "", calendar: "Privat", dur: 60 } : loadTemplates()[editIdx] || {};
    return `<div class="st-form">
      <label>${T("Titel")}<input class="st-in" data-f="title" value="${esc(t.title || "")}" maxlength="60" autocomplete="off"></label>
      <div class="st-field"><span>${T("Kalender")}</span><div class="st-chips" data-f="calendar" data-val="${esc(t.calendar)}">${calOrder().filter(c => c !== HOLIDAY_CAL).map(c => `<button type="button" class="st-chip is-cal${c === t.calendar ? " is-on" : ""}" data-chip="${c}" data-cal="${c}" style="--c:${calColor(c)}">${esc(calName(c))}</button>`).join("")}</div></div>
      <label>${T("Dauer in Minuten")}<input class="st-in" data-f="dur" type="number" min="5" step="5" value="${t.dur || 60}"></label>
      <div class="st-field"><span>${T("Benachrichtigung")}</span>${tnHTML(leads(t.notify))}</div>
      <div class="st-field"><span>${T("Symbol (Auto = aus dem Titel)")}</span>${iconPickerHTML("icon", t.icon || "")}</div>
      <label>${T("Ort")}<input class="st-in" data-f="loc" value="${esc(t.loc || "")}" autocomplete="off"></label>
      <label>${T("Link")}<input class="st-in" data-f="link" value="${esc(t.link || "")}" autocomplete="off"></label>
      <div class="st-sw-row"><span class="st-txt"><b>${T("Offen, bis Teamup bestätigt")}</b><small>${T("Der Termin erscheint blass als „offen“, bis ein passender Teamup-Eintrag (z. B. WOD) ihn bestätigt.")}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${t.status === "planned"}" data-f="open" data-togl><i></i></button></div>
      <div class="st-actions"><button type="button" class="st-save" data-act="saveTpl">${T("Speichern")}</button>${editIdx === "new" ? "" : `<button type="button" class="st-del" data-act="delTpl">${T("Löschen")}</button>`}</div>
    </div>`;
  },
  icons() {
    const rules = loadIconRules(), re = ruleEdit === "new" || ruleEdit == null ? null : rules[ruleEdit];
    const rowHTML = (ico, label, editAttr, delAttr, cls = "") => `<div class="st-rule${cls}"><i class="st-ico is-plain">${iconHTML(ico)}</i><span class="st-txt"><b>${esc(label)}</b></span><button type="button" class="pn-ico" data-act="${editAttr[0]}" ${editAttr[1]} aria-label="${T("Zuordnung bearbeiten")}">${penSVG}</button><button type="button" class="pn-ico is-del" data-act="${delAttr[0]}" ${delAttr[1]} aria-label="${T("Zuordnung löschen")}">${xSVG}</button></div>`;
    return `<p class="pn-hint">${T("Kommt eines der Wörter im Titel vor, bekommt der Eintrag dieses Symbol. Ein Wort trifft nur als ganzes Wort, mit * am Ende alles, was so beginnt (einkauf* trifft auch Einkaufen). Weiter oben stehende Zuordnungen gehen vor.")}</p>
      <button type="button" class="pn-add" data-act="ruleNew">${T("+ Neue Zuordnung")}</button>
      ${ruleEdit == null ? "" : `<div class="st-form st-addrule">
        <label>${T("{0}: Wörter (mit Komma getrennt)", re ? T("Zuordnung bearbeiten") : T("Neue Zuordnung"))}<input class="st-in" data-f="words" placeholder="${T("z. B. Tim, Felix")}" autocomplete="off" value="${esc(re ? re.words.join(", ") : "")}"></label>
        <div class="st-field"><span>${T("Symbol")}</span>${iconPickerHTML("ricon", re ? re.icon : "")}</div>
        <div class="st-actions"><button type="button" class="st-save" data-act="addRule">${re ? T("Speichern") : T("Hinzufügen")}</button><button type="button" class="st-link" data-act="cancelRule">${T("Abbrechen")}</button></div>
      </div>`}
      <div class="st-list">${rules.map((r, i) => rowHTML(r.icon, (r.words || []).join(", "), ["editRule", `data-i="${i}"`], ["delRule", `data-i="${i}"`], i === ruleEdit ? " is-editing" : "")).join("")}</div>
      <p class="st-sec">${T("Probieren")}</p><p class="pn-hint">${T("Welcher Titel bekommt welches Symbol?")}</p>
      <div class="st-form"><input class="st-in" data-f="probe" placeholder="${T("Titel eingeben")}" autocomplete="off" aria-label="${T("Titel zum Probieren")}"><div class="st-probe"></div></div>`;
  },
  notify() { // Terminmeldungen zum Ende (notify.js keepsAfterEnd), Tagesüberblick und Abendrückblick: Meldungen der Android-App (notify.js digestPlan, TaskAlarms.java)
    // Schalter mit der Uhrzeit als kleinem Knopf darunter (nur, solange die Meldung an ist)
    const digestRow = (k, at, def, title, sub) => { const on = getSetting(k, true); return `<div class="st-sw-row st-dg"><span class="st-txt"><b>${title}</b><small>${sub}</small>${on ? timeIn(at, `data-sk="${at}"`, getSetting(at, def)) : ""}</span><button type="button" class="st-switch" role="switch" aria-checked="${on}" data-set="${k}" data-def="true"><i></i></button></div>`; };
    const app = window.Capacitor?.isNativePlatform?.(), hide = getSetting("evHide", true), xs = getSetting("evKeepX", []);
    return `<p class="st-sec st-sec-first">${T("Täglich")}</p>
      ${app ? "" : `<p class="pn-hint">${T("Diese Meldungen kommen nur in der Android-App.")}</p>`}
      <div class="st-list">
        ${digestRow("digestDay", "digestDayAt", 480, T("Tagesüberblick"), T("Termine und Tasks des Tages. Antippen öffnet die Agenda."))}
        ${digestRow("digestEve", "digestEveAt", 1260, T("Abendrückblick"), getSetting("rollover", true) ? T("Nur wenn Tasks des Tages offen sind. Offene rücken um Mitternacht von selbst nach.") : T("Nur wenn Tasks des Tages offen sind. „Morgen erledigen“ verschiebt sie, ohne die App zu öffnen."))}
      </div>
      <p class="st-sec">${T("Termine")}</p>
      <div class="st-list">
        ${switchRow("evHide", T("Zum Ende des Termins entfernen"), hide ? T("An: Die Meldung verschwindet, sobald der Termin endet.") : T("Aus: Die Meldung bleibt, bis du sie wegwischst."))}
        ${setBox(T("Ausnahmen"), hide ? T("Meldungen dieser Termine bleiben auch nach dem Ende stehen.") : T("Meldungen dieser Termine verschwinden, sobald sie enden."), `<div class="st-addrow">${comboIn("keep", `data-f="keepT" placeholder="${T("Titel des Termins")}" aria-label="${T("Titel des Termins")}"`)}<button type="button" class="st-save st-flat" data-act="keepAdd">${T("Hinzufügen")}</button></div>${xs.length ? `<div class="st-keeps">${xs.map((x, i) => `<div class="st-rule"><span class="st-txt"><b>${esc(x)}</b></span><button type="button" class="pn-ico is-del" data-act="keepDel" data-i="${i}" aria-label="${T("Ausnahme entfernen")}">${xSVG}</button></div>`).join("")}</div>` : ""}`)}
      </div>`;
  },
  links() { // verbundene Dienste (services.js), Optionen je Dienst auf eigener Seite
    return `<p class="pn-hint">${T("Dienste, die Hiutu mit deinen Terminen verbindet. Du entscheidest, welche du verwendest.")}</p>
      <div class="st-list">${SERVICES.map(s => row("svc-" + s.id, SVC[s.id].icon, s.name, SVC[s.id].sub, (s.id === "ical" ? subList().length : serviceOn(s.id)) ? T("An") : "")).join("")}</div>`;
  },
  auto() {
    return `<p class="st-sec st-sec-first">${T("Automatisch")}</p>
      <div class="st-list">
        ${switchRow("rollover", T("Aufgaben ziehen um Mitternacht nach"), T("Nicht erledigte Aufgaben mit vergangenem Datum rücken auf heute (Wiederkehrende auf den nächsten Termin, im Kalender ausgeblendete werden abgehakt). Wie oft eine Aufgabe nachrückt, zählt für die Altlasten."))}
        ${switchRow("tplApply", T("Termine übernehmen ihre Vorlage"), T("Ein Termin, dessen Titel einer Vorlage entspricht, bekommt deren Ort, Link, Symbol und Benachrichtigung."))}
      </div>
      <p class="st-sec">${T("Altlasten und Vorschläge")}</p>
      <div class="st-list">
        ${setBox(T("Altlast ab"), T("So oft nachgerückt, dann erscheint die Aufgabe unter Altlasten."), numIn("staleMin", getSetting("staleMin", 3), 1, 30, "×"))}
        ${(() => { const W = listWindows(); return setBox(T("Arbeit: Vorschlagsfenster"), T("Aufgaben der Liste Arbeit werden nur in dieser Zeit vorgeschlagen."), `<div class="st-pair">${nestIn("windows", "Arbeit.from", "min", W.Arbeit.from)}<span>${T("bis")}</span>${nestIn("windows", "Arbeit.to", "min", W.Arbeit.to)}</div>`) + switchRow("workdaysOnly", T("Arbeit nur werktags"), T("Am Wochenende keine Arbeits-Vorschläge.")) + setBox(T("Shopping: Vorschlagsfenster"), T("Ladenöffnungszeiten für Shopping-Aufgaben."), `<div class="st-pair">${nestIn("windows", "Shopping.from", "min", W.Shopping.from)}<span>${T("bis")}</span>${nestIn("windows", "Shopping.to", "min", W.Shopping.to)}</div>`); })()}
        ${setBox(T("Listen für Vorschläge"), T("Aus ausgeschalteten Listen schlägt die Agenda nichts vor."), "") + TASK_LISTS.map(l => switchRow("suggest-" + l, esc(listName(l)), T("Aufgaben dieser Liste vorschlagen."), !SUGGEST_OFF_DEFAULT.includes(l))).join("")}
        ${(() => { const D = taskDurs(); return setBox(T("Geschätzte Dauer (Minuten)"), T("Kurz: Anrufe, Nachrichten. Normal: alles andere. Lang: Steuer, Reparatur, Planen."), `<div class="st-pair">${["short", "normal", "long"].map(k => `<span class="st-unit">${{ short: T("kurz"), normal: T("normal"), long: T("lang") }[k]}${nestIn("durs", k, "num", D[k])}</span>`).join("")}</div>`); })()}
      </div>`;
  },
  "svc-ical"() { // abonnierte Kalender (abo.js)
    const line = s => { // Stand des Abrufs; im Browser ist er bei den großen Anbietern gesperrt, dann holt ihn die Handy-App
      const { n, status } = subInfo(s), count = n === 1 ? T("1 Termin") : T("{0} Termine", n), at = status && new Date(status.at).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
      if (!status) return n == null ? T("Noch nicht abgerufen.") : count;
      if (status.ok) return `${count} · ${T("abgerufen um {0}", at)}`;
      if (status.err === "net" && !window.Capacitor?.isNativePlatform?.()) return n == null ? T("Der Browser darf diese Adresse nicht abrufen. Das macht die Android-App mit demselben Konto, danach stehen die Termine auch hier.") : `${count} · ${T("kommen über die Android-App")}`;
      return T("Abruf um {0} fehlgeschlagen: {1}.", at, esc(icalError(status.err))) + (n == null ? "" : " " + T("Der letzte Stand bleibt stehen."));
    };
    const short = s => { const { n, status } = subInfo(s); return `${esc(calName(s.cal))} · ${status && !status.ok && status.err !== "net" ? T("Abruf fehlgeschlagen") : n == null ? T("Noch nicht abgerufen.") : n === 1 ? T("1 Termin") : T("{0} Termine", n)}`; };
    const list = subList(), dot = s => `<i class="st-dot" style="background:${calColor(s.cal)}"></i>`;
    return svcPage("ical", T("Hiutu zeigt Termine aus deinen anderen Kalendern und hält sie aktuell. Ändern kannst du sie nur dort."), () => `
      <p class="st-sec">${T("Kalender hinzufügen")}</p>
      <div class="st-list">
        ${setBox(T("iCal-Adresse"), T("Behandle sie wie ein Passwort: Wer sie kennt, kann den Kalender lesen."), `<div class="st-addrow"><input class="st-in" data-f="aboUrl" placeholder="https://… .ics" inputmode="url" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${T("iCal-Adresse")}"><button type="button" class="st-save st-flat" data-act="aboAdd">${T("Abonnieren")}</button></div><p class="pn-hint" data-abo-say hidden></p>`)}
      </div>
      <p class="st-sec">${T("Wo steht die Adresse?")}</p>
      <div class="st-list">
        ${[["Google", T("Am Rechner auf calendar.google.com: Einstellungen › links den Kalender wählen › „Kalender integrieren“ › ganz unten „Privatadresse im iCal-Format“ kopieren (englisch „Secret address in iCal format“). Die öffentliche Adresse und der Einbettungscode gehen nicht. Neue Termine gibt Google oft erst nach Stunden weiter.")], ["Outlook", T("Am Rechner in Outlook im Web: Einstellungen › Kalender › Freigegebene Kalender › „Kalender veröffentlichen“ › ICS-Link kopieren. Firmen sperren das manchmal.")], ["Apple", T("In der Kalender-App oder auf icloud.com: Kalender freigeben › „Öffentlicher Kalender“ › Link kopieren. Der Kalender ist dann für alle lesbar, die den Link kennen.")]].map(([n, t]) => foldHTML("help:" + n, `<b>${n}</b>`, `<p class="pn-hint">${t}</p>`)).join("")}
      </div>
      ${list.length ? `<p class="st-sec">${T("Abonnierte Kalender")}</p>
      <div class="st-list">${list.map(s => `<div data-abo="${esc(s.id)}">${foldHTML("abo:" + s.id, `<b>${esc(subName(s))}</b><small>${short(s)}</small>`, `
        <p class="pn-hint">${line(s)}</p>
        <div class="st-foldset"><b>${T("Kalender in Hiutu")}</b>${calChips(s.cal, "data-abo-cal")}</div>
        <div class="st-foldset is-line"><span class="st-txt"><b>${T("Erinnerungen übernehmen")}</b><small>${T("Hiutu meldet sich so, wie es im abonnierten Kalender eingestellt ist.")}</small></span><button type="button" class="st-switch" role="switch" aria-checked="${!!s.notify}" aria-label="${T("Erinnerungen übernehmen")}" data-act="aboNotify"><i></i></button></div>
        <div class="dt-actions"><button type="button" class="bt-soft" data-act="aboFetch">${T("Jetzt abrufen")}</button><button type="button" class="bt-red" data-act="aboDel">${T("Abo entfernen")}</button></div>`, dot(s), `<input class="st-in st-foldname" data-abo-name value="${esc(subName(s))}" placeholder="${esc(subName({ ...s, name: "" }))}" maxlength="40" enterkeyhint="done" aria-label="${T("Name")}" autocomplete="off">`)}</div>`).join("")}</div>` : ""}`);
  },
  "svc-teamup"() {
    const feedLine = () => {
      const s = feedStatus();
      if (!feedUrl()) return T("Keine Adresse eingetragen.");
      if (!s) return T("Noch nicht abgerufen.");
      const t = new Date(s.at).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
      return s.ok ? tr({ de: `Zuletzt abgerufen um ${t} Uhr: ${s.n} Einträge.`, en: `Last fetched at ${t}: ${s.n} entries.`, he: `השליפה האחרונה ב-${t}: ${s.n} רשומות.` }) : tr({ de: `Abruf um ${t} Uhr fehlgeschlagen: ${s.err}.`, en: `Fetch at ${t} failed: ${s.err}.`, he: `השליפה ב-${t} נכשלה: ${s.err}.` });
    };
    return svcPage("teamup", T("Hiutu holt deine Anmeldungen aus Teamup, zeigt freie Plätze und meldet, wenn du dich für einen Kurs anmelden kannst."), () => `
      <p class="st-sec">${T("Verbindung")}</p>
      <div class="st-list">
        ${setBox(T("Teamup-Kalenderadresse"), T("Teamup › Registrierungen › Kalenderexport: die private Adresse hier einfügen. Die App holt daraus deine Anmeldungen (WOD, Yoga …). Die Adresse bleibt nur in diesem Browser. Ohne Adresse zeigt die App Platzhalter."), `<input class="st-in" data-sk="teamupUrl" data-kind="text" placeholder="https://goteamup.com/users/ical/…" value="${esc(getSetting("teamupUrl", ""))}" autocomplete="off" autocapitalize="off" spellcheck="false"><p class="pn-hint">${esc(feedLine())}</p>${feedUrl() ? `<div class="st-actions"><button type="button" class="st-link" data-act="teamupFetch">${T("Jetzt abrufen")}</button></div>` : ""}`)}
        ${setBox(T("Teamup-Studio für Links"), T("Adresse des Stundenplans deines Studios. Daraus baut die App den Link zu jedem Teamup-Termin."), `<input class="st-in" data-sk="teamupStudio" data-kind="text" value="${esc(getSetting("teamupStudio", TEAMUP_STUDIO))}" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
        ${setBox(T("Kalender für Teamup-Termine"), T("Hier stehen deine Anmeldungen. Eigene Termine, die Teamup bestätigen soll, müssen auch in diesem Kalender liegen."), calChips(feedCal(), "data-tu-cal"))}
      </div>
      ${planHTML(QUOTAS["svc-teamup"])}
      <p class="st-sec">${T("Termine bestätigen")}</p>
      <div class="st-list">
        ${switchRow("teamup", T("Teamup bestätigt eigene Termine"), T("Ein Teamup-Eintrag mit einem der Stichwörter zur selben Zeit macht einen offenen eigenen Termin zum bestätigten (ein Eintrag statt zwei). Auch doppelte Einträge mit gleichem Titel und Beginn werden zusammengeführt."))}
        ${setBox(T("Stichwörter für bestätigte Termine"), T("Ein Teamup-Eintrag mit einem dieser Wörter im Titel bestätigt den eigenen Termin zur selben Zeit. Mehrere mit Komma."), `<input class="st-in" data-sk="teamupWords" data-kind="text" value="${esc(getSetting("teamupWords", "WOD"))}" autocomplete="off">`)}
        ${setBox(T("Eigene Titel, die bis zur Anmeldung offen sind"), T("Importierte Termine mit diesen Titeln (z. B. aus Google) zeigt die App transparent, bis Teamup eine passende Anmeldung liefert. Mehrere mit Komma."), `<input class="st-in" data-sk="teamupOwn" data-kind="text" value="${esc(getSetting("teamupOwn", "Crossfit, Endurance, Yoga"))}" autocomplete="off">`)}
      </div>
      <p class="st-sec">${T("Direkt anmelden (Beta)")}</p>
      <div class="st-list">
        ${switchRow("teamupDirect", T("In Hiutu anmelden"), T("Ein Tipp auf „Direkt anmelden“ in den Details oder „Anmelden“ in der Benachrichtigung bucht den Kurs verbindlich, ohne die Teamup-App. Klappt das nicht, bleibt der Link in die App. Teamup bietet das nicht offiziell an, es kann also jederzeit ausfallen."), false)}
      </div>${getSetting("teamupDirect", false) ? tuLoginHTML() : ""}
      <p class="st-sec">${T("Meldungen")}</p>
      <div class="st-list">
        ${switchRow("teamupNotify", T("Meldung zum Anmeldestart"), T("Sobald du dich für einen deiner offenen Kurse anmelden kannst, kommt eine Meldung mit „Anmelden“. Nur in der Android-App."))}
        ${window.Capacitor?.isNativePlatform?.() ? setBox(T("Teamup-Kurs aus Benachrichtigungen öffnen"), T("Ist „In Hiutu anmelden“ aus, öffnet „Anmelden“ in einer Benachrichtigung den Kurs in der Teamup-App. Ohne die Android-Erlaubnis „Über anderen Apps einblenden“ zeigt Teamup oft nur den Stundenplan von heute."), `<p class="pn-hint" data-ov>…</p><div class="st-actions" data-ov-act hidden><button type="button" class="st-link" data-act="overlay">${T("Erlauben")}</button></div>`) : ""}
      </div>`);
  },
  "svc-btwb"() {
    const names = btwbNames(), me = btwbMe();
    return svcPage("btwb", T("Zeigt das Workout of the Day deiner Box in den Details von Crossfit und Endurance."), () => `
      <p class="st-sec">${T("Verbindung")}</p>
      <div class="st-list">
        ${btwbReady() ? "" : setBox(T("Automatisch ausfüllen"), T("Füge den Link zur Webseite deiner Box ein, am besten zur Seite mit dem Workout of the Day. Hiutu sucht dort Schlüssel und Track."), `<input class="st-in" data-f="btwbUrl" placeholder="https://…" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${T("Link zur Webseite deiner Box")}"><p class="pn-hint" data-bf role="status" hidden></p><div class="st-actions"><button type="button" class="st-save" data-act="btwbFind">${T("Suchen")}</button></div>`)}
        ${setBox(T("Workout of the Day: BTWB-Schlüssel"), T("Zeigt das Workout deiner Box (Beyond the Whiteboard) in den Details von Crossfit und Endurance. Schlüssel und Track stehen im Quelltext der WOD-Seite deiner Box (btwb_config: data-api_key und data-track_ids)."), `<input class="st-in" data-sk="btwbKey" data-kind="text" value="${esc(getSetting("btwbKey", ""))}" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
        ${setBox(T("Workout of the Day: BTWB-Track"), T("Nummer des Tracks, z. B. 123456; mehrere mit Komma."), `<input class="st-in" data-sk="btwbTrack" data-kind="text" inputmode="numeric" value="${esc(getSetting("btwbTrack", ""))}" autocomplete="off">`)}
      </div>
      <p class="st-sec">${T("Ranking")}</p>
      <div class="st-list">
        ${setBox(T("Dein Name in BTWB"), T("Genau wie in der Rangliste deiner Box. Hiutu hebt damit deinen Platz hervor."), `${comboIn("btwbMe", `data-sk="btwbMe" data-kind="text" value="${esc(me)}" spellcheck="false" aria-label="${T("Dein Name in BTWB")}"`)}${me && names.length ? `<p class="pn-hint">${names.some(isMe) ? T("In den Ranglisten gefunden.") : T("In den geladenen Ranglisten noch nicht gefunden.")}</p>` : ""}`)}
        ${setBox(T("Dein Geschlecht"), T("Danach richten sich die Gewichte im Workout, z. B. 60 statt 60/42,5 kg. Sind Männer und Frauen getrennt, öffnet sich das Ranking mit deiner Gruppe."), seg("btwbSex", [[T("Männlich"), "m"], [T("Weiblich"), "w"]], ""))}
      </div>
      <p class="st-sec">${T("Männer und Frauen getrennt")}</p>
      <div class="st-list">
        ${setBox(T("Mit deinem BTWB-Konto anmelden"), T("Freiwillig. Beyond the Whiteboard zeigt nur angemeldeten Mitgliedern, wer bei den Männern und wer bei den Frauen steht. Ohne Anmeldung stehen im Ranking alle in einer Liste."), loginHTML())}
      </div>`);
  }
};

// Anmeldung bei BTWB: wofür das Passwort gebraucht wird, was gespeichert wird, Stand und Knopf
function loginHTML() {
  const l = btwbLogin(), day = t => new Date(t).toLocaleDateString(LOCALE, { day: "numeric", month: "long" });
  const why = [[T("Wofür dein Passwort?"), T("Nur für die Anmeldung bei Beyond the Whiteboard. Du gibst es auf deren Seite ein. Hiutu liest es nicht und speichert es nicht.")],
    [T("Was macht Hiutu damit?"), T("Taucht im Ranking ein neuer Name auf, sieht Hiutu in den Ergebnissen deiner Box nach, ob er bei den Männern oder den Frauen steht. Eingetragen oder geändert wird dort nichts.")],
    [T("Was bleibt gespeichert?"), T("Dass du angemeldet bist, nur auf diesem Gerät. Und wer zu welcher Gruppe gehört: Das gleicht Hiutu über dein Konto mit deinen anderen Geräten ab. Beim Abmelden löscht Hiutu beides überall.")]];
  return `<dl class="st-why">${why.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    ${!canLogin() ? `<p class="pn-hint">${T("Die Anmeldung geht nur in der Android-App. Bist du hier und dort mit demselben Hiutu-Konto verbunden, gilt sie auch für das Ranking auf diesem Gerät.")}</p>` : `${l ? `<p class="pn-hint" role="status">${l.lost ? T("Die Anmeldung vom {0} ist am {1} abgelaufen.", day(l.at), day(l.lost)) : T("Angemeldet seit {0}.", day(l.at))}</p>` : ""}
    <div class="st-actions">${l && !l.lost ? "" : `<button type="button" class="st-save" data-act="btwbLogin">${l ? T("Neu anmelden") : T("Bei BTWB anmelden")}</button>`}${l ? `<button type="button" class="st-link" data-act="btwbLogout">${T("Abmelden")}</button>` : ""}</div>`}`;
}
// Teamup-Konto für „Direkt anmelden“ (Beta)
function tuLoginHTML() {
  if (!canBook()) return `<p class="pn-hint">${T("Das geht nur in der Android-App.")}</p>`;
  if (!studioId()) return `<p class="pn-hint">${T("Trage zuerst oben dein Teamup-Studio ein.")}</p>`;
  const l = bookLogin(), day = t => new Date(t).toLocaleDateString(LOCALE, { day: "numeric", month: "long" });
  return `<p class="pn-hint" role="status" data-tu-say>${!l ? T("Melde dich einmal mit E-Mail und Passwort auf der Seite von Teamup an. Hiutu liest und speichert dein Passwort nicht.") : l.lost ? T("Die Anmeldung vom {0} ist am {1} abgelaufen.", day(l.at), day(l.lost)) : T("Angemeldet seit {0}.", day(l.at))}</p>
    <div class="st-actions">${l && !l.lost ? "" : `<button type="button" class="st-save" data-act="tuLogin">${l ? T("Neu anmelden") : T("Bei Teamup anmelden")}</button>`}${l ? `<button type="button" class="st-link" data-act="tuLogout">${T("Abmelden")}</button>` : ""}</div>`;
}
async function tuAccount(out) {
  let ok = true;
  try { if (out) await bookSignOut(); else ok = await bookSignIn({ info: T("Melde dich bei Teamup an. Hiutu liest und speichert dein Passwort nicht."), cancel: T("Abbrechen"), rtl: RTL }); } catch { ok = false; }
  if (!settingsOpen || page !== "svc-teamup") return;
  keepScroll();
  if (!ok) { const p = $set.querySelector("[data-tu-say]"); if (p) p.textContent = T("Du bist noch nicht angemeldet."); }
}
async function btwbAccount(out) {
  try { if (out) await btwbSignOut(); else if (!await btwbSignIn({ info: T("Melde dich bei Beyond the Whiteboard an. Hiutu liest und speichert dein Passwort nicht."), cancel: T("Abbrechen"), rtl: RTL })) return; } catch { return; }
  if (settingsOpen && page === "svc-btwb") keepScroll();
}
// Schlüssel und Track aus der Webseite der Box lesen; was fehlt, sagt der Hinweis unter dem Feld
async function fillBtwb() {
  const inp = $set.querySelector('[data-f="btwbUrl"]'), hint = $set.querySelector("[data-bf]"), btn = $set.querySelector('[data-act="btwbFind"]');
  if (!inp || btn.disabled) return;
  const say = t => { hint.textContent = t; hint.hidden = false; $set.style.height = ""; };
  if (!inp.value.trim()) return inp.focus();
  btn.disabled = true; inp.classList.remove("is-bad"); say(T("Sucht auf der Webseite …"));
  try {
    const { key, track } = await findBtwb(inp.value);
    setSetting("btwbKey", key); setSetting("btwbTrack", track); resetBtwb(); refreshViews();
    if (settingsOpen && page === "svc-btwb") { $set.style.height = ""; render(); }
  } catch (err) {
    btn.disabled = false; inp.classList.add("is-bad");
    say({ url: T("Das ist kein gültiger Link."), browser: T("Im Browser darf Hiutu diese Seite nicht lesen. Nimm die Android-App oder füge hier den Quelltext der Seite ein (Strg+U)."), none: T("Auf der Seite steht kein BTWB-Workout. Öffne die Seite mit dem Workout of the Day und füge deren Link ein.") }[err.message] || T("Die Seite ließ sich nicht laden. Prüfe Link und Verbindung."));
  }
}
$set.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches('[data-f="btwbUrl"]')) { e.preventDefault(); fillBtwb(); } });
// Kalender abonnieren (abo.js): prüft die Adresse, danach erscheint der Kalender mit seinen Optionen
async function addAbo() {
  const inp = $set.querySelector('[data-f="aboUrl"]'), hint = $set.querySelector("[data-abo-say]"), btn = $set.querySelector('[data-act="aboAdd"]');
  const say = t => { hint.textContent = t; hint.hidden = false; $set.style.height = ""; };
  if (!inp.value.trim()) return inp.focus();
  if (btn.disabled) return;
  btn.disabled = true; inp.classList.remove("is-bad"); say(T("Ruft den Kalender ab …"));
  try {
    const cals = writableCals(), s = await addSub(inp.value, cals.includes("Privat") ? "Privat" : cals[0]);
    refreshViews(); folds.abo = s.id; // neu: gleich offen, damit der Kalender wählbar ist
    if (settingsOpen && page === "svc-ical") { $set.style.height = ""; render(); $set.querySelector(`[data-abo="${s.id}"]`)?.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" }); }
  } catch (err) {
    btn.disabled = false; inp.classList.add("is-bad");
    say({ url: T("Das ist kein gültiger Link."), public: T("Das ist die öffentliche Adresse oder der Link zum Ansehen. Nimm in Google die „Privatadresse im iCal-Format“, sie steht ganz unten."), twice: T("Diesen Kalender hast du schon abonniert."), noical: T("Unter dieser Adresse liegt kein Kalender. Die richtige endet meist auf .ics.") }[err.message] || T("Der Kalender ließ sich nicht laden. Prüfe Adresse und Verbindung."));
  }
}
$set.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches('[data-f="aboUrl"]')) { e.preventDefault(); addAbo(); } else if (e.key === "Enter" && e.target.matches("[data-abo-name]")) e.target.blur(); });
const redrawAbo = () => { if (settingsOpen && page === "svc-ical" && !$set.querySelector(".st-in:focus")) keepScroll(); };
onSubs(redrawAbo);

// Sicherungen in der Datenbank (db.js): je Stand, wie viele Termine und Tasks heute fehlen; „Zurückholen“ ergänzt nur diese
const bkMissing = b => { let d = {}; try { d = JSON.parse(b.v); } catch {} const L = k => { try { return JSON.parse(d[k] || "[]"); } catch { return []; } };
  const he = new Set(EXTRA.map(x => String(x.id))), ht = new Set(TASKS.map(x => String(x.id)));
  return { e: L("extra-entries").filter(x => x.id != null && !he.has(String(x.id))), t: L("tasks-v2").filter(x => x.id != null && !ht.has(String(x.id))) }; };
function backupsHTML() {
  const head = `<p class="st-sec">${T("Sicherungen in der Cloud")}</p><p class="pn-hint">${T("Jede Stunde und jeden Tag (14 Tage lang) automatisch. „Zurückholen“ ergänzt Termine und Tasks, die heute fehlen; Vorhandenes bleibt, wie es ist.")}</p>`;
  if (backups == null) return head + `<div class="st-actions"><button type="button" class="st-link" data-act="bkLoad">${T("Sicherungen anzeigen")}</button></div>`;
  if (backups === "loading") return head + `<p class="pn-hint">${T("Lädt …")}</p>`;
  if (typeof backups === "string") return head + `<p class="pn-hint">${esc(backups)}</p>`;
  if (!backups.length) return head + `<p class="pn-hint">${T("Noch keine Sicherung vorhanden.")}</p>`;
  const fmt = t => new Date(t).toLocaleString(LOCALE, { weekday: "short", day: "numeric", month: LANG === "en" ? "short" : "numeric", hour: "2-digit", minute: "2-digit" });
  return head + `<div class="st-list">${backups.map((b, i) => { const m = bkMissing(b), n = m.e.length + m.t.length;
    return `<div class="st-rule st-bk"><span class="st-txt"><b>${fmt(b.t)}</b><small>${T("{0} Termine · {1} Tasks", b.n[0] ?? "?", b.n[1] ?? "?")} · ${n ? T("{0} Termine und {1} Tasks fehlen heute", m.e.length, m.t.length) : T("nichts fehlt")}</small></span>${n ? `<button type="button" class="st-save st-save-sm" data-act="bkRestore" data-i="${i}">${T("Zurückholen")}</button>` : ""}</div>`; }).join("")}</div>`;
}
// Export (transfer.js): eigene Termine, Tasks oder alles als Datei; abonnierte Termine und Teamup-Kurse gehören dem jeweiligen Dienst und fehlen
async function exportData(act) {
  const day = isoDay(new Date()), [name, mime, text] = act === "outIcs" ? [`hiutu-${T("Termine")}-${day}.ics`, "text/calendar", icsOut(EXTRA)] : act === "outCsv" ? [`hiutu-${T("Tasks")}-${day}.csv`, "text/csv", csvOut(TASKS, listName)] : [`hiutu-${day}.json`, "application/json", backupText()];
  try { if (await saveFile(name, mime, text)) showNote(T("Gespeichert")); } catch { showNote(T("Die Datei konnte nicht gespeichert werden.")); }
}
function restoreBackup(b) {
  const m = bkMissing(b), before = snap();
  if (!m.e.length && !m.t.length) return;
  EXTRA.push(...m.e); TASKS.push(...m.t); saveExtra(); saveTasks(); refreshViews(); keepScroll();
  offerUndo(T("{0} Termine und {1} Tasks zurückgeholt", m.e.length, m.t.length), before);
}
function saveCalIcon(box) { // Kalender-Symbol: leer = Standard
  const o = { ...getSetting("calIcons", {}) }, v = box.querySelector("input[type=hidden]").value;
  if (v) o[calIconEdit] = v; else delete o[calIconEdit];
  setSetting("calIcons", o); refreshViews(); keepScroll();
}
// Vorschläge für Ausnahmen: Titel der Termine von 8 Wochen zurück bis 8 Wochen voraus, die häufigsten oben (schon eingetragene nicht)
function keepCands() {
  const n = new Map(), have = new Set(getSetting("evKeepX", []).map(x => x.toLowerCase()));
  for (let i = 0, w = addDays(mondayOf(new Date()), -56); i < 17; i++, w = addDays(w, 7))
    eventsForWeek(w).forEach(e => { const k = e.title?.trim().toLowerCase(); if (e.reminder || e.cont || !k || have.has(k)) return; const c = n.get(k); if (c) c.n++; else n.set(k, { title: e.title.trim(), n: 1 }); });
  return [...n.values()].sort((a, b) => b.n - a.n || a.title.localeCompare(b.title, LANG)).map(x => x.title);
}
// Felder mit Vorschlagsliste (comboIn): cands = alle Vorschläge, max = so viele zeigen, pick = Vorschlag angetippt
const COMBOS = {
  keep: { cands: keepCands, max: 8, pick: (f, v) => { f.value = v; addKeep(); } },
  btwbMe: { cands: btwbNames, max: 200, pick: (f, v) => { f.value = v; f.blur(); f.dispatchEvent(new Event("change", { bubbles: true })); } }
};
let comboList = null; // Vorschläge, solange das Eingabefeld offen ist
const suggOf = f => $set.querySelector("#sugg-" + f.dataset.combo);
function closeSugg(f) { const box = suggOf(f); if (box) box.hidden = true; f.setAttribute("aria-expanded", "false"); }
function openSugg(f) {
  const box = suggOf(f), c = COMBOS[f.dataset.combo];
  comboList ||= c.cands();
  const q = f.value.trim().toLowerCase(), hits = comboList.filter(x => x.toLowerCase().includes(q)).slice(0, c.max);
  if (document.activeElement !== f || !hits.length || (hits.length === 1 && hits[0].toLowerCase() === q)) return closeSugg(f); // nichts (mehr) auszuwählen
  box.innerHTML = hits.map(x => `<button type="button" class="st-sugg-row" role="option" data-sugg="${esc(x)}"><b><bdi>${esc(x)}</bdi></b></button>`).join("");
  box.hidden = false; f.setAttribute("aria-expanded", "true");
  box.scrollTop = 0; markSugg(box); showSugg(box);
}
// Liste unter dem Rand oder hinter der Tastatur: so weit hochschieben, dass man sie sieht, das Feld bleibt im Bild
function showSugg(box) {
  const b = box.getBoundingClientRect(), f = box.previousElementSibling.getBoundingClientRect(), vv = visualViewport, end = Math.min($set.getBoundingClientRect().bottom, (vv?.offsetTop || 0) + (vv?.height ?? innerHeight)) - 12;
  const by = Math.min(b.bottom - end, f.top - $set.getBoundingClientRect().top - 90);
  if (by > 0) $set.scrollBy({ top: by, behavior: reduced() ? "auto" : "smooth" });
}
visualViewport?.addEventListener("resize", () => { const box = settingsOpen && $set.querySelector(".st-sugg:not([hidden])"); if (box) showSugg(box); });
const markSugg = box => {
  box.classList.remove("more-down"); // erst ohne den Verlauf messen: er zählt selbst zur Höhe und bliebe sonst bei kurzen Listen stehen
  box.classList.toggle("more-down", box.scrollTop + box.clientHeight < box.scrollHeight - 2);
};
// Ausnahme für Terminmeldungen hinzufügen (Titel, doppelte ohne Groß/klein ignoriert)
function addKeep() {
  const f = fieldVal("keepT"), v = f.value.trim(), xs = getSetting("evKeepX", []), typing = document.activeElement === f;
  if (!v) return f.focus();
  const isNew = !xs.some(x => x.toLowerCase() === v.toLowerCase());
  setSetting("evKeepX", [isNew ? v : xs.find(x => x.toLowerCase() === v.toLowerCase()), ...xs.filter(x => x.toLowerCase() !== v.toLowerCase())]); // neu (oder schon vorhanden) oben: direkt unter dem Feld sichtbar, die übrigen rücken nach unten
  comboList = null; keepScroll(); // Höhe des Fensters bleibt (keepScroll), der Inhalt darunter wächst
  if (typing) { keepQuiet = true; fieldVal("keepT").focus({ preventScroll: true }); } // Tastatur bleibt offen (sie zu schließen ließ das Fenster springen), Vorschläge bleiben zu
  // Rückmeldung: Zeile aufklappen und aufleuchten lassen
  const row = $set.querySelector(".st-keeps .st-rule"); if (!row) return;
  const rb = row.getBoundingClientRect(), vb = (visualViewport?.height ?? innerHeight) - 12; // über der Tastatur ins Bild, vor growIn gemessen
  if (rb.bottom > vb) $set.scrollBy({ top: rb.bottom - vb, behavior: reduced() ? "auto" : "smooth" });
  if (isNew) { growIn(row); if (!reduced()) row.animate([{ marginBottom: "-6px" }, { marginBottom: "0px" }], { duration: FLOW.ms - 100, easing: FLOW.ease }); }
  const c = "color-mix(in srgb, var(--seg-active) 22%, transparent)", o = "color-mix(in srgb, var(--seg-active) 0%, transparent)";
  row.animate([{ background: c }, { background: c, offset: .35 }, { background: o }], { duration: reduced() ? 900 : 1400, easing: "ease-out" });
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
function tnAddValue() { // eigene Zeit übernehmen: Zahl × Einheit
  const inp = $set.querySelector("[data-tn-n]"), n = Number(inp.value), f = Number($set.querySelector("[data-tn-u].is-on").dataset.tnU);
  if (!(n > 0)) { inp.classList.add("is-bad"); inp.focus(); return; }
  const cur = JSON.parse(fieldVal("notify").dataset.val), v = Math.round(n * f);
  tnRedraw(cur.includes(v) ? cur : [...cur, v].sort((a, b) => a - b), false);
}
function saveTemplate() {
  const title = fieldVal("title").value.trim();
  if (!title) { fieldVal("title").focus(); fieldVal("title").classList.add("is-bad"); return; }
  const list = loadTemplates().map(t => ({ ...t })), old = editIdx === "new" ? {} : list[editIdx] || {};
  const sel = JSON.parse(fieldVal("notify").dataset.val);
  const loc = fieldVal("loc").value.trim(), link = fieldVal("link").value.trim(), icon = fieldVal("icon").value.trim();
  const t = { ...old, title, calendar: fieldVal("calendar").dataset.val, dur: Math.max(5, Number(fieldVal("dur").value) || 60), notify: sel.length ? (sel.length === 1 ? sel[0] : sel) : undefined,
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
  box.innerHTML = list.length ? list.map(i => `<button type="button" class="st-pick${i === value ? " is-on" : ""}" data-pick="${esc(i)}">${iconHTML(i)}</button>`).join("") : `<span class="st-none">${T("Nichts gefunden")}</span>`;
}
function setPicked(box, icon) { // gewähltes Symbol in das versteckte Feld und die Vorschau übernehmen
  const hid = box.querySelector("input[type=hidden]"); hid.value = icon;
  box.querySelector(".st-icon-cur").innerHTML = icon ? iconHTML(icon) : autoHTML;
  box.querySelectorAll(".st-pick").forEach(b => b.classList.toggle("is-on", b.dataset.pick === icon));
}

// Sortieren am Griff (Vorlagen, Kalender, Aufgabenlisten): die anderen Zeilen weichen aus, beim Loslassen gilt die neue Reihenfolge
let sortDrag = null;
$set.addEventListener("pointerdown", e => {
  const grip = e.target.closest(".st-sortable .st-grip");
  if (!grip || e.button > 0) return;
  e.preventDefault();
  const list = grip.closest(".st-sortable");
  if (list.dataset.sort === "cal" && calIconEdit) { calIconEdit = null; list.querySelector(".st-iconedit")?.remove(); list.querySelector(".is-editing")?.classList.remove("is-editing"); } // offene Symbol-Auswahl stört die Abstände
  const row = grip.closest(".st-sortable > *"), rows = [...list.children].filter(r => r.querySelector(":scope > .st-grip")), i = rows.indexOf(row);
  const rects = rows.map(r => r.getBoundingClientRect()), gap = rows.length > 1 ? rects[1].top - rects[0].bottom : 0;
  sortDrag = { kind: list.dataset.sort, row, rows, rects, i, to: i, y0: e.clientY, shift: rects[i].height + gap };
  row.classList.add("is-drag");
  rows.forEach(r => { if (r !== row) r.style.transition = "transform .18s ease"; });
  grip.setPointerCapture?.(e.pointerId);
});
$set.addEventListener("pointermove", e => {
  if (!sortDrag) return;
  const d = sortDrag, dy = e.clientY - d.y0, mid = d.rects[d.i].top + d.rects[d.i].height / 2 + dy;
  d.row.style.transform = `translateY(${dy}px)`;
  d.to = d.rects.filter((r, k) => k !== d.i && r.top + r.height / 2 < mid).length; // neue Stelle: Zahl der Zeilen, deren Mitte darüber liegt
  d.rows.forEach((r, k) => { if (r !== d.row) r.style.transform = k > d.i && k <= d.to ? `translateY(${-d.shift}px)` : k < d.i && k >= d.to ? `translateY(${d.shift}px)` : ""; });
});
const endSort = () => {
  if (!sortDrag) return;
  const { kind, i, to } = sortDrag;
  sortDrag = null;
  if (to !== i) {
    if (kind === "tpl") { const list = loadTemplates(), [t] = list.splice(i, 1); list.splice(to, 0, t); saveTemplates(list); buildTemplates(); if (trayOpen) renderTray(); }
    else if (kind === "cal") { const o = calOrder().filter(c => c !== "Tasks"), [c] = o.splice(i, 1); o.splice(to, 0, c); setSetting("calOrder", [...o, ...calRemoved()]); refreshViews(); }
    else if (kind === "list") listsMove(i, to);
  }
  keepScroll();
};
$set.addEventListener("pointerup", endSort);
$set.addEventListener("pointercancel", endSort);
$set.addEventListener("click", e => {
  const t = e.target;
  const ti = t.closest(".st-tp .tp-i"); if (ti) return pickRow(ti);
  const tw = t.closest("[data-tw]"); if (tw) { const id = page + "|" + tw.dataset.tw; drawTw(twOpen === id ? null : id); const tp = twOpen && $set.querySelector(".st-tp:not([inert])"); if (!tp) return; if (!reduced()) tp.animate(TW_IN, { duration: 180, easing: "cubic-bezier(.2, .8, .2, 1)" });
    const pr = tp.getBoundingClientRect(), sr = $set.getBoundingClientRect(), over = RTL ? sr.left + 12 - pr.left : pr.right - (sr.right - 12); if (over > 0) tp.style.insetInlineStart = -over + "px"; // am Knopf ausgerichtet, nicht über den Fensterrand (RTL: links) // am Knopf links ausgerichtet, rechts nicht über den Fensterrand
    return tp.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" }); } // Rad ganz ins Bild
  if (t.closest("[data-tw-ok]")) return drawTw(null);
  if (twOpen && !t.closest(".st-tp")) { drawTw(null); if (!t.closest("[data-act], [data-set], [data-go], [data-close]")) return; } // Tipp daneben schließt das Rad
  if (t.closest(".st-sortable .st-grip")) return; // Griff öffnet nichts (z. B. die Vorlage)
  if (t.closest("[data-close]")) return closeSettings();
  const go = t.closest("[data-go]"); if (go) { page = go.dataset.go; delAsk = null; backups = null; editIdx = null; ruleEdit = null; mixCal = null; calIconEdit = null; calNew = false; return render(); }
  const ed = t.closest("[data-edit]"); if (ed) { editIdx = ed.dataset.edit === "new" ? "new" : Number(ed.dataset.edit); page = "tplEdit"; return render(); }
  const mx = t.closest("[data-cal-mix]"); if (mx) { mixCal = mixCal === mx.dataset.calMix ? null : mx.dataset.calMix; return keepScroll(); }
  const tn = t.closest("[data-tn]");
  if (tn) { const cur = JSON.parse(fieldVal("notify").dataset.val), v = tn.dataset.tn === "" ? null : Number(tn.dataset.tn); return tnRedraw(v == null ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v].sort((a, b) => a - b), !!$set.querySelector(".st-tnadd")); }
  const tu = t.closest("[data-tn-u]"); if (tu) { tu.parentElement.querySelectorAll("button").forEach(b => b.classList.toggle("is-on", b === tu)); return; }
  const chip = t.closest("[data-chip]"); if (chip) { const box = chip.parentElement; box.dataset.val = chip.dataset.chip; box.querySelectorAll(".st-chip").forEach(b => b.classList.toggle("is-on", b === chip)); return; }
  const cs = t.closest("[data-cal-set]"); if (cs) { setCalColor(cs.dataset.calSet, cs.dataset.color); return keepScroll(); }
  const how = t.closest("[data-ac]"); if (how) { accountClick(how, redrawAccount); return; }
  const cr = t.closest("[data-cal-reset]"); if (cr) { setCalColor(cr.dataset.calReset, null); return keepScroll(); }
  const dg = t.closest(".st-theme[data-design]"); // nicht [data-design]: das trägt auch <html>
  if (dg) { applyDesign(dg.dataset.design); render(); requestAnimationFrame(tintPast); return; }
  const sv = t.closest("[data-svc]");
  if (sv) { // Dienst ein- oder ausschalten: seine Einstellungen klappen auf bzw. weg
    const id = sv.dataset.svc, on = !serviceOn(id), h0 = $set.offsetHeight;
    setService(id, on); if (on && id === "teamup") loadFeed(true);
    refreshViews(); $set.style.height = ""; render();
    const h1 = $set.offsetHeight;
    if (h1 !== h0 && !reduced()) $set.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
    return $set.querySelector("[data-svc]").focus({ preventScroll: true });
  }
  const sw = t.closest("[data-set]");
  if (sw) { const k = sw.dataset.set, v = !getSetting(k, sw.dataset.def !== "false"); setSetting(k, v); sw.setAttribute("aria-checked", String(v)); refreshViews(); if (k === "evHide" || k === "digestDay" || k === "digestEve" || k === "teamupDirect") keepScroll(); return; } // evHide: Texte des Schalters und der Ausnahmen wechseln
  const pk = t.closest("[data-pick]"); if (pk) { const box = pk.closest(".st-icon"); setPicked(box, box.querySelector("input[type=hidden]").value === pk.dataset.pick ? "" : pk.dataset.pick); if (box.dataset.picker === "calicon") saveCalIcon(box); return; }
  const sg = t.closest("[data-sseg] button"); if (sg) { const k = sg.parentElement.dataset.sseg; setSetting(k, JSON.parse(sg.dataset.v)); if (k === "lang") return location.reload(); if (k === "weekStart") refreshViews(); return keepScroll(); }
  const wb = t.closest("[data-wbtn]"); if (wb) { toggleWidgetButton(wb.dataset.wbtn, wb.dataset.k); return keepScroll(); }
  const tg = t.closest("[data-togl]"); if (tg) { tg.setAttribute("aria-checked", String(tg.getAttribute("aria-checked") !== "true")); return; }
  const act = t.closest("[data-act]")?.dataset.act;
  if (act === "calDel") { delAsk = { kind: "cal", id: t.closest("[data-c]").dataset.c }; return keepScroll(); }
  if (act === "dellist") { delAsk = { kind: "list", id: t.closest("[data-name]").dataset.name }; return keepScroll(); }
  if (act === "delNo") { delAsk = null; return keepScroll(); }
  if (act === "delOk") {
    const ask = delAsk; delAsk = null;
    if (ask?.kind === "list") { listsDelete(ask.id); return keepScroll(); }
    if (ask?.kind === "cal") { // entfernen mit Rückgängig wie überall
      const c = ask.id, name = calName(c), restore = removeCalendar(c);
      refreshViews(); keepScroll();
      return offerUndo(T("„{0}“ entfernt", name), () => { restore(); refreshViews(); if (settingsOpen && page === "cals") keepScroll(); });
    }
    return keepScroll();
  }
  if (page === "cals" && listsClick(t, keepScroll)) return;
  if (QUOTAS[page] && planClick(t, act)) return;
  const fd = t.closest("[data-fold]"); if (fd) return toggleFold(fd.dataset.fold);
  const abo = t.closest("[data-abo]")?.dataset.abo, ac = t.closest("[data-abo-cal]");
  const tc = t.closest("[data-tu-cal]"); if (tc) { setSetting("teamupCal", tc.dataset.tuCal); refreshViews(); return keepScroll(); }
  if (ac) { changeSub(abo, { cal: ac.dataset.aboCal }); refreshViews(); return keepScroll(); }
  if (act === "aboAdd") { addAbo(); return; }
  if (act === "aboNotify") { changeSub(abo, { notify: !subList().find(s => s.id === abo)?.notify || undefined }); refreshViews(); return keepScroll(); }
  if (act === "aboFetch") { loadSubs(true); return; }
  if (act === "aboDel") {
    const name = subName(subList().find(s => s.id === abo)), back = removeSub(abo);
    refreshViews(); $set.style.height = ""; render();
    return offerUndo(T("„{0}“ entfernt", esc(name)), () => { back(); refreshViews(); if (settingsOpen && page === "svc-ical") { $set.style.height = ""; render(); } });
  }
  if (act === "btwbFind") { fillBtwb(); return; }
  if (act === "tuLogin" || act === "tuLogout") { tuAccount(act === "tuLogout"); return; }
  if (act === "btwbLogin" || act === "btwbLogout") { btwbAccount(act === "btwbLogout"); return; }
  if (act === "teamupFetch") { loadFeed(true); return; }
  if (act === "overlay") { requestOverlay(); return; }
  if (act === "dbOut") { closeSettings(); signOutDb(); return; }
  if (act === "dbNow") { syncAgain(); return; }
  if (act === "outIcs" || act === "outCsv" || act === "outAll") return exportData(act);
  if (act === "bkLoad") { backups = "loading"; keepScroll(); listBackups().then(l => { backups = l; }, e => { backups = T("Laden fehlgeschlagen: {0}", e.message); }).then(() => { if (settingsOpen && page === "sync") keepScroll(); }); return; }
  if (act === "bkRestore") { const b = Array.isArray(backups) && backups[Number(t.closest("[data-i]").dataset.i)]; if (b) restoreBackup(b); return; }
  if (act === "icsClear") { const before = snap(), n = EXTRA.filter(x => x.ics).length; EXTRA.splice(0, EXTRA.length, ...EXTRA.filter(x => !x.ics)); saveExtra(); refreshViews(); render(); offerUndo(T("{0} importierte Einträge gelöscht", n), before); return; } // nur Einträge aus dem Import (haben ics); selbst angelegte bleiben
  if (act === "calNew") { calNew = !calNew; render(); return fieldVal("calname")?.focus(); }
  if (act === "calAdd") {
    const name = fieldVal("calname").value.trim();
    if (!name || calNameTaken(name)) { fieldVal("calname").classList.add("is-bad"); fieldVal("calname").focus(); return; }
    const used = new Set(Object.values(CAL_COLORS).map(v => v.toLowerCase())), pal = curDesign().pal;
    addCalendar(name, pal.find(p => !used.has(p.toLowerCase())) || pal[0]); calNew = false; refreshViews(); return render();
  }
  if (act === "calRestore") { setSetting("calRemoved", []); refreshViews(); return keepScroll(); }
  if (act === "calVis") { const c = t.closest("[data-c]").dataset.c, h = calHidden(); h.has(c) ? h.delete(c) : h.add(c); setSetting("calHidden", [...h]); refreshViews(); return keepScroll(); }
  if (act === "calIcon") { // Symbol-Auswahl klappt unter der Zeile auf bzw. zu (ein offener Editor eines anderen Kalenders klappt erst zu)
    const c = t.closest("[data-c]").dataset.c, next = calIconEdit === c ? null : c, open = $set.querySelector(".st-iconedit");
    const swap = () => { calIconEdit = next; keepScroll(); const ed = $set.querySelector(".st-iconedit"); if (ed && !reduced()) growIn(ed); };
    if (open && !reduced()) return shrinkOut(open, swap);
    return swap();
  }
  if (act === "calIconNone") { const o = { ...getSetting("calIcons", {}) }; o[calIconEdit] = ""; setSetting("calIcons", o); refreshViews(); return keepScroll(); }
  if (act === "pickClear") { const box = t.closest(".st-icon"); setPicked(box, ""); if (box.dataset.picker === "calicon") saveCalIcon(box); return; }
  if (act === "tnAdd" || act === "tnNo") return tnRedraw(JSON.parse(fieldVal("notify").dataset.val), act === "tnAdd");
  if (act === "tnOk") return tnAddValue();
  if (act === "saveTpl") return saveTemplate();
  if (act === "delTpl") { const list = loadTemplates().filter((_, i) => i !== editIdx); saveTemplates(list); buildTemplates(); if (trayOpen) renderTray(); page = "templates"; editIdx = null; return render(); }
  if (act === "resetTpl") { saveTemplates(defaultTemplates()); buildTemplates(); if (trayOpen) renderTray(); return render(); }
  if (act === "keepAdd") return addKeep();
  const kp = t.closest("[data-sugg]"); if (kp) { const f = kp.closest(".st-combo").querySelector(".st-in"); return COMBOS[f.dataset.combo].pick(f, kp.dataset.sugg); }
  if (act === "keepDel") {
    const xs = getSetting("evKeepX", []), i = Number(t.closest("[data-i]").dataset.i), name = xs[i], row = t.closest(".st-rule");
    fieldVal("keepT")?.blur(); // nie zurück ins Eingabefeld: Es steht oben, das Fenster spränge dorthin
    const drop = () => { setSetting("evKeepX", xs.filter((_, k) => k !== i)); keepScroll(); };
    if (reduced() || !row) drop(); else { row.style.pointerEvents = "none"; row.animate([{ marginTop: "0px" }, { marginTop: i ? "-6px" : "0px", marginBottom: i ? "0px" : "-6px" }], { duration: 240, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }); shrinkOut(row, drop); } // Zeile klappt zu (samt Abstand), die übrigen rücken weich nach
    return offerUndo(T("„{0}“ entfernt", name), () => { setSetting("evKeepX", xs); if (settingsOpen && page === "notify") keepScroll(); });
  }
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
$set.addEventListener("scroll", e => { if (e.target.matches?.(".st-sugg")) markSugg(e.target); }, true);
let keepQuiet = false; // nach dem Hinzufügen: Feld bleibt fokussiert, Vorschläge erst wieder beim Tippen (sonst decken sie die neue Zeile zu)
$set.addEventListener("focusin", e => { if (e.target.matches("[data-combo]") && !keepQuiet) openSugg(e.target); });
$set.addEventListener("focusout", e => { if (e.target.matches("[data-combo]")) { closeSugg(e.target); comboList = null; } });
$set.addEventListener("pointerdown", e => { if (e.target.closest(".st-sugg") || e.target.closest('[data-act="keepAdd"], [data-act="keepDel"]') && document.activeElement?.matches('[data-f="keepT"]')) e.preventDefault(); }); // Vorschlag oder Hinzufügen antippen lässt das Feld fokussiert: die Tastatur bleibt offen, das Fenster springt nicht
$set.addEventListener("input", e => {
  if (e.target.matches("[data-combo]")) { keepQuiet = false; openSugg(e.target); }
  else if (e.target.matches('[data-f="probe"]')) probe();
  else if (e.target.matches("[data-picksearch]")) { const box = e.target.closest(".st-icon"); fillPicks(box.querySelector(".st-picks"), e.target.value, box.querySelector("input[type=hidden]").value); }
  else if (e.target.matches('[data-f="words"]')) { const box = $set.querySelector(".st-icon"), q = e.target.value.split(",")[0].trim(); if (box && !box.querySelector("[data-picksearch]").value) fillPicks(box.querySelector(".st-picks"), q, box.querySelector("input[type=hidden]").value); } // Wörter vorschlagen
  else e.target.classList.remove("is-bad");
});
$set.addEventListener("change", e => { // Kalenderdateien gewählt: Vorschau öffnen (icsin.js)
  if (!e.target.matches('[data-f="icsFiles"]')) return;
  const f = [...e.target.files]; e.target.value = ""; openIcsFiles(f);
});
$set.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches(".pn-name")) { e.target.blur(); return; } if (e.key === "Enter" && e.target.matches('[data-f="keepT"]')) { e.preventDefault(); addKeep(); return; } if (e.key === "Enter" && e.target.matches("[data-tn-n]")) { e.preventDefault(); tnAddValue(); return; } if (e.key === "Enter" && e.target.matches("input.st-in") && page === "tplEdit") { e.preventDefault(); saveTemplate(); } });
$set.addEventListener("input", e => { // Farbmischer: Farbe live übernehmen, ohne neu zu zeichnen
  const m = e.target.closest("[data-mix]"); if (!m || !e.target.matches(".st-rng")) return;
  const v = a => Number(m.querySelector(`[data-mix-${a}]`).value), h = v("h"), s = v("s"), l = v("l"), hex = hslToHex(h, s, l), tr = mixTrack(h, s, l);
  setCalColor(m.dataset.mix, hex, true); m.closest(".st-cal").querySelector(".st-dot").style.background = hex;
  m.querySelector("[data-mix-s]").style.background = tr.s; m.querySelector("[data-mix-l]").style.background = tr.l;
});
$set.addEventListener("change", e => {
  if (e.target.closest("[data-mix]")) { if (e.target.closest("[data-mix]").dataset.mix.startsWith("list:")) refreshViews(); keepScroll(); }
  if (e.target.matches(".pn-name")) return listsRename(e.target, keepScroll);
  if (e.target.matches("[data-abo-name]")) { changeSub(e.target.closest("[data-abo]").dataset.abo, { name: e.target.value.trim() !== e.target.placeholder && e.target.value.trim() || undefined }); return setTimeout(redrawAbo, 0); }
  const cn = e.target.closest("[data-cal-name]");
  if (cn) { // Kalender umbenennen: leer oder doppelt geht nicht (zurück und kurz wackeln)
    const id = cn.dataset.calName, name = cn.value.trim();
    if (!name || calNameTaken(name, id)) { cn.value = calName(id); cn.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 260 }); return; }
    renameCalendar(id, name); refreshViews(); return;
  }
  if (e.target.matches("[data-q]")) return planInput(e.target);
  const el = e.target.closest("[data-sk]"); if (!el) return;
  const k = el.dataset.sk, kind = el.dataset.kind;
  let v = kind === "hr" ? Number(el.value.split(":")[0]) : kind === "min" ? (() => { const [h, m] = el.value.split(":").map(Number); return h * 60 + m; })() : kind === "num" ? Math.max(Number(el.min) || 0, Number(el.value) || 0) : el.value.trim();
  if (Number.isNaN(v)) return keepScroll(); // Uhrzeit-Feld geleert: nichts speichern, das Feld zeigt wieder den alten Wert
  if (el.dataset.sp) { const base = k === "windows" ? listWindows() : k === "durs" ? taskDurs() : getSetting(k, {}), o = JSON.parse(JSON.stringify(base)), ps = el.dataset.sp.split("."); let tg = o; ps.slice(0, -1).forEach(p => { tg = tg[p] ??= {}; }); tg[ps.at(-1)] = v; setSetting(k, o); }
  else setSetting(k, v);
  if (k === "btwbKey" || k === "btwbTrack") resetBtwb();
  if (/^btwb/.test(k)) setTimeout(() => { if (settingsOpen && page === "svc-btwb" && !$set.querySelector(".st-in:focus")) keepScroll(); }, 0); // Ausfüllhilfe und Hinweis zum Namen
  if (k === "teamupUrl") loadFeed(true); // neue Adresse: sofort abrufen
  if (k === "planStart" || k === "planEnd") { // Tag im Plan: Raster neu, beide Knöpfe zeigen die gültigen Werte (ohne neu zu zeichnen, sonst springt das offene Rad)
    loadHours();
    planHours().forEach((h, i) => { const b = $set.querySelector(`[data-tw="${i ? "planEnd" : "planStart"}"]`); if (b) { b.innerHTML = twLabel(hhmm(h * 60)); b.nextElementSibling.value = hhmm(h * 60); } });
  }
  refreshViews();
});
onFeed(() => { if (settingsOpen && page === "svc-teamup") keepScroll(); }); // Stand des Abrufs aktualisieren
const redrawAccount = () => { if (settingsOpen && page === "sync") { $set.style.height = ""; keepScroll(); } };
onDb(() => { if (settingsOpen && page === "sync" && !accountBusy()) keepScroll(); }); // Anmelde- und Abgleichstand aktualisieren
$sscrim.addEventListener("click", closeSettings);

export function openSettings(quiet = false, start = "main") { // quiet: Übergabe von einem anderen Fenster, der abgedunkelte Hintergrund bleibt ruhig stehen
  $set.style.height = ""; // feste Höhe vom letzten Mal (keepScroll) gilt nicht mehr
  if (settingsOpen) return;
  settingsOpen = true; resetAccount(); page = start; folds = {}; editIdx = null; delAsk = null; lastPage = start;
  render();
  $sscrim.hidden = $set.hidden = false;
  layerOpen("settings", settingsBack);
  if (!reduced()) { if (quiet !== true) $sscrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }); sheetIn($set); }
}
// Für die Suche: alle Unterseiten mit Symbol, Titel und den Überschriften ihrer Optionen, aus den Seiten selbst gelesen (neue Optionen sind so gleich auffindbar)
export function settingsPages() {
  const dom = p => { const t = document.createElement("template"); try { t.innerHTML = PAGES[p](); } catch (err) { console.warn("Einstellungen", p, err); } return t.content; };
  const own = new Set([...Object.keys(CAL_COLORS).map(calName), ...TASK_LISTS.map(listName), ...subList().map(subName)]); // Zeilen je Kalender oder Liste sind keine Optionen
  const rows = ["main", "links"].flatMap(from => [...dom(from).querySelectorAll(".st-row[data-go]")].map(r => ({ page: r.dataset.go, icon: r.querySelector(".st-ico")?.innerHTML || "", title: r.querySelector("b").textContent, sub: r.querySelector("small").textContent })));
  return rows.filter((r, i) => PAGES[r.page] && rows.findIndex(x => x.page === r.page) === i).map(r => ({ ...r,
    opts: [...new Set([...dom(r.page).querySelectorAll(["cals", "templates"].includes(r.page) ? ".st-sec" : ".st-sec, .st-txt > b")].filter(x => !x.closest("[data-go]")).map(x => x.textContent.trim()).filter(x => x && !own.has(x)))] })); // dort stehen eigene Namen (Kalender, Vorlagen): nur die Abschnitte zählen
}
// Zurück (Android-Geste, Esc): erst eine Unterseite hoch, dann schließen. Auf einer Unterseite belegt die Ebene danach wieder einen Verlaufseintrag.
function settingsUp() { page = parentOf(page); delAsk = null; backups = null; editIdx = null; ruleEdit = null; mixCal = null; calIconEdit = null; calNew = false; render(); }
function settingsBack() {
  if (!settingsOpen) return;
  if (page === "main") return closeSettings();
  settingsUp(); layerOpen("settings", settingsBack);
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
// „?“: Tastenkürzel öffnen bzw. wieder schließen
document.addEventListener("keydown", e => {
  if (e.key !== "?" || e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (settingsOpen) { if (page === "keys") { e.preventDefault(); closeSettings(); } return; }
  if (sheetOpen || detailOpen || panelOpen || searchOpen) return;
  e.preventDefault(); openSettings(false, "keys");
}, true);
// Esc: erst eine Unterseite zurück, dann schließen
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !settingsOpen) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (page === "main") closeSettings(); else settingsUp();
}, true);