// Seite 1: Agenda – Tagesliste: Termine und Tasks untereinander, mit zeitlichen Hervorhebungen (jetzt, läuft, als Nächstes, Lücken)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { CAL_COLORS } from "cals";
import { addDays, esc, eventLink, eventsForWeek, EVREFS, FLOW, fmtDay, fmtShort, HOLD_MS, isoDay, isVideoUrl, isWeekend, listWindows, mins, mondayOf, occurrenceStart, pad2, parseDay, ref, sameDay, saveExtra, saveTasks, snap, startOfDay, suggestsList, taskDurs, TASKS, longPart } from "core";
import { detailOpen, openDetail, taskEvent } from "detail";
import {
  applyGhost,
  blockClicks,
  blockContext,
  dragTilt,
  dropFor,
  fmtMin,
  lastDragEnd,
  markDragEnd,
  moveEvent,
  noContextUntil,
  SNAP,
  earlyBeyond,
  fingerLift,
  lateBeyond,
  suppressClickUntil
} from "dnd";
import { $view, desk } from "dom";
import { dirX, hebTag, T, tr } from "i18n";
import { iconFor, iconHTML } from "icons";
import { monthOpen } from "month";
import { freeSlots, GAP_STEP, panelOpen, renderPanel } from "panels";
import { searchOpen } from "search";
import { reduced, sheetOpen } from "sheet";
import { hideCoveredHours, placeX, show, snapEvents } from "shell";
import { bySuggest, checkSVG, listOf, nextDue } from "tasks";
import { offerUndo, showNote } from "undo";
import {
  ganttColHTML,
  isPast,
  monthName,
  pct,
  shortTitle,
  SPAN,
  T_END,
  T_START
} from "views";
// Fokus ist immer heute (Wechsel über den Toggle setzt zurück); der Tag lässt sich per Wochenleiste (wischbar) oder Tastatur wechseln (Wischen daneben wechselt den Reiter).
export let agendaOffset = 0; // gezeigter Tag in Tagen ab heute
export const resetAgendaOffset = () => { agendaOffset = 0; }; // der Seitenwechsel springt in der Agenda immer auf heute
export let agGrid = false; try { agGrid = localStorage.getItem("ag-grid") === "1"; } catch {} // Platz 2: Tag als Zeitraster statt Liste (wird gemerkt)
const weekOff = n => { const t = startOfDay(new Date()); return Math.round((addDays(mondayOf(addDays(t, agendaOffset)), 7 * n) - t) / 864e5); }; // erster Tag der Woche n neben der gezeigten, in Tagen ab heute
export const agendaDay = (now = new Date()) => addDays(startOfDay(now), agendaOffset);

// Tasks ohne Uhrzeit, die an diesem Tag fällig sind (auch wiederkehrende)
export const dueOnDay = (t, day) => !t.done && t.inCal !== false && t.due && !t.time && occurrenceStart({ repeat: t.repeat, skip: t.skip, until: t.until }, parseDay(t.due), 0, day);

// Dauer als Text: "25 min", "1 h", "1 h 15 min"
export const agendaDur = m => m < 60 ? `${m} ${T("min")}` : `${Math.floor(m / 60)} ${T("h")}${m % 60 ? ` ${m % 60} ${T("min")}` : ""}`;
// Dauer kurz: "30 min", "8 h", "1:15 h" (für die Zeitspalte)
export const agendaDurShort = m => m < 60 ? `${m} ${T("min")}` : m % 60 ? `${Math.floor(m / 60)}:${pad2(m % 60)} ${T("h")}` : `${m / 60} ${T("h")}`;
// Eine Wochenleiste (7 Tage); sel = Tag (Offset ab heute), der als gewählt gilt
function agendaStrip(mon, now, sel) {
  return `<div class="a-strip">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(mon, i), off = Math.round((startOfDay(d) - startOfDay(now)) / 864e5);
    return `<button type="button" tabindex="-1" class="a-day${off === sel ? " is-sel" : ""}${off === 0 ? " is-today" : ""}${isWeekend(d) ? " is-weekend" : ""}" data-a-off="${off}">${fmtDay(d)}<b>${d.getDate()}</b>${hebTag(d)}${monthName(d, i, addDays(now, sel))}</button>`;
  }).join("")}</div>`;
}

// Link-Chip: auf schmalen Displays unter dem Titel (is-under), sonst rechts in der Karte (is-side); CSS blendet je eine Fassung aus
const linkChip = (u, cls) => `<a class="a-linkchip ${cls}${isVideoUrl(u) ? " is-join" : ""}" tabindex="-1" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${isVideoUrl(u) // Videocall: "Beitreten" statt der Adresse
    ? `<svg viewBox="0 0 24 24"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/></svg>${T("Beitreten")}`
    : `<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"/></svg><span>${esc(u.host.replace(/^www\./, ""))}</span>`}</a>`;
// ---------- Tasks aus den Listen in die Agenda holen (Platz 3 der Leiste) ----------
// Kandidaten: offene Aufgaben ohne Datum und Uhrzeit (Reihenfolge: bySuggest in tasks.js, Alltag vorn, Shopping hinten). Vorschlagszeiten kommen aus den freien Lücken des Tages.
export let agMode = false; // Vorschläge sichtbar
const agCands = () => TASKS.filter(t => !t.done && !t.time && !t.due && t.inCal !== false && suggestsList(listOf(t)))
  .sort(bySuggest);
export function agTimes(day, n = 12) { // freie Startzeiten des Tages, reihum über die Lücken verteilt
  const nowD = new Date(), isT = sameDay(day, nowD);
  if (!isT && day < startOfDay(nowD)) return [];
  const slots = freeSlots(isT ? nowD : new Date(day.getFullYear(), day.getMonth(), day.getDate(), T_START, 0));
  const used = TASKS.filter(k => !k.done && k.time && k.due === isoDay(day)).map(k => mins(k.time)); // Zeiten, zu denen schon ein Task liegt, schlagen wir nicht vor
  const out = [];
  for (let r = 0; r < 6 && out.length < n; r++) slots.forEach(([s, e]) => { const x = s + r * GAP_STEP; if (x <= e - 15 && out.length < n && !used.some(u => Math.abs(u - x) < 15)) out.push(x); });
  return out.sort((a, b) => a - b);
}
// Geschätzte Dauer (Minuten) aus dem Titel: kurz für Anrufe und Nachrichten, lang für große Brocken, sonst 30
const taskDur = t => { const D = taskDurs(); return /anruf|call|antwort|schreib|mail|nachricht|bestell|buchen|erinner|reply|text|message|order|book|remind/i.test(t.title) ? D.short
  : /steuer|erklärung|bewerbung|aufräum|reparier|ausmist|sortier|planen|tax|application|tidy|clean|repair|declutter|sort out/i.test(t.title) ? D.long : D.normal; };
