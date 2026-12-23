// Zeitrad (Stunde : Minute in 5er-Schritten) statt des Browser-Pickers: Plus- und Aufgaben-Menü (sheet.js), Einstellungen (settings.js)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { pad2 } from "core";
export const ROW = 32; // Zeilenhöhe
const TP_REPS = 9, TP_MID = 4; // endlos: so viele Durchläufe stehen untereinander, der mittlere ist der Start
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// hours > 0: nur volle Stunden 0 … hours-1, ohne Minutenrad (Tag im Plan: 0–24)
export function wheelHTML(hhmm, hours = 0) {
  const [h, m] = hhmm.split(":").map(Number), mi = Math.round(m / 5) % 12, hl = hours || 24;
  const col = (len, step, cur) => Array.from({ length: len * TP_REPS }, (_, n) => { const v = (n % len) * step; return `<div class="tp-i${n === TP_MID * len + cur / step ? " is-sel" : ""}" data-v="${v}">${pad2(v)}</div>`; }).join("");
  return `<div class="tp-wheel"><div class="tp-band"></div>
      <div class="tp-col" data-k="h" data-idx="${TP_MID * hl + h}">${col(hl, 1, h)}</div>${hours ? "" : `<b class="tp-colon">:</b><div class="tp-col" data-k="m" data-idx="${TP_MID * 12 + mi}">${col(12, 5, mi * 5)}</div>`}
    </div>`;
}
// Räder in root an ihre Stelle drehen; nach dem Drehen meldet onPick(col, idx) die neue Zeile (Wert: col.children[idx].dataset.v). ok(col) = false: nichts melden (Rad gehört zu einem schon ersetzten Feld)
export function initWheels(root, onPick, ok = () => true) {
  root.querySelectorAll(".tp-col").forEach(col => {
    col.scrollTop = Number(col.dataset.idx) * ROW;
    col._idx = Number(col.dataset.idx); col._pick = onPick; col._ok = ok;
    col.addEventListener("scroll", () => { clearTimeout(col._t); col._t = setTimeout(() => commit(col), 80); }, { passive: true });
  });
}
function commit(col) {
  if (!col.isConnected || !col._ok(col)) return;
  const len = col.children.length / TP_REPS, idx = Math.max(0, Math.min(col.children.length - 1, Math.round(col.scrollTop / ROW)));
  if (idx === col._idx) return; // nicht bewegt (z. B. die Ausgangslage beim Öffnen)
  col._idx = idx;
  col._pick(col, idx);
  if (idx < 3 * len || idx >= 6 * len) { // zu weit vom Mittelpunkt: unsichtbar in die mittlere Runde springen
    const to = TP_MID * len + idx % len;
    col._idx = to;
    col.scrollTop = to * ROW;
    [...col.children].forEach((c, i) => c.classList.toggle("is-sel", i === to));
  }
}
// Tipp auf eine Zeile: dorthin gleiten (commit übernimmt); steht sie schon in der Mitte, gleich übernehmen
let noClick = 0;
export function pickRow(item) {
  if (Date.now() < noClick) return;
  const col = item.parentElement, i = [...col.children].indexOf(item);
  if (i === Math.round(col.scrollTop / ROW)) { col._idx = i; col._pick(col, i); }
  else col.scrollTo({ top: i * ROW, behavior: "smooth" });
}
// Maus: Rad ziehen (Touch scrollt ohnehin; beim Ziehen ohne Einrasten, beim Loslassen mit Schwung auf die nächste Zeile) und Mausrad (eine Raste = eine Zeile, Touchpad ca. 40 px). Einmal je Fenster (host) anmelden.
export function wheelInput(host) {
  let drag = null;
  host.addEventListener("pointerdown", e => {
    const col = e.target.closest(".tp-col");
    if (!col || e.pointerType !== "mouse" || e.button !== 0) return;
    e.preventDefault(); // keine Textauswahl
    drag = { col, id: e.pointerId, y0: e.clientY, top0: col.scrollTop, moved: false, v: 0, ly: e.clientY, lt: performance.now() };
  });
  host.addEventListener("pointermove", e => {
    const d = drag;
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 3) return;
    if (!d.moved) { d.moved = true; d.col.style.scrollSnapType = "none"; d.col.classList.add("is-drag"); d.col.setPointerCapture(d.id); } // erst beim Ziehen festhalten: sonst landet ein einfacher Klick auf der Spalte statt auf der Zahl
    const now = performance.now();
    d.v = (e.clientY - d.ly) / Math.max(1, now - d.lt); d.ly = e.clientY; d.lt = now; // px/ms, letzter Abschnitt
    d.col.scrollTop = d.top0 - dy;
  });
  const end = () => {
    const d = drag; drag = null;
    if (!d?.moved) return;
    d.col.classList.remove("is-drag");
    const fresh = performance.now() - d.lt < 80 ? d.v : 0, len = d.col.children.length;
    const idx = Math.max(0, Math.min(len - 1, Math.round((d.col.scrollTop - fresh * 160) / ROW))); // Schwung: schnell losgelassen dreht es ein Stück weiter
    d.col.scrollTo({ top: idx * ROW, behavior: reduced() ? "auto" : "smooth" });
    setTimeout(() => { d.col.style.scrollSnapType = ""; }, 400);
    noClick = Date.now() + 300; // der Klick nach dem Ziehen wählt keine Zeile
  };
  host.addEventListener("pointerup", end);
  host.addEventListener("pointercancel", end);
  host.addEventListener("wheel", e => {
    const col = e.target.closest(".tp-col");
    if (!col || e.ctrlKey) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    col._acc = (Math.abs(px) >= 50 ? 0 : col._acc || 0) + px; // Mausrad (große Schritte): jede Raste zählt sofort
    const n = Math.abs(px) >= 50 ? Math.sign(px) : Math.trunc(col._acc / 40);
    if (!n) return;
    col._acc -= n * 40;
    const len = col.children.length, cur = col._to ?? Math.round(col.scrollTop / ROW), to = Math.max(0, Math.min(len - 1, cur + n));
    col._to = to; clearTimeout(col._toT); col._toT = setTimeout(() => { col._to = null; }, 250); // schnelles Drehen: Ziel zählt weiter, auch wenn das Gleiten noch läuft
    col.scrollTo({ top: to * ROW, behavior: reduced() ? "auto" : "smooth" });
  }, { passive: false });
}
