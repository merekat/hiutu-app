// iCal-Import (.ics, auch das ältere vCalendar .vcs): Datei lesen und in Einträge der App umsetzen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ohne Oberfläche und ohne Imports. Vorschau und Eintragen: icsin.js; abonnierte Adressen: abo.js; Anmeldungen aus Teamup: teamup.js.
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// Kennung eines Termins einer Serie wie bei Google: Beginn in Weltzeit, ganztägig nur der Tag
export const instKey = (d, allDay) => allDay ? isoOf(d).replaceAll("-", "") : d.toISOString().replace(/[-:]|\.\d+/g, "");
// Titel ohne Emojis: Hiutu zeigt sein eigenes Symbol. Zeichen wie © ™ ↔ bleiben; ein Titel nur aus Emojis bleibt, wie er ist
export const noEmoji = s => s.replace(/(?![©®™‼⁉\u2194-\u21AA])[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu, "").replace(/ {2,}/g, " ").trim() || s;

// Kalender unter einer Adresse abrufen (Text). Fremde Adressen darf nur die Android-Hülle lesen (natives HTTP), im Browser sperren Google, Microsoft und Apple (CORS).
// Fehler: "net" (nicht erreichbar oder gesperrt), "status 404", "noical" (kein Kalender)
export async function fetchIcal(url) {
  const H = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.CapacitorHttp;
  let status, text;
  try {
    if (H) { const r = await H.get({ url, responseType: "text", connectTimeout: 15000, readTimeout: 20000 }); status = r.status; text = String(r.data || ""); }
    else { const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) }); status = r.status; text = await r.text(); }
  } catch { throw new Error("net"); }
  if (!(status >= 200 && status < 300)) throw new Error(status ? "status " + status : "net");
  if (!looksIcal(text)) throw new Error("noical");
  return text;
}

// Zeitzonennamen von Windows (Outlook schreibt „W. Europe Standard Time“ statt „Europe/Berlin“)
const WIN_TZ = { "W. Europe": "Europe/Berlin", "Central Europe": "Europe/Budapest", "Central European": "Europe/Warsaw", "Romance": "Europe/Paris", "GMT": "Europe/London", "Greenwich": "Atlantic/Reykjavik", "E. Europe": "Europe/Chisinau", "FLE": "Europe/Kiev", "GTB": "Europe/Bucharest", "Turkey": "Europe/Istanbul", "Russian": "Europe/Moscow", "Israel": "Asia/Jerusalem", "Egypt": "Africa/Cairo", "South Africa": "Africa/Johannesburg", "Arabian": "Asia/Dubai", "Arab": "Asia/Riyadh", "India": "Asia/Kolkata", "SE Asia": "Asia/Bangkok", "Singapore": "Asia/Singapore", "China": "Asia/Shanghai", "Tokyo": "Asia/Tokyo", "Korea": "Asia/Seoul", "AUS Eastern": "Australia/Sydney", "New Zealand": "Pacific/Auckland", "Eastern": "America/New_York", "US Eastern": "America/Indianapolis", "Central": "America/Chicago", "Mountain": "America/Denver", "US Mountain": "America/Phoenix", "Pacific": "America/Los_Angeles", "Alaskan": "America/Anchorage", "Hawaiian": "Pacific/Honolulu", "Atlantic": "America/Halifax", "E. South America": "America/Sao_Paulo", "Argentina": "America/Buenos_Aires" };
// Uhrzeit einer Zeitzone (TZID wie „Europe/London“) als Zeitpunkt; unbekannte Namen gelten als lokale Zeit
function inZone(a, tz) {
  tz = WIN_TZ[tz.replace(/ Standard Time$/, "")] || tz;
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    const off = t => { const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t; };
    const u = Date.UTC(...a); return new Date(u - off(u - off(u)));
  } catch { return new Date(...a); }
}
// Zeitangabe: 20261117T170000Z = UTC, 20261117T170000 = lokale Zeit (mit TZID: dortige Zeit), 20261117 = ganztägig
function when(v, tz) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(String(v).trim());
  if (!m) return null;
  const a = [+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
  return { d: m[7] ? new Date(Date.UTC(...a)) : tz && m[4] !== undefined ? inZone(a, tz) : new Date(...a), allDay: m[4] === undefined };
}
// Dauer wie -PT15M, P1D, PT1H30M in Minuten (mit Vorzeichen)
function dur(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m) return null;
  const x = (+m[2] || 0) * 10080 + (+m[3] || 0) * 1440 + (+m[4] || 0) * 60 + (+m[5] || 0) + (+m[6] || 0) / 60;
  return m[1] === "-" ? -x : x;
}
const untilDay = v => { const w = when(v); return w ? isoOf(w.d) : null; };

