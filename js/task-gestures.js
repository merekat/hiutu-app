// Tasks: eine Zeile in eine andere Listen-Box ziehen, innerhalb ihrer Box (und Gruppe) umsortieren oder in einen anderen Task schieben (wird dessen Subtask)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { esc, EXTRA, saveExtra, saveTasks, setTasks, snap, TASKS } from "core";
import { applyGhost, blockContext, dragTilt, lastDragEnd, markDragEnd } from "dnd";
import { $view } from "dom";
import { T } from "i18n";
import { reduced } from "sheet";
import { nestTask } from "subtasks";
import { listName, META_LIST, placeTask, rankOf, refreshTasks, snapshotRows } from "tasks";
import { offerUndo } from "undo";
// Touch: kurz halten, dann ziehen. Maus: senkrecht ziehen. Auf "Wichtig" abgelegt = als wichtig markieren, auf eine Liste = Liste wechseln,
// in derselben Box = an die Stelle der Linie (nur innerhalb der Gruppe: wichtig, übrige, versteckte; tasks.js rankOf),
// kurz über der Mitte eines Tasks verweilen = in diesen Task (die Zeile leuchtet auf).
export let taskGestureUntil = 0; // kurz nach einem Ziehen keinen Klick auf die Zeile auswerten
let tg = null;
export const taskDragging = () => tg?.mode === "drag"; // solange eine Zeile gezogen wird, blättert Wischen nicht von Liste zu Liste (shell.js)

// Aufgabe bzw. Erinnerung hinter einer Zeile
function tgItem(row) {
  if (row.dataset.rem != null) { const x = EXTRA[+row.dataset.rem]; return x && { rem: x }; }
  const t = TASKS.find(t => t.id === row.dataset.id);
  return t && { task: t };
}

$view.addEventListener("pointerdown", e => {
  if (e.button > 0 || tg) return;
  const row = e.target.closest(".tasks .imp-row");
  if (!row || row.dataset.busy || e.target.closest(".task-check, .task-star")) return;
  tg = { row, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== "mouse", mode: null, id: e.pointerId };
  if (tg.touch) tg.timer = setTimeout(() => { if (tg && !tg.mode) tgStartDrag(tg.x0, tg.y0); }, 380); // Touch: halten = ziehen
});

addEventListener("pointermove", e => {
  if (!tg || e.pointerId !== tg.id) return;
  if (!tg.mode) {
    const dx = e.clientX - tg.x0, dy = e.clientY - tg.y0;
    if (Math.hypot(dx, dy) < 7) return;
    clearTimeout(tg.timer);
    if (!tg.touch && Math.abs(dy) > Math.abs(dx)) tgStartDrag(e.clientX, e.clientY); // Maus: senkrecht ziehen
    else { tg = null; return; } // Touch ohne Halten = Seite scrollen/wischen, Maus seitlich = nichts
  }
  if (tg.mode === "drag") tgDragMove(e.clientX, e.clientY);
});
addEventListener("pointerup", e => {
  if (e.button === 2) return void tgCancel(); // die zweite Taste legt nie ab
  if (tgAborted) { tgAborted = false; taskGestureUntil = Date.now() + 350; } // linke Taste erst nach dem Abbruch losgelassen: kein Klick auf die Zeile darunter
  tgEnd(true);
});
addEventListener("pointercancel", () => tgEnd(false));
// Rechtsklick oder Esc während des Ziehens bricht ab wie im Plan (dnd.js): die Zeile gleitet an ihren Platz zurück. Die zweite Maustaste kommt je nach Browser als pointermove, mousedown oder contextmenu an
let tgAborted = false;
export const tgCancel = () => { if (tg?.mode !== "drag") return false; tgAborted = !tg.touch; blockContext(); tgEnd(false); return true; };
addEventListener("pointerdown", e => { if (e.button === 2) tgCancel(); else tgAborted = false; }, true);
addEventListener("pointermove", e => { if (e.buttons & 2) tgCancel(); }, true);
addEventListener("mousedown", e => { if (e.button === 2) tgCancel(); }, true);
addEventListener("contextmenu", e => { if (tg?.mode === "drag" && tg.touch) e.preventDefault(); else if (tgCancel() || tgAborted) e.preventDefault(); }, true); // langes Drücken am Handy löst auch contextmenu aus: das bricht nicht ab
addEventListener("keydown", e => { if (e.key === "Escape" && tgCancel()) e.stopImmediatePropagation(); }, true);
// Beim Ziehen per Touch darf die Seite nicht mitscrollen
$view.addEventListener("touchmove", e => { if (tg?.mode === "drag") e.preventDefault(); }, { passive: false });

