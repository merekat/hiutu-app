// Beyond the Whiteboard (BTWB): das Workout of the Day der eigenen Box, über den offiziellen Widget-Dienst, mit dem Boxen das WOD auf ihrer Webseite zeigen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: wie teamup direkt über store, keine Oberfläche (die steht in wod.js). Schlüssel und Track liegen in den Einstellungen (btwbKey, btwbTrack), nie im Code.
import { getSetting } from "store";
import { LOCALE, T, tr } from "i18n";

const API = "https://webwidgets.prod.btwb.com/webwidgets/wods";
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const btwbKey = () => String(getSetting("btwbKey", "")).trim();
export const btwbTrack = () => String(getSetting("btwbTrack", "")).trim().replace(/\s+/g, "");
export const btwbReady = () => !!btwbKey() && /^\d+(,\d+)*$/.test(btwbTrack());

// Welcher Termin zeigt welches Workout: Endurance den Endurance-Teil, Crossfit (oder ein Teamup-Eintrag „WOD“) die übrigen Teile des Tages
export const wodKind = e => !e || e.allDay || e.reminder ? "" : /endurance/i.test(e.title || "") ? "endurance" : /crossfit|\bwod\b/i.test(e.title || "") ? "crossfit" : "";
const ofKind = (entries, kind) => entries.filter(x => /endurance/i.test(x.t || "") === (kind === "endurance"));

