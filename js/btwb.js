// Beyond the Whiteboard (BTWB): das Workout of the Day der eigenen Box, über den offiziellen Widget-Dienst, mit dem Boxen das WOD auf ihrer Webseite zeigen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Schicht: wie teamup direkt über store, keine Oberfläche (die steht in wod.js). Schlüssel und Track liegen in den Einstellungen (btwbKey, btwbTrack), nie im Code.
import { getSetting, onStoreReload, readStore, saveLocal } from "store";
import { kept, serviceOn } from "services";
import { LOCALE, T, tr } from "i18n";

const API = "https://webwidgets.prod.btwb.com/webwidgets/wods";
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const btwbKey = () => String(getSetting("btwbKey", "")).trim();
export const btwbTrack = () => String(getSetting("btwbTrack", "")).trim().replace(/\s+/g, "");
export const btwbReady = () => serviceOn("btwb") && !!btwbKey() && /^\d+(,\d+)*$/.test(btwbTrack());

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

// ---------- Ergebnisse und Rangliste ----------
// Ergebnistext von BTWB → vergleichbarer Wert: { k: Art, v: Wert (größer = besser), txt } oder null (nur „Completed“, 0 Sekunden, leer)
export function parseResult(s) {
  const [a, b = ""] = String(s || "").replace(/^\*/, "").split("|").map(x => x.trim()), dec = n => String(Math.round(n * 10) / 10).replace(".", DEC);
  let m;
  if (a && (m = a.match(/^(?:(\d+) hours?)?\s*(?:(\d+) mins?)?\s*(?:(\d+) secs?)?$/))) {
    const sec = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0), h = Math.floor(sec / 3600);
    return sec ? { k: "time", v: -sec, txt: `${h ? h + ":" + pad(Math.floor(sec / 60) % 60) : Math.floor(sec / 60)}:${pad(sec % 60)}` } : null;
  }
  const reps = n => ({ txt: `${dec(n)} ${tr({ de: "Reps", en: "reps", he: "חזרות" })}` });
  if ((m = a.match(/^([\d.]+) rounds?(.*)$/))) { // angefangene Runde: Wiederholungen hinter den „+“
    const extra = [...m[2].matchAll(/\+\s*([\d.]+)/g)].reduce((x, y) => x + +y[1], 0), total = b.match(/^([\d.]+) reps/), v = +m[1] * 1e4 + extra;
    return v ? { k: "rounds", v, ...(total ? reps(+total[1]) : { txt: `${dec(+m[1])} ${tr({ de: "Rd.", en: "rds", he: "סיבובים" })}${extra ? " + " + dec(extra) : ""}` }) } : null;
  }
  const loads = [...`${b || a}`.matchAll(/([\d.]+)\s*(kg|lbs?)/g)].map(x => x[2] === "kg" ? +x[1] : Math.round(x[1] * .45359237 * 2) / 2), max = Math.max(0, ...loads); // Kraft: der schwerste Satz zählt
  if (max) return { k: "load", v: max, txt: `${String(max).replace(".", DEC)} kg` };
  if ((m = a.match(/^([\d.]+) reps/)) && +m[1]) return { k: "reps", v: +m[1], ...reps(+m[1]) };
  return null;
}
// Ergebnisse eines Teils ([Name, Text, Rx, Bestleistung]) → Rangliste einer Wertung, beste zuerst; gleicher Wert = gleicher Platz.
// For Time: wer fertig wurde (Zeit), steht vor denen mit Wiederholungen am Zeitlimit
const KIND = { time: 0, load: 0, rounds: 1, reps: 2 };
export function rankList(rows, rx = null, sex = "", sexFn = sexOf) {
  const seen = new Set(), list = rows.filter(r => (rx == null || !!r[2] === !!rx) && (!sex || sexFn(r[0]) === sex)).map(r => ({ name: r[0], rx: !!r[2], pr: !!r[3], ...(parseResult(r[1]) || { k: "" }) })).filter(r => r.k)
    .sort((a, b) => rankCmp(a, b) || a.name.localeCompare(b.name)).filter(r => !seen.has(r.name) && seen.add(r.name));
  list.forEach((r, i) => { const p = list[i - 1]; r.rank = p && p.k === r.k && p.v === r.v ? p.rank : i + 1; });
  return list;
}
export const rankCmp = (a, b) => KIND[a.k] - KIND[b.k] || b.v - a.v;
// Lohnt eine Rangliste? Bei „For Quality“ und Ähnlichem steht fast überall nur „Completed“
const ranked = rows => { const n = rankList(rows).length; return n > 1 && n >= rows.length / 3; };
// Geschlecht je Name ("m" | "w"): nur mit Anmeldung bei BTWB (unten), aus den Ergebnis-Seiten und nebenbei den Bestenlisten des Widgets (nur gut ein Drittel der Mitglieder).
// Nachschlagen kann nur die Android-App; über den Abgleich (SYNC_KEYS) kennt auch die Online-Version die Zuordnung. Angaben über andere Personen: eigener Schlüssel, nicht in Sicherungen (store.js NO_BACKUP), Abmelden leert ihn überall
const SEX = "btwb-sex", nameKey = n => String(n).trim().replace(/\s+/g, " ").toLowerCase();
let sexMap = {};
const loadSex = () => { try { sexMap = JSON.parse(readStore(SEX) || "{}") || {}; } catch { sexMap = {}; } };
loadSex(); onStoreReload(SEX, () => { loadSex(); redrawAll(); });
export function learnSex(pairs) { // [[Name, "m"|"w"]]
  let n = 0;
  for (const [name, s] of pairs) { const k = nameKey(name); if (k && sexMap[k] !== s) { sexMap[k] = s; n++; } }
  if (n) try { saveLocal(SEX, JSON.stringify(sexMap)); } catch {}
  return n;
}
export const btwbSex = () => getSetting("btwbSex", ""); // eigene Angabe (Einstellungen)
export const sexOf = name => (isMe(name) && btwbSex()) || sexMap[nameKey(name)] || "";
export const btwbMe = () => String(getSetting("btwbMe", "")).trim().replace(/\s+/g, " ");
export const isMe = name => !!btwbMe() && name.trim().replace(/\s+/g, " ").toLowerCase() === btwbMe().toLowerCase();
export const btwbNames = () => [...new Set(Object.values(cache).flatMap(c => c.entries).flatMap(e => e.r || []).map(r => r[0]))].sort((a, b) => a.localeCompare(b)); // Vorschläge für „Dein Name in BTWB“

