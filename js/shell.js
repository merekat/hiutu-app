// Rahmen: Seitenwechsel (show), Ablage/Vorlagen-Leiste, Wischgesten, Datumszeile ziehen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import {
  agendaDayAnim,
  agendaDayCapture,
  agendaFlip,
  agendaGo,
  agendaOffset,
  agendaShift,
  agendaSnap,
  agGrid,
  agGridAfter,
  agMode,
  leaveAgenda,
  resetAgendaOffset
} from "agenda";
import { CAL_COLORS } from "cals";
import {
  addDays,
  esc,
  EVREFS,
  EXTRA,
  FLOW,
  fmtDay,
  fmtShort,
  isoDay,
  layerClosed,
  layerOpen,
  mondayOf,
  pad2,
  parseDay,
  resetEvrefs,
  saveExtra,
  saveTasks,
  snap,
  suggestsList,
  TASKS
} from "core";
import { detailOpen, openDetail, taskEvent } from "detail";
import { tp } from "agenda";
import { dnd, fmtMin, lastDragEnd, markDragEnd, suppressClickUntil } from "dnd";
import { $bar, $range, $toggle, $view, desk, tabs } from "dom";
import { dirX, RTL, T, tr } from "i18n";
import { iconFor, iconHTML, titleIcon } from "icons";
import { closeMonth, monthOpen, shiftMonth } from "month";
import { panelOpen } from "panels";
import { closePlanMonth, openPlanMonth, shiftPlanMonth, syncPlanMonth } from "planmonth";
import { searchOpen } from "search";
import { settingsOpen } from "settings";
import { reduced, sheetOpen, SPRING_TOGGLE } from "sheet";
import { taskDragging, taskGestureUntil } from "task-gestures";
import {
  boxState,
  openBox,
  bySuggest,
  completeRow,
  listOf,
  lockBox,
  META_LIST,
  nextDue,
  paintLock,
  setLockBox,
  startAdd,
  tasksChanged,
  unlockBox
} from "tasks";
import { buildTemplates, TEMPLATES } from "templates";
import { offerUndo } from "undo";
import { labelParts, planMonth, setPlanMonth, setWeekOffset, twoLines, VIEWS, weekHeadsHTML, weekOffset } from "views";
import { preloadView } from "wod";

// Tasks: Die offene Liste wird höchstens so hoch, dass sie bis zum unteren Rand reicht und vom nächsten Kopf nur ein Streifen (PEEK) hervorlugt;
// die Köpfe darunter rutschen aus dem Bild. Passt sie dann nicht ganz, wird sie oben/unten weich ausgeblendet, solange dort noch Aufgaben verdeckt sind.
const PEEK = 14;
const markMore = () => $view.querySelectorAll(".tasks > .imp-box").forEach(b => {
  const sc = b.classList.contains("is-open") && b.querySelector(".imp-body > div");
  if (!sc) b.style.maxHeight = "";
  else { const t = b.parentElement, max = t.clientHeight - (b.offsetTop - t.offsetTop) - (b.nextElementSibling ? 8 + PEEK : 0); if (b.style.maxHeight !== max + "px") b.style.maxHeight = max + "px"; }
  b.classList.toggle("more-down", !!sc && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2);
  b.classList.toggle("more-up", !!sc && sc.scrollTop > 1);
});
// Versteckte Aufgaben über den Schalter im Kopf aufgeklappt (Handy): Reicht die Liste nicht bis dorthin, zu ihnen blättern; eine Zeile darüber bleibt als Zusammenhang stehen.
// Der Abschnitt wächst noch (.nocal-body, .3s), deshalb Bild für Bild auf die Endlage zu: scrollTo würde am jetzigen Listenende anhalten. Berühren bricht ab
function revealHidden(box, wrap) {
  const sc = box.querySelector(".imp-body > div"), body = wrap.querySelector(".nocal-body"), from = sc.scrollTop;
  const full = sc.scrollHeight - body.offsetHeight + body.firstElementChild.scrollHeight, room = (parseFloat(box.style.maxHeight) || Infinity) - (box.offsetHeight - sc.clientHeight); // Endhöhe des Inhalts, höchste sichtbare Höhe
  const top = wrap.getBoundingClientRect().top - sc.getBoundingClientRect().top + from, to = Math.min(top - 40, full - Math.min(full, room));
  if (to <= from) return; // schon ganz zu sehen
  if (reduced()) { sc.scrollTop = to; return; } // ohne Bewegung: der Abschnitt ist sofort offen (style.css)
  const t0 = performance.now(), dur = 380, stop = new AbortController();
  ["touchstart", "wheel", "pointerdown"].forEach(n => sc.addEventListener(n, () => stop.abort(), { passive: true, signal: stop.signal }));
  const step = now => {
    if (stop.signal.aborted || !wrap.classList.contains("is-open")) return stop.abort();
    const p = Math.min(1, Math.max(0, now - t0) / dur);
    sc.scrollTop = from + (to - from) * (1 - (1 - p) ** 3);
    if (p < 1 || body.getAnimations().length) requestAnimationFrame(step); else stop.abort();
  };
  requestAnimationFrame(step);
}
const cutWatch = new ResizeObserver(markMore);
$view.addEventListener("scroll", markMore, true); // auch das Blättern innerhalb der Liste (scroll steigt nicht auf, daher capture)
export const taskOf = el => { const c = el.closest(".imp-row[data-id]"); return c && TASKS.find(x => x.id === c.dataset.id); };
$view.addEventListener("click", e => {
  if (Date.now() < taskGestureUntil) return; // direkt nach dem Ziehen einer Zeile kein Klick
  const nb = e.target.closest(".nocal-btn, .nocal-head");
  if (nb) { // ausgeblendete Aufgaben ein-/ausklappen (ohne Neuzeichnen, damit die Höhe animiert); .nocal-head ist derselbe Schalter im Kopf (kleine Displays)
    const box = nb.closest(".imp-box"), wrap = box.querySelector(".nocal"), open = wrap.classList.toggle("is-open"), st = boxState();
    box.querySelectorAll(".nocal-btn, .nocal-head").forEach(b => b.setAttribute("aria-expanded", String(open)));
    st[wrap.dataset.nocal + ":hidden"] = open;
    try { localStorage.setItem("box-open", JSON.stringify(st)); } catch {}
    if (open && nb.matches(".nocal-head")) revealHidden(box, wrap);
    return;
  }
  const head = e.target.closest(".imp-head");
  if (head) { // Box auf-/zuklappen (ohne Neuzeichnen, damit die Höhe animiert)
    unlockBox();
    const box = head.closest(".imp-box"), open = box.classList.toggle("is-open"), st = boxState();
    head.setAttribute("aria-expanded", String(open));
    st[box.dataset.box] = open;
    if (open) { // frisch geöffnete Liste: ausgeblendete Aufgaben erst einmal zu
      const nc = box.querySelector(".nocal");
      if (nc) { nc.classList.remove("is-open"); box.querySelectorAll(".nocal-btn, .nocal-head").forEach(b => b.setAttribute("aria-expanded", "false")); }
      st[box.dataset.box + ":hidden"] = false;
    }
    if (open) $view.querySelectorAll(".imp-box.is-open").forEach(b => { // Akkordeon: es ist immer nur eine Box offen
      if (b === box) return;
      b.classList.remove("is-open");
      b.querySelector(".imp-head").setAttribute("aria-expanded", "false");
      st[b.dataset.box] = false;
    });
    try { localStorage.setItem("box-open", JSON.stringify(st)); } catch {}
    return;
  }
  const add = e.target.closest(".imp-add");
  if (add) return startAdd(add.closest(".imp-box"));
  const t = taskOf(e.target);
  if (!t) return;
  if (e.target.closest(".task-title")) return openDetail(taskEvent(t));
  if (e.target.closest(".task-check")) return t.repeat
    ? completeRow(e.target.closest(".task"), snap(), () => { t.due = nextDue(t); const n = parseDay(t.due); return tr({ de: `↻ ${fmtDay(n)}, ${n.getDate()}.${n.getMonth() + 1}.`, en: `↻ ${fmtDay(n)} ${fmtShort(n)}`, he: `↻ ${fmtDay(n)} ${fmtShort(n)}` }); }, true) // kurz: „↻ So, 15.11.“
    : completeRow(e.target.closest(".task"), snap(), () => { t.done = true; });
  if (e.target.closest(".task-star")) { if (t.inCal === false) return; t.important = !t.important; return tasksChanged(); }
});

