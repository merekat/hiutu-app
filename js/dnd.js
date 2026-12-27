// Drag & Drop in der Woche (verschieben, verlängern, aus der Ablage einplanen, neuer Eintrag per Ziehen)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { agendaDay, planRight, tp } from "agenda";
import { CAL_ICONS } from "cals";
import {
  addDays,
  esc,
  EVREFS,
  EXTRA,
  HIDE,
  HOLD_MS,
  isoDay,
  mins,
  mondayOf,
  pad2,
  parseDay,
  sameDay,
  saveExtra,
  saveHide,
  saveTasks,
  snap,
  TASKS
} from "core";
import { askScope, detailOpen } from "detail";
import { $view, tabs } from "dom";
import { iconHTML } from "icons";
import { monthOpen } from "month";
import { panelOpen } from "panels";
import { searchOpen } from "search";
import { settingsOpen } from "settings";
import { openSheet, reduced, sheetOpen } from "sheet";
import {
  $tray,
  glideEvent,
  hideCoveredHours,
  planTask,
  goTo,
  planTemplate,
  shiftWeek,
  show,
  trayOpen
} from "shell";
import { tgCancel } from "task-gestures";
import { nextDue } from "tasks";
import { TEMPLATES } from "templates";
import { T } from "i18n";
import { hideUndo, offerUndo, placeUndo } from "undo";
import { pct, SPAN, T_END, T_START, weekOffset } from "views";
// ---------- Verschieben per Drag & Drop (Termine und Erinnerungen) ----------
// Touch: gedrückt halten, dann ziehen. Maus: einfach ziehen. Am Rand kurz verweilen = Woche wechseln.
export const SNAP = 15;
// Über und unter dem Plan geht die Zeit weiter: Der Platz bis zum oberen Bildschirmrand steht für T_START bis 0:00, der bis zur Unterkante der Menüleiste für T_END bis 23:45.
// Dort wird also schneller verschoben (nie langsamer als im Raster). over = Minuten, um die der Beginn bei normaler Übersetzung vor T_START läge, room = Platz über dem Raster in Pixeln (unabhängig davon, wo der Termin gegriffen ist).
const REACH = 2 / 3, EARLY_REACH = .5; // 23:45 nach zwei Dritteln des Wegs zur Unterkante der Menüleiste, 0:00 nach der Hälfte des Platzes über dem Raster
export function earlyBeyond(over, room, b) {
  const t0 = T_START * 60, gain = Math.max(1, t0 / Math.max(1, room * EARLY_REACH * SPAN / b.height));
  return Math.max(0, t0 - Math.round(over * gain / SNAP) * SNAP); // over ungerundet: erst nach der Übersetzung runden, sonst springt die Zeit um ein Vielfaches von 15 Minuten
}
export function lateBeyond(y, b) { // Minuten über T_END hinaus, Finger unter dem Raster
  if (y <= b.bottom) return 0;
  const limit = document.querySelector(".bar")?.getBoundingClientRect().bottom || innerHeight - 8;
  const perPx = SPAN / b.height, need = 1440 - SNAP - T_END * 60, gain = Math.max(1, need / Math.max(1, (limit - b.bottom) * REACH * perPx));
  return Math.min(need, Math.round((y - b.bottom) * perPx * gain / SNAP) * SNAP);
}
export const fmtMin = m => m >= 1440 ? "24:00" : `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
export const shownMonday = () => addDays(mondayOf(new Date()), weekOffset * 7);
export const gridDay = i => $view.querySelector(".agenda") ? agendaDay() : addDays(shownMonday(), i); // Tag einer Rasterspalte: im Tagesplan der Agenda der gezeigte Tag
export let dnd = null, suppressClickUntil = 0, lastDragEnd = 0;
export const blockClicks = ms => { suppressClickUntil = Date.now() + ms; }; // kurz keine Klicks auswerten (nach einem Ziehen oder Wischen)
export const markDragEnd = (clickGap = 400) => { lastDragEnd = Date.now(); suppressClickUntil = Date.now() + clickGap; }; // das Loslassen zählt weder als Seitenwechsel-Wisch noch als Klick

// Tag, dessen Mitte am nächsten liegt: Zwischen den Tagen ist ein schmaler Spalt, auch dort zählt der Nachbar
export const nearestCol = (rects, x) => { const d = rects.map(r => Math.abs(x - (r.left + r.right) / 2)); return d.indexOf(Math.min(...d)); };
// Touch: Der Beginn liegt LIFT über dem Finger, sonst verdeckt der Finger den Termin und die Ablagestelle. Wer einen langen Termin weit unten greift, hat den Beginn ohnehin über dem Finger (grab).
// Der Abstand wächst mit den ersten Pixeln der Bewegung (far): Halten ohne Ziehen ändert nichts. Zum unteren Bildschirmrand hin schrumpft er, sonst wären die späten Zeiten nicht erreichbar
const LIFT = 48;
export function fingerLift(y, far, grab, bottom, screen) {
  const full = Math.max(0, LIFT - grab) * Math.min(1, far / 24), y0 = bottom - 120;
  return full * (1 - Math.max(0, Math.min(1, (y - y0) / Math.max(1, screen - 10 - y0))));
}
// Höhe der Griffzone an der Unterkante (Ende ändern). Am Handy gehören die oberen MOVE_MIN Pixel immer dem Verschieben: Kurze Termine trifft der Finger nicht genau genug, ihr Ende ändert man im Eingabefenster
const MOVE_MIN = 40;
export const resizeGrip = (h, touch) => touch ? Math.max(0, Math.min(14, h - MOVE_MIN)) : Math.min(14, h / 3);
// Offene Leiste (Vorlagen, Tasks) samt Menü darunter: Dort loslassen legt nichts ab, sondern bricht ab. Ohne offene Leiste geht die Zeit dort weiter (lateBeyond)
const trayTop = () => trayOpen ? $tray.getBoundingClientRect().top : Infinity;
function dragTarget(x, y) {
  const body = $view.querySelector(".g-body");
  if (!body) return null;
  const b = body.getBoundingClientRect();
  if (x < b.left - 24 || x > b.right + 24) return null; // seitlich außerhalb = abbrechen. Oben und unten nie: dort geht die Zeit weiter (earlyBeyond, lateBeyond)
  const cols = [...body.querySelectorAll(".g-col")];
  const i = nearestCol(cols.map(c => c.getBoundingClientRect()), x);
  if (dnd.touch && !dnd.sticky) y -= fingerLift(y, dnd.far, dnd.grabDy, b.bottom, Math.min(innerHeight, trayTop()));
  // Minute unter dem Finger minus Griffabstand. Kurz vor dem Ende des Rasters schrumpft der Griffabstand, damit auch lange oder unten gegriffene Termine
  // bis zum Ende des Plans (Einstellung, T_END) abgelegt werden können, ohne dass der Finger das Raster verlässt. Im Raster bleibt der Beginn zwischen
  // Anfang und Ende des Plans; über den Anfang geschoben folgt die Zeit weiter dem Finger (earlyBeyond), unter das Ende ebenso (lateBeyond), bis 0:00 bzw. 23:45.
  const fm = T_START * 60 + (Math.min(y, b.bottom) - b.top) / b.height * SPAN, g = Math.max(0, dnd.grabDy) / b.height * SPAN, W = g + 45, end = T_END * 60;
  const exact = fm - g * Math.min(1, Math.max(0, (end - fm) / W)), raw = Math.round(exact / SNAP) * SNAP; // ungekappt: liegt er vor T_START, ist der Beginn des Termins über den oberen Rand geschoben
  const t0 = T_START * 60; // Beginn über den oberen Rand geschoben: Zeit folgt weiter dem Finger (earlyBeyond), bis 0:00 am oberen Bildschirmrand
  let start = (exact < t0 ? earlyBeyond(t0 - exact, b.top, b) : Math.min(raw, end) + lateBeyond(y, b));
  start = Math.max(0, Math.min(start, 1440 - SNAP)); // reicht der Termin über Mitternacht, endet er am nächsten Tag (applyMove)
  return { i, start, raw, col: cols[i] };
}

function startDrag() {
  if (!dnd || dnd.active) return;
  clearTimeout(dnd.timer);
  dnd.active = true;
  navigator.vibrate?.(12);
  if (dnd.resize) { // Unterkante ziehen: Termin verlängern/verkürzen
    dnd.tip = Object.assign(document.createElement("div"), { className: "g-tip" });
    document.body.appendChild(dnd.tip);
    document.body.classList.add("is-dnd");
    const x = dnd.x ?? dnd.x0, y = dnd.y ?? dnd.y0; // Hinweis gleich mit dem bisherigen Ende am Finger (sonst stünde er leer oben links, bis sich der Finger bewegt)
    dnd.tip.textContent = dnd.ev.end; dnd.tip.style.transform = `translate(${x}px, ${Math.max(4, y - 36)}px) translateX(-50%)`;
    return;
  }
  const g = dnd.el.cloneNode(true);
  g.classList.add("g-ghost");
  g.removeAttribute("data-ev");
  Object.assign(g.style, { position: "fixed", left: "0", top: "0", right: "auto", bottom: "auto", width: dnd.w + "px", height: dnd.h + "px" });
  dnd.ghost = g;
  dnd.tip = Object.assign(document.createElement("div"), { className: "g-tip" });
  dnd.drop = Object.assign(document.createElement("div"), { className: "g-drop" }); // ohne helle Ebene (.dl): die Kante trägt eigene Streifen in Hintergrundfarbe (style.css)
  if (dnd.el.dataset.cal) dnd.drop.dataset.cal = dnd.el.dataset.cal; // Ablage-Linie in der Farbe des Kalenders (design.css, --drop)
  document.body.append(g, dnd.tip);
  dnd.el.classList.add("is-dragging-src");
  document.body.classList.add("is-dnd");
  if (dnd.touch && dnd.ev) { const r = dnd.el.getBoundingClientRect(); g.style.transform = `translate(${r.left}px, ${r.bottom - dnd.h}px)`; g.offsetWidth; g.classList.add("is-snap"); } // gleitet vom alten Platz los
  if (!dnd.sticky) dragMove(dnd.x0, dnd.y0); // Start durch langes Drücken (Touch): der Chip sitzt gleich unter dem Finger, nicht in der Bildschirmecke, bis die erste Bewegung kommt
}

function resizeMove(x, y) {
  const body = $view.querySelector(".g-body");
  if (!body) return;
  const b = body.getBoundingClientRect(), startM = mins(dnd.ev.start);
  let end = T_START * 60 + Math.round(((y - b.top) / b.height * SPAN) / SNAP) * SNAP;
  end = dnd.end = Math.max(startM + SNAP, Math.min(end, T_END * 60));
  dnd.el.style.height = Math.max(8, Math.round(b.top + pct(end) / 100 * b.height - dnd.top - 2)) + "px";
  dnd.tip.textContent = fmtMin(end);
  dnd.tip.style.transform = `translate(${x}px, ${Math.max(4, y - (dnd.touch ? 84 : 36))}px) translateX(-50%)`; // Touch: über der Fingerkuppe
}

// Ablage-Markierung über dunklen Terminen: nur die Teile, die wirklich vor einem dunklen Termin liegen, werden hell (Ebene .dl, per clip-path auf diese Stellen beschnitten)
export function markDark(drop, scope) {
  const dl = drop.querySelector(".dl");
  if (!dl) return;
  const lum = c => { const m = c.match(/[\d.]+/g) || []; return m.length < 3 ? 1 : (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
  const alpha = c => { const m = c.match(/[\d.]+/g) || []; return m.length > 3 ? +m[3] : 1; };
  const dr = drop.getBoundingClientRect(), isLine = !drop.classList.contains("is-block"), parts = [];
  scope.querySelectorAll(".g-event:not(.is-reminder):not(.is-origin):not(.is-dragging-src)").forEach(el => {
    const bg = getComputedStyle(el).backgroundColor;
    if (alpha(bg) <= .6 || lum(bg) >= .42) return;
    const r = el.getBoundingClientRect(), x0 = Math.max(r.left, dr.left), x1 = Math.min(r.right, dr.right);
    if (x1 <= x0) return;
    let y0, y1;
    if (isLine) { if (dr.top < r.top || dr.top > r.bottom) return; y0 = -14; y1 = 16; } // Linie: Streifen samt Punkten
    else { y0 = Math.max(r.top, dr.top) - dr.top; y1 = Math.min(r.bottom, dr.bottom) - dr.top; if (y1 <= y0) return; }
    let a = x0 - dr.left, b = x1 - dr.left;
    if (isLine) { if (a <= 12) a = -14; if (dr.right - x1 <= 12) b = dr.width + 14; } // reicht der Termin fast bis zum Linienende, wird auch der Endpunkt hell
    parts.push(`M${a.toFixed(1)} ${y0.toFixed(1)}h${(b - a).toFixed(1)}v${(y1 - y0).toFixed(1)}h${(a - b).toFixed(1)}z`);
  });
  dl.style.clipPath = parts.length ? `path("${parts.join("")}")` : "";
  dl.classList.toggle("on", parts.length > 0);
}
// Neigung des gezogenen Chips richtet sich nach der Mausposition in der Spalte des Tages: links in der Spalte nach rechts, rechts nach links (bis ±4°). Ohne Spalte: Mitte des Bildschirms.
export const dragTilt = (x, r) => (Math.max(0, Math.min(1, (x - (r ? r.left : 0)) / (r ? r.width : innerWidth))) * 2 - 1) * -4;
// Der Chip folgt der Maus sofort, seine Neigung gleitet weich zum Zielwinkel (wechselt man die Spalte, springt sie nicht)
export function applyGhost(o, base, tilt) {
  o.gBase = base; o.gTarget = tilt;
  if (o.gTilt == null || reduced()) o.gTilt = tilt;
  if (o.gRaf) return;
  const step = () => {
    o.gRaf = 0;
    if (!o.ghost?.isConnected) return;
    o.gTilt += (o.gTarget - o.gTilt) * .2;
    if (Math.abs(o.gTarget - o.gTilt) < .05) o.gTilt = o.gTarget; else o.gRaf = requestAnimationFrame(step);
    o.ghost.style.transform = `${o.gBase} rotate(${o.gTilt}deg)`;
  };
  step();
}
function dragMove(x, y) {
  if (dnd.resize) return resizeMove(x, y);
  dnd.x = x; dnd.y = y; dnd.far = Math.max(dnd.far || 0, Math.hypot(x - dnd.x0, y - dnd.y0));
  const lift = 25; // der gezogene Chip (Ablage, Termin, Erinnerung) hängt unter dem Zielpunkt, damit er die Markierung im Kalender nicht verdeckt
  dnd.home = y >= trayTop();
  if (!dnd.home) dnd.left = true;
  const t = dnd.target = dnd.home ? null : dragTarget(x, y);
  if (t && dnd.firstStart == null) dnd.firstStart = t.start; // Ausgangslage (bei Terminen vor 8 Uhr nicht der echte Start): dort loslassen = nichts ändern
  const snapped = dnd.touch && !!dnd.ev; // Touch: der Termin sitzt schon beim Ziehen an seiner neuen Stelle im Raster (unten), statt am Finger zu hängen
  if (!snapped) applyGhost(dnd, `translate(${x - dnd.grabDx}px, ${y - dnd.grabDy + lift}px) scale(1.05)`, dragTilt(x, t?.col.getBoundingClientRect()));
  else if (!t) dnd.ghost.style.transform = `translate(${x - dnd.w / 2}px, ${y - dnd.h - 40}px)`; // seitlich hinaus: Ablegen bricht ab
  dnd.ghost.classList.toggle("is-out", snapped && !t);
  if (!t) { dnd.drop.remove(); dnd.drop2?.remove(); dnd.tip.hidden = !(dnd.home && dnd.left);
    if (!dnd.tip.hidden) { // zurück in der Leiste: sagen, was das Loslassen tut (nicht schon beim Aufnehmen)
      dnd.tip.textContent = T("Abbrechen");
      const hw = dnd.tip.offsetWidth / 2;
      dnd.tip.style.transform = `translate(${Math.max(hw + 4, Math.min(innerWidth - hw - 4, x))}px, ${y - (dnd.touch ? 84 : 36)}px) translateX(-50%)`;
    }
  }
  else {
    if (dnd.drop.parentNode !== t.col) t.col.appendChild(dnd.drop);
    const vs = Math.min(Math.max(t.start, T_START * 60), T_END * 60), ve = Math.min(t.start + dnd.dur, 1440, T_END * 60), block = ve > vs; // sichtbarer Teil im Raster (vor 8 Uhr: oben abgeschnitten, ganz davor: nur eine Linie am oberen Rand)
    dnd.drop.classList.toggle("is-line", !block); // ohne Dauer (Task, Erinnerung): nur eine Linie statt eines Blocks
    Object.assign(dnd.drop.style, { top: pct(vs) + "%", height: block ? (ve - vs) / SPAN * 100 + "%" : "" });
    dnd.drop.classList.toggle("is-block", block);
    markDark(dnd.drop, $view); // vor dunklen Terminen: helles Violett
    // Reicht der Termin über Mitternacht, zeigt der nächste Tag den Rest (wie nach dem Ablegen); liegt der ganz vor dem Raster: Linie am oberen Rand
    const over = t.start + dnd.dur - 1440, next = over > 0 && $view.querySelectorAll(".g-body .g-col")[t.i + 1];
    if (next) {
      const d2 = dnd.drop2 ||= Object.assign(document.createElement("div"), { className: "g-drop" });
      if (d2.parentNode !== next) next.appendChild(d2);
      const vs2 = T_START * 60, ve2 = Math.min(over, T_END * 60), block2 = ve2 > vs2;
      d2.classList.toggle("is-line", !block2); d2.classList.toggle("is-block", block2);
      Object.assign(d2.style, { top: pct(vs2) + "%", height: block2 ? (ve2 - vs2) / SPAN * 100 + "%" : "" });
      markDark(d2, $view);
    } else dnd.drop2?.remove();
    dnd.tip.hidden = false;
    dnd.tip.textContent = fmtMin(t.start); // nur der Start, kein Wochentag, kein Ende
    const dr = dnd.drop.getBoundingClientRect(), r = t.col.getBoundingClientRect(), th = dnd.tip.offsetHeight || 22, hw = (dnd.tip.offsetWidth || 50) / 2;
    if (snapped) Object.assign(dnd.ghost.style, { width: r.width + "px", height: (dnd.ev.reminder ? dnd.h : Math.max(dr.height, 14)) + "px", transform: `translate(${r.left}px, ${dr.top}px)` });
    const cx = Math.max(hw + 4, Math.min(innerWidth - hw - 4, r.left + r.width / 2)); // immer mittig im Tag (nicht an der Mausposition), am Bildschirmrand begrenzt
    dnd.tip.style.transform = `translate(${cx}px, ${Math.max(4, Math.min(dr.top - th - 15, dnd.touch ? y - th - 70 : Infinity))}px) translateX(-50%)`; // ein Stück über dem Start, am Handy immer deutlich über dem Finger (sonst verdeckt er die Zeit)
  }
  const dir = dnd.home ? 0 : x < 16 ? -1 : x > innerWidth - 16 ? 1 : 0; // Rand halten = Woche wechseln
  if (!dir) { dnd.edgeDir = 0; clearTimeout(dnd.edgeTimer); }
  else if (dnd.edgeDir !== dir) {
    dnd.edgeDir = dir;
    clearTimeout(dnd.edgeTimer);
    const hop = () => { if (!dnd) return; shiftWeek(dir); dragMove(dnd.x, dnd.y); dnd.edgeTimer = setTimeout(hop, 900); };
    dnd.edgeTimer = setTimeout(hop, 650);
  }
}

function endDrag(drop) {
  if (!dnd) return;
  const d = dnd;
  dnd = null;
  clearTimeout(d.timer);
  clearTimeout(d.edgeTimer);
  if (!d.active) return;
  const gr = d.ghost?.getBoundingClientRect(); // Ort, an dem der Chip losgelassen wurde: von dort gleitet der Eintrag an seinen Platz
  d.ghost?.remove(); d.tip.remove(); d.drop?.remove(); d.drop2?.remove();
  d.el.classList.remove("is-dragging-src");
  if (d.sticky) { d.el.remove(); d.hint?.remove(); d.origin?.classList.remove("is-dragging-src"); }
  document.body.classList.remove("is-dnd");
  lastDragEnd = Date.now();
  suppressClickUntil = Date.now() + 400;
  if (d.sticky && !(drop && d.target)) return d.onCancel?.(); // aufgenommen, aber abgebrochen
  if (d.resize) {
    if (!drop || d.end == null || d.end === mins(d.ev.end)) { d.el.style.height = d.h0; return; }
    return moveEvent(d.ev, d.ev.day, mins(d.ev.start), d.end);
  }
  const t = drop && d.target;
  if (!t) return;
  const day = gridDay(t.i), title = (d.task || d.tpl || d.ev).title;
  if (d.task) planTask(d.task, day, t.start);
  else if (d.tpl) planTemplate(d.tpl, day, t.start);
  else if (isoDay(day) === isoDay(d.ev.day) && (t.start === mins(d.ev.start) || t.start === d.firstStart && (!d.touch || d.far < 8))) { if (gr && d.el.isConnected && !reduced()) glideEvent(d.el, gr, 300); return; } // keine Änderung: zurück an den Platz
  else moveEvent(d.ev, day, t.start); // Dauer bleibt; reicht er über Mitternacht, endet er am nächsten Tag (applyMove)
  landAt(title, day, t.start, gr);
}
// Nach dem Ablegen: der Eintrag gleitet vom Loslass-Ort an seinen neuen Platz (wie beim Rückgängigmachen)
function landAt(title, day, start, from) {
  if (!from || reduced()) return;
  const el = [...$view.querySelectorAll(".g-event")].find(x => { const e = EVREFS[+x.dataset.ev]; return e && e.title === title && sameDay(e.day, day) && e.start && mins(e.start) === start; });
  if (!el) return;
  glideEvent(el, from, 340);
  hideCoveredHours([from]);
}

// Eigene Einträge ohne Wiederholung werden direkt verschoben. Bei Serien und Platzhaltern wird nur dieses
// Vorkommen herausgelöst: das Original verschwindet, an der neuen Stelle entsteht ein einzelner Eintrag.
export function moveEvent(ev, day, startMin, endMin, quiet = false) { // quiet: ohne „Rückgängig“-Meldung
  if (ev.ro) return; // abonnierter Kalender
  if (ev.task) { // Aufgabe im Kalender: Datum und Uhrzeit der Aufgabe ändern; wiederkehrende: erst fragen, nur dieses Mal oder die ganze Serie
    if (ev.task.repeat && ev.occ) return askScope(ev, scope => moveTask(ev, day, startMin, scope, quiet), () => show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true));
    return moveTask(ev, day, startMin, "all", quiet);
  }
  if (ev.extra?.repeat) return askScope(ev, scope => applyMove(ev, day, startMin, endMin, scope, quiet), () => show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true)); // Serie: erst fragen, welche Termine; abgebrochen: neu zeichnen (der gezogene Termin steht sonst an der neuen Stelle bzw. Länge)
  applyMove(ev, day, startMin, endMin, "one", quiet);
}
// Task im Kalender verschieben. Serie: "one" löst dieses Vorkommen als einmaligen Task heraus (die Serie überspringt den Tag),
// sonst wandert die Fälligkeit (der Anker der Serie) um dieselbe Zahl Tage wie das Vorkommen, frühere Vorkommen bleiben also erhalten
export function moveTask(ev, day, startMin, scope, quiet = false) {
  const before = snap(), t = ev.task, date = isoDay(day), time = fmtMin(startMin);
  if (!t.repeat) { t.due = date; t.time = time; }
  else if (scope === "one") {
    if (ev.occ === t.due) t.due = nextDue(t, ev.occ); else (t.skip = t.skip || []).push(ev.occ);
    TASKS.push({ ...t, id: "t" + Date.now(), repeat: undefined, skip: undefined, until: undefined, due: date, time, planned: true });
  } else {
    t.due = isoDay(addDays(parseDay(t.due), Math.round((parseDay(date) - parseDay(ev.occ || t.due)) / 864e5)));
    t.time = time;
  }
  saveTasks();
  show(tabs.find(x => x.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  return quiet || offerUndo(T("Verschoben"), before);
}
// Termin über Mitternacht gezogen oder in der Länge geändert: Beginn und Ende des ganzen Termins (im Teil ab 00:00 liegt der Beginn am Vortag)
export function nightMove(ev, day, startMin, endMin) {
  const s0 = mins(ev.extra.start), total = 1440 - s0 + mins(ev.extra.end);
  if (endMin != null) return { date: ev.cont ? ev.occ : isoDay(day), start: ev.extra.start, end: fmtMin(endMin) }; // Länge: im ersten Teil endet er dann am selben Tag
  const t = startMin - (ev.cont ? 1440 - s0 : 0), s = ((t % 1440) + 1440) % 1440, e = s + total; // t: Beginn ab Mitternacht von day, negativ = Vortag
  return { date: isoDay(addDays(day, Math.floor(t / 1440))), start: fmtMin(s), end: fmtMin(e > 1440 ? e - 1440 : e) };
}
// scope: "one" = nur dieses Vorkommen herauslösen, "following" = dieses und alle folgenden, "all" = die ganze Serie (nur bei Serien)
function applyMove(ev, day, startMin, endMin, scope, quiet) {
  const before = snap(), dur = ev.reminder ? 0 : mins(ev.end) - mins(ev.start);
  const over = startMin + dur; // ohne neue Dauer: reicht der Termin über Mitternacht, endet er am nächsten Tag (Ende < Beginn, core.js isNight)
  let date = isoDay(day), start = fmtMin(startMin), end = endMin != null ? fmtMin(endMin) : ev.reminder ? start : over > 1440 && dur < 1440 ? fmtMin(over - 1440) : fmtMin(over);
  const x = ev.extra;
  if (ev.night) ({ date, start, end } = nightMove(ev, day, startMin, endMin)); // über Mitternacht: Beginn und Ende des ganzen Termins
  if (x && !x.repeat && !x.dateEnd) Object.assign(x, { date, start, end });
  else if (x?.repeat && (scope === "all" || (scope === "following" && ev.occ <= x.date))) { // ganze Serie: der Start wandert um dieselbe Zahl Tage wie das Vorkommen
    const shift = Math.round((parseDay(date) - parseDay(ev.occ)) / 864e5);
    x.date = isoDay(addDays(parseDay(x.date), shift));
    if (x.dateEnd) x.dateEnd = isoDay(addDays(parseDay(x.dateEnd), shift));
    Object.assign(x, { start, end });
  } else if (x?.repeat && scope === "following") { // alte Serie endet am Vortag, ab hier läuft eine neue
    const oldUntil = x.until, skip = x.skip;
    x.until = isoDay(addDays(parseDay(ev.occ), -1));
    if (skip) x.skip = skip.filter(s => s < ev.occ);
    EXTRA.push({ ...x, ics: undefined, date, start, end, until: oldUntil, skip: skip?.filter(s => s >= ev.occ) });
  } else {
    if (x) (x.skip = x.skip || []).push(ev.occ);
    else { HIDE.add(`${ev.title}|${isoDay(ev.day)}|${ev.start}`); saveHide(); }
    EXTRA.push({ title: ev.title, calendar: ev.calendar, status: ev.status, icon: ev.icon, notify: ev.reminder ? 0 : ev.notify, loc: ev.loc, locLink: ev.locLink, link: ev.link, reminder: !!ev.reminder, allDay: false, date, start, end });
  }
  saveExtra();
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  if (!quiet) offerUndo(endMin != null ? T("Dauer geändert") : T("Verschoben"), before);
}

// Knopf „Nahtlos“ in den Details: nur dieses Vorkommen endet früher, ohne Rückfrage bei Serien
export const trimEvent = (ev, end) => applyMove(ev, ev.day, mins(ev.start), mins(end), "one", true);

// Maus: waagerechte Chip-Leisten im Termin-Sheet (Kalender, Benachrichtigung, …) per Ziehen scrollen, wie per Wisch am Handy
let rowDrag = null;
document.addEventListener("pointerdown", e => {
  // Leiste: auch der Zwischenraum zwischen den Chips (und der Rand der Ablage) scrollt per Ziehen; Chips selbst ziehen/scrollen über das Drag & Drop
  const inTray = e.target.closest(".tray") && !e.target.closest(".task-chip") ? e.target.closest(".tray").querySelector(".tray-row") : null;
  const row = e.pointerType === "mouse" && e.button === 0 && (inTray || e.target.closest(".sh-cals, .sh-strip"));
  if (row && row.scrollWidth > row.clientWidth) rowDrag = { row, x0: e.clientX, sl0: row.scrollLeft, moved: false };
});
document.addEventListener("pointermove", e => {
  if (!rowDrag) return;
  const dx = e.clientX - rowDrag.x0;
  if (!rowDrag.moved && Math.abs(dx) < 5) return;
  rowDrag.moved = true;
  rowDrag.row.scrollLeft = rowDrag.sl0 - dx;
});
const endRowDrag = () => { if (rowDrag?.moved) { const r = rowDrag; setTimeout(() => { if (rowDrag === r) rowDrag = null; }, 0); } else rowDrag = null; };
document.addEventListener("pointerup", endRowDrag);
document.addEventListener("pointercancel", endRowDrag);
document.addEventListener("click", e => { if (rowDrag?.moved) { e.stopPropagation(); e.preventDefault(); rowDrag = null; } }, true); // Ziehen löst keinen Klick auf den Chip aus
document.addEventListener("pointerdown", e => {
  if (e.button > 0 || sheetOpen || monthOpen || detailOpen) return;
  const chip = e.target.closest(".task-chip");
  if (chip) { // Aufgabe aus der Ablage greifen: Finger sitzt am oberen Rand des 1-Std.-Blocks
    const r = chip.getBoundingClientRect(), task = TASKS.find(t => t.id === chip.dataset.task), tpl = TEMPLATES[chip.dataset.tpl];
    if (!task && !tpl) return;
    dnd = { task, tpl, el: chip, x0: e.clientX, y0: e.clientY, grabDx: e.clientX - r.left, grabDy: 0, w: r.width, h: r.height, dur: tpl ? tpl.dur : 0, active: false, touch: e.pointerType === "touch" };
    if (dnd.touch) dnd.timer = setTimeout(startDrag, HOLD_MS);
    return;
  }
  const el = e.target.closest(".g-event");
  const ev = el && EVREFS[Number(el.dataset.ev)];
  if (!ev || ev.allDay || ev.feed || ev.ro) return; // abonnierte Kalender: nur lesen. Anmeldungen aus dem Teamup-Feed lassen sich nicht verschieben (nur in Teamup)
  const r = el.getBoundingClientRect(), vTop = Math.max(r.top, $view.querySelector(".g-body")?.getBoundingClientRect().top ?? r.top); // beginnt der Termin vor 8 Uhr, zählt nur der sichtbare Teil: gegriffen wird dort, sonst lägen Start und Finger Stunden auseinander
  const resize = !ev.reminder && e.clientY > r.bottom - resizeGrip(r.bottom - vTop, e.pointerType === "touch"); // Unterkante greifen
  dnd = { ev, el, x0: e.clientX, y0: e.clientY, grabDx: e.clientX - r.left, grabDy: e.clientY - vTop, w: r.width, h: r.bottom - vTop,
    dur: ev.reminder ? 0 : mins(ev.end) - mins(ev.start), active: false, touch: e.pointerType === "touch",
    resize, top: r.top, h0: el.style.height };
  if (dnd.touch) dnd.timer = setTimeout(startDrag, HOLD_MS); // Touch: erst nach langem Drücken
});
document.addEventListener("pointermove", e => {
  if (!dnd) return;
  if (!dnd.active) {
    const dx = e.clientX - dnd.x0, dy = e.clientY - dnd.y0, moved = Math.hypot(dx, dy);
    // Touch: Ziehen beginnt erst nach dem Halten (HOLD_MS, Timer in pointerdown). Wer sich davor bewegt, wischt oder scrollt: dann wird nichts gezogen.
    // Chips der Ablage: etwas mehr Toleranz, damit leichtes Abdriften beim Halten das Ziehen nicht abbricht
    const tray = !!(dnd.task || dnd.tpl);
    if (dnd.touch) { if (moved > (tray ? 14 : 10)) { clearTimeout(dnd.timer); dnd = null; } return; }
    else {
      if (dnd.scroll == null && moved < 6) return;
      // Maus auf einem Chip der Ablage: überwiegend seitlich ziehen scrollt die Leiste, überwiegend senkrecht zieht den Chip
      if ((dnd.task || dnd.tpl) && dnd.scroll == null) {
        const row = dnd.el.closest(".tray-row"), overflows = row && row.scrollWidth > row.clientWidth;
        if (overflows && moved < 10) return; // erst nach ein paar Pixeln entscheiden
        dnd.scroll = !!overflows && Math.abs(dy) < Math.abs(dx) * 1.2; // passt alles in die Leiste, zieht jede Richtung den Chip; sonst scrollt bis ca. 50° zur Waagerechten die Leiste
        if (dnd.scroll) { dnd.row = dnd.el.closest(".tray-row"); dnd.sl0 = dnd.row.scrollLeft; }
      }
      if (dnd.scroll) { dnd.row.scrollLeft = dnd.sl0 - dx; return; }
      startDrag();
    }
  }
  dragMove(e.clientX, e.clientY);
});
document.addEventListener("pointerup", e => {
  if (e.button === 2) { rightCancel(); return; }
  if (dnd?.sticky && !dnd.armed) return;
  if (dnd && !dnd.active && !dnd.touch && (dnd.task || dnd.tpl) && dnd.scroll == null) { const d = dnd; dnd = null; lastPtr = [e.clientX, e.clientY]; return pickup({ task: d.task, tpl: d.tpl, from: d.el }); } // Klick ohne Ziehen: aufnehmen
  if (dnd?.active && dnd.home) return cancelDrag(); // zurück in die Leiste gezogen
  endDrag(true);
}); // die zweite Taste legt nie ab, sie bricht nur ab // aufgenommener Chip: erst der Klick in den Kalender legt ab
document.addEventListener("pointercancel", () => endDrag(false));
// Rechtsklick während des Ziehens bricht ab: der Chip fällt an seinen Ursprungsort zurück, nichts wird verändert
export let noContextUntil = 0;
export const blockContext = (ms = 800) => { noContextUntil = Date.now() + ms; };
function cancelDrag() {
  const d = dnd;
  if (!d?.active) return;
  dnd = null;
  clearTimeout(d.timer); clearTimeout(d.edgeTimer);
  d.tip.remove(); d.drop?.remove(); d.drop2?.remove();
  document.body.classList.remove("is-dnd");
  lastDragEnd = Date.now(); suppressClickUntil = Date.now() + 400;
  if (d.resize) { d.el.style.height = d.h0; return; }
  const g = d.ghost, home = d.sticky ? d.origin : d.el; // wohin der Chip zurückgleitet (aufgenommen: zum Chip in der Ablage, falls es ihn gibt)
  if (d.sticky) { // aufgenommen: Hinweis ausblenden, Ersatz-Chip weg; Rechtsklick/Esc führt zurück
    d.el.remove();
    if (d.hint) { if (reduced()) d.hint.remove(); else d.hint.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 8px)" }], { duration: 160, fill: "forwards" }).onfinish = () => d.hint.remove(); }
    d.onCancel?.();
  }
  const done = () => { g?.remove(); (d.sticky ? d.origin : d.el)?.classList.remove("is-dragging-src"); };
  if (!g || reduced()) return done();
  if (!home?.isConnected) { // kein Ursprung (Woche gewechselt, aus einem Fenster aufgenommen): Chip schrumpft und blendet aus
    g.animate([{ transform: g.style.transform, opacity: 1 }, { transform: g.style.transform + " scale(.6)", opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" }).onfinish = done;
    return;
  }
  const r = home.getBoundingClientRect();
  const sh = getComputedStyle(g).boxShadow; // der Schatten klingt beim Zurückgleiten mit ab
  const end = { transform: `translate(${r.left}px, ${r.top}px) scale(1) rotate(0deg)`, boxShadow: "0 0 0 rgba(40, 10, 60, 0)" };
  // Chips der Ablage gleiten ohne Überschwingen genau auf ihren Platz (sonst stünde der Chip kurz doppelt da); Termine federn leicht nach
  g.animate([{ transform: g.style.transform, boxShadow: sh }, end],
    d.task || d.tpl ? { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "forwards" } : { duration: 300, easing: "cubic-bezier(.3, 1.4, .5, 1)", fill: "forwards" }).onfinish = done;
}
// Eine zweite Maustaste bei gehaltener linker erzeugt kein pointerdown, sondern ein pointermove mit geänderten buttons (außerdem mousedown/contextmenu): alle drei fangen den Rechtsklick ab
const rightCancel = () => { if (dnd?.active) { noContextUntil = Date.now() + 800; cancelDrag(); return true; } if (mk?.active) { noContextUntil = Date.now() + 800; endMk(false); return true; } return false; }; // auch das Markieren einer neuen Zeitspanne
document.addEventListener("pointerdown", e => { if (e.button === 2) rightCancel(); }, true);
document.addEventListener("pointermove", e => { if (e.buttons & 2) rightCancel(); }, true);
document.addEventListener("pointerrawupdate", e => { if (e.buttons & 2) rightCancel(); }, true); // Chrome meldet damit Tastenwechsel auch ohne Mausbewegung
document.addEventListener("mousedown", e => { if (e.button === 2) rightCancel(); }, true);
document.addEventListener("mouseup", e => { if (e.button === 2) rightCancel(); }, true); // falls das Drücken der zweiten Taste nicht ankam: spätestens das Loslassen bricht ab, statt abzulegen
document.addEventListener("contextmenu", e => { if (!dnd?.touch) rightCancel(); if (dnd || mk?.active || Date.now() < noContextUntil) e.preventDefault(); }); // langes Drücken am Handy löst auch contextmenu aus: das bricht ein Touch-Ziehen nicht ab

// Touch: Ein zweiter Finger bricht jedes Ziehen ab (Plan, Agenda, Tasks). Bis alle Finger weg sind, lösen sie nichts anderes aus (Wischen, Blättern, Tippen)
let spent = false;
document.addEventListener("pointerdown", e => {
  if (e.pointerType !== "touch" || e.isPrimary) return;
  if (!spent && !(rightCancel() || planRight() || tgCancel())) return;
  if (!spent) navigator.vibrate?.(12);
  spent = true;
  e.stopImmediatePropagation();
}, true);
document.addEventListener("touchmove", e => { if (spent) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
["touchend", "touchcancel"].forEach(n => document.addEventListener(n, e => { if (!spent) return; markDragEnd(); if (!e.touches.length) spent = false; }, true));
document.addEventListener("pointerdown", e => { if (e.isPrimary) spent = false; }, true); // neue Geste

// Neuer Eintrag per Ziehen: auf eine leere Stelle drücken (Touch: kurz halten), über die gewünschte Zeitspanne ziehen, loslassen.
// Das Menü öffnet sich dann mit Tag, Start- und Endzeit der markierten Spanne.
let mk = null;
const mkClamp = (y, b) => Math.max(T_START * 60, Math.min(T_END * 60, T_START * 60 + Math.round(((y - b.top) / b.height * SPAN) / SNAP) * SNAP));
function mkRange(y, m = mk) {
  const m1 = mkClamp(y, m.b);
  let lo = Math.min(m.m0, m1), hi = Math.max(m.m0, m1);
  if (hi - lo < SNAP) { lo = Math.min(lo, T_END * 60 - SNAP); hi = lo + SNAP; }
  return [lo, hi];
}
function startMk() {
  if (!mk || mk.active) return;
  clearTimeout(mk.timer);
  mk.active = true;
  navigator.vibrate?.(12);
  mk.drop = Object.assign(document.createElement("div"), { className: "g-drop" });
  mk.tip = Object.assign(document.createElement("div"), { className: "g-tip" });
  mk.col.appendChild(mk.drop); document.body.appendChild(mk.tip);
  mkMove(mk.y0);
}
function mkMove(y, x = mk.x0) {
  const [lo, hi] = mkRange(y);
  Object.assign(mk.drop.style, { top: pct(lo) + "%", height: (hi - lo) / SPAN * 100 + "%" });
  mk.tip.textContent = `${fmtMin(lo)} – ${fmtMin(hi)}`;
  mk.tip.style.transform = `translate(${x}px, ${Math.max(4, y - (mk.touch ? 84 : 36))}px) translateX(-50%)`;
  mk.y = y;
}
function endMk(open) {
  if (!mk) return;
  const m = mk;
  mk = null;
  clearTimeout(m.timer);
  if (!m.active) return;
  m.drop.remove(); m.tip.remove();
  lastDragEnd = Date.now(); suppressClickUntil = Date.now() + 400;
  if (!open) return;
  const [lo, hi] = mkRange(m.y, m);
  openSheet(null, { slot: true, date: isoDay(gridDay(m.i)), start: fmtMin(lo), end: fmtMin(hi) });
}
document.addEventListener("pointerdown", e => {
  if (e.button > 0 || sheetOpen || monthOpen || detailOpen || dnd || searchOpen) return;
  if (e.target.closest(".g-event, .g-chip, .g-head, .tray, .bar")) return;
  const body = e.target.closest(".g-body"), col = e.target.closest(".g-col");
  if (!body || !col) return;
  const b = body.getBoundingClientRect();
  mk = { b, col, i: [...body.querySelectorAll(".g-col")].indexOf(col), x0: e.clientX, y0: e.clientY, m0: mkClamp(e.clientY, b), touch: e.pointerType === "touch", active: false };
  if (mk.touch) mk.timer = setTimeout(startMk, HOLD_MS); // Touch: erst nach kurzem Halten, sonst wird gescrollt/gewischt
});
document.addEventListener("pointermove", e => {
  if (!mk) return;
  if (!mk.active) {
    const moved = Math.hypot(e.clientX - mk.x0, e.clientY - mk.y0);
    if (mk.touch) { if (moved > 10) { clearTimeout(mk.timer); mk = null; } return; } // Wischen statt Markieren
    if (moved < 6) return;
    startMk();
  }
  mkMove(e.clientY, e.clientX);
});
document.addEventListener("pointerup", e => { if (e.button === 2) rightCancel(); else endMk(true); });
document.addEventListener("pointercancel", () => endMk(false));
// Läuft ein Drag, darf der Browser nicht scrollen (sonst bricht er den Drag mit pointercancel ab, z. B. in der Aufgaben-Ablage)
document.addEventListener("touchmove", e => { if (dnd?.active || mk?.active) e.preventDefault(); }, { passive: false });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (dnd?.active) cancelDrag(); else endDrag(false); endMk(false); } }); // Esc wie Rechtsklick: der Chip gleitet zurück
document.addEventListener("dragstart", e => { if (dnd || mk) e.preventDefault(); }); // kein eigenes Ziehen des Browsers (Bild, Text) neben unserem

// ---------- Aufnehmen (aus "Altlasten" → Planen) ----------
// Der Chip einer Aufgabe hängt am Mauszeiger in der Woche, ohne dass eine Taste gehalten wird. Linksklick in den Kalender legt ihn ab,
// Rechtsklick, Esc oder "Abbrechen" brechen ab (onCancel). Touch: Tipp in den Kalender legt ab.
let lastPtr = null;
document.addEventListener("pointermove", e => { lastPtr = [e.clientX, e.clientY]; }, true);
export function pickupTask(task, onCancel) { pickup({ task, onCancel }); }
// Aufnehmen: ein Chip haftet am Zeiger, der nächste Klick in den Kalender legt ihn ab (Esc, Rechtsklick oder "Abbrechen" bricht ab).
// from: Chip der Ablage (Vorlage oder Aufgabe), dessen Aussehen übernommen wird; sonst wird ein Aufgaben-Chip gebaut.
function pickup({ task, tpl, from, onCancel }) {
  if (dnd) return;
  goTo("week");
  let chip;
  if (from) { chip = from.cloneNode(true); chip.classList.remove("is-dragging-src"); from.classList.add("is-dragging-src"); } // der Chip in der Ablage wird blass, solange er unterwegs ist
  else { chip = document.createElement("button"); chip.type = "button"; chip.className = "task-chip"; chip.innerHTML = `<i>${iconHTML(task.icon || CAL_ICONS.Tasks)}</i>${esc(task.title)}`; }
  Object.assign(chip.style, { position: "fixed", left: "-9999px", top: "0" });
  document.body.appendChild(chip);
  const r = chip.getBoundingClientRect();
  const hint = document.createElement("div");
  hint.className = "undo pick-hint"; // gleiche Pille am gleichen Platz wie "Rückgängig"
  hint.innerHTML = `<span>${T("Wann?")}</span><button type="button">${T("Abbrechen")}</button>`; // kurz: der Titel steht schon auf dem Chip
  hideUndo(); // ein noch sichtbares "Rückgängig" läge genau darunter (Strg+Z geht weiter)
  document.body.appendChild(hint); placeUndo(hint);
  if (!reduced()) hint.animate([{ opacity: 0, transform: "translate(-50%, 8px)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 220, easing: "ease-out" });
  dnd = { task, tpl, el: chip, origin: from, x0: 0, y0: 0, grabDx: r.width / 2, grabDy: 0, w: r.width, h: r.height, dur: tpl ? tpl.dur : 0, active: false, sticky: true, onCancel, hint };
  startDrag();
  const b = $view.querySelector(".g-body")?.getBoundingClientRect();
  const [x, y] = lastPtr || (b ? [b.left + b.width / 2, b.top + b.height / 3] : [innerWidth / 2, innerHeight / 2]);
  dragMove(x, y);
}
// Linksklick (bzw. Tipp) beim aufgenommenen Chip: nur im Kalender ablegen, sonst weiter halten; nichts anderes reagiert währenddessen
document.addEventListener("pointerdown", e => {
  if (!dnd?.sticky || e.button !== 0) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.target.closest(".pick-hint")) return cancelDrag(); // "Abbrechen"
  dragMove(e.clientX, e.clientY);
  if (dnd?.home) return cancelDrag(); // Klick in die Leiste
  if (dnd?.target) dnd.armed = true;
}, true);
document.addEventListener("click", e => { if (dnd?.sticky) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// ---------- Verschieben per Tastatur (Plan und Agenda) ----------
// Eintrag mit Tab fokussieren, dann Alt+↑/↓ = 15 Minuten früher/später, Alt+←/→ = ein Tag früher/später. Strg+Z nimmt Schritt für Schritt zurück.
document.addEventListener("keydown", e => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
  if (sheetOpen || monthOpen || detailOpen || panelOpen || searchOpen || settingsOpen || dnd?.active || (typeof tp !== "undefined" && tp?.active)) return;
  const el = document.activeElement?.closest?.(".g-event, .a-card");
  const ev = el && EVREFS[+el.dataset.ev];
  if (!ev || ev.allDay || !ev.start) return;
  e.preventDefault(); // Alt+←/→ blättert im Browser sonst zurück/vor
  const dur = ev.reminder ? 0 : mins(ev.end) - mins(ev.start), s0 = mins(ev.start);
  let day = ev.day, start = s0;
  if (e.key === "ArrowUp") start = s0 - SNAP; else if (e.key === "ArrowDown") start = s0 + SNAP;
  else day = addDays(ev.day, e.key === "ArrowLeft" ? -1 : 1);
  start = Math.max(0, Math.min(start, 1440 - Math.max(dur, SNAP)));
  if (day === ev.day && start === s0) return;
  const k = { title: ev.title, cal: ev.calendar, task: ev.task?.id, day: isoDay(day), start: fmtMin(start) };
  moveEvent(ev, day, start);
  requestAnimationFrame(() => { // die Ansicht wurde neu gezeichnet: Fokus auf den verschobenen Eintrag zurückgeben, damit man weiter schieben kann
    const n = [...$view.querySelectorAll(".g-event, .a-card")].find(x => { const v = EVREFS[+x.dataset.ev]; return v && v.title === k.title && v.calendar === k.cal && isoDay(v.day) === k.day && v.start === k.start && v.task?.id === k.task; });
    n?.focus({ preventScroll: true });
  });
});
