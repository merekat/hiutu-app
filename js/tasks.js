// Seite 3: Tasks (Listen-Boxen, Wichtig, ausgeblendete Aufgaben, Abhaken)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import {
  addDays,
  countsList,
  esc,
  isoDay,
  parseDay,
  repeatHits,
  saveExtra,
  saveTasks,
  setTasks,
  snap,
  startOfDay,
  TASKS
} from "core";
import { detailOpen } from "detail";
import { LANG, T } from "i18n";
import { $view } from "dom";
import { monthOpen } from "month";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { newTaskSheet, reduced, sheetOpen } from "sheet";
import { show, taskOf } from "shell";
import { bumpData, getSetting, onStoreReload, readStore, saveLocal } from "store";
import { subCount } from "subtasks";
import { offerUndo } from "undo";
// ---------- Seite 3: Tasks (To-Do-Liste) ----------
// Listen wie in Google Tasks; "Wichtig" ist eine Metaliste (alle mit Stern markierten Aufgaben, listenübergreifend)
// Listen und ihre Farben (unter "Listen verwalten" änderbar, gespeichert in "task-lists"); die erste Liste ist der Standard
export const TASK_LISTS = ["Alltag", "Arbeit", "Sport", "Finanzen", "Shopping", "Geschenke"];
export const TASK_COLORS = { Alltag: "#4fb3bb", Arbeit: "#8d93a3", Sport: "#4471c4", Finanzen: "#e5b30e", Shopping: "#1fb0b4", Geschenke: "#f0803c" };
const loadLists = () => { // gespeicherte Listen übernehmen (beim Start und wenn ein anderer Tab oder das Konto sie geändert hat); dieselben Objekte bleiben
  try {
    const saved = JSON.parse(readStore("task-lists"));
    if (Array.isArray(saved) && saved.length) { TASK_LISTS.splice(0, TASK_LISTS.length, ...saved.map(x => x.name)); saved.forEach(x => { TASK_COLORS[x.name] = x.color; }); bumpData(); }
  } catch {}
};
loadLists(); onStoreReload("task-lists", loadLists);
export const saveLists = () => { bumpData(); try { saveLocal("task-lists", JSON.stringify(TASK_LISTS.map(n => ({ name: n, color: TASK_COLORS[n] })))); } catch {} };
export const META_LIST = "Wichtig";
// Reihenfolge der Vorschläge (Agenda: Tasks einfügen, Plan: Ablage): wichtige zuerst, dann Alltag, dann die übrigen Listen, Shopping zuletzt; innerhalb davon oft verschobene zuerst, dann nach Listenreihenfolge
const LIST_PULL = { Alltag: 0, Shopping: 2 };
export const bySuggest = (a, b) => !!b.important - !!a.important || (LIST_PULL[listOf(a)] ?? 1) - (LIST_PULL[listOf(b)] ?? 1) || (b.carried || 0) - (a.carried || 0) || TASK_LISTS.indexOf(listOf(a)) - TASK_LISTS.indexOf(listOf(b));
// Anzeigename einer Liste: Listen heißen nach ihrem Namen (zugleich Schlüssel). Die mitgelieferten deutschen Namen erscheinen im Englischen übersetzt, solange niemand sie umbenannt hat
const LIST_NAMES = {
  en: { Alltag: "Everyday", Arbeit: "Work", Sport: "Sport", Finanzen: "Finances", Shopping: "Shopping", Geschenke: "Gifts" },
  he: { Alltag: "יומיום", Arbeit: "עבודה", Sport: "ספורט", Finanzen: "כספים", Shopping: "קניות", Geschenke: "מתנות" },
};
export const listName = n => LIST_NAMES[LANG]?.[n] || n;
export const listNameIn = (n, lang) => LIST_NAMES[lang]?.[n] || n;
export const listOf = t => TASK_LISTS.includes(t.list) ? t.list : TASK_LISTS[0];
export const checkSVG = `<svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.7 3.7 7.3-8"/></svg>`;
export const starSVG = `<svg viewBox="0 0 24 24"><path d="M12 4.2l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.7-4.8 2.7 1-5.4-4-3.8 5.4-.7z"/></svg>`;
// Subtasks in der Zeile: „2/5“ (detail.js tauscht sie beim Abhaken aus)
export const subBadge = t => { const n = subCount(t); return n ? `<span class="sub-n" aria-label="${T("{0} von {1} Subtasks erledigt", ...n)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l1.5 1.5L8 6M4 16l1.5 1.5L8 15M12 7.5h8M12 16.5h8"/></svg>${n.join("/")}</span>` : ""; };
// Fälligkeit: gelber Punkt = heute, roter Punkt = überfällig (hinter dem Titel); ↻ = wiederkehrend
const boxRow = t => `<li class="task imp-row${t.done ? " is-done" : ""}${t.inCal === false ? " is-nocal" : ""}" data-id="${t.id}"${t.remIdx != null ? ` data-rem="${t.remIdx}"` : ""} data-list="${listOf(t)}"><button type="button" class="task-star${t.important && t.inCal !== false ? " is-on" : ""}${t.inCal === false ? " is-locked" : ""}"${t.inCal === false ? " disabled tabindex=\"-1\"" : ""} aria-label="${t.important ? T("Nicht mehr wichtig") : T("Wichtig")}" aria-pressed="${!!t.important && t.inCal !== false}">${starSVG}</button><span class="task-title">${esc(t.title)}${t.repeat ? `<i class="rep" aria-label="${T("wiederkehrend")}">↻</i>` : ""}</span>${subBadge(t)}<button type="button" class="task-check" aria-label="${t.done ? T("Wieder öffnen") : T("Erledigt")}">${checkSVG}</button></li>`;
export const boxState = () => { try { return JSON.parse(localStorage.getItem("box-open")) || {}; } catch { return {}; } };
// Genau eine Liste aufklappen (Tipp auf den Namen im Tasks-Widget); erst nach dem Wechsel zu Tasks, der klappt „Wichtig“ auf (show); danach neu zeichnen
export function openBox(key) {
  if (![META_LIST, ...TASK_LISTS].includes(key)) return;
  const st = Object.fromEntries([META_LIST, ...TASK_LISTS].map(k => [k, k === key]));
  try { localStorage.setItem("box-open", JSON.stringify({ ...boxState(), ...st, [key + ":hidden"]: false })); } catch {}
}
// Hinter einer Linie mit Augen-Symbol (klappen erst auf Tipp auf): im Kalender ausgeblendete Aufgaben („Versteckt“) und solche, die nur im Kalender erscheinen sollen („Nur Kalender“, noList)
export const listHidden = t => t.inCal === false || !!t.noList;
const eyeOffSVG = `<svg viewBox="0 0 24 24"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/><path class="eye-x" pathLength="1" d="M4.5 4.5l15 15"/></svg>`; // aufgeklappt verschwindet der Strich (style.css .eye-x): offenes Auge
const hidCount = (key, n) => countsList(key) ? `<small>${n}</small>` : ""; // Zahl am Augen-Symbol, wie die Anzahl der Liste abschaltbar
function taskListHTML(key, tasks, state) {
  const vis = tasks.filter(t => !listHidden(t)), hid = tasks.filter(listHidden);
  const open = !!state[key + ":hidden"];
  return `${vis.length ? `<ul class="task-list">${vis.map(boxRow).join("")}</ul>` : ""}
    ${hid.length ? `<div class="nocal${open ? " is-open" : ""}" data-nocal="${key}">
      <div class="nocal-sep"><span></span><button type="button" class="nocal-btn" aria-expanded="${open}" aria-label="${T("Versteckte Aufgaben")}">${eyeOffSVG}${hidCount(key, hid.length)}</button><span></span></div>
      <div class="nocal-body"><div><ul class="task-list">${hid.map(boxRow).join("")}</ul></div></div>
    </div>` : ""}`;
}
// Eine einklappbare Box (Wichtig bzw. je Liste); Wichtig ist standardmäßig offen, die Listen zu
function taskBox(key, icon, tasks, count, state) {
  const open = key in state ? !!state[key] : key === META_LIST;
  const hid = tasks.filter(listHidden).length, hidOpen = !!state[key + ":hidden"];
  return `<section class="task-card imp-box${open ? " is-open" : ""}" data-box="${key}">
    <button type="button" class="imp-head" aria-expanded="${open}">${icon}<span class="imp-label">${key === META_LIST ? T(key) : esc(listName(key))}${count && countsList(key) ? `<small>${count}</small>` : ""}</span><svg class="imp-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
    ${hid ? `<button type="button" class="nocal-head" aria-expanded="${hidOpen}" aria-label="${T("Versteckte Aufgaben")}">${eyeOffSVG}${hidCount(key, hid)}</button>` : ""}<!-- kleine Displays: Schalter für die ausgeblendeten Aufgaben im Kopf statt eigener Trennzeile -->
    <div class="imp-body"><div><button type="button" class="imp-add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${T("Neue Aufgabe")}</button>${tasks.length ? taskListHTML(key, tasks, state) : `<p class="imp-empty">${T("Keine Aufgaben.")}</p>`}</div></div><!-- Eingabe für neue Aufgaben oben, über der Liste -->
  </section>`;
}
// Reihenfolge in den Boxen: Gruppen wichtig, übrige, versteckte wichtige, versteckte übrige (rankOf); innerhalb einer Gruppe die eigene Reihenfolge (pos, per Ziehen, task-gestures.js).
// Ohne pos (neu oder nie verschoben) oben in der Gruppe, untereinander wie in TASKS (neue werden vorn eingefügt). Die Box „Wichtig“ nutzt dieselbe Reihenfolge
export const rankOf = t => (listHidden(t) ? 2 : 0) + (t.important ? 0 : 1);
const posOf = t => t.pos ?? -1e15;
export const byOrder = (a, b) => rankOf(a) - rankOf(b) || posOf(a) - posOf(b);
// t an Stelle idx der Gruppe setzen (group: die Gruppe in Anzeige-Reihenfolge, ohne t). Nur t bekommt eine neue pos zwischen den Nachbarn;
// fehlt einem Nachbarn der Gruppe noch eine pos, bekommt die ganze Gruppe einmal Abstände von 1024 in ihrer jetzigen Reihenfolge
export function placeTask(t, group, idx) {
  if (group.some(x => x.pos == null)) group.forEach((x, i) => { x.pos = (i + 1) * 1024; });
  const prev = group[idx - 1], next = group[idx];
  t.pos = prev && next ? (prev.pos + next.pos) / 2 : prev ? prev.pos + 1024 : next ? next.pos - 1024 : 0;
}
export function tasksHTML() {
  const all = TASKS.filter(t => !t.done), state = boxState(); // Erledigtes wird nirgends gezeigt
  const imp = all.filter(t => t.important && t.inCal !== false && !t.done).sort(byOrder); // im Kalender ausgeblendete Aufgaben können nicht wichtig sein; „Nur Kalender“ steht auch hier hinter dem Augen-Symbol
  const boxes = [taskBox(META_LIST, `<svg class="imp-star" viewBox="0 0 24 24"><path d="M12 4.2l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.7-4.8 2.7 1-5.4-4-3.8 5.4-.7z"/></svg>`, imp, imp.length, state)];
  TASK_LISTS.forEach(l => {
    const mine = all.filter(t => listOf(t) === l).sort(byOrder);
    boxes.push(taskBox(l, `<i class="imp-dot" style="--c:${TASK_COLORS[l]}"></i>`, mine, mine.filter(t => !listHidden(t)).length, state)); // Zähler: nur die sichtbaren
  });
  return `<div class="tasks">
    ${boxes.join("")}
  </div>`;
}
// Wiederkehrende Aufgaben: Abhaken setzt die Fälligkeit auf den nächsten Termin nach heute (bzw. nach dem abgehakten Vorkommen); die Aufgabe bleibt in der Liste.
// Monatlich/jährlich und eigene Regeln: nächster Tag, auf den die Regel trifft (wie im Kalender: ein 31. überspringt kürzere Monate, der 29.2. die Jahre ohne;
// so bleibt der Tag im Monat erhalten, statt über den 3. des Folgemonats dauerhaft zu verrutschen)
const stepDay = (d, repeat) => {
  if (repeat === "daily") return addDays(d, 1);
  if (repeat === "weekly") return addDays(d, 7);
  let s = addDays(d, 1);
  for (let k = 0; k < 4000 && !repeatHits(repeat, d, s); k++) s = addDays(s, 1);
  return s;
};
// Auftrag aus einer Benachrichtigung (TaskActionReceiver.java): { task, occ, act: "done" | "move" | "reopen" | "star" | "unstar" | "add" }; occ "" = Task ohne Datum (Tasks-Widget). Gilt nur, wenn der Task an diesem Tag noch offen ist
// (sonst schon erledigt oder anders verschoben). Verschieben: auf den nächsten Tag, gleiche Uhrzeit (nur bei einmaligen Tasks). Liefert true bei einer Änderung.
export function applyTaskAction(a) {
  if (a?.act === "tomorrow" && a.occ) { // Abendrückblick „Morgen erledigen“: offene einmalige Tasks dieses Tages rücken auf morgen (Uhrzeit bleibt); wiederkehrende bleiben in ihrem Rhythmus
    const next = isoDay(addDays(parseDay(a.occ), 1)), list = TASKS.filter(t => !t.done && !t.repeat && t.due === a.occ);
    list.forEach(t => { t.due = next; });
    return list.length > 0;
  }
  const t = TASKS.find(x => x.id === a?.task);
  if (a?.act === "add") { // im Tasks-Widget angelegt (AddActivity.java); wie startAdd: „Wichtig“ ist nur eine Sicht
    if (t || !a.task || !a.title?.trim()) return false;
    TASKS.unshift({ id: a.task, title: a.title.trim(), done: false, planned: false, list: TASK_LISTS.includes(a.list) ? a.list : TASK_LISTS[0], important: a.list === META_LIST || undefined });
    return true;
  }
  if (a?.act === "star" || a?.act === "unstar") {
    const on = a.act === "star";
    if (!t || t.done || t.inCal === false || !!t.important === on) return false;
    t.important = on;
    return true;
  }
  if (a?.act === "reopen" && t && a.occ != null) { // im Widget wieder geöffnet (zweiter Tipp auf den Kreis): macht genau das „Erledigt“ von eben rückgängig
    if (t.repeat) { if (t.due !== nextDue(t, a.occ)) return false; t.due = a.occ || undefined; return true; }
    if (!t.done) return false;
    t.done = false;
    return true;
  }
  if (!t || t.done || a.occ == null) return false;
  if (t.repeat) {
    if (a.act !== "done" || (t.due || "") > a.occ) return false;
    t.due = nextDue(t, a.occ);
  } else {
    // Nach Mitternacht kann rolloverTasks den Task schon auf heute gezogen haben, bevor der Auftrag ankommt (Warteschlange, Firestore): „Erledigt“ gilt dann trotzdem
    const rolled = a.act === "done" && a.occ && a.occ < t.due && t.due === isoDay(new Date()) && t.carried > 0;
    if ((t.due || "") !== a.occ && !rolled) return false;
    if (a.act === "done") t.done = true;
    else if (a.act === "move" && a.occ) t.due = isoDay(addDays(parseDay(a.occ), 1));
    else return false;
  }
  return true;
}
export function nextDue(t, from) {
  let d = stepDay(parseDay(from || t.due || isoDay(new Date())), t.repeat);
  const today = startOfDay(new Date());
  while (d <= today) d = stepDay(d, t.repeat);
  return isoDay(d);
}
// Nach Mitternacht (beim Start und beim Tageswechsel, solange die App offen ist), nur für nicht erledigte Aufgaben mit vergangenem Datum:
//  - wiederkehrend: springt auf das nächste reguläre Vorkommen ab heute (Uhrzeit bleibt); im Kalender ausgeblendete gelten damit als abgehakt
//  - im Kalender ausgeblendet: wird abgehakt
//  - mit Datum und Uhrzeit: Uhrzeit fällt weg, Datum wird heute
//  - nur mit Datum: Datum wird heute
// Verschobene Aufgaben zählen mit, wie viele Tage sie schon nachrücken (carried, für "Altlasten"). Liefert true, wenn sich etwas geändert hat.
function rollTask(t, today) {
  if (t.done || !t.due || t.due >= today) return false;
  if (t.repeat) {
    let d = parseDay(t.due);
    while (isoDay(d) < today) d = stepDay(d, t.repeat);
    t.due = isoDay(d);
    return true;
  }
  if (t.inCal === false) { t.done = true; return true; }
  t.carried = (t.carried || 0) + Math.round((parseDay(today) - parseDay(t.due)) / 864e5);
  if (t.time) { t.time = undefined; t.planned = false; }
  t.due = today;
  return true;
}
// Ist b nur der nachgerückte Stand von a (kein Mensch hat etwas geändert)? Für den Abgleich: Nachrücken auf einem Gerät belebt einen anderswo gelöschten Task nicht wieder (db.js mergeItems)
export function onlyRolled(a, b) {
  if (!a?.due || !b?.due) return false;
  const x = { ...a }, norm = t => JSON.stringify(Object.entries(t).filter(([k, v]) => k !== "doneAt" && v !== undefined).sort(([p], [q]) => p < q ? -1 : 1));
  rollTask(x, b.due > a.due ? b.due : isoDay(addDays(parseDay(a.due), 1))); // gleiches Datum: ausgeblendete werden beim Nachrücken nur abgehakt
  return norm(x) === norm(b);
}
export function rolloverTasks() {
  if (!getSetting("rollover", true)) return false; // Mitternachtsregeln lassen sich in den Einstellungen abschalten
  const today = isoDay(new Date());
  let changed = false;
  TASKS.forEach(t => { if (rollTask(t, today)) changed = true; });
  if (changed) saveTasks();
  return changed;
}// Zeilen, die beim Neuzeichnen verschwinden bzw. neu erscheinen, animieren (Rückgängig, Liste wechseln, Stern, Abhaken in "Wichtig" u. a.)
// snapshotRows() vor dem Neuzeichnen, refreshTasks(rows) zeichnet neu und animiert den Unterschied.
export function snapshotRows() {
  const m = new Map();
  $view.querySelectorAll(".imp-row").forEach(r => {
    if (!r.offsetHeight) return; // bereits weggeklappt
    const box = r.closest(".imp-box"), list = r.parentElement;
    m.set(box.dataset.box + "|" + r.dataset.id, { html: r.outerHTML, box: box.dataset.box, idx: [...list.children].filter(c => c.tagName === "LI").indexOf(r), h: r.offsetHeight, nocal: !!r.closest(".nocal") });
  });
  return m;
}
export function animateRowChanges(before) {
  if (reduced() || !before) return;
  const now = new Set();
  $view.querySelectorAll(".imp-row").forEach(r => {
    const key = r.closest(".imp-box").dataset.box + "|" + r.dataset.id;
    now.add(key);
    if (before.has(key)) return;
    const h = r.offsetHeight; // neue Zeile: klappt auf, Haken federt
    r.style.overflow = "hidden";
    r.animate([{ height: "0px", minHeight: "0px", opacity: 0 }, { height: h + "px", minHeight: h + "px", opacity: 1 }], { duration: 320, easing: "cubic-bezier(.2, .9, .3, 1)" }).onfinish = () => { r.style.overflow = ""; };
    r.querySelector(".task-check")?.animate([{ transform: "scale(.5)" }, { transform: "scale(1.2)", offset: .6 }, { transform: "scale(1)" }], { duration: 360, delay: 120, easing: "ease-out", fill: "backwards" });
  });
  before.forEach((o, key) => {
    if (now.has(key)) return;
    const box = $view.querySelector(`.imp-box[data-box="${o.box}"]`);
    const list = box?.querySelector(o.nocal ? ".nocal-body .task-list" : ".imp-body > div > .task-list");
    if (!list) return;
    const tpl = document.createElement("template"); // verschwundene Zeile: ein Abbild klappt an der alten Stelle zu
    tpl.innerHTML = o.html.trim();
    const el = tpl.content.firstElementChild;
    el.removeAttribute("data-id"); el.removeAttribute("data-rem");
    Object.assign(el.style, { pointerEvents: "none", overflow: "hidden", minHeight: "0" });
    const items = [...list.children].filter(c => c.tagName === "LI");
    list.insertBefore(el, items[o.idx] || null);
    el.animate([{ height: o.h + "px", opacity: 1 }, { height: o.h + "px", opacity: 0, offset: .5 }, { height: "0px", opacity: 0 }], { duration: 460, easing: "ease-in-out", fill: "forwards" }).onfinish = () => el.remove(); // erst ausblenden, dann die Höhe einziehen
    setTimeout(() => el.remove(), 900);
  });
}
export function refreshTasks(rows = snapshotRows()) {
  const y = $view.scrollTop, inner = new Map([...$view.querySelectorAll(".imp-box")].map(b => [b.dataset.box, b.querySelector(".imp-body > div")?.scrollTop || 0])); // auch lange Listen bleiben, wo sie waren
  show("future", 0, true);
  $view.scrollTop = y;
  $view.querySelectorAll(".imp-box").forEach(b => { const sc = b.querySelector(".imp-body > div"), t = inner.get(b.dataset.box); if (sc && t) sc.scrollTop = t; });
  animateRowChanges(rows);
}
// Erledigen: Haken füllt sich violett und federt, dann klappt die Zeile weg (erledigte Aufgaben werden nicht gezeigt, Rückgängig bleibt 5 s).
// stay = wiederkehrend: nur die Haken-Animation, die Zeile bleibt (springt auf den nächsten Termin). apply() darf den Text für „Rückgängig“ liefern.
export function completeRow(row, before, apply, stay = false) {
  if (!row || row.dataset.busy) return;
  row.dataset.busy = "1";
  const msg = apply() || T("Erledigt");
  if (!stay) row.classList.add("is-done");
  let done = false;
  const commit = () => {
    if (done) return; done = true;
    saveTasks(); saveExtra();
    refreshTasks();
    offerUndo(msg, before);
  };
  if (reduced()) return commit();
  const chk = row.querySelector(".task-check");
  chk?.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)", offset: .4 }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  chk?.animate([{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--seg-active) 50%, transparent)" }, { boxShadow: "0 0 0 10px color-mix(in srgb, var(--seg-active) 0%, transparent)" }], { duration: 480, easing: "ease-out" }); // Ring wie beim Schließen-Knopf
  if (stay) return void setTimeout(commit, 650);
  setTimeout(() => { // erst grau und durchgestrichen stehen lassen, dann transparent werden, dann die Höhe einziehen
    const h = row.offsetHeight;
    row.style.minHeight = "0"; row.style.overflow = "hidden";
    row.animate([{ height: h + "px", opacity: 1 }, { height: h + "px", opacity: 0, offset: .5 }, { height: "0px", opacity: 0 }], { duration: 460, easing: "ease-in-out", fill: "forwards" }).onfinish = commit;
    setTimeout(commit, 900); // Absicherung, falls die Animation nicht zu Ende läuft (z. B. Tab im Hintergrund)
  }, 520);
}
export function tasksChanged(msg, before) {
  saveTasks();
  refreshTasks();
  if (msg) offerUndo(msg, before);
}

