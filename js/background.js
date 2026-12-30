// Abgleich im Hintergrund (nur Android-Hülle, App zu): SyncJob.java lädt die App unsichtbar, hier steht der Ablauf
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Erst der Stand vom Server und die Feeds (Teamup, abonnierte Kalender), dann planen: Mit altem Stand würde der Job richtige Alarme durch veraltete ersetzen.
import { loadSubs } from "abo";
import { dbStatus, dbWritten } from "db";
import { planAlarms } from "notify";
import { parseDay } from "core";
import { T } from "i18n";
import { classesOn, classLink, feedStatus, loadClasses, loadFeed } from "teamup";
import { book } from "tubook";
import { whyNot } from "wod";
const BG = window.HiutuBg; // Brücke aus SyncJob.java, sonst nirgends vorhanden
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run() {
  const out = {};
  let d = dbStatus();
  while (d.linked && d.state === "loading") { await wait(100); d = dbStatus(); }
  out.db = d.linked ? d.state : "ohne Konto";
  if (d.linked && d.state !== "in") return { ...out, res: "nicht abgeglichen", err: d.error };
  await Promise.all([loadFeed(), loadSubs()]);
  out.feed = feedStatus()?.ok ?? null;
  await wait(1500); // Aufträge aus den Knöpfen (notify.js, 1,2 s) und neue Einträge aus dem Feed; geänderte Einstellungen laden die Seite vorher neu, dann beginnt der Ablauf von vorn
  out.n = await planAlarms(true);
  await wait(800); // Speichern sammelt 0,7 s (db.js)
  await dbWritten();
  return { ...out, res: "ok" };
}
// „Anmelden“ in der Meldung „Plätze frei“ (BookJob.java): derselbe Ablauf wie in den Details. x: Eintrag aus notify.js (nativeItem) mit book { id, kind }; gibt die Meldung danach zurück
export async function bookJob(x) {
  const day = parseDay(x.day), list = () => classesOn(day, x.book.kind), say = (state, body, k) => ({ title: `${x.name} | ${state}`, body, ...(k && { k, url: classLink(x.book.id) }) });
  await loadClasses([day]);
  for (const end = Date.now() + 4000; !list() && Date.now() < end;) await wait(100); // der Abruf lief womöglich schon; nach Uhrzeit, weil Timer in der unsichtbaren Seite nur jede Sekunde laufen
  const c = list()?.find(c => c.id === x.book.id), r = c ? await book(c) || { why: "login" } : { why: list() ? "gone" : "net" };
  if (r.state === "ok") return say(T("Angemeldet"), x.body);
  return r.why === "unknown" ? say(T("Anmeldung unklar"), whyNot(r.why), "look") : say(T("Nicht angemeldet"), whyNot(r.why), "inapp");
}
async function runBook(x) {
  BG.booked(JSON.stringify(await bookJob(x)));
  await wait(1500); await Promise.race([dbWritten(), wait(8000)]); // die Anmeldung bestätigt den eigenen Termin: noch speichern und abgleichen
  return { res: "Anmeldung" };
}
const job = BG?.job?.() || "";
if (BG) setTimeout(() => (job ? runBook(JSON.parse(job)) : run()).catch(e => ({ res: "Fehler", err: String(e?.message || e) })).then(r => BG.done(JSON.stringify(r))), 0);