// Stundenzahlen, die ein Termin überdeckt: Liegt die Zahl im Plan ganz auf dem Termin, steht sie weiß darüber (is-over). Ausgeblendet wird sie,
// wenn sie nur teilweise auf ihm liegt oder auf Icon, Titel oder eine Task-Pille träfe, ebenso auf blassen Terminen (vergangen, unbestätigt: weiß wäre dort nicht lesbar)
// extra = zusätzliche Rechtecke, die als belegt gelten (z. B. der Ausgangsort eines gleitenden Eintrags)
export function hideCoveredHours(extra = []) {
  const hit = (r, e) => r.left < e.right && r.right > e.left && r.top < e.bottom && r.bottom > e.top;
  const events = [...document.querySelectorAll(".g-event")].map(el => ({ el, r: el.getBoundingClientRect() })), range = document.createRange();
  const inner = el => [...el.querySelectorAll(".ico, .txt, .g-n")].filter(x => getComputedStyle(x).display !== "none").map(x => { range.selectNodeContents(x); return range.getBoundingClientRect(); }); // Inhalt statt Kasten: Das mittige Icon hat einen Kasten so groß wie der Termin
  const free = (r, { el, r: e }) => !el.matches(".is-reminder, .is-past, .is-planned") && r.left >= e.left && r.right <= e.right && r.top >= e.top && r.bottom <= e.bottom && !inner(el).some(x => hit(r, x));
  document.querySelectorAll(".g-hour").forEach(h => {
    const r = h.getBoundingClientRect(), on = events.filter(e => hit(r, e.r));
    const over = on.length > 0 && !h.closest(".a-pg") && !extra.some(e => hit(r, e)) && on.every(e => free(r, e));
    h.classList.toggle("is-over", over);
    const cs = over && getComputedStyle(on.at(-1).el), rgb = over ? (cs.backgroundColor.match(/[\d.]+/g) || []).map(v => v * (cs.backgroundColor.startsWith("color(") ? 255 : 1)) : []; // color-mix liefert „color(srgb 0–1 …)“
    h.style.color = over && .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] > 200 ? cs.color : ""; // blasse Terminfarbe (Aquarell): Weiß wäre dort kaum zu sehen, darum die Textfarbe des Termins
    h.hidden = !over && (on.length > 0 || extra.some(e => hit(r, e)));
  });
}
// Termin-Kanten auf ganze Bildschirmpixel runden: sonst springt die Breite, wenn die Animation endet und der Termin einrastet
const minEventH = () => matchMedia("(min-width: 400px)").matches ? 24 : 16; // ab hier zeigen Termine Icon und Titel: kurze Termine sind mindestens so hoch wie Erinnerungen (24 px), sonst wird das Icon mit weißem Rand abgeschnitten
export const placeX = el => {
  if (el.dataset.l === undefined) return;
  const p = el.parentElement, r = p.getBoundingClientRect(), W = p.clientWidth, s = el.style;
  const a = el.dataset.l / 100 * W, b = (+el.dataset.l + +el.dataset.w) / 100 * W; // Abstand vom Anfang der Zeile (RTL: vom rechten Rand)
  const x0 = Math.round(RTL ? r.left + W - b : r.left + a), x1 = Math.round(RTL ? r.left + W - a : r.left + b);
  s.insetInlineStart = (RTL ? r.left + W - x1 : x0 - r.left) + "px"; s.width = (x1 - x0) + "px";
};
// Bereich eines Termins, der sichtbar bleiben muss: Icon und Titel. Schmal (Icon mittig, ohne Titel): keiner, denn Einrücken legt das mittige Icon ohnehin nicht frei und nimmt dem Termin darüber nur Platz
function labelZone(o, r1) {
  const ico = o.querySelector(".ico"), txt = o.querySelector(".txt");
  if (ico && getComputedStyle(ico).position === "absolute") return [Infinity, -Infinity];
  let b = r1.top;
  for (const x of [ico, txt]) if (x && getComputedStyle(x).display !== "none") b = Math.max(b, x.getBoundingClientRect().bottom);
  return [r1.top, b + 2];
}
// Überlappende Termine: ein eingerückter Termin bekommt die volle Tagesbreite, wenn er weder Start, Ende, Icon noch Titel eines darunterliegenden Termins überdeckt
function relaxLanes() {
  document.querySelectorAll(".g-col").forEach(col => {
    const evs = [...col.querySelectorAll(".g-event[data-lane]")].sort((a, b) => a.dataset.lane - b.dataset.lane);
    evs.forEach(el => {
      const lane = +el.dataset.lane;
      if (!lane) return;
      const r2 = el.getBoundingClientRect();
      const free = evs.every(o => {
        if (+o.dataset.lane >= lane) return true;
        const r1 = o.getBoundingClientRect();
        if (r2.bottom <= r1.top || r2.top >= r1.bottom) return true; // keine Überlappung in der Zeit
        if (r2.top <= r1.top + 1 || r2.bottom >= r1.bottom - 1) return false; // überdeckt Start oder Ende
        const [z0, z1] = labelZone(o, r1);
        return r2.bottom <= z0 || r2.top >= z1; // überdeckt Icon oder Titel
      });
      el.dataset.l = free ? 4 : lane * 22; el.dataset.w = free ? 92 : 100 - lane * 22; // frei: wie die Tasks mit kleinem Rand links und rechts
      placeX(el);
    });
    // Tasks (Erinnerungs-Pillen): gleiche Regel gegenüber allen Terminen des Tages; frei = volle Breite wie Termine, sonst eingerückt
    col.querySelectorAll(".g-event.is-reminder:not(.is-pin-top):not(.is-pin-bot)").forEach(el => {
      const r2 = el.getBoundingClientRect();
      const cr = col.getBoundingClientRect();
      let indent = -1; // Einrückung in %, damit Start, Ende, Icon und Titel der Termine darunter frei bleiben
      evs.forEach(o => {
        const r1 = o.getBoundingClientRect();
        if (r2.bottom <= r1.top || r2.top >= r1.bottom) return;
        let hit = r2.top <= r1.top + 1 || r2.bottom >= r1.bottom - 1, need = +o.dataset.l + 26; // Grundeinrückung: eine Spur (22 %) weiter rechts als der Termin
        const [z0, z1] = labelZone(o, r1);
        if (!(r2.bottom <= z0 || r2.top >= z1)) { // liegt auf Icon oder Titel
          hit = true;
          let right = 0; // Ende des Titels, gemessen vom Anfang der Zeile (RTL: vom rechten Rand)
          for (const x of [o.querySelector(".ico"), o.querySelector(".txt")]) if (x && getComputedStyle(x).display !== "none" && getComputedStyle(x).position !== "absolute") { const xr = x.getBoundingClientRect(); right = Math.max(right, RTL ? cr.right - xr.left : xr.right - cr.left); }
          const behind = right / cr.width * 100 + 2; // hinter dem Titel beginnen, aber nur, wenn die Pille dabei noch breit genug bleibt (sonst nur die Grundeinrückung, der Titel wird teils überdeckt)
          if (right && behind <= 55) need = Math.max(need, behind);
        }
        if (hit) indent = Math.max(indent, need);
      });
      el._l = indent < 0 ? 0 : Math.min(62, indent);
    });
    // Gleichzeitige Tasks stehen nebeneinander (--ri von --rn): die Gruppe teilt sich den Platz ab der größten Einrückung. Auch die am Rand (vor 8 / nach 21 Uhr): sie teilen sich die Zeile mit Tasks um 8 bzw. 20:30
    col.querySelectorAll(".g-event.is-reminder.is-pin-top, .g-event.is-reminder.is-pin-bot").forEach(el => { el._l = 0; });
    const pills = [...col.querySelectorAll(".g-event.is-reminder")];
    pills.forEach((el, k) => {
      const rn = +el.style.getPropertyValue("--rn") || 1, ri = +el.style.getPropertyValue("--ri") || 0;
      const first = pills[k - ri], group = first ? pills.slice(k - ri, k - ri + rn) : [el];
      const l = Math.max(...group.map(g => g._l)), seg = (100 - l) / group.length;
      el.dataset.l = l + ri * seg; el.dataset.w = seg - (group.length > 1 ? 1 : 0);
      placeX(el);
    });
  });
}
export function snapEvents() {
  document.querySelectorAll(".g-event:not(.g-ghost)").forEach(el => { // nicht der gezogene Chip: er hängt am Body, ein Größenwechsel (Handy: Adressleiste klappt ein) würde ihn sonst verschieben
    const s = el.style;
    if (el.dataset.t === undefined) {
      el.dataset.t = parseFloat(s.top) || 0;
      if (s.insetInlineStart) el.dataset.l = parseFloat(s.insetInlineStart);
      if (s.width) el.dataset.w = parseFloat(s.width);
      if (el.classList.contains("is-reminder")) { el.dataset.l = 0; el.dataset.w = 100; } // Breite kommt hier aus dem CSS
      if (s.height) el.dataset.h = parseFloat(s.height.replace(/calc\(|%.*/g, ""));
    }
    const p = el.parentElement, r = p.getBoundingClientRect(), W = p.clientWidth, H = p.clientHeight;
    const top = Math.round(r.top + el.dataset.t / 100 * H);
    s.top = (top - r.top) + "px";
    if (el.dataset.h !== undefined) s.height = Math.max(minEventH(), Math.round(r.top + el.dataset.t / 100 * H + el.dataset.h / 100 * H - 2) - top) + "px"; // Mindesthöhe: das Icon passt komplett hinein
    if (el.dataset.h !== undefined) el.classList.toggle("is-short", parseFloat(s.height) < 28); // kurzer Termin: eine Zeile ohne Innenabstand oben/unten (sonst bleibt für den Titel kein Platz)
    placeX(el);
  });
  relaxLanes();
  document.querySelectorAll(".g-event:not(.g-ghost)").forEach(fitTitleLines); // erst wenn Breite und Einrückung feststehen (eingerückte Unter-Termine sind schmaler); auch Erinnerungen
  tintPast();
}
// Titel im Termin: eine Zeile, nie „…“; passt er nicht, wird er gekürzt (labelParts: weniger ganze Wörter, dann das erste Wort abgekürzt).
// Ausnahme: ist schon das erste Wort breiter als der Termin und der Termin hoch genug, steht dieses Wort getrennt auf zwei Zeilen („Redaktions-/konferenz“).
export function fitTitleLines(el) {
  const t = el.querySelector(":scope > .txt");
  if (!t) return;
  const full = t.dataset.full ??= t.textContent;
  // Breite genau messen (Bruchteile von Pixeln): scrollWidth rundet, auf dem Handy (Pixeldichte 2,625) passte „Anruf.“ so scheinbar, wurde aber mit „…“ abgeschnitten
  const rg = document.createRange();
  const slack = Math.max(1, (parseFloat(getComputedStyle(t).lineHeight) || 12) * .25); // Schriften mit hohen Ober-/Unterlängen (Heebo, Hebräisch) ragen ein, zwei Pixel über die Zeile, ohne umzubrechen
  const fits = () => { rg.selectNodeContents(t); return rg.getBoundingClientRect().width <= t.getBoundingClientRect().width + .25 && t.scrollHeight <= t.clientHeight + slack; };
  t.classList.remove("is-hyph"); t.style.maxHeight = "";
  t.textContent = full;
  if (!t.clientWidth || fits()) return; // passt, oder der Titel ist ausgeblendet (schmale Spalte: nur das Icon)
  const [words, abbr] = labelParts(full);
  for (const s of words) { t.textContent = s; if (fits()) return; }
  if (!el.classList.contains("is-short") && !el.classList.contains("is-reminder")) { // hoher Termin: das erste Wort getrennt auf zwei Zeilen
    const cs = getComputedStyle(el), ts = getComputedStyle(t), lh = parseFloat(ts.lineHeight) || 12;
    const room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - (t.offsetTop - el.querySelector(":scope > *").offsetTop);
    if (room + 1 >= 2 * lh) {
      t.classList.add("is-hyph"); t.style.maxHeight = 2 * lh + 1 + "px"; t.textContent = words.at(-1);
      const ctx = fitTitleLines.ctx ??= document.createElement("canvas").getContext("2d");
      ctx.font = `${ts.fontStyle} ${ts.fontWeight} ${ts.fontSize} ${ts.fontFamily}`; // nicht ts.font: die Kurzform mit Zeilenhöhe nimmt das Canvas nicht an
      const lines = twoLines(words.at(-1), t.clientWidth, x => ctx.measureText(x).width);
      if (lines) { t.textContent = lines.join("\n"); if (fits()) return; }
      t.classList.remove("is-hyph"); t.style.maxHeight = "";
    }
  }
  for (const s of abbr) { t.textContent = s; if (fits()) return; }
}
// Vergangene Termine: Farbe zu 20 % über dem, was wirklich darunter liegt (Spaltenhintergrund oder der Termin darunter), aber deckend gemischt.
// So sehen sie aus wie früher mit 20 % Deckkraft, doch Termine und Beschriftungen dahinter scheinen nicht durch.
export function tintPast() {
  const hex = v => { const m = /^#?([0-9a-f]{6})$/i.exec((v || "").trim()); return m ? [0, 2, 4].map(k => parseInt(m[1].slice(k, k + 2), 16)) : null; };
  const mix = (c, u, a) => c.map((x, k) => Math.round(x * a + u[k] * (1 - a)));
  document.querySelectorAll(".g-col").forEach(col => {
    const base = hex(getComputedStyle(col).getPropertyValue("--colbg")) || [255, 240, 230];
    const evs = [...col.querySelectorAll(".g-event:not(.is-reminder)")].map((el, k) => ({ el, k, z: +el.style.zIndex || 0, r: el.getBoundingClientRect() })).sort((a, b) => a.z - b.z || a.k - b.k);
    const eff = new Map();
    evs.forEach((o, n) => {
      const cx = (o.r.left + o.r.right) / 2, cy = (o.r.top + o.r.bottom) / 2;
      let under = base;
      for (let m = n - 1; m >= 0; m--) { const q = evs[m].r; if (cx >= q.left && cx <= q.right && cy >= q.top && cy <= q.bottom) { under = eff.get(evs[m].el) || base; break; } } // oberster Termin darunter
      const c = hex(getComputedStyle(o.el).getPropertyValue("--c")) || [200, 200, 200], past = o.el.classList.contains("is-past"), planned = o.el.classList.contains("is-planned");
      const own = past ? mix(c, under, planned ? .06 : .2) : planned ? mix(c, under, .45) : c;
      eff.set(o.el, own);
      if (past) o.el.style.setProperty("--under", `rgb(${under.join(",")})`); else o.el.style.removeProperty("--under");
    });
  });
}
addEventListener("resize", () => { snapEvents(); hideCoveredHours(); });
// Ein Eintrag gleitet von einem alten Rechteck (from) an seine neue Position. Der Aufrufer verdeckt die Stundenzahlen am Ausgangsort (hideCoveredHours(froms)); nach der Ankunft wird neu berechnet.
export function glideEvent(el, from, ms = 420) {
  const n = el.getBoundingClientRect(), z = el.style.zIndex;
  el.style.zIndex = "20";
  // Schmales Ziel (der Termin zeigt nur das Icon, Container-Abfrage auf die Innenbreite): nicht aus der Breite des Chips schrumpfen, sonst steht der Titel kurz da und verschwindet; mittig am Loslass-Ort starten
  const tx = el.querySelector(":scope > .txt"), narrow = !!tx && getComputedStyle(tx).display === "none", w0 = narrow ? n.width : from.width, x0 = narrow ? from.left + (from.width - n.width) / 2 : from.left;
  const a = el.animate([{ transform: `translate(${x0 - n.left}px, ${from.top - n.top}px)`, width: w0 + "px", height: from.height + "px" }, { transform: "none", width: n.width + "px", height: n.height + "px" }],
    { duration: ms, easing: "cubic-bezier(.3, .9, .3, 1)" });
  a.onfinish = a.oncancel = () => { el.style.zIndex = z; hideCoveredHours(); };
}

// Wochenansicht: jeder Termin federt einzeln auf, die Welle läuft in Wischrichtung
export const SPRING = "linear(0, .55 11%, 1.14 25%, .93 43%, 1.06 59%, .98 75%, 1.01 89%, 1)";
function weekAnim() { // Wochenwechsel wie der Tagwechsel in der Agenda (FLOW): alle Termine blenden gemeinsam von unten ein
  $view.querySelectorAll(".g-event, .g-chip").forEach(el => {
    const o = getComputedStyle(el).opacity; // Endwert respektiert z. B. unbestätigte und vergangene Termine
    el.animate([{ opacity: 0, transform: `translateY(${FLOW.dy}px)` }, { opacity: o, transform: "none" }], { duration: FLOW.ms, easing: FLOW.ease, fill: "backwards" });
  });
}

export const VIEW_HASH = { today: "agenda", week: "plan", future: "tasks" }; // Ansicht → Anker in der URL
const shown = () => $view.firstElementChild && tabs.find(t => t.getAttribute("aria-selected") === "true")?.dataset.view; // beim Kaltstart ist noch nichts gezeichnet
// Tipp auf ein Widget oder eine Meldung: Steht die Seite schon da (Agenda: heute), bleibt sie, wie sie ist, statt noch einmal hereinzugleiten
// day: Plan in der Woche dieses Tages (Termin im Agenda-Widget)
export function goTo(name, day) {
  const off = day ? Math.round((mondayOf(day) - mondayOf(new Date())) / (7 * 864e5)) : weekOffset, moved = off !== weekOffset || !!planMonth;
  if (moved) setWeekOffset(off);
  if (shown() !== name || moved || (name === "today" && agendaOffset !== 0)) show(name);
}
// Reiter Tasks mit genau dieser Liste aufgeklappt (Listenname im Tasks-Widget): Ist er schon zu sehen, klappt sie auf wie beim Tippen, sonst wird er gleich so gezeichnet
export function showList(key) {
  const box = shown() === "future" && [...$view.querySelectorAll(".imp-box")].find(b => b.dataset.box === key);
  if (box) { if (!box.classList.contains("is-open")) box.querySelector(".imp-head").click(); return; }
  openBox(key); show("future", 0, true);
}
export function show(name, slide = 0, keep = false) {
  if (name !== "today") leaveAgenda(); // Reiterwechsel beendet Vorschlagsmodus und Zeitraster der Agenda
  closeMonth(true);
  if (name !== "week") { closeTray(); if (!desk()) setPlanMonth(null); } // nebeneinander (desktop.js) bleibt der Monat stehen, wenn Agenda oder Tasks neu gezeichnet werden
  resetEvrefs();
  if (name === "today" && !slide && !keep) resetAgendaOffset(); // Agenda: Fokus ist immer heute (die Woche im Plan bleibt dagegen stehen)
  if (name === "future" && !keep) try { localStorage.setItem("box-open", JSON.stringify({ [META_LIST]: true })); } catch {} // zu Tasks gewechselt: immer nur "Wichtig" offen
  const agScroll = $view.querySelector(".a-scroll"), agTop = agScroll ? agScroll.scrollTop : null;
  const agSnap = name === "today" && keep && !slide ? agendaSnap() : null; // Agenda: alte Zeilenpositionen für weiche Übergänge
  const agOld = name === "today" && slide ? agendaDayCapture() : null; // Agenda, Tagwechsel: alter Inhalt und alte Lage der gewählten Pille
  const { range, html, wide } = VIEWS[name](new Date());
  $view.innerHTML = html;
  syncPlanMonth(); // Plan als Monat: Tageskarte und Ebenen
  preloadView($view); // Workouts (BTWB) der sichtbaren Tage schon laden, nicht erst beim Öffnen der Details
  const agNew = $view.querySelector(".a-scroll");
  if (agNew) { // Agenda: Scrollstand behalten; sonst bei heute zur aktuellen Uhrzeit, sonst oben
    const now = $view.querySelector(".a-now");
    agNew.scrollTop = agTop != null && keep && !slide ? agTop : 0; // Neu in der Agenda: immer oben beginnen
  }
  if (agSnap) agendaFlip(agSnap);
  if (document.querySelector(".head-clip")) $view.querySelector(".gantt")?.classList.add("is-head-drag"); // gleitende Datumsköpfe laufen noch: neu gezeichnete Originale bleiben verdeckt (sonst stehen die Köpfe doppelt da)
  $view.classList.toggle("wide", wide);
  $view.classList.toggle("scroll", name === "future");
  cutWatch.disconnect();
  if (name === "future") { $view.querySelectorAll(".tasks, .imp-box, .imp-body .task-list").forEach(el => cutWatch.observe(el)); markMore(); } // gleich begrenzen (nicht erst im ResizeObserver), damit refreshTasks die Scrollstelle langer Listen halten kann
  $range.textContent = range;
  $view.classList.add("no-fade"); // frisch gezeichnete Stundenzahlen sofort richtig ein-/ausblenden (sonst blendet eine verdeckte erst sichtbar aus)
  snapEvents();
  if (name === "today") agGridAfter(); // Agenda als Zeitraster
  hideCoveredHours();
  if (name === "future") paintLock(); else setLockBox(null); // Tastatur-Sperre einer Liste (tasks.js)
  void $view.offsetHeight;
  requestAnimationFrame(() => $view.classList.remove("no-fade"));
  const prev = tabs.findIndex(t => t.getAttribute("aria-selected") === "true");
  const next = tabs.findIndex(t => t.dataset.view === name);
  const inPlace = keep && !slide && prev === next; // gleiche Seite neu zeichnen (z. B. Aufgabe abgehakt): keine Seitenwechsel-Animation, sonst wirkt es wie ein Neuladen
  if (prev >= 0 && !inPlace && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const dx = (slide ? slide * 24 : next > prev ? 24 : -24) * dirX; // RTL: Folgeseite kommt von links
    if (name === "week" && slide) weekAnim(); // Wochenwechsel: gleiche Bewegung wie der Tagwechsel in der Agenda
    else if (name === "today" && slide && prev === next && agendaDayAnim(agOld)) { /* Tagwechsel in der Agenda: eigene Animation (agenda.js) */ }
    else if ((name !== "week" || prev !== next) && !desk()) $view.animate( // auch Plan gleitet beim Seitenwechsel ein
      [{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "none" }],
      { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" }
    );
    // Gummi-Effekt: Pill wird beim Flug länglich und flach, dann wieder rund
    if (!slide) $toggle.animate(
      [{ scale: "1 1" }, { scale: "1.2 .88", offset: .25 }, { scale: ".95 1.06", offset: .6 }, { scale: "1 1" }],
      { duration: 550, easing: "ease-out", pseudoElement: "::before" }
    );
  }
  tabs.forEach(t => t.setAttribute("aria-selected", String(t.dataset.view === name)));
  const barBefore = new Set([...$bar.querySelectorAll(".bar-btn")].filter(b => b.offsetParent));
  $bar.dataset.view = desk() ? "week" : name; // die Leiste zeigt je Reiter andere Symbole (Platz 2 und 3)
  if (prev >= 0 && !inPlace && prev !== next && !reduced()) [...$bar.querySelectorAll(".bar-btn")].filter(b => b.offsetParent && !barBefore.has(b)).forEach((b, i) => // neu erscheinende Symbole blenden nacheinander ein
    b.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 240, delay: i * 50, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "backwards" })); // sanft einblenden, kein Einfedern
  try { history.replaceState(null, "", "#" + VIEW_HASH[name]); } catch {}
  window.scrollTo(0, 0);
}

tabs.forEach(t => t.addEventListener("click", () => {
  const onWeek = tabs.findIndex(x => x.getAttribute("aria-selected") === "true") === 1;
  if (t.dataset.view === "week" && onWeek && monthOpen) return closeMonth(); // Plan antippen bei offener Monatsansicht: sie fährt animiert zu (wie sie aufgeht), der Plan bleibt stehen
  if (t.dataset.view === "week" && onWeek && planMonth) return closePlanMonth(); // Plan antippen im Monat: zurück zur Woche
  if (t.dataset.view === "week" && onWeek && weekOffset !== 0 && !monthOpen && !sheetOpen && !detailOpen) return slideHeads(0, () => { setWeekOffset(0); show("week"); }); // Plan nochmal antippen: zurück zu heute, Köpfe gleiten
  show(t.dataset.view);
}));

// Woche vor/zurück (nur in der Wochenansicht)
export function shiftWeek(d) {
  if (monthOpen || sheetOpen || detailOpen) return;
  if (tabs.findIndex(t => t.getAttribute("aria-selected") === "true") !== 1) return;
  if (planMonth) return shiftPlanMonth(d);
  setWeekOffset(weekOffset + d);
  show("week", d);
}

// Nach unten ziehen (wie Neuladen): zurück zur aktuellen Woche, mit Wisch-Animation
function jumpToToday() {
  if (sheetOpen || detailOpen) return;
  const cur = tabs.findIndex(t => t.getAttribute("aria-selected") === "true"), onWeek = cur === 1;
  if (cur === 0) return agendaGo(0); // Agenda: zurück zu heute (statt in den Plan zu springen)
  if (!onWeek) return show("week");
  if (planMonth) return shiftPlanMonth(0);
  if (weekOffset === 0) return;
  const dir = weekOffset > 0 ? -1 : 1;
  slideHeads(0, () => { setWeekOffset(0); show("week", dir); });
}

// Wochenplanung: offene Aufgaben als Ablage über der Leiste, per Ziehen in die Woche einplanen
// Dieselbe Ablage zeigt auch Vorlagen: häufige Termine, automatisch aus den vorhandenen Einträgen ermittelt
export let trayOpen = false, trayMode = "tasks";
export const $tray = document.createElement("div");
$tray.className = "tray"; $tray.hidden = true;
document.querySelector(".bar").before($tray);
const $barPlan = document.getElementById("bar-plan"), $barTpl = document.getElementById("bar-tpl");

const fmtDur = m => m % 60 ? (m >= 60 ? `${Math.floor(m / 60)}:${pad2(m % 60)} ${T("Std.")}` : `${m} ${T("Min.")}`) : `${m / 60} ${T("Std.")}`;
// Ablage im Plan: offene, nicht terminierte Tasks in der Reihenfolge der Vorschläge (bySuggest: wichtige zuerst, Alltag vorn, Shopping hinten); ohne ausgeblendete und ohne Listen, aus denen nichts vorgeschlagen wird (wie die Agenda, z. B. Geschenke)
export const trayTasks = () => TASKS.filter(t => !t.done && !t.planned && !t.time && t.inCal !== false && suggestsList(listOf(t))).sort(bySuggest);
export function renderTray() {
  if (trayMode === "templates") {
    buildTemplates();
    $tray.innerHTML = `<div class="tray-row">${TEMPLATES.map((t, i) => `<button type="button" class="task-chip" data-tpl="${i}" data-cal="${esc(t.calendar)}" style="--c:${CAL_COLORS[t.calendar] || "#ccc"}"><i>${iconHTML(t.icon || titleIcon(t.title) || iconFor(t))}</i>${esc(t.title)}</button>`).join("")}</div>`;
  } else {
    const open = trayTasks();
    $tray.innerHTML = `<div class="tray-row">${open.length ? "" : `<span class="tray-empty"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${T("Keine offenen Aufgaben")}</span>`}${open.map(t => `<button type="button" class="task-chip${t.important ? " is-imp" : ""}" data-task="${t.id}"><i>${iconHTML(iconFor({ icon: t.icon, title: t.title, calendar: "Tasks" }))}</i>${esc(t.title)}</button>`).join("")}</div>`; // neue Aufgaben über den Plus-Knopf
  }
  if (trayOpen) relayout();
}
function relayout() { snapEvents(); hideCoveredHours(); }
function syncBarTray() {
  $barPlan.classList.toggle("is-active", trayOpen && trayMode === "tasks");
  $barTpl.classList.toggle("is-active", trayOpen && trayMode === "templates");
}
// Austausch der Chips beim Umschalten (Einplanen <-> Vorlagen): die alte Reihe blendet aus, die neue blendet gleichzeitig ein
function crossfadeTray(oldRow) {
  const row = $tray.querySelector(".tray-row");
  if (reduced() || !oldRow || !row) return;
  $tray.style.position = "relative";
  Object.assign(oldRow.style, { position: "absolute", left: "0", right: "0", top: row.offsetTop + "px", pointerEvents: "none" });
  $tray.append(oldRow);
  oldRow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out", fill: "forwards" }).onfinish = () => { oldRow.remove(); $tray.style.position = ""; };
  row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60, easing: "ease-out", fill: "backwards" });
}
// Höhe von der Oberkante des Menüs bis zum Bildschirmrand: so weit reicht die weiße Fläche der Ablage hinter das Menü (style.css, body::before)
const measureUnder = () => document.body.style.setProperty("--under", Math.ceil(innerHeight - document.querySelector(".bar").getBoundingClientRect().top) + "px");
addEventListener("resize", () => { if (trayOpen) measureUnder(); });
function openTray(mode) {
  if (sheetOpen || detailOpen) return;
  if (trayOpen) { // anderer Inhalt: nur umschalten
    if (trayMode === mode) return closeTray();
    const oldRow = $tray.querySelector(".tray-row");
    trayMode = mode; renderTray(); syncBarTray();
    crossfadeTray(oldRow);
    return;
  }
  if (tabs.findIndex(t => t.getAttribute("aria-selected") === "true") !== 1) show("week");
  closeMonth(true);
  if (planMonth) { setPlanMonth(null); show("week", 0, true); } // eingeplant wird in der Woche
  trayOpen = true; trayMode = mode;
  measureUnder();
  renderTray();
  $tray.hidden = false;
  syncBarTray();
  layerOpen("tray", () => closeTray());
  trayAnim(true);
}
export function closeTray() {
  if (!trayOpen) return;
  trayOpen = false;
  layerClosed("tray");
  syncBarTray();
  trayAnim(false);
}
// Ablage weich ein-/ausfahren: Höhe animieren, damit der Kalender darüber gleitend schrumpft/wächst
function trayAnim(open) {
  $tray.getAnimations().forEach(a => a.cancel());
  const done = () => { if (!trayOpen) $tray.hidden = true; hideCoveredHours(); }; // kein Einrasten am Ende: das war der 1-px-Sprung
  if (reduced()) { $tray.hidden = !open; return relayout(); }
  $tray.hidden = false;
  const h = $tray.getBoundingClientRect().height, m = parseFloat(getComputedStyle($tray).marginTop), ease = "cubic-bezier(.2,.8,.2,1)", o = { duration: 300, easing: "cubic-bezier(.45,0,.2,1)", fill: "none" }; // Ease-in-out: kein langes Auslaufen unter 1 px/Frame (dort rastet alles einzeln ein)
  const hs = open ? [0, h] : [h, 0], ms = open ? [0, m] : [m, 0]; // Außenabstand mitanimieren, sonst springt der Kalender am Ende um 4 px
  // nur Höhe + Abstand animieren (kein opacity/transform auf der Ablage: das legt eine eigene Ebene an, die am Ende mit einem Pixelversatz verschwindet)
  const a = $tray.animate([{ height: hs[0] + "px", marginTop: ms[0] + "px" }, { height: hs[1] + "px", marginTop: ms[1] + "px" }], o);
  // Während der Animation keine Pixel-Berechnung pro Frame (ruckelt): Termine skalieren in Prozent mit, am Ende wird gerastet
  document.querySelectorAll(".g-event:not(.g-ghost)").forEach(el => {
    if (el.dataset.t === undefined) return;
    el.style.top = el.dataset.t + "%";
    if (el.dataset.h !== undefined) el.style.height = `max(${minEventH()}px, calc(${el.dataset.h}% - 2px))`;
  });
  if (!open) { $tray.style.height = "0px"; $tray.style.marginTop = "0px"; } // nach dem Ausfahren nicht kurz wieder aufspringen
  a.onfinish = a.oncancel = () => { $tray.style.height = ""; $tray.style.marginTop = ""; done(); };
}
let downInBar = false;
document.addEventListener("pointerdown", e => { downInBar = !!e.target.closest(".tray, .bar"); }, true);
// Tipp irgendwo außerhalb der Leiste (und ihrer Knöpfe) schließt sie; nach einem Drag aus der Leiste bleibt sie offen
document.addEventListener("click", e => {
  if (!trayOpen || Date.now() < suppressClickUntil || downInBar || e.target.closest(".tray, .bar, .undo")) return; // Geste in der Leiste begonnen (Scrollen/Ziehen): nie als Tipp außerhalb werten
  closeTray();
}, true);
$barPlan.addEventListener("click", () => openTray("tasks"));
$barTpl.addEventListener("click", () => openTray("templates"));
// Vorlage abgelegt: neuer Termin mit Kalender, Icon und üblicher Dauer der Vorlage; reicht er über Mitternacht, endet er am nächsten Tag (Ende < Beginn, core.js isNight)
export function planTemplate(t, day, start) {
  const before = snap();
  EXTRA.push({ title: t.title, calendar: t.calendar, status: t.status, icon: t.icon || titleIcon(t.title), date: isoDay(day), start: fmtMin(start), end: start + t.dur > 1440 && t.dur < 1440 ? fmtMin(start + t.dur - 1440) : fmtMin(Math.min(start + t.dur, 1440)), notify: t.notify, loc: t.loc, locLink: t.locLink, link: t.link });
  saveExtra();
  show("week", 0, true);
  offerUndo(T("Eingeplant"), before);
}
// Aufgabe abgelegt: wird zur Erinnerung zur abgelegten Uhrzeit und verschwindet aus der Ablage
export function planTask(task, day, start) {
  const before = snap();
  task.due = isoDay(day); task.time = fmtMin(start); task.planned = true; task.carried = undefined; // die Aufgabe selbst bekommt Datum und Uhrzeit (keine Kopie als Erinnerung)
  saveTasks();
  show("week", 0, true);
  renderTray();
  offerUndo(T("Eingeplant"), before);
}

