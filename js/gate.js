// Anmelden und Registrieren: Fenster über Agenda, Plan und Tasks, solange niemand angemeldet ist; dazu die Anmeldearten unter Einstellungen › Konto
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Die Anmeldung selbst steht in db.js. Hier: welche Ansicht das Fenster zeigt (view), und die Übergänge. Felder, Kopf und Fehlertexte: authform.js.
import { authText, checkForm, errLine, head, ic, KEY, MAIL, mailIn, MIN, passIn, SWAP } from "authform";
import { esc, OVERLAY } from "core";
import { acceptSwitch, checkVerified, dbStatus, linkGoogle, methods, onDb, prepare, sendReset, sendVerify, signIn, signInMail, signOutDb, signUpMail, unlinkMethod } from "db";
import { tabs } from "dom";
import { T, tr } from "i18n";
import { closeSettings } from "settings";
import { reduced } from "sheet";
import { showNote } from "undo";

const DEL = `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
const GOOGLE = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>`;
const L = { in: tr({ de: "Anmelden", en: "Sign in", he: "כניסה" }), up: tr({ de: "Registrieren", en: "Sign up", he: "הרשמה" }) }; // T("Anmelden") ist das Anmelden zu einem Kurs

const BAD_MAIL = ["mail", "auth/invalid-email", "auth/email-already-in-use"];

// ---------- Fenster ----------
// Ohne Fenster: Selbsttest, Sprachfenster über dem Startbildschirm, Hintergrundlauf; am Entwicklungsrechner mit ?offen
const DEV = location.protocol === "http:" && location.hostname === "localhost" && /[?&]offen\b/.test(location.search);
const FREE = /[?&]test\b/.test(location.search) || OVERLAY || !!window.HiutuBg || DEV;
const $gate = Object.assign(document.createElement("div"), { className: "gate", hidden: true });
$gate.innerHTML = `<div class="gh" aria-hidden="true"></div><section class="sheet au" role="dialog" aria-label="${L.in}"></section>`;
document.body.append($gate);
const $gh = $gate.firstChild, $au = $gate.lastChild;
export let gateOpen = false;
let view = "in", mail = "", pw = "", err = "", busy = false, pending = false; // pending: Registrieren wartet auf die Rückfrage „anderes Konto“

// Andeutung der Seite dahinter: nur Formen in den Kalenderfarben, keine Daten
const C = k => `--c:var(--cal-${k})`, DAYS = `<div class="days">${"<i></i>".repeat(7)}</div>`;
const GHOST = {
  today: DAYS + `<div class="li">${["sport", "arbeit", "privat", "reisen", "sport"].map(k => `<i style="${C(k)}"></i>`).join("")}</div>`,
  week: DAYS + `<div class="cols">${[[0, "sport", 48, "arbeit", 90], [30, "privat", 60, "sport", 48], [0, "arbeit", 120, "reisen", 40], [56, "sport", 48, "privat", 70], [12, "arbeit", 80, "geburtstage", 34], [40, "sport", 60, "reisen", 90], [0, "privat", 54, "sport", 60]].map(([m, a, x, b, y]) => `<div class="col" style="padding-top:${m}px"><i style="${C(a)};height:${x}px"></i><i style="${C(b)};height:${y}px"></i></div>`).join("")}</div>`,
  future: `<div class="li">${[["seminare", 70], ["privat", 52], ["arbeit", 58], ["sport", 44], ["reisen", 80], ["geburtstage", 64]].map(([k, w]) => `<i style="--c:var(--caldot-${k});--w:${w}px"></i>`).join("")}</div>`
};
function paintGhost() { const v = tabs.find(t => t.getAttribute("aria-selected") === "true")?.dataset.view || "today"; $gh.className = "gh gh-" + v; $gh.innerHTML = GHOST[v]; $gate.style.top = Math.round(document.querySelector(".toggle").getBoundingClientRect().bottom + 10) + "px"; }