// Wann eine Liste passt (Minuten ab Mitternacht): Arbeit nur werktags in der Arbeitszeit, Shopping nur zu Ladenöffnungszeiten
// Vorschläge: die wichtigsten Kandidaten in die frühesten passenden Lücken. Jede Aufgabe braucht ihre Dauer am Stück und belegt sie,
// das Zeitfenster ihrer Liste muss passen, Sport-Aufgaben bevorzugt direkt nach einem Sport-Termin, nicht zur Zeit eines anderen Tasks.
// minBlock: Mindestabstand in Minuten (im Raster so groß, dass die Pillen nicht übereinanderliegen)
export function agSuggestions(day, n = 4, minBlock = 30) {
  const nowD = new Date(), isT = sameDay(day, nowD);
  if (!isT && day < startOfDay(nowD)) return [];
  const slots = freeSlots(isT ? nowD : new Date(day.getFullYear(), day.getMonth(), day.getDate(), T_START, 0)).map(([a, b], g) => [a, b, g]); // g: welche Pause
  const G = slots.length;
  let turn = 0; // Pause, die als Nächste dran ist: Vorschläge reihum auf die Pausen verteilen, nicht alle in die erste
  const taskTimes = TASKS.filter(k => !k.done && k.time && k.due === isoDay(day)).map(k => mins(k.time));
  const sportEnds = eventsForWeek(mondayOf(day)).filter(e => sameDay(e.day, day) && !e.allDay && !e.reminder && e.calendar === "Sport").map(e => mins(e.end)).sort((a, b) => a - b);
  const weekend = isWeekend(day), out = [];
  // placed: schon gesetzte Vorschläge und schon eingeplante Tasks des Tages { list, st, end, g }; g = Pause, in der sie liegen (-1: in keiner)
  const placed = TASKS.filter(k => !k.done && k.time && k.due === isoDay(day)).map(k => { const st = mins(k.time), sl = slots.find(([a, b]) => st >= a && st < b);
    return { list: listOf(k), st, end: st + Math.max(taskDur(k), minBlock), g: sl ? sl[2] : -1 }; });
  const dist = (a0, a1, p) => Math.max(0, a0 - p.end, p.st - a1); // Abstand zwischen [a0, a1] und einem Eintrag (0 = berührt oder überlappt)
  for (const t of agCands()) {
    if (out.length >= n) break;
    const dur = taskDur(t), need = Math.max(dur, minBlock), w = listWindows()[listOf(t)] || { from: 0, to: 1440 };
    if (w.weekdays && weekend) continue;
    const free = (sl, st) => st + need <= Math.min(sl[1], w.to) && !taskTimes.some(u => Math.abs(u - st) < minBlock);
    let hit = null;
    if (listOf(t) === "Sport") for (const e of sportEnds) { // Sport: am liebsten direkt im Anschluss an einen Sport-Termin
      const sl = slots.find(([s, x]) => e >= s - 15 && e < x), st = sl && Math.ceil(Math.max(e, sl[0], w.from) / 15) * 15;
      if (sl && free(sl, st)) { hit = { sl, st }; break; }
    }
    // Gleiche Listen bündeln: in eine Pause mit einem Vorschlag oder eingeplanten Task derselben Liste, dort möglichst direkt daneben; sonst reihum ab der Pause, die dran ist
    const L = listOf(t), same = placed.filter(p => p.list === L);
    const near = (a0, a1, g) => Math.min(Infinity, ...same.filter(p => p.g === g).map(p => dist(a0, a1, p))); // Infinity: keiner derselben Liste in der Pause
    if (!hit) for (const sl of [...slots].sort((a, b) => near(a[0], a[1], a[2]) - near(b[0], b[1], b[2]) || (a[2] - turn + G) % G - (b[2] - turn + G) % G || a[0] - b[0])) {
      const lo = Math.ceil(Math.max(sl[0], w.from) / 15) * 15, hi = Math.min(sl[1], w.to) - need, starts = [];
      for (let st = lo; st <= hi; st += 15) starts.push(st);
      if (same.some(p => p.g === sl[2])) starts.sort((a, b) => near(a, a + need, sl[2]) - near(b, b + need, sl[2]) || a - b); // am nächsten an derselben Liste zuerst
      for (const st of starts) if (free(sl, st)) { hit = { sl, st }; break; }
      if (hit) break;
    }
    if (!hit) continue;
    out.push({ task: t, start: hit.st });
    placed.push({ list: L, st: hit.st, end: hit.st + need, g: hit.sl[2] });
    const [s, e, g] = hit.sl; // die Lücke ist ab jetzt um die Dauer des Vorschlags kleiner
    slots.splice(slots.indexOf(hit.sl), 1, ...[[s, hit.st, g], [hit.st + need, e, g]].filter(([a, b]) => b - a >= 15));
    turn = (g + 1) % G; // mindestens 30 Min. Abstand, damit sich Vorschläge nicht überdecken
  }
  return out.sort((a, b) => a.start - b.start);
}
// Solange der Vorschlagsmodus läuft, bleiben die gezeigten Vorschläge stehen: Wer einen hinzufügt, behält die übrigen samt Uhrzeit. Erst wenn alle weg sind, kommen neue
let agHeld = null;
function agShown(day, n = 4, minBlock = 30) {
  const key = [isoDay(day), n, minBlock].join("|"), nowD = new Date();
  if (agHeld?.key === key) {
    const cands = new Set(agCands().map(t => t.id)), slots = freeSlots(sameDay(day, nowD) ? nowD : new Date(day.getFullYear(), day.getMonth(), day.getDate(), T_START, 0));
    const used = TASKS.filter(k => !k.done && k.time && k.due === isoDay(day)).map(k => mins(k.time));
    const left = agHeld.list.filter(({ id, start }) => cands.has(id) && slots.some(([a, b]) => start >= a && start < b) && !used.some(u => Math.abs(u - start) < minBlock)); // Zeit vorbei oder inzwischen belegt: fällt weg
    if (left.length) return left.map(({ id, start }) => ({ task: TASKS.find(t => t.id === id), start }));
  }
  const list = agSuggestions(day, n, minBlock);
  agHeld = { key, list: list.map(({ task, start }) => ({ id: task.id, start })) };
  return list;
}
function agSchedule(task, start) {
  const before = snap();
  Object.assign(task, { due: isoDay(agendaDay()), time: fmtMin(start), planned: true, carried: undefined });
  saveTasks();
  if (panelOpen) renderPanel();
  show("today", 0, true);
offerUndo(T("Eingeplant {0}", fmtMin(start)), before);
}
// Elternteil je Eintrag ({s, t, task} in Minuten, nach Beginn sortiert): Index oder -1
// Vorrang hat der engste Termin, der ihn ganz umfasst; sonst der zuletzt begonnene, in dem er beginnt (ragt dann hinaus)
export const nestParents = items => items.map((it, i) => {
  if (it.task) return -1;
  let p = -1, q = -1;
  items.forEach((o, j) => {
    if (o.task || j === i || !(it.s < o.t && (o.s < it.s || o.s === it.s && o.t > it.t))) return;
    if (o.t >= it.t) { if (p < 0 || o.t - o.s < items[p].t - items[p].s) p = j; }
    else if (q < 0 || o.s > items[q].s) q = j;
  });
  return p >= 0 ? p : q;
});
export function agendaHTML(now) {
  const day = agendaDay(now), isToday = agendaOffset === 0;
  const all = eventsForWeek(mondayOf(day)).filter(e => sameDay(e.day, day) && !e.hideInWeek);
  const allDay = all.filter(e => e.allDay);
  const nm = now.getHours() * 60 + now.getMinutes();
  // Termine und Tasks mit Uhrzeit untereinander, nach Beginn sortiert; Tasks ohne Uhrzeit folgen am Ende
  const items = all.filter(e => !e.allDay && e.start).map(e => ({ e, s: mins(e.start), t: e.reminder ? mins(e.start) : mins(e.end), task: !!e.reminder }));
  if (agMode) agShown(day).forEach(({ task, start }) => items.push({ e: { title: task.title, calendar: "Tasks", start: fmtMin(start), end: fmtMin(start), reminder: true, allDay: false, day, icon: task.icon }, s: start, t: start, task: true, sugg: task }));
  items.sort((a, b) => a.s - b.s || (a.task ? 1 : 0) - (b.task ? 1 : 0) || b.t - a.t); // bei gleichem Beginn: Termine vor Tasks, der längere (umfassende) Termin zuerst
  const nextIdx = isToday ? items.findIndex(it => it.s > nm && !it.sugg) : -1; // der nächste Eintrag
  // Verschachtelung wie im Plan: ein Termin, der während eines anderen beginnt, ist dessen Kind, auch wenn er über dessen Ende hinausragt (gleicher Beginn zählt nur, wenn der andere länger ist)
  const parentOf = nestParents(items);
  const depth = items.map((_, i) => { let d = 0, p = parentOf[i]; while (p >= 0) { d++; p = parentOf[p]; } return d; }); // Verschachtelungstiefe (0 = oberste Ebene)
  const ancOf = i => { const out = []; let p = parentOf[i]; while (p >= 0) { out.push(p); p = parentOf[p]; } return out; }; // Elternteile, nächster zuerst
  const lastChild = items.map((_, a) => { let m = -1; items.forEach((__, j) => { if (j > m && ancOf(j).includes(a) && (parentOf[j] === a || items[j].s < items[a].t)) m = j; }); return m; }); // letzter Eintrag in der Klammer von a (tiefere Ebenen nur, solange sie vor dem Ende von a beginnen)
  // Endet ein umfassender Termin erst nach den enthaltenen Terminen (z. B. nach Tasks dazwischen), läuft die Klammer bis zu einer Endmarke an seiner Endzeit weiter
  const lineEnd = items.map((it, p) => {
    if (lastChild[p] < 0) return -1;
    let j = lastChild[p] + 1;
    while (j < items.length && items[j].task && items[j].s < it.t) j++;
    return j - 1 > lastChild[p] ? j - 1 : lastChild[p];
  });
  const endRowAt = new Map(); // Index des Eintrags, vor dem die Endmarke steht -> umfassende Termine
  items.forEach((it, p) => { if (lineEnd[p] > lastChild[p]) { const j = lineEnd[p] + 1; (endRowAt.get(j) || endRowAt.set(j, []).get(j)).push(p); } });
  const thruOf = items.map((it, i) => { // Tasks zwischen den enthaltenen Terminen (und bis zur Endmarke): nicht angebunden, die Linie läuft hinter ihnen durch
    if (!it.task) return -1;
    for (let p = i - 1; p >= 0; p--) if (lineEnd[p] >= i) return p;
    return -1;
  });
  const grp = i => parentOf[i] >= 0 ? parentOf[i] : thruOf[i];
  const chain = i => grp(i) >= 0 ? [grp(i), ...ancOf(grp(i)).filter(p => lineEnd[p] >= i)] : []; // alle Klammern, die durch Zeile i laufen (nächste zuerst; eine schon beendete fällt weg)
  const cont = (p, i) => i < lineEnd[p] || (i === lineEnd[p] && lineEnd[p] > lastChild[p]); // läuft die Linie von p unter Zeile i weiter?
  // Sind alle enthaltenen Termine vergangen, wird die ganze Klammer blass
  const dim = p => { const kids = items.filter((_, j) => parentOf[j] === p); return kids.length && isPast(items[p].e, now) && kids.every(k => isPast(k.e, now)) ? " is-dim" : ""; }; // erst blass, wenn auch der umfassende Termin selbst vorbei ist
  // Läuft der umfassende Termin noch, ist nur der vergangene Teil seiner Linie blass (bis zur Jetzt-Linie), der Rest bleibt kräftig; ist er vorbei, gilt dim(p)
  const dimAt = (p, i) => isPast(items[p].e, now) ? dim(p) : isPast(items[Math.max(0, Math.min(items.length - 1, i))].e, now) ? " is-dim" : "";
  let nowDone = !isToday, lastEnd = null;
  const parts = [];
  // Klammer durchziehen, wenn zwischen zwei zusammengehörenden Einträgen die Jetzt-Linie oder eine Lücke liegt
  const bridge = (i, onNow = false, extra = []) => i > 0 ? [...new Set([...chain(i).filter(p => p === i - 1 || chain(i - 1).includes(p)), ...extra])].map(p => {
    const attr = `data-cal="${items[p].e.calendar}" style="${cc(items[p].e.calendar)}--lx:${depth[p]}"`;
    if (onNow && !isPast(items[p].e, now)) return `<em class="a-link is-bridge is-half-top${dimAt(p, i - 1)}" ${attr}></em><em class="a-link is-bridge is-half-bot${dimAt(p, i)}" ${attr}></em>`; // Jetzt-Zeile: oberhalb der Linie vergangen (blass), darunter kräftig
    return `<em class="a-link is-bridge${dimAt(p, i - 1)}" ${attr}></em>`;
  }).join("") : "";
  const cc = cal => CAL_COLORS[cal] ? `--c:${CAL_COLORS[cal]};` : ""; // Farbe auch für eigene Kalender (design.css kennt nur die eingebauten, die gehen per !important vor)
  const endRow = p => { const o = items[p]; return `<div class="a-item a-endrow is-nested${isPast(o.e, now) ? " is-past" : ""}" data-cal="${o.e.calendar}" style="${cc(o.e.calendar)}"><div class="a-time"><b>${esc(o.e.end)}</b></div>${ancOf(p).filter(a => lineEnd[a] > lineEnd[p]).map(a => `<i class="a-link is-mid is-thru${dimAt(a, lineEnd[p])}" data-cal="${items[a].e.calendar}" style="${cc(items[a].e.calendar)}--lx:${depth[a]}"></i>`).join("")}<i class="a-link is-end${dim(p)}" data-cal="${o.e.calendar}" style="${cc(o.e.calendar)}--lx:${depth[p]}"></i></div>`; };
  const nowRow = (br = "") => `<div class="a-now"><span>${pad2(now.getHours())}:${pad2(now.getMinutes())}</span><i></i>${br}</div>`;
  items.forEach((it, i) => {
    const { e, s, t, task } = it;
    const ends = endRowAt.get(i) || []; // Endmarken vor diesem Eintrag: schon vorbeigegangene vor der Jetzt-Linie, noch kommende danach
    if (!nowDone && s > nm) {
      ends.filter(p => items[p].t <= nm).forEach(p => parts.push(endRow(p)));
      parts.push(nowRow(bridge(i, true, ends.filter(p => items[p].t > nm)))); nowDone = true; // auch Klammern, deren Endmarke gleich folgt, laufen durch die Jetzt-Zeile
      ends.filter(p => items[p].t > nm).forEach(p => parts.push(endRow(p)));
    } else ends.forEach(p => parts.push(endRow(p)));
    if (it.sugg) { // Vorschlag aus den Tasks: Karte wie ein Task (wichtig rosé, sonst grau), ohne Rand; „Hinzufügen“ plant ihn ein, ein Tipp woanders beendet den Vorschlagsmodus
      parts.push(`<div class="a-item is-sugg"><div class="a-time"><b>${esc(e.start)}</b></div><div class="a-card is-task is-sugg${it.sugg.important ? " is-imp" : ""}" data-sugg="${it.sugg.id}" data-s="${s}" data-cal="Tasks" tabindex="0" role="button"><i class="a-ico">${iconHTML(it.sugg.icon || iconFor({ calendar: "Tasks", title: it.sugg.title }))}</i><span class="a-txt"><b>${esc(it.sugg.title)}</b></span><button type="button" class="a-sadd">${T("Hinzufügen")}</button></div></div>`);
      return;
    }
    const live = isToday && !task && s <= nm && nm < t; // läuft gerade
    const past = isPast(e, now);
    if (!task && lastEnd != null && s - lastEnd >= 30 && !(isToday && past && s <= nm)) parts.push(`<div class="a-gap${isToday && s <= nm ? " is-past" : ""}"><span>${T("{0} frei", agendaDur(s - lastEnd))}</span>${bridge(i)}</div>`);
    if (!task) lastEnd = Math.max(lastEnd ?? 0, t);
    const tag = live ? T("noch {0}", agendaDur(t - nm)) : i === nextIdx ? T("in {0}", agendaDur(s - nm)) : "";
    const lnk0 = !task ? eventLink(e) : null, lnk = lnk0 && !/(^|\.)goteamup\.com$/i.test(lnk0.hostname) ? lnk0 : null; // Link des Termins als anklickbarer Chip (auch eine Web-Adresse unter "Ort"); Teamup-Links nur in den Details
    const par = parentOf[i], nested = par >= 0, isParent = parentOf.includes(i);
    let link = chain(i).map((p, k) => `<i class="a-link ${cont(p, i) ? "is-mid" : "is-end"}${k === 0 && nested ? "" : " is-thru"}${dimAt(p, i)}" data-cal="${items[p].e.calendar}" style="${cc(items[p].e.calendar)}--lx:${depth[p]}"></i>`).join(""); // nächster Elternteil: Anschlussstrich, höhere Ebenen laufen nur durch
    if (isParent) link += `<i class="a-link is-start${dimAt(i, i + 1)}" data-cal="${e.calendar}" style="${cc(e.calendar)}--lx:${depth[i]}"></i>`;
    const encl = task ? items.filter(o => !o.task && o.s <= s && s < o.t).map(o => depth[items.indexOf(o)]) : [];
    const dd = nested ? depth[i] : task ? (grp(i) >= 0 ? depth[grp(i)] + 1 : encl.length ? Math.max(...encl) + 1 : 0) : 0; // Einrückung in Stufen (je 18 px)
    parts.push(`<div class="a-item${dd ? " is-nested" : ""}${isParent ? " is-parent" : ""}${live ? " is-live" : ""}${i === nextIdx ? " is-next" : ""}${past && !task ? " is-past" : ""}"${dd ? ` style="--d:${dd}"` : ""}>
      <div class="a-time"><b>${esc(e.start)}</b>${task ? "" : `<small>${agendaDurShort(t - s)}</small>`}</div>
      <div class="a-card${task ? " is-task" : ""}${task && e.task?.important ? " is-imp" : ""}${e.status === "planned" ? " is-planned" : ""}" data-ev="${ref(e)}" data-cal="${e.calendar}" tabindex="0" role="button" style="${cc(e.calendar)}${live ? `--p:${Math.round((nm - s) / (t - s) * 100)}%` : ""}">
        <i class="a-ico">${iconHTML(iconFor(e))}</i>
        <span class="a-txt"><b>${esc(shortTitle(e))}</b>${tag ? `<small class="a-tag">${tag}</small>` : ""}${lnk ? linkChip(lnk, "is-under") : ""}</span>
        ${lnk ? linkChip(lnk, "is-side") : ""}
        ${task ? `<button type="button" tabindex="-1" class="a-check" aria-label="${T("Erledigt")}">${checkSVG}</button>` : ""}
      </div>${link}
    </div>`);
  });
  const lastEnds = endRowAt.get(items.length) || [];
  lastEnds.filter(p => !nowDone ? items[p].t <= nm : true).forEach(p => parts.push(endRow(p)));
  if (!nowDone) parts.push(nowRow()); // nach dem letzten Eintrag
  if (!nowDone) lastEnds.filter(p => items[p].t > nm).forEach(p => parts.push(endRow(p)));
  const dayTasks = TASKS.filter(t => dueOnDay(t, day)).map(t => `<div class="a-chip is-task${t.important ? " is-imp" : ""}" data-task="${t.id}" data-cal="Tasks" tabindex="0" role="button"><i class="a-ico">${iconHTML(t.icon || iconFor({ calendar: "Tasks", title: t.title }))}</i><span>${esc(t.title)}${t.repeat ? " ↻" : ""}</span><button type="button" tabindex="-1" class="a-check" aria-label="${T("Erledigt")}">${checkSVG}</button></div>`).join("");
  if (!items.length && !allDay.length && !dayTasks) parts.splice(0, parts.length, `<div class="a-empty"><i class="a-empty-ico">${iconHTML("fa:mug-hot")}</i><b>${T("Der Tag ist frei")}</b><span>${T("Keine Termine und keine Tasks.")}</span></div>`); // freier Tag (auch heute, dann ohne Jetzt-Linie)

  const mon = mondayOf(day);
    const chips = allDay.map(e => `<div class="a-chip" data-ev="${ref(e)}" data-cal="${e.calendar}" style="--c:${CAL_COLORS[e.calendar] || ""}" tabindex="0" role="button"><i class="a-ico">${iconHTML(iconFor(e))}</i><span>${longPart(e) ? longPart(e) + " " : ""}${esc(shortTitle(e))}</span></div>`).join("");

  return `<div class="agenda" data-day="${isoDay(day)}">
    <div class="a-head">
      <div class="a-strip-clip"><div class="a-strip-track">${agendaStrip(addDays(mon, -7), now, weekOff(-1))}${agendaStrip(mon, now, agendaOffset)}${agendaStrip(addDays(mon, 7), now, weekOff(1))}</div></div>
    </div>
    ${chips ? `<div class="a-row">${chips}</div>` : ""}
    ${agGrid && !desk() ? `<div class="a-grid">${agendaPlanHTML(day, now, {}, 28 / Math.max(200, innerHeight - 280) * SPAN)}</div>${dayTasks ? `<div class="a-grid-tasks">${dayTasks}</div>` : ""}` : `<div class="a-scroll"><div class="a-list">${parts.join("")}${dayTasks ? `<div class="a-undated">${dayTasks}</div>` : ""}</div></div>`}
  </div>`;
}


