// Benachrichtigungen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { ALLDAY_CAL, CAL_COLORS } from "cals";
import {
  addDays,
  closeLayers,
  layerCount,
  eventLink,
  eventsForWeek,
  isoDay,
  isVideoUrl,
  leads,
  locKind,
  locPhone,
  mins,
  mondayOf,
  parseDay,
  safeUrl,
  saveExtra,
  saveTasks,
  startOfDay,
  TASKS,
  longEnd,
  longPart,
  longText,
  leadBase
} from "core";
import { openDetail, taskEvent } from "detail";
import { blank, blankFor, dirty, focusTitle, newDaySheet, newTaskSheet, openTaskSheet } from "sheet";
import { widgetData } from "widget";
import { fmtLead, shortAddr } from "sheet";
import { DATA_V } from "store";
import { onActions } from "db";
import { $view, tabs } from "dom";
import { goTo, show, showList } from "shell";
import { applyTaskAction } from "tasks";
import { dueOnDay } from "agenda";
import { getSetting } from "store";
import { openLink } from "applinks";
import { openSearch } from "search";
import { classesOn, classFor, classLink, feedActive, feedStatus, loadClasses, onClasses, studioId } from "teamup";
import { bookOn } from "tubook";
import { tuKind } from "wod";
import { iconFor, iconPath } from "icons";
import { isPost } from "contacts";
import { dialNumber } from "subtasks";
import { LOCALE, T, tr } from "i18n";
// ---------- Benachrichtigungen ----------
// Hinweis: Ohne Server kommen sie nur, solange die App offen ist. Für Zustellung bei geschlossener App
// braucht es Web Push (Server) oder Google-Kalender-Erinnerungen; sw.js ist dafür schon vorbereitet.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

async function pushNotice(title, body) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(title, { body, tag: title + body });
    new Notification(title, { body });
  } catch {}
}

// Gemeldet wird nur zum Beginn: nicht der Teil nach Mitternacht (cont) und bei mehrtägigen Terminen nicht jeder weitere Tag
const begins = e => !e.cont && !(e.allDay && e.occ && e.occ !== isoDay(e.day));
function checkNotifications() {
  if (LN || !("Notification" in window) || Notification.permission !== "granted") return;
  const now = new Date();
  let fired = [];
  try { fired = JSON.parse(localStorage.getItem("fired") || "[]"); } catch {}
  const weeks = [...new Set([0, 1, 7, 14].map(n => mondayOf(addDays(now, n)).getTime()))]; // bis 10 Tage Vorlauf
  weeks.flatMap(t => eventsForWeek(new Date(t))).filter(begins).forEach(e => leads(e.notify).forEach(n => { // über Mitternacht: nur zum Beginn
    const at = new Date(e.day);
    at.setHours(0, leadBase(e), 0, 0); // Ganztägig: 9:00 Uhr
    const fire = at.getTime() - n * 60000, key = `${e.title}|${isoDay(e.day)}|${e.start}|${n}`;
    if (now.getTime() >= fire && now.getTime() - fire < 5 * 60000 && !fired.includes(key)) {
      fired.push(key);
      pushNotice(e.title, e.long ? longText(e) : e.allDay ? T("Ganztägig") : e.reminder ? T("Erinnerung · {0} Uhr", e.start) : T("{0}–{1} Uhr", e.start, e.night ? e.extra.end : e.end) + (n ? T(" (in {0})", fmtLead(n)) : ""));
    }
  }));
  try { localStorage.setItem("fired", JSON.stringify(fired.slice(-200))); } catch {}
}
setInterval(checkNotifications, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkNotifications(); });

