// iCal-Import (.ics, z. B. aus dem Export von Google Calendar): Datei lesen und in Einträge der App umsetzen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Reine Funktionen ohne Oberfläche und ohne Imports. Eingetragen werden die Ergebnisse von settings.js (EXTRA in core.js).
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// Zeitangabe: 20261117T170000Z = UTC, 20261117T170000 (auch mit TZID) = lokale Zeit, 20261117 = ganztägig
function when(v) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(String(v).trim());
  if (!m) return null;
  const a = [+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
  return { d: m[7] ? new Date(Date.UTC(...a)) : new Date(...a), allDay: m[4] === undefined };
}
// Dauer wie -PT15M, P1D, PT1H30M in Minuten (mit Vorzeichen)
function dur(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m) return null;
  const x = (+m[2] || 0) * 10080 + (+m[3] || 0) * 1440 + (+m[4] || 0) * 60 + (+m[5] || 0) + (+m[6] || 0) / 60;
  return m[1] === "-" ? -x : x;
}
const untilDay = v => { const w = when(v); return w ? isoOf(w.d) : null; };

// Text -> [{ uid, title, s, e (Date), allDay, loc, link, rrule, exdates (Tage), rid (ersetzter Tag), cancelled, alarms (Minuten vorher) }]
export function parseIcal(text) {
  const lines = String(text).replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n"); // gefaltete Zeilen zusammenfügen
  const unesc = v => v.replace(/\\([nN,;\\])/g, (_, c) => c.toLowerCase() === "n" ? "\n" : c);
  const out = [];
  let cur = null, alarm = false;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { cur = { alarms: [], exdates: [] }; alarm = false; continue; }
    if (!cur) continue;
    if (line === "END:VEVENT") {
      if (cur.s) {
        const timed = !cur.allDay;
        let e = cur.e || (cur.dur != null ? new Date(cur.s.getTime() + cur.dur * 6e4) : timed ? new Date(cur.s.getTime() + 36e5) : addD(cur.s, 1));
        if (e <= cur.s) e = timed ? new Date(cur.s.getTime() + 36e5) : addD(cur.s, 1);
        const url = (cur.desc || "").match(/https?:\/\/[^\s<>"\\]+/)?.[0] || cur.url || (/^https?:\/\//.test(cur.loc || "") ? cur.loc : undefined);
        out.push({ uid: cur.uid || "", title: (cur.title || "").trim() || "(ohne Titel)", s: cur.s, e, allDay: cur.allDay, loc: /^https?:\/\//.test(cur.loc || "") ? "" : cur.loc || "", link: url,
          rrule: cur.rrule, exdates: cur.exdates, rid: cur.rid, cancelled: cur.cancelled, alarms: cur.alarms });
      }
      cur = null; continue;
    }
    if (line === "BEGIN:VALARM") { alarm = true; continue; }
    if (line === "END:VALARM") { alarm = false; continue; }
    const i = line.indexOf(":"); if (i < 0) continue;
    const name = line.slice(0, i).split(";")[0].toUpperCase(), val = line.slice(i + 1);
    if (alarm) { if (name === "TRIGGER") { const m = dur(val); if (m != null && m <= 0 && !cur.alarms.includes(-m)) cur.alarms.push(-m); } continue; }
    if (name === "UID") cur.uid = val;
    else if (name === "SUMMARY") cur.title = unesc(val);
    else if (name === "LOCATION") cur.loc = unesc(val).trim();
    else if (name === "DESCRIPTION") cur.desc = unesc(val);
    else if (name === "URL") cur.url = val.trim();
    else if (name === "STATUS") cur.cancelled = /^CANCELLED$/i.test(val.trim());
    else if (name === "DTSTART") { const w = when(val); if (w) { cur.s = w.d; cur.allDay = w.allDay; } }
    else if (name === "DTEND") { const w = when(val); if (w) cur.e = w.d; }
    else if (name === "DURATION") cur.dur = dur(val);
    else if (name === "RECURRENCE-ID") { const w = when(val); if (w) cur.rid = isoOf(w.d); }
    else if (name === "EXDATE") val.split(",").forEach(x => { const w = when(x); if (w) cur.exdates.push(isoOf(w.d)); });
    else if (name === "RRULE") cur.rrule = Object.fromEntries(val.split(";").map(p => p.split("=")).filter(p => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
  }
  return out;
}

const byDays = r => (r.BYDAY || "").split(",").map(x => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim())).filter(Boolean).map(m => ({ n: +(m[1] || 0), wd: WD.indexOf(m[2]) }));
// Tage mit dem Wochentag b.wd von a bis vor z (Monat oder Jahr); b.n: nur der n-te (negativ: vom Ende), 0: alle
const weekdaysIn = (a, z, b) => { const l = []; for (let d = a; d < z; d = addD(d, 1)) if (d.getDay() === b.wd) l.push(d); return b.n ? [l[b.n > 0 ? b.n - 1 : l.length + b.n]].filter(Boolean) : l; };
// Tage eines Zeitraums sortiert, ohne Doppel; BYSETPOS: nur die an diesen Stellen (1 = erster, -1 = letzter, z. B. „letzter Werktag im Monat“)
const setPos = (days, r) => {
  const l = [...new Set(days.map(d => d.getTime()))].sort((a, b) => a - b).map(t => new Date(t));
  if (!r.BYSETPOS) return l;
  const pick = new Set(r.BYSETPOS.split(",").map(Number).map(p => l[p > 0 ? p - 1 : l.length + p]).filter(Boolean));
  return l.filter(d => pick.has(d));
};

// Tage (Mitternacht), an denen die Wiederholung beginnt, von from bis to; Zählung (COUNT) beginnt immer beim ersten Termin
function expandDays(ev, r, from, to) {
  const s0 = dayOf(ev.s), iv = Math.max(1, +(r.INTERVAL || 1)), until = r.UNTIL ? untilDay(r.UNTIL) : null, cnt = r.COUNT ? +r.COUNT : Infinity, bd = byDays(r);
  const out = []; let n = 0, guard = 0, stop = false;
  const take = c => { // Kandidat in zeitlicher Reihenfolge
    if (stop || c < s0) return;
    if (++n > cnt || c > to || (until && isoOf(c) > until)) { stop = true; return; }
    if (c >= from) out.push(c);
  };
  if (r.FREQ === "DAILY") for (let k = 0; !stop && guard++ < 5000; k += iv) { const d = addD(s0, k); if (!bd.length || bd.some(b => b.wd === d.getDay())) take(d); } // BYDAY: nur an diesen Wochentagen
  else if (r.FREQ === "WEEKLY") {
    const mon = addD(s0, -((s0.getDay() + 6) % 7)), wds = bd.length ? bd.map(b => b.wd) : [s0.getDay()];
    for (let w = 0; !stop && guard++ < 1500; w += iv) setPos([1, 2, 3, 4, 5, 6, 0].filter(wd => wds.includes(wd)).map(wd => addD(mon, w * 7 + (wd + 6) % 7)), r).forEach(take);
  } else if (r.FREQ === "MONTHLY") {
    for (let k = 0; !stop && guard++ < 1200; k += iv) {
      const y = s0.getFullYear(), m = s0.getMonth() + k, a = new Date(y, m, 1), z = new Date(y, m + 1, 1), days = [];
      if (bd.length) bd.forEach(b => days.push(...weekdaysIn(a, z, b)));
      else (r.BYMONTHDAY ? r.BYMONTHDAY.split(",").map(Number) : [s0.getDate()]).forEach(d => { const x = d > 0 ? new Date(y, m, d) : new Date(y, m + 1, d + 1); if (x.getMonth() === a.getMonth()) days.push(x); });
      setPos(days, r).forEach(take);
    }
  } else if (r.FREQ === "YEARLY") {
    const mos = r.BYMONTH ? r.BYMONTH.split(",").map(x => +x - 1) : [s0.getMonth()];
    for (let k = 0; !stop && guard++ < 300; k += iv) {
      const y = s0.getFullYear() + k, days = [];
      if (bd.length && r.BYMONTH) mos.forEach(mo => bd.forEach(b => days.push(...weekdaysIn(new Date(y, mo, 1), new Date(y, mo + 1, 1), b)))); // z. B. 4. Donnerstag im November
      else if (bd.length) bd.forEach(b => days.push(...weekdaysIn(new Date(y, 0, 1), new Date(y + 1, 0, 1), b))); // ohne Monat: n-ter Wochentag des Jahres
      else mos.forEach(mo => { const d = new Date(y, mo, s0.getDate()); if (d.getMonth() === mo) days.push(d); });
      setPos(days, r).forEach(take);
    }
  }
  return out;
}

// Läuft die Regel mit der Wiederholung der App (täglich, wöchentlich, monatlich, jährlich, jedes Mal) genau gleich? Dann { repeat, until }, sonst null
function mapRule(ev, r) {
  const f = r.FREQ, s = ev.s;
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(f) || !(+(r.INTERVAL || 1) === 1 || (f === "WEEKLY" && +r.INTERVAL === 2)) || r.BYSETPOS || r.BYWEEKNO || r.BYYEARDAY) return null;
  if (r.BYDAY && !(f === "WEEKLY" && r.BYDAY === WD[s.getDay()])) return null;
  if (r.BYMONTHDAY && !(f === "MONTHLY" && +r.BYMONTHDAY === s.getDate())) return null;
  if (r.BYMONTH && !(f === "YEARLY" && +r.BYMONTH === s.getMonth() + 1)) return null;
  let until = r.UNTIL ? untilDay(r.UNTIL) : null;
  if (r.COUNT) {
    const c = +r.COUNT - 1, y = s.getFullYear(), m = s.getMonth(), d = s.getDate();
    const last = isoOf(f === "DAILY" ? addD(s, c) : f === "WEEKLY" ? addD(s, (+r.INTERVAL === 2 ? 14 : 7) * c) : f === "MONTHLY" ? new Date(y, m + c, d) : new Date(y + c, m, d));
    if (!until || last < until) until = last;
  }
  return { repeat: f === "WEEKLY" && +r.INTERVAL === 2 ? "2w" : { DAILY: "daily", WEEKLY: "weekly", MONTHLY: "monthly", YEARLY: "yearly" }[f], until };
}

// Ereignisse -> Einträge der App (EXTRA). Wiederholungen, die die App 1:1 kennt, bleiben Serien; andere werden bis ahead Tage voraus in Einzeltermine aufgelöst.
// Ältere Einzeltermine (mehr als back Tage vorbei) fallen weg. Jeder Eintrag trägt ics (Kennung), damit ein zweiter Import nichts doppelt anlegt.
export function icalEntries(events, calendar, { today = new Date(), back = 365, ahead = 366 } = {}) {
  const t0 = dayOf(today), from = addD(t0, -back), to = addD(t0, ahead), fromIso = isoOf(from);
  const out = [], st = { single: 0, series: 0, resolved: 0, expanded: 0, old: 0 };
  const repl = new Map(); // uid -> Tage, die ein geänderter Einzeltermin ersetzt
  events.filter(e => e.rid).forEach(e => { if (!repl.has(e.uid)) repl.set(e.uid, []); repl.get(e.uid).push(e.rid); });
  const base = ev => ({ title: ev.title, calendar, loc: ev.loc || undefined, link: ev.link, notify: ev.alarms.length ? (ev.alarms.length === 1 ? ev.alarms[0] : [...ev.alarms].sort((a, b) => b - a)) : undefined });
  const parts = (ev, n = 0) => { // Einträge ohne Wiederholung für den um n Tage verschobenen Termin; über Mitternacht je Tag geteilt
    const sh = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()), s = sh(ev.s), e = sh(ev.e), b = base(ev), id = `${ev.uid}|${isoOf(s)}`;
    if (ev.allDay) { const last = addD(e, -1); return [{ ...b, ics: id, allDay: true, date: isoOf(s), dateEnd: isoOf(last < s ? s : last) }]; }
    const res = [];
    for (let d = dayOf(s), i = 0; d < e && i < 14; d = addD(d, 1), i++) {
      const nx = addD(d, 1), a = s > d ? s : d, z = e < nx ? e : nx;
      if (z > a) res.push({ ...b, ics: i ? `${id}+${i}` : id, date: isoOf(d), start: hhmm(a), end: z.getTime() === nx.getTime() ? "24:00" : hhmm(z) });
    }
    return res;
  };
  for (const ev of events) {
    if (ev.cancelled) continue;
    if (!ev.rrule || ev.rid) {
      if ((ev.allDay ? addD(ev.e, -1) : ev.e) < from) { st.old++; continue; }
      out.push(...parts(ev)); st.single++; continue;
    }
    const skip = [...new Set([...ev.exdates, ...(repl.get(ev.uid) || [])])], one = parts(ev), m = one.length === 1 && mapRule(ev, ev.rrule);
    if (m) {
      if (m.until && m.until < fromIso) { st.old++; continue; }
      out.push({ ...one[0], ics: `${ev.uid}|serie`, repeat: m.repeat, until: m.until || undefined, skip: skip.length ? skip : undefined });
      st.series++; continue;
    }
    const days = expandDays(ev, ev.rrule, from, to).filter(d => !skip.includes(isoOf(d)));
    days.forEach(d => { out.push(...parts(ev, Math.round((d - dayOf(ev.s)) / 864e5))); st.expanded++; });
    if (days.length) st.resolved++; else st.old++;
  }
  return { entries: out, stats: st };
}