const link = (act, label, more = "") => `<button type="button" class="au-l" data-au="${act}"${more}>${label}</button>`;
const save = (label, act = "") => `<button type="${act ? "button" : "submit"}" class="sh-save"${act ? ` data-au="${act}"` : ""}${busy ? " disabled" : ""}><span data-fade>${label}</span></button>`;
const start = up => `${head(`<img src="icons/icon.svg" alt="">`, T("Willkommen bei Hiutu"), T("Termine und Tasks auf allen Geräten"))}
  <div class="st-seg"><button type="button" class="${up ? "" : "is-on"}" data-au="in">${L.in}</button><button type="button" class="${up ? "is-on" : ""}" data-au="up">${L.up}</button></div>
  <button type="button" class="au-p" data-au="google"${busy ? " disabled" : ""}>${GOOGLE}<span data-fade>${up ? T("Mit Google registrieren") : T("Mit Google anmelden")}</span></button>
  <div class="au-o">${T("oder mit E-Mail")}</div>
  <form class="au-f" novalidate><div class="st-form">${mailIn(mail, BAD_MAIL.includes(err))}${passIn(pw, err && !BAD_MAIL.includes(err) && /short|empty|password|credential|user-not-found/.test(err), up)}${err ? errLine(err) : up ? `<p class="au-t" data-fade>${T("Mindestens {0} Zeichen", MIN)}</p>` : ""}</div>${save(up ? T("Konto erstellen") : L.in)}</form>
  ${up ? "" : link("pw", T("Passwort vergessen?"), " data-fade")}`;
