// Dateien öffnen (transfer.js liest sie): Termine mit Vorschau zum Ankreuzen, dann als eigene Einträge in einen Kalender; Tasks und Sicherungen direkt, mit „Rückgängig“
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Wege hierher: Datei am Handy antippen oder teilen (FilePlugin.java), installierte Web-App (file_handlers in manifest.json), Datei aufs Fenster ziehen, Einstellungen › Konto.
import { ALLDAY_CAL, CAL_COLORS, calName, customCals, renameCalendar, writableCals } from "cals";
import { closeLayer, closeLayers, esc, eventsForWeek, EXTRA, isLong, isNight, isoDay, layerClosed, layerOpen, mins, mondayOf, OVERLAY, parseDay, restoreSnap, saveExtra, saveTasks, sheetIn, snap, TASKS } from "core";
import { tabs } from "dom";
import { LOCALE, T } from "i18n";
import { iconFor, iconHTML } from "icons";
import { icalEntries } from "ical";
import { LIST_PALETTE } from "panels";
import { searchWhen } from "search";
import { reduced, xSVG } from "sheet";
import { setSetting } from "store";
import { goTo, show } from "shell";
import { listName, saveLists, TASK_COLORS, TASK_LISTS } from "tasks";
import { eventsOf, readCsv, readFiles, readJson } from "transfer";
import { offerUndo, showNote } from "undo";

