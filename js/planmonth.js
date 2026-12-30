// Plan als Monat (Seite 2): Nach oben wischen ersetzt die Woche durch den Monat, nach unten geht es zurück. Jeder Eintrag steht als Icon auf seiner Uhrzeit, ohne Titel; Antippen eines Tages zeigt seine Einträge in einer Karte.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Der Zustand (welcher Monat, welcher Tag) steht als planMonth in views: VIEWS.week zeichnet damit den Monat, jedes show("week", 0, true) also auch.
import { CAL_COLORS } from "cals";
import { addDays, esc, eventsForWeek, fmtDay, isWeekend, layerClosed, layerOpen, longPart, mins, mondayOf, ref, sameDay, startOfDay } from "core";
import { $view, tabs } from "dom";
import { dirX, LOCALE, T } from "i18n";
import { iconFor, iconHTML } from "icons";
import { reduced } from "sheet";
import { closeTray, show } from "shell";
import { isPast, planMonth, setPlanMonth, setWeekOffset, shortTitle, T_END, T_START, weekOffset } from "views";

// Höhen in px: Termin, Task, Feld in den Unterspalten, frei stehendes kleines Icon
const EV = 17, TASK = 12, CELL = 14, MINI = 10;
const LONG_H = 3; // ab so vielen sichtbaren Stunden kann ein Termin andere aufnehmen
const TTL = 40, WD = 18, HEAD = 24, BAND = 17, FOOT = 5; // Monatsname, Wochentage, Tageszahl, Zeile für Ganztägiges, Abstand unter der Tagesspalte

// ---------- Einträge ----------
const timed = (evs, d, now) => evs.filter(e => !e.allDay && e.start && sameDay(e.day, d)).map(e => {
  const a = mins(e.start) / 60, b = mins(e.end || e.start) / 60;
  return { src: e, cal: e.calendar, a, b: e.reminder ? a + .5 : Math.max(b, a + .25), task: !!e.reminder, series: !!(e.repeat || e.feed), plan: e.status === "planned", past: isPast(e, now) };
}).sort((x, y) => x.a - y.a || y.b - x.b);
// Ganztägiges einer Woche: gleiche Einträge an aufeinanderfolgenden Tagen werden ein Band von s bis b, überlappende stehen untereinander (lane)
export function bandsOf(evs, monday) {
  const out = [], end = [];
  for (const e of evs.filter(e => e.allDay).sort((x, y) => x.day - y.day)) {
    const n = Math.round((startOfDay(e.day) - monday) / 864e5), o = out.find(o => o.src.title === e.title && o.cal === e.calendar && o.b === n - 1);
    if (o) o.b = n; else out.push({ src: e, cal: e.calendar, s: n, b: n });
  }
  out.sort((x, y) => x.s - y.s || y.b - x.b).forEach(o => { let l = end.findIndex(v => v < o.s); if (l < 0) l = end.length; end[l] = o.b; o.lane = l; });
  return out;
}
const ico = e => { const i = iconFor(e.src); return i ? `<i class="pm-ic">${iconHTML(i)}</i>` : ""; };
const mark = e => ico(e) || `<b>${esc(e.src.title.slice(0, 2))}</b>`; // Kalender ohne Symbol: Anfang des Titels
const cls = e => (e.task ? " is-tk" : "") + (e.src.task?.important ? " is-imp" : "") + (e.plan ? " is-plan" : "");
const attrs = (e, css) => `data-cal="${esc(e.cal)}" style="${css};--c:${CAL_COLORS[e.cal]}"`;

// ---------- Ein Tag ----------
// Grundregeln wie in der Woche (views.js): Stapelfolge = Beginn; überlappende Termine je Spur 22 % eingerückt; liegt ein Termin ganz auf einem desselben Kalenders, wird er weiß, sonst trennt ein Rand (nur Vergangenes nicht);
// Tasks liegen über allem, fast gleichzeitige (unter 20 Min.) stehen nebeneinander, ab dem vierten als „+N“; kurze Termine (unter 30 Min.) direkt hintereinander werden ein Sammeltermin.
// Für den Monat angepasst: Jeder Eintrag hat eine Mindesthöhe und rückt so weit nach unten, dass kein Icon verdeckt ist. Was klein ist, wird klein gezeichnet statt weggelassen; passt nicht alles, steht unten „+N“.

