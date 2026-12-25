// Links in Apps (nur Android-Hülle)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Links auf goteamup.com öffnen die alte Teamup-App (Kurs oder Stundenplan), Links auf Beyond the Whiteboard die BTWB-App. Fehlt die App, geht der Link wie bisher in den Browser.
// Im Browser am Rechner ändert sich nichts. Plugin: @capacitor/app-launcher; die Pakete stehen in AndroidManifest.xml unter <queries>.
import { teamupAppUrl } from "teamup";
const AL = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.AppLauncher : null;
const OV = AL ? window.Capacitor.Plugins?.Overlay : null; // eigenes Plugin (OverlayPlugin.java): zweite Sendung auch, wenn Hiutu nicht mehr vorn ist
export const overlayState = async () => { try { return OV ? ((await OV.check()).granted ? "on" : "off") : ""; } catch { return ""; } }; // "" außerhalb der Hülle
export const requestOverlay = () => OV?.request().catch(() => {});
const AGAIN_MS = 2000; // dritte Sendung (nur mit Overlay-Erlaubnis): startet Teamup langsam, z. B. aus einer Benachrichtigung, kommt die zweite noch zu früh und es bleibt beim Stundenplan von heute (2026-12-25)
const RESEND_MS = 400; // früher kommt der Link an, bevor die App bereit ist; viel später blockiert Android (Start aus dem Hintergrund)
const BTWB = "com.beyondthewhiteboard.johnnyutah", TEAMUP = "com.goteamup.app.customer";
// Ziel in der App zu einer Adresse: { pkg, url } oder null
export function appTarget(href) {
  let host = "";
  try { host = new URL(href).hostname; } catch { return null; }
  if (/(^|\.)goteamup\.com$/i.test(host)) { const url = teamupAppUrl(href); return url ? { pkg: TEAMUP, url } : null; }
  if (/(^|\.)(beyondthewhiteboard|btwb)\.com$/i.test(host)) return { pkg: BTWB, url: BTWB }; // die App nimmt keine Pfade an: nur starten (Startseite = WOD von heute)
  return null;
}
// Adresse in der passenden App öffnen, sonst im Browser (auch für Knöpfe in Benachrichtigungen, notify.js)
export async function openLink(href) {
  const t = AL && appTarget(href);
  if (t) try {
    const resend = t.pkg === TEAMUP && t.url.includes("/event/");
    // Overlay-Plugin nur für Adressen (es öffnet per ACTION_VIEW); BTWB ist nur ein Paketname, den startet AppLauncher
    if (OV && t.url !== t.pkg && (await AL.canOpenUrl({ url: t.pkg })).value) { await OV.open({ url: t.url, resend: resend ? RESEND_MS : 0, again: resend ? AGAIN_MS : 0 }); return; }
    if ((await AL.canOpenUrl({ url: t.pkg })).value && (await AL.openUrl({ url: t.url })).completed) {
      // Die alte Teamup-App übergeht beim Kaltstart den Kurs im Link und zeigt den Stundenplan von heute; läuft sie schon, öffnet sie den Kurs.
      // Darum den Link nach 0,4 s noch einmal schicken: Dann läuft die App, und sie öffnet den Kurs (am Gerät geprüft 2026-12-22; sofort: zu früh, nach 2,5 s: blockiert).
      if (resend) setTimeout(() => AL.openUrl({ url: t.url }).catch(() => {}), RESEND_MS);
      return;
    }
  } catch {}
  location.href = href; // Rückfall: die Hülle reicht fremde Adressen an den Browser weiter
}
if (AL) document.addEventListener("click", ev => {
  const a = ev.target.closest?.("a[href]");
  if (!a || !appTarget(a.href)) return;
  ev.preventDefault();
  openLink(a.href);
}, true);