// ---------- Animation beim Tagwechsel: die Wochenleiste bleibt stehen, die gewählte Pille gleitet zum neuen Tag, der Inhalt blendet sanft von unten ein ----------
export const agendaDayCapture = () => ({ pill: $view.querySelector(".a-day.is-sel")?.getBoundingClientRect() || null }); // vor dem Neuzeichnen: Lage der gewählten Pille
// true = Animation übernommen, false = die Seite gleitet wie sonst beim Wechsel
export function agendaDayAnim(old) {
  const sel = $view.querySelector(".a-day.is-sel"), parts = [...$view.querySelectorAll(".a-row, .a-scroll, .a-grid, .a-grid-tasks")];
  if (!old || !parts.length || reduced()) return false;
  if (sel && old.pill) { const mv = old.pill.left - sel.getBoundingClientRect().left; if (Math.abs(mv) > 1) sel.animate([{ transform: `translateX(${mv}px)` }, { transform: "none" }], { duration: FLOW.pillMs, easing: FLOW.ease }); }
  parts.forEach(p => p.animate([{ opacity: 0, transform: `translateY(${FLOW.dy}px)` }, { opacity: 1, transform: "none" }], { duration: FLOW.ms, easing: FLOW.ease }));
  return true;
}

// ---------- Tag wechseln ----------
export function agendaGo(off) {
  if (monthOpen || sheetOpen || detailOpen || panelOpen) return;
  const dir = Math.sign(off - agendaOffset);
  agendaOffset = off;
  show("today", dir, true);
}
export const agendaShift = d => agendaGo(agendaOffset + d);