// Was in einem langen Termin liegt, steht rechts neben ihm in zwei Unterspalten. Gleiche kurze Termine hintereinander werden ein Feld mit Anzahl; es nimmt wie ein einzelner Task oder ein einziger Eintrag beide Unterspalten (wide)
function units(list) {
  const U = [];
  for (const e of list) {
    const c = U.at(-1), short = !e.task && e.b - e.a < .5;
    if (c?.short && short && ico(c) === ico(e) && e.a <= c.b + 1 / 6) { c.items.push(e); c.b = Math.max(c.b, e.b); } else U.push({ ...e, short, items: [e] });
  }
  U.forEach(u => { u.wide = U.length === 1 || u.items.length > 1 || u.task && !U.some(x => x !== u && x.task && Math.abs(x.a - u.a) < 1 / 3); });
  return U;
}
// Lage je Feld als [Unterspalte, y]; null, wenn es nicht in H passt
function pack(U, want, H) {
  const end = [0, 0], top = [H + 1, H + 1];
  const R = U.map(u => {
    const v = want(u), c = u.wide || end[0] <= v ? 0 : end[1] <= v ? 1 : end[0] <= end[1] ? 0 : 1, y = Math.max(v, u.wide ? Math.max(...end) : end[c]);
    if (u.wide) end[0] = end[1] = y + CELL; else end[c] = y + CELL;
    return [c, y];
  });
  for (let i = U.length - 1; i >= 0; i--) {
    const c = R[i][0], y = R[i][1] = Math.min(R[i][1], (U[i].wide ? Math.min(...top) : top[c]) - CELL);
    if (y < -.5) return null;
    if (U[i].wide) top[0] = top[1] = y; else top[c] = y;
  }
  return R;
}
const denseH = U => { let h = CELL; while (!pack(U, () => 0, h - 1)) h += CELL; return h; };
function cellsHTML(host, top, H) {
  const U = units(host.nest), more = { wide: true, more: true, a: T_END }, from = Math.max(T_START, host.a), span = Math.min(T_END, host.b) - from;
  const want = u => (Math.max(T_START, u.a) - from) / span * H, all = () => rest ? [...U, more] : U;
  let rest = 0, R;
  while (!(R = pack(all(), want, H) || pack(all(), () => 0, H)) && U.length) rest += U.pop().items.length;
  return `<div class="pm-cells" style="top:${top.toFixed(1)}px;height:${H.toFixed(1)}px">${all().map((u, i) => {
    const [c, y] = R?.[i] || [0, 0], at = `top:${y.toFixed(1)}px`;
    if (u.more) return `<span class="pm-c is-wide is-more" style="${at}"><b>+${rest}</b></span>`;
    return `<span class="pm-c${c ? " is-2" : ""}${u.wide ? " is-wide" : ""}${cls(u)}${u.items.every(x => x.past) && !u.task ? " is-past" : ""}" ${attrs(u, at)}>${mark(u)}${u.items.length > 1 ? `<b>${u.items.length}</b>` : ""}</span>`;
  }).join("")}</div>`;
}

