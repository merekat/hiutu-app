// Fenster aus der Leiste: "Altlasten" und "Erledigt" (Tasks, Platz 2 und 3), "Listen verwalten" (aus den Einstellungen); dazu freeSlots() für die Vorschläge der Agenda
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import {
  closeLayer,
  countsList,
  esc,
  eventsForWeek,
  layerClosed,
  layerOpen,
  mins,
  mondayOf,
  pullClose,
  sameDay,
  saveTasks,
  setTasks,
  sheetIn,
  sheetOut,
  snap,
  TASKS
} from "core";
import { detailOpen } from "detail";
import { pickupTask } from "dnd";
import { tabs } from "dom";
import { closeMonth } from "month";
import { searchOpen } from "search";
import { closeFx, openTaskSheet, reduced, sheetOpen, xSVG } from "sheet";
import { closeTray, show } from "shell";
import { LOCALE, T } from "i18n";
import { getSetting, setSetting } from "store";
import {
  boxState,
  listOf,
  META_LIST,
  refreshTasks,
  saveLists,
  TASK_COLORS,
  TASK_LISTS,
  listName
} from "tasks";
import { offerUndo } from "undo";
import { T_END, T_START } from "views";
// Welche Symbole die Leiste zeigt, steuert style.css über .bar[data-view] (gesetzt in show()).
const $pscrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $panel = Object.assign(document.createElement("section"), { className: "sheet panel is-overbar", hidden: true });
document.body.append($pscrim, $panel);
export let panelOpen = false, panelKind = null;
const staleMin = () => getSetting("staleMin", 3); // ab so vielen Tagen automatischem Nachrücken gilt eine Aufgabe als Altlast (Einstellung)
export const LIST_PALETTE = ["#4fb3bb", "#7b7fd4", "#8d93a3", "#4471c4", "#4fa3f7", "#3fb58e", "#1fb0b4", "#e5b30e", "#f0803c", "#e45f90", "#b07cd8", "#e5484d", "#9c7a54"]; // enthält die Standardfarben der Listen (tasks.js)

const staleTasks = () => TASKS.filter(t => !t.done && (t.carried || 0) >= staleMin()).sort((a, b) => b.carried - a.carried);

export function openPanel(kind) {
  if (sheetOpen || detailOpen || searchOpen) return;
  if (panelOpen) { if (panelKind === kind) return closePanel(); panelKind = kind; renderPanel(); markBar(); return; }
  closeTray(); closeMonth(true);
  panelKind = kind; panelOpen = true;
  renderPanel(); markBar(); overBar();
  $pscrim.hidden = $panel.hidden = false;
  layerOpen("panel", () => closePanel());
  if (!reduced()) {
    $pscrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    sheetIn($panel);
  }
}
function closePanel() {
  if (!panelOpen) return;
  panelOpen = false; panelKind = null; markBar();
  layerClosed("panel");
  const done = () => { if (!panelOpen) { $pscrim.hidden = $panel.hidden = true; overBar(); } };
  if (reduced()) return done();
  closeLayer($pscrim, $panel, done);
}
// Das Menü bleibt sichtbar und bedienbar: Es liegt vor dem abgedunkelten Hintergrund, das Fenster endet darüber
const $bar = document.querySelector(".bar");
const overBar = () => { document.body.classList.toggle("is-overbar", panelOpen); if (panelOpen) $panel.style.setProperty("--pn-bottom", Math.round(innerHeight - $bar.getBoundingClientRect().top + 8) + "px"); };
addEventListener("resize", () => { if (panelOpen) overBar(); });
$bar.addEventListener("pointerdown", e => { if (panelOpen && e.target.closest("button") && !e.target.closest("#bar-stale, #bar-done")) closePanel(); }, true); // Suche, Plus: erst das Fenster schließen
const markBar = () => [["stale", "#bar-stale"], ["done", "#bar-done"]].forEach(([k, s]) => document.querySelector(s)?.classList.toggle("is-active", panelOpen && panelKind === k));
$pscrim.addEventListener("click", closePanel);
document.addEventListener("keydown", e => { if (e.key === "Escape" && panelOpen && !sheetOpen) closePanel(); });
document.getElementById("bar-stale").addEventListener("click", () => openPanel("stale"));
document.getElementById("bar-done").addEventListener("click", () => openPanel("done"));