// ---------- Freiwillige Anmeldung bei BTWB (nur Android-Hülle, BtwbPlugin.java) ----------
// Nur angemeldet zeigt BTWB, wer bei den Männern und wer bei den Frauen steht. Das Passwort sieht Hiutu nie; auf dem Gerät bleibt nur das Cookie der Anmeldung.
// Ohne Anmeldung stehen alle in einer Liste. Stand { at, lost }: angemeldet seit, abgelaufen am; nur auf diesem Gerät (nicht in SYNC_KEYS)
const LOGIN = "btwb-login", PAGES = "btwb-pages", AGAIN = 6 * 36e5;
const local = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }, keep = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch {} };
let login = local(LOGIN), pages = local(PAGES) || {}; // pages: Ergebnis-Seite → zuletzt geladen
const shellBtwb = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Btwb;
export const canLogin = () => !!shellBtwb();
export const btwbLogin = () => login;
export async function btwbSignIn(texts) {
  const url = Object.keys(cache).sort().reverse().flatMap(k => cache[k].entries).find(e => e.u)?.u; // gilt eine frühere Anmeldung noch, braucht es das Fenster nicht (BTWB zeigt seine Anmeldeseite auch Angemeldeten)
  if (!(url && (await shellBtwb().page({ url })).state === "ok") && !(await shellBtwb().login(texts)).ok) return false;
  login = { at: Date.now() }; pages = {}; keep(LOGIN, login); keep(PAGES, null);
  lookup(Object.keys(cache)); redrawAll();
  return true;
}
export async function btwbSignOut() { await shellBtwb().logout(); login = null; sexMap = {}; pages = {}; past = {}; [LOGIN, PAGES, PAST].forEach(k => keep(k, null)); if (readStore(SEX)) saveLocal(SEX, "{}"); redrawAll(); }
// Reicht die Zuordnung für getrennte Listen? Höchstens jeder Zehnte darf fehlen, sonst stehen lieber alle in einer Liste
export const enoughKnown = (names, sexFn = sexOf) => names.filter(n => !sexFn(n)).length <= names.length / 10;
export const sexReady = parts => (!!login || Object.keys(sexMap).length > 0) && enoughKnown([...new Set(parts.flatMap(p => p.rows ? rankList(p.rows).map(r => r.name) : []))]);
// Ergebnis-Seite (angemeldet) → [[Name, "m"|"w"]]: je Platz eine Liste, zuerst der Mann, dann die Frau; ein leerer Platz ist ein leeres li
export const parseResultPage = html => [...new DOMParser().parseFromString(String(html || ""), "text/html").querySelectorAll("#list-results ul.leaderboard")]
  .flatMap(ul => [...ul.children].filter(x => x.tagName === "LI").slice(0, 2).map((li, i) => [li.querySelector(".user_name")?.textContent.trim() || "", i ? "w" : "m"])).filter(x => x[0]);