const VIEW = {
  in: () => start(false), up: () => start(true),
  pw: () => `${head(ic(KEY), T("Passwort vergessen"), T("Du bekommst einen Link, mit dem du ein neues festlegst."))}<form class="au-f" novalidate><div class="st-form">${mailIn(mail, !!err)}${errLine(err)}</div>${save(T("Link senden"))}</form>${link("in", T("Zurück zur Anmeldung"))}`,
  sent: () => `${head(ic(MAIL), T("Schau in dein Postfach"), T("Gibt es zu {0} ein Konto mit Passwort, ist der Link unterwegs.", `<bdi>${esc(mail)}</bdi>`))}${save(T("Zurück zur Anmeldung"), "in")}`,
  mail: () => `${head(ic(MAIL), T("E-Mail bestätigen"), T("Öffne den Link, den wir an {0} geschickt haben.", `<bdi>${esc(dbStatus().email)}</bdi>`))}${errLine(err)}${save(T("Ich habe bestätigt"), "check")}<div class="au-2">${link("again", T("Erneut senden"))}${link("out", T("Andere Adresse"))}</div>`,
  switch: () => { const s = dbStatus(), old = s.last ? `<bdi>${esc(s.last)}</bdi>` : T("einem anderen Konto"); // vor dem Leeren des Geräts
    return `${head(ic(SWAP), T("Anderes Konto"), pending ? T("Dieses Gerät gehört zu {0}.", old) : T("Dieses Gerät gehört zu {0}, du meldest dich mit {1} an.", old, `<bdi>${esc(s.email)}</bdi>`))}
    <p class="au-t">${T("Beim Wechsel verschwinden die Termine und Tasks des bisherigen Kontos von diesem Gerät. Im bisherigen Konto bleiben sie gespeichert.")}</p>
    ${save(T("Zurück"), "back")}${link("switch", pending ? T("Trotzdem neues Konto erstellen") : T("Trotzdem wechseln"))}`; }
};
function paint() { $au.innerHTML = VIEW[view](); }
// Wechsel im Fenster: Die blaue Fläche gleitet, das Fenster wächst oder schrumpft weich, nur die geänderten Wörter blenden über; Eingetipptes bleibt stehen
const EASE = "cubic-bezier(.2, .8, .2, 1)", TWO = ["in", "up"];
function go(to, e = "") {
  const on = () => $au.querySelector(".st-seg .is-on"), slide = view !== to && TWO.includes(view) && TWO.includes(to), h0 = $au.offsetHeight, p0 = slide && { left: on().offsetLeft + "px", width: on().offsetWidth + "px" }, same = view === to, f = document.activeElement?.name;
  view = to; err = e; paint();
  if (same && $au.contains(document.activeElement) === false && f) $au.querySelector(`[name="${f}"]`)?.focus();
  if (reduced() || !gateOpen) return;
  const h1 = $au.offsetHeight;
  if (h0 !== h1) $au.animate([{ height: h0 + "px", overflow: "hidden" }, { height: h1 + "px", overflow: "hidden" }], { duration: 340, easing: EASE });
  if (same) return;
  if (!slide) return [...$au.children].forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" }));
  $au.querySelectorAll("[data-fade]").forEach(x => x.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 60, easing: "ease-out", fill: "backwards" }));
  const seg = on().parentElement, pill = Object.assign(document.createElement("i"), { className: "st-pill" }), p1 = { left: on().offsetLeft + "px", width: on().offsetWidth + "px" };
  Object.assign(pill.style, p1); seg.prepend(pill); seg.classList.add("is-sliding");
  pill.animate([p0, p1], { duration: 300, easing: EASE }).onfinish = () => { pill.remove(); seg.classList.remove("is-sliding"); };
}
async function run(fn) { // eine Anfrage; das Fenster bleibt stehen, bis db.js den neuen Stand meldet
  if (busy) return "busy";
  busy = true; err = ""; $au.querySelectorAll(".sh-save, .au-p").forEach(b => { b.disabled = true; }); $au.setAttribute("aria-busy", "true");
  const e = await fn();
  busy = false; $au.removeAttribute("aria-busy");
  return e;
}
const read = () => { const f = $au.querySelector("form"); if (f) { mail = f.elements.mail.value.trim(); if (f.elements.pw) pw = f.elements.pw.value; } };
async function submit() {
  read();
  const bad = checkForm(mail, view === "pw" ? null : pw, view === "up"); if (bad) return go(view, bad);
  if (view === "pw") { const e = await run(() => sendReset(mail)); return e && e !== "auth/user-not-found" ? go("pw", e) : go("sent"); }
  if (view === "up" && dbStatus().linked) { pending = true; return go("switch"); } // erst fragen, dann anlegen: sonst belegt ein leeres Konto die Adresse
  after(await run(() => view === "up" ? signUpMail(mail, pw) : signInMail(mail, pw)));
}
function after(e) { if (e) { if (gateOpen) go(view, e === "cancel" ? "" : e); } else { pw = ""; update(); } }
$au.addEventListener("submit", e => { e.preventDefault(); submit(); });
$au.addEventListener("click", async e => {
  const b = e.target.closest("[data-au]"); if (!b || busy) return;
  const a = b.dataset.au; read();
  if (a === "in" || a === "up" || a === "pw") return a !== view && go(a);
  if (a === "google") return after(await run(signIn));
  if (a === "check") { const x = await run(checkVerified); return x ? go("mail", x) : update(); }
  if (a === "again") { const x = await run(sendVerify); go("mail", x); if (!x) showNote(T("Neuer Link ist unterwegs")); return; }
  if (a === "out") { await run(signOutDb); return update(); }
  if (a === "back") { if (pending) { pending = false; return go("up"); } await run(signOutDb); return update(); }
  if (a === "switch") {
    if (!pending) return acceptSwitch();
    pending = false; view = "up"; after(await run(() => signUpMail(mail, pw)));
  }
});
// Tasten und Wischen im Fenster lösen dahinter nichts aus
["keydown", "touchstart", "touchend", "pointerdown"].forEach(t => $gate.addEventListener(t, e => e.stopPropagation(), { passive: true }));
addEventListener("keydown", e => { if (gateOpen && !$gate.contains(e.target) && e.key !== "Tab" && !(e.key === "Enter" || e.key === " ")) e.stopImmediatePropagation(); }, true);
$gate.addEventListener("focusin", () => prepare(), { once: true }); $gate.addEventListener("pointerover", () => prepare(), { once: true });
// Bildschirmtastatur: Das Fenster steht unten und rückt über sie (Wartezeit wie in sheet.js)
let kbT = 0;
const fitKb = () => { clearTimeout(kbT); kbT = setTimeout(() => {
  const vv = window.visualViewport, kb = vv && gateOpen && $au.contains(document.activeElement) ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  $au.style.bottom = kb > 80 ? kb + "px" : ""; $au.style.maxHeight = kb > 80 ? Math.floor(vv.height - 12) + "px" : "";
  if (kb > 80) document.activeElement.scrollIntoView({ block: "center" });
}, 120); };
window.visualViewport?.addEventListener("resize", fitKb); $au.addEventListener("focusin", fitKb); $au.addEventListener("focusout", fitKb);