// Griff nach unten ziehen schließt das Fenster
let panelDragY = null;
$panel.addEventListener("pointerdown", e => { panelDragY = e.target.closest(".sh-grab") ? e.clientY : null; });
document.addEventListener("pointerup", e => { if (panelDragY != null && e.clientY - panelDragY > 50) closePanel(); panelDragY = null; });
pullClose($panel, $pscrim, closePanel); // Handy: von überall herunterziehen

// Ansicht dahinter nach einer Änderung neu zeichnen
const refreshBehind = () => { const v = tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view; v === "future" ? refreshTasks() : show(v, 0, true); };

export function renderPanel() {
  const title = { stale: T("Altlasten"), done: T("Erledigt") }[panelKind];
  const body = panelKind === "stale" ? staleHTML() : doneHTML();
  $panel.innerHTML = `<div class="sh-grab"></div>
    <div class="pn-head"><b>${title}</b><button type="button" class="sh-x" aria-label="${T("Schließen")}">${xSVG}</button></div>
    ${body}`;
}

// ---------- Altlasten: Aufgaben, die wiederholt automatisch auf den nächsten Tag rutschen ----------
function staleHTML() {
  const list = staleTasks();
  if (!list.length) return `<p class="pn-empty">${T("Keine Altlasten. Aufgaben, die mindestens {0}-mal automatisch auf den nächsten Tag gerutscht sind, erscheinen hier.", staleMin())}</p>`;
  return `<ul class="pn-list">${list.map(t => `<li class="pn-row" data-id="${t.id}">
    <div class="pn-txt"><b class="pn-title">${esc(t.title)}</b></div>
    <div class="pn-sub"><small>${T("{0}× verschoben", t.carried)}</small><button type="button" class="pn-plan" data-act="pickup">${T("Planen")}</button></div></li>`).join("")}</ul>`;
}

// ---------- Erledigt: abgehakte Aufgaben, jüngste zuerst, nach Tagen gruppiert; zurückholen oder endgültig löschen ----------
const doneTasks = () => TASKS.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
const doneGroup = at => {
  if (!at) return T("Früher");
  const d = new Date(at), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const days = Math.round((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return days <= 0 ? T("Heute") : days === 1 ? T("Gestern") : days < 7 ? d.toLocaleDateString(LOCALE, { weekday: "long" }) : d.toLocaleDateString(LOCALE, { day: "numeric", month: "long" });
};
const restoreSVG = `<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M4.5 4.5v3.5H8"/></svg>`;
function doneHTML() {
  const list = doneTasks();
  if (!list.length) return `<p class="pn-empty">${T("Noch nichts erledigt. Abgehakte Aufgaben erscheinen hier und lassen sich zurückholen.")}</p>`;
  let last = null, out = "";
  for (const t of list) {
    const g = doneGroup(t.doneAt);
    if (g !== last) { out += `${last === null ? "" : "</ul>"}<p class="pn-sec">${g}</p><ul class="pn-list">`; last = g; }
    const time = t.doneAt ? new Date(t.doneAt).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }) : "";
    out += `<li class="pn-drow" data-id="${t.id}"><i class="pn-dot" style="--c:${TASK_COLORS[listOf(t)] || "#999"}"></i>
      <div class="pn-txt"><b class="pn-title">${esc(t.title)}</b><small>${esc(listName(listOf(t)))}${time ? " · " + time : ""}</small></div>
      <button type="button" class="pn-ico" data-act="restore" aria-label="${T("Zurückholen")}" title="${T("Zurückholen")}">${restoreSVG}</button>
      <button type="button" class="pn-ico is-del" data-act="purge" aria-label="${T("Endgültig löschen")}" title="${T("Endgültig löschen")}">${xSVG}</button></li>`;
  }
  return out + `</ul><button type="button" class="st-link pn-purge-all" data-act="purgeAll">${T("Alle {0} endgültig löschen", list.length)}</button>`;
}