// Tastenkürzel der App ruhen, solange ein Fenster offen ist oder in ein Feld geschrieben wird (Pfeile bewegen dann nur den Cursor)
const typing = () => { const a = document.activeElement; return !!a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable); };
export const keysBlocked = () => monthOpen || sheetOpen || detailOpen || panelOpen || searchOpen || settingsOpen || typing();
function step(d) {
  if (keysBlocked()) return;
  const i = tabs.findIndex(t => t.getAttribute("aria-selected") === "true") + d;
  if (i >= 0 && i < tabs.length) show(tabs[i].dataset.view);
}

document.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "ArrowUp" || e.key === "ArrowDown") stepBox(e.key === "ArrowDown" ? 1 : -1) && e.preventDefault();
});
// Tasks: Pfeil hoch/runter klappt die vorige/nächste Liste auf (Akkordeon)
function stepBox(d) {
  if (keysBlocked()) return false;
  const boxes = [...$view.querySelectorAll(".imp-box")];
  if (!boxes.length) return false;
  const cur = boxes.findIndex(b => b.classList.contains("is-open"));
  const next = boxes[cur < 0 ? (d > 0 ? 0 : boxes.length - 1) : cur + d];
  if (!next) return true;
  next.querySelector(".imp-head").click();
  return true;
}
document.addEventListener("keydown", e => {
  if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!d || keysBlocked()) return;
  if (tabs[0].getAttribute("aria-selected") === "true") agendaShift(d); // Agenda: Tag, Plan: Woche
  else shiftWeek(d);
});