// Wann das Fenster steht (im Selbsttest geprüft): Ein Gerät, das schon abgeglichen hat, wartet still auf seine Anmeldung und bleibt ohne Netz benutzbar
export const needsGate = (s, open) => ["off", "verify", "switch"].includes(s.state) || (s.state === "error" && !s.linked) || (s.state === "loading" && open);
function update() {
  if (FREE) return;
  const s = dbStatus(), want = needsGate(s, gateOpen);
  if (!want) { if (gateOpen) close(); return; }
  if (!gateOpen) open();
  if (busy || s.state === "loading") return;
  const to = s.state === "verify" ? "mail" : s.state === "switch" ? "switch" : view === "mail" || (view === "switch" && !pending) ? "in" : view;
  if (to !== view) go(to); else if (s.state === "error" && s.error && !err) go(view, "auth/network-request-failed");
}
function open() {
  closeSettings(true);
  gateOpen = true; document.body.classList.add("is-gate"); $gate.hidden = false; paintGhost(); paint();
}
function close() {
  gateOpen = false; mail = pw = err = ""; view = "in"; document.body.classList.remove("is-gate"); document.activeElement?.blur?.();
  if (reduced()) { $gate.hidden = true; return; }
  $au.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(24px)", opacity: 0 }], { duration: 240, easing: "ease-in", fill: "forwards" });
  $gh.animate([{ opacity: .75 }, { opacity: 0 }], { duration: 240, fill: "forwards" }).onfinish = () => { if (!gateOpen) $gate.hidden = true; [$au, $gh].forEach(x => x.getAnimations().forEach(a => a.cancel())); };
}
new MutationObserver(() => { if (gateOpen) paintGhost(); }).observe(document.querySelector(".toggle"), { attributes: true, subtree: true, attributeFilter: ["aria-selected"] });
addEventListener("resize", () => { if (gateOpen) paintGhost(); });
document.addEventListener("visibilitychange", async () => { if (!document.hidden && gateOpen && view === "mail" && !busy) { const e = await run(checkVerified); if (!e) update(); else if (gateOpen && view === "mail") go("mail", e === "unverified" ? "" : e); } }); // zurück aus dem Postfach: gleich nachsehen
export function initGate() { onDb(update); update(); } // start.js, nach initDb

// ---------- Einstellungen › Konto: Anmeldearten ----------
let fErr = "", ask = "", fBusy = false; // ask: Anmeldeart mit Rückfrage zum Entfernen
export const resetAccount = () => { fErr = ask = ""; };
export const accountBusy = () => fBusy; // eine Anfrage läuft: nicht neu zeichnen (settings.js)
export function accountHTML() {
  const list = methods(), has = id => list.some(m => m.id === id), NAME = { "google.com": "Google", password: T("E-Mail mit Passwort") };
  return `<div class="st-list">${list.map(m => ask === m.id ? `<div class="st-rule st-ask"><span class="st-txt"><b>${T("„{0}“ entfernen?", NAME[m.id] || m.id)}</b><small>${T("Deine Daten bleiben. Du meldest dich dann nur noch anders an.")}</small></span><button type="button" class="st-link" data-ac="no">${T("Abbrechen")}</button><button type="button" class="st-del" data-ac="del">${T("Entfernen")}</button></div>`
    : `<div class="st-rule"><span class="st-txt"><b>${NAME[m.id] || esc(m.id)}</b><small><bdi>${esc(m.mail)}</bdi>${m.ok ? "" : " · " + T("noch nicht bestätigt")}</small></span>${m.id === "password" ? `<button type="button" class="st-link" data-ac="${m.ok ? "reset" : "verify"}">${m.ok ? T("Passwort ändern") : T("Erneut senden")}</button>` : ""}${list.some(x => x !== m && x.ok) ? `<button type="button" class="pn-ico is-del" data-ac="ask" data-id="${m.id}" aria-label="${T("Entfernen")}" title="${T("Entfernen")}">${DEL}</button>` : ""}</div>`).join("")}</div>
    ${fErr ? errLine(fErr) : ""}${has("google.com") ? "" : `<button type="button" class="pn-add" data-ac="google">+ Google</button>`}`;
}
// Klicks in diesem Bereich; redraw zeichnet die Seite neu (settings.js)
export async function accountClick(b, redraw) {
  const a = b.dataset.ac; if (fBusy) return;
  const work = async (fn, ok) => { fBusy = true; fErr = await fn(); fBusy = false; if (fErr === "cancel") fErr = ""; else if (!fErr) { ok && showNote(ok); } redraw(); };
  fErr = "";
  if (a === "ask") { ask = b.dataset.id; return redraw(); }
  if (a === "no") { ask = ""; return redraw(); }
  if (a === "del") { const id = ask; ask = ""; return work(() => unlinkMethod(id), T("Entfernt")); }
  if (a === "google") return work(linkGoogle, T("Google hinzugefügt"));
  if (a === "verify") return work(sendVerify, T("Neuer Link ist unterwegs"));
  if (a === "reset") return work(() => sendReset(methods().find(m => m.id === "password").mail), T("Link zum Ändern ist unterwegs"));
}