// ---------- Aufbereitung: workout_name (Kopf) und workout_description (Übungen, danach Hinweis) ----------
// Zahlen nach der Spracheinstellung: Dezimaltrennzeichen über Intl (Komma bzw. Punkt)
const DEC = new Intl.NumberFormat(LOCALE).format(1.5).charAt(1);
// Pfund in Kilogramm, gerundet auf die Gewichte, die es in der Box gibt: Kettlebells in 4-kg-Schritten (53/35 lbs → 24/16 kg),
// Wall Balls und Medizinbälle auf ganze kg (20/14 lbs → 9/6 kg), alles andere (Stange, Dumbbells, Scheiben) in 2,5-kg-Schritten (225/155 lbs → 102,5/70 kg).
// Pood (russische Kettlebell-Einheit) = 16 kg: 1.5/1 pood → 24/16 kg. Zoll, Fuß und Meilen bleiben (Boxhöhe, Zielhöhe, Laufstrecke).
export const lbsKg = (lb, name = "") => { const kg = lb * .45359237, step = /kettlebell|\bkb\b/i.test(name) ? 4 : /wall ?ball|med ?ball|slam ?ball/i.test(name) ? 1 : 2.5; return Math.max(step, Math.round(kg / step) * step); };
const lbsToKg = (s, name) => s?.replace(/(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)\s*poods?\b/gi, (_, n) => n.split("/").map(x => Math.round(x * 16 * 10) / 10).join("/") + " kg").replace(/(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)\s*lbs?\b/gi, (_, n) => n.split("/").map(x => lbsKg(+x, name)).join("/") + " kg");
const unit = (s, name) => lbsToKg(s, name)?.replace(/\bsecs?\b/g, "s").replace(/\bmins\b/g, "min").replace(/(\d)%/g, tr({ de: "$1 %", en: "$1%", he: "$1%" })).replace(/(\d)\.(\d)/g, `$1${DEC}$2`);
const runden = n => tr({ de: `${n} ${n === "1" ? "Runde" : "Runden"}`, en: `${n} ${n === "1" ? "round" : "rounds"}`, he: n === "1" ? "סיבוב אחד" : `${n} סיבובים` });
// Kopf: Art (Tabata, AMRAP, EMOM, For Time …), Dauer, Besonderes. Unbekanntes bleibt wie von BTWB (z. B. Hero-WODs wie „Roy“).
export function wodHead(name, first = "") {
  const n = String(name || "").trim();
  let m = n.match(/^"?Tabata"?.*:\s*(\d+) x (\d+) (mins?|secs?) \/ (\d+) secs?/i);
  if (m) { const work = /min/i.test(m[3]) ? m[2] * 60 : +m[2], total = m[1] * (work + +m[4]); return { type: "Tabata", dur: `${Math.round(total / 60)} min`, sub: tr({ de: `${m[1]} Intervalle: ${/min/i.test(m[3]) ? m[2] + " min" : m[2] + " s"} Arbeit, ${m[4]} s Pause`, en: `${m[1]} intervals: ${/min/i.test(m[3]) ? m[2] + " min" : m[2] + " s"} work, ${m[4]} s rest`, he: `${m[1]} מקטעים: ${/min/i.test(m[3]) ? m[2] + " דק׳" : m[2] + " שנ׳"} עבודה, ${m[4]} שנ׳ מנוחה` }) }; }
  if ((m = n.match(/^AMRAP (\d+) mins?(.*?)(?::|$)/i))) return { type: "AMRAP", dur: `${m[1]} min`, sub: /buy-in/i.test(m[2]) ? T("mit Buy-in") : "" };
  if ((m = n.match(/^AMRAPx(\d+)/i))) return { type: "AMRAP", sub: `${m[1]}×` };
  if ((m = n.match(/^AMReps (\d+) mins?/i))) return { type: "Max Reps", dur: `${m[1]} min` };
  if ((m = n.match(/^Every (\d+) mins? for (\d+) mins?/i))) return { type: m[1] === "1" ? "EMOM" : `E${m[1]}MOM`, dur: `${m[2]} min`, sub: m[1] === "1" ? runden(m[2]) : tr({ de: `alle ${m[1]} min, ${runden(String(m[2] / m[1]))}`, en: `every ${m[1]} min, ${runden(String(m[2] / m[1]))}`, he: `כל ${m[1]} דק׳, ${runden(String(m[2] / m[1]))}` }) };
  if ((m = n.match(/^Alt EMOM (\d+) mins?/i))) { const e = String(first).match(/^Every (\d+) mins?/i)?.[1] || "1"; return { type: e === "1" ? "EMOM" : `E${e}MOM`, dur: `${m[1]} min`, sub: tr({ de: `alle ${e} min, abwechselnd`, en: `every ${e} min, alternating`, he: `כל ${e} דק׳, לסירוגין` }) }; }
  if ((m = n.match(/^(\d+)x (\d+) mins? RemReps/i))) return { type: "Max Reps", sub: tr({ de: `${runden(m[1])} à ${m[2]} min`, en: `${runden(m[1])} of ${m[2]} min`, he: `${runden(m[1])} של ${m[2]} דק׳` }) };
  if ((m = n.match(/^(\d+)x RFT/i))) return { type: "For Time", sub: tr({ de: `${runden(m[1])}, jede auf Zeit`, en: `${runden(m[1])}, each for time`, he: `${runden(m[1])}, כל אחד על זמן` }) };
  if ((m = n.match(/^(\d+) RFT/i))) return { type: "For Time", sub: runden(m[1]) };
  if ((m = n.match(/^(\d+) RFQ/i))) return { type: "For Quality", sub: runden(m[1]) };
  if ((m = n.match(/^(\d+) RF-ME/i))) return { type: "Max Effort", sub: runden(m[1]) };
  if (/^"?Death By"?/i.test(n)) return { type: "Death By" };
  if (/^FT\b/i.test(n)) return { type: "For Time" };
  if (/^FQ\b/i.test(n)) return { type: "For Quality" };
  if (/^Chipper\b/i.test(n)) return { type: "Chipper", sub: T("auf Zeit") };
  if ((m = n.match(/^(\d+(?:-\d+)+)\s*:/))) return { type: "For Time", sub: tr({ de: `${m[1]} Wdh.`, en: `${m[1]} reps`, he: `${m[1]} חזרות` }) };
  if (/^[^:]+\s:\s*(\d+\s*@|\d+x\d+)/.test(n)) return { type: T("Kraft") };
  // Unbekannter Name (Hero- und Girl-WODs wie „Jack“): Name bleibt, Art und Dauer aus der ersten Zeile der Beschreibung
  const f = String(first);
  if ((m = f.match(/^Complete as many rounds as possible in (\d+) mins?/i))) return { type: n.split(":")[0].trim(), dur: `${m[1]} min`, sub: "AMRAP" };
  if ((m = f.match(/^(\d+) rounds for time/i))) return { type: n.split(":")[0].trim(), sub: `For Time · ${runden(m[1])}` };
  if (/^For time/i.test(f)) return { type: n.split(":")[0].trim(), sub: "For Time" };
  return { type: n.split(":")[0].trim() };
}
// Eine Zeile der Übungen: Wiederholungen (rep), Name, Last (ld); dazu Pausen, Zwischenüberschriften und „dann“
export function wodLine(line) {
  const s = line.trim();
  let m;
  if (/^-+\s*then\s*-+$/i.test(s)) return { kind: "sep", name: T("dann") };
  if ((m = s.match(/^Rest\s+(.+)$/i))) return { kind: "rest", name: tr({ de: "Pause ", en: "Rest ", he: "מנוחה " }) + unit(m[1].replace(/\s*between.*$/i, "")) };
  if (s.endsWith(":")) return { kind: "head", name: s.slice(0, -1) };
  if ((m = s.match(/^(.+?) (\d+)x(\d+) at (.+)$/))) return { rep: `${m[2]}×${m[3]}`, name: m[1], ld: unit(m[4], m[1]) }; // Deadlift 5x3 at 75% 1RM
  if ((m = s.match(/^Tabata (.+?)(?:,\s*(.+))?$/))) return { rep: "", name: m[1], ld: unit(m[2], m[1]) };
  if ((m = s.match(/^max reps? (?:in remaining time )?(.+?)(?:,\s*(.+))?$/i))) return { rep: "max", name: m[1], ld: unit(m[2], m[1]) };
  if ((m = s.match(/^(?:(\d+)x\s*)?\[\s*(.+?)\s*\](?:,\s*(.+))?$/))) return { rep: m[1] ? `${m[1]}×` : "", name: m[2], ld: unit(m[3], m[2]) }; // 4x [ 1 Power Clean + 1 Front Squat ]
  if ((m = s.match(/^([\d/x.-]+)\s+(.+?)(?:,\s*(.+?))?,?$/))) return { rep: m[1], name: m[2], ld: unit(m[3], m[2]) };
  if ((m = s.match(/^(.+?),\s*(.+?),?$/))) { // ohne Zahl vorn: „Run, 400 m“, „Hollow Hold, 30 secs“ (Strecke/Zeit vorn) oder „Kettlebell Swing, 24/16 kg“ (Last rechts)
    const parts = m[2].split(/,\s*/), last = parts.at(-1);
    if (/^\d[\d.,/]*\s*(m|km|mi|secs?|mins?)$/i.test(last)) return { rep: unit(last), name: m[1], ld: unit(parts.slice(0, -1).join(", "), m[1]) };
    return { rep: "", name: m[1], ld: unit(m[2], m[1]) };
  }
  return { rep: "", name: s };
}
// Einträge eines Termins → Teile: Buchstabe (nur bei mehreren), Kopf, Übungen, Hinweis
// Hero-WODs: BTWB hängt die Geschichte des Namensgebers an („U.S. Army Staff Sgt. Sean M. Flannery, 29, of Wyomissing …“, „On Nov. 5 … a terrorist …“).
// Die fällt weg; Hinweise davor („Rest 1:30 between each round“, „Log your total reps …“) bleiben.
const HERO_AGE = /,\s\d{1,2},\s(?=[a-z])|\bage \d{2}\b|\b\d{2}-year-old\b/;
const HERO_STORY = /\b(?:in honou?r of|in memory of|with heavy hearts|dedicate|killed|died|lost (?:their|his|her) li(?:fe|ves)|survived by|disappeared|terrorist|suicide bomber|sniper|commemorates?|line of duty)\b|\bOn (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d/i;
const HERO_RANK = /^(?:U\.?S\.?|USAF|FBI|Army|Navy|Marines?|Air|Police|Former|Special|Chief|Lieutenant|First|Staff|Sgt\.?|Sergeant|Capt\.?|Captain|Cpl\.?|Corporal|Spc\.?|Specialist|Lance|Petty|Officer|Major|Private|Pvt\.?|Lt\.?|SSgt|Australian|British|Canadian|Italian)$/;
export function heroNote(note) {
  const age = HERO_AGE.exec(note), at = [age, HERO_STORY.exec(note)].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (!at) return note;
  const words = note.slice(0, at.index).split(" ").filter(Boolean);
  let b = 0; // nach dem letzten echten Satzende davor (nicht „U.S.“, „Sgt.“, „Nov.“)
  words.forEach((w, k) => { if (/[.!?]["”]?$/.test(w) && !/^[A-Z][A-Za-z.]{0,4}\.$/.test(w)) b = k + 1; });
  let cut = b;
  if (at === age) { // Name mit Alter: rückwärts über Name, Rang und Einheit; beim ersten Rang („U.S.“, „Army“) abschneiden
    let k = words.length;
    while (k > b && /^(?:["“'(]?[A-Z0-9]|firefighter|police|officer|trooper|agent|paramedic)/.test(words[k - 1])) k--;
    const r = words.slice(k).findIndex(w => HERO_RANK.test(w.replace(/[,"“”]/g, "")));
    cut = k === b || r < 0 ? k : k + r; // reicht der Name bis zum Satzanfang, fällt alles ab dort weg
  }
  const keep = words.slice(0, cut).join(" ").trim();
  return /[a-z]/i.test(keep) ? keep : "";
}
export function parseWod(entries) {
  return entries.map((w, i) => {
    const desc = String(w.desc || "").replace(/[\u2028\u2029]/g, "\n").replace(/\r/g, "");
    const [block, ...rest] = desc.split(/\n\s*\n/);
    const rows = block.split("\n").map(s => s.trim()).filter(Boolean);
    const head = wodHead(w.name, rows[0]), title = String(w.name || "").split(":")[0].trim();
    if (rows[0]?.endsWith(":") || /^Every \d+ mins? for \d+ mins?, alternating/i.test(rows[0] || "")) rows.shift(); // „10 rounds for time of:“ steckt schon im Kopf
    const seen = new Set(), lines = rows.map(wodLine).map(l => !l.ld || /×/.test(l.rep) || !seen.has(l.ld) ? (l.ld && seen.add(l.ld), l) : { ...l, ld: "" }); // gleiche Last nur beim ersten Mal, andere (z. B. Boxhöhe) bleiben; Sätze im Krafttraining (5×3 at …, 1x [ Komplex ]) behalten ihre
    const sets = lines.filter(l => !l.kind); if (head.type === title && sets.length && sets.every(l => /×\d/.test(l.rep))) head.type = T("Kraft"); // „Strict Press“ ohne Schema im Namen, aber lauter Sätze
    let note = heroNote(rest.join(" ").replace(/\s+/g, " ").trim());
    if (note.replace(/\.$/, "") === title || /^The Tabata interval|^Tabata score/i.test(note)) note = "";
    const sub = [head.sub, String(w.t || "").match(/teams of \d+/i)?.[0]].filter(Boolean).join(" · "); // vom Titel der Box nur „Teams of 2“ (sonst meist leer oder einmalige Namen)
    return { key: entries.length > 1 ? "ABCDEFGH"[i] || "" : "", type: head.type, dur: head.dur || "", sub, lines, note };
  });
}

// ---------- Abruf und Zwischenspeicher (lokal, nicht abgeglichen) ----------
// Zwischenspeicher je Tag: { "2026-12-22": { at, entries: [{ t, name, desc }] } }. Abgerufen nach Ende des Tages: endgültig; sonst frischt ein Abruf nach 15 Minuten auf.
// „-2“: die erste Fassung hat wegen falscher Zählrichtung (days zählt rückwärts) Tage leer gespeichert; der alte Speicher wird verworfen.
const CACHE = "btwb-cache-2", KEEP_DAYS = 60, FRESH = 15 * 60e3;
let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE) || "{}") || {}; localStorage.removeItem("btwb-cache"); } catch { cache = {}; }
const saveCache = () => {
  const min = isoOf(new Date(Date.now() - KEEP_DAYS * 864e5));
  for (const k of Object.keys(cache)) if (k < min) delete cache[k];
  try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch {}
};
const busy = new Map(), failed = new Map(), listeners = [];
export const onWod = fn => { listeners.push(fn); };
// Stand eines Tages für einen Termin: ok (Teile), later (noch nichts veröffentlicht), none (vergangen, nichts da), loading, off (keine Verbindung, nichts gespeichert)
export function wodState(day, kind) {
  const k = isoOf(day), c = cache[k];
  if (c) { const parts = parseWod(ofKind(c.entries, kind)); return parts.length ? { state: "ok", parts } : { state: k < isoOf(new Date()) ? "none" : "later" }; }
  if (busy.has(k)) return { state: "loading" };
  if (failed.has(k)) return { state: "off", again: failed.get(k) > 1 };
  return { state: "loading" };
}
// Ein Abruf für mehrere Tage am Stück (date + days); jeder Tag bekommt seinen Eintrag im Zwischenspeicher, auch ohne Workout.
// force: auf Wunsch („Tippen zum Laden“) – zählt als neuer Versuch („Weiterhin keine Verbindung“); Abrufe im Hintergrund zählen nicht mit.
const dayEnd = k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + 1).getTime();
const stale = k => !cache[k] || (cache[k].at < dayEnd(k) && Date.now() - cache[k].at >= FRESH); // erst nach Ende des Tages abgerufen gilt als endgültig
function fetchDays(keys, force) {
  keys = [...new Set(keys)].sort();
  const first = keys[0];
  const span = Math.round((Date.UTC(+keys.at(-1).slice(0, 4), +keys.at(-1).slice(5, 7) - 1, +keys.at(-1).slice(8, 10)) - Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8, 10))) / 864e5) + 1;
  const p = (async () => {
    try {
      const q = new URLSearchParams({ sections: "all", track_ids: btwbTrack(), date: keys.at(-1).split("-").map(Number).join("-"), days: String(span), activity_length: "0", leaderboard_length: "0" }); // days zählt von date aus rückwärts: date ist der letzte Tag
      const r = await fetch(`${API}?${q}`, { cache: "no-store", headers: { Authorization: `Bearer ${btwbKey()}`, Accept: "application/vnd.btwb.v1.webwidgets+json" } });
      if (!r.ok) throw new Error("Antwort " + r.status);
      const sets = (await r.json()).wodsets || [], at = Date.now();
      for (const k of keys) {
        const entries = sets.filter(s => s.date === k).flatMap(s => s.entries || []).map(e => ({ t: e.wod_title || "", name: e.workout?.workout_name || "", desc: e.workout?.workout_description || "" }));
        cache[k] = { at, entries }; failed.delete(k);
      }
      saveCache();
    } catch {
      for (const k of keys) if (!cache[k]) failed.set(k, force ? (failed.get(k) || 0) + 1 : Math.max(1, failed.get(k) || 0)); // mit gespeicherter Kopie bleibt die Kopie stehen
    } finally { keys.forEach(k => busy.delete(k)); }
    keys.forEach(k => listeners.forEach(fn => fn(k)));
  })();
  keys.forEach(k => busy.set(k, p));
  keys.forEach(k => listeners.forEach(fn => fn(k))); // „Wird geladen …“ zeigen
  return p;
}
// Tag laden, falls nötig (force: auf Wunsch, z. B. „Tippen zum Laden“). Meldet sich danach bei onWod mit dem Tag.
export function loadWod(day, force = false) {
  const k = isoOf(day);
  if (!btwbReady()) return Promise.resolve();
  if (busy.has(k)) return busy.get(k);
  if (!force && !stale(k)) return Promise.resolve();
  return fetchDays([k], force);
}
// Im Hintergrund vorladen (Plan, Agenda): alle Tage, die noch fehlen oder veraltet sind, in einem Abruf (höchstens 31 Tage am Stück)
export function preloadWods(days) {
  if (!btwbReady()) return;
  const keys = [...new Set(days.map(isoOf))].filter(k => !busy.has(k) && stale(k) && !failed.has(k)).sort();
  for (let i = 0; i < keys.length;) { const start = keys[i], part = []; while (i < keys.length && (Date.parse(keys[i]) - Date.parse(start)) / 864e5 < 31) part.push(keys[i++]); fetchDays(part, false); }
}
