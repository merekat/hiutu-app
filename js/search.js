// Suche
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { calName, CAL_COLORS } from "cals";
import {
  addDays,
  esc,
  eventsForWeek,
  EXTRA,
  fmtDay,
  fmtShort,
  isoDay,
  layerClosed,
  layerOpen,
  mondayOf,
  parseDay,
  TASKS,
  longText
} from "core";
import { detailOpen, openDetail } from "detail";
import { iconFor, iconHTML, norm } from "icons";
import { closeMonth } from "month";
import { openSettings, settingsButtonHTML, settingsPages } from "settings";
import { openTaskSheet, reduced, repeatText, sheetOpen } from "sheet";
import { closeTray, show } from "shell";
import { LOCALE, T } from "i18n";
import { DATA_V } from "store";
import { listName, listOf } from "tasks";
import { isPast, setWeekOffset } from "views";
// Einstellungen in der Suche: Der Knopf zur Übersicht erscheint, solange nichts eingegeben ist oder die Eingabe zu einem allgemeinen Begriff passt.
// Unterseiten erscheinen als eigene Treffer: über Titel und Begriffe (PAGE_KW) ganz oben, über eine einzelne Option („Wochenanfang“) unter den Terminen
const kws = s => s.split(" ").map(norm);
const SETTINGS_KW = kws("einstellungen eigenschaften settings optionen konfiguration konfigurieren hilfe präferenzen preferences setup personalisieren anpassen profil help personalise personalize customise customize profile options");
const PAGE_KW = Object.fromEntries(Object.entries({
  general: "sprache language", colors: "farbschema farben farbe theme design aussehen dunkel hell appearance dark light colours colors",
  cals: "kalender listen calendars lists", templates: "vorlagen templates symbole icons emoji zuordnung symbols mapping",
  auto: "automatismen automatisch automatik automations automatic", links: "integrationen integrations verbinden verknüpfen apps dienste abo ical connect services", widgets: "widgets startbildschirm homescreen",
  notify: "benachrichtigungen meldungen notifications", keys: "tastenkürzel tastaturkürzel tastatur kürzel shortcuts keybindings keyboard", sync: "konto account sicherung backup import abgleich synchronisieren anmelden login"
}).map(([k, v]) => [k, kws(v)]));
const inWords = (n, list) => list.some(k => k.startsWith(n) || (n.length >= 3 && k.includes(n)));
const settingsMatch = words => words.every(w => inWords(norm(w), SETTINGS_KW));
let pages = null; // beim ersten Tippen je Suche gelesen
function settingsHits(words) {
  const ns = words.map(norm);
  if (!ns.length || ns.some(n => n.length < 2) || ns.every(n => n.length < 3)) return { top: [], more: [] };
  const split = t => norm(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean), top = [], more = [];
  pages ??= settingsPages();
  pages.forEach(p => {
    if (ns.every(n => inWords(n, [...split(p.title), ...(PAGE_KW[p.page] || [])]))) top.push(p);
    else { const o = p.opts.find(o => { const w = split(o); return ns.every(n => w.some(x => x.startsWith(n))); }); if (o) more.push({ ...p, title: o, sub: p.title }); else if (ns.every(n => split(p.sub).some(x => x.startsWith(n)))) more.push(p); }
  });
  return { top, more };
}
const pageRow = (p, words) => `<li><button type="button" class="s-hit" data-page="${p.page}"><i class="st-ico">${p.icon}</i><span class="s-txt"><b class="s-title">${hl(p.title, words)}</b><span class="s-when">${T("Einstellungen")} · ${esc(p.sub)}</span></span></button></li>`;
// ---------- Suche ----------
// Textfeld über der ganzen Ansicht; Treffer erscheinen schon beim Tippen: Titel groß, Datum und Uhrzeit klein darunter
export let searchOpen = false, searchIndex = null, searchRefs = [];
export const resetSearchIndex = () => { searchIndex = null; };
// Der Index (53 Wochen Termine) bleibt zwischen den Suchen erhalten und wird nur neu gebaut, wenn sich Daten geändert haben (DATA_V) oder ein neuer Tag begonnen hat
let indexKey = "";
const $search = document.createElement("section");
$search.className = "search"; $search.hidden = true;
$search.innerHTML = `<div class="search-top">
  <div class="search-box">
    <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
    <input id="search-in" type="search" placeholder="${T("Suchen")}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
  </div>
  <button type="button" class="sh-x search-x" aria-label="${T("Suche schließen")}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
</div><div class="search-list"></div>`;
document.body.append($search);
const $sIn = $search.querySelector("#search-in"), $sList = $search.querySelector(".search-list");
// Alle Termine -12 bis +40 Wochen um heute, mehrtägige nur einmal
export function buildSearchIndex() {
  const seen = new Set(), out = [], m0 = mondayOf(new Date()), t0 = new Date(new Date().setHours(0, 0, 0, 0));
  const entry = e => ({ e, title: e.title.toLowerCase(), words: [calName(e.calendar), e.loc, e.extra?.note].filter(Boolean).join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) });
  // Wiederkehrender Termin: ein Treffer je Serie, das nächste kommende Vorkommen; liegt keins mehr vorn, das letzte. Einzeln herausgelöste Vorkommen sind eigene Einträge und bleiben eigene Treffer
  const series = new Map();
  for (let w = -12; w <= 40; w++) eventsForWeek(addDays(m0, w * 7)).forEach(e => {
    if (e.extra && e.repeat) {
      if (e.cont) return; // zweite Hälfte über Mitternacht
      const cur = series.get(e.extra), fut = e.day >= t0;
      if (!cur?.fut) series.set(e.extra, { e, fut }); // Wochen laufen aufsteigend: Vergangenes überschreibt sich bis zum ersten künftigen, das bleibt
      return;
    }
    // Wiederkehrende Aufgabe: nur das nächste Vorkommen (das erste, die Wochen laufen aufsteigend; eine offene Aufgabe hat keine Vorkommen vor ihrer Fälligkeit). Termine: jedes Vorkommen
    const k = e.task ? e.task : e.extra && !e.ro ? `${EXTRA.indexOf(e.extra)}|${e.occ}` : `${e.title}|${e.occ || isoDay(e.day)}|${e.start}`;
    if (seen.has(k)) return;
    seen.add(k);
    // Titel: Teilstring irgendwo; Kalender und Ort: nur am Wortanfang (sonst trifft "u" jede "Erinnerung")
    out.push(entry(e));
  });
  series.forEach(({ e }) => out.push(entry(e)));
  // Offene Aufgaben ohne Uhrzeit (oder außerhalb der Wochen oben) stehen in keiner Woche: eigene Treffer (Liste und Notiz zählen als Wörter); mit Fälligkeit zeigen sie ihren Tag, sonst "Ohne Termin"
  TASKS.filter(t => !t.done && (!t.time || !seen.has(t))).forEach(t => out.push({
    e: { title: t.title, calendar: "Tasks", reminder: true, task: t, taskOnly: true, icon: t.icon, day: t.due ? parseDay(t.due) : null, start: "", end: "", allDay: false },
    title: t.title.toLowerCase(), words: [listOf(t), t.note].filter(Boolean).join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) }));
  return out;
}
// „wichtig“ (ab vier Buchstaben, in jeder Sprache) findet alle offenen wichtigen Tasks
const IMP_WORDS = ["wichtig", "wichtige", "wichtigen", "wichtiger", "important", "חשוב", "חשובה", "חשובות", "חשובים"];
const impWord = w => w.length >= 4 && IMP_WORDS.some(k => k.startsWith(w));
export const searchHit = (x, words) => words.every(w => x.title.includes(w) || x.words.some(t => t.startsWith(w)) || (x.e.task?.important && !x.e.task.done && impWord(w)));
const hl = (text, words) => { // Treffer im Titel hervorheben
  let s = esc(text);
  words.forEach(w => { s = s.replace(new RegExp(`(${esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?![^<]*>)`, "gi"), "<mark>$1</mark>"); });
  return s;
};
export function searchWhen(e) {
  if (e.taskOnly) return e.day ? `${fmtDay(e.day)}, ${fmtShort(e.day)} · ${listName(listOf(e.task))}` : `${T("Ohne Termin")} · ${listName(listOf(e.task))}`;
  const d = e.day.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short", year: e.day.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).replace(".,", ",");
  if (e.long) return longText(e) + (e.repeat ? ` · ${repeatText(e.repeat)}` : "");
  const t = e.allDay ? T("ganztägig") : e.reminder || e.start === e.end ? e.start : `${e.start}–${e.end}`;
  return `${d} · ${t}${e.extra && e.repeat ? ` · ${repeatText(e.repeat)}` : ""}`; // Serie: ein Treffer, die Wiederholung dazu
}
export function renderSearch() {
  const words = $sIn.value.toLowerCase().split(/\s+/).filter(Boolean);
  const set = settingsHits(words), list = a => `<ul>${a.map(p => pageRow(p, words)).join("")}</ul>`;
  const sBtn = (settingsMatch(words) ? settingsButtonHTML : "") + (set.top.length ? list(set.top) : ""), sMore = set.more.length ? `<p class="search-sep">${T("Einstellungen")}</p>${list(set.more)}` : "";
  if (!words.length) { $sList.innerHTML = `${sBtn}<p class="search-hint">${T("Titel, Kalender, Ort oder Tasks eingeben")}</p>`; return; }
  const key = DATA_V + "|" + isoDay(new Date());
  if (!searchIndex || key !== indexKey) { searchIndex = buildSearchIndex(); indexKey = key; }
  const today = isoDay(new Date());
  const hits = searchIndex.filter(x => searchHit(x, words)).map(x => x.e);
  const dated = hits.filter(e => e.day), undated = hits.filter(e => !e.day); // Aufgaben ohne Datum separat
  const upcoming = dated.filter(e => isoDay(e.day) >= today), past = dated.filter(e => isoDay(e.day) < today).reverse(); // Künftiges aufsteigend, Vergangenes zuletzt-zuerst
  if (!hits.length) { $sList.innerHTML = sBtn + sMore || `<p class="search-hint">${T("Keine Treffer")}</p>`; return; }
  searchRefs = [];
  const row = (e, isPast) => `<li><button type="button" class="s-hit${isPast ? " is-past" : ""}${e.status === "planned" ? " is-planned" : ""}" data-ev="${searchRefs.push(e) - 1}" data-cal="${e.calendar}" style="--c:${CAL_COLORS[e.calendar] || "#ccc"}">
    <span class="s-ico${e.task?.important ? " is-imp" : ""}" data-cal="${e.calendar}">${iconHTML(iconFor(e))}</span>
    <span class="s-txt"><b class="s-title">${hl(e.title, words)}</b><span class="s-when">${esc(searchWhen(e))}</span></span></button></li>`;
  const cap = a => words.some(impWord) ? a : a.slice(0, 40);
  $sList.innerHTML = sBtn + `<ul>${cap(upcoming).map(e => row(e, false)).join("")}</ul>`
    + (undated.length ? `<p class="search-sep">${T("Ohne Termin")}</p><ul>${cap(undated).map(e => row(e, false)).join("")}</ul>` : "")
    + (past.length ? `<p class="search-sep">${T("Früher")}</p><ul>${cap(past).map(e => row(e, true)).join("")}</ul>` : "") + sMore;
}
export function openSearch() {
  if (searchOpen || sheetOpen || detailOpen) return;
  closeTray(); closeMonth(true);
  searchOpen = true;
  $search.hidden = false;
  pages = null; $sIn.value = ""; renderSearch();
  layerOpen("search", () => closeSearch());
  if (!reduced()) $search.animate([{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
  $sIn.focus();
}
function closeSearch() {
  if (!searchOpen) return;
  searchOpen = false;
  layerClosed("search");
  $sIn.blur();
  const done = () => { if (!searchOpen) $search.hidden = true; };
  if (reduced()) return done();
  $search.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = done;
}
// Escape schließt die Suche auch ohne Fokus im Feld, aber nur wenn kein Detail/Sheet darüber offen war (das schließt zuerst)
let searchEsc = false;
document.addEventListener("keydown", e => { if (e.key === "Escape") searchEsc = searchOpen && !detailOpen && !sheetOpen; }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && searchEsc) { searchEsc = false; closeSearch(); } });
document.getElementById("bar-search").addEventListener("click", openSearch);
$search.querySelector(".search-x").addEventListener("click", closeSearch);
$sIn.addEventListener("input", renderSearch);
$sIn.addEventListener("keydown", e => {
  e.stopPropagation();
  if (e.key === "Escape") closeSearch();
  if (e.key === "Enter" && !e.isComposing && $sIn.value.trim()) { e.preventDefault(); $sList.querySelector(".search-settings, .s-hit")?.click(); } // Enter öffnet das oberste Ergebnis
}); // Pfeiltasten sollen nur den Cursor bewegen, nicht die Seite wechseln
// Tipp auf eine freie Stelle (neben oder unter den Treffern, nicht ins Feld, auf einen Treffer oder einen Knopf): Suche schließen
$search.addEventListener("click", e => { if (searchOpen && !detailOpen && !e.target.closest(".search-box, .s-hit, button, a, input, .search-sep")) closeSearch(); });
$sList.addEventListener("click", e => {
  if (e.target.closest(".search-settings")) { closeSearch(); openSettings(); return; }
  const b = e.target.closest(".s-hit");
  if (b?.dataset.page) { closeSearch(); openSettings(false, b.dataset.page); return; }
  if (b) {
    $sIn.blur();
    const e = searchRefs[Number(b.dataset.ev)];
    closeSearch();
    if (e.day) { setWeekOffset(Math.round((mondayOf(e.day) - mondayOf(new Date())) / (7 * 864e5))); show("week", 0, true); } // dahinter der Plan mit der Woche des Treffers
    if (e.taskOnly) openTaskSheet(e.task); // Aufgabe ohne Uhrzeit: gleich das Aufgaben-Menü
    else openDetail(e);
  }
});