// ---------- Listen verwalten: umbenennen, Reihenfolge (Griff), neu, löschen (nur leere); Farbe nur unter Design ----------
const openCount = name => TASKS.filter(t => !t.done && listOf(t) === name).length;
// Die Listenverwaltung steht in den Einstellungen (Seite "Bereiche", unter den Kalendern); settings.js nutzt diese Bausteine. rerender zeichnet die Seite neu.
export const GRIP = `<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>`; // Griff: Zeile ziehen zum Sortieren (settings.js)
export function listsHTML(ask, askHTML) { // ask: Liste mit offener Rückfrage zum Löschen, askHTML zeichnet sie (settings.js)
  return `<button type="button" class="pn-add" data-act="addlist">${T("+ Neue Liste")}</button><ul class="pn-list st-sortable" data-sort="list">${TASK_LISTS.map(n => {
    const c = openCount(n), canDel = !c && TASK_LISTS.length > 1;
    if (n === ask) return `<li class="pn-lask" data-name="${esc(n)}">${askHTML(n, "", "")}</li>`;
    return `<li class="pn-lrow st-rule st-calrow" data-name="${esc(n)}"><span class="st-grip" title="${T("Ziehen zum Sortieren")}" aria-hidden="true">${GRIP}</span>
      <i class="st-dot" style="background:${TASK_COLORS[n] || "#999"}"></i>
      <input class="pn-name" value="${esc(listName(n))}" maxlength="24" autocomplete="off" aria-label="${T("Name der Liste")}">
      <button type="button" class="pn-ico is-del" data-act="dellist" ${canDel ? "" : "disabled"} aria-label="${canDel ? T("Liste löschen") : T("Nur leere Listen lassen sich löschen")}" title="${canDel ? T("Liste löschen") : T("Nur leere Listen lassen sich löschen")}">${xSVG}</button>
    </li>`;
  }).join("")}</ul>
  <p class="pn-hint">${T("Die erste Liste ist der Standard für neue Aufgaben. Löschen geht nur bei Listen ohne offene Aufgaben.")}</p>`;
}
export function listsDelete(name) { // nur leere Listen, nach der Rückfrage (settings.js)
  if (!TASK_LISTS.includes(name) || openCount(name) || TASK_LISTS.length < 2) return;
  TASK_LISTS.splice(TASK_LISTS.indexOf(name), 1); delete TASK_COLORS[name];
  saveLists(); refreshBehind();
}
export function listsColor(name, hex, quiet) { // Farbe einer Liste (settings.js › Design); quiet: beim Mischen nur speichern, nicht neu zeichnen
  TASK_COLORS[name] = hex; saveLists(); if (!quiet) refreshBehind();
}
export function listsMove(i, to) { // Reihenfolge per Griff (settings.js)
  const [n] = TASK_LISTS.splice(i, 1); TASK_LISTS.splice(to, 0, n);
  saveLists(); refreshBehind();
}
export function listsRename(input, rerender) {
  const oldName = input.closest(".pn-lrow").dataset.name;
  const name = input.value.trim();
  if (name === oldName || name === listName(oldName)) return; // unverändert (im Englischen steht der übersetzte Standardname im Feld)
  if (!name || name === META_LIST || TASK_LISTS.includes(name)) { // leer, reserviert oder doppelt: zurück und kurz wackeln
    input.value = listName(oldName);
    input.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 260 });
    return;
  }
  TASK_LISTS[TASK_LISTS.indexOf(oldName)] = name;
  TASK_COLORS[name] = TASK_COLORS[oldName]; delete TASK_COLORS[oldName];
  TASKS.forEach(t => { if (t.list === oldName) t.list = name; });
  const cnt = countsList(oldName); // Anzahl an/aus gilt nach dem Umbenennen weiter
  setSetting("count-" + oldName, undefined); setSetting("count-" + name, cnt);
  const st = boxState();
  ["", ":hidden"].forEach(s => { if (oldName + s in st) { st[name + s] = st[oldName + s]; delete st[oldName + s]; } });
  try { localStorage.setItem("box-open", JSON.stringify(st)); } catch {}
  saveLists(); saveTasks();
  rerender(); refreshBehind();
}

