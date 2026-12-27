// Rückgängig: Hinweis mit Knopf (5 Sekunden), Strg+Z und Esc. Merkt bis zu 40 Schritte.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { EVREFS, isoDay, restoreSnap, snap } from "core";
import { detailOpen, undoDetail } from "detail";
import { $view, tabs } from "dom";
import { T } from "i18n";
import { monthOpen } from "month";
import { panelOpen, renderPanel } from "panels";
import { searchOpen } from "search";
import { settingsOpen } from "settings";
import { reduced, sheetOpen } from "sheet";
import {
  $tray,
  glideEvent,
  hideCoveredHours,
  renderTray,
  show,
  SPRING,
  trayOpen
} from "shell";
import { animateRowChanges, restoreLock, snapshotRows } from "tasks";
// Rückgängig: Zustand vor jedem Löschen/Verschieben/Abhaken merken. Der Hinweis mit dem Knopf bleibt 5 Sekunden, Strg+Z geht dahinter beliebig oft zurück (bis zu 40 Schritte)
const UNDO_STACK = [], UNDO_MAX = 40;
let undoBefore = null, undoTimer, $undo = null;
export function hideUndo() {
  clearTimeout(undoTimer); undoBefore = null;
  const t = $undo; $undo = null;
  if (t) t.style.pointerEvents = "none"; // blockiert beim Ausblenden keine Chips darunter
  if (t) setTimeout(() => t.remove(), 400); // Absicherung, falls onfinish nie feuert
  if (t) t.animate([{ opacity: 1, transform: "translate(-50%, 0)" }, { opacity: 0, transform: "translate(-50%, 8px)" }], { duration: 180, fill: "forwards" }).onfinish = () => t.remove();
}
// Platz des Hinweises: mittig über der Leiste, oberhalb des Plus-Knopfs (ragt 23 px heraus), in Reichweite des Daumens. Ohne sichtbare Leiste: oben (CSS)
export function placeUndo(t) {
  const bar = document.querySelector(".bar")?.getBoundingClientRect();
  if (bar && bar.height && bar.top > 100) t.style.setProperty("--undo-top", `${bar.top - 23 - 12 - t.offsetHeight}px`);
}
const ENTER = [{ opacity: 0, transform: "translate(-50%, 10px)" }, { opacity: 1, transform: "translate(-50%, 0)" }];
// before: Zustand aus snap() oder eine Funktion, die den alten Zustand selbst wiederherstellt
// Kurzer Hinweis (wie die Rückgängig-Leiste, aber ohne Knopf)
export function showNote(msg) {
  document.querySelectorAll(".undo.is-note").forEach(n => n.remove());
  const t = Object.assign(document.createElement("div"), { className: "undo is-note", innerHTML: `<span>${msg}</span>` });
  document.body.appendChild(t); placeUndo(t);
  if (!reduced()) t.animate(ENTER, { duration: 220, easing: "ease-out" });
  setTimeout(() => t.remove(), 3500);
}
export function offerUndo(msg, before) {
  hideUndo();
  undoBefore = before;
  UNDO_STACK.push(typeof before === "string" ? { before, after: snap() } : before); if (UNDO_STACK.length > UNDO_MAX) UNDO_STACK.shift();
  const t = $undo = document.createElement("div");
  t.className = "undo";
  t.innerHTML = `<span>${msg}</span><button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>${T("Rückgängig")}</button>`;
  t.querySelector("button").addEventListener("click", doUndo);
  document.body.appendChild(t); placeUndo(t);
  t.animate(ENTER, { duration: 220, easing: "ease-out" });
  // Berühren oder Maus darüber hält den Ablauf an (auch die Fläche des Knopfs, CSS .is-held); danach läuft der Rest weiter
  let left = 5000, since = Date.now();
  undoTimer = setTimeout(hideUndo, left);
  t.addEventListener("pointerenter", () => { if ($undo !== t || t.classList.contains("is-held")) return; clearTimeout(undoTimer); left -= Date.now() - since; t.classList.add("is-held"); });
  t.addEventListener("pointerleave", () => { if ($undo !== t || !t.classList.contains("is-held")) return; t.classList.remove("is-held"); since = Date.now(); undoTimer = setTimeout(hideUndo, Math.max(left, 0)); });
}
function doUndo() {
  const prev = UNDO_STACK.pop(); // der jüngste noch nicht zurückgenommene Zustand
  if (!prev) return;
  if (typeof prev === "function") { hideUndo(); prev(); return; } // eigene Wiederherstellung (z. B. Einstellungen): die Funktion zeichnet selbst neu
  restoreLock(); // Tastatur-Sperre: der wiederhergestellte Eintrag ist danach markiert
  const had = new Set([...$tray.querySelectorAll("[data-task]")].map(c => c.dataset.task)); // Chips, die schon in der Leiste lagen
  const rowsBefore = snapshotRows(); // Zeilen in den Listen-Boxen vor dem Rückgängig (verschwundene klappen zu, neue auf)
  // Wochenansicht: welcher Eintrag lag vorher wo (für den gleitenden Rückweg). key = welcher Eintrag, at = Tag und Uhrzeit
  const evInfo = el => { const e = EVREFS[+el.dataset.ev]; return e ? { k: [e.title, e.calendar, e.reminder ? 1 : 0, e.task ? e.task.id : ""].join("|"), at: isoDay(e.day) + " " + (e.start || "") } : null; };
  const oldEv = new Map();
  $view.querySelectorAll(".g-event").forEach(el => { const i = evInfo(el); if (i) (oldEv.get(i.k) || oldEv.set(i.k, []).get(i.k)).push({ at: i.at, r: el.getBoundingClientRect() }); });
  restoreSnap(prev.before, prev.after); // nur die eigene Änderung, nicht den ganzen alten Stand
  hideUndo();
  if (panelOpen) renderPanel(); // offenes Fenster (Altlasten, Lücken füllen) zeigt den alten Stand wieder
  if (trayOpen) {
    renderTray();
    if (!reduced()) $tray.querySelectorAll("[data-task]").forEach(c => { // zurückgekehrter Chip: dezentes Aufpoppen
      if (had.has(c.dataset.task)) return;
      const row = c.parentElement, r = c.getBoundingClientRect(), rr = row.getBoundingClientRect(); // nur die Leiste seitlich scrollen (scrollIntoView verschob sonst die festen Container und damit die Trefferflächen)
      if (r.left < rr.left) row.scrollLeft -= rr.left - r.left + 8; else if (r.right > rr.right) row.scrollLeft += r.right - rr.right + 8;
      c.animate([{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "scale(1.04)", offset: .65 }, { opacity: 1, transform: "none" }], { duration: 320, easing: "ease-out" }); // sanftes Aufpoppen an Ort und Stelle
    });
  }
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  undoDetail(prev.before, prev.after); // offene Details zeigen den alten Stand wieder
  animateRowChanges(rowsBefore);
  if (!reduced() && $view.querySelector(".gantt")) { // Einträge gleiten von ihrer alten an die wiederhergestellte Position, wiederkehrende (z. B. „Done“ rückgängig) federn auf
    const fresh = [...$view.querySelectorAll(".g-event")].map(el => ({ el, ...evInfo(el), n: el.getBoundingClientRect() })).filter(x => x.k);
    const rest = fresh.filter(x => { // unverändert gebliebene Einträge (gleicher Tag, gleiche Uhrzeit) bleiben ruhig
      const pool = oldEv.get(x.k), i = pool ? pool.findIndex(o => o.at === x.at) : -1;
      if (i >= 0) { pool.splice(i, 1); return false; }
      return true;
    });
    const froms = [];
    rest.forEach(x => {
      const pool = oldEv.get(x.k);
      if (!pool?.length) { // vorher nicht da: aufploppen wie beim Wochenwechsel
        const o = getComputedStyle(x.el).opacity;
        x.el.animate([{ opacity: 0, transform: "scale(.4)" }, { opacity: o, offset: .2 }, { opacity: o, transform: "none" }], { duration: 700, easing: SPRING });
        return;
      }
      let bi = 0, bd = Infinity;
      pool.forEach((o, i) => { const d = Math.hypot(o.r.left - x.n.left, o.r.top - x.n.top); if (d < bd) { bd = d; bi = i; } });
      const o = pool.splice(bi, 1)[0].r;
      froms.push(o);
      glideEvent(x.el, o);
    });
    if (froms.length) hideCoveredHours(froms); // Ausgangsorte bleiben verdeckt, bis die Einträge angekommen sind
  }
}
document.addEventListener("keydown", e => { // Esc bei sichtbarem Rückgängig-Hinweis: rückgängig machen (vor allen anderen Esc-Aktionen, außer ein Fenster ist offen)
  if (e.key !== "Escape" || !undoBefore || !$undo || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (monthOpen || sheetOpen || detailOpen || panelOpen || searchOpen || settingsOpen) return; // Esc schließt dann das Fenster bzw. die Einstellungen
  e.preventDefault(); e.stopImmediatePropagation(); doUndo();
}, true);
document.addEventListener("keydown", e => { // Strg+Z geht beliebig oft zurück (auch nachdem der Hinweis verschwunden ist), nicht in Eingabefeldern und nicht bei offenen Fenstern
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && UNDO_STACK.length && !/INPUT|TEXTAREA/.test(e.target.tagName) && !(sheetOpen || detailOpen || panelOpen || searchOpen || monthOpen || settingsOpen)) { e.preventDefault(); doUndo(); }
});
