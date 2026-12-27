// Direkt bei Teamup an- und abmelden (Beta, Standard aus, nur Android-Hülle: TeamupPlugin.java). Ohne den Schalter bleibt es beim Link in die Teamup-App
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: über teamup, keine Oberfläche; die Zeile in den Details zeichnet wod.js, den Schalter settings.js. Keine offizielle Schnittstelle: Der Ablauf ist der der Kundenseite von Teamup (PLAN.md).
// Regeln: gebucht wird nur nach einem Tipp, nur mit genau einer passenden Mitgliedschaft ohne Aufpreis und vor der Absagefrist; gesendet wird höchstens einmal. Alles andere geht über den Link.
import { getSetting } from "store";
import { teamupQuota } from "quota";
import { patchFeed, studioId } from "teamup";

const LOGIN = "teamup-login"; // { at, lost }: angemeldet seit, abgelaufen am; nur auf diesem Gerät (nicht in SYNC_KEYS)
let login = null;
try { login = JSON.parse(localStorage.getItem(LOGIN) || "null"); } catch {}
const keep = v => { login = v; try { if (v) localStorage.setItem(LOGIN, JSON.stringify(v)); else localStorage.removeItem(LOGIN); } catch {} };
const shell = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Teamup;
export const canBook = () => !!shell();
export const bookLogin = () => login;
export const bookOn = () => canBook() && !!getSetting("teamupDirect", false) && !!login && !login.lost && !!studioId();