function tgStartDrag(x, y) {
  if (!tg) return;
  clearTimeout(tg.timer);
  tg.mode = "drag";
  navigator.vibrate?.(12);
  const r = tg.row.getBoundingClientRect(), g = tg.row.cloneNode(true);
  g.classList.add("row-ghost");
  Object.assign(g.style, { position: "fixed", left: "0", top: "0", width: r.width + "px", height: r.height + "px", margin: "0" });
  document.body.appendChild(g);
  tg.ghost = g; tg.gx = x - r.left; tg.gy = y - r.top;
  tg.row.classList.add("is-drag-src");
  tg.line = Object.assign(document.createElement("div"), { className: "row-line" }); tg.line.hidden = true;
  document.body.appendChild(tg.line);
  // Lage der Zeilen ohne Lücke (bezogen auf den Inhalt der Liste), damit die aufgehende Lücke die Zielstelle nicht verschiebt
  const from = tg.row.closest(".imp-box"), sc = from.querySelector(".imp-body > div"), st = sc.getBoundingClientRect().top - sc.scrollTop;
  tg.nat = new Map([...from.querySelectorAll(".imp-row")].map(r => { const b = r.getBoundingClientRect(); return [r, { top: b.top - st, h: b.height, left: b.left, w: b.width }]; }));
  tg.sc = sc;
  tgDragMove(x, y);
}
const GAP = 14; // so weit rücken die Zeilen unter der Zielstelle auseinander; in der Lücke liegt die Linie
// Umsortieren: Lücke in der eigenen Gruppe, an der die Zeile landen würde ({ group, idx, at } oder null)
function tgSlot(from, x, y) {
  const item = tgItem(tg.row), t = item?.task;
  if (!t) return null; // Erinnerungen ohne Task lassen sich nicht umsortieren
  const sc = from.querySelector(".imp-body > div"), sr = sc.getBoundingClientRect();
  if (y < sr.top || y > sr.bottom) return null;
  const rows = [...from.querySelectorAll(".imp-row[data-id]")].filter(r => r !== tg.row && r.offsetParent && rankOf(TASKS.find(k => k.id === r.dataset.id) || {}) === rankOf(t));
  if (!rows.length) return null;
  const st = sr.top - tg.sc.scrollTop, nat = r => tg.nat.get(r);
  let idx = rows.findIndex(r => y < st + nat(r).top + nat(r).h / 2);
  if (idx < 0) idx = rows.length;
  const all = [...from.querySelectorAll(".imp-row[data-id]")].filter(r => r.offsetParent && rankOf(TASKS.find(k => k.id === r.dataset.id) || {}) === rankOf(t));
  if (all.indexOf(tg.row) === idx) return null; // bliebe an seinem Platz
  const ref = nat(rows[Math.min(idx, rows.length - 1)]), at = idx < rows.length ? ref.top : ref.top + ref.h; // Inhaltskoordinate der Zielstelle
  return { group: rows.map(r => TASKS.find(k => k.id === r.dataset.id)), idx, at, ly: st + at + GAP / 2, lx: ref.left, lw: ref.w };
}
// Lücke an der Zielstelle: Abstand über der ersten Zeile darunter (am Ende der Liste unter der letzten), die Liste wächst mit (at = null: zu)
function tgOpenGap(at) {
  const rows = [...tg.nat.keys()], below = at == null ? null : rows.find(r => tg.nat.get(r).top >= at - .5);
  for (const r of rows) {
    r.classList.toggle("gap-above", r === below);
    r.classList.toggle("gap-below", at != null && !below && r === rows[rows.length - 1]);
  }
}
// Am oberen/unteren Rand der Liste mitscrollen (lange Listen am Handy)
function tgAutoScroll(from, y) {
  const sc = from.querySelector(".imp-body > div"), r = sc.getBoundingClientRect(), edge = 36;
  tg.scrollV = y < r.top + edge ? -Math.ceil((r.top + edge - y) / 4) : y > r.bottom - edge ? Math.ceil((y - r.bottom + edge) / 4) : 0;
  if (!tg.scrollV || tg.scrolling) return;
  tg.scrolling = true;
  const step = () => {
    if (!tg || tg.mode !== "drag" || !tg.scrollV) { if (tg) tg.scrolling = false; return; }
    sc.scrollTop += tg.scrollV;
    tgDragMove(tg.lx, tg.ly);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// In einen Task schieben: der Finger bleibt NEST_MS über der mittleren Hälfte einer Zeile. Schnelles Ziehen darüber hinweg sortiert weiter nur um
const NEST_MS = 280;
function tgNest(box, from, x, y) {
  const t = tgItem(tg.row)?.task;
  if (!box || !t) return null;
  const inside = (top, h) => y > top + h / 4 && y < top + h * 3 / 4;
  let row;
  if (box === from) { // eigene Box: Lage ohne Lücke, wie beim Umsortieren
    const sr = tg.sc.getBoundingClientRect(), st = sr.top - tg.sc.scrollTop;
    row = y < sr.top || y > sr.bottom ? null : [...tg.nat].find(([r, n]) => r.offsetParent && inside(st + n.top, n.h))?.[0];
  } else {
    row = document.elementFromPoint(x, y)?.closest(".imp-row");
    const r = row?.getBoundingClientRect();
    if (r && !inside(r.top, r.height)) row = null;
  }
  const o = row && tgItem(row)?.task;
  return o && o !== t && !row.dataset.busy ? row : null;
}
function tgSetNest(row) {
  if (row !== tg.over) { // neue Zeile: erst nach kurzem Verweilen
    clearTimeout(tg.nestTimer); tg.over = row; tg.nestOk = false;
    if (row) tg.nestTimer = setTimeout(() => { if (tg?.mode !== "drag" || tg.over !== row) return; tg.nestOk = true; navigator.vibrate?.(8); tgDragMove(tg.lx, tg.ly); }, NEST_MS);
  }
  const nest = tg.nestOk ? row : null;
  if (nest === tg.nest) return;
  tg.nest?.classList.remove("is-nest"); nest?.classList.add("is-nest"); tg.nest = nest;
  tg.ghost.classList.toggle("is-nesting", !!nest);
}
function tgDragMove(x, y) {
  tg.lx = x; tg.ly = y;
  const from = tg.row.closest(".imp-box");
  // etwas unterhalb des Fingers, damit das Ziel sichtbar bleibt; Neigung wie im Plan je nach Lage in der Liste (links nach rechts, rechts nach links)
  applyGhost(tg, `translate(${x - tg.gx}px, ${y - tg.gy + 14}px)`, dragTilt(x, from.getBoundingClientRect()) * .4);
  const box = document.elementFromPoint(x, y)?.closest(".imp-box");
  tgSetNest(tgNest(box, from, x, y));
  tg.slot = box === from && !tg.nest ? tgSlot(from, x, y) : null;
  tg.line.hidden = !tg.slot;
  tgOpenGap(tg.slot?.at);
  if (tg.slot) Object.assign(tg.line.style, { left: tg.slot.lx + "px", top: tg.slot.ly + "px", width: tg.slot.lw + "px" });
  if (box === from) tgAutoScroll(from, y); else tg.scrollV = 0;
  const target = box && box !== from && !tg.nest && !(box.dataset.box === META_LIST && tg.row.querySelector(".task-star.is-locked")) ? box : null; // ausgeblendete können nicht wichtig werden
  if (target !== tg.target) { tg.target?.classList.remove("is-drop"); target?.classList.add("is-drop"); tg.target = target; }
}
function tgEndDrag(commit) {
  const { row, ghost, target, slot, nest } = tg;
  clearTimeout(tg.nestTimer); nest?.classList.remove("is-nest");
  target?.classList.remove("is-drop");
  row.classList.remove("is-drag-src");
  tg.line.remove(); tg.scrollV = 0; tgOpenGap(null);
  const src = commit && nest && tgItem(row)?.task, into = src && tgItem(nest)?.task;
  if (src && into && src !== into) { // in einen anderen Task: wird dessen Subtask, der Schatten schrumpft in die Zeile, sie leuchtet kurz auf
    const key = nest.closest(".imp-box").dataset.box, before = snap(), rows = snapshotRows();
    nestTask(into, src);
    setTasks(TASKS.filter(x => x !== src));
    saveTasks();
    refreshTasks(rows);
    offerUndo(T(src.due || src.repeat ? "Subtask von „{0}“, ohne Datum" : "Subtask von „{0}“", esc(into.title)), before);
    const nrow = $view.querySelector(`.imp-box[data-box="${CSS.escape(key)}"] .imp-row[data-id="${CSS.escape(into.id)}"]`), nr = nrow?.getBoundingClientRect();
    if (nrow) landed(nrow);
    if (!nr || reduced()) return ghost.remove();
    ghost.animate([{ transform: ghost.style.transform, opacity: .8 }, { transform: `translate(${nr.left}px, ${nr.top}px) scale(.45)`, opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () => ghost.remove();
    return;
  }
  if (commit && slot) { // umsortiert: der Schatten setzt sich gerade auf den neuen Platz, dort leuchtet die Zeile kurz auf
    const t = tgItem(row).task, key = row.closest(".imp-box").dataset.box, before = snap(), rows = snapshotRows();
    placeTask(t, slot.group, slot.idx);
    saveTasks();
    refreshTasks(rows);
    offerUndo(T("Verschoben"), before);
    const nrow = $view.querySelector(`.imp-box[data-box="${CSS.escape(key)}"] .imp-row[data-id="${CSS.escape(t.id)}"]`);
    if (!nrow) return ghost.remove();
    nrow.scrollIntoView({ block: "nearest" });
    const nr = nrow.getBoundingClientRect();
    if (reduced()) { ghost.remove(); return landed(nrow); }
    nrow.style.opacity = "0";
    ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${nr.left}px, ${nr.top}px) rotate(0deg)` }], { duration: 240, easing: "cubic-bezier(.3, 1.25, .5, 1)", fill: "forwards" }).onfinish = () => {
      ghost.remove(); nrow.style.opacity = "";
      landed(nrow);
    };
    return;
  }
  const item = commit && target ? tgItem(row) : null;
  if (!item) { // zurück an den Platz gleiten
    const r = row.getBoundingClientRect();
    if (reduced()) return ghost.remove();
    ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: 260, easing: "cubic-bezier(.3, 1.3, .5, 1)", fill: "forwards" }).onfinish = () => ghost.remove();
    return;
  }
  const key = target.dataset.box, hr = target.querySelector(".imp-head").getBoundingClientRect();
  const before = snap(), rows = snapshotRows(), o = item.task || item.rem;
  let msg;
  if (key === META_LIST) { o.important = true; msg = T("Wichtig"); }
  else { o.list = key; msg = "→ " + listName(key); }
  saveTasks(); saveExtra();
  refreshTasks(rows); // die Zeile klappt an der alten Stelle zu, an der neuen klappt sie auf
  offerUndo(msg, before);
  if (reduced()) return ghost.remove();
  ghost.animate([{ transform: ghost.style.transform, opacity: 1 }, { transform: `translate(${hr.left + 16}px, ${hr.top + 4}px) scale(.45)`, opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () => ghost.remove(); // der Chip schrumpft in die Ziel-Box
  setTimeout(() => ghost.remove(), 500);
  const head = $view.querySelector(`.imp-box[data-box="${key}"] .imp-head`); // Ziel-Box nickt kurz
  head?.animate([{ transform: "scale(1)" }, { transform: "scale(1.03)", offset: .4 }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
}

// Abgelegte Zeile leuchtet in der Akzentfarbe auf und verblasst
function landed(r) {
  const c = "color-mix(in srgb, var(--seg-active) 22%, transparent)", o = "color-mix(in srgb, var(--seg-active) 0%, transparent)";
  const f = (bg, offset) => ({ background: bg, boxShadow: `-6px 0 0 ${bg}, 6px 0 0 ${bg}`, borderRadius: "8px", ...(offset ? { offset } : {}) }); // nur seitlich breiter: oben/unten schneidet die Liste ab
  r.animate([f(c), f(c, .35), f(o)], { duration: reduced() ? 900 : 1300, easing: "ease-out" });
}
function tgEnd(commit) {
  if (!tg) return;
  clearTimeout(tg.timer);
  if (tg.mode === "drag") {
    tgEndDrag(commit);
    taskGestureUntil = Date.now() + 350;
    markDragEnd(0); // verhindert, dass das Loslassen als Seitenwechsel-Wisch zählt
  }
  tg = null;
}
