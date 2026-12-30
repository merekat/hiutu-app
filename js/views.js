// Ansichten: Liste (Heute), Gantt-Woche, VIEWS
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { agendaHTML } from "agenda";
import { ALLDAY_CAL, calName, CAL_COLORS, CAL_ICONS } from "cals";
import { addDays, esc, eventsForWeek, fmtDay, isWeekend, mins, mondayOf, ref, sameDay, startOfDay, longEnd, longPart } from "core";
import { iconFor, iconHTML } from "icons";
import { hebTag, LOCALE, T } from "i18n";
import { planMonthHTML } from "planmonth";
import { getSetting } from "store";
import { tasksHTML } from "tasks";
// ---------- Listenansicht (Seite 1 und 3) ----------
function eventHTML(e) {
  return `<li class="event${e.allDay ? " allday" : ""}" data-ev="${ref(e)}">
    <time>${longPart(e) || (e.allDay ? T("ganztg.") : e.start)}</time>
    <div><span class="title">${esc(shortTitle(e))}</span> <span class="cal">${esc(calName(e.calendar))}${e.repeat ? " · ↻" : ""}</span></div>
  </li>`;
}

function listWeekHTML(monday, now) {
  const evs = eventsForWeek(monday);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const list = evs.filter(e => sameDay(e.day, day));
    const cls = ["day", sameDay(day, now) ? "is-today" : "", startOfDay(day) < startOfDay(now) ? "is-past" : ""].join(" ");
    return `<section class="${cls}">
      <div class="label">${fmtDay(day)}<b>${day.getDate()}</b></div>
      ${list.length ? `<ul class="events">${list.map(eventHTML).join("")}</ul>` : `<div class="empty">–</div>`}
    </section>`;
  }).join("");
}

// ---------- Vertikale Gantt-Wochenansicht (Seite 2) ----------
// Sichtbarer Tag im Plan (Einstellungen › Allgemein, Standard 8 bis 21 Uhr); loadHours liest ihn neu, nachdem er dort geändert wurde
export let T_START = 8, T_END = 21, SPAN = 13 * 60;
// VORSCHLAG (vorübergehend): gleichzeitig beginnende Termine, Umschalter 0–3 unten links (shell.js). 0 = bisher
export const planHours = () => { const s = Math.min(22, Math.max(0, Math.round(getSetting("planStart", 8)))), e = Math.min(24, Math.max(s + 2, Math.round(getSetting("planEnd", 21)))); return [s, e]; }; // mindestens 2 Stunden
export const loadHours = () => { [T_START, T_END] = planHours(); SPAN = (T_END - T_START) * 60; };
loadHours();
const MAX_PILLS = 3; // so viele Task-Pillen stehen höchstens nebeneinander (die letzte davon kann die Sammelpille „+“ sein)
export const pct = m => (m - T_START * 60) / SPAN * 100;