// 1 / 2 / 3: Agenda, Plan, Tasks; Leertaste zweimal schnell: in Plan und Agenda zurück zu heute
let lastSpace = 0;
document.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
  if (keysBlocked()) return;
  const cur = tabs.findIndex(t => t.getAttribute("aria-selected") === "true");
  if (e.key >= "1" && e.key <= "3") { if (cur !== +e.key - 1) show(tabs[+e.key - 1].dataset.view); } // schon dort: nichts neu zeichnen (sonst klappt z. B. in Tasks alles zu)
  else if (e.key === " " && document.activeElement === document.body) { // nur ohne fokussierten Knopf/Termin, dort bedeutet Leertaste „auslösen“
    if (Date.now() - lastSpace < 350) { lastSpace = 0; e.preventDefault(); if (cur === 1) jumpToToday(); else if (cur === 0) agendaGo(0); }
    else lastSpace = Date.now();
  }
});

// Strg+1 / 2 / 3: Reiter wechseln, auch aus Eingabefeldern (nicht bei offenen Fenstern)
document.addEventListener("keydown", e => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.repeat || e.key < "1" || e.key > "3") return;
  if (monthOpen || sheetOpen || detailOpen || panelOpen || searchOpen || settingsOpen) return;
  e.preventDefault();
  const cur = tabs.findIndex(t => t.getAttribute("aria-selected") === "true");
  if (cur !== +e.key - 1) show(tabs[+e.key - 1].dataset.view);
});

