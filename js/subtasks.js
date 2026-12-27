// Notiz eines Tasks oder Termins lesen: Subtasks, Links, Orte und Telefonnummern (ohne Oberfläche; gezeichnet in detail.js, bearbeitet in subedit.js)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Gespeichert ist nur der Text (note am Task bzw. Termin, Subtasks als Zeilen mit Strich) und, was abgehakt ist: task.subs = { on: Tag des Vorkommens (nur Serien), done: [Schlüssel] }. Bei Serien beginnt so jedes Vorkommen ohne Haken.
import { isMapsUrl, LINK_RE } from "core";
const BUL = /^\s*(?:(?:[-–—•]|\*(?!\*|[^\s*][^*]*\*))\s*|\d{1,2}[.)]\s+)(?=\S)/;
// Ort: Straße mit Hausnummer (dazu PLZ und Stadt), Karten-Link oder „Ort: …“. Reine Namen („Café Luzia“) sind ohne Stichwort nicht zu erkennen
const CITY = "(?:,?\\s+\\d{5}(?:\\s+\\p{Lu}[\\p{L}-]+)?|,\\s+\\p{Lu}[\\p{L}-]+)?";
const STREET = [
  `(?:\\p{Lu}[\\p{L}.-]*(?:straße|strasse|str\\.|weg|platz|allee|gasse|ring|damm|ufer|chaussee)|\\p{Lu}[\\p{L}-]*\\s(?:Straße|Str\\.|Weg|Platz|Allee|Gasse|Ring|Damm|Ufer|Chaussee))\\s+\\d+(?:\\s?[a-z](?![\\p{L}]))?${CITY}`,
  `\\d+[a-z]?\\s+(?:\\p{Lu}[\\p{L}'-]+\\s){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Boulevard|Blvd|Square)(?![\\p{L}])\\.?(?:,\\s+\\p{Lu}[\\p{L}-]+)?`,
  `(?:רחוב|שדרות|שד')\\s+(?:[\\p{L}"'״׳-]+\\s){1,4}\\d+(?:,\\s+[\\p{L}"'״׳-]+(?:\\s[\\p{L}"'״׳-]+)?)?`
].join("|");
const PLACE = new RegExp(`(?<![\\p{L}\\d])(?:(?:Ort|Adresse|Treffpunkt|Place|Address|Location|מקום|כתובת):\\s*(.+)$|(${STREET}))`, "gu");
// Telefon: beginnt mit + oder 0 oder steht hinter „Tel.“, „Handy“ …; kein Datum (02-01-2027), keine IBAN (Vierergruppe oder „DE02“ davor)
const PHONE = /(?<!\d{4}[\s\/-])(?<!\p{L}{2}\d\d\s)(?<![\p{L}\d.,:])(?:(?:Tel(?:efon)?|Handy|Mobil|Nummer|Phone|Mobile|Cell|טלפון|טל'|נייד)\.?:?\s*(\+?\(?\d[\d\s()\/-]{3,}\d)|((?:\+|\(?0)[\d\s()\/-]{5,}\d))(?![\d.,:]\d|\d)/giu;
const MARKS = /(?:\*\*|~~|\*)+$/; // Markup hinter einem Link, Ort oder einer Nummer („**Tel. 030 …**“) gehört zum Text
const DATE = /^\d{1,2}([\s\/-])\d{1,2}\1\d{4}$/;
export const dialNumber = v => v.replace(/\(0\)/, "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
// Eine Zeile: Links, Nummern und Orte am Ende wandern aus dem Text; mitten im Satz bleibt der Satz stehen. refs = [{ kind: "link" | "phone" | "place", v, of: Subtask }]
function pull(raw) {
  const bullet = raw.match(BUL)?.[0] || "", refs = [];
  let t = raw.slice(bullet.length);
  const take = (m, kind, v) => {
    refs.push({ kind, v, at: m.index });
    const tail = (m[0].match(MARKS)?.[0] || "") + t.slice(m.index + m[0].length);
    if (!/[^\s.,;:!?)*~]/.test(tail)) t = t.slice(0, m.index).replace(/(?:[\s,;:(–-]+|\s(?:in|bei|an|am|auf|unter|im|at|on)(?:\s(?:der|dem|die|the))?\s*)+$/u, "") + tail.replace(/[^*~]/g, "");
  };
  const scan = (re, fn) => [...t.matchAll(re)].reverse().forEach(fn);
  scan(LINK_RE, m => { const v = m[0].replace(/[.,;:!?)\]*~]+$/, ""); take(m, isMapsUrl(v) ? "place" : "link", v); });
  scan(PHONE, m => { const v = (m[1] || m[2]).trim(), n = dialNumber(v).replace("+", "").length; if (n <= 15 && n >= (m[1] ? 5 : 7) && !DATE.test(v)) take(m, "phone", v); });
  scan(PLACE, m => take(m, "place", (m[1] || m[2]).trim().replace(MARKS, "").trim()));
  if (refs.length) t = t.replace(/^(\*\*|~~|\*)\s*\1$|\*{4}|~{4}/g, ""); // leere Hüllen, deren Inhalt herausgenommen wurde
  t = t.trim();
  refs.sort((a, b) => a.at - b.at);
  return { raw, bullet: !!bullet, bare: raw.slice(bullet.length), text: t, refs: refs.map(({ kind, v }) => ({ kind, v, of: bullet ? t : "" })) };
}
// Dasselbe Ziel nur einmal, auch anders geschrieben („+49 30 …“ = „030 …“, „Hauptstr. 3“ = „Hauptstraße 3, 10435 Berlin“: die längere Adresse bleibt); of nennt dann alle Subtasks dazu
const refKey = ({ kind, v }) => kind === "phone" ? dialNumber(v).replace(/^(?:\+|00)49/, "0")
  : /^https?:|^www\.|^[^\s/]+\.[a-z]{2,}(?:\/|$)/i.test(v) ? v.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "").replace(/^[^/?#]+/, h => h.toLowerCase())
  : v.toLowerCase().replace(/str(?:\.|asse)(?=\s|$)/g, "straße").replace(/[\s,;]+/g, " ").trim();
function mergeRefs(refs) {
  const out = [];
  for (const r of refs) {
    const k = refKey(r), same = out.find(o => o.kind === r.kind && (o.k === k || r.kind === "place" && (o.k.startsWith(k + " ") || k.startsWith(o.k + " "))));
    if (!same) { out.push({ ...r, k, ofs: [r.of] }); continue; }
    if (k.length > same.k.length) { same.k = k; same.v = r.v; }
    same.ofs.push(r.of);
  }
  return out.map(({ kind, v, ofs }) => ({ kind, v, of: [...new Set(ofs.filter(Boolean))].join(", ") }));
}
// text = Notiz ohne Subtasks und ohne herausgenommene Links/Orte/Nummern; subs = [{ t: Anzeige, raw: wie getippt, key }]; rest = übrige Zeilen, wie getippt (fürs Bearbeiten)
// Nur Zeilen mit Strich, Punkt, Stern oder Nummer am Anfang sind Subtasks; Zeilen ohne solche Zeichen bleiben Notiztext, auch mehrere. In einer Zeile: „Milch - Brot - Eier“
const cache = new Map(); // Listen zeichnen oft neu, der Text ändert sich selten
export function readNote(note) {
  const src = note || "";
  if (cache.has(src)) return cache.get(src);
  const got = src.split("\n").map(x => x.trim()).filter(Boolean).map(pull), live = got.filter(x => x.text), own = live.filter(x => x.bullet);
  const dash = own.length || live.length !== 1 ? [] : live[0].text.split(/\s+[-–—]\s+/), cut = dash.length > 2, seen = new Map();
  const subs = (cut ? dash.map(t => ({ t, raw: t })) : own.map(x => ({ t: x.text, raw: x.bare }))).map(x => { const n = (seen.get(x.t) || 0) + 1; seen.set(x.t, n); return { ...x, key: n > 1 ? `${x.t}\n${n}` : x.t }; }); // gleiche Texte zählen einzeln
  const left = got.filter(x => !own.includes(x) && !(cut && x === live[0]));
  const lost = cut ? live[0].refs.map(r => r.v) : []; // Link am Ende von „Milch - Brot - Eier …“: bleibt beim Bearbeiten in der Notiz
  const res = { text: own.length || cut ? left.map(x => x.text).filter(Boolean).join("\n") : live.map(x => x.text).join("\n"), subs, refs: mergeRefs(got.flatMap(x => x.refs)), rest: [...left.map(x => x.raw), ...lost].join("\n") };
  if (cache.size > 500) cache.clear();
  cache.set(src, res);
  return res;
}
const dayKey = (t, occ) => t.repeat ? occ || t.due || "" : undefined;
export const doneSubs = (t, occ) => new Set(t.subs && (t.subs.on === undefined || t.subs.on === (occ || t.due || "")) ? t.subs.done : []);
export function toggleSub(t, key, occ) {
  const known = new Set(readNote(t.note).subs.map(x => x.key)), done = doneSubs(t, occ), on = !done.has(key);
  if (on) done.add(key); else done.delete(key);
  setDone(t, [...done].filter(k => known.has(k)), occ);
  return on;
}
function setDone(t, done, occ) { const on = dayKey(t, occ); t.subs = done.length ? { ...(on !== undefined ? { on } : {}), done } : undefined; }
export const subCount = t => { const { subs } = readNote(t.note); if (!subs.length) return null; const d = doneSubs(t); return [subs.filter(x => d.has(x.key)).length, subs.length]; };
// Bearbeiten: Zeilen { raw, done } lesen und zurückschreiben; ein umbenannter Subtask bleibt erledigt
export const subRows = (t, occ) => { const d = doneSubs(t, occ); return readNote(t.note).subs.map(x => ({ raw: x.raw, done: d.has(x.key) })); };
// Notizfeld neben vorhandenen Subtasks: gleiche Regel wie bei einem neuen Task. Zeilen mit Strich werden weitere Subtasks (hinten angehängt), der Rest bleibt Notiz
export function writeNote(t, text, list, occ) { // occ: Tag des Vorkommens, zu dem die Haken gehören (Termine; Tasks: ihr Fälligkeitstag)
  const { rest, subs: more } = readNote(text), rows = [...list, ...more.map(x => ({ raw: x.raw, done: false }))], keep = rows.map(r => ({ ...r, raw: r.raw.trim().replace(BUL, "") })).filter(r => r.raw);
  t.note = [rest.trim(), ...keep.map(r => "- " + r.raw)].filter(Boolean).join("\n") || undefined;
  const shown = keep.filter(r => pull("- " + r.raw).text), subs = readNote(t.note).subs.slice(-shown.length || Infinity);
  setDone(t, subs.filter((x, i) => shown[i]?.done).map(x => x.key), occ);
}
// Task src wird Subtask von t: Titel als neue Zeile (seine Notiz dahinter, Links und Nummern bleiben so antippbar), danach seine eigenen Subtasks samt Haken. Datum, Wiederholung und Uhrzeit von src entfallen
export function nestTask(t, src) {
  const own = readNote(src.note), raw = [src.title, ...own.rest.split("\n").map(x => x.trim()).filter(Boolean)].join(" – ");
  writeNote(t, readNote(t.note).rest, [...subRows(t), { raw, done: false }, ...subRows(src)]);
}
export const splitPaste = text => text.split("\n").map(x => x.trim().replace(BUL, "")).filter(Boolean);
