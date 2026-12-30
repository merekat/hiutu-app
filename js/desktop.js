// Desktop-Ansicht: Agenda, Plan und Tasks nebeneinander statt als drei Reiter, Navigation als Spalte am Rand (desktop.css). Gilt ab 1280 px Breite mit Maus oder Trackpad (desk() in dom.js); darunter bleibt alles, wie es ist.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Jedes Neuzeichnen zeichnet alle drei Spalten: Das Modul legt sich dafür um die Ansichten in VIEWS. Welcher Reiter „gewählt“ ist, folgt der Spalte, in die man klickt, denn daran hängen z. B. Blättern und Neuzeichnen.
import { agendaDay, agendaGo, agendaShift, agMode } from "agenda";
import { CAL_COLORS } from "cals";
import { addDays, esc, eventsForWeek, EVREFS, isoDay, mins, mondayOf, sameDay, saveTasks, snap, startOfDay, TASKS } from "core";
import { detailOpen } from "detail";
import { dnd, moveEvent, suppressClickUntil } from "dnd";
import { $bar, $view, desk, tabs } from "dom";
import { gateOpen } from "gate";
import { dirX, LOCALE, RTL, T } from "i18n";
import { iconFor, iconHTML } from "icons";
import { shiftPlanMonth } from "planmonth";
import { openSettings } from "settings";
import { reduced, wave } from "sheet";
import { closeTray, keysBlocked, shiftWeek, show } from "shell";
import { tgCancel } from "task-gestures";
import { listName, listOf, TASK_COLORS, TASK_LISTS } from "tasks";
import { offerUndo } from "undo";
import { isPast, planMonth, setPlanMonth, setWeekOffset, shortTitle, T_END, T_START, VIEWS, weekOffset } from "views";
const root = document.documentElement, orig = { ...VIEWS };
const active = () => tabs.find(t => t.getAttribute("aria-selected") === "true")?.dataset.view;
const pick = v => tabs.forEach(t => t.setAttribute("aria-selected", String(t.dataset.view === v)));
const monday = () => addDays(mondayOf(new Date()), weekOffset * 7);
const agendaTo = d => { pick("today"); agendaGo(Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5)); };
const svg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`, PREV = svg("M15 6l-6 6 6 6"), NEXT = svg("M9 6l6 6-6 6"), BACK_KEY = RTL ? "→" : "←", FWD_KEY = RTL ? "←" : "→";
const tip = (t, key) => `data-tip="${t}" aria-label="${t}"${key ? ` data-key="${key}"` : ""}`;

// ---------- Spalten ----------
// Agenda: Liste der App, Höhe der Karten nach Dauer, gestaucht (Wurzel): 15 min 32 px, 30 min 44, 1 h 62, 2 h 88, ab 6 h 150
export const cardHeight = m => Math.round(Math.min(150, Math.max(32, 8 * Math.sqrt(m))));
const agendaHTML = now => {
  const box = document.createElement("template"); box.innerHTML = orig.today(now).html;
  box.content.querySelectorAll(".a-card[data-ev]:not(.is-task)").forEach(c => {
    const e = EVREFS[c.dataset.ev], it = c.closest(".a-item"), h = it.matches(".is-parent") ? 40 : cardHeight(mins(e.end) - mins(e.start));
    c.style.setProperty("--h", h + "px"); it.classList.toggle("is-tall", h >= 54);
  });
  return box.innerHTML;
};
const agendaHead = now => {
  const day = agendaDay(now), long = day.toLocaleDateString(LOCALE, { weekday: "long" }), date = day.toLocaleDateString(LOCALE, { day: "numeric", month: "long" }), today = sameDay(day, now);
  return `<header class="dk-d"><span>${today ? T("Heute") : long}<small>${today ? `${long}, ${date}` : date}</small></span>
    <button type="button" data-agsug ${tip(T("Tasks in den Tag holen"))} aria-pressed="${agMode}"${agMode ? ` class="is-active"` : ""}>${document.querySelector("#bar-agtasks svg").outerHTML}</button>
    <button type="button" data-aday="-1" ${tip(T("Voriger Tag"), "⇧ " + BACK_KEY)}>${PREV}</button><button type="button" data-aday="1" ${tip(T("Nächster Tag"), "⇧ " + FWD_KEY)}>${NEXT}</button></header>`;
};
const planTitle = now => {
  const f = (d, o) => d.toLocaleDateString(LOCALE, o), name = (m, y) => `<h1 class="dk-h">${m}<small>${y}</small></h1>`;
  if (planMonth) return name(f(planMonth.first, { month: "long" }), f(planMonth.first, { year: "numeric" }));
  const a = addDays(mondayOf(now), weekOffset * 7), b = addDays(a, 6), m = d => f(d, { month: "long" });
  return name(a.getMonth() === b.getMonth() ? m(a) : `${m(a)} – ${m(b)}`, f(b, { year: "numeric" }));
};
const planHead = now => {
  const pm = !!planMonth, mode = (m, t, key, on) => `<button type="button" data-mode="${m}" ${tip(t, key)}${on ? ` class="is-on"` : ""}>${t}</button>`;
  return `${planTitle(now)}<div class="sh-seg dk-seg" style="--i:${+pm}">${mode("w", T("Woche"), "W", !pm)}${mode("m", T("Monat"), "M", pm)}</div>
    <div class="dk-cap"><button type="button" class="dt-back" data-pweek="-1" ${tip(pm ? T("Vorheriger Monat") : T("Vorige Woche"), BACK_KEY)}>${PREV}</button><button type="button" class="m-chip" data-pweek="0" data-tip="${T("Zurück zu heute")}" data-key="T">${T("Heute")}</button><button type="button" class="dt-back" data-pweek="1" ${tip(pm ? T("Nächster Monat") : T("Nächste Woche"), FWD_KEY)}>${NEXT}</button></div>`;
};
// Der Monat misst seine Höhe an der ganzen Seite und am Plus-Knopf unten: Solange gemessen wird, zählen hier Kopf und Rand des Plans
const planHTML = now => {
  if (!planMonth) return orig.week(now).html;
  const add = $bar.querySelector(".bar-add"); $view.style.padding = "28px 0 26px"; add.style.display = "none";
  try { return orig.week(now).html; } finally { $view.style.padding = add.style.display = ""; }
};
// Erledigt: statt des Plans je Liste eine Spalte, darin nach Tagen, das Neueste oben
let doneOn = false;
const doneHTML = now => {
  const done = TASKS.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const when = t => { if (!t.doneAt) return T("Früher"); const d = new Date(t.doneAt), n = Math.round((startOfDay(now) - startOfDay(d)) / 864e5); return n === 0 ? T("Heute") : n === 1 ? T("Gestern") : d.toLocaleDateString(LOCALE, { day: "numeric", month: "long" }); };
  const rows = L => { let g = null; return L.map(t => { const w = when(t), h = w === g ? "" : `<li class="dk-when">${w}</li>`; g = w; return `${h}<li class="dk-it"><button type="button" data-undone="${t.id}" ${tip(T("Zurückholen"))}>${svg("M6 12.5l4 4 8-9")}</button><span>${esc(t.title)}</span></li>`; }).join(""); };
  return `<div class="dk-done">${TASK_LISTS.map(l => { const L = done.filter(t => listOf(t) === l); return `<section class="dk-col"><h2><i style="--c:${TASK_COLORS[l] || "var(--muted)"}"></i><span>${esc(listName(l))}</span><small>${L.length || ""}</small></h2>${L.length ? `<ul>${rows(L)}</ul>` : `<p>${T("Noch nichts erledigt")}</p>`}</section>`; }).join("")}</div>`;
};
let keep = null; // Scrollstand von Agenda und Tasks über das Neuzeichnen
const scrollers = () => [$view.querySelector(".dk-a .a-scroll"), $view.querySelector(".dk-t .dk-b")];
const drawAll = now => {
  const [a, t] = scrollers(); keep = [active() !== "today" && a?.scrollTop, t?.scrollTop];
  return { range: "", wide: true, html: `<div class="dk-g">
    <section class="dk-c dk-a" data-col="today">${agendaHead(now)}<div class="dk-b">${agendaHTML(now)}</div></section>
    <section class="dk-c dk-p" data-col="week"><div class="dk-w">${doneOn ? `<h1 class="dk-h">${T("Erledigt")}</h1>` : planHead(now)}</div><div class="dk-b">${doneOn ? doneHTML(now) : planHTML(now)}</div></section>
    <section class="dk-c dk-t" data-col="future"><header class="dk-w"><h1 class="dk-h">${T("Tasks")}</h1><button type="button" data-tdone${doneOn ? ` class="is-active"` : ""} ${tip(doneOn ? T("Zurück zum Plan") : T("Erledigt"), "E")}>${document.querySelector("#bar-done svg").outerHTML}</button></header><div class="dk-b">${orig.future(now).html}</div></section></div>` };
};
for (const k in orig) VIEWS[k] = now => desk() ? drawAll(now) : orig[k](now);

// ---------- Nach jedem Zeichnen ----------
// Agenda und Tasks beginnen auf der Höhe des Rasters im Plan. Ohne Raster (Monat, Erledigt) bleibt die letzte Lage; Ganztägiges der Agenda steht darüber
const topOf = el => { let y = 0; for (; el; el = el.offsetParent) y += el.offsetTop; return y; }; // ohne laufende Bewegung und Scrollstand
const level = () => {
  const g = desk() && $view.querySelector(".dk-p .g-body"); if (!g) return; const y = topOf(g);
  for (const [k, box, first] of [["--dk-ay", ".dk-a .dk-b", ".a-list > *"], ["--dk-ty", ".dk-t .dk-b", ".imp-box"]]) {
    const f = $view.querySelector(`${box} ${first}`); if (!f) continue;
    const now = parseFloat(root.style.getPropertyValue(k)) || 0, to = Math.max(0, y - topOf(f.querySelector(".a-card") || f) + now);
    if (Math.abs(to - now) > .4) root.style.setProperty(k, to + "px");
  }
};
// Tag der Agenda im Plan markieren
const markDay = () => {
  $view.querySelectorAll(".dk-p .g-head").forEach((h, i) => h.classList.toggle("is-shown", sameDay(addDays(monday(), i), agendaDay())));
  $view.querySelectorAll(".pm-day").forEach(b => b.classList.toggle("is-sel", sameDay(new Date(+b.dataset.pm), agendaDay())));
};
// Monat: jeder Tag hat vier schmale Spalten. Jeder Eintrag steht auf der Höhe seiner Uhrzeit in der ersten freien, Länge nach Dauer; gleiche kurze Termine hintereinander sind ein Feld mit Anzahl. Was nicht passt, steht unten als „+N“
// evs: Einträge eines Tages, H: Höhe in px. Liefert { list: [{ e, n, task, past, ico, col, y, h }], rest }
export const monthTiles = (evs, H, now) => {
  const len = T_END - T_START, end = [0, 0, 0, 0], units = [], list = []; let rest = 0;
  evs.filter(e => !e.allDay && e.start).map(e => { const a = mins(e.start) / 60; return { e, a, b: Math.max(a, mins(e.end || e.start) / 60), task: !!e.reminder, past: isPast(e, now), ico: iconFor(e), n: 1 }; })
    .filter(x => x.task || x.b > T_START && x.a < T_END).sort((x, y) => x.a - y.a || y.b - x.b).forEach(x => {
      const c = !x.task && x.b - x.a < .5 && units.findLast(u => !u.task && u.b - u.a < 1.5 && u.ico === x.ico && x.a >= u.b - .01 && x.a <= u.b + 1 / 6);
      if (c) { c.b = x.b; c.n++; c.past = c.past && x.past; } else units.push(x);
    });
  for (const u of units) {
    const min = u.task ? 14 : 17, y0 = Math.max(0, Math.min((Math.max(u.a, T_START) - T_START) / len * H, H - min)), h0 = Math.max(min, (Math.min(u.b, T_END) - Math.max(u.a, T_START)) / len * H - 1);
    let col = end.findIndex(v => v <= y0 + 2); if (col < 0) col = end.indexOf(Math.min(...end));
    const y = Math.max(y0, end[col]), h = Math.min(h0, H - y);
    if (h < min - .5) { rest += u.n; continue; }
    end[col] = y + h + 2; list.push({ ...u, col, y, h });
  }
  return { list, rest };
};
const tileHTML = u => `<span class="pm-ev${u.task ? " is-tk" : ""}${u.e.task?.important ? " is-imp" : ""}${u.e.status === "planned" ? " is-plan" : ""}${u.past && !u.task ? " is-past" : ""}" data-cal="${esc(u.e.calendar)}" style="top:${u.y.toFixed(1)}px;height:${u.h.toFixed(1)}px;inset-inline-start:calc(${u.col} * (100% + 2px) / 4);width:calc((100% - 6px) / 4);--c:${CAL_COLORS[u.e.calendar] || "var(--line)"}">${u.ico ? `<i class="pm-ic">${iconHTML(u.ico)}</i>` : `<b>${esc(u.e.title.slice(0, 2))}</b>`}${u.n > 1 ? `<b>${u.n}</b>` : ""}</span>`;
const fillMonth = () => $view.querySelectorAll(".pm-wk").forEach(wk => {
  const days = [...wk.querySelectorAll(".pm-day")].map(b => new Date(+b.dataset.pm)), evs = eventsForWeek(mondayOf(days[0])).filter(e => !e.hideInWeek), now = new Date();
  wk.querySelectorAll(".pm-col").forEach((c, i) => { const H = c.clientHeight, { list, rest } = monthTiles(evs.filter(e => sameDay(e.day, days[i])), H, now); c.innerHTML = list.map(tileHTML).join("") + (rest ? `<span class="pm-more" style="top:${H - 12}px">+${rest}</span>` : ""); });
});
new MutationObserver(() => {
  if (!desk()) return;
  if (keep) { scrollers().forEach((el, i) => { if (el && keep[i]) el.scrollTop = keep[i]; }); keep = null; }
  if (planMonth) fillMonth();
  markDay(); level();
}).observe($view, { childList: true });
addEventListener("resize", () => setTimeout(level, 0));

// ---------- Klicks in den Spalten ----------
// Die Spalte unter dem Klick wird der „gewählte Reiter“, die Leiste gehört immer zum Plan
const col = e => { if (!desk()) return; const c = e.target.closest?.("[data-col]"); if (c) pick(c.dataset.col); else if (e.target.closest?.(".bar")) pick("week"); };
addEventListener("pointerdown", col, true); addEventListener("contextmenu", col, true);
$view.addEventListener("click", e => {
  if (!desk()) return;
  const q = s => e.target.closest(s), day = q("[data-aday]"), head = q(".dk-p .g-head"), page = q("[data-pweek]"), mode = q("[data-mode]"), undone = q("[data-undone]");
  if (day) { pick("today"); agendaShift(+day.dataset.aday); }
  else if (head) agendaTo(addDays(monday(), [...$view.querySelectorAll(".dk-p .g-head")].indexOf(head))); // Tag im Plan: links in der Agenda zeigen
  else if (page) { pick("week"); if (+page.dataset.pweek) shiftWeek(+page.dataset.pweek); else thisWeek(); }
  else if (mode) mode.dataset.mode === "m" ? toMonth() : toWeek();
  else if (undone) bringBack(undone);
  else if (q("[data-agsug]")) document.getElementById("bar-agtasks").click(); // derselbe Schalter wie Platz 3 der Agenda-Leiste am Handy
});
// Tag im Monat: ein Klick zeigt ihn in der Agenda (statt der Tageskarte), ein Doppelklick öffnet seine Woche
$view.addEventListener("click", e => { const b = desk() && e.target.closest("[data-pm]"); if (b) { e.stopImmediatePropagation(); agendaTo(new Date(+b.dataset.pm)); } }, true);
$view.addEventListener("dblclick", e => { const b = desk() && e.target.closest("[data-pm]"); if (b) toWeek(new Date(+b.dataset.pm)); });
document.getElementById("bar-set").addEventListener("click", () => openSettings());

// ---------- Wechsel in der mittleren Spalte: Altes geht, Neues kommt ----------
const EASE = "cubic-bezier(.2, .8, .2, 1)"; let swapping = 0;
const swap = (change, enter) => {
  const run = ++swapping, old = $view.querySelector(".dk-p"), go = () => { if (run !== swapping) return; pick("week"); change(); if (!reduced()) enter($view.querySelector(".dk-p")); };
  if (reduced() || !old) return go();
  [...old.children].forEach(x => x.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.985)" }], { duration: 150, easing: "ease-in", fill: "forwards" })); setTimeout(go, 150);
};
const rise = (x, i = 0, dy = 14) => x.animate([{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: "none" }], { duration: 340, delay: i * 35, easing: EASE, fill: "backwards" });
const zoom = k => p => [...p.children].forEach(x => x.animate([{ opacity: 0, transform: `scale(${k})` }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE }));
const redraw = () => show("week", 0, true);
// now: ohne Bewegung, wenn gleich danach etwas anderes folgt (Blättern, Ziehen)
const setDone = (on, now) => {
  if (on === doneOn) return; if (on) closeTray();
  if (now) { swapping++; doneOn = on; pick("week"); return redraw(); }
  swap(() => { doneOn = on; redraw(); }, on ? p => { rise(p.children[0]); p.querySelectorAll(".dk-col").forEach((c, i) => rise(c, i, 26)); } : zoom(.985));
};
// Noch ein Klick auf „Erledigt“, ein Klick in Agenda, Tasks oder Navigation: zurück zum Plan (der Klick wirkt trotzdem)
document.addEventListener("click", e => {
  if (!desk()) return;
  if (e.target.closest("[data-tdone]")) return setDone(!doneOn);
  if (doneOn && !detailOpen && e.isTrusted && e.target.closest(".dk-a, .dk-t, .bar")) setTimeout(() => setDone(false), 0);
});
function bringBack(b) {
  const t = TASKS.find(x => x.id === b.dataset.undone), li = b.closest("li"); if (!t) return;
  const end = () => { const before = snap(); t.done = false; saveTasks(); show(active(), 0, true); offerUndo(T("Zurückgeholt"), before); };
  if (reduced()) return end();
  const h = li.offsetHeight + "px"; li.animate([{ height: h, opacity: 1 }, { height: h, opacity: 0, offset: .45 }, { height: 0, opacity: 0, marginBottom: 0, paddingBlock: 0 }], { duration: 320, easing: "ease-out", fill: "forwards" }).onfinish = end;
}
function thisWeek() { if (planMonth) return shiftPlanMonth(0); if (weekOffset) { const to = weekOffset > 0 ? -1 : 1; setWeekOffset(0); show("week", to); } }
function toMonth() {
  if (planMonth) return; closeTray(); const d = addDays(monday(), 3); // der Donnerstag entscheidet, zu welchem Monat die Woche gehört
  swap(() => { doneOn = false; setPlanMonth({ first: new Date(d.getFullYear(), d.getMonth(), 1), sel: null, unfold: false }); redraw(); }, zoom(1.04));
}
// Ohne Tag: die Woche des Agenda-Tags, wenn er im gezeigten Monat liegt, sonst die erste des Monats
function toWeek(day) {
  if (!planMonth) return doneOn ? setDone(false) : undefined;
  const f = planMonth.first, a = agendaDay(), d = day || (a.getMonth() === f.getMonth() && a.getFullYear() === f.getFullYear() ? a : f);
  swap(() => { doneOn = false; setWeekOffset(Math.round((mondayOf(d) - mondayOf(new Date())) / 6048e5)); redraw(); }, zoom(.96));
}

// ---------- Ziehen aus Agenda und Task-Listen: in den Plan, im Monat auf einen Tag, aus den Listen auch in die Agenda (an diesem Tag) ----------
// Ab der ersten Bewegung (Listen: sobald es zur Seite geht, senkrecht wird umsortiert) übernimmt das Ziehen des Plans (dnd.js): Es bekommt einen unsichtbaren Stellvertreter gereicht, als wäre er aus dem Plan bzw. der Ablage gegriffen
let src = null, lifting = false, over = null;
const setOver = z => { if (z === over) return; over?.classList.remove("dk-over"); z?.classList.add("dk-over"); over = z; };
const endSrc = () => { if (!src) return; src.el.classList.remove("dk-src"); const p = src.proxy; setTimeout(() => p?.remove(), 0); setOver(null); src = null; };
addEventListener("pointerdown", e => {
  if (lifting) return; endSrc();
  if (!desk() || e.button || e.pointerType === "touch" || document.querySelector(".scrim:not([hidden]):not(.dk-clear)")) return;
  const el = e.target.closest?.(".dk-a :is(.a-card, .a-chip.is-task), .dk-t .imp-row"); if (!el || e.target.closest(".a-check, .a-linkchip, .a-sadd, .task-check, .task-star, input")) return;
  const row = el.matches(".imp-row"), id = el.dataset.id || el.dataset.sugg || el.dataset.task, ev = el.dataset.ev != null ? EVREFS[+el.dataset.ev] : null, task = ev ? ev.task : TASKS.find(t => t.id === id);
  if (ev ? !ev.allDay && ev.start && !ev.ro && !ev.feed : task) src = { el, row, ev, task, x: e.clientX, y: e.clientY };
}, true);
$view.addEventListener("pointerdown", e => { if (src && !src.row) e.stopPropagation(); }); // sonst legt die Agenda ihren eigenen Tagesplan über die Spalte
function lift() {
  if (doneOn) setDone(false, true); // der Plan ist das Ziel
  const s = src, p = document.createElement("button"), ico = iconHTML(s.ev ? iconFor(s.ev) : s.task.icon || iconFor({ calendar: "Tasks", title: s.task.title }));
  if (tgCancel()) document.querySelectorAll(".row-ghost").forEach(x => x.remove());
  p.type = "button"; p.className = "dk-proxy " + (s.ev ? "g-event has-ico" + (s.task ? " is-reminder" : "") : "task-chip") + (s.task?.important ? " is-imp" : "");
  if (s.ev) { p.dataset.ev = s.el.dataset.ev; p.dataset.cal = s.ev.calendar; p.style.setProperty("--c", s.el.style.getPropertyValue("--c")); p.innerHTML = `<i class="ico">${ico}</i><span class="txt">${esc(shortTitle(s.ev))}</span>`; }
  else { p.dataset.task = s.task.id; p.innerHTML = `<i>${ico}</i>${esc(s.task.title)}`; }
  Object.assign(p.style, { position: "fixed", left: s.x - 30 + "px", top: s.y - 6 + "px" }, s.ev && { width: "150px", height: "32px" });
  document.body.append(p); lifting = true;
  p.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: s.x, clientY: s.y, button: 0, buttons: 1, pointerType: "mouse", isPrimary: true })); lifting = false;
  if (!dnd) { p.remove(); src = null; return; }
  dnd.firstStart = -1; // im Plan heißt „dort losgelassen, wo er war“ nichts ändern; hier kommt er von außen
  s.proxy = p; s.on = true; s.el.classList.add("dk-src"); $tip.hidden = true;
}
addEventListener("pointermove", e => {
  if (!src) return;
  if (!src.on) {
    const dx = e.clientX - src.x, dy = e.clientY - src.y; if (Math.hypot(dx, dy) < 7) return;
    if (src.row) { const c = $view.querySelector(".dk-t").getBoundingClientRect(); if (e.clientX >= c.left && e.clientX <= c.right && Math.abs(dx) < Math.abs(dy) * 1.2) return; }
    return lift();
  }
  if (!dnd) return endSrc(); // abgebrochen (Esc, Rechtsklick)
  const t = document.elementFromPoint(e.clientX, e.clientY); setOver(planMonth && t?.closest("[data-pm]") || src.row && t?.closest(".dk-a") || null);
}, true);
addEventListener("pointerup", e => {
  if (!src || e.button === 2) return;
  const s = src, z = s.on && dnd?.active ? over : null; if (s.on && dnd?.target && s.task?.inCal === false) delete s.task.inCal; endSrc();
  if (z) setTimeout(() => { // erst nach dem Aufräumen in dnd.js
    const day = z.dataset.pm ? new Date(+z.dataset.pm) : agendaDay(), t = s.task;
    if (s.ev) { if (!sameDay(day, s.ev.day)) moveEvent(s.ev, day, mins(s.ev.start)); return; }
    const before = snap(); t.due = isoDay(day); t.planned = !!t.time; t.carried = undefined; if (t.inCal === false) delete t.inCal; saveTasks(); show(active(), 0, true); offerUndo(T("Eingeplant"), before);
  }, 0);
}, true);

// ---------- Details am Eintrag statt in der Mitte, ohne Abdunkeln ----------
const $d = document.querySelector(".sheet.detail"), $ds = $d.previousElementSibling, W = 380; let cur = null;
const place = () => {
  const on = desk() && !$d.hidden && cur; $d.classList.toggle("dk-pop", !!on); $ds.classList.toggle("dk-clear", !!on); if (!on) return;
  const r = cur.r, L = r.left - 10 - W, R = r.right + 10, fitL = L > 12, fitR = R + W < innerWidth - 12, wantL = cur.before !== RTL;
  const x = wantL && fitL ? L : fitR ? R : fitL ? L : innerWidth - W - 12;
  $d.style.setProperty("--dk-px", Math.round(x) + "px"); $d.style.setProperty("--dk-py", Math.round(Math.max(16, Math.min(r.top - 8, innerHeight - $d.offsetHeight - 16))) + "px");
};
const drop = () => { cur?.el.classList.remove("dk-open"); cur = null; };
addEventListener("click", e => {
  if (!desk() || e.target === $ds || $d.contains(e.target) || Date.now() < suppressClickUntil) return;
  const hit = e.target.closest?.("[data-ev], [data-group], .task-title, .a-chip[data-task]"), same = cur && hit === cur.el;
  if (detailOpen && !e.target.closest(".undo, .sheet")) { $ds.click(); if (!hit || same) { e.stopPropagation(); e.preventDefault(); return; } } // daneben: nur schließen; auf einem anderen Eintrag: gleich dessen Details
  if (!hit) return;
  drop(); const day = hit.closest(".dk-p") && EVREFS[+(hit.dataset.ev || (hit.dataset.group || "").split(",")[0])]?.day;
  cur = { el: hit, r: hit.getBoundingClientRect(), before: !!day && Math.round((startOfDay(day) - monday()) / 864e5) > 3 }; // die letzten drei Tage im Plan: davor, sonst läge das Fenster über den Tasks
  setTimeout(() => { if (!detailOpen) drop(); else cur?.el.classList.add("dk-open"); }, 0);
}, true);
new MutationObserver(() => { if ($d.hidden) drop(); place(); }).observe($d, { attributes: true, attributeFilter: ["hidden"], childList: true }); new ResizeObserver(place).observe($d);

// ---------- Überfahren: derselbe Eintrag macht in den anderen Spalten eine Welle, wie nach dem Speichern ----------
const keysOf = el => { const id = el.dataset.id || el.dataset.task || el.dataset.sugg; return id ? ["t" + id] : (el.dataset.group || el.dataset.ev || "").split(",").map(i => EVREFS[+i]).filter(Boolean).map(e => e.task ? "t" + e.task.id : [e.title, e.start, e.calendar, e.day && isoDay(e.day)].join("|")); };
const LINK = "[data-ev], [data-group], [data-task], [data-sugg], .imp-row[data-id]", busy = new Set(); let lit = null, soon = 0;
$view.addEventListener("mouseover", e => {
  const el = desk() && !dnd && e.target.closest(LINK) || null; if (el === lit) return; lit = el;
  clearTimeout(soon); if (!el) return;
  soon = setTimeout(() => { // kurz warten: wer nur darüber hinwegfährt, löst nichts aus
    if (dnd || !el.isConnected) return; const k = new Set(keysOf(el)), c = el.closest("[data-col]");
    $view.querySelectorAll(LINK).forEach(x => { if (x.closest("[data-col]") !== c && !busy.has(x) && keysOf(x).some(y => k.has(y))) { busy.add(x); wave(x).then(() => busy.delete(x)); } });
  }, 120);
});
$view.addEventListener("mouseleave", () => { lit = null; clearTimeout(soon); });

// ---------- Tasten (Übersicht: help.js), mit Hinweis beim Überfahren ----------
const press = q => () => $bar.querySelector(q).click();
const KEYS = { n: press(".bar-add"), "+": press(".bar-add"), "/": press("#bar-search"), v: press("#bar-tpl"), p: press("#bar-plan"), ",": press("#bar-set"), e: () => setDone(!doneOn), w: () => toWeek(), m: toMonth, t: () => { if (!sameDay(agendaDay(), new Date())) agendaGo(0); pick("week"); setDone(false, true); thisWeek(); } };
addEventListener("keydown", e => {
  if (!desk() || gateOpen || e.ctrlKey || e.metaKey || e.altKey || e.repeat && !e.key.startsWith("Arrow") || keysBlocked() || dnd || src?.on) return;
  if (e.key === "Escape" && doneOn) { e.stopImmediatePropagation(); return setDone(false); }
  const side = { ArrowLeft: -dirX, ArrowRight: dirX }[e.key], f = KEYS[e.key.toLowerCase()]; if (!side && !f) return;
  e.preventDefault(); e.stopImmediatePropagation(); $tip.hidden = true;
  if (!side) f(); else if (e.shiftKey) { pick("today"); agendaShift(side); } else { pick("week"); setDone(false, true); shiftWeek(side); } // ← → blättert den Plan, mit Umschalt den Tag der Agenda
}, true);
for (const [q, t, k] of [["#bar-search", T("Suche"), "/"], ["#bar-tpl", T("Vorlagen"), "V"], [".bar-add", T("Neu"), "N"], ["#bar-plan", T("Tasks einplanen"), "P"], ["#bar-set", T("Einstellungen"), ","]]) Object.assign($bar.querySelector(q).dataset, { tip: t, key: k });
const $tip = Object.assign(document.createElement("div"), { className: "dk-tip", hidden: true }); document.body.append($tip);
let tipT = 0;
document.addEventListener("mouseover", e => {
  clearTimeout(tipT); const b = desk() && !dnd && e.target.closest("[data-tip]"); if (!b) { $tip.hidden = true; return; }
  const open = () => {
    if (!b.isConnected || dnd) return; $tip.innerHTML = `<span>${b.dataset.tip}</span>${b.dataset.key ? `<kbd>${b.dataset.key}</kbd>` : ""}`; $tip.hidden = false;
    const r = b.getBoundingClientRect(), w = $tip.offsetWidth, h = $tip.offsetHeight, bar = b.closest(".bar");
    $tip.style.left = (bar ? RTL ? r.left - 10 - w : r.right + 10 : Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))) + "px"; $tip.style.top = (bar ? r.top + r.height / 2 - h / 2 : r.bottom + 6) + "px";
  };
  if ($tip.hidden) tipT = setTimeout(open, 350); else open();
});
document.addEventListener("pointerdown", () => { clearTimeout(tipT); $tip.hidden = true; }, true);

// ---------- Ein und aus ----------
const mq = matchMedia("(min-width: 1280px) and (any-pointer: fine)");
const fit = () => { const on = mq.matches && !root.classList.contains("is-overlay"); if (on === desk()) return; root.classList.toggle("is-desk", on); doneOn = false; drop(); place(); if ($view.firstElementChild) show(on ? "week" : active(), 0, true); }; // vor dem ersten Zeichnen (start.js) nur umschalten
mq.addEventListener("change", fit); fit();