// Nachsehen nur, wenn in einer Rangliste ein unbekannter Name steht; eine Seite nach der anderen, dieselbe frühestens nach sechs Stunden wieder
const queue = new Set();
let looking = false;
const redrawAll = () => Object.keys(cache).forEach(k => listeners.forEach(fn => fn(k)));
async function lookup(keys) {
  if (!login || login.lost || !shellBtwb()) return;
  keys.forEach(k => queue.add(k));
  if (looking) return;
  looking = true;
  let n = 0;
  try {
    while (queue.size && login && !login.lost) {
      const k = [...queue].sort().at(-1); queue.delete(k); // die neuesten Tage zuerst
      for (const e of cache[k]?.entries || []) {
        if (!e.u || !e.r || !ranked(e.r) || Date.now() - (pages[e.u] || 0) < AGAIN || !rankList(e.r).some(r => !sexOf(r.name))) continue;
        const r = await shellBtwb().page({ url: e.u + (e.u.includes("?") ? "&" : "?") + "p=" });
        if (!login) return;
        if (r.state === "login") { login = { ...login, lost: Date.now() }; keep(LOGIN, login); redrawAll(); return; }
        if (r.state !== "ok") return; // keine Verbindung: beim nächsten Öffnen
        n += learnSex(parseResultPage(r.html));
        pages[e.u] = Date.now(); keep(PAGES, Object.fromEntries(Object.entries(pages).slice(-150)));
        await new Promise(x => setTimeout(x, 300));
      }
    }
  } catch {} finally { looking = false; queue.clear(); if (n && login) redrawAll(); }
}