// Sitzungsdaten, die Teamup in jede Seite des Kundenbereichs schreibt → { user, customer, token }; null, wenn sie fehlen
export function parseSession(html) {
  for (const m of String(html || "").matchAll(/JSON\.parse\("((?:[^"\\]|\\.)*)"\)/g)) try {
    const o = JSON.parse(JSON.parse('"' + m[1] + '"'));
    if (o && "current_provider" in o) return { user: !!o.user, customer: o.current_customer?.id || null, token: o.access_token || "" };
  } catch {}
  return null;
}
// Antwort der Prüfung (registration_eligibility/check) → { state: "go", membership } | { state: "already" } | { state: "link", why }
export function decide(x) {
  const codes = (x?.global_restrictions || []).map(r => r.code), opts = (x?.membership_options || []).filter(o => !o.restrictions?.length);
  if (codes.includes("already_attending")) return { state: "already" };
  if (codes.includes("event_full")) return { state: "link", why: "full" };
  if (codes.some(c => /^maximum_/.test(c))) return { state: "link", why: "limit" };
  if (codes.length || x?.prerequisites?.completion_url) return { state: "link", why: "other" };
  if (opts.length > 1) return { state: "link", why: "choice" };
  const free = opts.filter(o => o.customer_membership && Number(o.on_allotment_price?.decimal ?? NaN) === 0);
  return free.length ? { state: "go", membership: free[0].customer_membership } : { state: "link", why: "paid" };
}
const base = () => /\/p\/\d+[^/?#]*/.exec(String(getSetting("teamupStudio", "")))?.[0] || ""; // „/p/{Nummer}-{name}“: nur mit der Nummer antwortet Teamup hier mit 404
async function session() {
  const r = await shell().request({ path: base() + "/c/schedule" });
  return { status: r.status, s: parseSession(r.text) };
}
export async function bookSignIn(texts) {
  if (!(await shell().login({ ...texts, path: `${base()}/login/?next=${base()}/c/schedule` })).ok) return false;
  const { s } = await session();
  if (!s?.user || !s.customer) return false;
  keep({ at: Date.now() });
  return true;
}
export async function bookSignOut() { await shell().logout(); keep(null); results.clear(); }

// Stand je Kurs, solange die App offen ist: { state: "busy" | "ok" | "out" | "link", why, out }. „ok“ gilt eine halbe Stunde, bis dahin meldet der Teamup-Feed die Anmeldung selbst
const results = new Map(), OK_MS = 30 * 60e3;
export const bookState = id => { const r = results.get(id); return r?.state === "ok" && Date.now() - r.at > OK_MS ? null : r || null; };
export const clearBook = id => { if (["link", "out"].includes(results.get(id)?.state)) results.delete(id); };
// Sitzung und die beiden Aufrufe für einen Kurs; gibt { why } zurück, wenn es nicht geht
async function open(c) {
  const { status, s } = await session();
  if (status !== 200 || !s) return { why: "net" };
  if (!s.user || !s.customer) { keep({ ...login, lost: Date.now() }); return { why: "login" }; }
  const post = (path, body) => shell().request({ path: "/api/v2/" + path, body: JSON.stringify(body), headers: { "Teamup-Provider-ID": studioId(), "Teamup-Request-Mode": "customer", Authorization: "Token " + s.token, Accept: "application/json" } });
  return {
    check: async () => { const r = await post("registration_eligibility/check", { customer: s.customer, event: c.id, target_type: "class" }); return r.status === 200 ? decide(JSON.parse(r.text)) : { state: "link", why: "net" }; },
    send: (what, more) => post(`events/${c.id}/${what}`, { customer: s.customer, ...more })
  };
}
// Gemeinsamer Ablauf: ein Lauf je Kurs zur Zeit; Fehler nach dem Senden heißen „unklar“, davor „nicht erreichbar“. out: es ging ums Abmelden
async function run(c, changed, out, job) {
  if (!bookOn() || bookState(c.id)?.state === "busy") return bookState(c.id);
  const set = r => { results.set(c.id, { ...r, out, at: Date.now() }); changed(r); return r; };
  let sent = false;
  set({ state: "busy" });
  try { return set(await job(() => { sent = true; })); } catch { return set({ state: "link", why: sent ? "unknown" : "net" }); }
}
export const book = (c, changed = () => {}) => bookState(c.id)?.state === "ok" ? Promise.resolve(bookState(c.id)) : run(c, changed, false, async sending => { // c: Kurs aus teamup.js (classFor)
  if (c.cancel === undefined || (c.cancel && Date.now() >= c.cancel)) return { state: "link", why: "late" }; // nach der Absagefrist ist die Buchung endgültig: die Rückfrage stellt Teamup
  const x = await open(c); if (x.why) return { state: "link", why: x.why };
  const d = await x.check();
  if (d.state === "link") return d;
  if (d.state === "go") {
    sending();
    const r = await x.send("register", { customer_membership: d.membership });
    // „Angemeldet“ steht erst da, wenn Teamup es auf Nachfrage bestätigt; auch nach einem Abbruch wird nicht noch einmal gesendet
    if ((await x.check()).state !== "already") return { state: "link", why: r.status >= 400 && r.status < 500 ? "refused" : "unknown" };
    c.n++;
  }
  patchFeed("e" + c.id, { uid: "e" + c.id, title: c.name, s: c.start, e: c.end || c.start + 36e5, loc: "", allDay: false });
  return { state: "ok" };
});
// Abmelden: die Rückfrage stellt wod.js; „abgemeldet“ erst, wenn die Prüfung danach keine Anmeldung mehr nennt
export const unbook = (c, changed = () => {}) => run(c, changed, true, async sending => {
  const x = await open(c); if (x.why) return { state: "link", why: x.why };
  const d = await x.check();
  if (d.why === "net") return d;
  if (d.state === "already") {
    sending();
    const r = await x.send("unregister"), after = await x.check();
    if (after.state === "already" || after.why === "net") return { state: "link", why: after.state === "already" && r.status >= 400 && r.status < 500 ? "refused" : "unknown" };
    c.n = Math.max(0, c.n - 1);
  }
  if (c.cancel && Date.now() >= c.cancel) teamupQuota.addLate({ uid: "e" + c.id, s: c.start, title: c.name }); // zählt weiter zum Kontingent
  patchFeed("e" + c.id, null);
  return { state: "out" };
});
