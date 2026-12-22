// Benachrichtigungen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { CAL_COLORS } from "cals";
import {
  addDays,
  eventsForWeek,
  isoDay,
  isVideoUrl,
  leads,
  mins,
  mondayOf,
  parseDay,
  safeUrl
} from "core";
import { openDetail } from "detail";
import { fmtLead, shortAddr } from "sheet";
import { DATA_V } from "store";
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

function checkNotifications() {
  if (LN || !("Notification" in window) || Notification.permission !== "granted") return;
  const now = new Date();
  let fired = [];
  try { fired = JSON.parse(localStorage.getItem("fired") || "[]"); } catch {}
  const weeks = [...new Set([0, 1, 7, 14].map(n => mondayOf(addDays(now, n)).getTime()))]; // bis 10 Tage Vorlauf
  weeks.flatMap(t => eventsForWeek(new Date(t))).forEach(e => leads(e.notify).forEach(n => {
    const at = new Date(e.day);
    at.setHours(0, e.allDay ? 9 * 60 : mins(e.start), 0, 0); // Ganztägig: 9:00 Uhr
    const fire = at.getTime() - n * 60000, key = `${e.title}|${isoDay(e.day)}|${e.start}|${n}`;
    if (now.getTime() >= fire && now.getTime() - fire < 5 * 60000 && !fired.includes(key)) {
      fired.push(key);
      pushNotice(e.title, e.allDay ? "Ganztägig" : e.reminder ? `Erinnerung · ${e.start}` : `${e.start}–${e.end}${n ? ` (in ${fmtLead(n)})` : ""}`);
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
const inLead = n => n % 1440 === 0 ? (n === 1440 ? "morgen" : `in ${n / 1440} Tagen`) : n % 60 === 0 ? `in ${n / 60} Std` : `in ${n} Min`;
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0) % 2147483646 + 1; }; // feste ID je Erinnerung: gleicher Termin, gleiche ID
const mapsUrl = e => e.locLink && safeUrl(e.locLink) ? safeUrl(e.locLink).href : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(e.loc);
// Alle Erinnerungen ab now für days Tage, nach Zeit sortiert, höchstens max (Android erlaubt einer App etwa 500 Alarme)
export function alarmPlan(now = new Date(), days = 30, max = 300) {
  const t0 = now.getTime(), t1 = t0 + days * 864e5, out = [];
  for (let w = mondayOf(now); w.getTime() <= t1 + 11 * 864e5; w = addDays(w, 7)) // Vorlauf bis 10 Tage: Termine bis 11 Tage nach dem Fenster
    eventsForWeek(w).forEach(e => leads(e.notify).forEach(n => {
      const day = isoDay(e.day), start = new Date(e.day);
      start.setHours(0, e.allDay ? 9 * 60 : mins(e.start), 0, 0); // ganztägig: 9:00 Uhr
      const at = start.getTime() - n * 60000;
      if (at <= t0 || at > t1) return;
      const link = safeUrl(e.link), video = link && isVideoUrl(link) ? link.href : "", place = e.loc ? shortAddr(e.loc) : "";
      out.push({
        id: hash(`${e.title}|${day}|${e.start}|${n}`), at, cal: e.calendar, ch: e.reminder ? "aufgaben" : "termine",
        title: e.reminder || !n ? e.title : `${e.title} ${inLead(n)}`,
        body: e.reminder ? "" : e.allDay ? "Ganztägig" : [`${e.start}–${e.end}`, place].filter(Boolean).join(" · "),
        act: video ? "join" : e.loc ? "route" : "", url: video || (e.loc ? mapsUrl(e) : ""), day, start: e.start, name: e.title
      });
    }));
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}
const calHex = cal => { const v = getComputedStyle(document.documentElement).getPropertyValue(`--caldot-${cal.toLowerCase()}`).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : CAL_COLORS[cal]; };
let planned = "", planV = -1, planning = false;
async function planAlarms() {
  if (!LN || planning) return;
  planning = true;
  try {
    planV = DATA_V;
    const list = alarmPlan(), sig = JSON.stringify(list.map(a => [a.id, a.at, a.title, a.body, a.act]));
    if (sig === planned) return;
    let p = (await LN.checkPermissions()).display;
    if (p.startsWith("prompt")) p = (await LN.requestPermissions()).display;
    if (p !== "granted") return;
    const old = (await LN.getPending()).notifications;
    if (old.length) await LN.cancel({ notifications: old.map(o => ({ id: o.id })) });
    if (list.length) await LN.schedule({ notifications: list.map(a => ({
      id: a.id, title: a.title, body: a.body, channelId: a.ch, schedule: { at: new Date(a.at), allowWhileIdle: true },
      iconColor: calHex(a.cal), actionTypeId: a.act || undefined, extra: { day: a.day, start: a.start, title: a.name, url: a.url }
    })) });
    planned = sig;
  } catch (err) { console.warn("Alarme", err); }
  finally { planning = false; }
}
if (LN) {
  // Eigene Kanäle mit hoher Wichtigkeit: Ton, Vibration und Aufpoppen (der Standard-Kanal des Plugins vibriert nicht). Android übernimmt Einstellungen eines Kanals nur beim ersten Anlegen;
  // danach gehören sie dem Nutzer (Systemeinstellungen > Apps > Hiutu > Benachrichtigungen). Für neue Vorgaben also eine neue Kanal-ID.
  [["termine", "Termine"], ["aufgaben", "Aufgaben mit Uhrzeit"]].forEach(([id, name]) => LN.createChannel({ id, name, importance: 4, vibration: true, visibility: 1 }).catch(() => {}));
  LN.registerActionTypes({ types: [{ id: "route", actions: [{ id: "route", title: "Route" }] }, { id: "join", actions: [{ id: "join", title: "Beitreten" }] }] }).catch(() => {});
  // Antippen öffnet den Termin, „Route“ und „Beitreten“ den Ort bzw. den Videocall
  LN.addListener("localNotificationActionPerformed", ({ actionId, notification: { extra: x = {} } }) => {
    if ((actionId === "route" || actionId === "join") && x.url) { location.href = x.url; return; }
    if (!x.day) return;
    const e = eventsForWeek(mondayOf(parseDay(x.day))).find(e => isoDay(e.day) === x.day && e.start === x.start && e.title === x.title);
    if (e) setTimeout(() => openDetail(e), 300);
  });
  setTimeout(planAlarms, 1500);
  setInterval(() => { if (DATA_V !== planV || new Date().getMinutes() === 0) planAlarms(); }, 20000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) planAlarms(); });
}