// Titel im Plan (eine Zeile): was nacheinander probiert wird, bis etwas passt. Erst so viele ganze Wörter wie möglich (bis zum ersten Komma,
// ohne Füllwort am Ende), dann das erste Wort abgekürzt: bei Bindestrich-Wörtern der erste Teil („FZ“), sonst immer weniger Buchstaben mit Punkt.
const LABEL_STOP = /^(nach|zur|zum|zu|mit|für|am|an|im|in|und|oder|der|die|das|den|dem|des|von|vom|bei|auf|über|-|–|·|&)$/i;
export function labelParts(title) { // [ganze Wörter, vom längsten zum kürzesten], [Abkürzungen des ersten Worts]
  const w = String(title || "").split(",")[0].trim().replace(/\s+\d+$/, "").split(/\s+/).filter(Boolean); // Sammeltermin „Speeddate 1, …“ → „Speeddate“
  if (!w.length) return [[""], []];
  const words = [], abbr = [];
  for (let n = w.length; n > 0; n--) { const s = w.slice(0, n); while (s.length > 1 && LABEL_STOP.test(s[s.length - 1])) s.pop(); words.push(s.join(" ")); }
  const first = w[0];
  if (first.includes("-") && first.split("-")[0]) abbr.push(first.split("-")[0]);
  for (let n = first.length - 1; n >= 2; n--) abbr.push(first.slice(0, n).replace(/[-.]+$/, "") + ".");
  return [[...new Set(words)], [...new Set(abbr)]];
}
export const labelSteps = title => [...new Set(labelParts(title).flat())];
// Trennstellen für ein zu breites Wort (hohe Termine, zwei Zeilen): am Bindestrich, sonst vor einem Konsonanten bzw. einer Anlautgruppe (bl, st, sch …),
// auf die ein Vokal folgt. Zuerst Stellen zwischen zwei Konsonanten (meist die Fuge zusammengesetzter Wörter: „Team-meeting“, „Redaktions-konferenz“),
// erst danach nach einem Vokal („Teammee-ting“ nur, wenn nichts anderes passt); innerhalb jeder Gruppe der längste erste Teil zuerst.
const ONSET = /^(bl|br|pl|pr|kl|kr|gl|gr|fl|fr|dr|tr|st|sp|pf|zw|ch|ph|th|sch)$/i;
export function hyphenSplits(word) {
  const w = String(word || ""), V = /[aeiouäöüy]/i, C = c => !!c && /[a-zß]/i.test(c) && !V.test(c), strong = [], weak = [];
  for (let i = w.length - 3; i >= 3; i--) {
    if (w[i - 1] === "-") { strong.push([w.slice(0, i), w.slice(i)]); continue; }
    const cl = ["sch", w.slice(i, i + 2)].find(g => w.slice(i, i + g.length).toLowerCase() === g.toLowerCase() && ONSET.test(g)), rest = w.slice(i + (cl ? cl.length : 1));
    const inGroup = ONSET.test(w.slice(i - 1, i + 1)) || /^sch$/i.test(w.slice(i - 2, i + 1)) || /^sch$/i.test(w.slice(i - 1, i + 2)); // nicht mitten in „bl“, „ch“, „sch“
    if (C(w[i]) && V.test(rest[0] || "") && !inGroup && (cl || !C(w[i + 1]))) (C(w[i - 1]) ? strong : weak).push([w.slice(0, i) + "-", w.slice(i)]);
  }
  return [...strong, ...weak];
}
// Ein Wort auf zwei Zeilen: erste Zeile die längste passende Trennstelle, passt der Rest nicht, wird er abgekürzt („Redak-“ / „tionskon.“).
// wd misst die Breite eines Texts; null, wenn nichts passt
export function twoLines(word, avail, wd) {
  const sp = hyphenSplits(word).find(([a]) => wd(a) <= avail);
  if (!sp) return null;
  const rest = wd(sp[1]) <= avail ? sp[1] : hyphenSplits(sp[1]).map(([x]) => x.replace(/-$/, "") + ".").filter(x => wd(x) <= avail).sort((x, y) => y.length - x.length)[0];
  return rest ? [sp[0], rest] : null;
}

