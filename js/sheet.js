// Menüs: neuer Termin/Erinnerung (Plus) und Aufgaben-Menü
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { initSubEdit, subEditHTML } from "subedit";
import { readNote, subRows, writeNote } from "subtasks";
import { agendaDay, agTimes } from "agenda";
import { initWheels, pickRow, ROW, wheelHTML, wheelInput } from "wheel";
import {
  ALLDAY_CAL,
  calName,
  calOrder,
  writableCals,
  CAL_COLORS,
  CAL_ICONS,
  FIXED_CAL_ICON
} from "cals";
import { addDays, buildRepeat, closeLayer, esc, EVREFS, EXTRA, fmtDay, isNight, isoDay, isWeekend, layerClosed, layerOpen, leads, locKind, markup, mins, mondayOf, OVERLAY, pad2, parseDay, parseRepeat, sameDay, saveExtra, saveTasks, setTasks, sheetIn, sheetOut, snap, TASKS, isLong } from "core";
import { atQuery, contactOf, findContacts, hasContacts, kindFor, lookupContact, stopSearch, whoOf } from "contacts";
import { detailOpen } from "detail";
import { fmtMin } from "dnd";
import { tabs } from "dom";
import { dirX, LANG, LOCALE, T, tr } from "i18n";
import {
  DEFAULT_ICON,
  iconFor,
  iconHTML,
  ICON_DB,
  faNameOf,
  norm,
  searchIcons,
  uniqueIcons
} from "icons";
import { closeMonth } from "month";
import { planMonth } from "views";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { closeTray, show } from "shell";
import {
  boxState,
  listOf,
  META_LIST,
  starSVG,
  TASK_COLORS,
  TASK_LISTS,
  listName
} from "tasks";
import { offerUndo } from "undo";
import { guessVoice, logVoice, voiceOnDevice, withPerson } from "voice";
// ---------- Neuer Eintrag (Plus-Menü) ----------
const PICK_ICONS = ICON_DB.slice(0, 31).map(x => x[0]);

const $scrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $sheet = Object.assign(document.createElement("section"), { className: "sheet sheet-top", hidden: true });
document.body.append($scrim, $sheet);
export let sheetOpen = false, draft = null;
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Wiederholen: ohne Auswahl = nie
const REPEATS = [["daily", T("Täglich")], ["weekly", T("Wöchentlich")], ["monthly", T("Monatlich")], ["yearly", T("Jährlich")]];
const REPEAT_LABEL = { daily: T("Täglich"), weekly: T("Wöchentlich"), monthly: T("Monatlich"), yearly: T("Jährlich") };
const WD_SHORT = tr({ de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], he: ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"] }), WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
const UNITS = tr({
  de: { d: ["Tag", "Tage", "Täglich"], w: ["Woche", "Wochen", "Wöchentlich"], m: ["Monat", "Monate", "Monatlich"] },
  en: { d: ["Day", "Days", "Daily"], w: ["Week", "Weeks", "Weekly"], m: ["Month", "Months", "Monthly"] },
  he: { d: ["יום", "ימים", "כל יום"], w: ["שבוע", "שבועות", "כל שבוע"], m: ["חודש", "חודשים", "כל חודש"] }
});
// Klartext einer Wiederholungsregel (Vorgaben und eigene Regeln wie "2w:13"); leer, wenn unbekannt
export function repeatText(r) {
  const c = parseRepeat(r);
  if (!c) return REPEAT_LABEL[r] || "";
  const base = c.n === 1 ? UNITS[c.unit][2] : tr({ de: `Alle ${c.n} ${UNITS[c.unit][1]}`, en: `Every ${c.n} ${UNITS[c.unit][1].toLowerCase()}`, he: `כל ${c.n} ${UNITS[c.unit][1]}` });
  return c.days ? `${base}: ${WD_ORDER.filter(k => c.days.includes(k)).map(k => WD_SHORT[k]).join(", ")}` : c.last ? `${base}: ${T("letzter Tag")}` : base;
}
const PRESET_RULE = { daily: "1d", weekly: "1w", monthly: "1m", yearly: "12m" };
// Klick im Wiederholen-Fenster (Vorgabe, "Eigene", Zahl, Einheit, Wochentag): ändert den Entwurf; true = war einer davon
function rpClick(d, t) {
  const rp = t.closest("[data-rp]");
  if (rp) { d.repeat = d.repeat === rp.dataset.rp ? "" : rp.dataset.rp; d.panel = null; return true; }
  const k = t.closest("[data-rpc]")?.dataset.rpc;
  if (!k) return false;
  const cur = parseRepeat(d.repeat), wd = parseDay(d.date).getDay();
  if (k === "own") { d.rpView = "custom"; if (!cur) d.repeat = PRESET_RULE[d.repeat] || "1w"; return true; }
  if (k === "back") { d.rpView = null; return true; }
  if (!cur) return true;
  let { n, unit, days, last } = cur;
  if (k === "inc") n = Math.min(99, n + 1);
  else if (k === "dec") n = Math.max(1, n - 1);
  else if (k[0] === "u") { unit = k[1]; days = null; last = false; }
  else if (k === "last") last = !last;
  else if (k[0] === "w") {
    const x = Number(k[1]), have = days || [wd];
    days = have.includes(x) ? have.filter(y => y !== x) : [...have, x];
    if (!days.length) days = have; // mindestens ein Tag bleibt
  }
  if (days && days.length === 1 && days[0] === wd) days = null; // nur der Starttag: folgt dem Datum
  d.repeat = buildRepeat(n, unit, days, last);
  return true;
}
export const NOTIFS = [["", T("Keine")], [0, T("Startzeit")], [5, T("5 Min.")], [15, T("15 Min.")], [30, T("30 Min.")], [60, T("1 Stunde")], [1440, T("1 Tag")], [10080, T("1 Woche")]];
// Ganztägig: Zeiten bezogen auf 9 Uhr am Tag (notify.js), daher „Um 10 Uhr“ = −60 und „Am Vortag“ = 1440
export const NOTIFS_DAY = [["", T("Keine")], [0, T("Um 9 Uhr")], [-60, T("Um 10 Uhr")], [1440, T("Am Vortag")], [10080, T("1 Woche vorher")]];
// Wechsel zwischen ganztägig und mit Uhrzeit: Zeiten, die es dort nicht gibt, werden zu „Startzeit“ bzw. „Um 9 Uhr“
const isSpan = d => !!d.timed && d.dateEnd > d.date && d.calendar !== ALLDAY_CAL; // mehrere Tage mit Uhrzeit (core.js, isLong)
const nightEnd = d => !isSpan(d) && isNight({ start: d.start, end: d.end }); // Ende vor dem Beginn: über Mitternacht
const isDay = d => !!d.dateEnd && !isSpan(d); // ganztägig
const fitNotify = d => {
  if (d.type !== "event" || d.notify == null) return;
  const day = isDay(d), ok = leads(d.notify).filter(v => day ? v < 0 ? NOTIFS_DAY.some(([x]) => x === v) : v === 0 || v >= 1440 : v >= 0);
  const next = ok.length ? ok : [0];
  d.notify = next.length === 1 ? next[0] : next;
};
// Geburtstage: Vorgabe „Um 9 Uhr“ und „Am Vortag“; nur wenn noch die Vorgabe „Startzeit“ steht, beim Wechsel zurück wieder „Startzeit“
export const bdayNotify = (d, on) => {
  if (on && d.notify === 0) { d.notify = [0, 1440]; d.autoNotify = true; }
  else if (!on && d.autoNotify) { if (leads(d.notify).join() === "0,1440") d.notify = 0; d.autoNotify = false; }
};
// Chips der Benachrichtigung: Vorgaben, dazu eigene Zeiten des Eintrags (nach Dauer einsortiert) und „Custom“ zum Hinzufügen (wie bei den Vorlagen, settings.js tnHTML)
const NC_UNITS = [[T("Min."), 1], [T("Std."), 60], [T("Tage"), 1440]];
const notifChips = d => {
  const base = isDay(d) ? NOTIFS_DAY : NOTIFS, own = leads(d.notify).filter(v => !base.some(([x]) => x === v)).sort((a, b) => a - b), lbl = new Map(base);
  const vals = isDay(d) ? [...base.filter(([v]) => v !== "").map(([v]) => v), ...own] : [...base.filter(([v]) => v !== "").map(([v]) => v), ...own].sort((a, b) => a - b);
  return `<button type="button" class="sh-chip${d.notify == null ? " is-on" : ""}" data-notify="">${T("Keine")}</button>`
    + vals.map(v => `<button type="button" class="sh-chip${leads(d.notify).includes(v) ? " is-on" : ""}" data-notify="${v}">${lbl.get(v) ?? fmtLead(v)}</button>`).join("")
    + `<button type="button" class="sh-chip${d.panel === "nc" ? " is-open" : ""}" data-nc="add"><span aria-hidden="true">+</span>${T("Andere Zeit")}</button>`;
};
// Fenster für die eigene Vorlaufzeit: liegt über dem Menü wie Ort/Link (.ip), die Höhe des Menüs bleibt
const ncPopHTML = () => `<div class="ip nc-pop"><div class="ip-row"><input class="ip-in nc-in" type="number" min="1" inputmode="numeric" data-nc-n aria-label="${T("Wie lange vorher")}"><div class="nc-seg">${NC_UNITS.map(([l, f], i) => `<button type="button" class="${i === 1 ? "is-on" : ""}" data-nc-u="${f}">${l}</button>`).join("")}</div><button type="button" class="nc-ok" data-nc="ok">${T("Hinzufügen")}</button></div></div>`;
// eigene Zeit übernehmen: Zahl × Einheit, sofort gewählt
function ncAddValue() {
  const inp = $sheet.querySelector("[data-nc-n]"), n = Number(inp?.value), f = Number($sheet.querySelector("[data-nc-u].is-on")?.dataset.ncU || 60);
  if (!(n > 0)) { inp?.classList.add("is-bad"); inp?.focus(); return; }
  const v = Math.round(n * f), cur = leads(draft.notify), next = cur.includes(v) ? cur : [...cur, v].sort((a, b) => a - b);
  draft.notify = next.length === 1 ? next[0] : next; draft.panel = null;
  renderSheet();
}
export const fmtLead = n => n >= 10080 && n % 10080 === 0 ? tr({ de: n === 10080 ? "1 Woche" : `${n / 10080} Wochen`, en: n === 10080 ? "1 week" : `${n / 10080} weeks`, he: n === 10080 ? "שבוע" : `${n / 10080} שבועות` }) : n >= 1440 && n % 1440 === 0 ? tr({ de: `${n / 1440} Tage`, en: `${n / 1440} ${n === 1440 ? "day" : "days"}`, he: n === 1440 ? "יום" : `${n / 1440} ימים` }) : n >= 60 && n % 60 === 0 ? tr({ de: `${n / 60} ${n === 60 ? "Stunde" : "Stunden"}`, en: `${n / 60} ${n === 60 ? "hour" : "hours"}`, he: n === 60 ? "שעה" : `${n / 60} שעות` }) : tr({ de: `${n} Min.`, en: `${n} min`, he: `${n} דק׳` }); // Stunden ausgeschrieben
// Auto-Icon: ein Suchbegriff im Icon-Feld hat Vorrang vor dem Titel
const queryIcon = () => draft.query.trim() ? searchIcons(draft.query)[0] : undefined;
const autoIcon = () => draft.type === "reminder" || draft.type === "task" ? CAL_ICONS.Tasks : FIXED_CAL_ICON[draft.calendar] || queryIcon() || iconFor({ title: draft.title, calendar: draft.calendar });
const fmtRange = d => {
  if (!d.dateEnd || d.dateEnd === d.date) return fmtDate(d.date);
  const a = parseDay(d.date), b = parseDay(d.dateEnd), mon = x => x.toLocaleDateString(LOCALE, { month: "short" });
  return tr({
    de: a.getMonth() === b.getMonth() ? `${a.getDate()}.–${b.getDate()}. ${mon(b)}` : `${a.getDate()}.${a.getMonth() + 1}. – ${b.getDate()}.${b.getMonth() + 1}.`,
    en: a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${mon(b)}` : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`,
    he: a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${mon(b)}` : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`
  });
};
const fmtDate = iso => parseDay(iso).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" }).replace(".,", ",");

// Eigener Datumswähler statt des Browser-Kalenders
export function dpHTML(d0 = draft) { // d0: { calView, date, dateEnd }
  const first = d0.calView, last = new Date(first.getFullYear(), first.getMonth() + 1, 0), today = new Date();
  let days = "";
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) {
    days += Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i), iso = isoDay(d);
      const lo = d0.date, hi = d0.dateEnd, multi = hi && hi > lo; // hi === lo = ganztägig für einen Tag
      const cls = ["dp-day", d.getMonth() !== first.getMonth() ? "is-other" : "", iso === lo && !multi ? "is-sel" : "",
        multi && iso >= lo && iso <= hi ? "is-range" : "", multi && iso === lo ? "is-range-a" : "", multi && iso === hi ? "is-range-b" : "",
        sameDay(d, today) ? "is-today" : "", isWeekend(d) ? "is-weekend" : ""].join(" ");
      return `<button type="button" class="${cls}" data-date="${iso}" tabindex="-1">${d.getDate()}</button>`; // per Pfeiltasten gewählt, nicht per Tab
    }).join("");
  }
  const wd = Array.from({ length: 7 }, (_, i) => `<span>${fmtDay(addDays(mondayOf(today), i))}</span>`).join("");
  return `<div class="dp">
    <div class="dp-head">
      <button type="button" class="dp-nav" data-m="-1" tabindex="-1" aria-label="${T("Vorheriger Monat")}"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
      <b>${first.toLocaleDateString(LOCALE, { month: "long", year: "numeric" })}</b>
      <button type="button" class="dp-nav" data-m="1" tabindex="-1" aria-label="${T("Nächster Monat")}"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
    <div class="dp-wd">${wd}</div><div class="dp-grid">${days}</div></div>`;
}

