// Bausteine der Anmeldung: Eingabefelder, Kopfzeile, Prüfung der Eingaben und Fehlertexte. Genutzt vom Anmeldefenster (gate.js) und von der Seite hinter den Links in den Mails (mailpage.js, konto.html)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Importiert nur i18n, damit konto.html die App nicht mitlädt.
import { T } from "i18n";

const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`); // wie esc in core.js, das hier nicht mitgeladen wird
export const ln = p => `<svg class="ln" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const EYE = ln(`<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>`), MAIL = ln(`<rect x="3" y="5.5" width="18" height="13.5" rx="3"/><path d="M4 8l8 5.5L20 8"/>`), KEY = ln(`<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l3 3"/>`), SWAP = ln(`<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5M16 5.5a3.5 3.5 0 0 1 0 6M18 14.5c1.7.8 2.7 2.3 3 4.5"/>`);
export const MIN = 8; // Mindestlänge neuer Passwörter

// Fehlercode (db.js) → Text; "" und Abbrechen: kein Text
export function authText(code) {
  if (!code || code === "cancel") return "";
  const c = code.replace("auth/", "");
  return { mail: T("Diese E-Mail-Adresse stimmt nicht."), "invalid-email": T("Diese E-Mail-Adresse stimmt nicht."), short: T("Das Passwort braucht mindestens {0} Zeichen.", MIN), "weak-password": T("Das Passwort braucht mindestens {0} Zeichen.", MIN), "password-does-not-meet-requirements": T("Dieses Passwort ist zu einfach."), empty: T("Gib dein Passwort ein."),
    "invalid-credential": T("E-Mail-Adresse oder Passwort stimmt nicht."), "wrong-password": T("E-Mail-Adresse oder Passwort stimmt nicht."), "user-not-found": T("E-Mail-Adresse oder Passwort stimmt nicht."), "invalid-login-credentials": T("E-Mail-Adresse oder Passwort stimmt nicht."),
    "email-already-in-use": T("Zu dieser Adresse gibt es schon ein Konto."), "credential-already-in-use": T("Damit gibt es schon ein anderes Hiutu-Konto."), "account-exists-with-different-credential": T("Zu dieser Adresse gibt es schon ein Konto mit Passwort. Melde dich damit an und füge Google unter Einstellungen › Konto hinzu."),
    "too-many-requests": T("Zu viele Versuche. Warte ein paar Minuten."), "network-request-failed": T("Keine Verbindung zum Internet."), "operation-not-allowed": T("Die Anmeldung mit E-Mail ist noch nicht eingeschaltet."), "password-login-disabled": T("Die Anmeldung mit E-Mail ist noch nicht eingeschaltet."),
    "user-mismatch": T("Das war ein anderes Google-Konto."), "requires-recent-login": T("Melde dich ab und wieder an, dann geht es."), "user-disabled": T("Dieses Konto ist gesperrt."), unverified: T("Noch nicht bestätigt. Öffne zuerst den Link in der E-Mail."), last: T("Mindestens eine bestätigte Anmeldeart muss bleiben.") }[c] || T("Das hat nicht geklappt ({0}).", esc(c));
}
// Eingaben prüfen, bevor etwas ans Netz geht (im Selbsttest geprüft)
export const checkForm = (mail, pw, isNew) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) ? "mail" : pw == null ? "" : !pw ? "empty" : isNew && pw.length < MIN ? "short" : "";

export const mailIn = (v, bad) => `<label>${T("E-Mail-Adresse")}<input class="st-in${bad ? " is-bad" : ""}" name="mail" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" dir="ltr" value="${esc(v)}" placeholder="${T("name@beispiel.de")}"></label>`;
export const passIn = (v, bad, isNew) => `<label>${T("Passwort")}<span class="au-pw"><input class="st-in${bad ? " is-bad" : ""}" name="pw" type="password" autocomplete="${isNew ? "new-password" : "current-password"}" dir="ltr" value="${esc(v)}"><button type="button" data-eye aria-label="${T("Passwort zeigen")}">${EYE}</button></span></label>`;
export const errLine = e => e ? `<p class="au-e" role="alert">${authText(e)}</p>` : "";
document.addEventListener("click", e => { // Auge im Passwortfeld (auch in den Einstellungen)
  const b = e.target.closest?.("[data-eye]"); if (!b) return;
  const i = b.previousElementSibling, on = i.type === "password"; i.type = on ? "text" : "password"; b.classList.toggle("is-on", on);
});

export const head = (ic, t, s) => `<div class="au-h">${ic}<div><b>${t}</b><span>${s}</span></div></div>`, ic = (x, off) => `<span class="au-ic${off ? " is-off" : ""}">${x}</span>`;