let sx, sy, onDates = false, canPull = false, fromEdge = false;
const EDGE = .2; // Plan: Wischen, das in den äußeren 20 % links oder rechts beginnt, wechselt den Reiter, überall sonst die Woche (mit 15 % war der Bereich für die Woche zu groß, mit 25 % zu schmal)
document.addEventListener("touchstart", e => {
  if (sheetOpen || detailOpen || searchOpen || panelOpen || settingsOpen) { sx = null; return; } // Geste gehört dem offenen Menü (auch wenn es beim Loslassen schon zu ist, z. B. Detail nach unten weggewischt: kein Sprung zu heute)
  if (e.target.closest(".tray, .bar, .a-grid-tasks, .pm-card")) { sx = null; return; } // Ablage und Task-Reihe im Tagesplan scrollen selbst, Leiste wechselt keine Seiten
  sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  fromEdge = sx < innerWidth * EDGE || sx > innerWidth * (1 - EDGE);
  canPull = scrollY <= 0 && $view.scrollTop <= 0 && !e.target.closest(".month-handle, .m-close, .g-event, .month");
  onDates = !!e.target.closest(".g-head, .a-strip-clip"); // Wischen in der Datumszeile wechselt die Woche
}, { passive: true });
document.addEventListener("touchend", e => {
  if (sx == null) return;
  if (Date.now() - lastDragEnd < 600) { sx = null; return; } // nach einem Drag kein Seitenwechsel
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  sx = null;
  if (sheetOpen || detailOpen || searchOpen || panelOpen || settingsOpen) return;
  if (monthOpen) {
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx * dirX < 0 ? 1 : -1); // RTL: nach rechts wischen = vorwärts
    else if (dy < -60 && Math.abs(dy) > Math.abs(dx) * 1.5) closeMonth();
    return;
  }
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    if (onDates) return; // in der Datumszeile übernimmt das Ziehen (hd) den Wochenwechsel
    if (tabs[1].getAttribute("aria-selected") === "true" && !fromEdge) shiftWeek(dx * dirX < 0 ? 1 : -1); // Plan: Wischen in der Mitte wechselt die Woche
    else step(dx * dirX < 0 ? 1 : -1); // sonst (Agenda, Tasks, Rand im Plan): Wischen wechselt den Reiter (Tage wechseln nur über die Datumszeile)
  }
  else if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5 && tabs[1].getAttribute("aria-selected") === "true" && (planMonth ? dy > 0 : dy < 0)) { if (planMonth) closePlanMonth(); else openPlanMonth(); } // Plan: nach oben wischen = Monat, dort nach unten = Woche
  else if (canPull && !planMonth && tabs[1].getAttribute("aria-selected") === "true" && dy > 90 && dy > Math.abs(dx) * 1.5) jumpToToday(); // Ziehen nach unten am Anfang: nur im Plan zurück zu heute (in Agenda und Tasks passiert nichts)
}, { passive: true });