// Kurze Termine (unter 30 Min.), die sich überlagern oder direkt aneinander anschließen, werden ein Block (Sammeltermin):
// er zeigt das Icon des ersten Termins und die Anzahl ("4" bei gleichen Icons, sonst "+3"); Antippen öffnet die Liste (detail.js, openGroup).
// Überlagern zählt mit der Mindesthöhe: ein kurzer Termin wirkt im Plan etwa 25 Minuten hoch.
const SHORT_MIN = 30, PILL_MIN = 25;
export function clusterShort(list) {
  const timed = list.filter(e => !e.allDay && !e.reminder).sort((a, b) => mins(a.start) - mins(b.start)), cs = [];
  for (const e of timed) {
    const s = mins(e.start), t = mins(e.end), short = t - s < SHORT_MIN, c = cs.at(-1);
    if (c && short && c.short && s <= c.s + Math.max(c.t - c.s, PILL_MIN)) { c.items.push(e); if (t > c.t) { c.t = t; c.end = e.end; } }
    else cs.push({ s, t, end: e.end, short, items: [e] });
  }
  return [...list.filter(e => e.allDay || e.reminder), ...cs.map(c => c.items.length === 1 ? c.items[0]
    : { cluster: c.items, day: c.items[0].day, calendar: c.items[0].calendar, start: c.items[0].start, end: c.end, title: c.items.map(x => x.title).join(", ") })];
}
export const clusterCount = items => items.every(x => iconFor(x) === iconFor(items[0])) ? String(items.length) : "+" + (items.length - 1);

// Überlappende Termine eines Tages nebeneinander legen
// Mindestdauer ab dem echten Beginn, erst danach auf den sichtbaren Bereich kappen: ein Termin ganz vor T_START fällt weg, statt als Block um T_START zu erscheinen
export function layoutDay(list, minMin = 0) { // minMin: Mindestdauer in Minuten (kurze Termine werden optisch höher, rücken dann ein, wenn sie sich überlagern würden)
  const items = list.filter(e => !e.allDay && !e.reminder)
    .map(e => { const s0 = mins(e.start); return { e, s: Math.max(s0, T_START * 60), t: Math.min(Math.max(mins(e.end), s0 + minMin), T_END * 60) }; })
    .filter(it => it.t > it.s)
    .sort((a, b) => a.s - b.s || (b.t - b.s) - (a.t - a.s)); // bei gleichem Beginn der längere zuerst (unten), der kürzere liegt darüber
  const lanes = [];
  items.forEach(it => {
    let lane = lanes.findIndex(end => end <= it.s);
    if (lane === -1) { lane = lanes.length; lanes.push(0); }
    lanes[lane] = it.t;
    it.lane = lane;
  });
  // Spaltenanzahl je Überlappungsgruppe
  items.forEach(it => {
    const group = items.filter(o => o.s < it.t && o.t > it.s);
    it.cols = Math.max(...group.map(o => o.lane)) + 1;
  });
  return items;
}

