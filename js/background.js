// Abgleich im Hintergrund (nur Android-Hülle, App zu): SyncJob.java lädt die App unsichtbar, hier steht der Ablauf
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Erst der Stand vom Server und die Feeds (Teamup, abonnierte Kalender), dann planen: Mit altem Stand würde der Job richtige Alarme durch veraltete ersetzen.
import { loadSubs } from "abo";
import { dbStatus, dbWritten } from "db";
import { planAlarms } from "notify";
import { feedStatus, loadFeed } from "teamup";
const BG = window.HiutuBg; // Brücke aus SyncJob.java, sonst nirgends vorhanden
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run() {
  const t0 = performance.now(), at = () => Math.round(performance.now() - t0), out = { boot: Math.round(t0) };
  let d = dbStatus();
  while (d.linked && d.state === "loading") { await wait(100); d = dbStatus(); }
  out.db = d.linked ? d.state : "ohne Konto"; out.sync = at();
  if (d.linked && d.state !== "in") return { ...out, res: "nicht abgeglichen", err: d.error };
  await Promise.all([loadFeed(), loadSubs()]);
  out.feed = feedStatus()?.ok ?? null;
  await wait(1500); // Aufträge aus den Knöpfen (notify.js, 1,2 s) und neue Einträge aus dem Feed; geänderte Einstellungen laden die Seite vorher neu, dann beginnt der Ablauf von vorn
  out.n = await planAlarms(true); out.plan = at();
  await wait(800); // Speichern sammelt 0,7 s (db.js)
  await dbWritten(); out.end = at();
  return { ...out, res: "ok" };
}
if (BG) setTimeout(() => run().catch(e => ({ res: "Fehler", err: String(e?.message || e) })).then(r => BG.done(JSON.stringify(r))), 0);