// Dateiinhalt als Text: UTF-8, sonst (ältere Programme) Windows-1252
export const icalText = buf => { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } };
export const looksIcal = text => /BEGIN:VCALENDAR/i.test(text);
// Quoted-Printable (vCalendar 1.0): „M=C3=BCnchen“
const unQp = (v, cs) => { try { return new TextDecoder(cs || "utf-8").decode(Uint8Array.from(v.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0))); } catch { return v; } };
// Wiederholung aus vCalendar 1.0 („W1 MO TU #5“, „MP1 1+ MO #0“) als Regel wie in iCalendar; #0 oder kein Datum: ohne Ende
function oldRule(v) {
  const m = /^(D|W|MP|MD|YM|YD)(\d+)\s*(.*)$/i.exec(v.trim()); if (!m) return null;
  const k = m[1].toUpperCase(), r = { FREQ: { D: "DAILY", W: "WEEKLY", M: "MONTHLY", Y: "YEARLY" }[k[0]], INTERVAL: m[2] }, days = [], nums = []; let pre = "";
  m[3].toUpperCase().split(/\s+/).filter(Boolean).forEach(x => {
    let q;
    if ((q = /^#(\d+)$/.exec(x))) { if (+q[1]) r.COUNT = q[1]; }
    else if (/^\d{8}T/.test(x)) r.UNTIL = x;
    else if ((q = /^(\d)([+-])$/.exec(x))) pre = (q[2] === "-" ? "-" : "") + q[1];
    else if (WD.includes(x)) days.push(pre + x);
    else if (x === "LD") nums.push(-1); else if (/^\d+$/.test(x)) nums.push(+x);
  });
  if (days.length) r.BYDAY = days.join(",");
  if (nums.length && k === "MD") r.BYMONTHDAY = nums.join(",");
  if (nums.length && k === "YM") r.BYMONTH = nums.join(",");
  return r;
}

// Text -> [{ uid, title, s, e (Date), allDay, loc, link, rrule, exdates (Tage), rid (ersetzter Tag), cancelled, cats, alarms (Minuten vorher) }]; dazu .name = Name des Kalenders
export function parseIcal(text) {
  const lines = String(text).replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").replace(/^[^:\n]*QUOTED-PRINTABLE[^:\n]*:(?:.*=\n)+/gim, x => x.replace(/=\n/g, "")).split("\n"); // gefaltete Zeilen zusammenfügen
  const unesc = v => v.replace(/\\([nN,;\\])/g, (_, c) => c.toLowerCase() === "n" ? "\n" : c);
  const out = [];
  let cur = null, alarm = false, old = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^VERSION:1\.0$/i.test(line)) old = true;
    if (!cur && /^X-WR-CALNAME[:;]/i.test(line)) out.name = unesc(line.slice(line.indexOf(":") + 1)).trim();
    if (line === "BEGIN:VEVENT") { cur = { alarms: [], exdates: [] }; alarm = false; continue; }
    if (!cur) continue;
    if (line === "END:VEVENT") {
      if (cur.s) {
        if (!cur.allDay && (old || cur.msAll) && cur.e > cur.s && hhmm(cur.s) === "00:00" && /^(00:00|23:59)$/.test(hhmm(cur.e))) { // ganztägig als 0 bis 24 Uhr geschrieben (vCalendar, Outlook)
          cur.allDay = true; if (hhmm(cur.e) === "23:59") cur.e = addD(cur.e, 1);
        }
        const timed = !cur.allDay;
        let e = cur.e || (cur.dur != null ? new Date(cur.s.getTime() + cur.dur * 6e4) : timed ? new Date(cur.s.getTime() + 36e5) : addD(cur.s, 1));
        if (e <= cur.s) e = timed ? new Date(cur.s.getTime() + 36e5) : addD(cur.s, 1);
        const url = (cur.desc || "").match(/https?:\/\/[^\s<>"\\]+/)?.[0] || cur.url || (/^https?:\/\//.test(cur.loc || "") ? cur.loc : undefined);
        out.push({ uid: cur.uid || "", title: (cur.title || "").trim() || "(ohne Titel)", s: cur.s, e, allDay: cur.allDay, loc: /^https?:\/\//.test(cur.loc || "") ? "" : cur.loc || "", link: url,
          rrule: cur.rrule, exdates: cur.exdates, rid: cur.rid, cancelled: cur.cancelled, cats: cur.cats || [], alarms: cur.aalarm && cur.aalarm <= cur.s ? [Math.round((cur.s - cur.aalarm) / 6e4)] : cur.alarms });
      }
      cur = null; continue;
    }
    if (line === "BEGIN:VALARM") { alarm = true; continue; }
    if (line === "END:VALARM") { alarm = false; continue; }
    const sp = /^((?:[^":]|"[^"]*")*):(.*)$/.exec(line); if (!sp) continue; // Doppelpunkt in Anführungszeichen gehört noch zu den Angaben (TZID="(UTC+01:00) Berlin")
    const head = sp[1], name = head.split(";")[0].toUpperCase(), tz = /;TZID="?([^";]+)/i.exec(head)?.[1];
    const val = /QUOTED-PRINTABLE/i.test(head) ? unQp(sp[2], /CHARSET=([^;]+)/i.exec(head)?.[1]) : sp[2];
    if (alarm) { if (name === "TRIGGER") { const m = dur(val); if (m != null && m <= 0 && !cur.alarms.includes(-m)) cur.alarms.push(-m); } continue; }
    if (name === "UID") cur.uid = val;
    else if (name === "SUMMARY") cur.title = noEmoji(unesc(val));
    else if (name === "LOCATION") cur.loc = unesc(val).trim();
    else if (name === "DESCRIPTION") cur.desc = unesc(val);
    else if (name === "URL") cur.url = val.trim();
    else if (name === "STATUS") cur.cancelled = /^CANCELLED$/i.test(val.trim());
    else if (name === "CATEGORIES") cur.cats = unesc(val).split(",").map(x => x.trim().toUpperCase());
    else if (name === "X-MICROSOFT-CDO-ALLDAYEVENT") cur.msAll = /TRUE/i.test(val);
    else if (name === "AALARM" || name === "DALARM") cur.aalarm = when(val.split(";")[0])?.d;
    else if (name === "DTSTART") { const w = when(val, tz); if (w) { cur.s = w.d; cur.allDay = w.allDay; } }
    else if (name === "DTEND") { const w = when(val, tz); if (w) cur.e = w.d; }
    else if (name === "DURATION") cur.dur = dur(val);
    else if (name === "RECURRENCE-ID") { const w = when(val, tz); if (w) { cur.rid = isoOf(w.d); cur.ridAt = instKey(w.d, /^\d{8}$/.test(val.trim())); } }
    else if (name === "EXDATE") val.split(/[,;]/).forEach(x => { const w = when(x, tz); if (w) cur.exdates.push(isoOf(w.d)); });
    else if (name === "RRULE") cur.rrule = !/FREQ=/i.test(val) ? oldRule(val) : Object.fromEntries(val.split(";").map(p => p.split("=")).filter(p => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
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
export function icalEntries(events, calendar, { today = new Date(), back = 365, ahead = 366, inst = false } = {}) {
  const t0 = dayOf(today), from = addD(t0, -back), to = addD(t0, ahead), fromIso = isoOf(from);
  const out = [], st = { single: 0, series: 0, resolved: 0, expanded: 0, old: 0 };
  const repl = new Map(); // uid -> Tage, die ein geänderter Einzeltermin ersetzt
  events.filter(e => e.rid).forEach(e => { if (!repl.has(e.uid)) repl.set(e.uid, []); repl.get(e.uid).push(e.rid); });
  const base = ev => ({ ...(inst && (ev.ridAt || ev.rrule) ? { inst: ev.ridAt || true } : {}), title: ev.title, calendar, loc: ev.loc || undefined, link: ev.link, notify: ev.alarms.length ? (ev.alarms.length === 1 ? ev.alarms[0] : [...ev.alarms].sort((a, b) => b - a)) : undefined });
  const parts = (ev, n = 0) => { // Einträge ohne Wiederholung für den um n Tage verschobenen Termin; über Mitternacht oder mehrere Tage bleibt es ein Eintrag (isNight, isLong in core.js)
    const sh = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()), s = sh(ev.s), e = sh(ev.e), b = base(ev), id = `${ev.uid}|${isoOf(s)}`;
    if (ev.allDay) { const last = addD(e, -1); return [{ ...b, ics: id, allDay: true, date: isoOf(s), dateEnd: isoOf(last < s ? s : last) }]; }
    const mid = hhmm(e) === "00:00", last = isoOf(mid ? addD(e, -1) : e), x = { ...b, ics: id, date: isoOf(s), start: hhmm(s), end: mid ? "24:00" : hhmm(e) };
    return [last > x.date && !(isoOf(addD(s, 1)) === last && x.end < x.start) ? { ...x, dateEnd: last } : x]; // endet vor der Beginnzeit am nächsten Tag: Termin über Mitternacht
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