// Wochenleiste wischen: die drei Wochen laufen mit dem Finger mit, beim Loslassen rastet die Leiste auf eine Woche ein (gewählt ist dann ihr erster Tag)
let sw = null;
document.addEventListener("pointerdown", e => {
  const clip = e.target.closest(".a-strip-clip");
  if (!clip || e.button > 0 || sheetOpen || detailOpen || panelOpen || searchOpen || monthOpen) return;
  sw = { clip, track: clip.firstElementChild, x0: e.clientX, y0: e.clientY, t0: Date.now(), w: clip.clientWidth, dx: 0, drag: false };
});
document.addEventListener("pointermove", e => {
  if (!sw) return;
  const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
  if (!sw.drag) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 8) return;
    sw.drag = true;
    sw.track.style.transition = "none";
  }
  sw.dx = dx;
  sw.track.style.transform = `translateX(${dx}px)`;
  e.preventDefault();
});
function endSwipe() {
  if (!sw) return;
  const s = sw;
  sw = null;
  if (!s.drag) return;
  blockClicks(350); // kein Klick auf einen Tag nach dem Wischen
  const v = Math.abs(s.dx) / Math.max(1, Date.now() - s.t0);
  const dir = Math.abs(s.dx) > s.w * 0.3 || (v > 0.5 && Math.abs(s.dx) > 30) ? -Math.sign(s.dx) * dirX : 0; // RTL: die nächste Woche liegt links
  s.track.style.transition = reduced() ? "none" : "transform .28s cubic-bezier(.2, .8, .2, 1)";
  s.track.style.transform = `translateX(${-dir * s.w * dirX}px)`;
  setTimeout(() => { if (dir) { agendaOffset = weekOff(dir); show("today", 0, true); } }, reduced() ? 0 : 280);
}
document.addEventListener("pointerup", endSwipe);
document.addEventListener("pointercancel", endSwipe);