// Tasks: Die Seite scrollt nie. Wischen (Touch) und Mausrad blättern von Liste zu Liste: nach unten die nächste (die offene klappt zu), nach oben die vorige.
// Touch: der erste Schritt braucht 60 px, jeder weitere im selben Wisch je ca. 160 px. Mausrad: eine Raste je Schritt (Touchpad: ca. 40 px), mindestens 0,45 s Pause dazwischen.
let bsy = null, bsDir = 0;
// Passt die offene Liste nicht ganz, blättert ein Schritt erst seitenweise durch ihre Aufgaben (eine Zeile bleibt zur Orientierung stehen), danach zur nächsten bzw. vorigen Liste.
const openInner = () => $view.querySelector(".imp-box.is-open > .imp-body > div");
const pageList = d => {
  const sc = openInner();
  if (!sc || (d > 0 ? sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2 : sc.scrollTop <= 0)) return false;
  const row = sc.querySelector(".imp-row")?.offsetHeight || 38;
  sc.scrollTo({ top: sc.scrollTop + d * Math.max(row, sc.clientHeight - row), behavior: reduced() ? "auto" : "smooth" });
  return true;
};
const stepList = d => {
  if (pageList(d)) return true;
  const boxes = [...$view.querySelectorAll(".imp-box")], cur = boxes.findIndex(b => b.classList.contains("is-open"));
  if (cur >= 0 && !boxes[cur + d]) return false; // erste bzw. letzte Liste offen und ganz durchgeblättert: hier ist Schluss (kein Umspringen)
  stepBox(d); $view.scrollTop = 0; const t = $view.querySelector(".tasks"); if (t) t.scrollTop = 0; // (Tastatur-Markierung kann per scrollIntoView verschoben haben)
  const sc = openInner(); if (sc) sc.scrollTop = d > 0 ? 0 : sc.scrollHeight; // zurück: an der letzten Seite der vorigen Liste ankommen
  markMore();
  return true;
};
document.addEventListener("touchstart", e => { bsy = e.target.closest(".tasks") && !e.target.closest(".imp-in") ? e.touches[0].clientY : null; bsDir = 0; }, { passive: true });
document.addEventListener("touchmove", e => {
  if (bsy == null || monthOpen || sheetOpen || detailOpen || panelOpen || searchOpen || settingsOpen || taskDragging() || Date.now() < taskGestureUntil) return;
  const y = e.touches[0].clientY, dy = y - bsy, d = dy < 0 ? 1 : -1;
  if (Math.abs(dy) < (bsDir ? 160 : 60) || (bsDir && d !== bsDir)) return;
  if (!stepList(d)) return; // oberste Liste bzw. letzte Seite: es passiert nichts
  bsDir = d; bsy = y; canPull = false; // kein „zurück zu heute“ nach einem Listenwechsel
}, { passive: true });
let wAcc = 0, wLast = 0;
$view.addEventListener("wheel", e => {
  if (!e.target.closest(".tasks") || e.ctrlKey || !e.deltaY) return;
  e.preventDefault();
  const d = e.deltaY > 0 ? 1 : -1, now = Date.now();
  if (now - wLast > 250 || Math.sign(wAcc) !== d) wAcc = 0; // neue Drehbewegung bzw. Richtungswechsel
  wAcc += e.deltaY;
  if (Math.abs(wAcc) < 40 || now - wLast < 450) return; // eine Rad-Raste (je nach Gerät 50–120) reicht; Touchpads liefern viele kleine Werte, die sich aufsummieren
  wAcc = 0; wLast = now;
  stepList(d);
}, { passive: false });