// Tastatur: Enter sperrt die offene Liste, Pfeil hoch/runter wandert durch die Einträge, Enter hakt ab, Leertaste öffnet das Bearbeiten, Esc löst die Sperre
export let lockBox = null, lockId = null, lockIdx = 0, lockGone = null; // lockGone: zuletzt per Tastatur abgehakter/gelöschter Eintrag; „Rückgängig“ markiert ihn wieder (doUndo in core.js)
export const setLockBox = v => { lockBox = v; };
export function restoreLock() { if (lockBox && lockGone) { lockId = lockGone; lockGone = null; } } // Rückgängig nach Tastatur-Löschen: der wiederhergestellte Eintrag ist danach markiert
const lockRows = () => [...$view.querySelectorAll(".imp-box.is-open .imp-row")].filter(r => !r.classList.contains("is-done") && !r.closest(".nocal:not(.is-open)"));
export function unlockBox() {
  lockBox = null;
  $view.querySelectorAll(".is-locked.imp-box, .is-kb").forEach(el => el.classList.remove("is-locked", "is-kb"));
}
export function paintLock() { // nach jedem Neuzeichnen: Sperre und markierten Eintrag wiederherstellen
  $view.querySelectorAll(".is-kb").forEach(r => r.classList.remove("is-kb"));
  const box = lockBox && [...$view.querySelectorAll(".imp-box.is-open")].find(b => b.dataset.box === lockBox);
  if (!box) return unlockBox();
  box.classList.add("is-locked");
  const rows = lockRows();
  if (!rows.length) return;
  let i = rows.findIndex(r => r.dataset.id === lockId);
  if (i < 0) i = Math.min(lockIdx, rows.length - 1); // abgehakter Eintrag ist weg: der nächste rückt nach
  lockIdx = i; lockId = rows[i].dataset.id;
  rows[i].classList.add("is-kb");
  rows[i].scrollIntoView({ block: "nearest" });
}
// Neue Aufgabe direkt in der Liste: Eingabefeld statt „+ Neue Aufgabe“; Enter legt an und bleibt für die nächste offen, Esc bricht ab.
// Handy: Beim Tippen klappen die übrigen Listen weg und die Liste rückt nach oben (die Tastatur verdeckt sonst die Eingabe); Abschicken schließt die Tastatur,
// die anderen Listen klappen wieder auf und schieben die Liste zurück an ihren Platz.
const FOLD = { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" };
const foldFrame = el => { const c = getComputedStyle(el); return { height: el.offsetHeight + "px", marginTop: c.marginTop, paddingTop: c.paddingTop, paddingBottom: c.paddingBottom, opacity: 1 }; };
const FOLDED = { height: "0px", marginTop: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 };
function foldOthers(box) {
  const list = box.closest(".tasks");
  list.scrollTop = 0;
  list.classList.add("is-typing");
  [...list.querySelectorAll(":scope > .imp-box")].filter(b => b !== box).forEach(b => {
    if (reduced()) return b.classList.add("is-folded");
    b.style.overflow = "hidden";
    const a = b.animate([foldFrame(b), FOLDED], { ...FOLD, fill: "forwards" });
    a.onfinish = () => { b.classList.add("is-folded"); b.style.overflow = ""; a.cancel(); };
  });
}
function unfoldOthers(list, key) { // list: die (ggf. neu gezeichnete) Liste; alle Listen außer key klappen aus dem Nichts auf
  list.classList.remove("is-typing");
  [...list.querySelectorAll(":scope > .imp-box")].filter(b => b.dataset.box !== key).forEach(b => {
    b.getAnimations().forEach(a => a.cancel());
    b.classList.remove("is-folded");
    if (reduced()) return;
    b.style.overflow = "hidden";
    b.animate([FOLDED, foldFrame(b)], FOLD).onfinish = () => { b.style.overflow = ""; };
  });
}
// Offene Eingabe abbrechen (Zurück-Taste am Handy, wie Esc): true, wenn eine offen war. Bei offener Tastatur schließt Android mit dem ersten Zurück nur die Tastatur
let cancelCur = null;
export const cancelAdd = () => { if (!cancelCur) return false; cancelCur(); return true; };
export function startAdd(box) {
  const btn = box?.querySelector(".imp-add");
  if (!btn || $view.querySelector(".imp-in")) return;
  const key = box.dataset.box, phone = matchMedia("(pointer: coarse)").matches && innerWidth < 700;
  const inp = document.createElement("input");
  inp.className = "imp-in"; inp.placeholder = T("Neue Aufgabe"); inp.enterKeyHint = phone ? "send" : "done"; inp.autocomplete = "off";
  inp.style.height = btn.getBoundingClientRect().height + "px"; // genau so hoch wie der Knopf: die Listen darunter rutschen nicht
  btn.replaceWith(inp);
  inp.focus();
  if (phone) foldOthers(box); else inp.scrollIntoView({ block: "nearest" });
  let closed = false;
  const finish = (commit, again) => {
    if (closed) return; closed = true;
    cancelCur = null;
    const title = inp.value.trim();
    if (commit && title) {
      TASKS.unshift({ id: "t" + Date.now(), title, done: false, planned: false, list: key === META_LIST ? TASK_LISTS[0] : key, important: key === META_LIST || undefined }); // „Wichtig“ ist nur eine Sicht: neue Aufgabe landet in der ersten Liste, mit Stern. Vorn eingefügt: steht direkt unter der Eingabe (bei gleichem Rang)
      saveTasks();
      refreshTasks();
      const nl = $view.querySelector(".tasks");
      if (phone && nl) unfoldOthers(nl, key);
      if (again && !phone) startAdd([...$view.querySelectorAll(".imp-box")].find(b => b.dataset.box === key));
    } else {
      if (phone && box.isConnected) unfoldOthers(box.closest(".tasks"), key);
      if (!inp.isConnected) return;
      if (document.activeElement === inp) { inp.value = ""; inp.blur(); } // aus dem Eingabefeld heraus (Tastatur zu); blur findet nichts mehr zu tun
      if (reduced()) return inp.replaceWith(btn);
      inp.value = ""; // zurück zu „+ Neue Aufgabe“: umgekehrter Übergang, dann der Knopf
      inp.animate([{}, { borderColor: "transparent", backgroundColor: "transparent" }], { duration: 180, easing: "ease-in", fill: "forwards" }).onfinish = () => inp.isConnected && inp.replaceWith(btn);
    }
  };
  inp.addEventListener("keydown", e => {
    e.stopPropagation(); // Pfeiltasten bewegen nur den Cursor
    if (e.key === "Enter") { e.preventDefault(); finish(true, true); if (phone) inp.blur(); } // Handy: Abschicken schließt die Tastatur
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  inp.addEventListener("blur", () => setTimeout(() => finish(true, false), 0));
  cancelCur = () => finish(false);
}
document.addEventListener("keydown", e => { // Capture: vor den Seiten- und Listenwechseln per Pfeiltaste
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (monthOpen || sheetOpen || detailOpen || panelOpen || searchOpen || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (!$view.querySelector(".tasks")) return;
  if (e.key === "n" || e.key === "N" || e.key === "+") { // N: schnell eintippen; +: volles Menü wie der Plus-Knopf, mit der offenen Liste vorausgewählt
    const box = $view.querySelector(".imp-box.is-open");
    if (!box) return;
    e.preventDefault(); e.stopImmediatePropagation();
    return e.key === "+" ? newTaskSheet(box.dataset.box) : startAdd(box);
  }
  if (e.shiftKey) return;
  if (!lockBox) {
    const box = $view.querySelector(".imp-box.is-open");
    if (e.key !== "Enter" || !box) return;
    lockBox = box.dataset.box; lockId = null; lockIdx = 0;
    paintLock();
  } else {
    const rows = lockRows(), row = rows[lockIdx];
    if (e.key === "Escape") unlockBox();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      lockIdx = Math.max(0, Math.min(rows.length - 1, lockIdx + (e.key === "ArrowDown" ? 1 : -1)));
      lockId = rows[lockIdx]?.dataset.id;
      paintLock();
    }
    else if (e.key === "Enter") { lockGone = row?.dataset.id; row?.querySelector(".task-check").click(); }
    else if (e.key === " ") row?.querySelector(".task-title").click();
    else if ((e.key === "s" || e.key === "S") && row) { const t = taskOf(row); if (t && t.inCal !== false) { t.important = !t.important; tasksChanged(); } }
    else if (e.key === "Delete" && row) {
      const t = taskOf(row), before = snap();
      if (t) { lockGone = t.id; setTasks(TASKS.filter(x => x !== t)); tasksChanged(T("Gelöscht"), before); }
    }
    else if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; // gesperrt: kein Seitenwechsel
  }
  e.preventDefault(); e.stopImmediatePropagation();
}, true);