// Adresse kürzen auf "Straße Nr, PLZ Ort": Zusätze wie "Aufgang 2/3. Hinterhof" fallen weg. Passt das Muster nicht, bleibt der Text unverändert.
export const shortAddr = s => {
  const inner = (s || "").match(/^[^(,]+\((.+)\)$/)?.[1] || s || ""; // "Hauptfläche (Adresse)": der Name davor fällt weg
  const p = inner.split(",").map(x => x.trim()), z = p.findIndex(x => /^\d{5}$/.test(x));
  if (z > 1 && /\d/.test(p[0])) return `${p[0]}, ${p[z]} ${p[1]}`; // "Straße Nr, Ort, Land/Bundesland, PLZ, DE" -> "Straße Nr, PLZ Ort"
  const m = inner.match(/^(.+?\s\d+[a-z]?)(?=[\s,]|$)(?!\.)[^,]*,\s*(\d{5}\s+[^,]+)/i);
  return m ? `${m[1]}, ${m[2].trim()}` : s;
};
// Symbole für den Ort je nach Inhalt (core.js locKind): leer neutral (Kompass), Adresse Marker, Telefon Hörer, Videocall Kamera, andere Web-Adresse Link
export const LOC_SVG = {
  "": `<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>`, // leer: Kompass (neutral)
  place: `<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>`,
  phone: `<path d="M6.8 3.5h2.5l1.5 4-2 1.3a11 11 0 006.4 6.4l1.3-2 4 1.5v2.5a2 2 0 01-2.2 2A16.5 16.5 0 014.8 5.7a2 2 0 012-2.2z"/>`,
  mail: `<rect x="3" y="5.5" width="18" height="13.5" rx="3"/><path d="M4 8l8 5.5L20 8"/>`,
  video: `<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/>`,
  link: `<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"/>`,
};
// Der Ort darf auch ein eingefügter (Maps-)Link sein: Anzeige gekürzt, Tipp ruft ihn direkt auf
export function locUrl(text) {
  const s = (text || "").trim();
  if (!/^(https?:\/\/\S+|(www\.)?(google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)\S*)$/i.test(s)) return null;
  try {
    const u = new URL(/^https?:/i.test(s) ? s : "https://" + s);
    if (!/^https?:$/.test(u.protocol)) return null;
    let label = "";
    const place = u.pathname.match(/\/maps\/place\/([^/]+)/);
    if (place) label = decodeURIComponent(place[1].replace(/\+/g, " ")).replace(/-Bezirk\s+\S+/g, ""); // "Berlin-Bezirk Friedrichshain-Kreuzberg" -> "Berlin"
    else if (u.searchParams.get("q")) label = u.searchParams.get("q");
    if (!label) label = /^(www\.)?google\.[a-z.]+$/i.test(u.host) && u.pathname.startsWith("/maps") ? "google.com/maps" : u.host.replace(/^www\./, ""); // ohne Ortsnamen: gekürzter Link
    return { url: u.href, label };
  } catch { return null; }
}

// Kleines Fenster für Ort bzw. Link (überlagert das Menü; das Icon wird eingefärbt, sobald etwas drinsteht)
const ipHTML = k => `<div class="ip">
  <div class="ip-lbl">${k === "loc" ? T("Ort") : T("Link")}</div>
  <div class="ip-row"><input class="ip-in" data-k="${k}" placeholder="${k === "loc" ? T("Adresse, Telefon oder Link") : "https://…"}" value="${esc(draft[k])}" maxlength="${k === "loc" ? 120 : 300}" autocomplete="off"${k === "link" ? " inputmode=\"url\"" : ""}><button type="button" class="ip-ok">${T("Fertig")}</button></div>
</div>`;

// Kleines Fenster für die Wiederholung (die gewählte Option erneut antippen = nie)
const rpHTML = () => {
  const c = parseRepeat(draft.repeat), wd = draft.date ? parseDay(draft.date).getDay() : 1;
  if (c && draft.rpView === "custom") return `<div class="rp is-custom"><div class="rc-head"><button type="button" class="st-back" data-rpc="back" tabindex="-1" aria-label="${T("Zurück")}"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><b>${T("Eigene")}</b></div>
    <div class="rc">
      <div class="rc-n"><span>${T("Alle")}</span><button type="button" data-rpc="dec" tabindex="-1" aria-label="${T("Weniger")}">−</button><b>${c.n}</b><button type="button" data-rpc="inc" tabindex="-1" aria-label="${T("Mehr")}">+</button></div>
      <div class="rc-u">${Object.entries(UNITS).map(([u, l]) => `<button type="button" class="rc-chip${c.unit === u ? " is-on" : ""}" data-rpc="u${u}" tabindex="-1">${l[c.n === 1 ? 0 : 1]}</button>`).join("")}</div>
      ${c.unit === "m" ? `<div class="rc-d"><button type="button" class="rc-chip${c.last ? " is-on" : ""}" data-rpc="last" tabindex="-1">${T("Letzter Tag des Monats")}</button></div>` : ""}
      ${c.unit === "w" ? `<div class="rc-d">${WD_ORDER.map(k => `<button type="button" class="rc-chip${(c.days || [wd]).includes(k) ? " is-on" : ""}" data-rpc="w${k}" tabindex="-1">${WD_SHORT[k]}</button>`).join("")}</div>` : ""}
    </div></div>`;
  return `<div class="rp is-rep"><button type="button" class="rp-i${draft.repeat ? "" : " is-on"}" data-rp="" tabindex="-1">${T("Nie")}</button>${REPEATS.map(([v, l]) => `<button type="button" class="rp-i${draft.repeat === v ? " is-on" : ""}" data-rp="${v}" tabindex="-1">${l}</button>`).join("")}<button type="button" class="rp-i${c ? " is-on" : ""}" data-rpc="own" tabindex="-1">${T("Eigene")}</button></div>`;
};

// Eigene Uhrzeitwahl (Rädchen) statt des Browser-Pickers
// Zeitrad so breit wie das angetippte Feld (Von, Bis bzw. Uhrzeit), direkt darunter
addEventListener("resize", () => placeTp());
function placeTp() {
  if (!draft) return;
  const tp = $sheet.querySelector(".sh-anchor > .tp"), p = tp && $sheet.querySelector(`[data-panel="${draft.panel}"]`), b = p?.closest(".tm") || p;
  if (!b || b.offsetParent !== tp.parentElement) return;
  Object.assign(tp.style, { left: b.offsetLeft + "px", right: "auto", width: b.offsetWidth + "px" });
}
function tpHTML(which) {
  return `<div class="tp">
    ${wheelHTML(draft[which])}
    <button type="button" class="tp-ok">${T("Fertig")}</button></div>`;
}


// Passende Icons zum getippten Titel (je Wort), ohne das Auto-Icon selbst
function titleIcons() {
  const auto = autoIcon(), out = new Set();
  draft.title.split(/\s+/).filter(w => w.length >= 3).forEach(w => searchIcons(w).slice(0, 8).forEach(i => out.add(i)));
  out.delete(auto);
  return [...out].slice(0, 12);
}
// Je Kalender hochgerankte Icons in der Auswahl (das Standard-Icon des Kalenders steckt schon im Auto-Knopf)
const CAL_PICKS = { Reisen: ["✈️", "🚗"] };
function stripHTML() {
  const q = draft.query.trim();
  let list = q ? searchIcons(q) : [...new Set([...(CAL_PICKS[draft.calendar] || []), ...titleIcons(), ...PICK_ICONS])];
  list = uniqueIcons(list); // gleiche Bilder (Emoji und Font-Awesome-Name) nur einmal
  if (q || draft.title.trim()) list = list.filter(i => (faNameOf(i) || i) !== (faNameOf(autoIcon()) || autoIcon()) || i === draft.icon); // steckt schon im Auto-Knopf
  if (draft.icon && (!list.includes(draft.icon) || draft.voice)) list = [draft.icon, ...list.filter(i => i !== draft.icon)]; // Spracheingabe: das gewählte Icon steht gleich hinter „Auto“
  const auto = `<button type="button" class="sh-ic sh-auto${draft.icon ? "" : " is-on"}${autoIcon() ? "" : " is-empty"}" data-icon="" tabindex="${draft.icon ? -1 : 0}"><svg class="sh-auto-frame" aria-hidden="true"><rect/></svg><span class="sh-auto-i">${iconHTML(autoIcon())}</span><small>${T("Auto")}</small></button>`; // sh-auto-frame: gestrichelter Rand ohne Symbol (lange Striche, CSS-dashed wäre zu fein)
  if (!list.length) list = [DEFAULT_ICON]; // ohne Treffer bleibt immer das Standard-Icon wählbar
  const items = list.map(i => `<button type="button" class="sh-ic${draft.icon === i ? " is-on" : ""}" data-icon="${i}" tabindex="${draft.icon === i ? 0 : -1}">${iconHTML(i)}</button>`).join(""); // ein Tab-Stopp für die ganze Leiste (das gewählte Icon), Pfeiltasten wandern, Enter/Leertaste wählt
  return auto + items;
}
function markIcon(ic) { $sheet.querySelectorAll(".sh-ic").forEach(c => { c.classList.toggle("is-on", c === ic); c.tabIndex = c === ic ? 0 : -1; }); }

// ---------- Aufgabe bearbeiten („Bearbeiten“ in den Details): gleiches Menü wie bei Terminen und Erinnerungen ----------
export const xSVG = `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
// Notizfeld (Aufgaben und Erinnerungen): wächst mit dem Text
// Ein Textfeld kann einzelne Wörter nicht einfärben: hinter dem (durchsichtigen) Textfeld liegt ein Spiegel mit gleichem Text, in dem Links lila sind und Markup sichtbar wird (ohne die Breite der Zeichen zu ändern, sonst stünde der Cursor daneben).
const noteMirror = text => markup(text || "", p => `<span class="nl">${esc(p.t)}</span>`, true) + (/\n$/.test(text || "") ? "\u200b" : "");
// is-low: Termin, unter der Benachrichtigung; is-high: Task ohne eigene Subtask-Felder (Termin und Task gleich hoch, Höhen in style.css)
const noteBtn = d => `<button type="button" class="sh-wn${d.note?.trim() ? " is-set" : ""}" data-note><svg viewBox="0 0 24 24"><path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5z"/></svg>${T("Notiz")}</button>`; // nur sichtbar, wenn die Angabe zur Person das niedrige Notizfeld füllt (style.css)
function openNote(on) { // Textfeld statt der Angabe zeigen und zurück
  const box = $sheet.querySelector(".tk-notebox"), ta = box?.querySelector(".tk-note"); if (!box || !draft || !!draft.noteOpen === on) return;
  draft.noteOpen = on; box.classList.toggle("is-note", on); atClose();
  box.querySelector(".sh-wn").classList.toggle("is-set", !!draft.note?.trim());
  if (on) { fitNote(ta); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
  if (!reduced()) box.querySelectorAll(on ? ".tk-note, .tk-note-mirror" : ".sh-who, .sh-wn").forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }));
}
const noteHTML = d => `<div class="tk-notebox${d.type === "event" ? " is-low" : d.rows ? "" : " is-high"}${d.noteOpen ? " is-note" : ""}"><div class="tk-note-mirror" aria-hidden="true">${noteMirror(d.note)}</div><textarea class="tk-note" placeholder="${T("Notiz")}" rows="2" maxlength="600">${esc(d.note || "")}</textarea>${whoHTML(d)}${noteBtn(d)}${AT_UP}</div>`;
// ---------- Person im Titel: „@Tat…“ schlägt Kontakte vor (contacts.js, nur in der Android-Hülle) ----------
// draft.contact: der gewählte Kontakt mit allen Angaben (nur solange das Menü offen ist); gespeichert wird davon nur, was zum Titel passt (whoOf)
const AT_LIST = `<div class="st-sugg sh-at" hidden></div>`, AT_UP = `<div class="st-sugg sh-at is-up" hidden></div>`; // Vorschläge unter dem Titel; Angaben des Kontakts über der Zeile im Notizfeld
const NO_ENTRY = { tel: T("Keine Telefonnummer im Kontakt"), mail: T("Keine E-Mail-Adresse im Kontakt"), ort: T("Keine Anschrift im Kontakt") };
const kindSVG = k => `<svg viewBox="0 0 24 24">${LOC_SVG[{ tel: "phone", mail: "mail", ort: "place" }[k]]}</svg>`;
let atFound = [];
const KIND_KEYS = ["tel", "mail", "ort"];
// Unterste Zeile im Notizfeld (das Fenster bleibt so gleich hoch): die Angabe, die zum Titel passt; ein Tipp bietet alle Angaben des Kontakts an
function whoHTML(d) {
  const w = whoOf(d.contact, d.title), k = w && kindFor(d.contact, d.title), n = w ? KIND_KEYS.reduce((s, x) => s + d.contact[x].length, 0) : 0, more = n > (w?.k ? 1 : 0) || !!d.contact?.part && hasContacts();
  if (!w || !(k || more)) return `<div class="sh-who" hidden></div>`;
  const tag = more ? "button" : "div";
  return `<${tag} class="sh-who"${more ? ` type="button" data-who="more"` : ""}>${k ? kindSVG(k) : ""}<span>${!k ? T("Nummer, E-Mail oder Anschrift") : w.k ? `<bdi>${esc(w.v)}</bdi>${w.l ? ` · ${esc(w.l)}` : ""}` : NO_ENTRY[k]}</span>${more ? `<svg class="sh-who-v" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>` : ""}</${tag}>`;
}
// Name im Titelfeld hinterlegen: Ein Eingabefeld kann das nicht, darum liegt derselbe Text mit Markierung darüber und der eigene ist durchsichtig
function paintWho() {
  const inp = $sheet.querySelector(".sh-title"), n = draft?.contact?.n, i = n ? inp?.value.indexOf(n) ?? -1 : -1;
  let m = $sheet.querySelector(".sh-mirror");
  inp?.classList.toggle("has-who", i >= 0);
  if (i < 0) return m?.remove();
  if (!m) { m = Object.assign(document.createElement("div"), { className: "sh-mirror" }); m.setAttribute("aria-hidden", "true"); inp.after(m); }
  const cs = getComputedStyle(inp), v = inp.value;
  for (const k of ["font", "letterSpacing", "paddingInlineStart", "paddingInlineEnd"]) m.style[k] = cs[k];
  m.innerHTML = `<span>${esc(v.slice(0, i))}<i>${esc(n)}</i>${esc(v.slice(i + n.length))}</span>`;
  const run = () => { m.firstChild.style.transform = `translateX(${-inp.scrollLeft}px)`; };
  run(); requestAnimationFrame(run); // das Feld scrollt erst nach der Eingabe zum Cursor
}
$sheet.addEventListener("scroll", e => { if (e.target.matches?.(".sh-title")) { const s = $sheet.querySelector(".sh-mirror span"); if (s) s.style.transform = `translateX(${-e.target.scrollLeft}px)`; } }, true);
function patchWho() {
  const old = $sheet.querySelector(".sh-who"), html = whoHTML(draft);
  if (!old || old.outerHTML === html) return;
  const was = old.hidden; old.outerHTML = html;
  const now = $sheet.querySelector(".sh-who");
  if (was !== now.hidden) fitNote($sheet.querySelector(".tk-note"));
  if (was && !now.hidden && !reduced()) now.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
}
const atClose = () => { stopSearch(); $sheet.querySelectorAll(".sh-at").forEach(l => { l.hidden = true; }); };
function atShow(html, up = false) {
  const l = $sheet.querySelector(up ? ".sh-at.is-up" : ".sh-at"); if (!l) return;
  l.innerHTML = html; l.hidden = !html;
  if (up) l.style.maxHeight = Math.min(264, ($sheet.querySelector(".sh-who").getBoundingClientRect().top - $sheet.getBoundingClientRect().top) / (l.currentCSSZoom || 1) - 14) + "px"; // nicht über den oberen Rand des Menüs hinaus
}
async function atTyped(inp) {
  const d = draft;
  if (d.contact && !inp.value.includes(d.contact.n)) d.contact = null; // Name geändert oder gelöscht: keine Person mehr
  paintWho(); patchWho(); fillContact(d);
  const at = hasContacts() && !d.contact && atQuery(inp.value, inp.selectionStart);
  if (!at) return atClose();
  const list = await findContacts(at.q);
  if (!list || draft !== d || !sheetOpen) return;
  if (list === "denied") return atShow(`<div class="sh-at-no">${T("Ohne Zugriff auf die Kontakte gibt es keine Vorschläge. Erlauben kannst du ihn in den Android-Einstellungen von Hiutu.")}</div>`);
  atFound = list;
  atShow(list.map((c, i) => `<button type="button" class="st-sugg-row" data-at="${i}" tabindex="-1"><b>${esc(c.n)}</b></button>`).join(""));
}
// Gespeicherter Eintrag, dessen Titel jetzt eine andere Angabe braucht: den Kontakt im Handy nachschlagen
async function fillContact(d, all = false) { // all: für „Ändern“ auch, wenn die passende Angabe schon da ist
  const c = d.contact, k = c?.part && kindFor(c, d.title);
  if (!c?.part || (!all && (!k || c[k].length)) || c.asked || !hasContacts()) return;
  c.asked = true;
  const full = await lookupContact(c.n);
  if (!full || draft !== d || d.contact !== c) return;
  for (const x of KIND_KEYS) c[x] = [...c[x], ...full[x].filter(([, v]) => !c[x].some(y => y[1] === v))]; // die gespeicherte Angabe bleibt vorn
  c.part = false;
  patchWho();
}
$sheet.addEventListener("focusout", e => { if (e.target.matches(".tk-note") && draft?.noteOpen && !draft.note?.trim()) openNote(false); }); // leer verlassen: die Angabe kommt zurück
$sheet.addEventListener("mousedown", e => { if (e.target.closest(".sh-at, .sh-who, .sh-wn")) e.preventDefault(); }); // Titel behält Fokus und Tastatur
$sheet.addEventListener("click", e => {
  const note = e.target.closest(".sh-wn, .is-note .sh-who");
  if (note && !note.closest(".is-high")) { e.stopImmediatePropagation(); return openNote(note.matches(".sh-wn")); }
  const row = e.target.closest("[data-at], [data-num], [data-who]"), inp = $sheet.querySelector(".sh-title");
  if (!row) { if (!e.target.closest(".sh-at, .sh-title")) atClose(); return; }
  e.stopImmediatePropagation();
  if (row.dataset.who) { // andere Nummer, E-Mail oder Anschrift
    if (!$sheet.querySelector(".sh-at.is-up").hidden) return atClose();
    const d = draft;
    return void fillContact(d, true).then(() => {
      if (draft !== d || !d.contact) return;
      const k0 = kindFor(d.contact, d.title), keys = [...KIND_KEYS].sort((a, b) => (b === k0) - (a === k0));
      atShow(keys.flatMap(k => d.contact[k].map(([label, v], i) => `<button type="button" class="st-sugg-row" data-num="${k}:${i}" tabindex="-1">${kindSVG(k)}<b><bdi>${esc(v)}</bdi></b><small>${esc(label)}</small></button>`)).join("") || `<div class="sh-at-no">${T("Im Kontakt ist nichts hinterlegt.")}</div>`, true);
    });
  }
  if (row.dataset.num) { // die gewählte steht vorn und gilt, auch wenn der Titel eine andere Art nahelegt
    const c = draft.contact, [k, i] = row.dataset.num.split(":"); c[k].unshift(...c[k].splice(Number(i), 1));
    c.pick = undefined; if (kindFor(c, draft.title) !== k) c.pick = k;
    atClose(); return patchWho();
  }
  const c = atFound[Number(row.dataset.at)], at = atQuery(inp.value, inp.selectionStart); if (!c || !at) return atClose();
  const rest = inp.value.slice(inp.selectionStart), head = inp.value.slice(0, at.at) + c.n + (/^\s/.test(rest) ? "" : " ");
  draft.contact = c; inp.value = head + rest;
  inp.focus({ preventScroll: true }); inp.setSelectionRange(head.length, head.length);
  inp.dispatchEvent(new Event("input", { bubbles: true })); // Symbol, Farbe und Zeile darunter wie beim Tippen
}, true);
function fitNote(ta) { // Höhe wächst mit dem Text (bis 160 px, danach scrollt das Feld ohne sichtbaren Balken); Spiegel läuft mit
  ta.style.height = "0"; // nicht „auto“: Das wären immer mindestens zwei Zeilen; so gilt die Mindesthöhe aus dem CSS
  const need = ta.scrollHeight > ta.clientHeight ? ta.scrollHeight + ta.offsetHeight - ta.clientHeight : 0;
  ta.style.height = Math.max(parseFloat(getComputedStyle(ta).minHeight) || 0, Math.min(need, 160)) + "px";
  const m = ta.previousElementSibling;
  if (m) m.scrollTop = ta.scrollTop;
}
function taskSheetHTML() {
  const d = draft;
  const bad = d.showErr && d.noDate && !d.noTime; // Uhrzeit ohne Datum (erst nach einem Speichern-Versuch sichtbar)
  const chip = l => `<button type="button" class="sh-chip${d.list === l ? " is-on" : ""}" data-tlist="${l}" style="--lc:${TASK_COLORS[l]}"><i style="--c:${TASK_COLORS[l]}"></i>${esc(listName(l))}</button>`;
  return `<div class="sh-grab"></div>
    <div class="tk-top"><div class="sh-anchor"><div class="sh-titlebox"><input class="sh-title tk-title" enterkeyhint="done" placeholder="${T("Titel")}" value="${esc(d.title)}" maxlength="80" autocomplete="off">${taskTools(d, "data-timp")}</div>${AT_LIST}${d.panel === "show" ? showHTML() : ""}</div><button type="button" class="sh-x" tabindex="-1" aria-label="${T("Schließen")}">${xSVG}</button></div>
    <div class="sh-cals">${TASK_LISTS.map(chip).join("")}</div>
    <div class="sh-anchor"><div class="sh-times">
      ${dateField(d, T("Fällig"), bad)}${timeField(d)}
    </div>${d.panel === "date" ? dpHTML() + (d.noDate ? "" : `<button type="button" class="tk-nodate" data-tclear>${T("Kein Datum")}</button>`) : d.panel === "repeat" ? rpHTML() : d.panel === "start" ? tpHTML("start") : ""}</div>
    ${bad ? `<div class="tk-err">${T("Zur Uhrzeit fehlt das Datum.")}</div>` : ""}
    <div class="tk-clears"><button type="button" class="tk-clear${d.noDate ? " is-gone" : ""}" data-tclear>${T("Datum entfernen")}</button><button type="button" class="tk-clear${d.noTime ? " is-gone" : ""}" data-tclear-time>${T("Uhrzeit entfernen")}</button></div>
    ${noteHTML(d)}${d.rows ? subEditHTML(d.rows) : ""}
    <div class="sh-iconrow"><label class="sh-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input class="sh-q" enterkeyhint="done" placeholder="${T("Icon suchen")}" value="${esc(d.query)}" autocomplete="off"></label>
    <div class="sh-strip">${stripHTML()}</div></div>
    <button type="button" class="sh-save">${T("Speichern")}</button>
    ${d.isNew ? "" : `<button type="button" class="dt-del tk-del" data-tdel>${T("Aufgabe löschen")}</button>`}`;
}
// instant: ersetzt ein eben noch offenes Fenster ohne Bewegung (Tipp im Widget)
export function openTaskSheet(t, isNew = false, instant = false) {
  if (sheetOpen) return;
  closeMonth(true);
  closeTray();
  const rows = subRows(t); // hat Subtasks: im Notizfeld steht nur der übrige Text, die Subtasks bekommen eigene Felder
  draft = { type: "task", rows: rows.length ? rows : null, task: t, isNew, editing: null, title: t.title, list: listOf(t), important: !!t.important, date: t.due || isoDay(new Date()), noDate: !t.due, dateEnd: null,
    inCal: t.inCal !== false, noList: !!t.noList, note: rows.length ? readNote(t.note).rest : t.note || "", panel: null, calView: null, query: "", calendar: "Privat", start: t.time || "09:00", noTime: !t.time, end: "10:00", icon: t.icon || null, repeat: t.repeat || "", notify: null, loc: "", link: "", contact: contactOf(t.who) };
  renderSheet();
  $sheet.removeAttribute("style"); // Reste der Sprechblase (Lage, Breite) weg
  $scrim.hidden = $sheet.hidden = false;
  sheetOpen = true;
  layerOpen("sheet", backSheet); pristine = sig();
  fillContact(draft); // der Titel braucht vielleicht eine andere Angabe als die gespeicherte
  if (!instant && !reduced()) {
    $scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    sheetIn($sheet);
  }
  if (isNew || matchMedia("(pointer: fine)").matches) { // neue Aufgabe: gleich tippen; mit Maus/Tastatur auch beim Bearbeiten (am Handy würde sonst die Bildschirmtastatur aufpoppen)
    const inp = $sheet.querySelector(".sh-title");
    if (inp) { inp.focus({ preventScroll: true }); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
}
function saveTask() {
  syncDraft();
  const d = draft, t = d.task, inp = $sheet.querySelector(".sh-title");
  if (!d.title.trim()) { inp.focus(); inp.classList.add("is-bad"); return; }
  if (d.noDate && !d.noTime) { // eine Uhrzeit braucht ein Datum (ein Datum allein ist in Ordnung)
    d.showErr = true; d.panel = null;
    renderSheet(true); // Höhe gleitet, Fehlertext blendet ein
    $sheet.querySelector(".sh-fbtn.is-bad")?.scrollIntoView({ block: "nearest" });
    return;
  }
  const before = snap();
  t.title = d.title.trim(); t.list = d.list; t.important = d.inCal ? d.important : false; t.time = d.noTime ? undefined : d.start; t.planned = !!t.time; t.inCal = d.inCal ? undefined : false; t.noList = d.inCal && d.noList ? true : undefined; t.icon = d.icon || undefined; t.repeat = d.repeat || undefined; t.who = whoOf(d.contact, t.title);
  const newDue = d.noDate ? undefined : d.date;
  if (newDue !== t.due) t.carried = undefined; // selbst neu terminiert: keine Altlast mehr
  t.due = newDue;
  if (d.rows) writeNote(t, d.note, d.rows); else { t.note = d.note.trim() || undefined; t.subs = undefined; }
  if (d.isNew) TASKS.unshift(t);
  saveTasks();
  closeSheet();
  show(tabs.find(x => x.getAttribute("aria-selected") === "true").dataset.view, 0, true); // in der gerade gezeigten Ansicht bleiben
  flashSaved(e => e.task === t);
  offerUndo(d.isNew ? T("Angelegt") : T("Gespeichert"), before);
}
// Eintrag markieren („Welle“): ein Ring in der dunklen Kalenderfarbe läuft nach außen, die Fläche wächst kurz. Sie wächst als Schatten in ihrer eigenen Farbe, nicht über scale: sonst zittert die Schrift
export function wave(el) {
  const css = getComputedStyle(el), dark = css.getPropertyValue("--cfg").trim() || "#1a1a1a", grow = reduced() || /^(rgba\(.*, 0\)|transparent)$/.test(css.backgroundColor) ? 0 : 3; // bei „weniger Bewegung“ und ohne Fläche nur der Ring
  const ring = (g, px, pct) => `0 0 0 ${g}px ${css.backgroundColor}, 0 0 0 ${g + px}px color-mix(in srgb, ${dark} ${pct}%, transparent)`;
  const col = el.closest(".g-col"); // eigene Stapelebene je Tag: ohne das läge die Welle unter den Terminen des Folgetags
  if (col) col.style.zIndex = "2";
  const box = el.getBoundingClientRect(), z = [...col?.querySelectorAll(".g-event") || []].some(o => { const r = o.getBoundingClientRect(); return +o.dataset.lane > +el.dataset.lane && r.top < box.bottom && r.bottom > box.top; }) ? css.zIndex : 50; // liegen Termine auf ihm, bleiben sie sichtbar
  return el.animate([{ boxShadow: ring(0, 0, 55), zIndex: z }, { boxShadow: ring(grow, 6, 28), zIndex: z, offset: .35 }, { boxShadow: ring(0, 14, 0), zIndex: z }], { duration: 1100, easing: "cubic-bezier(.2, .8, .2, 1)" })
    .finished.catch(() => {}).then(() => { if (col) col.style.zIndex = ""; });
}
// Plan: gerade gespeicherten Termin bzw. Task markieren. Liegt er in einem Sammeltermin, dieser
function flashSaved(hit) {
  if (tabs.find(x => x.getAttribute("aria-selected") === "true")?.dataset.view !== "week") return;
  const els = [...document.querySelectorAll("#view .g-event[data-ev], #view .g-event[data-group]")].filter(el => (el.dataset.ev ?? el.dataset.group).split(",").some(i => { const e = EVREFS[Number(i)]; return e && hit(e); }));
  els.forEach(wave);
}
function taskSheetClick(e) {
  const t = e.target, d = draft;
  if (t.closest(".sh-x")) return closeFx(t.closest(".sh-x"), closeSheet);
  if (t.closest(".sh-save")) return saveTask();
  const hadErr = !!d.showErr; d.showErr = false; // der Fehler gehört zum Speichern-Versuch: jede weitere Eingabe blendet ihn aus, bis wieder gespeichert wird
  if (t.closest("[data-tdel]")) {
    const before = snap();
    setTasks(TASKS.filter(x => x !== d.task));
    saveTasks(); closeSheet(); show(tabs.find(x => x.getAttribute("aria-selected") === "true").dataset.view, 0, true); offerUndo(T("Gelöscht"), before);
    return;
  }
  const ic = t.closest(".sh-ic");
  if (ic) { d.icon = ic.dataset.icon || null; markIcon(ic); return; }
  const l = t.closest("[data-tlist]");
  if (l) { d.list = l.dataset.tlist; $sheet.querySelectorAll("[data-tlist]").forEach(c => c.classList.toggle("is-on", c === l)); return; }
  const star = t.closest("[data-timp]");
  if (star && !d.inCal) return;
  if (star) { d.important = !d.important; star.classList.toggle("is-on", d.important); star.setAttribute("aria-pressed", String(d.important)); return; }
  if (t.closest("[data-tclear-time]")) { syncDraft(); d.noTime = true; return d.panel || hadErr ? (d.panel = null, renderSheet(true)) : patchWhen(); }
  const tpi = t.closest(".tp-i");
  if (tpi) return pickRow(tpi);
  if (t.closest(".tp-ok")) { syncDraft(); takeShownTime(d); d.panel = null; return renderSheet(hadErr); }
  if (t.closest("[data-tclear]")) { syncDraft(); d.noDate = d.noTime = true; return d.panel || hadErr ? (d.panel = null, renderSheet(true)) : patchWhen(); }
  const fb = t.closest("[data-panel]");
  if (fb) {
    syncDraft();
    const p = fb.dataset.panel;
    d.panel = d.panel === p ? null : p;
    if (d.panel === "date") { const x = parseDay(d.date); d.calView = new Date(x.getFullYear(), x.getMonth(), 1); }
    return renderSheet(hadErr);
  }
  if (showClick(d, t) || rpClick(d, t)) { syncDraft(); return renderSheet(hadErr); }
  const nav = t.closest(".dp-nav");
  if (nav) { d.calView = new Date(d.calView.getFullYear(), d.calView.getMonth() + Number(nav.dataset.m), 1); return refreshDp(); }
  const day = t.closest(".dp-day");
  if (day && !e.detail) { syncDraft(); d.date = day.dataset.date; d.noDate = false; d.dateEnd = null; d.panel = null; renderSheet(hadErr); }
}

// "Im Kalender": ob eine Erinnerung bzw. Aufgabe mit Uhrzeit im Kalender erscheint (aus = nur in den Tasks-Listen)
// Datum, Uhrzeit oder Wiederholen geleert, ohne offenes Feld: nur die Werte austauschen statt neu zu zeichnen (kein Springen, kein Flackern)
function patchWhen() {
  const d = draft, b = p => $sheet.querySelector(`[data-panel="${p}"] b`);
  if (b("date")) b("date").textContent = d.noDate ? T("Kein Datum") : fmtRange(d);
  if (b("start")) b("start").textContent = d.noTime ? T("Keine") : d.start;
  showRepeat();
  $sheet.querySelector("[data-tclear]:not(.tk-nodate)")?.classList.toggle("is-gone", d.noDate);
  $sheet.querySelector("[data-tclear-time]")?.classList.toggle("is-gone", d.noTime);
}
// Wo ein Task erscheint: überall (Kalender und Liste), nur im Kalender (in der Liste hinter dem Augen-Symbol, noList) oder versteckt (inCal: false: nicht im Kalender, in der Liste hinter dem Augen-Symbol, wie früher „Nein“)
const SHOWS = [["all", T("Überall")], ["cal", T("Nur Kalender")], ["list", T("Versteckt")]];
const showOf = d => !d.inCal ? "list" : d.noList ? "cal" : "all";
// Rechts im Titel eines Tasks, an derselben Stelle wie Ort und Link beim Termin: Auge (Anzeigen) und Stern (Wichtig; attr = data-timp bzw. data-rimp)
const taskTools = (d, attr) => { const v = showOf(d); return `<div class="sh-tools"><button type="button" class="sh-tool${d.panel === "show" ? " is-open" : ""}${v === "all" ? "" : " is-set"}" data-panel="show" aria-label="${T("Anzeigen")}: ${SHOWS.find(([k]) => k === v)[1]}" aria-expanded="${d.panel === "show"}"><svg viewBox="0 0 24 24"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>${v === "list" ? `<path d="M4.5 4.5l15 15"/>` : ""}</svg></button><button type="button" class="tk-star${d.important ? " is-on" : ""}${d.inCal ? "" : " is-locked"}" ${attr} aria-label="${T("Wichtig")}" aria-pressed="${!!d.important}">${starSVG}</button></div>`; };
// Datum mit Wiederholen als Knopf darin; eine gewählte Wiederholung ersetzt die kleine Zeile über dem Datum
const repeatOf = d => d.type === "event" && d.calendar === ALLDAY_CAL ? "yearly" : d.repeat; // Geburtstage: immer jährlich
const dateField = (d, label, bad = false) => { const rep = repeatText(repeatOf(d)); return `<div class="dt-f"><button type="button" class="sh-fbtn${d.panel === "date" ? " is-open" : ""}${bad && d.noDate ? " is-bad" : ""}" data-panel="date"><span data-lbl="${label}"${rep ? ` class="is-rep"` : ""}>${rep || label}</span><b>${d.type !== "event" && d.noDate ? T("Kein Datum") : fmtRange(d)}</b></button>
      <div class="sh-tools"><button type="button" class="sh-tool${d.panel === "repeat" ? " is-open" : ""}${rep ? " is-set" : ""}" data-panel="repeat" aria-label="${T("Wiederholen")}: ${rep || T("Nie")}" aria-expanded="${d.panel === "repeat"}"><svg viewBox="0 0 24 24"><path d="M17 3l3 3-3 3M20 6H8a4 4 0 00-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 004-4v-1"/></svg></button></div></div>`; };
function showRepeat() { // Wiederholung geändert, ohne neu zu zeichnen
  const rep = repeatText(repeatOf(draft)), l = $sheet.querySelector('[data-panel="date"] span'), b = $sheet.querySelector('[data-panel="repeat"]');
  if (l) { l.textContent = rep || l.dataset.lbl; l.classList.toggle("is-rep", !!rep); }
  if (b) { b.classList.toggle("is-set", !!rep); b.setAttribute("aria-label", `${T("Wiederholen")}: ${rep || T("Nie")}`); }
}
// Uhrzeit: Task eine Zeit, Termin Beginn und Ende in einem Feld (die Zeit, die gerade gestellt wird, ist groß, die andere kleiner und grau; Ruhe: Beginn groß), ganztägig ein Schalter
const bigTime = d => d.panel === "end" ? "end" : "start";
const endDay = d => nightEnd(d) ? T("+1 Tag") : "\u00a0";
function timeField(d) {
  if (d.type !== "event") return `<button type="button" class="sh-fbtn${d.panel === "start" ? " is-open" : ""}" data-panel="start"><span>${T("Uhrzeit")}</span><b>${d.noTime ? T("Keine") : d.start}</b></button>`;
  if (isDay(d)) {
    const n = Math.round((parseDay(d.dateEnd) - parseDay(d.date)) / 864e5) + 1, bday = d.calendar === ALLDAY_CAL;
    return `<div class="sh-fbtn tm-day"><span>${bday ? T("Uhrzeit") : T("Ganztägig")}</span><b>${bday ? T("Ganztägig") : n > 1 ? T("{0} Tage", n) : T("1 Tag")}</b>${bday ? "" : daySwitch(d)}</div>`;
  }
  const btn = (k, name, label, pre = "") => `<button type="button" data-panel="${k}"${bigTime(d) === k ? "" : ` class="is-low"`} aria-label="${name} ${d[k]}" aria-expanded="${d.panel === k}"><span>${label}</span><b>${pre}<small>${d[k]}</small></b></button>`;
  return `<div class="sh-fbtn tm${d.panel === "start" || d.panel === "end" ? " is-open" : ""}${nightEnd(d) ? " is-next" : ""}">${btn("start", T("Von"), T("Uhrzeit"))}${btn("end", nightEnd(d) ? T("Bis (nächster Tag)") : T("Bis"), endDay(d), `<i class="tm-dash" aria-hidden="true"></i>`)}</div>`;
}
const showHTML = () => `<div class="rp" role="radiogroup" aria-label="${T("Anzeigen")}">${SHOWS.map(([v, l]) => `<button type="button" class="rp-i${showOf(draft) === v ? " is-on" : ""}" role="radio" aria-checked="${showOf(draft) === v}" data-show="${v}" tabindex="-1">${l}</button>`).join("")}</div>`;
function showClick(d, t) {
  const b = t.closest("[data-show]");
  if (!b) return false;
  d.inCal = b.dataset.show !== "list"; d.noList = b.dataset.show === "cal";
  if (!d.inCal) d.important = false; // versteckt = nicht wichtig
  d.panel = null;
  return true;
}
// Mehrere Tage mit Uhrzeit: Zeile „Ganztägig · 4 Tage“ mit Schalter unter den Feldern
const daySwitch = d => `<button type="button" class="st-switch" role="switch" aria-checked="${isDay(d)}" data-allday aria-label="${T("Ganztägig")}"><i></i></button>`;
const dayRow = d => { const n = Math.round((parseDay(d.dateEnd) - parseDay(d.date)) / 864e5) + 1; return `<div class="sh-note sh-dayrow"><span>${T("Ganztägig")}${n > 1 ? ` · ${T("{0} Tage", n)}` : ""}</span>${daySwitch(d)}</div>`; };
function sheetHTML() {
  if (draft.panel !== "repeat") draft.rpView = null; // Custom-Ansicht gilt nur, solange das Wiederholen-Fenster offen ist
  if (draft.type === "task") return taskSheetHTML();
  const d = draft, rem = d.type === "reminder";
  if (d.ask) return `<div class="sh-grab"></div>
    <div class="dt-ask">${T("Welche Termine ändern?")}</div>
    <div class="dt-choices is-edit">
      <button type="button" data-scope="one">${T("Nur diesen Termin")}<small>${esc(parseDay(d.occ || d.editing.date).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "long" }))}</small></button>
      <button type="button" data-scope="following">${T("Diesen und alle folgenden")}</button>
      <button type="button" data-scope="all">${T("Alle Termine")}</button>
    </div>
    <button type="button" class="dt-cancel">${T("Zurück")}</button>`;
  const chip = c => `<button type="button" class="sh-chip is-cal${d.calendar === c ? " is-on" : ""}" data-pick="${c}" data-cal="${c}" style="--c:${CAL_COLORS[c]}">${esc(calName(c))}</button>`; // ganzer Chip in der Kalenderfarbe
  return `<div class="sh-grab"></div>
    <div class="sh-head">
      <div class="sh-seg">
        <button type="button" data-type="event" class="${rem ? "" : "is-on"}">${T("Termin")}</button>
        <button type="button" data-type="reminder" class="${rem ? "is-on" : ""}">${T("Tasks")}</button>
      </div>
      <button type="button" class="sh-x" tabindex="-1" aria-label="${T("Schließen")}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    ${d.voice && !d.voice.manual ? voiceLiveHTML() : ""}
    <div class="sh-anchor"><div class="sh-titlebox">
      <input class="sh-title" enterkeyhint="done" placeholder="${T("Titel")}" value="${esc(d.title)}" maxlength="60" autocomplete="off">
      ${rem ? taskTools(d, "data-rimp") : `<div class="sh-tools">
        <button type="button" class="sh-tool${d.panel === "loc" ? " is-open" : ""}${d.loc.trim() ? " is-set" : ""}" data-more="loc" aria-label="${T("Ort")}"><svg viewBox="0 0 24 24">${LOC_SVG[locKind(d.loc)]}</svg></button>
        <button type="button" class="sh-tool${d.panel === "link" ? " is-open" : ""}${d.link.trim() ? " is-set" : ""}" data-more="link" aria-label="${T("Link")}"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"/></svg></button>
      </div>`}
    </div>${AT_LIST}${!rem && (d.panel === "loc" || d.panel === "link") ? ipHTML(d.panel) : rem && d.panel === "show" ? showHTML() : ""}</div>
    ${rem ? `<div class="sh-cals">${TASK_LISTS.map(l => `<button type="button" class="sh-chip${d.list === l ? " is-on" : ""}" data-tlist="${l}" style="--lc:${TASK_COLORS[l]}"><i style="--c:${TASK_COLORS[l]}"></i>${esc(listName(l))}</button>`).join("")}</div>` : `<div class="sh-cals">${writableCals().map(chip).join("")}</div>`}
    <div class="sh-anchor"><div class="sh-times">${dateField(d, T("Datum"), rem && d.showErr && !d.noTime)}${timeField(d)}</div>${d.panel === "date" ? dpHTML() : d.panel === "repeat" && (rem || d.calendar !== ALLDAY_CAL) ? rpHTML() : d.panel === "start" || d.panel === "end" ? tpHTML(d.panel) : ""}</div>
    ${!rem && isSpan(d) ? dayRow(d) : ""}
    ${rem && d.showErr && d.noDate && !d.noTime ? `<div class="tk-err">${T("Zur Uhrzeit fehlt das Datum.")}</div>` : ""}
    ${rem ? "" : `<div class="sh-notify-block sh-anchor"><div class="sh-lbl">${T("Benachrichtigung")}</div>
    <div class="sh-cals sh-opts">${notifChips(d)}</div>${d.panel === "nc" ? ncPopHTML() : ""}</div>`}
    ${noteHTML(d)}${d.rows ? subEditHTML(d.rows) : ""}
    <div class="sh-iconrow"><label class="sh-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input class="sh-q" enterkeyhint="done" placeholder="${T("Icon suchen")}" value="${esc(d.query)}" autocomplete="off"></label>
    <div class="sh-strip">${stripHTML()}</div></div>
    <button type="button" class="sh-save">${T("Speichern")}</button>`;
}

// Zeichnet neu; bei animate gleitet die Höhe des Menüs weich zur neuen Größe
// Fokus über das Neuzeichnen retten (sonst springt Tab danach wieder zum Titel): in einem Auswahlfenster gewesen → zurück auf dessen Knopf, sonst dasselbe Feld
let renderedPanel = null, sheetFresh = [];
const focusables = () => [...$sheet.querySelectorAll("button, input, textarea")];
const panelOwner = p => $sheet.querySelector(`[data-panel="${p}"], [data-more="${p}"]`);
let shownBig = "start"; // welche der beiden Zeiten zuletzt groß war
function renderSheet(animate = false) {
  const h0 = $sheet.offsetHeight, rowScroll = [...$sheet.querySelectorAll(".sh-cals")].map(r => r.scrollLeft); // Chip-Reihen (Kalender, Benachrichtigung) bleiben, wo sie waren
  const a = document.activeElement, spot = a && a !== $sheet && $sheet.contains(a) ? (a.closest(".dp, .rp, .tp, .ip") ? { panel: renderedPanel } : { i: focusables().indexOf(a) }) : null;
  renderedPanel = draft.panel;
  fitNotify(draft);
  const flat = el => el.outerHTML.replace(/ tabindex="-?\d+"/g, "").replace(/ class=""/g, ""); // Tab-Stopps (rovingChips) und Leerklassen zählen nicht als Änderung
  const rowKey = el => { const r = el.matches(".sh-cals") ? el : el.querySelector(":scope > .sh-cals"); return r ? [...r.querySelectorAll(".sh-chip")].map(c => c.dataset.pick ?? c.dataset.tlist ?? c.dataset.notify ?? c.dataset.nc).join("|") + (el.querySelector(".nc-pop") ? "+pop" : "") : null; }; // Chip-Reihe: gleiche Chips = dieselbe Reihe, auch wenn die Auswahl wechselte
  const timesKey = el => el.querySelector(":scope > .sh-times > .dt-f") ? "when" : null; // Feldreihe (Datum, Uhrzeit): nur das geänderte Feld blendet ein
  const beforeTimes = new Set([...$sheet.children].map(timesKey).filter(Boolean)), beforeBtns = new Set([...$sheet.querySelectorAll(".sh-times > *")].map(flat));
  const before = new Set([...$sheet.children].map(flat)), beforeRows = new Set([...$sheet.children].map(rowKey).filter(Boolean));
  $sheet.innerHTML = sheetHTML();
  fitDashes(); paintWho();
  // Neu oder verändert = animiert; Gleichgebliebenes (und Kopf, Icon-Suche, Icon-Leiste, Speichern-Knopf) bleibt ruhig. Im Titel-Block nur Werkzeuge bzw. Stern.
  sheetFresh = [...$sheet.children].slice(1).filter(el => !before.has(flat(el)) && !beforeRows.has(rowKey(el)) && !el.matches(".sh-head, .sh-iconrow, .sh-save"))
    .flatMap(el => el.querySelector(".sh-title") ? [...el.querySelectorAll(".sh-tools")]
      : beforeTimes.has(timesKey(el)) ? [...el.querySelectorAll(":scope > .sh-times > *")].filter(b => !beforeBtns.has(flat(b))).concat([...el.children].filter(c => !c.matches(".sh-times"))) // nur das geänderte Feld (z. B. die Uhrzeit), nicht das Datum daneben
      : [el]);
  rovingChips();
  if (spot) (spot.panel ? panelOwner(spot.panel) : focusables()[spot.i])?.focus({ preventScroll: true });
  const note = $sheet.querySelector(".tk-note"); if (note) fitNote(note);
  const rows = [...$sheet.querySelectorAll(".sh-cals")]; // beim ersten Öffnen scrollt der gewählte Kalender ins Bild
  if (rowScroll.length) rows.forEach((r, i) => { if (rowScroll[i] != null) r.scrollLeft = rowScroll[i]; });
  else rows[0]?.querySelector(".is-on")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  $sheet.querySelectorAll(".tp-col").forEach(col => { col._panel = draft.panel; }); // zu welchem Feld das Rad gehört
  initWheels($sheet, applyTime, col => draft.panel && col._panel === draft.panel); // Rad eines schon ersetzten Felds (z. B. nach dem Wechsel Von → Bis) schreibt nichts mehr
  markTimeCol();
  placeTp();
  if (shownBig !== bigTime(draft)) { // Größen der beiden Zeiten tauschen: gleitend statt springend
    shownBig = bigTime(draft);
    if (!reduced()) $sheet.querySelectorAll(".tm small").forEach(x => x.animate([{ transform: `scale(${x.closest(".is-low") ? 1 / .88 : .88})` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.3, 1.6, .5, 1)" }));
  }
  if (draft.voice) decorateVoice();
  if (!animate || reduced()) return;
  const h1 = $sheet.offsetHeight;
  if (Math.abs(h1 - h0) >= 2) $sheet.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 380, easing: "cubic-bezier(.2, .9, .25, 1)" });
  sheetFresh.forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" }));
}

// „Fertig“ im Zeitrad bei „Uhrzeit: Keine“: die angezeigte Zeit (09:00) gilt als gewählt, auch ohne Drehen (eine Uhrzeit braucht ein Datum: dann das vorbelegte)
export const takeShownTime = d => { if (d.panel === "start" && d.noTime) { d.noTime = false; d.noDate = false; } };
function applyTime(col, idx) {
  const which = draft.panel;
  const v = Number(col.children[idx].dataset.v);
  let [h, m] = draft[which].split(":").map(Number);
  if (col.dataset.k === "h") h = v; else m = v;
  const prev = draft[which];
  draft[which] = `${pad2(h)}:${pad2(m)}`;
  draft.noTime = false; draft.noDate = false; // eine Uhrzeit braucht ein Datum: ohne Datum gilt dann das vorbelegte (heute)
  if (which === "start" && draft.type === "event") { // Start ändern: die Dauer bleibt, das Ende wandert mit, auch über Mitternacht (Ende ändern verschiebt den Start nicht)
    const dur = (mins(draft.end) - mins(prev) + 1440) % 1440;
    draft.end = fmtMin((mins(draft.start) + (dur || 60)) % 1440);
  }
  [...col.children].forEach((c, i) => c.classList.toggle("is-sel", i === idx));
  ["start", "end"].forEach(k => { const b = $sheet.querySelector(`.tm [data-panel="${k}"] small`) || $sheet.querySelector(`[data-panel="${k}"] b`); if (b) b.textContent = draft[k]; });
  const tm = $sheet.querySelector(".tm");
  if (tm) { tm.classList.toggle("is-next", nightEnd(draft)); tm.querySelector('[data-panel="end"] span').textContent = endDay(draft); if (which === "end") tm.querySelector(".vx-auto")?.remove(); } // von Hand gestellt: nicht mehr „auto“
}

function syncDraft() { const t = $sheet.querySelector(".sh-title"); if (t) draft.title = t.value; }

// x = vorhandener Eintrag zum Bearbeiten, sonst neuer Eintrag
// pre = Vorbelegung für einen neuen Eintrag (z. B. angetippter Tag und Uhrzeit)
// occ = angetippter Tag einer Serie (Bearbeiten betrifft dann dieses Vorkommen, die Rückfrage klärt den Umfang)
export function openSheet(x = null, pre = null, occ = null, instant = false) {
  if (sheetOpen) return;
  closeMonth(true);
  closeTray(); // neuer Eintrag: Vorlagen-/Aufgabenleiste schließt
  draft = { type: "event", title: "", calendar: "Privat", date: isoDay(new Date()), allDay: false, start: "09:00", end: "10:00", icon: null, panel: null, calView: null, query: "", dateEnd: null, repeat: "", notify: 0, inCal: true, note: "", list: TASK_LISTS[0], loc: "", link: "", showLoc: false, showLink: false, editing: null };
  if (x) Object.assign(draft, {
    editing: x, type: x.reminder ? "reminder" : "event", title: x.title, calendar: x.reminder ? "Privat" : x.calendar, date: x.date, dateEnd: x.dateEnd || null, timed: isLong(x),
    start: x.start || "09:00", end: x.end || "10:00", icon: x.icon || null, repeat: x.repeat || "", notify: x.notify ?? null,
    loc: x.loc || "", link: x.link || "", showLoc: !!x.loc, showLink: !!x.link, important: !!x.important, inCal: x.inCal !== false, noList: !!x.noList, note: x.note || "", contact: contactOf(x.who), list: TASK_LISTS.includes(x.list) ? x.list : TASK_LISTS[0],
  });
  if (x?.repeat && occ && occ !== x.date) { // Serie: das angetippte Vorkommen zeigen, nicht den Starttag der Serie
    const span = x.dateEnd ? Math.round((parseDay(x.dateEnd) - parseDay(x.date)) / 864e5) : 0;
    Object.assign(draft, { occ, date: occ, dateEnd: x.dateEnd ? isoDay(addDays(parseDay(occ), span)) : null });
  }
  if (x && !x.reminder) { const rows = subRows(x, occ || x.date); if (rows.length) Object.assign(draft, { rows, note: readNote(x.note).rest }); } // hat Subtasks: im Notizfeld steht nur der übrige Text
  if (pre) Object.assign(draft, pre);
  draft.noDate = draft.noTime = !x && !draft.slot; // „Tasks“ im Plus-Menü: Datum und Uhrzeit nur, wenn im Kalender an eine Stelle getippt wurde (slot); Plus-Knopf: leer
  if (draft.calendar === ALLDAY_CAL && draft.type === "event" && !draft.dateEnd) { draft.dateEnd = draft.date; draft.autoAllDay = true; if (!x) bdayNotify(draft, true); }
  renderSheet();
  $sheet.removeAttribute("style"); // Reste der Sprechblase (Lage, Breite) weg
  $scrim.hidden = $sheet.hidden = false;
  $sheet.querySelector(".sh-cals .is-on")?.scrollIntoView({ inline: "nearest", block: "nearest" }); // gewählten Kalender-Chip ins Bild holen
  sheetOpen = true;
  layerOpen("sheet", backSheet); pristine = sig();
  fillContact(draft); // der Titel braucht vielleicht eine andere Angabe als die gespeicherte
  if (!instant && !reduced()) {
    $scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    sheetIn($sheet);
  }
  const fine = matchMedia("(pointer: fine)").matches;
  if (!x || fine) { // neuer Eintrag: gleich tippen; mit Maus/Tastatur auch beim Bearbeiten (wie im Aufgaben-Menü)
    const focus = () => {
      const inp = sheetOpen && $sheet.querySelector(".sh-title");
      if (inp) { inp.focus({ preventScroll: true }); inp.setSelectionRange(inp.value.length, inp.value.length); }
    };
    if (fine || reduced()) focus(); else setTimeout(focus, 400); // Handy: Tastatur erst nach dem Einfahren des Menüs (sonst ruckelt beides gleichzeitig)
  }
}

// ---------- Spracheingabe: das Plus-Menü als Sprechblase über dem Mikrofon (dictate.js nimmt auf, voice.js zerlegt) ----------
// draft.voice: base = Ausgangswerte, said/auto = gesagte bzw. ergänzte Felder (Plaketten), touched = von Hand geändert, res = zerlegter Text, state = "rec" | "idle" | Fehlertext
const VOICE_KEYS = { type: ["type"], title: ["title"], date: ["date", "noDate", "dateEnd", "autoAllDay"], repeat: ["repeat"], start: ["start", "noTime"], end: ["end"], notify: ["notify"], loc: ["loc"], link: ["link"], imp: ["important"], show: ["inCal", "noList"], note: ["note"], icon: ["icon"], cal: ["calendar"], list: ["list"] };
const $vtail = Object.assign(document.createElement("div"), { className: "vx-tail", hidden: true });
document.body.append($vtail);
let voiceClosed = null;
export const setVoiceClosed = fn => { voiceClosed = fn; };
let voiceCheck = null; // dictate.js: Gegenprobe der Mitschnitte mit der anderen Erkennung, nach dem Schließen
export const setVoiceCheck = fn => { voiceCheck = fn; };
export function voiceCommand(cmd) { // gesprochenes „speichern“ bzw. „verwerfen“
  if (!sheetOpen || !draft?.voice) return;
  if (cmd === "drop") return closeSheet(true);
  $sheet.querySelector(".sh-save")?.click();
}
let lastVoice = null; // eben geschlossene Sprachblase: ihr Mitschnitt kommt erst nach dem Schließen an
export function voiceAudio(file) { const v = draft?.voice || lastVoice; if (v && file) (v.audio ||= []).push(file); } // Mitschnitt einer Aufnahme (Dateiname im App-Speicher)
const GROUP = { title: "title", date: "when", repeat: "when", start: "when", end: "when", notify: "when", loc: "where", link: "where", imp: "imp", show: "show", icon: "show", note: "note", cal: "cal", list: "cal" };
const okSVG = `<svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.7 3.7 7.3-8"/></svg>`;
// Lage der Blase: unten über dem Plus-Knopf, die Spitze zeigt auf seine Mitte
const bubble = () => !!draft?.voice && !draft.voice.manual && !draft.voice.wide; // Sprechblase (noch nicht von Hand weiterbearbeitet)
// Lage des Mikrofons: der Plus-Knopf der App; im Fenster aus dem Widget der dort angetippte Knopf (VoiceActivity.anchor, in der Skizze ?at=)
export function micRect() {
  const native = window.HiutuOverlay, k = native ? devicePixelRatio : 1, at = OVERLAY && (native ? native.anchor() : new URLSearchParams(location.search).get("at"));
  if (!at) return document.querySelector(".bar-add").getBoundingClientRect();
  const [left, top, right, bottom] = at.split(",").map(x => x / k);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}
// Mikrofon-Widget (1 × 1): Das Fenster steht in voller Größe mitten auf dem Bildschirm, ohne Mikrofonknopf; stattdessen beendet und startet ein Tipp auf den Live-Text die Aufnahme
export const noMic = OVERLAY && (window.HiutuOverlay ? window.HiutuOverlay.mode() : new URLSearchParams(location.search).get("overlay")) === "mic:full";
function placeVoice() {
  if (!sheetOpen || !bubble()) return; // geschlossen: keine Lage mehr setzen (sonst erbt das nächste Plus-Menü Breite und Versatz)
  const vw = document.documentElement.clientWidth;
  const r = micRect();
  const w = Math.min(440, vw - 24), cx = r.left + r.width / 2, left = Math.max(12, Math.min(vw - 12 - w, cx + 40 - w)), bottom = innerHeight - r.top + 16;
  if (OVERLAY) { // über dem Knopf im Widget; liegt er weit oben, darunter. Ist beides knapp, scrollt der Inhalt
    const [barTop, barBottom] = (window.HiutuOverlay?.bars() || "0,0").split(",").map(x => x / devicePixelRatio); // Status- und Navigationsleiste; env(safe-area-inset-…) stimmt erst ein Bild später, das Fenster spränge
    if (noMic) {
      const room = innerHeight - barTop - barBottom - 24;
      $sheet.classList.toggle("is-tight", room < 590);
      return Object.assign($sheet.style, { left: (vw - w) / 2 + "px", width: w + "px", top: barTop + 12 + "px", bottom: barBottom + 12 + "px", height: "fit-content", margin: "auto 0", maxHeight: room + "px" });
    }
    const up = r.top - 14 - 12 - barTop, down = innerHeight - r.bottom - 14 - 16 - barBottom, above = up >= 590 || up >= down, room = above ? up : down;
    $sheet.classList.toggle("is-tight", room < 590);
    return Object.assign($sheet.style, { left: left + "px", width: w + "px", top: above ? "auto" : r.bottom + 14 + "px", bottom: above ? innerHeight - r.top + 14 + "px" : "auto", maxHeight: room + "px", transformOrigin: `${cx - left}px ${above ? "calc(100% + 36px)" : "-36px"}` });
  }
  Object.assign($sheet.style, { left: left + "px", width: w + "px", bottom: bottom + "px", transformOrigin: `${cx - left}px calc(100% + ${r.height / 2 + 16}px)` });
  Object.assign($vtail.style, { left: cx - 14 + "px", bottom: bottom - 11 + "px" });
}
addEventListener("resize", () => placeVoice());
window.visualViewport?.addEventListener("resize", () => placeVoice());
export function openVoiceSheet(task = false) { // task: startet als Task und bleibt es, bis ausdrücklich „Termin“ gesagt wird (Tasks-Widget)
  if (sheetOpen) return false;
  closeMonth(true);
  closeTray();
  draft = { type: "event", title: "", calendar: writableCals()[0] || "Privat", date: isoDay(new Date()), allDay: false, start: "09:00", end: "10:00", icon: null, panel: null, calView: null, query: "", dateEnd: null, repeat: "", notify: 0, inCal: true, note: "", list: TASK_LISTS[0], loc: "", link: "", showLoc: false, showLink: false, editing: null, important: false, noList: false };
  if (task) draft.type = "reminder";
  draft.noDate = draft.noTime = true; // Task ohne Datum, bis eins gesagt wird; beim Termin gilt dann heute
  const base = {}; Object.values(VOICE_KEYS).flat().forEach(k => { base[k] = draft[k]; });
  const wide = matchMedia("(min-width: 700px)").matches; // breit (Browser, Tablet): Menü in der Mitte wie beim Tippen, ohne Sprechblase
  draft.voice = { base, said: {}, auto: {}, touched: new Set(), res: null, state: "rec", wide, task };
  $sheet.classList.add("is-vx");
  if (!wide) { $sheet.classList.remove("sheet-top"); $sheet.classList.add("is-voice"); }
  renderSheet();
  $sheet.removeAttribute("style"); // Reste der Sprechblase (Lage, Breite) weg
  $scrim.hidden = $sheet.hidden = false;
  $vtail.hidden = wide || OVERLAY;
  $vtail.getAnimations().forEach(a => a.cancel()); // Ausblenden vom letzten Schließen (fill: forwards) würde die Spitze sonst nach dem Einblenden wieder verstecken
  sheetOpen = true;
  placeVoice();
  layerOpen("sheet", backSheet); pristine = sig();
  fillContact(draft); // der Titel braucht vielleicht eine andere Angabe als die gespeicherte
  if (wide) { if (!reduced()) { $scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }); sheetIn($sheet); } return true; }
  if (!reduced()) {
    $scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    $sheet.animate(OVERLAY ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: "scale(.06)", opacity: 0 }, { transform: "none", opacity: 1 }], OVERLAY ? { duration: 200, easing: "ease-out" } : { // über dem Startbildschirm erscheint es an seinem Platz, in der App wächst es aus dem Plus-Knopf
      duration: 450, easing: "cubic-bezier(.2, .9, .25, 1.12)" });
    $vtail.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: 450 });
  }
  return true;
}
// Tippt man in ein Textfeld (Titel, Ort, Notiz, Icon-Suche), wird aus der Sprechblase das normale Plus-Menü: der Live-Text klappt weg,
// das Menü steht oben wie beim kurzen Tipp auf Plus (dort ist Platz für die Tastatur), die Aufnahme endet. Haken bleiben.
function voiceToManual() {
  if (!bubble()) return;
  draft.voice.manual = true;
  voiceClosed?.();
  const y0 = $sheet.getBoundingClientRect().top;
  $sheet.querySelector(".vx-live")?.remove();
  endVoiceLook();
  if (!reduced()) $sheet.animate([{ transform: `translateY(${y0 - $sheet.getBoundingClientRect().top}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" });
}
$sheet.addEventListener("focusin", e => { if (bubble() && e.target.matches("input, textarea")) voiceToManual(); });
function endVoiceLook() { $sheet.classList.remove("is-voice"); $sheet.classList.add("sheet-top"); $vtail.hidden = true; $sheet.removeAttribute("style"); }
// Aufnahme läuft ("rec"), ist zu Ende ("idle") oder hat einen Fehler (Text): nur der Kopf des Live-Texts ändert sich
export function voiceState(state) {
  if (!draft?.voice) return;
  draft.voice.state = state;
  const live = $sheet.querySelector(".vx-live");
  if (live) { live.outerHTML = voiceLiveHTML(); const l = $sheet.querySelector(".vx-live"); l.scrollTop = l.scrollHeight; }
}
const voiceLiveHTML = () => {
  const v = draft.voice, segs = v.res?.segs || [];
  const txt = segs.map(x => x.g ? `<span class="vx-${x.g}">${esc(x.t)}</span>` : esc(x.t)).join("");
  const msg = v.state !== "rec" && v.state !== "idle" ? `<span class="vx-msg">${esc(v.state)}</span>` : !segs.length ? `<span class="vx-hint">${v.state === "rec" ? T("Ich höre zu …") : noMic ? T("Tippe hier, um weiterzusprechen.") : T("Tippe aufs Mikrofon, um weiterzusprechen.")}</span>` : "";
  const m = v.res?.f.maybe, ask = m && !v.whoPick && !v.touched.has("title") ? `<div class="vx-who"><span>${T("Meinst du?")}</span>${m.l.map((n, i) => `<button type="button" class="sh-chip" data-vwho="${i}">${esc(n)}</button>`).join("")}</div>` : ""; // Name passt auf mehrere Kontakte oder klingt nur ähnlich
  return `<div class="vx-live${v.state === "rec" ? " is-rec" : ""}"><span class="vx-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div class="vx-body"><p class="vx-txt">${txt}${msg}</p>${ask}</div></div>`;
};
// Ergebnis der Satzerkennung übernehmen: alles, was nicht von Hand geändert wurde, wird aus den Ausgangswerten neu gesetzt (so verschwindet Ergänztes wieder, wenn der Titel sich ändert)
// fürs Protokoll: was am Ende gespeichert wurde
const voiceSaved = d => { if (d.voice) d.voice.saved = Object.fromEntries(["type", "title", "calendar", "list", "date", "dateEnd", "noDate", "repeat", "start", "end", "noTime", "notify", "loc", "link", "important", "inCal", "note", "icon"].map(k => [k, d[k]])); };
export function voiceApply(res, texts) {
  const d = draft, v = d?.voice;
  if (!v) return;
  if (texts) v.texts = texts;
  syncDraft();
  if (v.whoPick && v.whoPick.q !== res.f.maybe?.q) v.whoPick = null;
  const person = v.whoPick ? { ...res.f.maybe, n: v.whoPick.n } : res.f.who ? { ...res.f.who, n: res.f.who.q } : null;
  const f = person ? withPerson(res.f, person, person.n) : res.f, T_ = v.touched, free = k => !T_.has(k);
  Object.entries(VOICE_KEYS).forEach(([k, keys]) => { if (free(k)) keys.forEach(x => { d[x] = v.base[x]; }); });
  v.res = res; v.said = {}; v.auto = {};
  const said = (k, cond, fn) => { if (cond && free(k)) { fn(); v.said[k] = 1; } };
  if (res.kind && (res.f.type || free("type") && !v.task)) d.type = res.kind === "task" ? "reminder" : "event";
  const rem = d.type === "reminder";
  said("title", f.title, () => { d.title = f.title; });
  if (free("title")) { const n = person && d.title.includes(person.n) ? person.n : ""; if (d.contact?.n !== (n || undefined)) d.contact = n ? contactOf({ n }) : null; } // Angaben lädt fillContact
  said("date", f.date, () => { d.date = f.date; d.noDate = false; d.dateEnd = null; });
  said("repeat", f.rep, () => { d.repeat = f.rep === "none" ? "" : f.rep; if (d.noDate && free("date") && f.rep !== "none") d.noDate = false; }); // "none" = „keine Wiederholung“
  said("start", f.start, () => { d.start = f.start; d.noTime = false; if (d.noDate && free("date")) d.noDate = false; });
  if (!rem) {
    said("end", f.end, () => { d.end = f.end; });
    said("notify", f.notify != null, () => { d.notify = f.notify === "none" ? null : f.notify; }); // "none" = „keine Benachrichtigung“
    said("loc", f.loc, () => { d.loc = f.loc; });
    said("link", f.link, () => { d.link = f.link; });
    said("cal", f.cal, () => { d.calendar = f.cal; });
  } else {
    said("imp", f.imp, () => { d.important = true; });
    said("show", f.show, () => { d.inCal = f.show !== "list"; d.noList = f.show === "cal"; if (!d.inCal) d.important = false; });
    said("list", f.list, () => { d.list = f.list; });
  }
  said("note", f.note, () => { d.note = f.note; });
  const ic = f.icon && searchIcons(f.icon)[0];
  said("icon", ic, () => { d.icon = ic; });
  // Ergänzen: frühere Einträge gleichen Titels, sonst Wortlisten
  const { g, src } = guessVoice(d.title, rem ? "task" : "event", { calIds: writableCals(), listIds: TASK_LISTS });
  const hint = k => src[k] === "hist" ? T("wie zuletzt") : "";
  const auto = (k, cond, fn, h) => { if (cond && free(k) && !v.said[k]) { fn(); v.auto[k] = h ?? hint(k); } };
  if (!rem) {
    auto("cal", g.cal, () => { d.calendar = g.cal; });
    auto("loc", g.loc, () => { d.loc = g.loc; });
    auto("notify", g.notify != null, () => { d.notify = g.notify; });
    if (!("notify" in v.auto)) auto("notify", v.said.start && d.notify === 0, () => {}, ""); // „Startzeit“ folgt aus der gesagten Uhrzeit
    const dur = f.dur || g.dur || 60;
    if (v.said.start && !v.said.end && free("end")) { d.end = fmtMin((mins(d.start) + dur) % 1440); if (f.dur) v.said.end = 1; else v.auto.end = fmtLead(dur); }
    if (d.calendar === ALLDAY_CAL && !d.dateEnd) { d.dateEnd = d.date; d.autoAllDay = true; if (!v.said.notify) bdayNotify(d, true); }
  } else {
    auto("list", g.list, () => { d.list = g.list; });
    auto("date", v.base.noDate && !d.noDate, () => { // nur Uhrzeit oder Wiederholung gesagt: der Tag wird ergänzt; ist die Uhrzeit heute vorbei, gilt morgen
      const now = new Date();
      if (v.said.start && d.date === isoDay(now) && mins(d.start) <= now.getHours() * 60 + now.getMinutes()) d.date = isoDay(addDays(now, 1));
    });
  }
  auto("icon", g.icon && !ic, () => { d.icon = g.icon; });
  // Vorgaben (erster Kalender, „Nie“) bekommen keine Plakette: „auto“ heißt, die App hat etwas abgeleitet
  if (d.noTime && !rem) d.noTime = false; // Termine haben immer eine Zeit
  if (!rem && d.noDate) d.noDate = false;
  renderSheet();
  fillContact(d);
}
$sheet.addEventListener("click", e => { // Vorschlag „Meinst du?“ antippen
  const b = e.target.closest("[data-vwho]"), v = draft?.voice, m = v?.res?.f.maybe; if (!b || !m) return;
  e.stopImmediatePropagation();
  v.whoPick = { q: m.q, n: m.l[Number(b.dataset.vwho)] };
  voiceApply(v.res);
}, true);
// Plaketten (gesagt = Häkchen in der Farbe der Gruppe, ergänzt = graues „auto“), Frage am nächsten offenen Pflichtfeld
// Nach Tipps in der Blase (z. B. anderer Kalender, andere Vorlaufzeit) wandern Haken und Frage mit, auch wenn nicht neu gezeichnet wurde
$sheet.addEventListener("click", () => { if (draft?.voice) requestAnimationFrame(() => { if (draft?.voice && sheetOpen) decorateVoice(); }); });
function decorateVoice() {
  const v = draft.voice, rem = draft.type === "reminder";
  $sheet.querySelector(".vx-auto")?.remove();
  const had = new Set([...$sheet.querySelectorAll(".vx-ok")].map(x => { const h = x.parentNode; x.remove(); return h; })); // wer schon eine Plakette hatte, bekommt sie ohne erneutes Aufploppen
  const el = {
    title: $sheet.querySelector(".sh-titlebox"), date: $sheet.querySelector(".dt-f"), // Wiederholen, Ort, Link und Anzeigen zeigen sich selbst (Flieder mit Punkt), ohne Haken
    start: $sheet.querySelector('.tm, .sh-fbtn[data-panel="start"]'), notify: $sheet.querySelector("[data-notify].is-on"),
    note: $sheet.querySelector(".tk-notebox"), icon: $sheet.querySelector(".sh-ic.is-on:not(.sh-auto)"),
    cal: $sheet.querySelector(rem ? "[data-tlist].is-on" : "[data-pick].is-on"), list: $sheet.querySelector("[data-tlist].is-on"),
  };
  const add = (k, auto) => {
    if (k === "notify" && !add.multi) { add.multi = true; $sheet.querySelectorAll("[data-notify].is-on").forEach(h => { el.notify = h; add(k, auto); }); add.multi = false; return; } // mehrere Vorlaufzeiten: jede bekommt ihre Plakette
    const host = el[k];
    if (!host) return;
    const b = document.createElement("i");
    b.className = "vx-ok" + (auto != null ? " is-auto" : "");
    b.dataset.g = GROUP[k];
    const id = k + (auto != null ? "~" : "") + (k === "notify" ? host.dataset.notify : ""), shown = v.okShown ||= new Set();
    if (had.has(host) || shown.has(id)) b.style.animation = "none"; // schon gezeigt (auch wenn das Feld neu gezeichnet wurde): nicht erneut aufploppen
    shown.add(id);
    b.innerHTML = auto != null ? T("auto") : okSVG;
    if (auto) b.title = auto;
    host.append(b);
  };
  const said = new Set(Object.keys(v.said).map(k => k === "list" ? "cal" : k === "end" ? "start" : k)); // Beginn und Ende stehen in einem Feld: ein Haken
  said.forEach(k => add(k));
  Object.entries(v.auto).forEach(([k, h]) => add(k === "list" ? "cal" : k, h));
  if ("end" in v.auto && !rem) { // Ende ergänzt: „auto“ an der Ecke der Endzeit
    $sheet.querySelector('.tm [data-panel="end"] b')?.insertAdjacentHTML("beforeend", `<em class="vx-auto"${v.okShown?.has("end~") ? ` style="animation: none"` : ""} title="${esc(v.auto.end)}">${T("auto")}</em>`);
    (v.okShown ||= new Set()).add("end~");
  }
  // nächstes offenes Pflichtfeld fragt (Tasks brauchen nur einen Titel, das Datum ist dort freiwillig)
  const ask = !draft.title.trim() ? "title" : !rem && !v.said.date && !v.touched.has("date") && !v.said.repeat ? "date" : !rem && !v.said.start && !v.touched.has("start") ? "start" : null;
  if (ask === "title") { const t = $sheet.querySelector(".sh-title"); t.placeholder = T("Was?"); el.title?.classList.add("is-ask"); }
  else if (ask && draft.panel !== "start" && draft.panel !== "end") {
    const f = ask === "date" ? $sheet.querySelector('[data-panel="date"]') : el.start, x = f?.querySelector("small") || f?.querySelector("b");
    if (x && !f.matches(".tm-day")) { f.classList.add("is-ask"); x.textContent = ask === "date" ? T("Welcher Tag?") : T("Um wie viel Uhr?"); }
  }
  $sheet.querySelectorAll(".sh-cals .is-on").forEach(c => { const row = c.parentElement, x = c.offsetLeft - row.offsetLeft; if (x < row.scrollLeft || x + c.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = x - 16; }); // gewählter Kalender bzw. Liste ins Bild
  const live = $sheet.querySelector(".vx-live"); if (live) live.scrollTop = live.scrollHeight; // neuester Text bleibt sichtbar
}

// Verwerfen nur nach Rückfrage: Tipp daneben, Zurück oder Wegwischen schließt ein Menü mit Eingaben nicht einfach („✕“ und Speichern schon)
let pristine = "";
const sig = () => JSON.stringify(draft, (k, v) => ["panel", "query", "calView", "voice", "showErr", "rpView", "editing", "task", "ask", "scope", "occ", "autoNotify", "noteOpen"].includes(k) ? undefined : k === "contact" ? whoOf(v, draft.title) : v);
const typed = () => { const t = $sheet.querySelector(".sh-title")?.value.trim() || ""; return t && t !== (draft.editing?.title || draft.task?.title || ""); };
// neu: nur echte Eingaben zählen (Titel, Notiz, Ort, Link, Gesprochenes), nicht Termin/Task-Wechsel oder vorbelegte Werte; beim Bearbeiten jede Änderung
export const dirty = () => sheetOpen && !!draft && (draft.editing || draft.task ? sig() !== pristine || !!typed() : !!(typed() || draft.title?.trim() || draft.note?.trim() || draft.loc?.trim() || draft.link?.trim() || draft.voice?.res?.segs?.length));
// Leeres Fenster für einen neuen Eintrag offen (Plus im Widget lässt es stehen, notify.js)
export const blank = () => sheetOpen && !!draft && !draft.editing && (!draft.task || !!draft.isNew) && !dirty();
// … und zwar dasselbe, das dieses Plus öffnen würde: list = Liste im Tasks-Widget, null = Termin (ein Fenster von gestern zählt nicht)
export const blankFor = list => blank() && (list == null ? !draft.task && draft.date >= isoDay(new Date()) : !!draft.task && (list === META_LIST ? !!draft.important : !draft.important && draft.list === list));
export const focusTitle = () => $sheet.querySelector(".sh-title")?.focus({ preventScroll: true });
function dismissSheet() {
  if (!sheetOpen) return;
  if (!dirty()) return closeSheet(true); // Sprechblase: daneben getippt = gleitet nach oben hinaus wie beim Verwerfen
  const nudge = () => { const d = $sheet.querySelector(".sh-act.is-ask .sh-drop"); if (!d || reduced()) return; d.classList.remove("is-nudge"); d.offsetWidth; d.classList.add("is-nudge"); }; // erneut daneben getippt: „Verwerfen“ macht auf sich aufmerksam
  if ($sheet.querySelector(".sh-act")) return nudge();
  if (document.activeElement?.matches("input, textarea")) document.activeElement.blur(); // Tastatur weg, bevor gewählt wird (sonst springt das Menü beim Schließen)
  // statt eines Fensters: der Speichern-Knopf wird schmaler, links daneben erscheint „Verwerfen“; ein Tipp ins Menü macht ihn wieder ganz
  const save = $sheet.querySelector(":scope > .sh-save"); if (!save) return closeSheet();
  const row = document.createElement("div"); row.className = "sh-act";
  row.innerHTML = `<button type="button" class="sh-drop" data-ask="drop" tabindex="-1">${T("Verwerfen")}</button>`;
  save.before(row); row.append(save);
  row.offsetWidth; // Ausgangslage festhalten, dann weich aufziehen
  row.classList.add("is-ask"); row.firstChild.tabIndex = 0;
  row.scrollIntoView({ block: "nearest" });
  setTimeout(nudge, 230);
}
function askOff() {
  const row = $sheet.querySelector(".sh-act"); if (!row || !row.classList.contains("is-ask")) return;
  row.classList.remove("is-ask");
  const back = () => { if (row.isConnected) { row.before(row.querySelector(".sh-save")); row.remove(); } };
  if (reduced()) back(); else setTimeout(back, 220);
}
// Zurück (Android, Browser): der Verlaufseintrag ist schon weg; bleibt das Menü offen, kommt er wieder
function backSheet() {
  if (!dirty()) return closeSheet();
  try { history.pushState({ layer: "sheet" }, ""); } catch {}
  dismissSheet();
}
$sheet.addEventListener("click", e => {
  const b = e.target.closest("[data-ask]");
  if (!b) { if (!e.target.closest(".sh-act .sh-save")) askOff(); return; }
  e.stopImmediatePropagation();
  closeSheet(true);
}, true);
// Protokoll der Spracheingabe: beim Schließen und schon beim Wegwechseln aus der App (sonst fehlt der Eintrag, wenn Android die App beendet oder sie neu installiert wird)
function logDraft() {
  const v = draft?.voice; if (!v || !(v.texts || []).length) return;
  v.logId ||= Date.now().toString(36);
  logVoice({ id: v.logId, lang: LANG, eng: voiceOnDevice() ? "device" : "google", texts: v.texts, kind: v.res?.kind || null, heard: v.res?.f || {}, touched: [...v.touched], saved: v.saved || null, audio: v.audio || [] });
}
document.addEventListener("visibilitychange", () => { if (document.hidden && sheetOpen) logDraft(); });
function closeSheet(drop) { // Sprechblase: drop = verworfen oder daneben getippt (gleitet wie das Plus-Menü nach oben hinaus); sonst schrumpft sie in den Knopf
  if (!sheetOpen) return;
  sheetOpen = false;
  layerClosed("sheet");
  const voice = $sheet.classList.contains("is-voice");
  if (!voice) $sheet.style.bottom = $sheet.style.maxHeight = ""; // Tastatur-Anpassung zurücksetzen (die Sprechblase steht über „bottom“ am Knopf: bleibt, sonst springt sie beim Schließen)
  const done = () => { if (!sheetOpen) { $scrim.hidden = $sheet.hidden = true; $sheet.classList.remove("is-vx"); if (voice) endVoiceLook(); } };
  if (draft?.voice) { logDraft(); voiceClosed?.(); const v = lastVoice = draft.voice; if (v.logId) setTimeout(() => { if (v.audio?.length) voiceCheck?.(v.logId, v.audio); }, 1500); }
  if (reduced()) return done();
  if (voice) { // Sprechblase schrumpft zurück in den Knopf
    $scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }).onfinish = e => e.target.cancel();
    const a = drop ? $sheet.animate([{ transform: "none" }, { transform: `translateY(${-Math.ceil($sheet.getBoundingClientRect().bottom + 20)}px)` }], { duration: 240, easing: "ease-in", fill: "forwards" }) // wie das Plus-Menü (sheetOut): nach oben hinaus
      : $sheet.animate([{ transform: "none", opacity: 1 }, { transform: "scale(.06)", opacity: 0 }], { duration: 300, easing: "cubic-bezier(.5, 0, .75, .3)", fill: "forwards" });
    $vtail.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
    a.onfinish = () => { done(); a.cancel(); };
    return;
  }
  closeLayer($scrim, $sheet, done);
}

function saveDraft() {
  if (draft.type === "task") return saveTask();
  syncDraft();
  const oldX = new Set(EXTRA), oldT = new Set(TASKS), isSaved = e => e.ro ? false : e.extra ? !oldX.has(e.extra) : !!e.task && !oldT.has(e.task); // neu angelegt oder ersetzt (bearbeitete Einträge sind neue Objekte); abonnierte (ro) stehen nie in EXTRA und zählen nicht
  const d = draft, rem = d.type === "reminder", title = $sheet.querySelector(".sh-title");
  if (!d.title.trim()) { title.focus(); title.classList.add("is-bad"); return; }
  const before = snap(), undo = () => offerUndo(d.editing ? T("Gespeichert") : T("Angelegt"), before); // angelegt oder geändert: rückgängig machbar (getippt wie gesprochen)
  if (rem) { // "Tasks" im Plus-Menü: wird eine Aufgabe mit Datum und Uhrzeit (Erinnerungen gibt es nicht mehr)
    if (d.noDate && !d.noTime) { d.showErr = true; d.panel = null; renderSheet(true); return; } // eine Uhrzeit braucht ein Datum (wie im Aufgaben-Menü)
    voiceSaved(d);
    if (d.editing) { const i = EXTRA.indexOf(d.editing); if (i >= 0) { EXTRA.splice(i, 1); saveExtra(); } }
    TASKS.unshift({ id: "t" + Date.now(), title: d.title.trim(), done: false, planned: !d.noDate && !d.noTime, list: d.list, important: d.important && d.inCal ? true : undefined,
      inCal: d.inCal ? undefined : false, noList: d.inCal && d.noList ? true : undefined, note: d.note.trim() || undefined, icon: d.icon || undefined, repeat: d.repeat || undefined, who: whoOf(d.contact, d.title.trim()), due: d.noDate ? undefined : d.date, time: d.noTime ? undefined : d.start });
    saveTasks();
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    closeSheet();
    show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
    flashSaved(isSaved);
    return undo();
  }
  const ex = d.editing;
  if (ex?.repeat && !d.scope && EXTRA.includes(ex)) { d.ask = true; return renderSheet(); } // Serie: erst fragen, welche Termine
  voiceSaved(d);
  const entry = { title: d.title.trim(), calendar: rem ? "Erinnerungen" : d.calendar, date: d.date, dateEnd: rem ? undefined : d.dateEnd || undefined, repeat: !rem && d.calendar === ALLDAY_CAL ? "yearly" : d.repeat || undefined, notify: rem ? 0 : d.notify ?? undefined, loc: rem ? undefined : d.loc.trim() || undefined, locLink: !rem && d.editing?.locLink && d.editing.loc === d.loc.trim() ? d.editing.locLink : undefined, link: rem ? undefined : d.link.trim() || undefined, allDay: !rem && isDay(d), reminder: rem, list: rem ? d.list : undefined, important: rem && d.important && d.inCal ? true : undefined, note: d.note.trim() || undefined, inCal: rem && !d.inCal ? false : undefined, start: d.start, end: d.end, who: whoOf(d.contact, d.title.trim()), icon: d.icon || (rem || FIXED_CAL_ICON[d.calendar] ? undefined : queryIcon()) || undefined , feedUid: rem ? undefined : d.feedUid || ex?.feedUid || undefined }; // feedUid: zu welcher Teamup-Anmeldung der Termin gehört (auch nach dem Bearbeiten)
  if (!rem && d.rows) { if (d.scope === "one") entry.repeat = undefined; writeNote(entry, d.note, d.rows, d.date); } // Subtasks samt Haken; bei Serien gelten die Haken nur für diesen Tag
  const at = d.editing ? EXTRA.indexOf(d.editing) : -1;
  const occ = d.occ || ex?.date;
  if (at >= 0 && ex.repeat && d.scope === "one") { // nur dieses Vorkommen: aus der Serie nehmen, als eigener Eintrag ablegen
    (ex.skip = ex.skip || []).push(occ);
    EXTRA.push({ ...entry, repeat: undefined });
  } else if (at >= 0 && ex.repeat && d.scope === "following" && occ > ex.date) { // Serie endet davor, ab hier eine neue
    const oldUntil = ex.until;
    ex.until = isoDay(addDays(parseDay(occ), -1));
    EXTRA.push({ ...entry, skip: ex.skip?.filter(s => s >= occ), until: entry.repeat ? oldUntil : undefined });
    if (ex.skip) ex.skip = ex.skip.filter(s => s < occ);
  } else if (at >= 0) { // ganze Serie (oder Einzeltermin): wurde ein späteres Vorkommen verschoben, wandert der Start um dieselbe Zeit
    if (ex.repeat && occ !== ex.date) {
      const shift = Math.round((parseDay(d.date) - parseDay(occ)) / 864e5), span = d.dateEnd ? Math.round((parseDay(d.dateEnd) - parseDay(d.date)) / 864e5) : 0;
      entry.date = isoDay(addDays(parseDay(ex.date), shift));
      if (d.dateEnd) entry.dateEnd = isoDay(addDays(parseDay(entry.date), span));
    }
    EXTRA[at] = { ...entry, skip: ex.skip, until: ex.until };
  } else EXTRA.push(entry);
  saveExtra();
  if ((rem || d.notify != null) && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  closeSheet();
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  flashSaved(isSaved);
  undo();
}

// Icon-Leiste neu aufbauen (Auto-Icon und Vorschläge)
// Gestrichelter Rahmen des Auto-Knopfs: Strichmuster passt genau in den Umfang, sonst laufen erster und letzter Strich zusammen
const dashFit = new ResizeObserver(es => es.forEach(({ target }) => {
  if (!target.isConnected || !target.getClientRects().length) return; // ausgeblendet oder schon ersetzt: nichts zu messen
  const r = target.querySelector("rect"), len = r?.getTotalLength() || 0;
  if (len) r.setAttribute("pathLength", Math.max(1, Math.round(len / 10)) * 10); // ein Muster (6 Strich + 4 Lücke) = 10
}));
const fitDashes = () => $sheet.querySelectorAll(".sh-auto-frame").forEach(f => dashFit.observe(f));
function refreshStrip() {
  const strip = $sheet.querySelector(".sh-strip");
  if (!strip) return;
  const oldAuto = strip.querySelector(".sh-auto-i")?.innerHTML, oldList = [...strip.querySelectorAll(".sh-ic:not(.sh-auto)")].map(b => b.dataset.icon).join("|");
  strip.innerHTML = stripHTML();
  strip.scrollLeft = 0;
  fitDashes();
  if (reduced()) return;
  const fade = el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }); // nur Überblenden, was sich ändert
  const auto = strip.querySelector(".sh-auto-i");
  if (auto && oldAuto != null && auto.innerHTML !== oldAuto) fade(auto);
  const items = [...strip.querySelectorAll(".sh-ic:not(.sh-auto)")];
  if (items.map(b => b.dataset.icon).join("|") !== oldList) items.forEach(fade);
}
initSubEdit($sheet, rows => { if (draft) draft.rows = rows; });
$sheet.addEventListener("scroll", e => { if (e.target.matches?.(".tk-note")) e.target.previousElementSibling.scrollTop = e.target.scrollTop; }, true); // Spiegel scrollt mit
// Spracheingabe: was von Hand geändert wird, überschreibt späteres Nachsprechen nicht mehr (Plakette fällt weg)
const touchOf = t => t.closest(".sh-title") ? "title" : t.closest(".tk-note") ? "note" : t.closest("[data-k=loc]") ? "loc" : t.closest("[data-k=link]") ? "link" : t.closest("[data-pick]") ? "cal" : t.closest("[data-tlist]") ? "list"
  : t.closest("[data-notify], [data-nc]") ? "notify" : t.closest(".sh-ic, .sh-q") ? "icon" : t.closest("[data-rimp]") ? "imp" : t.closest("[data-show]") ? "show" : t.closest(".dp-day, .tk-nodate") ? "date"
  : t.closest("[data-rp], [data-rpc]") ? "repeat" : t.closest(".tp") ? draft?.panel : t.closest(".sh-seg [data-type]") ? "type" : null;
const touch = e => { if (!draft?.voice) return; const k = touchOf(e.target); if (k) { const v = draft.voice; v.touched.add(k); if (v.said[k] || v.auto[k]) v.said[k] = 1; delete v.auto[k]; } }; // von Hand korrigiert: der Haken bleibt und wandert mit (aus „auto“ wird ein Haken)
$sheet.addEventListener("input", touch, true);
$sheet.addEventListener("click", touch, true);
$sheet.addEventListener("pointerdown", e => { if (e.target.closest(".tp, .dp-day")) touch(e); }, true);
$sheet.addEventListener("input", e => {
  if (e.target.matches(".tk-note")) { // Notizfeld: Text merken und Höhe anpassen
    draft.note = e.target.value;
    e.target.previousElementSibling.innerHTML = noteMirror(e.target.value);
    fitNote(e.target);
    return;
  }
  if (e.target.matches(".sh-title")) {
    draft.title = e.target.value;
    atTyped(e.target);
    e.target.classList.remove("is-bad");
    if (!draft.query.trim()) refreshStrip(); // Vorschläge passend zum Titel direkt neben "Auto"
    else { const ai = $sheet.querySelector(".sh-auto-i"); if (ai) { ai.innerHTML = iconHTML(autoIcon()); ai.parentElement.classList.toggle("is-empty", !autoIcon()); } }
  } else if (e.target.matches(".ip-in")) {
    const k = e.target.dataset.k;
    draft[k] = e.target.value;
    const tool = $sheet.querySelector(`[data-more="${k}"]`);
    tool?.classList.toggle("is-set", !!e.target.value.trim()); // Icon sofort einfärben
    if (tool && k === "loc") tool.querySelector("svg").innerHTML = LOC_SVG[locKind(draft.loc)]; // und je nach Inhalt Marker, Telefon oder Kamera

  } else if (e.target.matches(".sh-q")) {
    draft.query = e.target.value;
    refreshStrip();
  }
});
// Tab bleibt im Menü (springt vom letzten Feld wieder zum ersten, nie in die Seite dahinter)
function trapTab(e) {
  const els = [...$sheet.querySelectorAll("button, input, textarea")].filter(el => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null);
  if (!els.length) return;
  const a = document.activeElement, out = !$sheet.contains(a);
  if (e.shiftKey && (out || a === els[0])) { e.preventDefault(); els.at(-1).focus(); }
  else if (!e.shiftKey && (out || a === els.at(-1))) { e.preventDefault(); els[0].focus(); }
}
// Chip-Reihen (Kalender, Listen, Benachrichtigung): ein Tab-Stopp je Reihe (zuletzt fokussierter bzw. gewählter Chip), Pfeile wandern, Enter/Leertaste wählt
function rovingChips() {
  $sheet.querySelectorAll(".sh-cals").forEach(row => {
    const chips = [...row.querySelectorAll(".sh-chip")], stop = chips.find(c => c.classList.contains("is-on")) || chips[0];
    chips.forEach(c => { c.tabIndex = c === stop ? 0 : -1; });
  });
}
$sheet.addEventListener("focusin", e => {
  const chip = e.target.closest?.(".sh-cals .sh-chip");
  if (chip) chip.parentElement.querySelectorAll(".sh-chip").forEach(c => { c.tabIndex = c === chip ? 0 : -1; });
});
$sheet.addEventListener("keydown", e => {
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && e.target.matches?.(".sh-cals .sh-chip")) {
    const chips = [...e.target.parentElement.querySelectorAll(".sh-chip")], i = chips.indexOf(e.target) + (e.key === "ArrowRight" ? 1 : -1);
    e.preventDefault(); e.stopPropagation();
    return chips[Math.max(0, Math.min(chips.length - 1, i))].focus();
  }
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && draft) { e.preventDefault(); return draft.type === "task" ? saveTask() : saveDraft(); } // Strg+Enter speichert aus jedem Feld
  if (e.key === "Tab") return trapTab(e);
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && e.target.matches(".sh-ic")) { // Icon-Leiste: Pfeile wandern, Enter/Leertaste wählt
    const all = [...$sheet.querySelectorAll(".sh-ic")], i = all.indexOf(e.target) + (e.key === "ArrowRight" ? 1 : -1);
    e.preventDefault(); e.stopPropagation();
    return all[Math.max(0, Math.min(all.length - 1, i))].focus();
  }
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && draft && draft.type !== "task" && !draft.panel && !e.ctrlKey && !e.metaKey && !e.shiftKey) { // Plus-Menü: Pfeil links = Termin, rechts = Tasks (wie das Wischen)
    const t = e.target, typing = t.matches("input, textarea") && !(t.matches(".sh-title") && !t.value); // im Titel nur bei leerem Feld (sonst bewegen die Pfeile den Cursor); mit Alt immer
    if (!typing || e.altKey) {
      e.preventDefault(); e.stopPropagation();
      const onSeg = !!t.closest(".sh-seg"), right = e.key === "ArrowRight";
      setSheetType(right ? "reminder" : "event", right ? 1 : -1);
      if (onSeg) $sheet.querySelector(`.sh-seg [data-type="${draft.type}"]`)?.focus({ preventScroll: true }); // Fokus bleibt auf dem Umschalter
      return;
    }
  }
  if (e.key !== "Enter" || e.isComposing) return;
  const t = e.target;
  const hit = t.matches(".sh-title") && $sheet.querySelector(".sh-at:not([hidden]) [data-at]"); // Vorschläge offen: Enter nimmt den ersten
  if (hit) { e.preventDefault(); return hit.click(); }
  if (t.matches("[data-nc-n]")) { e.preventDefault(); return ncAddValue(); } // eigene Vorlaufzeit: Enter fügt hinzu, speichert nicht
  if (draft?.type !== "task" && t.matches(".ip-in")) { draft.panel = null; renderSheet(); return; } // Ort/Link: Enter schließt nur das Feld
  // Sonst speichert Enter aus jedem Feld den Eintrag, wie er eingegeben ist. Ausnahmen: Notiz (Zeilenumbruch), offenes Auswahlfenster (Enter = fertig) und Knöpfe mit eigener Aufgabe (Speichern, Schließen, Datum, …); Chips zählen nicht dazu.
  if (!draft || draft.panel || t.matches("textarea") || (t.closest("button") && !t.closest(".sh-chip, .sh-ic, .sh-seg"))) return;
  e.preventDefault();
  return draft.type === "task" ? saveTask() : saveDraft();
});
// Schließen-Knopf: füllt sich violett, federt, Ring pulsiert – dann schließt das Menü
export function closeFx(btn, fn) {
  if (reduced()) return fn();
  btn.classList.add("is-fx");
  btn.animate([{ transform: "scale(1)" }, { transform: "scale(.82)", offset: .35 }, { transform: "scale(1.1)", offset: .7 }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  btn.animate([{ boxShadow: "0 0 0 0 rgba(142, 42, 115, .45)" }, { boxShadow: "0 0 0 12px rgba(142, 42, 115, 0)" }], { duration: 380, easing: "ease-out" });
  setTimeout(() => { fn(); btn.classList.remove("is-fx"); }, 190);
}
export const SPRING_TOGGLE = "linear(0, .4 8%, .88 16%, 1.04 24%, 1.06 30%, 1.03 38%, .99 48%, .99 56%, 1.005 68%, 1)";
// Termin <-> Erinnerung; dir = Wischrichtung (0 = Tipp auf den Schalter)
function setSheetType(type, dir) {
  if (draft.type === type) return;
  const from = draft.type === "reminder" ? 1 : 0, to = type === "reminder" ? 1 : 0;
  syncDraft(); draft.type = type; draft.panel = null;
  if (type === "reminder") draft.dateEnd = null;
  renderSheet(true); // Höhe gleitet, Neues blendet ein; die Pille federt
  if (!reduced()) { // Pille federt wie beim Toggle oben
    const pill = { pseudoElement: "::before" };
    $sheet.querySelector(".sh-seg").animate([{ transform: `translateX(${from * 100 * dirX}%)` }, { transform: `translateX(${to * 100 * dirX}%)` }], { ...pill, duration: 700, easing: SPRING_TOGGLE });
    $sheet.querySelector(".sh-seg").animate([{ scale: "1 1" }, { scale: "1.2 .88", offset: .25 }, { scale: ".95 1.06", offset: .6 }, { scale: "1 1" }], { ...pill, duration: 550, easing: "ease-out" });
  }
  $sheet.querySelector(".sh-title")?.focus({ preventScroll: true });
}
// Wischen im Menü: nach links = Erinnerung, nach rechts = Termin
let shX = null, shY = 0;
$sheet.addEventListener("touchstart", e => {
  const t = e.touches[0];
  shX = e.target.closest(".sh-strip, .sh-cals, .tp, .dp, .rp, .ip, input, textarea") ? null : t.clientX;
  shY = t.clientY;
}, { passive: true });
$sheet.addEventListener("touchend", e => {
  if (shX == null || draft?.type === "task") return; // Wischen Termin <-> Erinnerung gilt nicht für Aufgaben
  const t = e.changedTouches[0], dx = t.clientX - shX, dy = t.clientY - shY;
  shX = null;
  if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * .6) return;
  const fwd = dx * dirX < 0; // RTL: Erinnerung steht links, also nach rechts wischen
  draft.voice?.touched.add("type");
  setSheetType(fwd ? "reminder" : "event", fwd ? 1 : -1);
}, { passive: true });
$sheet.addEventListener("click", e => {
  const t = e.target;
  if (draft.panel && !t.closest(".dp, .tp, .rp, .ip, .sh-fbtn, .sh-tool, .tk-nodate, .tk-clear, [data-nc]")) { syncDraft(); draft.panel = null; renderSheet(); if (!t.closest(".sh-x")) return; }
  if (draft.type === "task") return taskSheetClick(e);
  if (t.closest(".sh-x")) return closeFx(t.closest(".sh-x"), closeSheet);
  if (t.closest(".sh-save")) return saveDraft();
  const sc = t.closest("[data-scope]");
  if (sc) { draft.scope = sc.dataset.scope; draft.ask = false; return saveDraft(); }
  if (t.closest(".dt-cancel")) { draft.ask = false; return renderSheet(); }
  const seg = t.closest("[data-type]");
  if (seg) return setSheetType(seg.dataset.type, 0);
  const more = t.closest("[data-more]");
  if (more) { // Icon neben dem Titel: Subfenster für Ort bzw. Link öffnen/schließen
    syncDraft();
    const k = more.dataset.more;
    draft.panel = draft.panel === k ? null : k;
    renderSheet();
    if (draft.panel) $sheet.querySelector(".ip-in")?.focus();
    return;
  }
  if (t.closest(".ip-ok")) { draft.panel = null; return renderSheet(); }
  if (showClick(draft, t) || rpClick(draft, t)) return renderSheet();
  const nc = t.closest("[data-nc]")?.dataset.nc;
  if (nc === "add") { syncDraft(); draft.panel = draft.panel === "nc" ? null : "nc"; renderSheet(); $sheet.querySelector("[data-nc-n]")?.focus(); return; }
  if (nc === "ok") return ncAddValue();
  const ncu = t.closest("[data-nc-u]");
  if (ncu) { // Pille gleitet mit Feder und Gummi-Effekt wie beim Toggle oben
    if (ncu.classList.contains("is-on")) return $sheet.querySelector("[data-nc-n]")?.focus();
    ncu.parentElement.querySelectorAll("button").forEach(b => b.classList.toggle("is-on", b === ncu));
    if (!reduced()) ncu.parentElement.animate([{ scale: "1 1" }, { scale: "1.2 .88", offset: .25 }, { scale: ".95 1.06", offset: .6 }, { scale: "1 1" }], { duration: 550, easing: "ease-out", pseudoElement: "::before" });
    $sheet.querySelector("[data-nc-n]")?.focus(); return;
  }
  if (t.closest("[data-allday]")) { // Ganztägig aus: mehrere Tage behalten ihren Zeitraum und bekommen Uhrzeiten, ein einzelner Tag wird ein normaler Termin
    syncDraft(); draft.panel = null;
    if (isSpan(draft)) draft.timed = false; else if (draft.dateEnd > draft.date) draft.timed = true; else draft.dateEnd = null;
    fitNotify(draft); return renderSheet(true);
  }
  const nt = t.closest("[data-notify]");
  if (nt) { // mehrere Vorlaufzeiten wählbar; "Keine" setzt zurück
    const v = nt.dataset.notify === "" ? null : Number(nt.dataset.notify), cur = leads(draft.notify);
    const next = v == null ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v].sort((a, b) => a - b);
    draft.notify = next.length ? (next.length === 1 ? next[0] : next) : null;
    $sheet.querySelectorAll("[data-notify]").forEach(c => c.classList.toggle("is-on", c.dataset.notify === "" ? draft.notify == null : leads(draft.notify).includes(Number(c.dataset.notify))));
    return;
  }
  const rs = t.closest("[data-rimp]");
  if (rs && !draft.inCal) return;
  if (rs) { draft.important = !draft.important; rs.classList.toggle("is-on", draft.important); rs.setAttribute("aria-pressed", String(draft.important)); return; }
  const tl = t.closest("[data-tlist]");
  if (tl) { draft.list = tl.dataset.tlist; $sheet.querySelectorAll("[data-tlist]").forEach(c => c.classList.toggle("is-on", c === tl)); return; }
  const cal = t.closest(".sh-chip");
  if (cal) {
    draft.calendar = cal.dataset.pick;
    $sheet.querySelectorAll("[data-pick]").forEach(c => c.classList.toggle("is-on", c === cal)); // nur die Kalender-Reihe (nicht die Benachrichtigung)
    // Geburtstage sind immer ganztägig: Uhrzeiten entfallen; beim Wechsel zurück kommen sie wieder
    if (draft.calendar === ALLDAY_CAL && !draft.dateEnd) { draft.dateEnd = draft.date; draft.autoAllDay = true; bdayNotify(draft, true); syncDraft(); draft.panel = null; renderSheet(true); }
    else if (draft.calendar !== ALLDAY_CAL && draft.autoAllDay) { draft.dateEnd = null; draft.autoAllDay = false; bdayNotify(draft, false); syncDraft(); draft.panel = null; renderSheet(true); }
    refreshStrip(); // Auto-Icon und Vorschläge folgen dem Kalender
    return;
  }
  const ic = t.closest(".sh-ic");
  if (ic) {
    draft.icon = ic.dataset.icon || null;
    markIcon(ic);
    return;
  }
  const fb = t.closest("[data-panel]");
  if (fb) {
    syncDraft();
    const p = fb.dataset.panel;
    if (p === "repeat" && draft.type === "event" && draft.calendar === ALLDAY_CAL) return; // Geburtstage: immer jährlich, nichts zu wählen
    draft.panel = draft.panel === p ? null : p;
    if (p === "date") { const d = parseDay(draft.date); draft.calView = new Date(d.getFullYear(), d.getMonth(), 1); }
    return renderSheet();
  }
  const nav = t.closest(".dp-nav");
  if (nav) {
    draft.calView = new Date(draft.calView.getFullYear(), draft.calView.getMonth() + Number(nav.dataset.m), 1);
    refreshDp();
    return;
  }
  const day = t.closest(".dp-day");
  if (day) { // Tastatur-Auswahl; Maus/Touch laufen über die Zieh-Auswahl unten
    if (e.detail) return;
    syncDraft(); draft.date = day.dataset.date; draft.dateEnd = null; draft.panel = null; return renderSheet();
  }
  const item = t.closest(".tp-i");
  if (item) return pickRow(item);
  if (t.closest(".tp-ok")) { syncDraft(); takeShownTime(draft); draft.panel = null; return renderSheet(); }
});
wheelInput($sheet);
// Aufgaben-Menü und „Tasks“ im Plus-Menü: Rechtsklick (Handy: lange drücken) auf Datum, Uhrzeit oder Wiederholen leert das jeweilige Feld
$sheet.addEventListener("contextmenu", e => { // Handy: langes Drücken löst ebenfalls contextmenu aus
  if (draft?.type !== "task" && draft?.type !== "reminder") return;
  const fb = e.target.closest("[data-panel]");
  if (!fb) return;
  e.preventDefault();
  syncDraft();
  const p = fb.dataset.panel, hadErr = !!draft.showErr;
  draft.showErr = false;
  if (p === "date") draft.noDate = draft.noTime = true; else if (p === "start") draft.noTime = true; else if (p === "repeat") draft.repeat = ""; else return; // Datum leeren leert auch die Uhrzeit (sie braucht einen Tag); Uhrzeit leeren lässt das Datum stehen
  if (!draft.panel && !hadErr) return patchWhen();
  draft.panel = null;
  renderSheet(true);
});
$scrim.addEventListener("click", () => dismissSheet());
// Taste „+“ überall: öffnet das Plus-Menü wie der Plus-Knopf (auf Tasks mit offener Liste übernimmt tasks.js und wählt die Liste vor)
document.addEventListener("keydown", e => {
  if (e.key !== "+" || e.altKey || e.ctrlKey || e.metaKey || sheetOpen || detailOpen || panelOpen || searchOpen || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  e.preventDefault();
  document.querySelector(".bar-add").click();
});
// Neue Aufgabe im vollen Menü; box = Name der offenen Liste (bei „Wichtig“: erste Liste, mit Stern)
export const newTaskSheet = (box, instant) => openTaskSheet({ id: "t" + Date.now(), title: "", done: false, planned: false, list: TASK_LISTS.includes(box) ? box : TASK_LISTS[0], important: box === META_LIST || undefined }, true, instant);
// Neuer Eintrag an einem Tag, Uhrzeit in der ersten freien Lücke (heute: in der nächsten freien ab jetzt)
export function newDaySheet(day, instant) {
  const pre = { date: isoDay(day) }, free = agTimes(day, 1)[0];
  if (free != null) { pre.start = fmtMin(free); pre.end = fmtMin(Math.min(free + 60, 1439)); }
  openSheet(null, pre, null, instant);
}
document.querySelector(".bar-add").addEventListener("click", () => {
  if (tabs.findIndex(x => x.getAttribute("aria-selected") === "true") === 2) { const st = boxState(); newTaskSheet([META_LIST, ...TASK_LISTS].find(k => k in st ? !!st[k] : k === META_LIST)); } // auf Tasks: neue Aufgabe in der offenen Box („Wichtig“: mit Stern; offen wie in tasks.js taskBox)
  else if (tabs[0].getAttribute("aria-selected") === "true") newDaySheet(agendaDay());
  else if (planMonth?.sel) newDaySheet(planMonth.sel); // Plan als Monat: am gewählten Tag
  else openSheet(null, null);
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (sheetOpen && draft?.panel) { // offenes Auswahlfenster (Datum, Uhrzeit, Wiederholen …) zuerst schließen, das Menü bleibt
    const p = draft.panel;
    syncDraft(); draft.panel = null; renderSheet(true);
    panelOwner(p)?.focus({ preventScroll: true });
    return;
  }
  closeSheet();
});

// Tastatur (Handy): Das Menü rückt über die Tastatur und ist so hoch wie der sichtbare Bereich (es scrollt dann in sich), egal in welches Feld getippt wird.
// Im Icon-Suchfeld und in der Notiz scrollt es zusätzlich so, dass Speichern sichtbar bleibt; im Titelfeld bleibt der Anfang des Menüs oben stehen.
const vv = window.visualViewport;
function fitSheetToKeyboard() {
  if (bubble()) return placeVoice(); // Sprechblase: hängt am Plus-Knopf (der rückt mit der Tastatur hoch)
  if (!sheetOpen || !vv || !document.activeElement?.matches("input, textarea")) { $sheet.style.bottom = $sheet.style.maxHeight = ""; return; }
  const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
  if (kb < 80) { $sheet.style.bottom = $sheet.style.maxHeight = ""; return; } // keine Bildschirmtastatur
  $sheet.style.maxHeight = Math.floor(vv.height - 12) + "px"; // oben angehängt: nur die Höhe begrenzen, die Tastatur deckt den unteren Rand
  if (document.activeElement.matches(".sh-q, .tk-note")) $sheet.querySelector(".sh-save")?.scrollIntoView({ block: "end" });
  else document.activeElement.scrollIntoView({ block: "nearest" });
}
// Kurz warten: In der Android-Hülle meldet visualViewport beim Einblenden der Tastatur für ~50 ms eine falsche Höhe (182 statt 550 px); sofort angewandt schrumpfte das Menü kurz und sprang zurück (Flackern)
let fitT = 0;
const fitSoon = () => { clearTimeout(fitT); fitT = setTimeout(fitSheetToKeyboard, 120); };
vv?.addEventListener("resize", fitSoon);
vv?.addEventListener("scroll", fitSoon);
$sheet.addEventListener("focusin", e => { if (e.target.matches("input, textarea")) fitSoon(); }); // kurz warten, bis die Tastatur da ist
$sheet.addEventListener("focusout", () => setTimeout(fitSheetToKeyboard, 0));

// Pfeiltasten in den Fenstern für Uhrzeit, Datum und Wiederholung (Eingabe = fertig)
// Monatswechsel: nur den Inhalt austauschen, das Fenster selbst bleibt stehen (sonst spielt seine Einblend-Animation erneut)
function refreshDp() {
  const dp = $sheet.querySelector(".dp"), t = document.createElement("div");
  t.innerHTML = dpHTML();
  dp.replaceChildren(...t.firstElementChild.childNodes);
}
const setFbtn =(panel, text) => { const b = $sheet.querySelector(`[data-panel="${panel}"] b`); if (b) b.textContent = text; };
function markTimeCol() { $sheet.querySelectorAll(".tp-col").forEach(c => c.classList.toggle("is-active", c.dataset.k === (draft.tpCol || "h"))); }
document.addEventListener("keydown", e => {
  if (!sheetOpen || !draft || !["start", "end", "date", "repeat"].includes(draft.panel)) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.matches("input, textarea")) return;
  const k = e.key, arrow = k.startsWith("Arrow");
  if (!arrow && k !== "Enter") return;
  if (k === "Enter" && e.target.closest?.("button") && !e.target.closest(".sh-fbtn, [data-panel]")) return; // Enter auf „Fertig“, „Kein Datum“ usw. führt den Knopf aus
  e.preventDefault(); e.stopPropagation();
  const p = draft.panel;
  if (k === "Enter") { syncDraft(); draft.panel = null; return renderSheet(); }
  if (p === "start" || p === "end") {
    if (k === "ArrowLeft" || k === "ArrowRight") { draft.tpCol = k === "ArrowLeft" ? "h" : "m"; return markTimeCol(); }
    const col = $sheet.querySelector(`.tp-col[data-k="${draft.tpCol || "h"}"]`);
    if (!col) return;
    const idx = Math.max(0, Math.min(col.children.length - 1, Math.round(col.scrollTop / ROW) + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0)));
    applyTime(col, idx);
    col.scrollTo({ top: idx * ROW, behavior: reduced() ? "auto" : "smooth" });
  } else if (p === "date") {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
    const d = addDays(parseDay(draft.date), n);
    const sameMonth = d.getMonth() === draft.calView.getMonth() && d.getFullYear() === draft.calView.getFullYear();
    draft.date = isoDay(d); draft.dateEnd = null; draft.noDate = false;
    if (sameMonth) paintRange(draft.date, draft.date); // nur die Markierung wandert, nichts wird neu aufgebaut
    else { draft.calView = new Date(d.getFullYear(), d.getMonth(), 1); refreshDp(); }
    setFbtn("date", fmtRange(draft));
  } else if (k === "ArrowUp" || k === "ArrowDown") {
    const vals = ["", ...REPEATS.map(r => r[0])], i = Math.max(0, vals.indexOf(draft.repeat));
    draft.repeat = vals[Math.max(0, Math.min(vals.length - 1, i + (k === "ArrowDown" ? 1 : -1)))];
    $sheet.querySelectorAll(".rp-i").forEach(b => b.classList.toggle("is-on", b.dataset.rp === draft.repeat));
    showRepeat();
  }
}, true);


