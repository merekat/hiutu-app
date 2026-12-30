// Kontingent einer Mitgliedschaft: wie viele Kurse enthalten sind, wie viele verbraucht sind und ob eine weitere Anmeldung knapp wird.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: direkt über teamup, keine Oberfläche. Jede verbundene App, über die man Kurse bucht, hat ihre eigene Mitgliedschaft (Einstellung "quota", Schlüssel = Dienst aus services.js).
// Neue App: unten ein weiteres makeQuota und die Seite in QUOTAS (settings.js).
import { classFor, classKind, FEED, feedStatus, feedUrl, onFeed } from "teamup";
import { getSetting, setSetting } from "store";

const pad = n => String(n).padStart(2, "0"), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const PERS = ["day", "week", "month", "year"];
// Zeitraum eines Limits, in dem t liegt: [Beginn, Ende). Die Woche beginnt bei Teamup am Montag, unabhängig von der Anzeige
export function period(l, t) {
  const d = new Date(t), y = d.getFullYear(), m = d.getMonth(), day = d.getDate(), D = (a, b, c) => new Date(a, b, c);
  if (l.per === "day") return [D(y, m, day), D(y, m, day + 1)];
  if (l.per === "week") { const w = day - (d.getDay() + 6) % 7; return [D(y, m, w), D(y, m, w + 7)]; }
  if (l.per === "year") return [D(y, 0, 1), D(y + 1, 0, 1)];
  const from = Math.min(28, Math.max(1, l.from || 1)), k = day >= from ? m : m - 1; return [D(y, k, from), D(y, k + 1, from)];
}
const RANK = ["ok", "fast", "last", "over"];