// ---------- Alarme in der Android-Hülle (Phase 4, PLAN.md) ----------
// Die Hülle plant jede Erinnerung der nächsten 30 Tage als exakten Alarm (Plugin LocalNotifications); er kommt auch bei geschlossener App
// und nach einem Neustart (das Plugin setzt die Alarme dann selbst wieder). Neu geplant wird beim Start, nach jeder Änderung und beim Verlassen der App.
const LN = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.LocalNotifications : null;
export const inLead = n => n % 1440 === 0 ? (n === 1440 ? T("morgen") : T("in {0} Tagen", n / 1440)) : n % 60 === 0 ? (n === 60 ? T("in 1 Stunde") : T("in {0} Stunden", n / 60)) : n === 1 ? T("in 1 Minute") : T("in {0} Minuten", n); // ausgeschrieben: in der Meldung ist Platz
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0) % 2147483646 + 1; }; // feste ID je Erinnerung: gleicher Termin, gleiche ID
const mapsUrl = e => e.locLink && safeUrl(e.locLink) ? safeUrl(e.locLink).href : "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(e.loc); // Route zum Ort
// Knöpfe einer Benachrichtigung je nach Termin: Beitreten (Videocall in Link oder Ort), Anrufen (Telefonnummer im Ort), Route (Adresse im Ort); mehrere möglich
const ACTS = { join: T("Beitreten"), call: T("Anrufen"), mail: T("E-Mail"), route: tr({ de: "Route", en: "Directions", he: "ניווט" }) };
const CH = { termine: tr({ de: "Termine", en: "Events", he: "אירועים" }), aufgaben: T("Aufgaben mit Uhrzeit"), teamup: T("Teamup-Anmeldung"), ueberblick: T("Tagesüberblick und Abendrückblick") }; // Namen der Kanäle (IDs bleiben)
const SIGNUP = tr({ de: "Anmelden", en: "Sign up", he: "הרשמה" }); // Teamup-Kurs (nicht die Google-Anmeldung)
export function noticeActs(e) {
  const v = eventLink(e), tel = locPhone(e.loc), out = {};
  if (v && isVideoUrl(v)) out.join = v.href;
  if (tel) out.call = "tel:" + tel;
  else if (e.loc && locKind(e.loc) === "place") out.route = mapsUrl(e);
  const w = (e.task || e.extra)?.who; // Person im Titel (contacts.js): Nummer, E-Mail oder Anschrift, je nach Titel; der eigene Ort des Termins geht vor
  if (w?.k === "tel" && !out.call && dialNumber(w.v)) out.call = "tel:" + dialNumber(w.v);
  if (w?.k === "mail") out.mail = "mailto:" + encodeURIComponent(w.v).replace("%40", "@");
  if (w?.k === "ort" && !out.route && !isPost((e.title || "").replace(w.n, " "))) out.route = mapsUrl({ loc: w.v });
  return out;
}
// Bestätigte Anmeldungen der nächsten Wochen als "Tag|Beginn": Ihre Meldung „Plätze frei“ entfernt TaskAlarms.java, falls sie noch steht
export function signedUp(now = new Date()) {
  const out = [];
  if (studioId()) for (let i = 0, w = mondayOf(now); i < 5; i++, w = addDays(w, 7))
    eventsForWeek(w).forEach(e => { if (e.booked && !e.cont && e.day && e.start && tuKind(e) && e.day.getTime() + 864e5 > now.getTime()) out.push(`${isoDay(e.day)}|${e.start}`); });
  return out;
}
// Eigene Teamup-Termine (Crossfit, Endurance, Yoga) ohne Anmeldung, deren Anmeldung bis t1 öffnen kann: Beginn ab now, höchstens 11 Tage nach t1.
// Kalender, Titelzusatz („Yoga im Werk“) und Status „offen“ spielen keine Rolle: Ob es ein Kurs ist, entscheidet classFor (gleiche Startzeit, gleiche Art)
function tuOpen(now, t1) {
  if (!studioId() || !getSetting("teamupNotify", true)) return []; // Einstellungen › Verbundene Apps › Teamup: Meldung zur Anmeldung abschaltbar
  const all = [], key = e => `${isoDay(e.day)}|${e.start}`;
  for (let w = mondayOf(now); w.getTime() <= t1 + 11 * 864e5; w = addDays(w, 7))
    eventsForWeek(w).forEach(e => { if (!e.cont && e.day && e.start && tuKind(e) && e.day.getTime() + 864e5 > now.getTime() && e.day.getTime() <= t1 + 11 * 864e5) all.push(e); });
  const taken = new Set(all.filter(e => e.booked || e.feed).map(key)); // angemeldet, auch wenn der eigene Termin in einem anderen Kalender liegt
  return all.filter(e => !e.ro && !taken.has(key(e)));
}
// Meldung „Plätze frei“ zum Termin e und Kurs c
function tuItem(e, c, at) {
  const free = Math.max(0, c.max - c.n); // Stand beim letzten Laden der Kurse; max 0 = keine Obergrenze bekannt
  const wd = e.day.toLocaleDateString(LOCALE, { weekday: "short" }).replace(".", ""), dm = tr({ de: `${String(e.day.getDate()).padStart(2, "0")}.${String(e.day.getMonth() + 1).padStart(2, "0")}.`, en: e.day.toLocaleDateString(LOCALE, { day: "numeric", month: "short" }), he: e.day.toLocaleDateString(LOCALE, { day: "numeric", month: "short" }) }); // „Do 31.12.“ wie in Teamup, englisch „Thu 31 Dec“
  return { id: hash(`tu|${c.id}|${isoDay(e.day)}|${e.start}`), at, cal: e.calendar, ch: "teamup", title: c.max ? free > 1 ? T("{0} | {1} Plätze frei", e.title, free) : free ? T("{0} | 1 Platz frei", e.title) : T("{0} | ausgebucht", e.title) : T("{0} | Anmeldung offen", e.title), ic: iconPath(iconFor(e)),
    body: `${wd} ${dm} · ${T("{0} Uhr", e.start)}`, act: "signup", url: classLink(c.id), book: bookOn() ? { id: c.id, kind: tuKind(e) } : undefined, day: isoDay(e.day), start: e.start, name: e.title };
}
// Anmeldung schon offen, bevor der Termin eingetragen (oder auf diese Zeit verschoben) wurde: einmal sofort melden. told (id → Zeitpunkt) merkt sich, was gemeldet oder geplant ist;
// eine Stunde lang bleibt die Meldung im Plan, falls Android sie noch nicht übernommen hat (gezeigt wird sie nur einmal, TaskAlarms.showMissed). Erster Lauf (told null): nur merken, sonst käme alles schon Offene auf einmal
export function tuLate(now, told, sure = feedActive() ? !!feedStatus()?.ok : null) { // sure: Stand der Anmeldungen bekannt; null = keine Teamup-Adresse, dann zählt nur „offen“
  const t0 = now.getTime(), next = { ...told }, items = [], open = tuOpen(now, t0 + 30 * 864e5);
  if (!told && (sure === false || open.some(e => !classesOn(e.day, tuKind(e))))) return { items, told: null }; // erster Lauf erst, wenn Kurse und Anmeldungen geladen sind
  for (const e of open) {
    const c = classFor(e.day, e.start, tuKind(e));
    if (!c?.opens || c.start <= t0 || (c.closes && c.closes <= t0)) continue;
    const x = tuItem(e, c, c.opens);
    if (c.opens > t0) { next[x.id] = c.opens; continue; } // regulär geplant
    if (!(sure ?? e.status === "planned")) continue;
    next[x.id] ??= told ? t0 : c.opens;
    if (next[x.id] > t0 - 36e5 && !items.some(y => y.id === x.id)) items.push({ ...x, at: next[x.id] });
  }
  for (const id in next) if (next[id] < t0 - 60 * 864e5) delete next[id];
  return { items, told: next };
}
// Ende eines Termins (ms): mit Uhrzeit das Ende (über Mitternacht am Folgetag), ganztägig Mitternacht danach
export function eventEnd(e) {
  if (e.long) { const z = longEnd(e); z.setHours(0, mins(e.extra.end), 0, 0); return z.getTime(); }
  const d = new Date(e.day), to = e.allDay ? "" : e.night ? e.extra?.end : e.end, en = to ? mins(to) : 1440; // über Mitternacht: e.end ist das Tagesende, das echte Ende steht in extra
  d.setHours(0, !to || en > mins(e.start) ? en : en + 1440, 0, 0);
  return d.getTime();
}
// Einstellungen › Benachrichtigungen: Terminmeldungen verschwinden zum Ende (evHide an, Standard); Ausnahmen (evKeepX, Titel ohne Groß/klein) machen es umgekehrt
export const keepTitles = () => getSetting("evKeepX", []);
export const keepsAfterEnd = title => getSetting("evHide", true) === keepTitles().some(x => x.toLowerCase() === (title || "").trim().toLowerCase());
// Alle Erinnerungen ab now für days Tage, nach Zeit sortiert, höchstens max (Android erlaubt einer App etwa 500 Alarme).
// Ohne geöffnete App plant niemand nach: darum weit voraus, und am Ende des geplanten Zeitraums eine Meldung „Hiutu öffnen“ (refresh)
export const PLAN_DAYS = 180, PLAN_MAX = 400;
export function alarmPlan(now = new Date(), days = PLAN_DAYS, max = PLAN_MAX) {
  const t0 = now.getTime(), t1 = t0 + days * 864e5, out = [];
  for (let w = mondayOf(now); w.getTime() <= t1 + 11 * 864e5; w = addDays(w, 7)) // Vorlauf bis 10 Tage: Termine bis 11 Tage nach dem Fenster
    eventsForWeek(w).filter(begins).forEach(e => leads(e.notify).forEach(n => { // über Mitternacht: nur zum Beginn, nicht zum Teil ab 00:00
      const day = isoDay(e.day), start = new Date(e.day);
      start.setHours(0, leadBase(e), 0, 0); // ganztägig: 9:00 Uhr
      const at = start.getTime() - n * 60000;
      if (at <= t0 || at > t1) return;
      const acts = noticeActs(e), place = acts.route && e.loc ? shortAddr(e.loc) : ""; // Ort im Text: nur eine Adresse; Telefonnummer und Link stecken in den Knöpfen
      out.push({
        id: hash(`${e.task ? e.task.id + "|" : ""}${e.title}|${day}|${e.start}|${n}`), at, cal: e.calendar, ch: e.reminder ? "aufgaben" : "termine", // Task-ID in der ID: zwei gleichnamige Tasks zur selben Zeit bekommen je eine Meldung
        title: e.reminder || !n || (e.allDay && !e.long && n % 1440) ? e.title : `${e.title} ${inLead(n)}`, // ganztägig: „Um 10 Uhr“ (−60) ohne Zusatz
        body: e.reminder ? "" : e.allDay && !e.long ? T("Ganztägig") : [e.long ? longText(e) : T("{0}–{1} Uhr", e.start, e.night ? e.extra.end : e.end), place].filter(Boolean).join(" · "),
        act: Object.keys(acts).join("-"), urls: acts, url: Object.values(acts)[0] || "", day, start: e.start, name: e.title,
        task: e.task?.id || "", occ: e.occ || day, move: !!e.task && !e.task.repeat, // Task mit Uhrzeit: eigene Alarme mit Knöpfen (TaskAlarms.java)
        imp: !!e.task?.important, ic: iconPath(iconFor(e)), // ic: eigenes Symbol im Kreis (Icon des Termins bzw. Tasks), [Breite, Höhe, Pfad]
        end: e.reminder || keepsAfterEnd(e.title) ? 0 : eventEnd(e) // ab hier entfernt Android die Meldung (0 = bleibt)
      });
    }));
  // Teamup: Anmeldung öffnet (registrations_open_at) für eigene Crossfit-/Endurance-/Yoga-Termine ohne Anmeldung mit passendem Kurs; Knopf „Anmelden“ zum Kurs
  for (const e of tuOpen(now, Math.min(t1, t0 + 30 * 864e5))) { // Kurse lädt die App nur für die nächsten Wochen
    const c = classFor(e.day, e.start, tuKind(e));
    if (!(c?.opens > t0 && c.opens <= t1)) continue;
    const x = tuItem(e, c, c.opens);
    if (!out.some(y => y.id === x.id)) out.push(x); // derselbe Kurs in zwei Kalendern: eine Meldung
  }
  const list = out.sort((a, b) => a.at - b.at).slice(0, max - 1);
  const until = list.length === max - 1 ? list.at(-1).at : t1; // so weit reicht der Plan
  const at = until - 864e5;
  if (at > t0) list.push({ id: hash("hiutu-refresh"), at, cal: "", ch: "termine", title: T("Hiutu kurz öffnen"),
    body: T("Erinnerungen sind bis {0} geplant. Einmal öffnen, dann plant Hiutu weiter.", new Date(until).toLocaleDateString(LOCALE, tr({ de: { day: "numeric", month: "numeric" }, en: { day: "numeric", month: "short" }, he: { day: "numeric", month: "short" } }))), act: "", url: "", day: "", start: "", name: "" });
  return list;
}
// ---------- Tagesüberblick morgens und Abendrückblick (Einstellungen › Benachrichtigungen, beide standardmäßig an) ----------
// Inhalt wird beim Planen festgehalten (die App plant nach jeder Änderung neu). Morgens: Termine und Tasks des Tages. Abends: nur, wenn Tasks des Tages offen sind; „Morgen erledigen“ nur bei ausgeschaltetem Nachziehen (move), sonst rücken sie um Mitternacht von selbst nach (rolloverTasks).
// Gezeigt werden sie von TaskAlarms.java (Kanal „ueberblick“, leise); kind: "day" | "eve"
export const DIGEST_DAYS = 30;
const hm = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
// Zeilen für das Layout in TaskAlarms.java (sketch.html, Meldung 3/4): bd = Geburtstag, ev = Termin (Zeit, Balken in Kalenderfarbe, Titel), task = Kreis und Titel
export function dayDigest(d) {
  const iso = isoDay(d), evs = eventsForWeek(mondayOf(d)).filter(e => isoDay(e.day) === iso && !e.hideInWeek);
  const items = evs.filter(e => !e.reminder).sort((a, b) => !!b.allDay - !!a.allDay || (a.start || "").localeCompare(b.start || ""))
    .map(e => e.allDay ? { k: e.calendar === ALLDAY_CAL ? "bd" : "ev", time: "", title: e.title, color: calHex(e.calendar) || "", line: `${longPart(e) || T("Ganztägig")} · ${e.title}` }
      : { k: "ev", time: e.start, title: e.title, color: calHex(e.calendar) || "", line: `${e.start} ${e.title}` });
  const timed = evs.filter(e => e.reminder).sort((a, b) => a.start.localeCompare(b.start)).map(e => ({ k: "task", title: e.title, time: e.start, imp: !!e.task?.important, id: e.task?.id || "", occ: iso, line: `${e.start} ○ ${e.title}`, task: e.task }));
  const loose = TASKS.filter(t => dueOnDay(t, d)).map(t => ({ k: "task", title: t.title, time: "", imp: !!t.important, id: t.id, occ: iso, line: `○ ${t.title}`, task: t }));
  return { events: items, tasks: [...timed, ...loose].sort((a, b) => b.imp - a.imp) }; // wichtige zuerst, sonst nach Uhrzeit, ohne Uhrzeit zuletzt
}
const rowsOf = list => list.map(({ k, time = "", title, color = "", imp = false, id = "", occ = "" }) => ({ k, time: k === "task" ? "" : time, title, color, imp, id, occ })); // Tasks ohne Uhrzeit dahinter; id/occ: Kreis hakt ab (TaskActionReceiver)
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const nEv = n => tr({ de: count(n, "Termin", "Termine"), en: count(n, "event", "events"), he: count(n, "אירוע", "אירועים") }), nTask = n => tr({ de: count(n, "Task", "Tasks"), en: count(n, "task", "tasks"), he: count(n, "משימה", "משימות") });
// Texte für TaskAlarms.java (Knöpfe, Zählzeilen, Sammelmeldung, Kanäle): mit jeder Planung übergeben wie die Farben; {0} = Zahl
const nativeTexts = () => ({
  done: tr({ de: "Erledigt", en: "Done", he: "בוצע" }), move: tr({ de: "Verschieben", en: "Postpone", he: "דחייה" }), tomorrow: tr({ de: "Morgen erledigen", en: "Do tomorrow", he: "לעשות מחר" }),
  route: ACTS.route, call: ACTS.call, mail: ACTS.mail, join: ACTS.join, signup: SIGNUP, book: SIGNUP, inapp: T("In Teamup anmelden"), look: T("In Teamup nachsehen"), bookBusy: T("Meldet dich bei Teamup an …"), bookUnclear: T("Anmeldung unklar"), bookUnclearText: T("Unklar, ob die Anmeldung geklappt hat."),
  more: T("+ {0} weitere"), sum: T("{0} Meldungen"), ev1: nEv(1), evN: nEv(2).replace("2", "{0}"), task1: nTask(1), taskN: nTask(2).replace("2", "{0}"),
  chEvents: CH.termine, chTasks: CH.aufgaben, chTeamup: CH.teamup, chDigest: CH.ueberblick
});
export function digestPlan(now = new Date(), days = DIGEST_DAYS) {
  const on = { day: getSetting("digestDay", true), eve: getSetting("digestEve", true) }, at = { day: getSetting("digestDayAt", 480), eve: getSetting("digestEveAt", 1260) };
  const out = [];
  if (!on.day && !on.eve) return out;
  for (let i = 0; i < days; i++) {
    const d = addDays(startOfDay(now), i), iso = isoDay(d), g = dayDigest(d);
    for (const kind of ["day", "eve"]) {
      if (!on[kind]) continue;
      const t = new Date(d); t.setHours(0, at[kind], 0, 0);
      if (t.getTime() <= now.getTime()) continue;
      if (kind === "day" && (g.events.length || g.tasks.length)) out.push({ id: hash(`digest|day|${iso}`), at: t.getTime(), kind, occ: iso, task: "", title: T("Tagesüberblick"),
        body: [g.events.length && nEv(g.events.length), g.tasks.length && nTask(g.tasks.length)].filter(Boolean).join(" · "),
        lines: [...g.events, ...g.tasks].map(x => x.line), rows: [...rowsOf(g.events), ...(g.events.length && g.tasks.length ? [{ k: "hr" }] : []), ...rowsOf(g.tasks)] });
      const open = g.tasks.filter(x => x.task); // Abends: nur echte Tasks (Erinnerungen ohne Task lassen sich nicht verschieben)
      if (kind === "eve" && open.length) out.push({ id: hash(`digest|eve|${iso}`), at: t.getTime(), kind, occ: iso, task: "", move: !getSetting("rollover", true), title: T("Offen von heute"),
        body: nTask(open.length), lines: open.map(x => x.line), rows: rowsOf(open) });
    }
  }
  return out;
}
// Aufträge ausführen; jeder nur einmal (er kommt auf dem Handy doppelt an: Firestore und Warteschlange), gemerkt an seiner uid
const ACT_DONE = "task-actions-done";
export function takeActions(list) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(ACT_DONE) || "[]"); } catch {}
  let changed = false;
  for (const a of [...list].sort((x, y) => (x.t || 0) - (y.t || 0))) {
    if (!a?.uid || seen.includes(a.uid)) continue;
    seen.push(a.uid);
    if (applyTaskAction(a)) changed = true;
  }
  try { localStorage.setItem(ACT_DONE, JSON.stringify(seen.slice(-300))); } catch {}
  if (changed) { saveTasks(); saveExtra(); if ($view.isConnected) show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); }
  return changed;
}
onActions(a => takeActions([a]));
const calHex = cal => { const v = getComputedStyle(document.documentElement).getPropertyValue(`--caldot-${cal.toLowerCase()}`).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : CAL_COLORS[cal]; };
// Kreis der Task-Meldungen wie die Tasks in der App: wichtige Rosé-Rot, übrige grau (dunkler als --ds-task-imp-bg/--ds-task-bg, sonst dunkelt Android sie selbst ab)
// Farben der Meldungen, nur hier: Rosé (wichtige Tasks, Tagesüberblick), Schwarz (Sammelmeldung), Ring wichtiger Tasks im Überblick, Nachtblau (Abendrückblick), Grau (Tasks).
// TaskAlarms.java bekommt sie mit jeder Planung (schedule, colors). Dunkel genug halten: Android dunkelt Kreisfarben mit weniger als 4,5:1 Kontrast zu Weiß ab
export const NOTIF_HEX = { rose: "#c2405a", roseRing: "#e96f86", night: "#2c3e78", group: "#1f232b", grey: "#6b7487" };
export const TASK_HEX = { imp: NOTIF_HEX.rose, norm: NOTIF_HEX.grey };
// Eintrag für TaskAlarms.java (alle Meldungen der Hülle laufen dort, mit eigenen Knöpfen): Task bzw. Termin, Teamup, „Hiutu kurz öffnen“
export function nativeItem(a, hex = calHex) {
  if (a.task) return { id: a.id, at: a.at, title: a.title, body: a.body, color: a.imp ? TASK_HEX.imp : TASK_HEX.norm, task: a.task, occ: a.occ, move: a.move, ic: a.ic, acts: a.act ? Object.entries(a.urls).map(([k, url]) => ({ k, url })) : undefined };
  const acts = a.act === "signup" ? [{ k: a.book ? "book" : "signup", url: a.url }] : Object.entries(a.urls || {}).map(([k, url]) => ({ k, url })); // Reihenfolge wie noticeActs: Beitreten, dann Anrufen bzw. Route
  return { id: a.id, at: a.at, title: a.title, body: a.body, color: (a.cal && hex(a.cal)) || "#e2506a", ic: a.ic || null, ch: a.ch, acts, day: a.day, start: a.start, name: a.name, end: a.end || 0, ...(a.book && { book: a.book }) }; // book: „Anmelden“ bucht, ohne die App zu öffnen (BookJob.java)
}
const TA = LN ? window.Capacitor.Plugins?.TaskAlarms : null; // eigenes Plugin: Tasks mit Uhrzeit, „Erledigt“/„Verschieben“ ohne die App zu öffnen
const TU_TOLD = "teamup-told"; // nur auf diesem Gerät
let planned = "", planV = -1, planning = false;
const HIDDEN = !!window.HiutuBg; // unsichtbar im Hintergrund geladen (SyncJob.java): dort plant nur background.js, nach dem Abgleich
export async function planAlarms(synced = false) { // liefert die Anzahl der geplanten Meldungen
  if (!LN || planning || (HIDDEN && !synced)) return;
  planning = true;
  if (TA) try { TA.widget(widgetData())?.catch?.(() => {}); } catch (err) { console.warn("Widget", err); } // Widgets (AgendaWidget.java, ListWidget.java): unabhängig von der Erlaubnis für Meldungen
  try {
    planV = DATA_V;
    const tu = tuOpen(new Date(), Date.now() + 30 * 864e5).map(e => e.day); // wie in alarmPlan
    const cl = tu.length ? loadClasses(tu) : null; if (synced) await cl; // Kurse dieser Tage (Anmeldezeit, Belegung); sind sie neu, plant onClasses noch einmal
    let told = null; try { told = JSON.parse(localStorage.getItem(TU_TOLD)); } catch {}
    const late = tuLate(new Date(), told);
    const list = [...late.items, ...alarmPlan()], dg = TA ? digestPlan() : [], signed = signedUp(), sig = JSON.stringify([signed, ...list, ...dg].map(a => typeof a !== "object" || Array.isArray(a) ? a : [a.id, a.at, a.title, a.body, a.act, a.urls, a.rows, a.move, a.imp, a.ic?.[2], a.book?.id]));
    const keepTold = () => { if (late.told) try { localStorage.setItem(TU_TOLD, JSON.stringify(late.told)); } catch {} };
    if (sig === planned) { keepTold(); return list.length + dg.length; }
    let p = (await LN.checkPermissions()).display;
    if (p.startsWith("prompt")) p = (await LN.requestPermissions()).display;
    if (p !== "granted") return;
    const rest = TA ? [] : list; // mit TaskAlarms läuft alles dort (eigene Knöpfe); das Plugin nur, falls es fehlt
    const old = (await LN.getPending()).notifications; // früher vom Plugin geplante Termine zuerst weg: sonst käme jede Meldung doppelt, und zusammen mit den neuen läge die App über Androids Grenze von 500 Alarmen
    if (old.length) await LN.cancel({ notifications: old.map(o => ({ id: o.id })) });
    if (TA) await TA.schedule({ signed, colors: NOTIF_HEX, texts: nativeTexts(), items: [...list.map(a => nativeItem(a)),
      ...dg.map(a => ({ ...a, color: a.kind === "day" ? NOTIF_HEX.rose : NOTIF_HEX.night }))] }); // Kreis des kleinen Symbols: morgens Rot wie wichtige Tasks in der Meldung (TaskAlarms), abends Nachtblau; zu helle Töne dunkelt Android ab, abends Nachtblau (sketch.html › Icons)
    if (rest.length) await LN.schedule({ notifications: rest.map(a => ({
      id: a.id, title: a.title, body: a.body, channelId: a.ch, schedule: { at: new Date(a.at), allowWhileIdle: true },
      iconColor: calHex(a.cal), actionTypeId: a.act || undefined, extra: { day: a.day, start: a.start, title: a.name, url: a.url, urls: a.urls || {} }
    })) });
    planned = sig; keepTold();
    return list.length + dg.length;
  } catch (err) { console.warn("Alarme", err); }
  finally { planning = false; }
}
export let launched = null; // Kaltstart über eine Adresse (Widget, Meldung): true, wenn sie die erste Ansicht schon gezeichnet hat (start.js wartet darauf, sonst erschiene kurz die Startseite)
if (LN) {
  // Eigene Kanäle mit hoher Wichtigkeit: Ton, Vibration und Aufpoppen (der Standard-Kanal des Plugins vibriert nicht). Android übernimmt Einstellungen eines Kanals nur beim ersten Anlegen;
  // danach gehören sie dem Nutzer (Systemeinstellungen > Apps > Hiutu > Benachrichtigungen). Für neue Vorgaben also eine neue Kanal-ID.
  // Namen folgen der Sprache: createChannel mit gleicher ID ändert nur den Namen, nicht die Einstellungen des Nutzers
  ["termine", "aufgaben", "teamup"].map(id => [id, CH[id]]).forEach(([id, name]) => LN.createChannel({ id, name, importance: 4, vibration: true, visibility: 1 }).catch(() => {}));
  LN.createChannel({ id: "ueberblick", name: CH.ueberblick, importance: 2, vibration: false, visibility: 1 }).catch(() => {}); // leise: ohne Ton und Pop-up
  const combos = [[]]; Object.keys(ACTS).forEach(k => combos.slice().forEach(c => combos.push([...c, k]))); // jede Kombination der Knöpfe als eigener Typ ("join-route" …)
  LN.registerActionTypes({ types: [...combos.filter(c => c.length).map(c => ({ id: c.join("-"), actions: c.map(k => ({ id: k, title: ACTS[k] })) })), { id: "signup", actions: [{ id: "signup", title: SIGNUP }] }] }).catch(() => {});
  // Antippen öffnet den Termin, „Route“ und „Beitreten“ den Ort bzw. den Videocall, „Anmelden“ den Kurs in der Teamup-App
  LN.addListener("localNotificationActionPerformed", ({ actionId, notification: { extra: x = {} } }) => {
    if (actionId === "signup" && x.url) { setTimeout(() => openLink(x.url), 300); return; }
    if (actionId in ACTS && (x.urls?.[actionId] || x.url)) { location.href = x.urls?.[actionId] || x.url; return; }
    if (!x.day) return;
    const e = eventsForWeek(mondayOf(parseDay(x.day))).find(e => isoDay(e.day) === x.day && e.start === x.start && e.title === x.title);
    if (e) setTimeout(() => openDetail(e), 300);
  });
  setTimeout(planAlarms, 1500);
  // Antippen einer Task-Benachrichtigung (TaskAlarms.java): hiutu://task?id=…&occ=… öffnet die Details dieses Tasks an dem Tag
  let placed = false, swap = false; // swap: In der App war noch ein Fenster offen, das neue tritt sofort an seine Stelle
  const detail = e => { swap ? openDetail(e, true) : setTimeout(() => openDetail(e), 300); };
  const openTaskUrl = url => {
    const at = /^hiutu:\/\/(agenda|tasks)(?:\?list=(.*)|\?day=.*)?$/.exec(url || ""); // Tagesüberblick, Abendrückblick, leere Fläche im Agenda-Widget: Agenda; leere Fläche im Tasks-Widget: Tasks, Listenname dort: Tasks mit dieser Liste aufgeklappt
    if (at) { placed = true; at[2] ? showList(decodeURIComponent(at[2])) : goTo(at[1] === "tasks" ? "future" : "today"); return; } // sofort, ohne die alte Ansicht erst zu zeigen
    const nw = /^hiutu:\/\/new(?:\?list=(.*))?$/.exec(url || ""); // Plus im Widget: App mit Eingabefenster, im Tasks-Widget für die dort gezeigte Liste
    if (nw) {
      if (dirty()) return; // Eingabe noch nicht gespeichert: Fenster bleibt, wie es war
      const l = nw[1] == null ? null : decodeURIComponent(nw[1]), keys = () => setTimeout(() => TA?.keyboard?.(), 450); // ohne Tipp in die Seite öffnet Android die Tastatur nicht von selbst
      if (blankFor(l)) { focusTitle(); keys(); return; } // dasselbe leere Fenster steht schon da
      closeLayers();
      const open = () => { if (l == null) { goTo("today"); newDaySheet(new Date(), swap); } else { showList(l); newTaskSheet(l, swap); } keys(); };
      if (swap) open(); else setTimeout(open, 300); // swap: im selben Schritt, sonst wäre dazwischen kurz kein Fenster da
      return;
    }
    if (/^hiutu:\/\/search/.test(url || "")) { // Lupe im Widget: Suche über der Agenda (im Tasks-Widget über den Tasks), mit Tastatur
      placed = true; goTo(/tab=tasks/.test(url) ? "future" : "today"); openSearch();
      setTimeout(() => TA?.keyboard?.(), 450); // ohne Tipp in die Seite öffnet Android die Tastatur nicht von selbst
      return;
    }
    const lk = /^hiutu:\/\/link\?url=(.*)$/.exec(url || ""); // Teamup „Anmelden“: über applinks (sendet den Deep Link erneut)
    if (lk) { setTimeout(() => openLink(decodeURIComponent(lk[1])), 300); return; }
    const ev = /^hiutu:\/\/event\?(tab=plan&)?day=(\d{4}-\d{2}-\d{2})&start=([^&]*)&title=(.*)$/.exec(url || ""); // Termin-Meldung antippen: Details; Termin im Agenda-Widget: Details über dem Plan
    if (ev) {
      const [day, start, title] = ev.slice(2).map(decodeURIComponent), e = eventsForWeek(mondayOf(parseDay(day))).find(e => isoDay(e.day) === day && (e.start || "") === start && e.title === title);
      if (ev[1]) { placed = true; goTo("week", parseDay(day)); }
      if (e) detail(e);
      return;
    }
    const m = /^hiutu:\/\/task\?(tab=plan&)?id=([^&]*)&occ=(\d{4}-\d{2}-\d{2}|$)/.exec(url || ""); // tab=plan: aus dem Tasks-Widget, Details über dem Plan (occ leer: Task ohne Datum)
    if (!m) return;
    const id = decodeURIComponent(m[2]), e = m[3] && eventsForWeek(mondayOf(parseDay(m[3]))).find(e => e.task?.id === id && e.occ === m[3]);
    const t = !e && TASKS.find(t => t.id === id && !t.done); // Task ohne Uhrzeit (Widget): wie ein Tipp in der Agenda
    if (m[1]) { placed = true; goTo("week", m[3] ? parseDay(m[3]) : new Date()); }
    if (e || t && m[1]) detail(e || taskEvent(t));
    else if (t) setTimeout(() => openTaskSheet(t), 300);
  };
  const APP = window.Capacitor.Plugins?.App;
  document.addEventListener("visibilitychange", () => { if (document.hidden) TA?.layer?.({ open: layerCount() > 0, keep: dirty() || blank() }); }); // MainActivity.onNewIntent
  // Beim Kaltstart kommt dieselbe Adresse über beide Wege, und getLaunchUrl liefert sie nach jedem Neuladen der Seite wieder: je Tipp nur einmal ausführen
  let lastUrl = "", lastAt = 0;
  const openOnce = url => { if (!url || (url === lastUrl && Date.now() - lastAt < 3000)) return; lastUrl = url; lastAt = Date.now(); if (/^hiutu:\/\/(task|event|agenda|new|search)/.test(url)) { swap = layerCount() > 0; if (!/^hiutu:\/\/new/.test(url)) closeLayers(); } openTaskUrl(url); setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => TA?.layer?.({ open: false }))), 0); }; // sonst läge das neue Fenster über dem noch offenen
  APP?.addListener?.("appUrlOpen", ({ url }) => { sessionStorage.setItem("launch-url-done", "1"); openOnce(url); });
  if (!sessionStorage.getItem("launch-url-done") && APP?.getLaunchUrl) launched = Promise.race([APP.getLaunchUrl().then(r => { sessionStorage.setItem("launch-url-done", "1"); openOnce(r?.url); }).catch(() => {}), new Promise(r => setTimeout(r, 500))]).then(() => placed);
  // Aufträge aus den Knöpfen: von Firestore (jedes Gerät mit offener App) und aus der Warteschlange des Handys (auch ohne Anmeldung oder Netz)
  if (TA) { const take = () => TA.takeQueue().then(r => takeActions(r.actions || [])).catch(() => {}); setTimeout(take, 1200); document.addEventListener("visibilitychange", () => { if (!document.hidden) take(); }); }
  let tuT = 0; onClasses(() => { clearTimeout(tuT); tuT = setTimeout(planAlarms, 500); }); // Kurse neu geladen: Anmeldezeiten können sich geändert haben
  setInterval(() => { if (DATA_V !== planV || new Date().getMinutes() === 0) planAlarms(); }, 20000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) planAlarms(); });
}