// ---------- Freie Lücken eines Tages (8–21 Uhr, mindestens 30 Min., heute erst ab jetzt): Grundlage für die Vorschläge der Agenda ----------
export const GAP_MIN = 30, GAP_STEP = 30;
export function freeSlots(now = new Date()) {
  const nm = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
  const busy = eventsForWeek(mondayOf(now)).filter(e => sameDay(e.day, now) && !e.allDay && !e.reminder)
    .map(e => [mins(e.start), mins(e.end)]).sort((a, b) => a[0] - b[0]);
  const out = [];
  let t = Math.max(T_START * 60, nm);
  busy.forEach(([s, e]) => { if (s - t >= GAP_MIN) out.push([t, s]); t = Math.max(t, e); });
  if (T_END * 60 - t >= GAP_MIN) out.push([t, T_END * 60]);
  return out;
}
$panel.addEventListener("click", e => {
  const t = e.target;
  if (t.closest(".sh-x")) return closeFx(t.closest(".sh-x"), closePanel);
  const btn = t.closest("[data-act]");
  // Altlasten: Titel öffnet das Aufgaben-Menü
  const srow = t.closest(".pn-row");
  if (srow && !btn && t.closest(".pn-txt")) { const task = TASKS.find(x => x.id === srow.dataset.id); if (task) { closePanel(); openTaskSheet(task); } return; }
  if (!btn) return;
  const act = btn.dataset.act;
  if (srow && act === "pickup") { // Planen: Chip hängt am Mauszeiger in der Woche; Linksklick legt ab, Rechtsklick bricht ab (zurück hierher)
    const task = TASKS.find(x => x.id === srow.dataset.id);
    if (!task) return;
    closePanel();
    return pickupTask(task, () => { show("future"); setTimeout(() => openPanel("stale"), 0); }); // erst nach dem Esc-/Rechtsklick-Ereignis öffnen (sonst schließt Esc das Fenster gleich wieder)
  }
  if (srow) {
    const task = TASKS.find(x => x.id === srow.dataset.id);
    if (!task) return;
    const before = snap();
    if (act === "done") task.done = true;
    else if (act === "nodate") { task.due = undefined; task.carried = undefined; }
    else if (act === "del") setTasks(TASKS.filter(x => x !== task));
    saveTasks(); renderPanel(); refreshBehind();
    return offerUndo(act === "done" ? T("Erledigt") : act === "del" ? T("Gelöscht") : T("Ohne Datum"), before);
  }
  const drow = t.closest(".pn-drow");
  if (drow || act === "purgeAll") { // Erledigt: zurückholen, löschen
    const before = snap(), task = drow && TASKS.find(x => x.id === drow.dataset.id);
    if (act === "restore" && task) task.done = false;
    else if (act === "purge" && task) setTasks(TASKS.filter(x => x !== task));
    else if (act === "purgeAll") setTasks(TASKS.filter(x => !x.done));
    else return;
    saveTasks(); renderPanel(); refreshBehind();
    return offerUndo(act === "restore" ? T("Zurückgeholt") : T("Gelöscht"), before);
  }
});
// Klick auf "Neue Liste"; liefert true, wenn er es war (Farben der Listen nur unter Design, wie bei den Kalendern)
export function listsClick(t, rerender) {
  const btn = t.closest("[data-act]"), act = btn?.dataset.act;
  if (act === "addlist") {
    const base = T("Neue Liste"); let n = base, k = 2;
    while (TASK_LISTS.includes(n)) n = base + " " + k++;
    TASK_LISTS.push(n);
    TASK_COLORS[n] = LIST_PALETTE.find(c => !Object.values(TASK_COLORS).includes(c)) || LIST_PALETTE[TASK_LISTS.length % LIST_PALETTE.length];
    saveLists(); rerender(); refreshBehind();
    const inp = document.querySelector(`.pn-lrow[data-name="${CSS.escape(n)}"] .pn-name`);
    inp?.focus(); inp?.select();
    return true;
  } else return false;
  saveLists(); rerender(); refreshBehind();
  return true;
}