const $scrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $in = Object.assign(document.createElement("section"), { className: "sheet panel", hidden: true });
let rows = [], cal = "", open = false;
const checkSVG = `<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

// Einträge der Datei als Zeilen (im Selbsttest geprüft): [{ x, on, is: "new" | "have" | "old", like }]. have: gleiche Kennung oder gleicher Titel am selben Tag;
// like: anderer Termin zur selben Zeit (±15 Minuten), vermutlich derselbe unter anderem Namen. known: vorhandene Einträge (sonst aus dem Kalender)
export function previewRows(entries, today, known) {
  const ids = new Set(EXTRA.map(x => x.ics).filter(Boolean)), weeks = new Map(), norm = s => String(s).trim().toLowerCase();
  const at = date => {
    if (known) return known.filter(k => k.date === date);
    const mo = mondayOf(parseDay(date)), k = isoDay(mo);
    if (!weeks.has(k)) weeks.set(k, eventsForWeek(mo).filter(e => !e.task));
    return weeks.get(k).filter(e => isoDay(e.day) === date && !e.cont);
  };
  return entries.map(x => {
    const day = at(x.date), same = ids.has(x.ics) || day.some(e => norm(e.title) === norm(x.title));
    const like = same || x.allDay ? null : day.find(e => (e.long ? e.extra.start : e.start) && Math.abs(mins(e.long ? e.extra.start : e.start) - mins(x.start)) <= 15);
    const is = same ? "have" : (x.repeat ? !!x.until && x.until < today : (x.dateEnd || x.date) < today) ? "old" : "new";
    return { x, is, like: like?.title || "", on: is === "new" && !like };
  }).sort((a, b) => (a.x.date + (a.x.start || "")).localeCompare(b.x.date + (b.x.start || "")));
}
// Kalender-Vorschlag: gleichnamiger Kalender, Reisen bei Buchungen (CATEGORIES:TRAVEL), sonst Privat
function guessCal(events) {
  const cals = writableCals(), name = (events.name || "").toLowerCase();
  return cals.find(c => name && [c, calName(c)].some(n => n.toLowerCase() === name)) || (events.length && events.every(e => e.cats.includes("TRAVEL")) && cals.find(c => c === "Reisen")) || cals.find(c => c === "Privat") || cals[0];
}

// Offene Datei merken: Lädt sich die Seite kurz nach dem Start neu (Abgleich, neue Version), geht die Vorschau wieder auf
const keep = files => { try { files ? sessionStorage.setItem("ics-open", JSON.stringify(files)) : sessionStorage.removeItem("ics-open"); } catch {} };
export function openIcs(files) { // [{ name, text }]
  if (OVERLAY) return;
  const all = [], seen = new Set(); let name = "", events = 0, ok = false;
  for (const f of files) {
    const ev = eventsOf(f); if (!ev) { showNote(T("„{0}“ kann Hiutu nicht lesen.", esc(f.name))); continue; }
    events += ev.length; ok = true;
    if (!all.length) { cal = guessCal(ev); name = f.name; }
    icalEntries(ev, cal).entries.forEach(x => { if (!seen.has(x.ics)) { seen.add(x.ics); all.push(x); } });
  }
  if (!all.length) { if (ok) showNote(events ? T("Alle Termine der Datei sind über ein Jahr alt oder abgesagt.") : T("Die Datei enthält keine Termine.")); return; }
  closeLayers();
  rows = previewRows(all, isoDay(new Date()));
  document.body.append($scrim, $in); // über allem, was schon da ist
  open = true; $in.scrollTop = 0; $scrim.getAnimations().forEach(a => a.cancel()); $in.getAnimations().forEach(a => a.cancel());
  render(files.length === 1 ? name : T("{0} Dateien", files.length));
  $scrim.hidden = $in.hidden = false;
  layerOpen("icsin", close); keep(files);
  if (!reduced()) { $scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }); sheetIn($in); }
}
function close() {
  if (!open) return;
  open = false; layerClosed("icsin"); keep(null);
  const done = () => { if (!open) $scrim.hidden = $in.hidden = true; };
  reduced() ? done() : closeLayer($scrim, $in, done);
}
const dm = iso => parseDay(iso).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
const whenOf = x => x.allDay && x.dateEnd > x.date ? `${dm(x.date)} – ${dm(x.dateEnd)} · ${T("ganztägig")}` : searchWhen({ day: parseDay(x.date), occ: x.date, extra: x, repeat: x.repeat, allDay: !!x.allDay, long: isLong(x), night: isNight(x), start: x.start, end: x.end });
const rowHTML = (r, i) => `<li><button type="button" class="ii-row${r.on ? " is-done" : ""}" role="checkbox" aria-checked="${r.on}" data-i="${i}"><span class="a-check">${checkSVG}</span><span class="s-ico"></span>
  <span class="pn-txt"><b class="pn-title">${esc(r.x.title)}</b><small>${whenOf(r.x)}</small>${r.x.loc ? `<small>${esc(r.x.loc)}</small>` : ""}${r.like ? `<small class="ii-like">${T("Zur selben Zeit: {0}", esc(r.like))}</small>` : ""}</span></button></li>`;
function render(name) {
  const part = (is, title) => { const l = rows.map((r, i) => [r, i]).filter(([r]) => r.is === is); return l.length ? `${title ? `<p class="pn-sec">${title}</p>` : ""}<ul class="pn-list">${l.map(([r, i]) => rowHTML(r, i)).join("")}</ul>` : ""; };
  $in.innerHTML = `<div class="sh-grab"></div>
    <div class="pn-head"><b>${T("Termine importieren")}</b><button type="button" class="sh-x" aria-label="${T("Schließen")}">${xSVG}</button></div>
    <p class="pn-hint ii-file"><span>${esc(name)}</span>${rows.length > 1 ? `<button type="button" class="st-link" data-all></button>` : ""}</p>
    <div class="st-chips">${writableCals().map(c => `<button type="button" class="st-chip is-cal" data-chip="${esc(c)}" data-cal="${esc(c)}" style="--c:${CAL_COLORS[c]}">${esc(calName(c))}</button>`).join("")}</div>
    <div class="ii-list">${part("new", "")}${part("have", T("Schon im Kalender"))}${part("old", T("Vergangen"))}</div>
    <button type="button" class="sh-save" data-go></button>`;
  mark();
}
function mark() { // Häkchen, Kalender und Knopf nachführen, ohne die Liste neu zu bauen
  const n = rows.filter(r => r.on).length, go = $in.querySelector("[data-go]"), all = $in.querySelector("[data-all]");
  $in.querySelectorAll("[data-i]").forEach(b => { const on = rows[b.dataset.i].on; b.classList.toggle("is-done", on); b.setAttribute("aria-checked", on); const ico = b.querySelector(".s-ico"); ico.dataset.cal = cal; ico.style.setProperty("--c", CAL_COLORS[cal]); ico.innerHTML = iconHTML(iconFor({ title: rows[b.dataset.i].x.title, calendar: cal })); }); // Symbol wie im Kalender, folgt dem gewählten Kalender
  $in.querySelectorAll("[data-chip]").forEach(b => { b.classList.toggle("is-on", b.dataset.chip === cal); b.setAttribute("aria-pressed", b.dataset.chip === cal); });
  go.disabled = !n; go.textContent = !n ? T("Nichts ausgewählt") : n === 1 ? T("1 Termin eintragen") : T("{0} Termine eintragen", n);
  if (all) all.textContent = n === rows.length ? T("Keine auswählen") : T("Alle auswählen");
}
function take() {
  const pick = rows.filter(r => r.on).map(r => r.x); if (!pick.length) return;
  const before = snap(), today = isoDay(new Date());
  pick.forEach(x => { // Kalender nur mit ganztägigen Einträgen (Geburtstage): Uhrzeiten entfallen
    const e = { ...x, calendar: cal };
    if (cal === ALLDAY_CAL && !e.allDay) { e.allDay = true; e.dateEnd = e.dateEnd || e.date; delete e.start; delete e.end; }
    EXTRA.push(e);
  });
  saveExtra(); close(); closeLayers();
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  goTo("week", parseDay((pick.find(x => x.date >= today) || pick[pick.length - 1]).date)); // zum ersten neuen Termin
  offerUndo(pick.length === 1 ? T("Termin eingetragen") : T("{0} Termine eingetragen", pick.length), before);
}
const redraw = () => show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
// Eintragen mit Rückgängig, das auch dabei angelegte Listen wieder entfernt
function commit(msg, before, lists) {
  saveExtra(); saveTasks(); if (TASK_LISTS.length !== lists.length) saveLists();
  const after = snap(); closeLayers(); redraw();
  offerUndo(msg, () => { restoreSnap(before, after); if (TASK_LISTS.length !== lists.length) { TASK_LISTS.splice(0, TASK_LISTS.length, ...lists); saveLists(); } redraw(); });
}
const addList = (name, color) => { TASK_COLORS[name] = color || LIST_PALETTE[TASK_LISTS.length % LIST_PALETTE.length]; TASK_LISTS.push(name); return name; };
// Offene Tasks aus einer Datei: Liste nach Namen (fehlt sie, wird sie angelegt), was schon offen dasteht, kommt nicht doppelt
export function takeTasks(list) {
  const norm = s => String(s).trim().toLowerCase(), key = t => [norm(t.title), t.due || ""].join("|"), have = new Set(TASKS.filter(t => !t.done).map(key)), before = snap(), lists = [...TASK_LISTS];
  const add = list.filter(t => !t.done && !have.has(key(t)) && have.add(key(t)));
  if (!add.length) return showNote(T("Nichts Neues: Alle offenen Tasks der Datei sind schon da."));
  TASKS.unshift(...add.map(t => { const n = t.list.trim(), l = !n ? TASK_LISTS[0] : TASK_LISTS.find(x => norm(x) === norm(n) || norm(listName(x)) === norm(n)) || addList(n); return { ...t, list: l, done: false, planned: !!t.time }; }));
  commit(add.length === 1 ? T("1 Task importiert") : T("{0} Tasks importiert", add.length), before, lists);
}
// Sicherung („Alles“): Termine und Tasks, die hier fehlen, samt ihren Listen und Kalendern; Vorhandenes und Einstellungen bleiben
export function takeBackup(d) {
  const L = k => { try { const v = JSON.parse(d[k]); return Array.isArray(v) ? v.filter(x => x && x.id != null) : []; } catch { return []; } }, miss = (l, cur) => { const ids = new Set(cur.map(x => String(x.id))); return l.filter(x => !ids.has(String(x.id))); };
  const e = miss(L("extra-entries"), EXTRA), t = miss(L("tasks-v2"), TASKS), before = snap(), lists = [...TASK_LISTS];
  if (!e.length && !t.length) return showNote(T("Nichts Neues: Alles aus der Sicherung ist schon da."));
  let set = {}; try { set = JSON.parse(d["settings-v1"]) || {}; } catch {}
  let saved = []; try { saved = JSON.parse(d["task-lists"]) || []; } catch {}
  [...new Set(t.map(x => x.list).filter(Boolean))].filter(n => !TASK_LISTS.includes(n)).forEach(n => addList(n, saved.find(x => x.name === n)?.color));
  [...new Set(e.map(x => x.calendar))].filter(c => !(c in CAL_COLORS) && set.customCals?.[c]).forEach(c => { setSetting("customCals", { ...customCals(), [c]: set.customCals[c] }); CAL_COLORS[c] = set.customCals[c]; if (set.calNames?.[c]) renameCalendar(c, set.calNames[c]); });
  EXTRA.push(...e.map(x => x.calendar in CAL_COLORS || x.reminder ? x : { ...x, calendar: "Privat" })); TASKS.push(...t);
  commit(T("{0} Termine und {1} Tasks zurückgeholt", e.length, t.length), before, lists);
}
$scrim.addEventListener("click", close);
$in.addEventListener("click", e => {
  const r = e.target.closest("[data-i]"), c = e.target.closest("[data-chip]");
  if (e.target.closest(".sh-x")) return close();
  if (e.target.closest("[data-go]")) return take();
  if (e.target.closest("[data-all]")) { const on = rows.some(x => !x.on); rows.forEach(x => { x.on = on; }); return mark(); }
  if (r) { rows[r.dataset.i].on = !rows[r.dataset.i].on; return mark(); }
  if (c) { cal = c.dataset.chip; mark(); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && open) { e.stopPropagation(); close(); } }, true);
let dragY = null; // Griff nach unten ziehen schließt
$in.addEventListener("pointerdown", e => { dragY = e.target.closest(".sh-grab") ? e.clientY : null; });
document.addEventListener("pointerup", e => { if (dragY != null && e.clientY - dragY > 50) close(); dragY = null; });

export async function openIcsFiles(list) { // File-Objekte (Auswahl, Ziehen, installierte Web-App)
  const files = [], tasks = [];
  for (const f of list) {
    try {
      for (const x of await readFiles([f])) {
        const got = /\.json$/i.test(x.name) ? readJson(x.text) : /\.csv$/i.test(x.name) ? readCsv(x.text, x.name) : null;
        if (got?.backup) return takeBackup(got.backup);
        if (got?.tasks) tasks.push(...got.tasks); else files.push(x);
      }
    } catch { showNote(T("„{0}“ konnte nicht gelesen werden.", esc(f.name))); }
  }
  if (tasks.length) takeTasks(tasks); else if (!files.length && list.length) showNote(T("Die Datei enthält keine Termine und keine Tasks."));
  if (files.length) openIcs(files);
}
if (!OVERLAY) {
  let again = null; try { again = JSON.parse(sessionStorage.getItem("ics-open")); } catch {}
  if (again?.length) setTimeout(() => { if (!open) openIcs(again); }, 0); // erst, wenn alle Module geladen sind
  window.Capacitor?.Plugins?.IcsFile?.addListener?.("files", ({ files, error }) => { if (error) showNote(T("Die Datei konnte nicht gelesen werden.")); if (files?.length) openIcs(files); });
  window.launchQueue?.setConsumer?.(async p => { if (p.files?.length) openIcsFiles(await Promise.all(p.files.map(h => h.getFile()))); });
  const isFile = e => [...(e.dataTransfer?.types || [])].includes("Files");
  addEventListener("dragover", e => { if (isFile(e)) e.preventDefault(); });
  addEventListener("drop", e => { if (!isFile(e)) return; e.preventDefault(); openIcsFiles([...e.dataTransfer.files]); });
}
