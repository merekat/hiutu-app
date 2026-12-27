// Daten mitnehmen: Termine als iCalendar und Tasks als CSV ausgeben, Dateien anderer Programme lesen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ohne Oberfläche. Ablauf beim Import (Vorschau, Eintragen): icsin.js; iCalendar lesen: ical.js.
import { ALLDAY_CAL, calName } from "cals";
import { addDays, isNight, isoDay, parseDay } from "core";
import { icalText, looksIcal, parseIcal } from "ical";

const pad = n => String(n).padStart(2, "0");

// ---------- Ausgeben ----------
const RULE = { daily: "FREQ=DAILY", weekly: "FREQ=WEEKLY", "2w": "FREQ=WEEKLY;INTERVAL=2", monthly: "FREQ=MONTHLY", yearly: "FREQ=YEARLY" };
const icsEsc = v => String(v).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[;,]/g, "\\$&");
const enc = new TextEncoder();
function fold(line) { // höchstens 75 Bytes je Zeile, Fortsetzung mit Leerzeichen; Zeichen werden nie zerschnitten
  let out = "", n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 74) { out += "\r\n "; n = 1; } out += ch; n += b; }
  return out;
}
const nextDay = iso => isoDay(addDays(parseDay(iso), 1));
// Einträge (EXTRA) -> Text einer .ics-Datei. Uhrzeiten ohne Zeitzone: Jedes Programm liest sie als Ortszeit, so wie die App sie speichert
export function icsOut(entries, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ""), out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hiutu//Kalender//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Hiutu"];
  const D = iso => iso.replaceAll("-", ""), at = (iso, t) => t === "24:00" ? `${D(nextDay(iso))}T000000` : `${D(iso)}T${t.replace(":", "")}00`;
  entries.filter(x => x.date && !x.done).forEach(x => {
    const birthday = x.calendar === ALLDAY_CAL, day = !!x.allDay || birthday || !x.start, last = x.dateEnd > x.date ? x.dateEnd : x.date, rep = RULE[birthday ? "yearly" : x.repeat];
    out.push("BEGIN:VEVENT", `UID:${x.id}@hiutu`, `DTSTAMP:${stamp}`, `SUMMARY:${icsEsc(x.title || "")}`);
    if (day) out.push(`DTSTART;VALUE=DATE:${D(x.date)}`, `DTEND;VALUE=DATE:${D(nextDay(last))}`);
    else out.push(`DTSTART:${at(x.date, x.start)}`, `DTEND:${at(isNight(x) ? nextDay(x.date) : last, x.end || x.start)}`);
    if (rep) {
      out.push(`RRULE:${rep}${x.until ? `;UNTIL=${D(x.until)}${day ? "" : "T235959"}` : ""}`);
      (x.skip || []).forEach(s => out.push(day ? `EXDATE;VALUE=DATE:${D(s)}` : `EXDATE:${at(s, x.start)}`));
    }
    if (x.loc) out.push(`LOCATION:${icsEsc(x.loc)}`);
    if (x.note || x.link) out.push(`DESCRIPTION:${icsEsc([x.link, x.note].filter(Boolean).join("\n"))}`);
    if (x.link) out.push(`URL:${x.link}`);
    if (x.calendar) out.push(`CATEGORIES:${icsEsc(calName(x.calendar))}`);
    [x.notify].flat().filter(n => Number.isFinite(n)).forEach(n => out.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(x.title || "")}`, `TRIGGER:-PT${n}M`, "END:VALARM"));
    out.push("END:VEVENT");
  });
  return [...out, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
// Tasks -> CSV (englische Spaltennamen, die andere Programme erkennen; BOM, damit Excel die Umlaute liest)
export function csvOut(tasks, nameOf = n => n) {
  const q = v => /[",;\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
  const rows = tasks.map(t => [t.title, nameOf(t.list), t.due, t.time, t.done ? "yes" : "no", t.important ? "yes" : "no", t.repeat, t.note]);
  return "\uFEFF" + [["Title", "List", "Due", "Time", "Done", "Important", "Repeat", "Note"], ...rows].map(r => r.map(v => q(String(v ?? ""))).join(",")).join("\r\n") + "\r\n";
}
// Datei speichern: in der Hülle über den Speichern-Dialog von Android (IcsFilePlugin.save), sonst als Download. true: gespeichert
export async function saveFile(name, mime, text) {
  const P = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.IcsFile;
  if (P) return !!(await P.save({ name, mime, text })).ok;
  const url = URL.createObjectURL(new Blob([text], { type: mime })), a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

// ---------- Lesen ----------
// ZIP (Google liefert Kalender und Tasks so): Inhaltsverzeichnis am Ende, entpackt wird im Browser. Nur lesbare Dateien, höchstens 50 MB
export async function unzip(buf) {
  const v = new DataView(buf), b = new Uint8Array(buf), out = []; let e = buf.byteLength - 22, left = 50e6;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("zip");
  for (let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); n--; ) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/\.(ics|ical|icalendar|vcs|csv|json)$/i.test(name) || (left -= full) < 0) continue;
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.slice(from, from + size);
    out.push({ name: name.split("/").pop(), buf: how ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer() : raw.buffer });
  }
  return out;
}
// CSV -> Zeilen; Trennzeichen (Komma, Semikolon, Tab) aus der ersten Zeile, Anführungszeichen dürfen Umbrüche enthalten
export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, ""), l0 = src.split(/\r?\n/, 1)[0], sep = [",", ";", "\t"].sort((a, b) => l0.split(b).length - l0.split(a).length)[0];
  const rows = []; let row = [], v = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c !== '"') v += c; else if (src[i + 1] === '"') { v += c; i++; } else q = false; }
    else if (c === '"' && !v) q = true;
    else if (c === sep) { row.push(v); v = ""; }
    else if (c === "\n") { rows.push([...row, v.replace(/\r$/, "")]); row = []; v = ""; }
    else v += c;
  }
  if (v || row.length) rows.push([...row, v]);
  return rows.filter(r => r.some(x => x.trim()));
}
// Spaltennamen von Google, Outlook, Todoist, TickTick, Hiutu (englisch und deutsch)
const COLS = {
  title: /^(title|subject|content|task|task ?name|name|titel|betreff|aufgabe)$/, list: /^(list|list ?name|project|folder ?name|liste|projekt)$/, due: /^(due|due ?date|date|deadline|datum|fällig|fällig am|fälligkeitsdatum)$/, time: /^(time|due ?time|uhrzeit)$/,
  done: /^(done|completed|status|erledigt)$/, important: /^(important|starred|wichtig)$/, repeat: /^repeat$/, note: /^(note|notes|description|notiz|notizen|beschreibung)$/, type: /^type$/,
  d0: /^(start ?date|beginnt am|startdatum)$/, t0: /^(start ?time|beginnt um|startzeit)$/, d1: /^(end ?date|endet am|enddatum)$/, t1: /^(end ?time|endet um|endzeit)$/, all: /^(all ?day( event)?|ganztägiges ereignis|ganztägig)$/, loc: /^(location|ort)$/
};
const yes = v => /^(yes|true|1|2|x|ja|wahr|done|completed|erledigt)$/i.test(String(v || "").trim());
const timeOf = v => { const m = /(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap])?/i.exec(v || ""); if (!m) return null; const h = m[3] ? +m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0) : +m[1]; return h < 24 && +m[2] < 60 ? `${pad(h)}:${m[2]}` : null; };
function dateOf(v, dayFirst) { // -> { d, t }
  const s = String(v || "").trim(), mk = (y, m, d) => { const x = new Date(+y, m - 1, +d); return x.getMonth() === m - 1 && x.getDate() === +d ? isoDay(x) : null; }; let m;
  if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s)) { const x = new Date(s.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")); return isNaN(x) ? {} : { d: isoDay(x), t: `${pad(x.getHours())}:${pad(x.getMinutes())}` }; }
  if ((m = /^(\d{4})-(\d\d?)-(\d\d?)/.exec(s))) return { d: mk(m[1], m[2], m[3]), t: timeOf(s) };
  if ((m = /^(\d\d?)([./])(\d\d?)\2(\d{4}|\d\d)\b/.exec(s))) { const dm = m[2] === "." || dayFirst, y = m[4].length === 2 ? "20" + m[4] : m[4]; return { d: dm ? mk(y, m[3], m[1]) : mk(y, m[1], m[3]), t: timeOf(s) }; }
  return {};
}
// Tabelle -> { events } im Format von parseIcal oder { tasks }; unbekannte Spalten: null. file: Dateiname (Todoist: ein Projekt je Datei)
export function readCsv(text, file = "") {
  const rows = parseCsv(text), norm = r => r.map(x => x.trim().toLowerCase()), h = rows.slice(0, 12).findIndex(r => norm(r).some(x => COLS.title.test(x)) && r.length > 1);
  if (h < 0) return null;
  const head = norm(rows[h]), at = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex(x => re.test(x))]));
  const body = rows.slice(h + 1), get = (r, k) => at[k] < 0 ? "" : (r[at[k]] || "").trim();
  const dayFirst = body.some(r => ["due", "d0", "d1"].some(k => +(/^(\d\d?)\//.exec(get(r, k))?.[1] || 0) > 12)); // 27/12/2026: Tag zuerst, sonst amerikanisch
  if (at.d0 >= 0 && at.due < 0) return { events: body.map((r, i) => {
    const a = dateOf(get(r, "d0"), dayFirst), z = dateOf(get(r, "d1"), dayFirst), t0 = timeOf(get(r, "t0")) || a.t, t1 = timeOf(get(r, "t1")) || z.t, allDay = yes(get(r, "all")) || !t0; if (!a.d) return null;
    const mk = (d, t) => { const x = parseDay(d), [hh, mm] = (t || "00:00").split(":").map(Number); x.setHours(hh, mm); return x; };
    const s = mk(a.d, allDay ? "" : t0); let e = allDay ? addDays(parseDay(z.d > a.d ? z.d : a.d), 1) : mk(z.d || a.d, t1 || t0); if (e <= s) e = new Date(s.getTime() + 36e5);
    const title = get(r, "title") || "(ohne Titel)", note = get(r, "note");
    return { uid: `csv-${a.d}-${t0 || ""}-${title}`, title, s, e, allDay, loc: get(r, "loc"), link: /https?:\/\/[^\s<>"]+/.exec(note)?.[0], exdates: [], cats: [], alarms: [] };
  }).filter(Boolean) };
  const tasks = [];
  body.forEach(r => {
    const type = get(r, "type").toLowerCase(), title = get(r, "title"); if (!title || (at.type >= 0 && type && type !== "task")) return; // Todoist: Abschnitte und Kommentare
    const raw = get(r, "due"), w = dateOf(raw, dayFirst), rep = get(r, "repeat");
    tasks.push({ title, list: get(r, "list") || (at.type >= 0 ? file.replace(/( \[\d+\])?\.csv$/i, "") : ""), due: w.d || undefined, time: w.d && (timeOf(get(r, "time")) || (w.t !== "00:00" && w.t)) || undefined, done: yes(get(r, "done")),
      important: yes(get(r, "important")) || undefined, repeat: w.d && RULE[rep] ? rep : undefined, note: [get(r, "note"), raw && !w.d ? raw : ""].filter(Boolean).join("\n") || undefined }); // „jeden Montag“: bleibt als Notiz erhalten
  });
  return { tasks };
}
// JSON: Google Tasks (Takeout, Tasks.json) -> { tasks }, Sicherung von Hiutu -> { backup }
export function readJson(text) {
  let j; try { j = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return null; }
  if (j && (typeof j["tasks-v2"] === "string" || typeof j["extra-entries"] === "string")) return { backup: j };
  if (!Array.isArray(j?.items) || !/^tasks#/.test(j.kind || "")) return null;
  const tasks = [];
  j.items.forEach(l => { const items = l.items || [], kids = id => items.filter(x => x.parent === id && x.status !== "completed");
    items.filter(x => x.title && !(x.parent && items.some(p => p.id === x.parent))).forEach(x => tasks.push({ title: x.title, list: l.title || "", due: /^\d{4}-\d\d-\d\d/.exec(x.due || "")?.[0], done: x.status === "completed", note: [x.notes, ...kids(x.id).map(k => "- " + k.title)].filter(Boolean).join("\n") || undefined })); });
  return { tasks };
}
// Termine einer Textdatei (iCalendar oder Tabelle), null: keine Kalenderdatei
export const eventsOf = f => looksIcal(f.text) ? parseIcal(f.text) : /\.csv$/i.test(f.name) ? readCsv(f.text, f.name)?.events || null : null;
// Dateien (File oder { name, buf }) -> [{ name, text }], ZIP entpackt
export async function readFiles(list) {
  const out = [];
  for (const f of list) {
    const buf = f.buf || await f.arrayBuffer();
    if (new Uint8Array(buf, 0, Math.min(2, buf.byteLength)).join() === "80,75") out.push(...await readFiles(await unzip(buf))); // „PK“
    else out.push({ name: f.name, text: icalText(buf) });
  }
  return out;
}