// Task-Reihe im Tagesplan der Agenda: das Mausrad scrollt sie waagerecht (Touch: Wischen, siehe touch-action in style.css)
$view.addEventListener("wheel", e => {
  const row = e.target.closest(".a-grid-tasks");
  if (!row || e.ctrlKey || !e.deltaY || e.deltaX || row.scrollWidth <= row.clientWidth) return;
  e.preventDefault(); row.scrollLeft += e.deltaY;
}, { passive: false });

// Fläche der sieben Datumsköpfe (RTL: der erste Tag steht rechts)
const headBox = heads => { const rs = [heads[0], heads[6]].map(x => x.getBoundingClientRect()), L = Math.min(rs[0].left, rs[1].left), R = Math.max(rs[0].right, rs[1].right); return { L, W: R - L, top: rs[0].top, h: Math.max(...heads.map(x => x.getBoundingClientRect().height)) }; }; // h: höchster Kopf, der von heute ist niedriger
// Sprung in eine andere Woche (z. B. zurück zu heute): die Datumsköpfe gleiten dorthin, statt zu springen.
// render zeichnet die neue Woche; die Leiste liegt darüber und läuft von der alten zur neuen Woche.
function slideHeads(toOffset, render) {
  const heads = [...$view.querySelectorAll(".g-head")];
  if (heads.length !== 7 || toOffset === weekOffset || reduced()) return render();
  const { L, W, top, h } = headBox(heads), gap = 5, step = W + gap, now = new Date(), base = mondayOf(now); // gap wie column-gap in style.css (.gantt, .head-strip, .g-body)
  const forward = toOffset > weekOffset, a = addDays(base, weekOffset * 7), b = addDays(base, toOffset * 7);
  document.querySelectorAll(".head-clip").forEach(c => c.remove()); // übrig gebliebene Leisten entfernen
  const clip = Object.assign(document.createElement("div"), { className: "head-clip" });
  Object.assign(clip.style, { left: L + "px", top: top + "px", width: W + "px", height: h + "px" });
  const strip = Object.assign(document.createElement("div"), { className: "head-strip" });
  strip.style.cssText = `width:${2 * W + gap}px;grid-template-columns:repeat(14,minmax(0,1fr))`;
  strip.innerHTML = forward ? weekHeadsHTML(a, now) + weekHeadsHTML(b, now) : weekHeadsHTML(b, now) + weekHeadsHTML(a, now);
  clip.appendChild(strip);
  document.body.appendChild(clip);
  strip.style.transform = `translateX(${(forward ? 0 : -step) * dirX}px)`;
  render();
  const gantt = $view.querySelector(".gantt");
  gantt?.classList.add("is-head-drag");
  let done = false;
  const finish = () => { if (done) return; done = true; clip.remove(); $view.querySelector(".gantt")?.classList.remove("is-head-drag"); }; // das aktuelle Raster (falls währenddessen neu gezeichnet wurde)
  strip.animate([{ transform: `translateX(${(forward ? 0 : -step) * dirX}px)` }, { transform: `translateX(${(forward ? -step : 0) * dirX}px)` }],
    { duration: 560, easing: "cubic-bezier(.3, .6, .25, 1)", fill: "forwards" }).onfinish = finish;
  setTimeout(finish, 800);
}