export function dayHTML(evs, d, now, H) {
  const list = timed(evs, d, now), hours = T_END - T_START, at = h => (h - T_START) / hours * H, evH = EV / H * hours;
  const vis = e => Math.min(T_END, e.b) - Math.max(T_START, e.a);
  // lange Termine nehmen auf, was in ihnen liegt; Serien unter 30 Minuten außerhalb sind nur ein kleines Icon (mini)
  const hosts = list.filter(e => !e.task && vis(e) >= LONG_H).sort((x, y) => vis(y) - vis(x)), nest = new Map(), rest = [], S = [];
  for (const e of list) {
    const h = hosts.find(x => x !== e && x.a <= e.a && (e.task ? x.b > e.a : x.b >= e.b) && vis(x) > vis(e));
    if (h) nest.set(h, [...(nest.get(h) || []), e]);
    else if (!e.task && e.series && e.b - e.a < .5) { if (e.b > T_START && e.a < T_END) S.push({ ...e, mini: true, items: [e] }); }
    else rest.push(e);
  }
  const X = [], ends = [], G = [];
  for (const e of rest.filter(e => !e.task && Math.max(e.b, e.a + evH) > T_START && e.a < T_END)) { // Sammeltermine
    const c = X.at(-1), short = e.b - e.a < .5, reach = c && Math.max(c.b - c.a, ico(c) === ico(e) ? evH : 25 / 60);
    if (c && short && c.short && e.a <= c.a + reach) { c.items.push(e); c.b = Math.max(c.b, e.b); } else X.push({ ...e, short, items: [e] });
  }
  X.forEach(e => { // Spuren
    let l = ends.findIndex(v => v <= e.a); if (l < 0) l = ends.length;
    ends[l] = e.b; e.lane = Math.min(l, 3);
    if (nest.has(e.items[0])) { e.nest = nest.get(e.items[0]); e.lane = 0; e.min = Math.max(EV + 1, denseH(units(e.nest))); }
  });
  for (const e of rest.filter(e => e.task)) { const g = G.at(-1); if (g && e.a - g.items.at(-1).a < 1 / 3) g.items.push(e); else G.push({ a: e.a, b: e.a + .5, task: true, items: [e] }); }
  S.push(...X, ...G); S.sort((x, y) => x.a - y.a || !!x.task - !!y.task || y.b - x.b);

  // Volle Tage (ab fünf Zeilen): Termine desselben Kalenders mit höchstens 30 Minuten Pause stehen nebeneinander, der frühere links; reicht der Platz dann immer noch nicht, auch die verschiedener Kalender
  const solo = e => !e.task && !e.mini && !e.nest && !e.pair && vis(e) < LONG_H;
  const join = any => { for (let i = 0; i + 1 < S.length; i++) { const x = S[i], z = S[i + 1]; if (solo(x) && solo(z) && (any || x.cal === z.cal) && z.a - x.b <= .5) S.splice(i, 2, { pair: [x, z], a: x.a, b: Math.max(x.b, z.b), lane: 0, items: [...x.items, ...z.items] }); } };
  if (S.length > 4) join(false);

  // Platz: Jede Zeile braucht ihre Mindesthöhe. Reicht es nicht, rücken sie bis auf 15/18 zusammen, dann schrumpfen die Unterspalten, dann bleibt der Rest als „+N“ übrig
  const size = e => e.min || (e.mini ? MINI + 1 : e.task ? TASK + 1 : EV + 1), sum = (n, f) => S.slice(0, n - 1).filter(f).reduce((v, e) => v + size(e), 0);
  let n = S.length, lim = H;
  const scale = () => { const v = lim - size(S[n - 1]) + 1 - sum(n, e => e.min), w = sum(n, e => !e.min); return v < 0 ? 0 : w ? v / w : 1; }, fits = () => n < 1 || scale() >= 15 / 18;
  const shrink = () => { const e = S.filter(e => e.min > EV + 1).sort((x, y) => y.min - x.min)[0]; if (e) e.min = Math.max(EV + 1, e.min - CELL); return !!e; };
  while (!fits() && shrink());
  if (!fits()) { join(true); n = S.length; }
  if (!fits()) { lim = H - 12; while (n > 1 && !fits()) n--; }
  const q = n ? Math.min(1, scale()) : 1, step = i => i === n - 1 ? size(S[i]) - 1 : S[i].min || size(S[i]) * q, shown = S.slice(0, n), y = [];
  for (let i = 0, end = 0; i < n; i++) { y[i] = Math.max(at(Math.min(Math.max(T_START, S[i].a), T_END)), end); end = y[i] + step(i); }
  for (let i = n - 1, m = lim; i >= 0; i--) { y[i] = Math.max(0, Math.min(y[i], m - step(i))); m = y[i]; }
  const hit = (x, z) => x.a < z.b && x.b > z.a;
  const h = shown.map((e, i) => {
    if (e.mini) return MINI;
    if (e.task) return TASK;
    let b = Math.max(y[i] + (e.min || EV + 1) - 1, at(Math.min(T_END, e.b)) - 1);
    shown.forEach((x, j) => { if (j > i && hit(x, e) && x.b <= e.b + (x.task ? .5 : 0)) b = Math.max(b, y[j] + EV + 2); });
    shown.forEach((x, j) => { if (j > i && !hit(x, e)) b = Math.min(b, Math.max(y[j] - 1, y[i] + 12)); });
    return Math.min(b, lim) - y[i];
  });

  const html = shown.map((e, i) => {
    const pos = `top:${y[i].toFixed(1)}px;height:${h[i].toFixed(1)}px`, under = shown.slice(0, i).filter((x, j) => !x.mini && (hit(x, e) || y[j] + h[j] > y[i] + .5));
    if (e.mini) return `<span class="pm-mini${e.past ? " is-past" : ""}" ${attrs(e, `${pos};z-index:${i + 1}`)}>${mark(e)}</span>`;
    if (e.task) {
      const N = e.items.length, m = Math.min(N, 3);
      return e.items.slice(0, m).map((t, k) => `<span class="pm-ev${cls(t)}${under.length ? " is-ring" : ""}" ${attrs(t, `${pos};inset-inline-start:calc(${k} * (100% + 1.5px) / ${m});width:calc((100% - ${(m - 1) * 1.5}px) / ${m});z-index:${40 + i}`)}>${N > 3 && k === 2 ? `<b>+${N - 2}</b>` : mark(t)}</span>`).join("");
    }
    return (e.pair || [e]).map((e, k, A) => {
      const below = under.filter(x => !x.task && hit(x, e)), over = below.length && below.every(x => x.cal === e.cal && x.lane < e.lane && x.a <= e.a && x.b >= e.b), c = e.items.length, same = e.items.every(x => ico(x) === ico(e));
      const x = A.length > 1 ? `inset-inline-start:calc(${k} * (50% + .5px));width:calc(50% - .5px)` : e.nest ? "inset-inline-start:0" : `inset-inline-start:${e.lane * 22}%;width:${100 - e.lane * 22}%`;
      return `<span class="pm-ev${e.nest ? " is-host" : ""}${cls(e)}${e.items.every(x => x.past) ? " is-past" : over ? " is-over" : below.length ? " is-ring" : ""}" ${attrs(e, `${pos};${x};z-index:${i + 1}`)}>${mark(e)}${c > 1 ? `<b>${same ? c : "+" + (c - 1)}</b>` : ""}</span>${e.nest ? cellsHTML(e, y[i], h[i]) : ""}`;
    }).join("");
  }).join("");
  return html + (n < S.length ? `<span class="pm-more" style="top:${H - 12}px">+${S.slice(n).reduce((v, x) => v + x.items.length + (x.nest?.length || 0), 0)}</span>` : "");
}