// ---------- Letztes Mal: das jüngste eigene Ergebnis zu genau diesem Workout (nur mit Anmeldung, nur Android-Hülle) ----------
// Jedes Workout hat bei BTWB eine feste Nummer; seine Seite zeigt angemeldet den eigenen Verlauf. Die Rangliste jenes Tages kommt wie immer über das Widget.
// Nur auf diesem Gerät, 30 Tage nach dem letzten Abruf weg: { Nummer: { at, name, list: [[Tag, Text, Rx, Last]], days: { Tag: Ergebnisse } } }, neueste zuerst
const PAST = "btwb-past";
let past = Object.fromEntries(Object.entries(local(PAST) || {}).filter(([, p]) => Date.now() - p.at < 30 * 864e5));
export const workoutId = u => /\/workouts\/(\d+)/.exec(u || "")?.[1] || "";
export function parsePast(html) {
  const txt = el => (el?.textContent || "").trim().replace(/\s+/g, " ");
  const lis = [...new DOMParser().parseFromString(String(html || ""), "text/html").querySelectorAll("#workout-history-list > li.workout_session")];
  const list = lis.map(li => {
    const d = new Date(txt(li.querySelector(".post-privacy-text"))), [, res = "", rx = ""] = /^(.*?)(?:\s*\|\s*((?:Not )?Rx'd))?$/.exec(txt(li.querySelector(".item_title b"))) || [];
    const loads = [...new Set([...(li.querySelector(".workout-description")?.textContent || "").matchAll(/([\d.]+) kg\b/g)].map(m => m[1]))]; // eine einzige Last im ganzen Workout: die nennt „60 kg“
    return isNaN(d) ? null : [isoOf(d), res.slice(0, 200), rx === "Rx'd" ? 1 : 0, loads.length === 1 ? loads[0].replace(".", DEC) + " kg" : ""];
  }).filter(Boolean).sort((a, b) => b[0].localeCompare(a[0]));
  return { name: txt(lis[0]?.querySelector(".user_name")), list };
}
// Verlauf → letztes Mal vor dem Tag k: { d, name, rx, ld, rows, …parseResult } oder null. Fehlt man in der Rangliste jenes Tages (anderer Ort, nicht im Widget), steht das eigene Ergebnis allein oder zusätzlich da
export function lastTime(p, k) {
  const h = p?.list.find(x => x[0] < k && parseResult(x[1]));
  if (!h) return null;
  const [d, res, rx, ld] = h, day = p.days?.[d] || [], rows = ranked(day) ? day : [], name = btwbMe() || p.name, r = parseResult(res);
  return { d, name, rx, ld: r.k === "load" ? "" : ld, ...r, rows: rows.some(x => nameKey(x[0]) === nameKey(name)) ? rows : [...rows, [name, res, rx, 0]] };
}
// Teile eines Tages: Solange noch keiner ein Ergebnis hat, steht im Ranking das vom letzten Mal (old); danach nur noch das des Tages, das eigene frühere bleibt als last
export const withPast = parts => parts.some(p => p.rows) ? parts : parts.map(p => p.last ? { ...p, rows: p.last.rows, old: p.last.d } : p);
const pastQ = new Set();
let pasting = false;
async function lookPast(keys) {
  if (!login || login.lost || !shellBtwb()) return;
  keys.forEach(k => pastQ.add(k));
  if (pasting) return;
  pasting = true;
  const page = async url => { // null: keine Verbindung oder abgelaufen
    const r = await shellBtwb().page({ url });
    if (r.state === "login" && login) { login = { ...login, lost: Date.now() }; keep(LOGIN, login); redrawAll(); }
    await new Promise(x => setTimeout(x, 300));
    return login && r.state === "ok" ? r.html : null;
  };
  try {
    for (const k of pastQ) {
      pastQ.delete(k);
      let news = false;
      for (const e of cache[k]?.entries || []) {
        const id = workoutId(e.u), p = past[id]; if (!id) continue;
        if (!p || (p.at < dayEnd(k) && Date.now() - p.at > 864e5)) { // einmal am Tag, bis der Tag vorbei ist
          const html = await page(e.u); if (html == null) { if (!login || login.lost) return; continue; }
          past[id] = { at: Date.now(), ...parsePast(html), days: p?.days || {} }; news = true;
        }
        const d = lastTime(past[id], k)?.d; if (!d || past[id].days[d]) continue;
        try { const x = (cache[d]?.entries || entriesOf(await askWods(d, 1), d)).find(x => workoutId(x.u) === id); past[id].days[d] = x?.r || []; news = true; } catch { continue; }
        if (ranked(past[id].days[d]) && past[id].days[d].some(r => !sexOf(r[0]))) { // Männer und Frauen jenes Tages
          const html = await page(e.u.replace(/([?&][se]d=)[^&]*/g, "$1" + d) + "&p="); if (html) learnSex(parseResultPage(html));
        }
      }
      if (news && login) { keep(PAST, past); listeners.forEach(fn => fn(k)); }
    }
  } catch {} finally { pasting = false; pastQ.clear(); }
}

// ---------- Schlüssel und Track aus der WOD-Seite der Box lesen (Ausfüllhilfe in den Einstellungen) ----------
// Seitenquelltext → { key, track } (leer, was fehlt). Boxen binden das Widget mit data-api_key und data-track_ids ein, mit oder ohne Anführungszeichen
export function parseBtwbPage(html) {
  const s = String(html || "").replace(/&quot;/g, '"');
  const key = /data-api_key\s*=\s*["']?([\w-]{8,})/i.exec(s)?.[1] || "", track = [...s.matchAll(/data-track_ids\s*=\s*(?:"([\d,\s]+)"|'([\d,\s]+)'|([\d,]+))/gi)].flatMap(m => (m[1] || m[2] || m[3]).split(",")).map(x => x.trim()).filter(Boolean);
  return { key, track: [...new Set(track)].join(",") };
}
// Fremde Seiten darf nur die Android-Hülle lesen (natives HTTP); im Browser sperrt CORS die meisten
async function pageText(url) {
  const H = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.CapacitorHttp;
  if (H) { const r = await H.get({ url, responseType: "text", connectTimeout: 12000, readTimeout: 12000 }); if (r.status >= 400) throw new Error("status"); return String(r.data || ""); }
  let r; try { r = await fetch(url, { signal: AbortSignal.timeout(12000) }); } catch { throw new Error("browser"); }
  if (!r.ok) throw new Error("status");
  return r.text();
}
// Adresse (oder eingefügter Quelltext) → { key, track }; steht auf der Seite nichts, bis zu vier Unterseiten derselben Webseite, die nach WOD klingen. Fehler: "url" | "browser" | "status" | "none"
export async function findBtwb(input, load = pageText) {
  const s = String(input || "").trim(), ok = x => x.key && x.track;
  if (s.includes("<")) { const x = parseBtwbPage(s); if (ok(x)) return x; throw new Error("none"); }
  let url; try { url = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); if (!url.hostname.includes(".")) throw 0; } catch { throw new Error("url"); }
  const html = await load(url.href), first = parseBtwbPage(html);
  if (ok(first)) return first;
  const links = [...html.matchAll(/href\s*=\s*["']?([^"'\s>]+)/gi)].map(m => { try { return new URL(m[1].replace(/&amp;/g, "&"), url); } catch { return null; } })
    .filter(u => u && u.host === url.host && /^https?:$/.test(u.protocol) && /wod|workout/i.test(u.pathname) && !/\.\w{2,4}$/.test(u.pathname)).map(u => u.origin + u.pathname);
  for (const l of [...new Set(links)].filter(l => l !== url.origin + url.pathname).slice(0, 4)) { const x = await load(l).then(parseBtwbPage, () => ({})); if (ok(x)) return x; }
  throw new Error("none");
}

// ---------- Abruf und Zwischenspeicher (lokal, nicht abgeglichen) ----------
// Zwischenspeicher je Tag: { "2026-12-22": { at, entries: [{ t, name, desc, r, u }] } }; r = Ergebnisse [Name, Text, Rx, Bestleistung], u = Ergebnis-Seite bei BTWB.
// Abgerufen zwei Tage nach Ende des Tages (Nachzügler tragen später ein): endgültig; sonst frischt ein Abruf nach 15 Minuten auf.
// „-5“: mit Adresse der Ergebnis-Seite. „-4“: Geschlecht steht nicht mehr hier, sondern in btwb-sex. „-3“: seit der Rangliste mit Ergebnissen. „-2“: die erste Fassung hat wegen falscher Zählrichtung (days zählt rückwärts) Tage leer gespeichert; der alte Speicher wird verworfen.
const CACHE = "btwb-cache-5", FRESH = 15 * 60e3;
let cache = {};
try { cache = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(CACHE) || "{}") || {}).filter(([k]) => kept(k))); ["btwb-cache", "btwb-cache-2", "btwb-cache-3", "btwb-cache-4"].forEach(k => localStorage.removeItem(k)); } catch { cache = {}; }
const saveCache = () => {
  try { localStorage.setItem(CACHE, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([k]) => kept(k))))); } catch {} // ältere Tage bleiben nur bis zum Neuladen im Speicher
};
export function resetBtwb() { cache = {}; past = {}; keep(PAST, null); failed.clear(); saveCache(); } // anderer Schlüssel oder Track: alles neu holen
const busy = new Map(), failed = new Map(), listeners = [];
export const onWod = fn => { listeners.push(fn); };
// Stand eines Tages für einen Termin: ok (Teile), later (noch nichts veröffentlicht), none (vergangen, nichts da), loading, off (keine Verbindung, nichts gespeichert)
export function wodState(day, kind) {
  const k = isoOf(day), c = cache[k];
  if (c) { const es = ofKind(c.entries, kind), parts = withPast(parseWod(es).map((p, i) => { const last = lastTime(past[workoutId(es[i].u)], k); return { ...p, ...(es[i].r && ranked(es[i].r) && { rows: es[i].r }), ...(last && { last }) }; })); return parts.length ? { state: "ok", parts } : { state: k < isoOf(new Date()) ? "none" : "later" }; }
  if (busy.has(k)) return { state: "loading" };
  if (failed.has(k)) return { state: "off", again: failed.get(k) > 1 };
  return { state: "loading" };
}
// Ein Abruf für mehrere Tage am Stück (date + days); jeder Tag bekommt seinen Eintrag im Zwischenspeicher, auch ohne Workout.
// force: auf Wunsch („Tippen zum Laden“) – zählt als neuer Versuch („Weiterhin keine Verbindung“); Abrufe im Hintergrund zählen nicht mit.
const dayEnd = k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + 1).getTime();
const stale = k => !cache[k] || (cache[k].at < dayEnd(k) + 2 * 864e5 && Date.now() - cache[k].at >= FRESH); // erst zwei Tage nach Ende des Tages abgerufen gilt als endgültig
const resultsOf = w => {
  if (login) learnSex([...(w?.wod_leaderboard?.male_results || []).map(r => [r.member_name, "m"]), ...(w?.wod_leaderboard?.female_results || []).map(r => [r.member_name, "w"])]);
  return (w?.wod_recent_results || []).map(r => [r.member_name || "", String(r.result || "").slice(0, 200), r.is_prescribed ? 1 : 0, r.is_personal_record ? 1 : 0]).filter(r => r[0]);
};
// Widget-Dienst fragen: date ist der letzte Tag, days zählt von dort aus rückwärts
async function askWods(date, days, results = true) {
  const n = results ? "100" : "0", q = new URLSearchParams({ sections: "all", track_ids: btwbTrack(), date: date.split("-").map(Number).join("-"), days: String(days), activity_length: n, leaderboard_length: n });
  const r = await fetch(`${API}?${q}`, { cache: "no-store", headers: { Authorization: `Bearer ${btwbKey()}`, Accept: "application/vnd.btwb.v1.webwidgets+json" } });
  if (!r.ok) throw new Error("Antwort " + r.status);
  return (await r.json()).wodsets || [];
}
const entriesOf = (sets, k) => sets.filter(s => s.date === k).flatMap(s => s.entries || []).map(e => ({ t: e.wod_title || "", name: e.workout?.workout_name || "", desc: e.workout?.workout_description || "", r: resultsOf(e.workout), u: /^https:\/\/www\.beyondthewhiteboard\.com\//.test(e.workout?.wod_results_url || "") ? e.workout.wod_results_url : "" }));
function fetchDays(keys, force) {
  keys = [...new Set(keys)].sort();
  const first = keys[0];
  const span = Math.round((Date.UTC(+keys.at(-1).slice(0, 4), +keys.at(-1).slice(5, 7) - 1, +keys.at(-1).slice(8, 10)) - Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8, 10))) / 864e5) + 1;
  const p = (async () => {
    try {
      const sets = await askWods(keys.at(-1), span, first <= isoOf(new Date())), at = Date.now(); // Ergebnisse gibt es erst ab heute
      for (const k of keys) {
        const entries = entriesOf(sets, k);
        cache[k] = { at, entries }; failed.delete(k);
      }
      saveCache();
    } catch {
      for (const k of keys) if (!cache[k]) failed.set(k, force ? (failed.get(k) || 0) + 1 : Math.max(1, failed.get(k) || 0)); // mit gespeicherter Kopie bleibt die Kopie stehen
    } finally { keys.forEach(k => busy.delete(k)); }
    keys.forEach(k => listeners.forEach(fn => fn(k)));
    lookup(keys); lookPast(keys.length === 1 ? keys : keys.filter(k => k >= isoOf(new Date()))); // vorab nur für heute und später, sonst beim Öffnen des Termins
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
  if (!force && !stale(k)) { lookup([k]); lookPast([k]); return Promise.resolve(); }
  return fetchDays([k], force);
}
// Im Hintergrund vorladen (Plan, Agenda): alle Tage der letzten 30, die noch fehlen oder veraltet sind (ältere erst beim Öffnen des Termins), in einem Abruf (höchstens 31 Tage am Stück)
export function preloadWods(days) {
  if (!btwbReady()) return;
  const keys = [...new Set(days.map(isoOf))].filter(k => kept(k) && !busy.has(k) && stale(k) && !failed.has(k)).sort();
  for (let i = 0; i < keys.length;) { const start = keys[i], part = []; while (i < keys.length && (Date.parse(keys[i]) - Date.parse(start)) / 864e5 < 31) part.push(keys[i++]); fetchDays(part, false); }
}