// id: Dienst; kinds: Kursarten, für die ein Limit einzeln gelten kann; kindOf(Titel) → Kursart; entries() → Anmeldungen [{ uid, s, title }], auch vergangene; cancelBy(Anmeldung) → Absagefrist in ms oder 0
export function makeQuota({ id, kinds, kindOf, entries, cancelBy }) {
  // model "free" (unbegrenzt) | "limit" (limits: höchstens n je per, from = Tag, an dem der Monat beginnt, for = Kursart oder "" für alle; alle gelten zugleich)
  // | "card" (Kurskarte: left übrig von total, Stand at; base = damals schon gezählte Anmeldungen, back = davon rechtzeitig abgesagte; until = gültig bis). late: zu spät abgesagte zählen mit
  const plan = () => ({ model: "free", limits: [], card: null, late: true, lates: [], fix: {}, ...getSetting("quota", {})[id] });
  const setPlan = patch => { const all = getSetting("quota", {}); setSetting("quota", { ...all, [id]: { ...all[id], ...patch } }); };
  const newId = (now = Date.now()) => { const has = plan().limits.map(l => l.id); while (has.includes("l" + now.toString(36))) now++; return "l" + now.toString(36); };
  const addLimit = l => { setPlan({ limits: [...plan().limits, { id: newId(), n: 10, per: "month", from: 1, for: "", ...l }] }); };
  const changeLimit = (id, patch) => setPlan({ limits: plan().limits.map(l => l.id === id ? { ...l, ...patch } : l) });
  const removeLimit = id => setPlan({ limits: plan().limits.filter(l => l.id !== id) });

  // Zu spät abgesagt: lates = [{ id (UID), s, title }], über alle Geräte abgeglichen
  const lateList = () => plan().lates;
  const booked = () => { const m = new Map(entries().map(x => [x.uid, x])); if (plan().late) lateList().forEach(x => { if (!m.has(x.id)) m.set(x.id, { uid: x.id, s: x.s, title: x.title }); }); return [...m.values()]; };
  function addLate(x) {
    if (lateList().some(y => y.id === x.uid)) return;
    setPlan({ lates: [...lateList().filter(y => y.s > Date.now() - 400 * 864e5), { id: x.uid, s: x.s, title: x.title }] });
  }
  // Verbraucht im Zeitraum von t. Von Hand berichtigt (fix): Abstand zur eigenen Zählung, gilt nur für diesen Zeitraum
  const fixKey = (l, t) => `${l.id}:${iso(period(l, t)[0])}`;
  const inPeriod = (l, t) => { const [a, b] = period(l, t); return booked().filter(x => x.s >= +a && x.s < +b && (!l.for || kindOf(x.title) === l.for)); };
  const counted = (l, t) => inPeriod(l, t).length;
  const used = (l, t = Date.now()) => Math.max(0, counted(l, t) + (plan().fix[fixKey(l, t)] || 0));
  function setUsed(l, n, t = Date.now()) { const old = plan().fix, k = fixKey(l, t), keep = Object.fromEntries(Object.entries(old).filter(([x]) => x !== k && x.slice(-10) > iso(new Date(t - 400 * 864e5)))), d = n - counted(l, t); setPlan({ fix: d ? { ...keep, [k]: d } : keep }); }
  // Kurskarte: Rest = eingetragener Stand − seitdem neue Anmeldungen + rechtzeitig abgesagte
  function setCard(patch, now = Date.now()) {
    const c = plan().card || { left: 10, total: 10 };
    setPlan({ card: "left" in patch || !c.at ? { ...c, ...patch, at: now, base: booked().filter(x => x.s >= now - 864e5).map(x => x.uid), back: [] } : { ...c, ...patch } });
  }
  function cardLeft() {
    const c = plan().card; if (!c) return 0;
    const list = booked(), has = new Set(list.map(x => x.uid));
    return Math.max(0, c.left - list.filter(x => x.s >= c.at - 864e5 && !c.base.includes(x.uid)).length + (c.back || []).filter(u => !has.has(u)).length);
  }

  // Wie weit eine weitere Anmeldung zu t über dem Schnitt liegt: { over, soll } am schlechtesten Tag ab t. Verglichen wird je gebuchtem Tag nur, was bis dahin liegt;
  // Anmeldungen für spätere Tage machen einen frühen Kurs also nicht knapp. Von Hand Berichtigtes (ohne Datum) zählt vom Beginn an
  function pace(l, t) {
    const [a, b] = period(l, t), list = inPeriod(l, t).map(x => x.s), fix = plan().fix[fixKey(l, t)] || 0;
    return [t, ...list.filter(s => s > t)].map(s => {
      const d = new Date(s), next = +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), soll = l.n * (next - a) / (b - a);
      return { soll, over: Math.max(0, list.filter(x => x < next).length + fix) + 1 - soll };
    }).reduce((x, y) => y.over > x.over ? y : x);
  }
  // Was eine Anmeldung zum Kurs (Beginn t, Art kind) bedeutet: null = kein Kontingent, sonst { state, after, n, soll, left, end, limit }.
  // state: "ok" | "fast" (mindestens zwei über dem Schnitt, siehe pace; nur Monat und Jahr) | "last" (danach ist nichts übrig, obwohl noch Zeit bleibt) | "over" (reicht nicht). Das strengste Limit zählt
  function quotaFor(t, kind) {
    const p = plan();
    if (p.model === "card") {
      if (!p.card) return null;
      const left = cardLeft() - 1, end = p.card.until ? new Date(+p.card.until.slice(0, 4), +p.card.until.slice(5, 7) - 1, +p.card.until.slice(8, 10) + 1) : null;
      return { state: left < 0 || (end && t >= +end) ? "over" : left === 0 ? "last" : "ok", after: p.card.total - left, n: p.card.total, soll: null, left: Math.max(0, left), end, limit: null };
    }
    if (p.model !== "limit") return null;
    let worst = null;
    for (const l of p.limits) {
      if (!(l.n > 0) || (l.for && l.for !== kind)) continue;
      const b = period(l, t)[1], after = used(l, t) + 1, { over, soll } = pace(l, t), long = l.per === "month" || l.per === "year";
      const state = after > l.n ? "over" : long && after === l.n && l.n - soll >= 1 ? "last" : long && over >= 2 ? "fast" : "ok", r = { state, after, n: l.n, soll, left: Math.max(0, l.n - after), end: b, limit: l };
      if (!worst || RANK.indexOf(state) > RANK.indexOf(worst.state) || (state === worst.state && state !== "ok" && r.left < worst.left)) worst = r;
    }
    return worst;
  }

  // Zu spät abgesagte erkennen: Eine künftige Anmeldung fehlt im neuen Feed, war aber nach der Absagefrist noch da. Lag die Frist zwischen den beiden Abrufen, gilt sie als rechtzeitig abgesagt (berichtigen geht von Hand).
  // Unbekannte Frist: derselbe Abstand zum Beginn wie bei einem bekannten Kurs, sonst keine
  let gap = null;
  function deadline(x) { const by = cancelBy(x); if (by) gap = x.s - by; return by || (gap != null ? x.s - gap : 0); }
  function track(prev, list, now = Date.now()) { // prev: { at, list }
    const has = new Set(list.map(x => x.uid)), gone = prev.list.filter(x => !has.has(x.uid) && x.s > now), card = plan().card;
    list.forEach(x => { if (x.s > now) deadline(x); }); // merkt sich den Abstand der Frist
    if (!list.length && prev.list.length > 1) return; // leerer Feed: eher eine Störung als alles abgesagt
    const back = [];
    gone.forEach(x => { const by = deadline(x); if (by && prev.at >= by) addLate(x); else if (card?.base?.includes(x.uid)) back.push(x.uid); });
    if (back.length) setPlan({ card: { ...card, back: [...new Set([...(card.back || []), ...back])] } });
    const again = lateList().filter(x => !has.has(x.id)); if (again.length !== lateList().length) setPlan({ lates: again }); // wieder angemeldet
  }
  return { id, kinds, plan, setPlan, addLimit, changeLimit, removeLimit, lateList, addLate, used, setUsed, setCard, cardLeft, quotaFor, track };
}

// Teamup: gezählt wird aus dem Feed (eigene Anmeldungen, auch vergangene); abgesagte fehlen dort. TeamWODs gehören zu Crossfit (classKind)
const KINDS = ["crossfit", "endurance", "yoga"], regs = () => FEED.filter(x => !x.allDay && x.uid);
export const teamupQuota = makeQuota({
  id: "teamup", kinds: KINDS, kindOf: title => KINDS.find(k => classKind(title, k)) || "", entries: regs,
  cancelBy: x => { const d = new Date(x.s), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()), at = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return KINDS.map(k => classFor(day, at, k)).find(c => c?.cancel)?.cancel || 0; }
});
const LAST = "tu-last"; // Stand des letzten Abrufs, bleibt auf dem Gerät
onFeed(() => {
  const url = feedUrl(); if (!url || feedStatus()?.ok === false) return;
  let prev = null; try { prev = JSON.parse(localStorage.getItem(LAST)); } catch {}
  const now = Date.now(), list = regs().filter(x => x.s > now).map(x => ({ uid: x.uid, s: x.s, title: x.title }));
  if (prev?.url === url) teamupQuota.track(prev, list, now);
  try { localStorage.setItem(LAST, JSON.stringify({ url, at: now, list })); } catch {}
});