// ---------- Klicks ----------
// ---------- Weiche Übergänge beim Neuzeichnen der Liste (Task abgehakt, Rückgängig, Minutentakt) ----------
// Zeilen werden über Uhrzeit + Titel wiedererkannt: bestehende gleiten an ihren neuen Platz, neue blenden ein, verschwundene (z. B. "frei") blenden aus
const agRows = () => [...$view.querySelectorAll(".a-list > .a-item, .a-list > .a-gap, .a-list > .a-now, .a-undated > .a-chip")];
function agKey(el) {
  if (el.classList.contains("a-item")) return "i|" + (el.querySelector(".a-time b")?.textContent || "") + "|" + (el.querySelector(".a-txt b")?.textContent || "");
  if (el.classList.contains("a-chip")) return "c|" + (el.querySelector("span")?.textContent || "");
  if (el.classList.contains("a-now")) return "now";
  if (el.classList.contains("a-gap")) { const n = el.nextElementSibling; return "g|" + (n && !n.classList.contains("a-gap") ? agKey(n) : "end"); }
  return null;
}
function agMap(rows, fn) {
  const seen = new Map();
  rows.forEach(el => { const b = agKey(el); if (!b) return; const n = (seen.get(b) || 0) + 1; seen.set(b, n); fn(el, b + "#" + n); });
}
export function agendaSnap() {
  if (!$view.querySelector(".a-list")) return null;
  const snap = new Map(); snap.day = $view.querySelector(".agenda")?.dataset.day;
  agMap(agRows(), (el, key) => { const r = el.getBoundingClientRect(); snap.set(key, { top: r.top, h: r.height, node: el.cloneNode(true) }); });
  return snap;
}
export function agendaFlip(old) {
  const list = $view.querySelector(".a-list");
  if (!old || !list || reduced() || old.day !== $view.querySelector(".agenda")?.dataset.day) return; // nur beim Neuzeichnen desselben Tages
  const ease = "cubic-bezier(.2, .8, .2, 1)", used = new Set();
  agMap(agRows(), (el, key) => used.add(key));
  const gone = [...old].filter(([key, o]) => !used.has(key) && o.h >= 2).map(([, o]) => o), wait = gone.length ? 160 : 0; // Verschwindet etwas, blendet es erst aus, dann rücken die anderen nach: sonst lägen die Schriften übereinander
  agMap(agRows(), (el, key) => {
    const o = old.get(key), r = el.getBoundingClientRect();
    if (!o) { // neu: erst öffnet sich der Platz (die Zeilen darunter gleiten), dann blendet der Inhalt ein; die Verbindungslinie bleibt sichtbar
      const kids = el.classList.contains("a-item") ? [...el.children].filter(c => !c.classList.contains("a-link")) : [el];
      return void kids.forEach(k => k.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 280 + wait, easing: "ease-out", fill: "backwards" }));
    }
    const dy = o.top - r.top;
    if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 300, delay: wait, easing: ease, fill: "backwards" });
  });
  const lr = list.getBoundingClientRect();
  gone.forEach(o => {
    const g = o.node;
    g.querySelectorAll("[data-ev], [data-task]").forEach(x => { x.removeAttribute("data-ev"); x.removeAttribute("data-task"); }); // ausblendender Abdruck ist kein echter Eintrag mehr
    g.style.cssText += `;position:absolute;left:0;right:0;top:${o.top - lr.top}px;margin:0;pointer-events:none`;
    list.appendChild(g);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: wait, easing: "ease-out", fill: "forwards" }).onfinish = () => g.remove();
  });
}
// Erledigt: der Haken füllt sich, dann wird der Eintrag unsichtbar und erst danach schließt sich die Lücke (samt Abstand); die Verbindungslinie bleibt stehen. Neu gezeichnet wird zum Schluss.
function agendaAway(row, done) {
  if (reduced() || !row.animate) return setTimeout(done, 0);
  const h = row.offsetHeight, gap = 6;
  const kids = row.classList.contains("a-item") ? [...row.children].filter(c => !c.classList.contains("a-link")) : [row];
  setTimeout(() => {
    kids.forEach(k => k.animate([{ opacity: 0 }], { duration: 180, easing: "ease-out", fill: "forwards" })); // ab der jetzigen Deckkraft: .is-done ist schon halb durchsichtig, ab 1 blitzte die Karte auf
    setTimeout(() => {
      row.style.minHeight = "0"; // Tasks ohne Uhrzeit (.a-chip): die Mindesthöhe hielte die Lücke offen, und agendaFlip zeigte den Task noch einmal
      const a = row.animate([
        { height: h + "px", marginBottom: "0px" },
        { height: "0px", marginBottom: -gap + "px" }
      ], { duration: 260, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" });
      a.onfinish = done;
      a.oncancel = done;
    }, 190);
  }, 160);
}
// Task abhaken: wiederkehrende springen auf den nächsten Termin, die anderen sind erledigt (Rückgängig bleibt 5 s)
function agendaDone(t, occ) {
  const before = snap();
  let msg = T("Erledigt");
  // Serie: heute/vergangen oder das fällige Vorkommen → nächste Fälligkeit; ein späteres Vorkommen nur überspringen (wie in den Details), sonst fielen die dazwischen weg
  if (t.repeat && occ && occ > isoDay(new Date()) && occ !== t.due) (t.skip = t.skip || []).push(occ);
  else if (t.repeat) { t.due = nextDue(t, occ || t.due); const n = parseDay(t.due); msg = tr({ de: `↻ ${fmtDay(n)}, ${n.getDate()}.${n.getMonth() + 1}.`, en: `↻ ${fmtDay(n)} ${fmtShort(n)}`, he: `↻ ${fmtDay(n)} ${fmtShort(n)}` }); }
  else t.done = true;
  saveTasks(); saveExtra();
  show("today", 0, true);
  offerUndo(msg, before);
}
$view.addEventListener("click", e => {
  if (!$view.querySelector(".agenda") || Date.now() < suppressClickUntil) return;
  const off = e.target.closest("[data-a-off]");
  if (off) return agendaGo(+off.dataset.aOff);
  const gs = e.target.closest(".g-event.is-sugg");
  if (gs) { // Vorschlag im Raster: Tipp auf die Pille plant ihn ein
    e.stopPropagation();
    const task = TASKS.find(x => x.id === gs.dataset.sugg);
    if (!task) return;
    if (gs.classList.contains("is-accepting")) return;
    gs.classList.add("is-accepting");
    return void setTimeout(() => agSchedule(task, +gs.dataset.s), reduced() ? 0 : 240);
  }
  const sadd = e.target.closest(".a-card .a-sadd");
  if (sadd) { // Hinzufügen: die Karte wird zum eingeplanten Task, dann wird neu gezeichnet
    e.stopPropagation();
    const card = sadd.closest(".a-card"), task = TASKS.find(x => x.id === card.dataset.sugg);
    if (!task || card.classList.contains("is-accepting")) return;
    card.classList.add("is-accepting");
    return void setTimeout(() => agSchedule(task, +card.dataset.s), reduced() ? 0 : 240);
  }
  const chk = e.target.closest(".a-check");
  if (chk) {
    e.stopPropagation(); // nicht zusätzlich die Details öffnen
    const card = chk.closest(".a-card, .a-chip");
    card.classList.add("is-done");
    const ev = card.dataset.ev != null ? EVREFS[+card.dataset.ev] : null, t = ev ? ev.task : TASKS.find(x => x.id === card.dataset.task);
    if (!t) return;
    return void agendaAway(card.closest(".a-item") || card, () => agendaDone(t, ev ? ev.occ : isoDay(agendaDay()))); // Chip ohne Uhrzeit: das Vorkommen dieses Tages
  }
  const un = e.target.closest(".a-chip[data-task]");
  if (un) { const t = TASKS.find(x => x.id === un.dataset.task); if (t) openDetail(taskEvent(t)); }
}, true);

// ---------- Task ohne Uhrzeit in den Tagesplan ziehen ----------
// Wird ein Task gegriffen, wird aus der Agenda der Plan dieses Tages (nur der eine Tag): dort lässt er sich zeitgenau ablegen, danach ist wieder die Agenda da.
// Maus: einfach ziehen. Touch: gedrückt halten, dann ziehen (sonst scrollt die Liste).
export let tp = null;
const evKey = e => `${e.title}|${e.start}|${e.calendar}|${e.occ || ""}`;
function agendaPlanHTML(day, now, except, minMin = 0) {
  const evs = eventsForWeek(mondayOf(day)).filter(e => sameDay(e.day, day) && !e.hideInWeek); // der gezogene Eintrag bleibt an seinem alten Platz sichtbar (abgeschwächt, siehe planDragStart)
  const hours = Array.from({ length: T_END - T_START }, (_, i) => T_START + i);
  const nm = now.getHours() * 60 + now.getMinutes();
  const nowLine = sameDay(day, now) && nm >= T_START * 60 && nm <= T_END * 60 ? `<div class="g-now" style="top:${pct(nm)}%"></div>` : "";
  return `<div class="gantt a-pg no-allday" style="--n:${(T_END - T_START) / 2}"><div class="g-body">${hours.filter(h => h % 2 === 0).map(h => `<span class="g-hour" style="top:${pct(h * 60)}%">${pad2(h)}:00</span>`).join("")}${ganttColHTML(evs, day, now, 0, nowLine, minMin)}</div></div>`;
}
function planDragStart() {
  if (!tp || tp.active) return;
  clearTimeout(tp.timer);
  const sc = $view.querySelector(".a-scroll, .a-grid"), ag = $view.querySelector(".agenda");
  if (!sc || !ag) { tp = null; return; }
  tp.active = true;
  navigator.vibrate?.(12);
  const r = sc.getBoundingClientRect(), hd = ag.querySelector(".a-head"), top = hd ? hd.getBoundingClientRect().top : r.top; // der Plan nimmt auch den Platz der Wochenleiste ein (sie blendet aus)
  tp.ov = Object.assign(document.createElement("div"), { className: "a-plan", innerHTML: agendaPlanHTML(agendaDay(), new Date(), tp, 28 / Math.max(200, r.bottom - top - 12) * SPAN) }); // kurze Termine mindestens ca. 28 px hoch (nicht mehr ganz zeitgenau), überlagern sie sich, rücken sie ein
  Object.assign(tp.ov.style, { left: r.left + "px", top: top + "px", width: r.width + "px", height: (r.bottom - top) + "px" });
  document.body.appendChild(tp.ov);
  tp.body = tp.ov.querySelector(".g-body"); tp.mark = dropFor(tp.chip); tp.mark.hidden = true;
  tp.ov.querySelector(".g-col").appendChild(tp.mark); // gleicher Bezugsrahmen wie die Jetzt-Linie: Linie und Kreise sind exakt gleich lang
  tp.tip = Object.assign(document.createElement("div"), { className: "g-tip" });
  tp.tip.hidden = true;
  document.body.appendChild(tp.tip);
  tp.ov.querySelectorAll(".g-event").forEach(el => { // ursprünglicher Platz des gezogenen Eintrags: abgeschwächt
    const x = EVREFS[+el.dataset.ev];
    if (x && ((tp.task && x.task === tp.task) || (tp.ev && !x.task && evKey(x) === evKey(tp.ev)))) el.classList.add("is-origin");
  });
  snapEvents(); // gleiche Feinberechnung wie im Plan: Mindesthöhe, einzeilige Darstellung kurzer Termine, Spuren entzerren
  tp.ov.querySelectorAll(".g-event[data-lane]").forEach(el => { if (+el.dataset.lane) { el.dataset.w = Math.min(+el.dataset.w, 96 - +el.dataset.l); placeX(el); } }); // eingerückte Termine enden vor dem rechten Rand des umfassenden (der Rand bleibt sichtbar)
  hideCoveredHours(); // wie im Plan: Stundenzahlen, die ein Termin überdeckt, blenden aus
  const g = tp.chip.cloneNode(true);
  g.classList.add("a-ghost");
  g.removeAttribute("data-task"); g.removeAttribute("data-ev");
  Object.assign(g.style, { position: "fixed", left: "0", top: "0", width: Math.min(tp.w, 210) + "px" });
  tp.ghost = g;
  document.body.appendChild(g);
  document.body.classList.add("is-dnd");
  ag.classList.add("is-plan-drag"); // die Liste blendet aus, der Tagesplan darüber ein
  if (!reduced()) tp.ov.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2, .8, .2, 1)" });
  planDragMove(tp.x, tp.y); // Start durch langes Drücken (Touch): der Chip sitzt gleich über dem Finger, nicht in der Bildschirmecke, bis die erste Bewegung kommt
}
function planDragMove(x, y) {
  tp.x = x; tp.y = y; tp.far = Math.max(tp.far || 0, Math.hypot(x - tp.x0, y - tp.y0));
  const pb = tp.body.getBoundingClientRect(), ty = tp.touch ? y - fingerLift(y, tp.far, 0, pb.bottom, innerHeight) : y; // Touch: Ablagestelle über dem Finger (dnd.js)
  const gy = tp.touch ? Math.max(4, ty - tp.h - 52) : y + 14; // der Chip hängt unter dem Zeiger, bei Touch über Ablagestelle und Uhrzeit: von oben nach unten Chip, Uhrzeit, Linie, Finger
  applyGhost(tp, `translate(${x - Math.min(tp.grabDx, 100)}px, ${gy}px) scale(1.03)`, dragTilt(x, tp.ov.querySelector(".g-col")?.getBoundingClientRect()));
  const o = tp.ov.getBoundingClientRect(), b = tp.body.getBoundingClientRect();
  if (x < o.left || x > o.right) { tp.target = null; tp.mark.hidden = true; tp.tip.hidden = true; tp.ov.classList.add("is-off"); return; } // oben und unten nie abbrechen: dort geht die Zeit weiter
  const t0 = T_START * 60, last = T_END * 60, m = Math.min(b.height, ty - b.top) / b.height * SPAN; // m < 0: Finger über dem Anfang des Plans, Zeit folgt ihm (earlyBeyond) bis 0:00
  const base = m < 0 ? earlyBeyond(-m, b.top, b) : Math.min(last, t0 + Math.round(m / SNAP) * SNAP) + lateBeyond(y, b); // unter dem Ende des Plans ebenso, bis 23:45
  const start = Math.max(0, Math.min(base, 1440 - SNAP)); // längere Termine enden dann am nächsten Tag
  tp.target = start;
  tp.ov.classList.remove("is-off");
  const blk = tp.dur > 0; // Termin: Block in seiner Dauer; Task (keine Dauer): nur eine Linie
  tp.mark.hidden = false; tp.mark.classList.toggle("is-block", blk); tp.mark.classList.toggle("is-line", !blk);
  tp.mark.style.top = pct(Math.max(T_START * 60, Math.min(start, T_END * 60 - (blk ? tp.dur : 0)))) + "%"; tp.mark.style.height = blk ? tp.dur / SPAN * 100 + "%" : ""; // nach dem Raster: Markierung bleibt unten, die Uhrzeit läuft weiter
  tp.tip.textContent = fmtMin(start);
  tp.tip.hidden = false;
  {
    const bb = tp.body.getBoundingClientRect(), mr = tp.mark.getBoundingClientRect(), hw = (tp.tip.offsetWidth || 50) / 2;
    const cx = Math.max(hw + 4, Math.min(innerWidth - hw - 4, bb.left + 40 + (bb.width - 50) / 2));
    tp.tip.style.transform = `translate(${cx}px, ${Math.max(4, mr.top - tp.tip.offsetHeight - 15)}px) translateX(-50%)`;
  }
}
function planDragEnd(drop) {
  if (!tp) return;
  const d = tp;
  tp = null;
  clearTimeout(d.timer);
  if (!d.active) return;
  d.tip.remove();
  if (!drop && d.chip.isConnected && !reduced()) { // abgebrochen (Esc, Rechtsklick): der Chip gleitet an seinen Platz zurück, der Schatten klingt dabei ab
    const g = d.ghost, r = d.chip.getBoundingClientRect(), sh = getComputedStyle(g).boxShadow;
    g.animate([{ transform: g.style.transform, boxShadow: sh }, { transform: `translate(${r.left}px, ${r.top}px) scale(1) rotate(0deg)`, boxShadow: "0 0 0 rgba(40, 10, 60, 0)" }],
      { duration: 280, easing: "cubic-bezier(.3, 1.3, .5, 1)", fill: "forwards" }).onfinish = () => g.remove();
    setTimeout(() => g.remove(), 500);
  } else d.ghost.remove();
  document.body.classList.remove("is-dnd");
  $view.querySelector(".agenda")?.classList.remove("is-plan-drag");
  const ov = d.ov;
  if (reduced()) ov.remove(); else ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" }).onfinish = () => ov.remove();
  markDragEnd(400);
  if (!drop || d.target == null) return;
  if (d.ev) { // Termin: Dauer bleibt, nur der Beginn wechselt (moveEvent zeichnet neu und bietet Rückgängig an)
    if (d.target !== mins(d.ev.start)) moveEvent(d.ev, agendaDay(), d.target); // über Mitternacht hinaus: endet am nächsten Tag
    return;
  }
  if (d.task.repeat && d.occEv) return void moveEvent(d.occEv, agendaDay(), d.target); // Vorkommen eines wiederkehrenden Tasks: nur dieses Mal oder die Serie (Rückfrage), nicht den Anker umsetzen
  const before = snap(), moved = !!d.task.time;
  d.task.due = isoDay(agendaDay()); d.task.time = fmtMin(d.target); d.task.planned = true; d.task.carried = undefined;
  saveTasks();
  show("today", 0, true);
  offerUndo(moved ? T("Verschoben") : T("Eingeplant"), before);
}
document.addEventListener("pointerdown", e => {
  if (e.button > 0 || tp || sheetOpen || monthOpen || detailOpen || panelOpen || searchOpen) return;
  const chip = e.target.closest(".a-chip.is-task, .a-card, .g-event.is-sugg"); // Tasks ohne Uhrzeit (Chips unten), Vorschläge, eingeplante Tasks und Termine (Karten in der Liste)
  if (!chip || e.target.closest(".a-check, .a-linkchip, .a-sadd") || !$view.contains(chip)) return;
  if (chip.classList.contains("g-event")) e.stopPropagation(); // Vorschlag im Raster: nicht zusätzlich das Raster-Ziehen (Plan) auslösen
  let task = null, ev = null, occEv = null;
  if (chip.dataset.sugg) task = TASKS.find(t => t.id === chip.dataset.sugg);
  else if (chip.dataset.task) task = TASKS.find(t => t.id === chip.dataset.task);
  else { const x = EVREFS[+chip.dataset.ev]; if (x && !x.allDay && x.start && !x.ro) { if (x.task) { task = x.task; occEv = x; } else ev = x; } }
  if (!task && !ev) return;
  const r = chip.getBoundingClientRect(), touch = e.pointerType === "touch";
  tp = { task, ev, occEv, dur: ev ? mins(ev.end) - mins(ev.start) : 0, chip, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, grabDx: e.clientX - r.left, grabDy: r.height / 2, w: r.width, h: r.height, active: false, touch };
  if (touch) tp.timer = setTimeout(planDragStart, HOLD_MS);
});
document.addEventListener("pointermove", e => {
  if (!tp) return;
  if (!tp.active) {
    const moved = Math.hypot(e.clientX - tp.x0, e.clientY - tp.y0);
    if (tp.touch) { if (moved > 14) { clearTimeout(tp.timer); tp = null; } return; } // vor dem Halten bewegt: Liste scrollt
    if (moved < 6) return;
    planDragStart();
    if (!tp) return;
  }
  e.preventDefault();
  planDragMove(e.clientX, e.clientY);
});
document.addEventListener("dragstart", e => { if (tp) e.preventDefault(); }); // kein eigenes Ziehen des Browsers (Bild, Text) neben unserem
document.addEventListener("pointerup", () => planDragEnd(true));
document.addEventListener("pointercancel", () => planDragEnd(false));
document.addEventListener("touchmove", e => { if (tp?.active && e.cancelable) e.preventDefault(); }, { passive: false });
// Rechtsklick während des Ziehens bricht ab (wie Esc); wie im Plan fangen alle drei Ereignisse die zweite Maustaste ab
export const planRight = () => { if (tp?.active) { blockContext(800); planDragEnd(false); return true; } return false; };
document.addEventListener("pointerdown", e => { if (e.button === 2) planRight(); }, true);
document.addEventListener("pointermove", e => { if (e.buttons & 2) planRight(); }, true);
document.addEventListener("mousedown", e => { if (e.button === 2) planRight(); }, true);
document.addEventListener("contextmenu", e => { if (!tp?.touch) planRight(); if (tp?.active) e.preventDefault(); }); // langes Drücken am Handy löst auch contextmenu aus: das bricht ein Touch-Ziehen nicht ab
document.addEventListener("keydown", e => { if (e.key === "Escape" && tp?.active) { e.stopImmediatePropagation(); planDragEnd(false); } }, true);

// ---------- Platz 3 der Leiste in der Agenda: Tasks einfügen = Vorschläge in der Zeitleiste ein-/ausblenden ----------
function agSetMode(on) {
  agMode = on; agHeld = null;
  const fromGrid = false; // Vorschläge gibt es in Liste und Raster: 2 und 3 lassen sich kombinieren
  const b = document.getElementById("bar-agtasks");
  b.classList.toggle("is-active", on);
  b.blur(); // kein Tastaturfokus-Rahmen am Knopf (sonst erscheint er nach Esc orange umrandet)
  if (fromGrid) return agSwap(); // vom Raster zurück zur Liste: animierter Wechsel
  if ($view.querySelector(".agenda")) show("today", 0, true);
  if (on && !agSuggestions(agendaDay()).length) showNote(agCands().length ? (agendaOffset === 0 ? T("Heute ist keine freie Zeit für Vorschläge.") : T("An diesem Tag ist keine freie Zeit für Vorschläge.")) : T("Keine offenen Aufgaben ohne Datum.")); // sonst sieht der Knopf kaputt aus
}
document.getElementById("bar-agtasks").addEventListener("click", () => agSetMode(!agMode));
// Vorschlagsmodus: ein Tipp irgendwo außer auf „Hinzufügen“ (bzw. eine Vorschlags-Pille im Raster) beendet ihn, die Vorschläge verschwinden.
// Der Tipp selbst geht normal weiter (Karte öffnen, Reiter wechseln …).
document.addEventListener("click", e => {
  if (!agMode || sheetOpen || detailOpen || panelOpen || searchOpen || monthOpen || Date.now() < suppressClickUntil) return;
  if (e.target.closest(".a-sadd, .g-event.is-sugg, #bar-agtasks, .undo")) return; // „Rückgängig“ holt den Vorschlag zurück, die übrigen bleiben
  setTimeout(() => { if (agMode) agSetMode(false); }, 0); // erst danach: der Tipp selbst wirkt normal weiter (z. B. öffnet der gerade eingeplante Task seine Details)
}, true);
document.addEventListener("keydown", e => { // Esc beendet den Vorschlagsmodus (nachrangig: offene Fenster und Ziehen schließen zuerst)
  if (e.key === "Escape" && agMode && !(sheetOpen || detailOpen || panelOpen || searchOpen || monthOpen || tp?.active)) agSetMode(false);
});

// ---------- Platz 2 der Leiste in der Agenda: Tagesplan (Zeitraster) ein-/ausschalten ----------
const $barGrid = document.getElementById("bar-aggrid");
$barGrid.classList.toggle("is-active", agGrid);
$barGrid.addEventListener("click", () => {
  agGrid = !agGrid;
  if (!agGrid && agMode) { agMode = false; document.getElementById("bar-agtasks").classList.remove("is-active"); } // Raster aus: Vorschlagsmodus endet mit
  try { localStorage.setItem("ag-grid", agGrid ? "1" : "0"); } catch {}
  $barGrid.classList.toggle("is-active", agGrid);
  $barGrid.blur();
  agSwap();
});
// Wechsel Liste <-> Raster: alter Inhalt blendet kurz aus, der neue gleitet weich ein
function agSwap() {
  if (!$view.querySelector(".agenda")) return;
  const part = () => [...$view.querySelectorAll(".a-scroll, .a-grid, .a-grid-tasks")];
  const swap = () => {
    show("today", 0, true);
    if (!reduced()) part().forEach(el => el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2, .8, .2, 1)" }));
  };
  if (reduced()) return swap();
  part().forEach(el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" }));
  setTimeout(swap, 120);
}
// Nach dem Zeichnen des Rasters: eingerückte Termine enden vor dem rechten Rand des umfassenden (wie im Ziehmodus)
export function agGridAfter() {
  const g = $view.querySelector(".a-grid");
  if (!g) return;
  if (agMode) { // Vorschläge (Platz 3) auch im Raster: gestrichelte Pillen an ihrer Uhrzeit; Tipp übernimmt, Ziehen verschiebt, Kreuz verwirft
    const col = g.querySelector(".g-col"), pxMin = g.querySelector(".g-body").getBoundingClientRect().height / SPAN;
    const block = Math.max(30, Math.ceil(32 / Math.max(pxMin, .1) / 15) * 15); // Pillenhöhe samt Luft in Minuten: Vorschläge überdecken sich nicht
    agShown(agendaDay(), 4, block).forEach(({ task, start }) => {
      const el = Object.assign(document.createElement("div"), { className: "g-event is-reminder has-ico is-sugg" + (task.important ? " is-imp" : ""), innerHTML: `<i class="ico">${iconHTML(task.icon || iconFor({ calendar: "Tasks", title: task.title }))}</i><span class="txt">${esc(task.title)}</span><button type="button" class="a-sadd">${T("Hinzufügen")}</button>` });
      Object.assign(el.dataset, { sugg: task.id, s: start, cal: "Tasks" });
      el.style.top = pct(start) + "%";
      col.appendChild(el);
    });
  }
  g.querySelectorAll(".g-event[data-lane]").forEach(el => { if (+el.dataset.lane) { el.dataset.w = Math.min(+el.dataset.w, 96 - +el.dataset.l); placeX(el); } });
}

// Wird die Agenda verlassen (Reiterwechsel), enden Vorschlagsmodus und Zeitraster
export function leaveAgenda() {
  if (agMode) { agMode = false; document.getElementById("bar-agtasks")?.classList.remove("is-active"); }
  if (agGrid) { agGrid = false; try { localStorage.setItem("ag-grid", "0"); } catch {} document.getElementById("bar-aggrid")?.classList.remove("is-active"); } // zurück in der Agenda steht wieder die Liste
}
