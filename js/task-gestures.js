// Tasks: eine Zeile in eine andere Listen-Box ziehen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { EXTRA, saveExtra, saveTasks, snap, TASKS } from "core";
import { lastDragEnd, markDragEnd } from "dnd";
import { $view } from "dom";
import { reduced } from "sheet";
import { META_LIST, refreshTasks, snapshotRows } from "tasks";
import { offerUndo } from "undo";
// Touch: kurz halten, dann ziehen. Maus: senkrecht ziehen. Auf "Wichtig" abgelegt = als wichtig markieren, auf eine Liste = Liste wechseln.
export let taskGestureUntil = 0; // kurz nach einem Ziehen keinen Klick auf die Zeile auswerten
let tg = null;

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
addEventListener("pointerup", () => tgEnd(true));
addEventListener("pointercancel", () => tgEnd(false));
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
  tgDragMove(x, y);
}
function tgDragMove(x, y) {
  tg.ghost.style.transform = `translate(${x - tg.gx}px, ${y - tg.gy + 14}px) rotate(-1.2deg)`; // etwas unterhalb des Fingers, damit das Ziel sichtbar bleibt
  const box = document.elementFromPoint(x, y)?.closest(".imp-box");
  const from = tg.row.closest(".imp-box");
  const target = box && box !== from && !(box.dataset.box === META_LIST && tg.row.querySelector(".task-star.is-locked")) ? box : null; // ausgeblendete können nicht wichtig werden
  if (target !== tg.target) { tg.target?.classList.remove("is-drop"); target?.classList.add("is-drop"); tg.target = target; }
}
function tgEndDrag(commit) {
  const { row, ghost, target } = tg;
  target?.classList.remove("is-drop");
  row.classList.remove("is-drag-src");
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
  if (key === META_LIST) { o.important = true; msg = "Wichtig"; }
  else { o.list = key; msg = "→ " + key; }
  saveTasks(); saveExtra();
  refreshTasks(rows); // die Zeile klappt an der alten Stelle zu, an der neuen klappt sie auf
  offerUndo(msg, before);
  if (reduced()) return ghost.remove();
  ghost.animate([{ transform: ghost.style.transform, opacity: 1 }, { transform: `translate(${hr.left + 16}px, ${hr.top + 4}px) scale(.45)`, opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () => ghost.remove(); // der Chip schrumpft in die Ziel-Box
  setTimeout(() => ghost.remove(), 500);
  const head = $view.querySelector(`.imp-box[data-box="${key}"] .imp-head`); // Ziel-Box nickt kurz
  head?.animate([{ transform: "scale(1)" }, { transform: "scale(1.03)", offset: .4 }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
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