// Datumszeile ziehen (Touch und Maus): die Datumsköpfe laufen mit dem Finger mit, die Nachbarwochen schieben sich nach.
// Beim Loslassen rastet die Zeile auf einen Wochenanfang (Montag) ein; ab ca. 30 % Weg oder schneller Wischbewegung geht es eine Woche weiter.
let hd = null;
function headDragStart() {
  const heads = [...$view.querySelectorAll(".g-head")];
  if (heads.length !== 7) return false;
  const { L, W, top, h } = headBox(heads), gap = 5, now = new Date(), monday = addDays(mondayOf(now), weekOffset * 7); // gap wie column-gap in style.css
  const clip = Object.assign(document.createElement("div"), { className: "head-clip" });
  Object.assign(clip.style, { left: L + "px", top: top + "px", width: W + "px", height: h + "px" });
  const strip = Object.assign(document.createElement("div"), { className: "head-strip" });
  strip.style.width = 3 * W + 2 * gap + "px";
  strip.innerHTML = weekHeadsHTML(addDays(monday, -7), now, false) + weekHeadsHTML(monday, now) + weekHeadsHTML(addDays(monday, 7), now, false);
  clip.appendChild(strip);
  document.body.appendChild(clip);
  $view.querySelector(".gantt").classList.add("is-head-drag"); // Originale ausblenden, die Leiste übernimmt
  Object.assign(hd, { clip, strip, W, step: W + gap, active: true });
  strip.style.transform = `translateX(${-hd.step * dirX}px)`;
  return true;
}
function headDragEnd(commit) {
  const h = hd; hd = null;
  if (!h?.active) return;
  const dx = Math.max(-h.step, Math.min(h.step, (h.dx || 0) * dirX)), v = (h.vx || 0) * dirX; // RTL: Weg gespiegelt, damit „nach links“ immer „zurück“ meint
  const flick = Math.abs(dx) > 24; // Wischbewegung zählt erst ab einem Mindestweg
  const target = commit ? (dx < -h.W * .3 || (flick && v < -.5) ? 1 : dx > h.W * .3 || (flick && v > .5) ? -1 : 0) : 0;
  markDragEnd(300);
  const from = (-h.step + dx) * dirX, to = (-h.step - target * h.step) * dirX;
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    if (target) shiftWeek(target); // neue Woche zeichnen; die Köpfe stehen bereits genau dort
    h.clip.remove();
    $view.querySelector(".gantt")?.classList.remove("is-head-drag");
  };
  if (reduced() || from === to) { h.strip.style.transform = `translateX(${to}px)`; return finish(); }
  h.strip.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 560, easing: "cubic-bezier(.3, .6, .25, 1)", fill: "forwards" }).onfinish = finish; // bewusst langsam: man soll die Köpfe einrasten sehen
  setTimeout(finish, 800); // Absicherung, falls die Animation nicht abläuft (z. B. Tab im Hintergrund)
}
document.addEventListener("pointerdown", e => {
  hd = null;
  if (e.button > 0 || monthOpen || sheetOpen || detailOpen || searchOpen || dnd) return;
  if (tabs.findIndex(t => t.getAttribute("aria-selected") === "true") !== 1) return;
  if (!e.target.closest(".g-head") || e.target.closest(".month-handle")) return;
  hd = { x0: e.clientX, y0: e.clientY, t0: Date.now(), active: false, dx: 0 };
});
document.addEventListener("pointermove", e => {
  if (!hd) return;
  const dx = e.clientX - hd.x0, dy = e.clientY - hd.y0;
  if (!hd.active) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { hd = null; return; } // senkrecht (z. B. zurück zu heute) gehört nicht hierher
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
    if (!headDragStart()) { hd = null; return; }
    hd.t0 = Date.now(); hd.x0 = e.clientX; return; // ab hier zählt der Weg
  }
  const now = Date.now();
  hd.vx = (dx - hd.dx) / Math.max(1, now - (hd.tl || hd.t0)); // px/ms, letzter Abschnitt
  hd.tl = now; hd.dx = dx;
  hd.strip.style.transform = `translateX(${(-hd.step + Math.max(-hd.step, Math.min(hd.step, dx * dirX))) * dirX}px)`;
});
document.addEventListener("pointerup", () => headDragEnd(true));
document.addEventListener("pointercancel", () => headDragEnd(false));

// Uhrzeit: neu zeichnen, sobald eine neue Minute beginnt (start.js prüft alle 5 s und beim Zurückkehren in die App). Gibt true zurück, wenn gezeichnet wurde
let drawnMin = Math.floor(Date.now() / 60000);
export function clockTick(now = Date.now()) {
  const m = Math.floor(now / 60000);
  if (m === drawnMin || document.hidden) return false;
  if (sheetOpen || detailOpen || panelOpen || searchOpen || monthOpen || settingsOpen || trayOpen || dnd || taskDragging() || tp?.active) return false;
  const f = document.activeElement;
  if (f && (/INPUT|TEXTAREA|SELECT/.test(f.tagName) || f.isContentEditable)) return false; // beim Tippen nichts neu zeichnen; Knöpfe dürfen den Fokus haben
  drawnMin = m;
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  return true;
}
