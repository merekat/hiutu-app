// Seite hinter den Links in den Mails von Hiutu (konto.html statt der Seite von Firebase): Adresse bestätigen, neues Passwort, Adresse geändert oder zurücksetzen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in konto.html).
// Firebase hängt ?mode=…&oobCode=…&lang=… an (Aktions-URL in der Konsole, gilt für alle Mails). Die App selbst wird hier nicht geladen und niemand angemeldet.
import { authText, checkForm, errLine, head, ic, KEY, ln, MAIL, mailIn, MIN, passIn } from "authform";
import { CONFIG, SDK } from "db";
import { T } from "i18n";

const OK = ln(`<path d="M5 12.5l4.5 4.5L19 7.5"/>`), OFF = ln(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`), BACK = ln(`<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-1"/>`);
const bdi = m => `<bdi>${m.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}</bdi>`;
// Am Handy öffnet der Knopf die App (Manifest: hiutu://open); fehlt sie, geht es im Browser weiter
export const openHref = (ua, web) => /Android/i.test(ua) ? `intent://open#Intent;scheme=hiutu;package=app.hiutu;S.browser_fallback_url=${encodeURIComponent(web)};end` : web;
// Was der Fehlercode für die Seite heißt (im Selbsttest geprüft): "old" Link verbraucht oder abgelaufen, "net" ohne Netz, sonst "other"
export const linkError = c => /invalid-action-code|expired-action-code|user-not-found|missing/.test(c || "") ? "old" : /network/.test(c || "") ? "net" : "other";

const save = (label, act) => `<button type="${act ? "button" : "submit"}" class="sh-save"${act ? ` data-do="${act}"` : ""}>${label}</button>`;
const open = () => `<a class="sh-save" href="${openHref(navigator.userAgent, new URL("./", location.href).href).replace(/&/g, "&amp;")}">${T("Hiutu öffnen")}</a>`;
export const VIEWS_MAIL = { // s: { mail, pw, err }
  wait: () => head(ic(MAIL), T("Einen Moment …"), T("Der Link wird geprüft.")),
  ok: () => head(ic(OK), T("E-Mail bestätigt"), T("Dein Konto ist bereit. Du kannst dich jetzt anmelden.")) + open(),
  pw: s => head(ic(KEY), T("Neues Passwort"), T("Für {0}", bdi(s.mail))) + `<form class="au-f" novalidate><input type="email" autocomplete="username" value="${s.mail.replace(/[&<>"]/g, "")}" hidden><div class="st-form">${passIn(s.pw, !!s.err, true)}${s.err ? errLine(s.err) : `<p class="au-t">${T("Mindestens {0} Zeichen", MIN)}</p>`}</div>${save(T("Passwort speichern"))}</form>`,
  done: () => head(ic(OK), T("Passwort geändert"), T("Melde dich ab jetzt mit dem neuen Passwort an.")) + open(),
  changed: s => head(ic(OK), T("Adresse geändert"), T("Du meldest dich ab jetzt mit {0} an.", bdi(s.mail))) + open(),
  ask: s => head(ic(BACK), T("Adresse zurücksetzen?"), T("Du meldest dich dann wieder mit {0} an.", bdi(s.mail))) + errLine(s.err) + save(T("Zurücksetzen"), "recover"),
  back: s => head(ic(OK), T("Adresse zurückgesetzt"), T("Du meldest dich wieder mit {0} an.", bdi(s.mail))) + open(),
  old: () => head(ic(OFF, true), T("Link gilt nicht mehr"), T("Er ist abgelaufen oder wurde schon benutzt. In Hiutu kannst du einen neuen anfordern.")) + open(),
  oldpw: () => head(ic(OFF, true), T("Link gilt nicht mehr"), T("Er ist abgelaufen oder wurde schon benutzt.")) + save(T("Neuen Link anfordern"), "ask"),
  mail: s => head(ic(KEY), T("Neues Passwort"), T("Du bekommst einen Link, mit dem du ein neues festlegst.")) + `<form class="au-f" novalidate><div class="st-form">${mailIn(s.mail, !!s.err)}${errLine(s.err)}</div>${save(T("Link senden"))}</form>`,
  sent: s => head(ic(MAIL), T("Schau in dein Postfach"), T("Gibt es zu {0} ein Konto mit Passwort, ist der Link unterwegs.", bdi(s.mail))),
  fail: s => head(ic(OFF, true), T("Das hat nicht geklappt"), authText(s.err)) + save(T("Erneut versuchen"), "again")
};

const $card = document.getElementById("konto"); // nur in konto.html; im Selbsttest wird das Modul ohne Seite geladen
if ($card) {
  const q = new URLSearchParams(location.search), mode = q.get("mode"), code = q.get("oobCode") || "", s = { mail: "", pw: "", err: "" };
  let A = null, auth = null, view = "", busy = false;
  const go = (v, err = "") => { view = v; s.err = err; $card.innerHTML = VIEWS_MAIL[v](s); $card.querySelector("[autofocus], .au-pw input, .au-f input:not([hidden])")?.focus(); };
  const call = async fn => { // Anfrage mit gesperrtem Knopf; liefert den Fehlercode oder ""
    if (busy) return "busy";
    busy = true; $card.setAttribute("aria-busy", "true"); $card.querySelectorAll(".sh-save").forEach(b => { b.disabled = true; });
    try {
      if (!A) { const [app, m] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js")]); auth = m.initializeAuth(app.initializeApp(CONFIG, "konto"), { persistence: m.inMemoryPersistence }); auth.languageCode = document.documentElement.lang; A = m; }
      await fn(); return "";
    } catch (e) { return e.code || (A ? e.message || "?" : "auth/network-request-failed"); }
    finally { busy = false; $card.removeAttribute("aria-busy"); }
  };
  const failed = e => { const k = linkError(e); if (k === "old") go(mode === "resetPassword" ? "oldpw" : "old"); else go("fail", e); };
  // Bestätigt ist bestätigt: Nach dem Neuladen der Seite ist der Link verbraucht, die Bestätigung bleibt trotzdem stehen
  const KEY_DONE = "konto-done", seen = () => { try { const d = JSON.parse(sessionStorage.getItem(KEY_DONE)); return d?.code === code ? d : null; } catch { return null; } };
  const finish = v => { try { sessionStorage.setItem(KEY_DONE, JSON.stringify({ code, view: v, mail: s.mail })); } catch {} go(v); };
  async function start() {
    const d = seen(); if (d) { s.mail = d.mail; return go(d.view); }
    if (!code || !["verifyEmail", "resetPassword", "verifyAndChangeEmail", "recoverEmail"].includes(mode)) return failed("missing");
    go("wait");
    const e = await call(async () => {
      if (mode === "resetPassword") { s.mail = await A.verifyPasswordResetCode(auth, code); return; }
      if (mode !== "verifyEmail") s.mail = (await A.checkActionCode(auth, code)).data.email || "";
      if (mode !== "recoverEmail") await A.applyActionCode(auth, code); // Zurücksetzen erst nach Rückfrage
    });
    if (e) return failed(e);
    if (mode === "resetPassword") go("pw"); else if (mode === "recoverEmail") go("ask"); else finish(mode === "verifyEmail" ? "ok" : "changed");
  }
  $card.addEventListener("submit", async ev => {
    ev.preventDefault(); if (busy) return;
    const f = ev.target.elements;
    if (view === "pw") {
      s.pw = f.pw.value; const bad = checkForm("a@b.de", s.pw, true); if (bad) return go("pw", bad);
      const e = await call(() => A.confirmPasswordReset(auth, code, s.pw));
      if (!e) { s.pw = ""; return finish("done"); }
      return linkError(e) === "old" ? failed(e) : go("pw", e);
    }
    s.mail = f.mail.value.trim(); const bad = checkForm(s.mail, null, false); if (bad) return go("mail", bad);
    const e = await call(() => A.sendPasswordResetEmail(auth, s.mail));
    e && e !== "auth/user-not-found" ? go("mail", e) : go("sent");
  });
  $card.addEventListener("click", async ev => {
    const a = ev.target.closest("[data-do]")?.dataset.do; if (!a || busy) return;
    if (a === "ask") return go("mail");
    if (a === "again") return start();
    if (a === "recover") { const e = await call(() => A.applyActionCode(auth, code)); return e ? failed(e) : finish("back"); }
  });
  document.title = "Hiutu"; start();
}
