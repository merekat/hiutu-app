// Benachrichtigungen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import {
  addDays,
  eventsForWeek,
  isoDay,
  leads,
  mins,
  mondayOf
} from "core";
import { fmtLead } from "sheet";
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
  if (!("Notification" in window) || Notification.permission !== "granted") return;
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