// ---------- Der Monat ----------
const rowsOf = first => Math.round((mondayOf(new Date(first.getFullYear(), first.getMonth() + 1, 0)) - mondayOf(first)) / (7 * 864e5)) + 1;
// Höhe bis über den Plus-Knopf, der aus der Leiste nach oben ragt
function room() {
  const v = $view.getBoundingClientRect(), s = getComputedStyle($view), fab = document.querySelector(".bar-add")?.getBoundingClientRect();
  return Math.max(260, Math.min(v.bottom - parseFloat(s.paddingBottom), fab?.height && fab.top > v.top + 200 ? fab.top - 4 : Infinity) - v.top - parseFloat(s.paddingTop));
}
function weekHTML(monday, first, now, rowH, last) {
  const evs = eventsForWeek(monday).filter(e => !e.hideInWeek), bands = bandsOf(evs, monday), today = startOfDay(now);
  const H = Math.max(EV, rowH - HEAD - (bands.length ? Math.max(...bands.map(b => b.lane)) + 1 : 0) * BAND - FOOT);
  return `<div class="pm-wk">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i), isNow = sameDay(d, now), col = `grid-column:${i + 1}`;
    const c = (isNow ? " is-now" : d < today ? " is-old" : "") + (isWeekend(d) ? " is-we" : "") + (d.getMonth() !== first.getMonth() && !isNow ? " is-out" : "");
    return `<span class="pm-no${c}" style="${col}">${d.getDate()}</span><div class="pm-col${c}" style="${col}">${dayHTML(evs, d, now, H)}</div>
      <button type="button" class="pm-day" data-pm="${d.getTime()}" data-low="${last ? 1 : ""}" style="${col}" aria-label="${d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" })}"></button>`;
  }).join("")}${bands.map(b => `<span class="pm-band${b.src.day && isPast(b.src, now) && b.s === b.b ? " is-past" : ""}" ${attrs(b, `--l:${b.lane};grid-column:${b.s + 1}/${b.b + 2}`)}>${ico(b)}${esc(shortTitle(b.src))}</span>`).join("")}</div>`;
}
export function planMonthHTML(now) {
  const { first } = planMonth, n = rowsOf(first), H = room(), m0 = mondayOf(first);
  return `<div class="pm" style="height:${H}px">
    <div class="pm-ttl"><b>${first.toLocaleDateString(LOCALE, { month: "long" })}</b><span>${first.getFullYear()}</span></div>
    <div class="pm-wd">${Array.from({ length: 7 }, (_, i) => `<span>${fmtDay(addDays(m0, i))}</span>`).join("")}</div>
    <div class="pm-grid" style="grid-template-rows:repeat(${n},minmax(0,1fr))">${Array.from({ length: n }, (_, i) => weekHTML(addDays(m0, i * 7), first, now, (H - TTL - WD) / n, i >= n - 2)).join("")}</div>
  </div>`;
}

// ---------- Tageskarte ----------
// Serientermine in einem langen Termin sind ab drei Stück eingeklappt; Tasks und Einmaliges bleiben immer sichtbar
function cardHTML(d, now) {
  const m = mondayOf(d), evs = eventsForWeek(m).filter(e => !e.hideInWeek), list = timed(evs, d, now), n = Math.round((startOfDay(d) - m) / 864e5), bands = evs.filter(e => e.allDay && sameDay(e.day, d));
  const inside = (e, min) => list.find(x => x !== e && !x.task && x.b - x.a > Math.max(min, e.b - e.a) && x.a <= e.a && x.b >= e.b);
  const hidden = list.filter(e => e.series && !e.task && inside(e, LONG_H)), foldOf = e => hidden.filter(x => inside(x, LONG_H) === e);
  const li = (e, fold) => `<li class="${cls(e).trim()}${inside(e, 0) ? " is-sub" : ""}"${fold ? ` data-fold${planMonth.unfold ? "" : " hidden"}` : ""}><button type="button" data-ev="${ref(e.src)}">${`<span class="pm-dot${cls(e)}" ${attrs(e, "")}>${ico(e)}</span>`}<time>${e.src.start}${e.task ? "" : "–" + e.src.end}</time><span class="pm-t">${esc(e.src.title)}</span></button></li>`;
  const rows = bands.map(e => `<li><button type="button" data-ev="${ref(e)}"><span class="pm-dot" ${attrs({ cal: e.calendar }, "")}>${ico({ src: e })}</span><time>${longPart(e) || T("ganztägig")}</time><span class="pm-t">${esc(shortTitle(e))}</span></button></li>`)
    .concat(list.map(e => {
      const own = foldOf(e), host = inside(e, LONG_H);
      return li(e, hidden.includes(e) && foldOf(host).length > 2) + (own.length > 2 ? `<li class="is-sub"><button type="button" class="pm-fold" aria-expanded="${!!planMonth.unfold}">${T("{0} Termine", own.length)}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></li>` : "");
    }));
  return `<header><b>${d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" })}</b><button type="button" class="pm-open">${T("Woche öffnen")}</button></header>${rows.length ? `<ul>${rows.join("")}</ul>` : `<p>${T("Nichts geplant")}</p>`}`;
}
let cardOpen = false;
// Karte zum gewählten Tag zeichnen (auch nach jedem show, siehe syncPlanMonth)
function paintCard(anim) {
  const box = $view.querySelector(".pm"); if (!box) return;
  box.querySelector(".pm-card")?.remove();
  box.querySelectorAll(".pm-day.is-sel").forEach(x => x.classList.remove("is-sel"));
  const day = planMonth?.sel && box.querySelector(`[data-pm="${planMonth.sel.getTime()}"]`);
  if (!day) { if (cardOpen) { cardOpen = false; layerClosed("pm-card"); } return; }
  day.classList.add("is-sel");
  const c = Object.assign(document.createElement("section"), { className: "pm-card" + (day.dataset.low ? " is-top" : ""), innerHTML: cardHTML(planMonth.sel, new Date()) });
  box.append(c);
  if (!cardOpen) { cardOpen = true; layerOpen("pm-card", () => select(null)); }
  if (anim && !reduced()) c.animate([{ opacity: 0, transform: `translateY(${day.dataset.low ? -10 : 10}px)` }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2, .8, .2, 1)" });
}
function select(d) { if (!planMonth) return; const had = !!planMonth.sel; planMonth.sel = d; planMonth.unfold = false; paintCard(!had); }

// ---------- Öffnen, schließen, blättern ----------
let monthLayer = false;
// Nach jedem show: Karte und Ebenen (Zurück-Taste) an den Zustand angleichen, z. B. nach einem Reiterwechsel oder einem Sprung in eine andere Woche
export function syncPlanMonth() {
  if (planMonth) return paintCard();
  if (cardOpen) { cardOpen = false; layerClosed("pm-card"); }
  if (monthLayer) { monthLayer = false; layerClosed("planmonth"); }
}
const EASE = "cubic-bezier(.2, .8, .2, 1)", MORPH = 380;
// Übergang zwischen Woche und Monat: Die Zeile der Woche geht zur ganzen Höhe auf (bzw. klappt in sie zusammen), die Zeilen darüber und darunter weichen aus, dabei blenden beide Ansichten ineinander.
// Die neue Ansicht steht schon fertig da, die alte (old) liegt bis zum Ende darüber; bewegt wird nur per transform, clip-path und Deckkraft, es springt also nichts.
function morph(old, row, open) {
  const now = $view.firstElementChild; if (!old || !now || reduced()) return;
  const pm = open ? now : old, week = open ? old : now, at = { top: old.dataset.top, left: old.dataset.left, width: old.dataset.w, height: old.dataset.h };
  Object.assign(old.style, { position: "absolute", pointerEvents: "none", margin: 0 }, Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v + "px"])));
  old.inert = true; $view.append(old);
  const rows = [...pm.querySelectorAll(".pm-wk")], R = rows[row], top = R.offsetTop, H = week.offsetHeight, bottom = top + R.offsetHeight;
  const run = (el, from, to, a = 0, b = 1) => { // from = Monat, to = Woche; a bis b: Abschnitt der Bewegung vom Monat zur Woche
    const f = [{ ...from, offset: 0 }, { ...from, offset: a }, { ...to, offset: b }, { ...to, offset: 1 }];
    return el.animate(open ? f.reverse().map(k => ({ ...k, offset: 1 - k.offset })) : f, { duration: MORPH, easing: EASE });
  };
  const grid = pm.querySelector(".pm-grid"); grid.style.overflow = "hidden"; // die Zeilen laufen nicht über Monatsname und Wochentage
  rows.forEach((el, i) => run(el, { transform: "none" }, { transform: `translateY(${i > row ? H - bottom : -top}px)` }));
  run(pm, { opacity: 1 }, { opacity: 0 }, .1, .8);
  run(week, { opacity: 0 }, { opacity: 1 }, .1, .8);
  run(week, { transform: `translateY(${top}px)`, clipPath: `inset(0 0 ${H - R.offsetHeight}px 0)` }, { transform: "translateY(0)", clipPath: "inset(0 0 0px 0)" }).finished.catch(() => {}).then(() => { old.remove(); grid.style.overflow = ""; });
}
// Die gezeigte Ansicht samt ihrer Lage merken, bevor show sie ersetzt
function keepView() {
  $view.querySelectorAll(":scope > [inert]").forEach(x => x.remove()); // Übergang läuft noch
  const el = $view.firstElementChild; if (!el) return null;
  Object.assign(el.dataset, { top: el.offsetTop, left: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight });
  return el;
}
const rowOfWeek = (first, monday) => Math.min(rowsOf(first) - 1, Math.max(0, Math.round((monday - mondayOf(first)) / (7 * 864e5))));
export function openPlanMonth() {
  if (planMonth || tabs[1].getAttribute("aria-selected") !== "true") return;
  closeTray();
  const monday = addDays(mondayOf(new Date()), weekOffset * 7), th = addDays(monday, 3), first = new Date(th.getFullYear(), th.getMonth(), 1); // Monat der Woche: der, in dem ihr Donnerstag liegt
  const old = keepView();
  setPlanMonth({ first, sel: null, unfold: false });
  show("week", 0, true);
  monthLayer = true; layerOpen("planmonth", () => closePlanMonth());
  morph(old, rowOfWeek(first, monday), true);
}
// monday: Woche, die danach zu sehen ist. Ohne Angabe die des gewählten Tages, sonst die zuletzt gezeigte (falls sie in diesem Monat liegt), sonst die von heute bzw. die erste des Monats
export function closePlanMonth(monday) {
  if (!planMonth) return;
  const { first, sel } = planMonth, m0 = mondayOf(new Date()), n = rowsOf(first), last = addDays(mondayOf(first), (n - 1) * 7), within = m => m >= mondayOf(first) && m <= last;
  const to = monday || (sel ? mondayOf(sel) : [addDays(m0, weekOffset * 7), m0].find(within) || mondayOf(first));
  const old = keepView();
  old?.querySelector(".pm-card")?.remove();
  setWeekOffset(Math.round((to - m0) / (7 * 864e5))); show("week", 0, true);
  morph(old, rowOfWeek(first, to), false);
}
export function shiftPlanMonth(d) {
  if (!planMonth) return;
  const { first } = planMonth, now = new Date();
  setPlanMonth({ first: d ? new Date(first.getFullYear(), first.getMonth() + d, 1) : new Date(now.getFullYear(), now.getMonth(), 1), sel: null, unfold: false }); // 0 = zurück zum heutigen Monat
  show("week", 0, true);
  if (!reduced()) $view.querySelector(".pm").animate([{ opacity: 0, transform: `translateX(${d * 24 * dirX}px)` }, { opacity: 1, transform: "none" }], { duration: 280, easing: EASE });
}

$view.addEventListener("click", e => {
  if (!planMonth) return;
  const fold = e.target.closest(".pm-fold"), day = e.target.closest("[data-pm]");
  if (fold) { planMonth.unfold = !planMonth.unfold; fold.setAttribute("aria-expanded", planMonth.unfold); $view.querySelectorAll("[data-fold]").forEach(x => { x.hidden = !planMonth.unfold; }); }
  else if (e.target.closest(".pm-open")) closePlanMonth(mondayOf(planMonth.sel));
  else if (day) { const d = new Date(+day.dataset.pm); select(planMonth.sel && sameDay(planMonth.sel, d) ? null : d); }
  else if (planMonth.sel && !e.target.closest(".pm-card")) select(null);
});
// Andere Fenstergröße (gedreht, Tastatur auf oder zu): Die Lage der Einträge hängt an der Höhe
let sizeT = null;
addEventListener("resize", () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (planMonth) show("week", 0, true); }, 150); });