// Datum per Ziehen über mehrere Tage wählen (Eintrag wird dann ganztägig)
let rangeDrag = null;
const paintRange = (a, b) => {
  const [lo, hi] = a <= b ? [a, b] : [b, a], single = lo === hi;
  $sheet.querySelectorAll(".dp-day").forEach(el => {
    const iso = el.dataset.date;
    el.classList.toggle("is-sel", single && iso === lo);
    el.classList.toggle("is-range", !single && iso >= lo && iso <= hi);
    el.classList.toggle("is-range-a", !single && iso === lo);
    el.classList.toggle("is-range-b", !single && iso === hi);
  });
};
$sheet.addEventListener("pointerdown", e => {
  const day = e.target.closest(".dp-day");
  if (!day) return;
  rangeDrag = { a: day.dataset.date, b: day.dataset.date };
  paintRange(rangeDrag.a, rangeDrag.b);
});
document.addEventListener("pointermove", e => {
  if (!rangeDrag) return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest(".dp-day");
  if (!el || el.dataset.date === rangeDrag.b) return;
  rangeDrag.b = el.dataset.date;
  paintRange(rangeDrag.a, rangeDrag.b);
});
document.addEventListener("pointercancel", () => { rangeDrag = null; });
let lastTap = { iso: null, t: 0 }, tapTimer = null;
document.addEventListener("pointerup", () => {
  if (!rangeDrag) return;
  const { a, b } = rangeDrag;
  rangeDrag = null;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  syncDraft(); draft.noDate = false;
  if (draft.type === "task") { draft.date = lo; draft.dateEnd = null; draft.noDate = false; draft.panel = null; return renderSheet(true); } // Aufgaben: ein Tag, kein Zeitraum
  clearTimeout(tapTimer);
  const finish = () => { draft.panel = null; renderSheet(true); };
  if (lo !== hi) { draft.date = lo; draft.dateEnd = hi; lastTap = { iso: null, t: 0 }; return finish(); } // Ziehen: mehrere Tage
  const double = lastTap.iso === lo && Date.now() - lastTap.t < 350;
  draft.date = lo;
  if (double) { draft.dateEnd = lo; lastTap = { iso: null, t: 0 }; return finish(); } // Doppeltippen: ganztägig, ein Tag
  draft.dateEnd = null;
  lastTap = { iso: lo, t: Date.now() };
  tapTimer = setTimeout(finish, 320); // kurz warten, ob ein zweiter Tipp folgt
});
// Icon-Leiste (Handy, neben der Suche): weggescrollt läuft sie links weich aus (style.css, is-scrolled)
$sheet.addEventListener("scroll", e => { if (e.target.classList?.contains("sh-strip")) e.target.classList.toggle("is-scrolled", e.target.scrollLeft > 2); }, true);
// Griff nach unten ziehen schließt das Menü
let sheetDragY = null;
$sheet.addEventListener("pointerdown", e => { sheetDragY = e.target.closest(".sh-grab") ? e.clientY : null; });
document.addEventListener("pointerup", e => {
  if (sheetDragY == null) return;
  if (matchMedia("(min-width: 700px)").matches ? e.clientY - sheetDragY > 50 : sheetDragY - e.clientY > 50) dismissSheet(); // schmal hängt das Menü oben: nach oben wegwischen
  sheetDragY = null;
});