// Geburtstage: in der Kalenderansicht nur der Name ("Geburtstag Anna" / "Annas Geburtstag" -> "Anna")
export const shortTitle = e => e.calendar === ALLDAY_CAL
  ? e.title.replace(/^geburtstag(\s+von)?\s*:?\s*/i, "").replace(/(?:'?s)?\s+(geburtstag|birthday)$/i, "").trim() || e.title
  : e.title;
// Vergangen = Ende (bei Ganztägigen: Tagesende, bei Erinnerungen: Zeitpunkt) liegt vor jetzt
export const isPast = (e, now) => {
  const m = e.long && sameDay(e.day, longEnd(e)) ? mins(e.extra.end) : e.allDay ? 1440 : mins(e.reminder ? e.start : e.end);
  return new Date(e.day.getFullYear(), e.day.getMonth(), e.day.getDate(), 0, m) <= now;
};
// Spalte mit dem Monatsnamen: weit weg von heute, damit er nie unter der Pille steht. Heute in den ersten drei Spalten (Mo bis Mi) = letzte Spalte, sonst erste
export const monthCol = now => Math.round((startOfDay(now) - mondayOf(now)) / 864e5) < 3 ? 6 : 0;
// Monat des Tages, unter dem er steht (Plan und Agenda). pill: Tag mit der Pille (Plan: heute, Agenda: der gewählte Tag)
export const monthName = (d, i, pill) => i === monthCol(pill) ? `<span class="m-name">${d.toLocaleDateString(LOCALE, { month: "long" })}</span>` : "";
// Die sieben Datumsköpfe einer Woche (auch für die mitlaufende Leiste beim Ziehen in der Datumszeile)
export const weekHeadsHTML = (monday, now, withHandle = true) => Array.from({ length: 7 }, (_, i) => {
  const d = addDays(monday, i);
  const handle = withHandle && i === 3 ? `<button class="month-handle" aria-label="${T("Monatsansicht öffnen")}"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>` : "";
  return `<div class="g-head${sameDay(d, now) ? " is-today" : ""}${isWeekend(d) ? " is-weekend" : ""}${handle ? " has-handle" : ""}">${fmtDay(d)}<b>${d.getDate()}</b>${hebTag(d)}${handle}${monthName(d, i, now)}</div>`;
}).join("");
// Eine Tagesspalte des Gantt (Wochenansicht und Tagesplan beim Ziehen in der Agenda)
export function ganttColHTML(evs, d, now, i, nowLine, minMin = 0) {
  const items = layoutDay(clusterShort(evs.filter(e => sameDay(e.day, d))), minMin);
  // liegt ein Termin über einem Termin aus demselben Kalender, wird er weiß (is-over), damit sich beide trotz gleicher Farbe abgrenzen; aus anderem Kalender bleibt er farbig
  // Ragt es über den Termin desselben Kalenders hinaus oder liegt es auf einem Termin aus anderem Kalender, bleibt es in seiner Farbe und bekommt einen Rand in Hintergrundfarbe (is-ringed)
  // Weiß (is-over) nur, wenn er ganz auf dem anderen liegt, also auch eingerückt ist; ragt er links heraus, bleibt er farbig mit Rand (is-ringed)
  // Darunter liegt jeder früher begonnene, zeitlich überlappende Termin (Stapelfolge = Beginn), auch einer in höherer Spalte
  const over = (it, zi) => {
    const under = items.filter((o, j) => j < zi && o.s < it.t && o.t > it.s);
    if (!under.length) return "";
    const same = under.filter(o => o.e.calendar === it.e.calendar);
    if (same.length === under.length && same.every(o => o.lane < it.lane) && Math.min(...same.map(o => o.s)) <= it.s && Math.max(...same.map(o => o.t)) >= it.t) return " is-over";
    return " is-ringed";
  };
  // Ein später gestapelter Termin, der (fast) gleichzeitig beginnt und rechts eingerückt darüber liegt, verdeckt Icon und Titel des unteren.
  // cover: bis wohin er reicht; der untere rückt Icon und Titel darunter (style.css, --cover)
  const coverOf = (it, zi) => { const on = items.filter((o, j) => j > zi && o.lane > it.lane && o.s >= it.s && o.s < it.s + 30); if (!on.length) return null; const c = Math.max(...on.map(o => o.t)); return c - it.s < .85 * (it.t - it.s) ? c : null; };
  const blocks = items.map((it, zi) => { // zi: Stapelfolge nach Beginn (items sind nach Start sortiert): ein später beginnender Termin liegt oben, auch über einem eingerückten, der früher begann
    const { e, s, t } = it, ov = over(it, zi), cover = coverOf(it, zi);
    const lane = it.lane, top = pct(s), h = (t - s) / SPAN * 100, extra = cover != null ? `;--cover:${((cover - s) / (t - s) * 100).toFixed(2)}%` : "";
    const ico = iconFor(e.cluster ? e.cluster[0] : e);
    if (e.cluster) return `<div data-group="${e.cluster.map(ref).join(",")}" data-cal="${e.calendar}" tabindex="0" role="button" data-lane="${lane}" class="g-event is-cluster${ov}${lane ? " is-lane" : ""}${ico ? " has-ico" : ""}${isPast(e, now) ? " is-past" : ""}" style="top:${top}%;height:calc(${h}% - 2px);inset-inline-start:${lane * 22}%;width:${100 - lane * 22}%;z-index:${zi + 1};--c:${CAL_COLORS[e.calendar]}${extra}" aria-label="${e.cluster.length} Termine">
      <span class="g-cl">${ico ? `<i class="ico">${iconHTML(ico)}</i>` : ""}<b class="g-n">${clusterCount(e.cluster)}</b></span><span class="txt">${esc(e.title)}</span></div>`;
    return `<div data-ev="${ref(e)}" data-cal="${e.calendar}" tabindex="0" role="button" data-lane="${lane}" class="g-event${ov}${lane ? " is-lane" : ""}${ico ? " has-ico" : ""}${e.status === "planned" ? " is-planned" : ""}${isPast(e, now) ? " is-past" : ""}" style="top:${top}%;height:calc(${h}% - 2px);inset-inline-start:${lane * 22}%;width:${100 - lane * 22}%;z-index:${zi + 1};--c:${CAL_COLORS[e.calendar]}${extra}">
      ${ico ? `<i class="ico">${iconHTML(ico)}</i>` : ""}<span class="txt">${esc(e.title)}</span></div>`;
  }).join("");
  // Liegt eine Erinnerung auf einem Termin, behält sie ihre Farbe und bekommt einen Rand in Hintergrundfarbe (is-ringed). Weiß werden nur Termine auf einem Termin desselben Kalenders (over)
  // Höhe der Pille in Minuten: etwa 30 (24 px bei knapp 50 px je Stunde)
  const remOver = m => items.some(o => o.s < m + 30 && o.t > m) ? " is-ringed" : "";
  // Erinnerungen vor 8 bzw. nach 21 Uhr hängen oben bzw. unten am Rand des Rasters (mit Pfeil), neben Tasks dort (km)
  // Erinnerungen zur gleichen (bzw. fast gleichen) Zeit stehen nebeneinander (--ri von --rn), statt sich zu überdecken
  // Vor 8 / nach 21 Uhr zählen beim Nebeneinanderlegen als Pille am Rand (oben ab 8:00, unten ab 20:30), damit sie sich nicht mit einem Task um 20:30 überdecken
  const km = e => Math.min(Math.max(mins(e.start), T_START * 60), T_END * 60 - 30);
  const remList = evs.filter(e => e.reminder && sameDay(e.day, d)).sort((a, b) => km(a) - km(b) || mins(a.start) - mins(b.start)), slot = new Map();
  let group = [];
  [...remList, null].forEach(e => {
    if (e && group.length && km(e) - km(group[group.length - 1]) < 20) return group.push(e);
    if (group.length > MAX_PILLS) { // zu viele zur gleichen Zeit: die ersten bleiben, aus dem Rest wird eine Sammelpille mit Plus (Tippen: Liste der übrigen, detail.js openGroup)
      const rest = group.slice(MAX_PILLS - 1);
      group.forEach((g, i) => slot.set(g, i < MAX_PILLS - 1 ? [i, MAX_PILLS] : i === MAX_PILLS - 1 ? [i, MAX_PILLS, rest] : null));
    } else group.forEach((g, i) => slot.set(g, [i, group.length]));
    group = e ? [e] : [];
  });
  const rems = remList.map(e => {
    const sl = slot.get(e);
    if (sl === null) return ""; // steckt in der Sammelpille
    if (sl?.[2]) return `<div data-group="${sl[2].map(ref).join(",")}" tabindex="0" role="button" class="g-event is-reminder is-more" style="--ri:${sl[0]};--rn:${sl[1]};top:${pct(km(e))}%;--c:${CAL_COLORS.Tasks}" title="${esc(sl[2].map(x => x.title).join(", "))}" aria-label="${T("{0} weitere", sl[2].length)}"><i class="ico">${iconHTML("fa:plus")}</i></div>`;
    const m = mins(e.start), before = m < T_START * 60, after = m > T_END * 60, [ri, rn] = slot.get(e) || [0, 1], pin = `${before ? "is-pin-top" : after ? "is-pin-bot" : ""}" style="--ri:${ri};--rn:${rn};`;
    return `<div data-ev="${ref(e)}" data-cal="${e.calendar}" tabindex="0" role="button" class="g-event is-reminder has-ico${e.task?.important ? " is-imp" : ""}${before || after ? "" : remOver(m)}${pin ? " " + pin : `" style="`}top:${pct(km(e))}%;--c:${CAL_COLORS[e.calendar]}"><i class="ico">${iconHTML(e.icon || CAL_ICONS[e.calendar])}</i><span class="txt">${esc(e.title)}</span>${before || after ? `<span class="pin-ar" aria-hidden="true">${before ? "↑" : "↓"}</span>` : ""}</div>`; // Pfeil eigenes Element: am Handy ist der Titel ausgeblendet, der Pfeil bleibt
  }).join("");
  const today = sameDay(d, now);
  return `<div class="g-col${today ? " is-today" : ""}${isWeekend(d) ? " is-weekend" : ""}">${blocks}${rems}${today ? nowLine : ""}</div>`;
}
function ganttWeekHTML(monday, now, showNow) {
  const evs = eventsForWeek(monday).filter(e => !e.hideInWeek);
  const hours = Array.from({ length: T_END - T_START }, (_, i) => T_START + i);
  const heads = weekHeadsHTML(monday, now);

  const allday = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i);
    const chips = evs.filter(e => e.allDay && sameDay(e.day, d))
      .map(e => `<span class="g-chip${isPast(e, now) ? " is-past" : ""}" tabindex="0" role="button" data-ev="${ref(e)}" data-cal="${e.calendar}" style="--c:${CAL_COLORS[e.calendar]}" aria-label="${esc(shortTitle(e))}"><i class="chip-ico">${iconHTML(iconFor(e))}</i><span class="chip-txt">${longPart(e) ? longPart(e) + " " : ""}${esc(shortTitle(e))}</span></span>`).join("");
    return `<div class="g-allday-cell">${chips}</div>`;
  }).join("");
  const hasAllday = evs.some(e => e.allDay);

  let nowLine = "";
  const nm = now.getHours() * 60 + now.getMinutes();
  if (showNow && nm >= T_START * 60 && nm <= T_END * 60) {
    nowLine = `<div class="g-now" style="top:${pct(nm)}%"></div>`;
  }

  const cols = Array.from({ length: 7 }, (_, i) => ganttColHTML(evs, addDays(monday, i), now, i, nowLine)).join("");

  return `<div class="gantt${hasAllday ? "" : " no-allday"}" style="--n:${T_END - T_START}">
    ${heads}
    ${hasAllday ? allday : ""}
    <div class="g-body">${hours.filter(h => h % 2 === 0).map(h => `<span class="g-hour" style="top:${pct(h * 60)}%">${String(h).padStart(2, "0")}</span>`).join("")}${cols}</div>
  </div>`;
}

// Verschiebung der Wochenansicht in Wochen (0 = aktuelle Woche, jede Woche beginnt am Montag)
export let weekOffset = 0;
export const setWeekOffset = n => { weekOffset = n; planMonth = null; }; // Sprung in eine Woche: der Monat ist zu
// Plan als Monat (planmonth.js): { first: 1. des Monats, sel: gewählter Tag oder null, unfold } oder null = Woche
export let planMonth = null;
export const setPlanMonth = v => { planMonth = v; };

export const VIEWS = {
  today: now => ({ range: "", wide: false, html: agendaHTML(now) }), // Agenda: js/agenda.js
  week: now => {
    if (planMonth) return { range: "", wide: true, html: planMonthHTML(now) };
    const m = addDays(mondayOf(now), weekOffset * 7);
    return { range: "", wide: true, html: ganttWeekHTML(m, now, true) };
  },
  future: () => ({ range: "", wide: false, html: tasksHTML() }),
};

