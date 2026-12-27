// Widgets (Android): Schnappschuss der nächsten Tage für AgendaWidget.java und der Listen für ListWidget.java
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Das Widget kennt weder Termine noch Farben: Es zeichnet nur diese Zeilen. notify.js übergibt sie mit jeder Planung (nach Änderungen, beim Verlassen der App, im Hintergrund-Abgleich).
import { agendaDur, agendaDurShort, dueOnDay, nestParents } from "agenda";
import { CAL_COLORS } from "cals";
import { addDays, eventsForWeek, isoDay, mins, mondayOf, sameDay, startOfDay, TASKS, longPart } from "core";
import { LOCALE, RTL, T } from "i18n";
import { getSetting, setSetting } from "store";
import { byOrder, listHidden, listName, listOf, META_LIST, TASK_COLORS, TASK_LISTS } from "tasks";
import { shortTitle } from "views";
// Knöpfe unten rechts (Einstellungen › Widgets), jeder einzeln an oder aus, in dieser Reihenfolge: search = Suche, mic = Spracheingabe, plus = Eingabefenster.
// wgAgenda und wgTasks selbst sind die früheren Einstellungen mit nur einem Knopf ("plus" | "mic" | "none"): Sie gelten als Vorgabe, bis der Schalter eines Knopfs gesetzt ist
export const WIDGET_KINDS = ["search", "mic", "plus"];
const WG_KEY = { agenda: "wgAgenda", list: "wgTasks" }, wgKey = (widget, kind) => WG_KEY[widget] + kind[0].toUpperCase() + kind.slice(1);
const wgDef = (widget, kind) => { const was = getSetting(WG_KEY[widget], widget === "list" ? "mic" : "plus"); return was === kind || (widget === "agenda" && kind === "search" && was !== "none"); };
const wgOn = widget => WIDGET_KINDS.filter(k => getSetting(wgKey(widget, k), wgDef(widget, k)));
export const widgetButtons = () => ({ agenda: wgOn("agenda"), list: wgOn("list") });
export const toggleWidgetButton = (widget, kind) => setSetting(wgKey(widget, kind), !wgOn(widget).includes(kind)); // Tipp in den Einstellungen
export const WIDGET_LISTS = 10; // so viele Punkte passen gut tippbar in eine Zeile, weitere Listen zeigt nur die App
export const WIDGET_DAYS = 7; // so lange stimmt das Widget auch ohne Abgleich
const eventUrl = (e, day) => `hiutu://event?tab=plan&day=${day}&start=${encodeURIComponent(e.start || "")}&title=${encodeURIComponent(e.title)}`, taskUrl = (id, occ, tab = "") => `hiutu://task?${tab}id=${encodeURIComponent(id)}&occ=${occ}`; // openTaskUrl in notify.js
// Zeilen eines Tages wie in der Agenda: all = ganztägig, ev = Termin (s/e in ms: Vergangenes blasst das Widget selbst ab), task = Task mit Uhrzeit, loose = Task ohne Uhrzeit (unter dem Strich)
export function widgetRows(day) {
  const iso = isoDay(day), at = m => { const d = new Date(day); d.setHours(0, m, 0, 0); return d.getTime(); };
  const all = eventsForWeek(mondayOf(day)).filter(e => sameDay(e.day, day) && !e.hideInWeek);
  const items = all.filter(e => !e.allDay && e.start).map(e => ({ e, s: mins(e.start), t: mins(e.reminder ? e.start : e.end), task: !!e.reminder }));
  items.sort((a, b) => a.s - b.s || a.task - b.task || b.t - a.t);
  const parent = nestParents(items), depth = items.map((_, i) => { let d = 0, p = parent[i]; while (p >= 0) { d++; p = parent[p]; } return d; });
  let last = null;
  return [
    ...all.filter(e => e.allDay).map(e => ({ k: "all", title: [longPart(e), shortTitle(e)].filter(Boolean).join(" "), cal: e.calendar, url: eventUrl(e, iso) })),
    ...items.map(({ e, s, t, task }, i) => {
      if (task) {
        const inside = items.flatMap((o, j) => !o.task && o.s <= s && s < o.t ? [depth[j] + 1] : []);
        return { k: "task", time: e.start, title: e.title, imp: !!e.task?.important, id: e.task?.id || "", occ: e.occ || iso, depth: Math.max(0, ...inside), url: e.task ? taskUrl(e.task.id, e.occ || iso) : eventUrl(e, iso) };
      }
      const gap = last != null && s - last >= 30 ? T("{0} frei", agendaDur(s - last)) : "";
      last = Math.max(last ?? 0, t);
      return { k: "ev", time: e.start, dur: agendaDurShort(t - s), title: shortTitle(e), cal: e.calendar, s: at(s), e: at(t), gap, depth: depth[i], plan: e.status === "planned", url: eventUrl(e, iso) };
    }),
    ...TASKS.filter(t => dueOnDay(t, day)).map(t => ({ k: "loose", title: t.title, imp: !!t.important, id: t.id, occ: iso, url: taskUrl(t.id, iso) }))
  ];
}
// Tasks-Widget: alle Listen (Wichtig zuerst) und die offenen Tasks in der Reihenfolge der App; welche in „Wichtig“ stehen, sagt der Stern. occ = Fälligkeit ("" = ohne Datum), rep: bleibt nach dem Abhaken stehen
export const widgetLists = hex => [{ n: META_LIST, t: T(META_LIST), c: hex("var(--star, var(--today))") }, ...TASK_LISTS.map(n => ({ n, t: listName(n), c: hex(TASK_COLORS[n] || "#8d93a3") }))].slice(0, WIDGET_LISTS);
export const widgetTasks = () => TASKS.filter(t => !t.done && !listHidden(t)).sort(byOrder).map(t => ({ id: t.id, title: t.title, l: listOf(t), imp: !!t.important, occ: t.due || "", rep: !!t.repeat, url: taskUrl(t.id, t.due || "", "tab=plan&") }));
// Farben des gewählten Designs als #aarrggbb (Android versteht weder Variablen noch color-mix)
function palette(cals, out0) {
  const probe = document.body.appendChild(Object.assign(document.createElement("i"), { hidden: true })), cx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const hex = v => {
    probe.style.color = ""; probe.style.color = v;
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = getComputedStyle(probe).color; cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
    return "#" + [a, r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
  };
  const out = { bg: hex("var(--bg)"), fg: hex("var(--fg)"), muted: hex("var(--muted)"), line: hex("var(--line)"), live: hex("var(--today)"), accent: hex("var(--seg-active)"), fab: hex("var(--ds-fab-bg, var(--seg-active))"), fabFg: hex("var(--ds-fab-fg, #fff)"), sheet: hex("var(--sheet)"), soft: hex("var(--today-soft)"), starOff: hex("var(--ink-faint)"), ink: hex("var(--ink)"),
    task: hex("var(--ds-task-bg, var(--cal-tasks))"), taskFg: hex("var(--ds-task-fg)"), ring: hex("var(--ds-task-check, var(--ds-task-fg))"),
    imp: hex("var(--ds-task-imp-bg, var(--ds-task-bg, var(--cal-tasks)))"), impFg: hex("var(--ds-task-imp-fg, var(--ds-task-fg))"), impRing: hex("var(--ds-task-imp-check, var(--ds-task-fg))"), cals: {} };
  for (const cal of cals) {
    probe.dataset.cal = cal; probe.style.setProperty("--c", CAL_COLORS[cal] || "#d9dde6"); // eigene Kalender: Farbe nur hier, die eingebauten setzt design.css
    out.cals[cal] = { c: hex("var(--c)"), f: hex("var(--cfg, var(--fg))"), dot: hex("var(--cdot, var(--c))") };
  }
  out0.lists = widgetLists(hex);
  probe.remove();
  return out;
}
export function widgetData(now = new Date(), days = WIDGET_DAYS) {
  const list = Array.from({ length: days }, (_, i) => { const d = addDays(startOfDay(now), i); return { d: isoDay(d), title: d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }), rows: widgetRows(d) }; });
  const out = {}, colors = palette(new Set(list.flatMap(x => x.rows.map(r => r.cal).filter(Boolean))), out);
  return { ...out, tasks: widgetTasks(), add: T("Neue Aufgabe"), none: T("Keine Aufgaben."), mic: T("Aufgabe einsprechen"), plus: T("Neue Aufgabe oder neuer Termin"), find: T("Suche"), btn: widgetButtons(), star: T(META_LIST), rtl: RTL, colors, free: T("Der Tag ist frei"), freeSub: T("Keine Termine und keine Tasks."), done: T("Erledigt"), undo: T("Rückgängig"), days: list };
}
