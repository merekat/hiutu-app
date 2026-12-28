// Spracheingabe, Logik ohne Oberfläche: gesprochenen Satz in Felder zerlegen (parseVoice), Folgesätze zusammenführen (mergeVoice)
// und Fehlendes aus früheren Einträgen bzw. Wortlisten ergänzen (guessVoice). Die Oberfläche (Sprechblase) steht in dictate.js und sheet.js.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ohne KI: feste Muster je Sprache. Was keinem Muster gehört und kein Füllwort ist, wird Titel.
import { addDays, EXTRA, isoDay, mins, pad2, TASKS } from "core";
import { isPost, whoKind } from "contacts";
import { LANG } from "i18n";
// Welche Erkennung live läuft. Deutsch: Google-Dienst (auf dem Gerät gehen die Minuten verloren: „12 Uhr“ statt „12:30“, deine Aufnahmen vom 2026-12-24); Englisch: auf dem Gerät (weniger Fehler); Hebräisch: nur Google. voice-ondevice = "on" bzw. "0" schaltet um
// Kölner Phonetik: Wörter, die im Deutschen gleich klingen, bekommen denselben Code („Odet“, „Odit“, „Oded“ → 022)
export function phonetic(word) {
  const w = word.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "s").replace(/ph/g, "f").replace(/[^a-z]/g, "");
  let out = "";
  for (let i = 0; i < w.length; i++) {
    const c = w[i], p = w[i - 1] || "-", n = w[i + 1] || "-"; // „-“: Wortrand (passt in keine Buchstabenliste)
    let d;
    if ("aeijouy".includes(c)) d = "0";
    else if (c === "h") d = "";
    else if (c === "b") d = "1";
    else if (c === "p") d = n === "h" ? "3" : "1";
    else if ("dt".includes(c)) d = "csz".includes(n) ? "8" : "2";
    else if ("fvw".includes(c)) d = "3";
    else if ("gkq".includes(c)) d = "4";
    else if (c === "c") d = i === 0 ? ("ahkloqrux".includes(n) ? "4" : "8") : ("sz".includes(p) ? "8" : "ahkoqux".includes(n) ? "4" : "8");
    else if (c === "x") d = "ckq".includes(p) ? "8" : "48";
    else if (c === "l") d = "5";
    else if ("mn".includes(c)) d = "6";
    else if (c === "r") d = "7";
    else if ("sz".includes(c)) d = "8";
    else d = "";
    out += d;
  }
  return out.replace(/(.)\1+/g, "$1").replace(/(?!^)0/g, "");
}
// Bekannte Namen (Kalender, Listen, frühere Titel und Orte) gegen Hörfehler: klingt ein Wort (oder zwei Wörter zusammen) wie ein bekannter Eigenname, gilt der Name
// („Odet“ → „Oded“, „Mail Prep“ → „Meal Prep“, „in Durance“ → „Endurance“). Nur groß geschriebene Namen und Codes ab 3 Stellen (kurze Codes passen auf zu vieles)
export function fixNames(text, names) {
  const known = new Map(), have = new Set();
  for (const n of names || []) {
    const ws = String(n).split(/[^\p{L}]+/u).filter(Boolean);
    ws.forEach(w => have.add(w.toLowerCase()));
    if (!ws.length || ws.length > 2 || ws[0][0] !== ws[0][0].toUpperCase() || ws[0][0] === ws[0][0].toLowerCase()) continue;
    const code = ws.map(phonetic).join(" ");
    if (code.replace(/ /g, "").length >= 3 && ws.join("").length >= 4 && !known.has(code)) known.set(code, ws.join(" "));
    if (ws.length === 1 && code.length >= 3) known.set("+" + code, ws[0]); // für zwei gehörte Wörter, die zusammen klingen wie der Name
  }
  const toks = [...text.matchAll(/\p{L}+/gu)];
  const out = [];
  let last = 0;
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], b = toks[i + 1], wa = a[0], gap = b ? text.slice(a.index + wa.length, b.index) : "";
    const pick = (code, words) => { const k = known.get(code); if (!k || !words.some(w => !have.has(w.toLowerCase()))) return null; const x = words.join("").toLowerCase(), y = k.replace(/ /g, "").toLowerCase(); return !x.startsWith(y) && !y.startsWith(x) && dist(x, y) <= Math.max(2, Math.floor(y.length * .4)) ? k : null; }; // gleicher Klang reicht nicht („checken“ ≠ „Kochen“, „Uhr Beate“ ≠ „Arbeit“): auch ähnlich geschrieben; bloß andere Endung („Seminar“/„Seminare“, „Termine“/„Termin“) bleibt, wie gesagt
    let hit = null, n = 1;
    if (b && /^\s+$/.test(gap)) { hit = pick(phonetic(wa) + " " + phonetic(b[0]), [wa, b[0]]) || pick("+" + phonetic(wa + b[0]), [wa, b[0]]); if (hit) n = 2; }
    if (!hit && wa.length >= 3) hit = pick(phonetic(wa), [wa]);
    if (!hit) continue;
    const end = n === 2 ? b.index + b[0].length : a.index + wa.length;
    out.push(text.slice(last, a.index), hit); last = end; i += n - 1;
  }
  out.push(text.slice(last));
  return out.join("");
}
// ---------- Person aus den Kontakten im gesprochenen Satz ----------
// „at Tatjana“ (auch als „ät“, „add“, „@“ verstanden) nennt ausdrücklich einen Kontakt: Dann wird auch ein falsch verstandener Name berichtigt („at Tatiana Lirchbaumer“ → Tatjana Lerchbaumer).
// Ohne „at“: ein ganzer Name immer; ein Vor-, Nach- oder Spitzname nur mit einem Wort wie „anrufen“, „mailen“, „Brief“, „besuchen“. Mehrere Treffer oder bloß Ähnliches werden nur vorgeschlagen
const AT_SAID = /^(?:at|ät|äd|ett|et|add|ad|edd|ed|att|klammeraffe|affenschwanz|strudel|שטרודל|כרוכית)$/iu;
const NEAR = /^(?:bei|beim|zu|zum|zur|mit|für|an|at|to|with|for|אצל|אל|עם|herrn?|frau|mr|mrs|ms)$/iu;
const NO_NAME = /^(?:dr|prof|herrn?|frau|mr|mrs|ms|der|die|das|und|and|von|van|de)$/iu;
const TOKEN = "Qxkontaktq"; // steht beim Zerlegen für den Namen, damit nichts davon als Tag, Ort oder Füllwort gilt
let nameIdx = { of: null, list: [] };
const nameWord = w => ({ w, low: norm(w), ph: phonetic(w) });
function indexNames(names) {
  if (nameIdx.of !== names) nameIdx = { of: names, list: names.map(n => ({ n, ws: (n.match(/\p{L}+/gu) || []).filter(w => w.length > 1 && !NO_NAME.test(w)).map(nameWord) })).filter(x => x.ws.length) };
  return nameIdx.list;
}
// Abstand zweier Wörter: 0 = gleich, sonst Zahl der Abweichungen, -1 = etwas anderes; loose: der Rest des Namens stimmte schon
function wordGap(a, b, loose) {
  if (a.low === b.low) return 0;
  const n = Math.max(a.low.length, b.low.length);
  if (Math.min(a.low.length, b.low.length) < 4 || Math.abs(a.low.length - b.low.length) > n / 2) return -1;
  const same = a.ph.length > 1 && a.ph === b.ph, d = dist(a.low, b.low);
  return same && d <= Math.max(2, Math.floor(n * .4)) || n >= 6 && d === 1 || loose && a.ph[0] === b.ph[0] && d <= Math.floor(n * .4) ? d : -1;
}
function findSpoken(text, names) {
  const toks = [...text.matchAll(/\p{L}+/gu)].map(m => ({ ...nameWord(m[0]), a: m.index, b: m.index + m[0].length }));
  const kindWord = t => !!t && !!whoKind(t.w), cap = t => !!t && t.w[0] !== t.w[0].toLowerCase(), noCase = t => t.w[0].toLowerCase() === t.w[0].toUpperCase();
  const spaced = (x, y) => /^[\s-]+$/.test(text.slice(x.b, y.a));
  const hits = [];
  // ein Namenswort ab Wort i: { gap, k: verbrauchte Wörter }; auch in zwei Teilen gehört („Lerch Baumer“)
  const at = (i, w, loose) => {
    const t = toks[i]; if (!t) return null;
    let gap = wordGap(t, w, loose); if (gap >= 0) return { gap, k: 1 };
    const u = toks[i + 1];
    if (u && spaced(t, u) && w.low.length >= 6) { gap = wordGap(nameWord(t.w + u.w), w, false); if (gap >= 0) return { gap: gap + 1, k: 2 }; }
    return null;
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], prev = toks[i - 1], sign = /@\s*$/.test(text.slice(prev?.b ?? 0, t.a)), said = !sign && !!prev && AT_SAID.test(prev.w) && spaced(prev, t);
    const mark = sign || said, from = sign ? text.lastIndexOf("@", t.a) : said ? prev.a : t.a;
    if (!mark && !cap(t) && !noCase(t)) continue;
    for (const { n, ws } of indexNames(names)) {
      const first = ws[0], last = ws.at(-1), add = (lv, gap, k) => hits.push({ n, lv, gap, a: t.a, b: toks[i + k - 1].b, from, i, k, mark });
      let whole = false;
      if (ws.length > 1) for (const [x, y] of [[first, last], [last, first]]) { // Vor- und Nachname, auch umgekehrt; mittlere Namen dürfen fehlen
        const p = at(i, x, false); if (!p) continue;
        let j = i + p.k; if (ws.length > 2 && toks[j] && ws.slice(1, -1).some(w => wordGap(toks[j], w, false) >= 0) && toks[j + 1]) j++;
        const q = at(j, y, true); if (!q) continue;
        add(p.gap + q.gap ? 3 : 4, p.gap + q.gap, j - i + q.k); whole = true; break;
      }
      if (whole || kindWord(t)) continue;
      const one = at(i, first, false), two = ws.length > 1 ? at(i, last, false) : null;
      const x = one && (!two || one.gap <= two.gap) ? one : two; if (!x) continue;
      // „Tatjana Meier“ ist nicht Tatjana Lerchbaumer, „Praxis Weber“ nicht Jan Weber: dann nur ein Vorschlag
      const nb = x === one ? toks[i + x.k] : prev, odd = nb && !(x !== one && (mark || NEAR.test(nb.w))) && cap(nb) && !kindWord(nb);
      add(x.gap ? 1 : odd ? 1.5 : 2, x.gap, x.k);
    }
  }
  if (!hits.length) return null;
  const ok = hits.filter(h => {
    if (h.mark || h.lv >= 3) return true;
    const kind = whoKind(text.slice(0, h.a) + " " + text.slice(h.b)); if (!kind) return false;
    return kind !== "ort" || isPost(text) || /besuch|visit|לבקר|ביקור/iu.test(text) || !!toks[h.i - 1] && NEAR.test(toks[h.i - 1].w); // „Auto zur Inspektion“ meint nicht den Kontakt „Auto Müller“
  });
  if (!ok.length) return null;
  const rank = h => (h.mark ? 100 : 0) + h.lv * 10 - h.gap;
  ok.sort((x, y) => rank(y) - rank(x));
  const top = ok[0], same = ok.filter(h => h.a === top.a && rank(h) === rank(top)), list = [...new Set(same.map(h => h.n))];
  const sure = list.length === 1 && (top.lv >= 2 || top.mark && top.lv === 1);
  const prep = /(\p{L}+)\s*$/u.exec(text.slice(0, top.from))?.[1] || "";
  let from = top.from;
  if (LANG === "en" && top.mark && text[from] !== "@" && /^at$/i.test(text.slice(from, from + 2)) && !whoKind(text.slice(0, from) + " " + text.slice(top.b))) from = top.a; // englisch „dinner at Anna“: „at“ gehört zum Satz
  return { text: text.slice(0, from) + TOKEN + text.slice(top.b), q: text.slice(top.a, top.b), prep: NEAR.test(prep) ? prep : "", ...(sure ? { n: list[0] } : { l: [...new Set(ok.filter(h => h.a === top.a && h.b === top.b).map(h => h.n))].slice(0, 4) }) };
}
// Satz zerlegen (parse) und die Person darin mitgeben: f.who = { q, prep } mit q = Name aus den Kontakten, oder f.maybe = { q, l, prep } mit q = Gehörtem und l = Namen zur Auswahl
export function speakPerson(text, names, parse) {
  const h = names?.length ? findSpoken(text, names) : null;
  if (!h) return parse(text);
  const p = parse(h.text), name = h.n || h.q, put = s => s.split(TOKEN).join(name);
  if (![p.f.title, p.f.loc].some(x => x?.includes(TOKEN))) return parse(text); // der Name wäre verloren gegangen
  const t = p.f.title;
  if (h.prep && t?.includes(" " + TOKEN) && !t.toLowerCase().includes(h.prep.toLowerCase() + " " + TOKEN.toLowerCase())) p.f.title = t.replace(TOKEN, h.prep + " " + TOKEN); // „Brief schreiben an Tatjana“, „Ruf Tatjana an“: Das kleine Wort fiele sonst als Füllwort weg
  else if (t?.endsWith(TOKEN) && /^\s+an(?!\p{L})/iu.test(h.text.split(TOKEN)[1])) p.f.title += " an";
  for (const k of ["title", "loc", "note"]) if (p.f[k]) p.f[k] = put(p.f[k]);
  p.segs = p.segs.map(x => ({ ...x, t: put(x.t) }));
  if (h.n) { p.f.who = { q: name, prep: h.prep }; p.f.maybe = undefined; } else p.f.maybe = { q: name, l: h.l, prep: h.prep };
  return p;
}
// Felder mit der Person n: Der Name steht im Titel, auch wenn „bei Tatjana“ als Ort verstanden wurde
export function withPerson(f, { q, prep }, n) {
  if (f.title?.includes(q)) return { ...f, title: f.title.replace(q, n) };
  if (f.loc?.includes(q)) return { ...f, title: [f.title, prep, n].filter(Boolean).join(" "), loc: undefined };
  return f;
}
export const voiceOnDevice = () => { const v = localStorage.getItem("voice-ondevice"); return LANG === "en" ? v !== "0" : LANG === "de" && v === "on"; };
import { norm } from "icons";

const B = "(?<![\\p{L}\\p{N}])", E = "(?![\\p{L}\\p{N}])"; // Wortgrenzen auch für Umlaute und Hebräisch (\b kennt nur a–z)
const alt = o => Object.keys(o).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

// ---------- Wörter je Sprache ----------
const DE = {
  num: { ein: 1, eine: 1, einen: 1, einer: 1, eins: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, "zwölf": 12, "fünfzehn": 15, zwanzig: 20, "dreißig": 30, vierzig: 40, "fünfundvierzig": 45, neunzig: 90, halbe: .5, halben: .5, "eine halbe": .5, "einer halben": .5, "eine dreiviertel": .75, dreiviertel: .75, anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5, "dreizehn": 13, vierzehn: 14, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, einundzwanzig: 21, zweiundzwanzig: 22, dreiundzwanzig: 23, vierundzwanzig: 24, "fünfundzwanzig": 25, "fünfunddreißig": 35, "fünfzig": 50, "fünfundfünfzig": 55 },
  unit: { min: 1, "min.": 1, minute: 1, minuten: 1, std: 60, "std.": 60, stunde: 60, stunden: 60, tag: 1440, tage: 1440, tagen: 1440, woche: 10080, wochen: 10080, viertelstunde: 15, dreiviertelstunde: 45 },
  wd: { sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonnabend: 6 },
  wdPl: { sonntags: 0, montags: 1, dienstags: 2, mittwochs: 3, donnerstags: 4, freitags: 5, samstags: 6 },
  month: { januar: 1, "jänner": 1, februar: 2, "märz": 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 },
  rel: { heute: 0, morgen: 1, "übermorgen": 2, "am kommenden tag": 1, "am nächsten tag": 1, "am folgenden tag": 1, "nächsten tag": 1, "kommenden tag": 1, "in zwei tagen": 2 },
  relPart: "früh|morgen|vormittag|mittag|nachmittag|abend|nacht", relAm: "früh|morgen|vormittag|mittag",
  every: "jeden|jede|jedes|alle",
  repWord: { "täglich": "daily", "wöchentlich": "weekly", monatlich: "monthly", "jährlich": "yearly" }, repTail: "wiederholen|wiederholt|wiederholend", repPre: "(?:(?:und|der|die|das|er|sie|es|soll|sollte)\\s+)*sich", // „der sich alle zwei Tage wiederholt“
  chatter: "die uhrzeit ist|uhrzeit ist|uhrzeit|die anfangszeit ist|anfangszeit ist|anfangszeit|die startzeit ist|startzeit ist|wie ich sagte|wie ich schon sagte|wie gesagt|ich sage dir|ich sag dir|sag ich dir|ich sage mal|sagen wir mal|sagen wir|und zwar|na ja|nun ja|ach ja|ach so|ähm|äh|öhm|hm|okay|ok|genau|eigentlich|irgendwie|sozusagen|quasi|bitte|danke|ich hätte gern|ich hätte gerne|ich möchte|ich will|mach mal|mach bitte|trag ein|trage ein|eintragen|bitte eintragen|leg an|lege an|anlegen|erstelle|erstell|speicher|speichern|neuer eintrag|einen neuen|eine neue|trag mal ein|trag bitte ein|trag mir ein|trage mir ein|trag mal|kannst du mir bitte|kannst du bitte|kannst du mir|kannst du|könntest du|würdest du|mach mir bitte|mach mir|einen eintrag für|einen eintrag|eintrag für|setz mir bitte|setz mir|setze mir|noch schnell|wir treffen uns|ich treffe mich|ich habe|ich hab|wir haben|es gibt",
  noRep: "keine wiederholung|ohne wiederholung|nicht wiederholen|wiederholen nie|wiederholung nie|nur einmal|einmalig",
  repUnit: { tag: "daily", woche: "weekly", monat: "monthly", jahr: "yearly", tage: "d", wochen: "w", monate: "m", morgen: "daily", abend: "daily", werktag: "1w:12345", wochentag: "1w:12345" },
  on: "am|an|diesen|kommenden|nächsten|den",
  at: "um|ab|gegen",
  from: "von",
  to: "bis|die endzeit ist|endzeit ist|endzeit",
  oclock: "uhr",
  half: "halb",
  pm: "nachmittags|abends|am nachmittag|am abend|heute abend",
  am: "morgens|vormittags|früh|am morgen|am vormittag|nachts|in der nacht",
  midnight: "mitternacht|um mitternacht", past: "nach", toH: "vor", quarter: "viertel", threeQ: "dreiviertel",
  noon: "mittags",
  noonAt: "mittags|zu mittag|am mittag|um mittag",
  forDur: "für|dauert|dauer|geht|dauert etwa|dauert ungefähr|dauert circa",
  before: "vorher|davor|früher|im voraus|vor beginn|vor dem termin|vor dem start|vor start|vor(?=\\s+(?:erinner|benachrichtig|informier|bescheid|meld))",
  remindWord: "erinnern|erinnere mich|benachrichtigen|benachrichtige mich|informieren|informiere mich|bescheid geben|bescheid sagen|melden", please: "bitte|mich",
  noNotify: "keine benachrichtigung|ohne benachrichtigung|keine erinnerung|ohne erinnerung|nicht erinnern|nicht benachrichtigen|keine meldung|ohne meldung|keinen alarm|ohne alarm|kein alarm",
  atStart: "zur startzeit|zum start|zum beginn|pünktlich|zu beginn",
  note: "notiz|anmerkung|hinweis",
  // Subtasks: jedes dieser Wörter beginnt in der Notiz eine neue Zeile mit Strich; many = Mehrzahl (dort trennt auch das Komma); lead = was davor dazugehört
  sub: "(?:sub|sab|sup|unter|teil)[- ]?(?:tasks?|tas|aufgaben?)|unterpunkte?|teilschritte?|unterschritte?|zwischenschritte?|stichpunkte?|listenpunkte?|aufzählungspunkte?|checkpunkte?|unterthemen|unterthema|spiegelstriche?|checkbox(?:en)?", subMany: "s|aufgaben|punkte|schritte|striche|themen|boxen",
  subLead: "und|dann|danach|noch|mit|zwei|drei|vier|fünf|sechs|als|den|dem|der|die|das|ein|eine[nmr]?|weitere[nmrs]?|nächste[nmrs]?|neue[nmrs]?|erste[nmrs]?|zweite[nmrs]?|dritte[nmrs]?|letzte[nmrs]?|folgende[nmrs]?|füge|mache?|erstelle", subTail: "hinzu|dazu",
  newline: "enter(?:[- ]?taste)?|(?:neue|nächste) zeile|zeilenumbruch|(?:neuer|nächster|weiterer|noch ein) (?:punkt|absatz)|bindestrich", lineStart: "enter|(?:neue|nächste) zeile|zeilenumbruch|(?:neuer|nächster|weiterer|noch ein) punkt",
  // Aufzählungen ohne das Wort „Subtask“ (parseOne, „Subtasks ohne Stichwort“): own = Wort mit „liste“, ist ohne anderen Titel selbst der Titel; drop = nur Stichwort;
  // shop = Titel, hinter dem direkt Dinge aufgezählt werden; intro = Einleitung, braucht einen Titel davor; did = Tätigkeit direkt vor den Dingen („folgende Sachen mitbringen Milch, …“), kein Eintrag; buy = Tätigkeit dahinter („Milch, Brot und Eier kaufen“); step = Reihenfolge (strong zählt auch ohne Titel davor)
  enum: { own: "(?:einkaufs|pack|besorgungs|material|zutaten|wunsch|gäste|merk|putz|shopping|to-?do-?)liste|zutaten", drop: "check-?\\s?liste|to-?do-?liste|(?:(?:und zwar|wir|ich|brauchen|brauche|müssen|muss|noch|bitte|bringe?|nimm|besorge?|kaufe?) )*(?:folgende[ns]? (?:sachen|dinge|punkte|schritte|zutaten|aufgaben|themen|lebensmittel|produkte)|folgendes|diese (?:sachen|dinge))(?: mit)?|(?:liste )?mit (?:den |folgenden )(?:sachen|dingen|punkten|schritten|zutaten|aufgaben|themen)",
    shop: "(?:lebensmittel |groß|wochen|wochenend)?(?:einkaufen|einkauf|einkäufe)|besorgungen|supermarkt|drogerie|baumarkt|rewe|edeka|aldi|lidl|penny|kaufland|rossmann|dm|(?:koffer|rucksack|tasche|sporttasche) packen",
    did: "(?:(?:müssen|sollen|sind|muss|soll|bitte|noch|zu|wir|ich) )*(?:mitbringen|mitnehmen|mitzubringen|mitzunehmen|besorgen|kaufen|einkaufen|holen|einpacken|packen|erledigen|machen|brauchen|(?:erledigt|gekauft|besorgt|gemacht|eingepackt|mitgebracht) werden|nicht vergessen)|dabei haben", we: "wir|ich|müssen|muss|sollen|soll|wollen|will|möchten?|noch|bitte", buy: "einkaufen|kaufen|besorgen|holen|mitbringen|mitnehmen|einpacken",
    intro: "(?:(?:bitte|noch) )*(?:mitbringen|mitnehmen|einpacken|besorgen|nicht vergessen)|denke? (?:bitte )?an|vergiss nicht|auf die liste (?:kommen|kommt|müssen|muss|sollen|soll)|und zwar|nämlich|wie folgt|das heißt|(?:dazu|dafür|dabei|da|es|das) (?:gehören|gehört|fehlen|fehlt)(?: noch)?|(?:dazu|dafür|dabei)? ?(?:brauchen wir|brauche ich|wir brauchen|ich brauche|man braucht|muss ich|müssen wir)(?: noch)?|(?:das )?besteht aus|bestehend aus|(?:zu erledigen|zu tun|zu besorgen|mitzubringen|mitzunehmen)(?: (?:sind|ist|wären|wäre))?|auf der liste (?:stehen|steht)",
    first: "zuerst|zunächst|als erstes|als allererstes", strong: "erstens|zweitens|drittens|viertens|fünftens|sechstens|siebtens|achtens|neuntens|zehntens", next: "als (?:zweites|drittes|viertes|nächstes|letztes)|dann|danach|anschließend|im anschluss|zum schluss|zuletzt|schließlich|zu guter letzt",
    count: "(?:punkt|schritt|aufgabe) (?:nummer )?(?:eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|\\d{1,2})|(?:erster|zweiter|dritter|vierter|fünfter|letzter) (?:punkt|schritt)|(?:erste|zweite|dritte|vierte|fünfte|letzte) (?:aufgabe|sache)",
    and: "und|sowie|plus|außerdem", lead: "und|dann|danach|noch|auch|außerdem|sowie|die|der|das|den", tail: "bitte|usw|und so weiter|und so|etc", bad: "mit|bei|beim|für|im|in|am|an|auf|zu|zum|zur|nach|von|vom|um|bis|ab|und|oder|gehen|ist|sind|nicht|kein|keine|wegen|ohne|aus", of: "für|zum|zur|nach", noun: true },
  noteLead: "und als|als|unter|in die|in der|mit der|mit|und die|die|eine|einer", noteIs: "ist|lautet|soll sein|schreibe mir auf|schreib mir auf|schreibe auf|schreib auf|dazu",
  link: "link|webseite|website|url|internetseite",
  dot: "punkt",
  imp: "als wichtig markieren|wichtig markieren|als wichtig|ganz wichtig|sehr wichtig|ganz dringend|wichtig|dringend|unbedingt|hohe priorität|mit priorität",
  impAdj: "(?:(?:sehr|ganz|super|besonders|extrem)\\s+)?(?:wichtige[nrsm]?|dringende[nrsm]?)", // „einen wichtigen Task“ (nur direkt vor Task, Termin …, sonst gehört es zum Titel: „wichtigen Brief abschicken“)
  showCal: "nur im kalender anzeigen|im kalender anzeigen|nur im kalender|nur in den kalender",
  showList: "versteckt|nicht im kalender|nur in der liste|verstecken",
  icon: "mit dem icon|mit icon|mit dem symbol|mit symbol|icon|symbol",
  iconLead: "soll|sollte|ist|sei|wäre|wird|nimm|nehmen wir|bitte", art: "ein|eine|einen|einem|der|die|das|den", iconTail: "sein|haben|werden|nehmen|bitte",
  calKw: "der kalender ist|der kalender soll|kalender ist|im kalender|in den kalender|der kalender|kalender",
  listKw: "die liste ist|die liste|liste ist|auf die liste|in die liste|auf der liste|in der liste|liste",
  listIn: "(?:in|auf)\\s+(?:der|die)\\s+liste", topic: "thema", // „in der Liste allgemein Alltag“; „Task in der Liste Coding Thema Kontingente“
  task: "reminder|erinnere mich daran|erinnere mich an|erinnere mich|erinner mich|erinnert mich|erinnerung an|erinnerung für|erinnerung|ich muss noch|ich muss|neue aufgabe|neuer task|neues todo|neues to-do|neuer tag|lege einen task an|leg einen task an|lege eine aufgabe an|leg eine aufgabe an|denk daran|denk dran|vergiss nicht|nicht vergessen|merk dir|merke dir|notier dir|notiere|ich darf nicht vergessen|to-do|to do|todo|aufgabe|task|tag",
  // Auftrag an die App („soll einen Reminder einrichten“, „stell mir eine Erinnerung“, „Task anlegen“): Verb und Hauptwort zusammen, nie im Titel. „Drucker einrichten“ bleibt ein Titel
  order: { lead: "du sollst|sollst du|sollst|er soll|soll|ich brauche|brauche|ich will|ich möchte|ich hätte gern|kannst du|könntest du|würdest du|richte|stelle?|setze?|mache?|lege?|erstelle?|erstell|füge?|gib", fill: "mir|uns|bitte|mal|noch|jetzt|dann|ein|eine|einen|einer|nen|ne|neue|neuen|neuer|neues",
    task: "reminder|remainder|rimeinder|remeinder|rimainder|erinnerung|task|aufgabe|todo|to-do", event: "termin|kalendereintrag", any: "eintrag", tail: "einrichten|erstellen|anlegen|setzen|stellen|hinzufügen|eintragen|machen|hinzu|ein|an" },
  taskAlias: "(?:erstelle?|erstell|lege?|füge)\\s+(?:(?:mir|bitte|mal)\\s+)*(?:einen|nen|ein)\\s+(?:tag|test|tasks)(?!\\s+(?:für|zum|zur|über|von)(?![\\p{L}\\p{N}]))(?=\\s+\\S)", // „Task“ verhört als „Tag“ oder „Test“ („erstelle einen Test Sign in“, Protokoll 27.12.)
  // „… und trage das in Coding ein“, „pack es unter Sport“, „das kommt in Privat“, „in Coding eintragen“: Kalender bzw. Liste nur beim Namen. Ohne so ein Verb bleibt der Name im Titel („Vortrag in Coding“)
  into: { verb: "trage?|pack|packe|schreibe?|setze?|stecke?|speichere?|füge?|lege?|tue?|mache?|nimm|verschiebe?|sortiere?|ordne|(?:das|es|er|sie)\\s+(?:soll|sollte|kommt|gehört|muss)|(?:der|die)\\s+(?:termin|eintrag|aufgabe|task|erinnerung)\\s+(?:soll|sollte|kommt|gehört|muss)|soll|kommt|gehört",
    obj: "das|es|ihn|sie|dies|den|die|der|diese[ns]?|termin|eintrag|aufgabe|task|reminder|erinnerung|ganze|bitte|mal|dann|noch|auch|direkt|gleich", prep: "in|unter|bei|zu|zum|nach|auf", tail: "ein|rein|hinein|hinzu|ab|dazu|eintragen|reinpacken|packen|reinschreiben|speichern|eingetragen werden|gespeichert werden|rein bitte|ein bitte|bitte", inf: "eintragen|reintragen|reinpacken|reinschreiben|einsortieren|abspeichern|ablegen|eintragen bitte" },
  withRemind: "mit\\s+(?:(?:einem|einer)\\s+)?(?:reminder|erinnerung)",
  remindTask: "reminder|remainder|rimeinder|remeinder|rimainder|reminde mich|remind mich|remind me|erinnere mich daran|erinnere mich an|erinnere mich|erinner mich|erinnert mich|erinnerung|denk daran|denk dran|vergiss nicht|nicht vergessen|merk dir|merke dir|ich darf nicht vergessen|ich muss noch|ich sollte",
  event: "neuer termin|termin",
  place: "bei|beim|im|in der|in|an der|am|auf dem|auf der|ort|adresse|treffpunkt",
  filler: ["um", "am", "an", "und", "zu", "bitte", "ich", "mich", "mir", "noch", "dann", "also", "äh", "ähm", "ein", "eine", "einen", "der", "die", "das", "den", "dem", "daran", "dass", "für", "mit", "auf", "in", "im", "von", "bis", "erinnern", "erinnere", "benachrichtigen", "informieren", "uhr", "es", "ist", "wird", "werden", "will", "wollen", "geht", "darum", "er", "sie", "wir", "du", "kann", "soll", "sollte", "möchte", "muss", "habe", "hat", "haben", "sein", "würde", "dran", "also", "so", "jetzt", "mal", "doch", "ja", "nur", "gerne", "gern", "dauern", "dauert", "dauer", "beginnt", "beginnen", "startet", "starten", "fängt", "anfangen", "endet", "enden", "los", "statt", "stattfinden", "findet", "daraus", "mach", "hab", "uns", "termin", "eintrag", "schnell", "zum", "zur", "einmal", "kein", "keine", "keinen"],
  edgeOnly: ["einmal", "zum", "zur", "und", "ein", "eine", "einen", "der", "die", "das", "den", "dem", "für", "mit", "auf", "in", "im", "von", "bis"], // nur am Rand eines Titelstücks weg, in der Mitte bleiben sie („Milch und Brot“)
  inner: ["zu"], // auch mitten im Titel weg („Brot zu kaufen“ → „Brot kaufen“)
  // Korrektur: was danach kommt, ersetzt das passende Feld; „nicht X, sondern Y“ und „Y statt X“ streichen X
  cmdSave: "okay speichern|ok speichern|okay dann speichern|dann speichern|jetzt speichern|bitte speichern|speichern bitte|und speichern|so speichern|so passt das speichern|passt speichern|fertig speichern|gut speichern|alles klar speichern|speichern|speicher das|speichere das|speicher das ab|speichere das ab|speicher ab|speichere ab|abspeichern|eintrag speichern|termin speichern|task speichern|aufgabe speichern|den eintrag speichern|den termin speichern|speicher es|speichere es|trag das ein|trag es ein|trag ihn ein|eintragen bitte|ich bestätige|leg das an|leg es an|anlegen bitte|passt so|das wars|das war's|das ist alles",
  cmdDrop: "(?:löschen[\\s,.]+)+löschen|verwerfen|verwirf das|verwirf es|verwirf|eintrag verwerfen|termin verwerfen|alles verwerfen|lösch das|lösche das|lösch es|lösche es|lösch den eintrag|lösche den eintrag|eintrag löschen|termin löschen|task löschen|alles löschen|abbrechen bitte|okay abbrechen|ok abbrechen|dann abbrechen|vergiss es|vergiss das|vergiss den eintrag|nicht speichern|bitte nicht speichern|doch nicht speichern|doch nicht|nein doch nicht|lass es|lass das|lass gut sein|weg damit|schmeiß das weg|schmeiß weg|neu anfangen|noch mal von vorne|nochmal von vorne|von vorne",
  corr: "ich sagte doch|ich sagte|ich hab gesagt|ich habe gesagt|sie sagte|ich meinte|ich meine|ich wollte sagen|ich korrigiere|korrigiere|korrektur|nein nein|nein|nee|ne doch|doch lieber|lieber doch|besser gesagt|genauer gesagt|vielmehr|beziehungsweise|bzw|das war falsch|das ist falsch|falsch|stimmt nicht|das stimmt nicht|quatsch|sorry|entschuldigung|verzeihung|ach nein|äh nein|oh nein|halt|stopp|moment|warte|gemeint war|gemeint ist|richtig ist|es muss heißen|muss heißen|es heißt|streich das|vergiss das|ich verbessere|verbesserung|ach so nein|also doch|das heißt|oder besser|oder nein|oder doch|oder nicht",
  not: "nicht|kein|keine|keinen", but: "sondern", neg: "kein|keine|keinen|nicht",
  allDay: "ganztägig|ganztags|den ganzen tag", nextWeek: "nächste woche|kommende woche|nächster woche",
  noteEnd: "dem titel|der titel ist|titel ist", dateKw: "mit dem datum|das datum ist|datum ist|am datum", titleKw: "der titel ist|der titel lautet|der titel soll|titel ist|titel lautet|titel soll|titel|überschrift|es heißt|nenne es|nenn es|name ist|name",
  durAfter: "dauern|dauert|lang|dauernd|dauer",
  iconAlias: "ikon|eikon|aikon|heike|eike|haiko|ike",
  eventIn: "einen kalendereintrag|kalendereintrag|ein termin|einen termin|als termin|ist ein termin|termin und kein|terminen|termin",
  taskIn: "ein reminder|einen reminder|als reminder|eine aufgabe|ein task|einen task|als task|als aufgabe|ist eine aufgabe|ist ein task|als erinnerung|eine erinnerung|als todo|als to-do|als to do|ein todo|ein to-do|auf die todo-liste|auf die to-do-liste|auf meine liste|auf die liste", instead: "statt|anstatt|anstelle von|anstelle|an stelle von",
  street: "straße|strasse|str|weg|platz|allee|gasse|ring|damm|ufer|chaussee|steig|pfad|markt|stieg|berg|hof|park|brücke|tor|garten|kamp|feld|graben",
  ord: { ersten: 1, zweiten: 2, dritten: 3, vierten: 4, "fünften": 5, sechsten: 6, siebten: 7, achten: 8, neunten: 9, zehnten: 10, elften: 11, "zwölften": 12, dreizehnten: 13, vierzehnten: 14, "fünfzehnten": 15, sechzehnten: 16, siebzehnten: 17, achtzehnten: 18, neunzehnten: 19, zwanzigsten: 20, einundzwanzigsten: 21, zweiundzwanzigsten: 22, dreiundzwanzigsten: 23, vierundzwanzigsten: 24, "fünfundzwanzigsten": 25, sechsundzwanzigsten: 26, siebenundzwanzigsten: 27, achtundzwanzigsten: 28, neunundzwanzigsten: 29, "dreißigsten": 30, "einunddreißigsten": 31 },
  monthly: "(?:am\\s+)?(?:ersten|1\\.)\\s+(?:jedes|jeden|im)\\s+monats?",
  wdRange: "bis",
  eventVerbs: ["gehen", "essen", "treffen", "feiern", "spielen", "fahren", "fliegen", "tanzen", "schwimmen", "trainieren", "joggen", "laufen", "wandern", "frühstücken"],
  taskVerbs: ["kaufen", "einkaufen", "besorgen", "holen", "abholen", "anrufen", "bezahlen", "überweisen", "erledigen", "schreiben", "schicken", "zurückgeben", "bestellen", "buchen", "putzen", "reparieren", "aufräumen", "waschen", "packen", "kündigen", "beantragen"],
};
const EN = {
  into: { verb: "put|add|save|file|place|enter|move|(?:it|this|that)\\s+(?:goes|belongs|should\\s+go|should\\s+be)",
    obj: "it|this|that|the|event|appointment|task|reminder|please|also|then", prep: "in|into|under|to|on", tail: "please|calendar|list", inf: "" },
  num: { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty five": 45, ninety: 90, half: .5, "half an": .5, "one and a half": 1.5, thirteen: 13, fourteen: 14, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, "twenty five": 25, "thirty five": 35, fifty: 50, "fifty five": 55 },
  unit: { min: 1, mins: 1, minute: 1, minutes: 1, hour: 60, hours: 60, hr: 60, hrs: 60, day: 1440, days: 1440, week: 10080, weeks: 10080 },
  wd: { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 },
  wdPl: { sundays: 0, mondays: 1, tuesdays: 2, wednesdays: 3, thursdays: 4, fridays: 5, saturdays: 6 },
  month: { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 },
  rel: { today: 0, tonight: 0, tomorrow: 1, "the day after tomorrow": 2, "day after tomorrow": 2, "the next day": 1, "the following day": 1, "next day": 1 },
  relPart: "morning|noon|afternoon|evening|night", relAm: "morning|noon",
  every: "every|each",
  repWord: { daily: "daily", weekly: "weekly", monthly: "monthly", yearly: "yearly", annually: "yearly" }, repTail: "repeating|repeated|repeat",
  chatter: "an entry|the time is|the start time is|i want to go|i want to|i'd like to|as i said|like i said|let's say|you know|well|okay|ok|uh|um|erm|hmm|actually|basically|please|thanks|thank you|i'd like|i want|create|add|schedule|put in|save|new entry|can you|could you|would you|please add|set up|put in",
  noRep: "no repeat|don't repeat|do not repeat|does not repeat|no recurrence|just once|only once|one time",
  repUnit: { day: "daily", week: "weekly", month: "monthly", year: "yearly", days: "d", weeks: "w", months: "m", morning: "daily", evening: "daily", weekday: "1w:12345", workday: "1w:12345" },
  on: "on|this|next|coming",
  at: "at|around|from",
  from: "from",
  to: "to|until|till",
  oclock: "o'clock|oclock|o clock|a clock",
  half: "half past",
  pm: "pm|p\\.m\\.|in the afternoon|in the evening|tonight",
  am: "am|a\\.m\\.|in the morning|at night",
  midnight: "midnight|at midnight", past: "past|after", toH: "to|before", quarter: "quarter", threeQ: "",
  noon: "at noon",
  noonAt: "at noon|at midday|noon",
  forDur: "for",
  before: "before|beforehand|ahead|earlier",
  remindWord: "remind me|reminder|notify me|alert me", please: "please",
  noNotify: "no notification|no notifications|without notification|no reminder|without reminder|no alert|don't remind me|do not remind me|don't notify me",
  atStart: "at start time|at the start time|at the start|at start|on time",
  note: "note|notes",
  sub: "(?:sub|sab|sup)[- ]?(?:tasks?|items?)|check ?list items?|list items?|action items?|bullet(?: ?points?)?", subMany: "s",
  subLead: "and|then|also|with|as|a|an|the|another|next|new|first|second|third|last|following|add|create", subTail: "to it",
  newline: "enter(?!\\s+(?:the|a|an|my|your|in|into|at)\\b)|(?:new|next) line|line break|(?:new|next|another) (?:point|item)", lineStart: "(?:new|next) line|line break|(?:new|next|another) (?:point|item)",
  enum: { own: "(?:shopping|grocery|packing|guest|wish) list|ingredients", drop: "check ?list|to-? ?do list|(?:(?:with|we|i|you|need|please|bring|get|buy|pack|to) )*the following(?: (?:items|things|steps|points|tasks))?|with (?:these|the) (?:items|things|steps|points)",
    shop: "(?:go )?(?:grocery |food )?shopping|groceries|supermarket|drugstore|pack (?:my |the )?(?:bag|bags|suitcase|backpack)", did: "(?:to |please )?(?:bring|buy|get|pack|do)", intro: "(?:please )?bring(?: along)?|(?:don'?t forget|remember)(?!\\s+to\\b)|namely|as follows|(?:we|i|you) need(?!\\s+to\\b)|which includes|including|consisting of|consists of|things to (?:do|bring|pack|buy|get)(?: are)?",
    first: "first|first of all|to start", strong: "firstly|secondly|thirdly|fourthly", next: "second|third|fourth|then|next|after that|afterwards|finally|lastly", count: "(?:step|point|item|task) (?:number )?(?:one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})|(?:first|second|third|fourth|fifth|last) (?:step|point|item|task|thing)",
    and: "and|plus|also", lead: "and|then|also|the", tail: "please|etc|and so on", bad: "with|at|for|in|on|to|from|by|and|or|is|are|not|no|until|because|without", of: "for|to" },
  noteLead: "and as a|and as|as a|as|with a|with|add a|and the|the", noteIs: "is|says|should say",
  link: "link|website|url",
  dot: "dot",
  imp: "important|urgent", impAdj: "(?:(?:very|really|super)\\s+)?(?:important|urgent)",
  showCal: "only in the calendar|only in calendar|calendar only",
  showList: "hidden|hide it|not in the calendar|only in the list",
  icon: "with the icon|with icon|with the symbol|icon",
  iconLead: "should be|will be|is|as|to be|please", art: "a|an|the", iconTail: "please",
  calKw: "the calendar is|calendar is|in the calendar|in calendar|calendar",
  listKw: "the list is|list is|on the list|to the list|on list|list",
  task: "creator reminder|create a reminder|create reminder|add a reminder|set a reminder|remind me to|remind me|i need to|i have to|i must|new task|new to do|new todo|reminder to|reminder|don't forget to|don't forget|todo|to do|task",
  order: { lead: "set up|set|create|make|add|give|i need|i want|i'd like|can you|could you", fill: "me|please|a|an|another|new|create|set|set up|add|make",
    task: "reminder|task|to-do|todo", event: "event|appointment", any: "entry", tail: "for me" },
  remindTask: "creator reminder|create a reminder|create reminder|remind me to|remind me|don't forget to|don't forget|reminder",
  event: "new event|appointment|event",
  place: "at|in|at the|in the|location|address",
  filler: ["at", "on", "and", "to", "please", "i", "me", "the", "a", "an", "then", "so", "uh", "um", "for", "with", "in", "from", "remind", "o'clock", "it", "is", "will", "be", "want", "go", "going", "it's", "i'm", "need", "should", "would", "just", "really", "that", "appointment", "event", "add", "this", "not", "no"],
  edgeOnly: ["to", "and", "the", "a", "an", "for", "with", "in", "from", "on", "at"],
  inner: [],
  cmdSave: "okay save it|ok save it|okay save|ok save|save it|save this|save that|save the entry|save the event|save the task|save the appointment|go ahead and save|please save|save please|and save|then save|save|add it|add that|confirm|confirm it|create it|that's it|that's all",
  cmdDrop: "but i don't want you to save it|i don't want you to save it|but i don't want to save it|i don't want to save it|do not save it|don't save it|don't save this|delete|discard it|discard this|discard that|discard|delete it|delete this|delete that|delete the entry|delete the event|delete the task|cancel it|cancel that|cancel this|cancel|never mind|nevermind|forget it|forget that|scrap that|scrap it|throw it away|don't save|do not save|start over|start again",
  corr: "i said|no i said|i meant|i mean|what i meant|i wanted to say|correction|no no|no wait|no sorry|nope|sorry|scratch that|make that|change that to|rather|or rather|actually no|that's wrong|wrong|wait|hold on|i correct|let me correct|no actually|actually no|or rather|i mean",
  not: "not", but: "but", neg: "not|no|isn't",
  allDay: "all day|all-day|whole day", nextWeek: "next week",
  noteEnd: "the title is|the title|title is", dateKw: "with the date|the date is|date is", titleKw: "the title is|the title's|the titless|title is|title's|titless|title should be|title|call it|name it|name is",
  durAfter: "long",
  iconAlias: "eye con|i con|ikon",
  eventIn: "an event|an appointment|as an event|is an event|is an appointment|appointment|event",
  taskIn: "and it is the task|and it is a task|and it's a task|it is the task|it is a task|it's a task|creator reminder|create a reminder|create reminder|add a reminder|set a reminder|a task|as a task|is a task|a to do|as a reminder|a reminder|as a to do|as a todo|on my to do list|on my list", instead: "instead of|rather than",
  street: "street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|place|square|court",
  ord: { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, fifteenth: 15, twentieth: 20, "twenty first": 21, thirtieth: 30, "thirty first": 31 },
  monthly: "(?:on\\s+)?the\\s+(?:first|1st)\\s+of\\s+(?:every|each)\\s+month",
  wdRange: "to|through|till|until",
  eventVerbs: ["go", "meet", "eat", "play", "fly", "dance", "swim", "run", "train"],
  taskVerbs: ["water", "file", "check", "walk", "bake", "take", "bring", "renew", "prepare", "submit", "empty", "feed", "mow", "remember", "buy", "get", "pick", "call", "pay", "finish", "write", "send", "return", "order", "book", "clean", "fix", "tidy", "wash", "pack", "cancel", "apply"],
};
const HE = {
  into: { verb: "תכניס|תכניסי|הכנס|תוסיף|תוסיפי|הוסף|שים|שימי|תשים|תשימי|תרשום|תרשמי|רשום|תשמור|תשמרי|שמור", obj: "את|זה|אותו|אותה|המשימה|האירוע|התזכורת|בבקשה|גם", prep: "", glue: "[לב]", tail: "בבקשה", inf: "" },
  num: { "אחת": 1, "אחד": 1, "שתיים": 2, "שתי": 2, "שני": 2, "שלוש": 3, "שלושה": 3, "ארבע": 4, "חמש": 5, "שש": 6, "שבע": 7, "שמונה": 8, "תשע": 9, "עשר": 10, "עשרים": 20, "שלושים": 30, "חצי": .5 },
  unit: { "דקה": 1, "דקות": 1, "שעה": 60, "שעות": 60, "יום": 1440, "ימים": 1440, "שבוע": 10080, "שבועות": 10080 },
  unitWord: { "שעתיים": 120, "יומיים": 2880, "שבועיים": 20160, "חצי שעה": 30, "רבע שעה": 15 },
  wd: { "ראשון": 0, "שני": 1, "שלישי": 2, "רביעי": 3, "חמישי": 4, "שישי": 5, "שבת": 6 },
  wdPl: {},
  month: { "ינואר": 1, "פברואר": 2, "מרץ": 3, "אפריל": 4, "מאי": 5, "יוני": 6, "יולי": 7, "אוגוסט": 8, "ספטמבר": 9, "אוקטובר": 10, "נובמבר": 11, "דצמבר": 12 },
  rel: { "היום": 0, "הערב": 0, "מחר": 1, "מחרתיים": 2, "למחרת": 1, "ביום למחרת": 1 },
  relPart: "בבוקר|בצהריים|אחר הצהריים|בערב|בלילה", relAm: "בבוקר|בצהריים",
  every: "כל",
  repWord: {},
  chatter: "כמו שאמרתי|כמו שאמרתי כבר|בעצם|אוקיי|טוב|אממ|בבקשה|תודה|אני רוצה|תוסיף|תוסיפי|תיצור|תשמור",
  noRep: "בלי חזרה|ללא חזרה|חד פעמי|פעם אחת",
  repUnit: { "יום": "daily", "שבוע": "weekly", "חודש": "monthly", "שנה": "yearly" },
  wdPre: "ביום|יום|ב",
  on: "ביום|יום",
  at: "בשעה|ב-|ב|סביב",
  from: "מ-|מ|משעה",
  to: "עד",
  oclock: "",
  half: "",
  pm: "אחר הצהריים|אחה״צ|בערב|בלילה",
  am: "בבוקר",
  noon: "בצהריים",
  noonAt: "בצהריים",
  forDur: "למשך|במשך",
  before: "לפני|מראש",
  remindWord: "להזכיר לי|תזכיר לי|תזכירי לי|להזכיר|תזכורת", please: "בבקשה",
  noNotify: "בלי התראה|ללא התראה|בלי תזכורת|ללא תזכורת|אל תזכיר לי",
  atStart: "בזמן|בהתחלה",
  note: "הערה|הערות",
  sub: "תת[- ]?משימות|תת[- ]?משימה|משימות משנה|משימת משנה|סעיף", subMany: "משימות|משימות משנה",
  subLead: "ו|ואז|עוד|עם|הוסף|תוסיף", subTail: "נוספת",
  newline: "אנטר|שורה חדשה|שורה הבאה|ירידת שורה", lineStart: "אנטר|שורה חדשה|שורה הבאה",
  enum: { own: "רשימת (?:קניות|אריזה|מוזמנים|ציוד)|מצרכים", drop: "צ'?ק ?ליסט|רשימת (?:מטלות|משימות)|(?:(?:צריך|צריכה|צריכים|להביא|לקנות) )*(?:את )?הדברים הבאים", shop: "קניות|סופר|סופרמרקט|לארוז (?:מזוודה|תיק)", did: "להביא|לקנות", intro: "להביא|לקנות|לא לשכוח|כלומר|(?:אנחנו )?צריכים|(?:צריך|צריכה) (?:להביא|לקנות)|כולל|שכולל",
    first: "קודם|קודם כל|בהתחלה", strong: "ראשית|שנית|שלישית|רביעית", next: "אחר כך|ואז|אחרי זה|לבסוף|בסוף", count: "(?:שלב|סעיף|נקודה) (?:אחת|אחד|שתיים|שניים|שלוש|ארבע|חמש|\\d{1,2})",
    and: "וגם|גם", lead: "ואז|גם|וגם", tail: "בבקשה|וכו'?|וכדומה", bad: "עם|אצל|של|על|לא|או|בשעה|עד", of: "ל", vav: true },
  link: "קישור|אתר|לינק",
  dot: "נקודה",
  imp: "חשובה|דחופה|חשוב|דחוף",
  showCal: "רק ביומן",
  showList: "מוסתר|לא ביומן|רק ברשימה",
  icon: "עם האייקון|עם אייקון|עם הסמל|עם סמל|אייקון",
  calKw: "ביומן|יומן",
  listKw: "לרשימה|ברשימה|רשימה",
  task: "תזכיר לי|תזכירי לי|תזכירו לי|אני צריך|אני צריכה|צריך|צריכה|משימה",
  event: "פגישה חדשה|אירוע",
  place: "אצל|במקום|בכתובת|כתובת|מקום",
  filler: ["ו", "את", "של", "עם", "בבקשה", "אני", "לי", "גם", "אז"],
  edgeOnly: ["ו", "את", "של", "עם"],
  inner: [],
  cmdSave: "שמור את זה|תשמור את זה|שמרי את זה|שמור|תשמור|שמרי|לשמור|אישור|תאשר|סיימתי|זהו",
  cmdDrop: "מחק את זה|תמחק את זה|מחקי את זה|מחק|תמחק|מחקי|בטל את זה|תבטל|בטל|ביטול|לא לשמור|אל תשמור|עזוב|תשכח מזה|שכח מזה|תתחיל מחדש",
  corr: "אמרתי|התכוונתי|כוונתי|כלומר|לא לא|לא נכון|סליחה|תיקון|רגע|בעצם|טעות|יותר נכון",
  not: "לא", but: "אלא", instead: "במקום",
  street: "",
  taskVerbs: ["לקנות", "להביא", "לאסוף", "להתקשר", "לשלם", "לסיים", "לכתוב", "לשלוח", "להחזיר", "להזמין", "לנקות", "לתקן", "לסדר", "לכבס", "לארוז", "לבטל"],
};
const WORDS = { de: DE, en: EN, he: HE };

// ---------- Zerlegen ----------
// Ergebnis: kind ("event" | "task" | null = offen), f (erkannte Felder), segs (der Text in Stücken mit Gruppe für die Pillen:
// title, when, where, imp, show, icon, note; "kind" = Steuer- und Füllwort, blass; "" = ungenutzt, normal)
function parseOne(text, { today = new Date(), lang = LANG, cals = [], lists = [] } = {}) {
  const W = WORDS[lang] || DE, src = String(text || "");
  const O0 = W.order, NOUN = O0 && `(?:${O0.task}|${O0.event}|${O0.any}|tag|test)`, imps = []; // [a, b]: „wichtigen“ vor Task/Termin
  // im Suchtext durch Leerzeichen ersetzt, damit alle Muster („erstelle einen … Task“) wie ohne das Wort greifen; die Pille kommt am Ende
  const low = NOUN && W.impAdj ? src.toLowerCase().replace(new RegExp(`${B}(?:${W.impAdj})(?=\\s+(?:(?:neue[nrs]?|new)\\s+)?${NOUN}${E})`, "giu"), (x, at) => { imps.push([at, at + x.length]); return " ".repeat(x.length); }) : src.toLowerCase();
  const claims = []; // [a, b, group]
  const free = (a, b) => !claims.some(([x, y]) => a < y && b > x);
  const claim = (a, b, g) => { if (a < b) claims.push([a, b, g]); };
  const f = imps.length ? { imp: true } : {};
  let kind = null;
  const num = s => { s = s.trim().toLowerCase(); return /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : W.num[s]; };
  const NUM = `(\\d+(?:[.,]\\d+)?|${alt(W.num)})`, UNIT = `(${alt(W.unit)})`;
  const re = (s, fl = "giu") => new RegExp(s, fl);
  // läuft ein Muster über den Text; fn(m) liefert die Stücke [[von, bis, Gruppe], …] relativ zum Treffer oder false (kein Treffer)
  const each = (pattern, fn) => {
    for (const m of low.matchAll(re(pattern))) {
      if (!free(m.index, m.index + m[0].length)) continue;
      const parts = fn(m);
      if (!parts) continue;
      parts.forEach(([a, b, g]) => claim(m.index + a, m.index + (b === Infinity ? m[0].length : b), g));
    }
  };
  const pos = (m, i) => { const at = m[0].lastIndexOf(m[i]); return [at, at + m[i].length]; };

  // Zeilen der Notiz: „Subtask“ (und Verwandte) oder „Enter“ beginnt eine neue mit Strich. a = Anfang im Text; liefert die Stücke für die Pillen und den Text vor dem ersten Subtask
  const lines = [], MARK = `${B}(?:(?:${W.subLead})\\s+)*(?:(${W.sub})|(${W.newline})${W.enum?.strong ? `|(?:${W.enum.strong})` : ""})${E}[\\s:,.;]*`;
  const cutLines = (a, end) => {
    const marks = [...low.slice(a, end).matchAll(re(MARK))], parts = [], head = marks[0]?.index ?? end - a;
    let before = src.slice(a, a + head).replace(/[\s,.;:]+$/, "");
    if (head) parts.push([0, head, "note"]);
    if (before && marks[0]?.[2]) { lines.push({ at: a, t: before }); before = ""; } // „Notiz Milch Enter Brot“: auch die erste Zeile ist ein Subtask
    marks.forEach((m, i) => {
      const from = m.index + m[0].length, to = marks[i + 1]?.index ?? end - a;
      parts.push([m.index, from, "kind"], [from, to, "note"]);
      let t = src.slice(a + from, a + to).replace(re(`(?:[\\s,.;:]+(?:und|dann|and|then|ו))*[\\s,.;:]*$`, "iu"), "");
      if (re(`(?:^|\\s)(?:füge|add|הוסף|תוסיף)\\s`, "iu").test(m[0])) t = t.replace(re(`\\s+(?:${W.subTail})$`, "iu"), "");
      const many = m[1] && re(`(?:${W.subMany})$`, "iu").test(m[1]) && t.includes(",");
      (many ? t.split(/\s*,\s*(?:(?:und|and)\s+)?|\s+(?:und|and)\s+/iu) : [t]).filter(Boolean).forEach((t, k) => lines.push({ at: a + from + k, t, n: !!m[1] }));
    });
    return { parts, before };
  };
  // Notiz: alles nach dem Schlüsselwort
  // endet vor einem neuen Feld („Notiz … Icon Bücher“, „… als Icon Elefant“) oder vor der nächsten Notiz; die letzte Notiz zählt
  const nLead = W.noteLead ? `(?:(?:${W.noteLead})\\s+)*` : "";
  const noteStop = re(`[\\s,.;:]+(?:(?:und|dann|also|and|then|ו)\\s+)*${nLead}(?=(?:${[W.icon, W.calKw, W.listKw, W.showCal, W.showList, W.note, W.noteEnd].filter(Boolean).join("|")})${E})`);
  each(`${B}${nLead}(?:${W.note})${E}(?:\\s+(?:${W.noteIs || "$^"})${E})*\\s*:?\\s*(?=\\S)`, m => {
    const a = m[0].length, tail = lang === "he" ? null : re(`(?<!${B}(?:ist|sind|war|sehr|ganz|super|nicht|is|are|very|not))\\s+(?:${W.imp})(?:\\s+(?:ja|yes))?[\\s.,!]*$`, "iu").exec(low.slice(m.index + a)), rest = low.slice(m.index + a, tail ? m.index + a + tail.index : undefined), k = rest.search(noteStop), /* „Notiz im Edeka, wichtig“: gehört nicht mehr zur Notiz */ end = a + (k >= 0 ? k : rest.length), gap = k >= 0 ? rest.slice(k).match(new RegExp(noteStop.source, "iu"))[0].length : 0;
    const v = src.slice(m.index + a, m.index + end).trim();
    if (!v) return false;
    const cut = cutLines(m.index + a, m.index + end);
    f.note = cut.before;
    return [[0, a, "kind"], ...cut.parts.map(([x, y, g]) => [x + a, y + a, g]), [end, end + gap, "kind"]]; // „… als Icon“: das „als“ gehört nicht in den Titel
  });
  const noted = f.note !== undefined; // „Notiz“ gesagt: ersetzt eine frühere; Subtasks allein kommen zur vorhandenen dazu (joinNote)
  each(`${B}(?:(?:${W.subLead})\\s+)*(?:${W.sub}|(?<=\\S\\s+)(?:${W.lineStart}))${E}(?=[\\s:,.;]*[\\p{L}\\p{N}])`, m => {
    const rest = low.slice(m.index), k = rest.slice(m[0].length).search(noteStop), taken = Math.min(...claims.map(([x]) => x).filter(x => x > m.index), low.length), end = Math.min(k >= 0 ? m.index + m[0].length + k : low.length, taken);
    const gap = k >= 0 && end < taken ? low.slice(end).match(new RegExp(noteStop.source, "iu"))[0].length : 0;
    return [...cutLines(m.index, end).parts, [end - m.index, end - m.index + gap, "kind"]];
  });
  const writeLines = (noteText = f.note) => {
    lines.sort((a, b) => a.at - b.at);
    const said = lines.filter(x => x.n), nums = said.map(x => num(/^(?:nummer\s+|number\s+)?(\S+)\s/iu.exec(x.t)?.[1] || "")); // „Subtask eins Milch, Subtask zwei Brot“: die Nummern zählen nur
    if (said.length > 1 && nums.every((n, i) => n === i + 1)) said.forEach(x => { x.t = x.t.replace(/^(?:nummer\s+|number\s+)?\S+\s+/iu, ""); });
    f.note = [noteText, ...lines.map(x => "- " + x.t[0].toUpperCase() + x.t.slice(1))].filter(Boolean).join("\n");
  };
  if (lines.length) writeLines(); else if (f.note === "") delete f.note;
  // Link
  each(`${B}(${W.link})${E}(?:\\s+(?:ist|lautet|is)${E})?\\s*:?\\s*([\\p{L}\\p{N}][\\p{L}\\p{N}\\-_/:.?=&%#~]*(?:\\s+(?:${W.dot})\\s+[\\p{L}]{2,})*)`, m => {
    let v = m[2].replace(re(`\\s+(?:${W.dot})\\s+`), ".").replace(/[.,;]+$/, "");
    if (!/[.]/.test(v)) return false;
    f.link = /^https?:\/\//i.test(v) ? v : "https://" + v;
    const [a] = pos(m, 2);
    return [[0, a, "kind"], [a, a + m[2].replace(/[.,;]+$/, "").length, "where"]];
  });
  // „Zahnarzt um 10 mit Reminder 30 Minuten vorher“: die Benachrichtigung eines Termins, kein Task
  if (W.withRemind) each(`${B}(?:${W.withRemind})${E}(?=\\s+(?:${NUM}\\s*${UNIT}|${W.unitWord ? alt(W.unitWord) : "\\0"})\\s+(?:${W.before})${E})`, m => [[0, m[0].length, "kind"]]);
  // Kalender bzw. Liste beim Namen, ohne das Wort „Kalender“ (W.into). Ein Name, den es als Kalender und als Liste gibt, zählt als Kalender; bei Tasks gilt dann die gleichnamige Liste (unten)
  if (W.into && cals.length + lists.length) {
    const I = W.into, items = [...cals.map(([id, n]) => ["cal", id, n.toLowerCase()]), ...lists.map(([id, n]) => ["list", id, n.toLowerCase()])];
    const N = `(${[...new Set(items.map(x => x[2]))].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})${E}`;
    const to = I.prep ? `(?:${I.prep})\\s+(?:(?:${W.art || "the|my"}|meine[nmr]?)\\s+)?` : I.glue, and = `(?:(?:und|and|ו)\\s+)?`;
    const take = m => {
      const x = items.find(x => x[2] === m[1]), at = m[0].lastIndexOf(m[1], m[0].length - (m[2]?.length || 0));
      if (!x) return false;
      f[x[0]] = x[1];
      return [[0, at, "kind"], [at, at + m[1].length, "show"], [at + m[1].length, m[0].length, "kind"]];
    };
    each(`${B}${and}(?:(?:bitte|please|dann|then)\\s+)?(?:${I.verb})\\s+(?:(?:${I.obj})\\s+)*${to}${N}(\\s+(?:${I.tail})${E})?`, take);
    if (I.inf) each(`${B}${and}(?:(?:das|es|bitte)\\s+)*${to}${N}(\\s+(?:${I.inf})${E})`, take);
  }
  if (W.taskAlias) each(`${B}(?:${W.taskAlias})`, m => { kind = f.type = "task"; return [[0, m[0].length, "kind"]]; });
  if (W.dateKw) each(`${B}(?:${W.dateKw})${E}`, m => [[0, m[0].length, "kind"]]);
  if (NOUN && lang !== "he") each(`${B}(?:(?:der|die|das|dieser|diese|the|this)\\s+)?(${NOUN})\\s+(?:ist|is)\\s+(?=(?:${W.impAdj}|${W.imp})${E})`, m => [[0, m[0].length, "kind"]]); // „der Task ist wichtig“
  if (W.order) {
    const O = W.order, noun = `(${O.task}|${O.event}|${O.any})${E}`, fill = `(?:(?:${O.fill})\\s+)*`, is = (k, w) => re(`^(?:${k})$`, "iu").test(w);
    const take = m => {
      if (re(`(?:${W.neg})\\s+$`, "iu").test(low.slice(Math.max(0, m.index - 10), m.index))) return false; // „keinen Reminder setzen“
      if (!is(O.any, m[1])) kind = f.type = is(O.task, m[1]) ? "task" : "event";
      return [[0, m[0].length, "kind"]];
    };
    each(`${B}(?:${O.lead})\\s+${fill}${noun}(?:\\s+(?:${O.tail})${E})?`, take);
    each(`${B}${fill}${noun}\\s+(?:${O.tail.replace("|ein|an", "")})${E}`, take);
    each(`${B}(?:neue[nrs]?|new)\\s+${noun}`, take);
  }
  // Füllformulierungen („wie ich sagte“, „ähm“, „trag ein“): blass, nie im Titel
  each(`${B}(?:${W.chatter})${E}[,.]?`, m => [[0, m[0].length, "kind"]]);
  // Benachrichtigung: „eine Stunde vorher (erinnern)“, „zur Startzeit erinnern“
  const lead = (n, u) => Math.round(n * u);
  if (W.noNotify) each(`${B}(?:${W.noNotify})${E}`, m => { f.notify = "none"; return [[0, m[0].length, "when"]]; }); // „keine Benachrichtigung“
  if (W.unitWord) each(`(?:(?:${W.remindWord})\\s+)?${B}(${alt(W.unitWord)})${E}\\s+(?:${W.before})${E}(?:\\s+(?:${W.please}\\s+)?(?:${W.remindWord})${E})?`, m => { f.notify = W.unitWord[m[1]]; return [[0, m[0].length, "when"]]; });
  each(`(?:(?:${W.remindWord})\\s+)?${B}${NUM}\\s*${UNIT}${E}\\s+(?:${W.before})${E}(?:\\s+(?:${W.please}\\s+)?(?:${W.remindWord})${E})?`, m => {
    const n = num(m[1]), u = W.unit[m[2]];
    if (n == null || !u) return false;
    f.notify = lead(n, u);
    const head = m[0].indexOf(m[1]), tail = m[0].lastIndexOf(m[2]) + m[2].length;
    const vor = m[0].slice(tail).match(re(`^\\s+(?:${W.before})`, "iu"))?.[0].length || 0;
    return [[0, head, "kind"], [head, tail + vor, "when"], [tail + vor, m[0].length, "kind"]];
  });
  each(`(?:(?:${W.remindWord})\\s+)?${B}(?:${W.atStart})${E}(?:\\s+(?:${W.please}\\s+)?(?:${W.remindWord})${E})?`, m => { f.notify = 0; return [[0, m[0].length, "when"]]; });
  // „erinnere mich an …“, „Erinnerung …“, „vergiss nicht …“ ohne „… vorher“: das ist ein Task (die Vorlaufzeit hat sich oben schon ihre Wörter genommen)
  if (W.remindTask) each(`${B}(?:${W.remindTask})${E}`, m => { if (!f.type) kind = f.type = "task"; return [[0, m[0].length, "kind"]]; });
  // Wiederholen: „jeden Donnerstag“, „jeden Montag und Mittwoch“, „jede Woche“, „alle 2 Wochen“, „täglich“
  const WD = alt(W.wd);
  each(`${B}(?:${W.every})\\s+(?:(?:${W.wdPre || "\\0"})\\s*)?((?:${WD})(?:(?:\\s*,\\s*|\\s+(?:und|and|ו|${W.wdRange || "\\0"})\\s+|\\s+)(?:${WD}))*)${E}`, m => {
    let days = [...m[1].matchAll(re(`${B}(${WD})${E}`))].map(x => W.wd[x[1]]);
    if (W.wdRange && days.length === 2 && re(`${B}(?:${W.wdRange})${E}`).test(m[1])) { const out = []; for (let d = days[0]; ; d = (d + 1) % 7) { out.push(d); if (d === days[1] || out.length > 7) break; } days = out; } // „Montag bis Freitag“
    f.rep = days.length === 1 ? "weekly" : `1w:${[...new Set(days)].sort().join("")}`;
    f.date ??= isoDay(days.map(d => nextWd(today, d, false)).sort((a, b) => a - b)[0]); // erster Termin der Serie
    const at = m[0].length - m[1].length, gap = /\s*$/.exec(m[0].slice(0, at))[0].length; // „jeden“ gehört zum Wiederholen, der Wochentag zum Datum
    return [[0, at - gap, "rep"], [at, m[0].length, "when"]];
  });
  if (Object.keys(W.wdPl).length) each(`${B}(${alt(W.wdPl)})${E}`, m => { f.rep = "weekly"; f.date ??= isoDay(nextWd(today, W.wdPl[m[1]], true)); return [[0, m[0].length, "rep"]]; });
  if (W.monthly) each(`${B}${W.monthly}${E}`, m => { f.rep = "monthly"; const t = new Date(today); f.date ??= isoDay(t.getDate() === 1 ? t : new Date(t.getFullYear(), t.getMonth() + 1, 1)); return [[0, m[0].length, "rep"]]; }); // „am ersten jedes Monats“
  each(`${B}(?:${W.noRep})${E}`, m => { f.rep = "none"; return [[0, m[0].length, "rep"]]; }); // „keine Wiederholung“: ausdrücklich nie
  each(`${B}(?:${W.every})\\s+(?:${NUM}\\s+)?(${alt(W.repUnit)})${E}`, m => {
    const u = W.repUnit[m[2]], n = m[1] ? num(m[1]) : 1;
    if (u.length === 1) { if (!(n > 0)) return false; f.rep = `${n}${u}`; }
    else f.rep = u;
    return [[0, m[0].length, "rep"]];
  });
  if (Object.keys(W.repWord).length) each(`${B}(${alt(W.repWord)})${E}(?:\\s+(?:${W.repTail || "\\0"})${E})?`, m => { f.rep = W.repWord[m[1]]; return [[0, m[0].length, "rep"]]; });
  if (W.repPre && f.rep) for (const [a, b, g] of [...claims]) if (g === "rep") { // „der sich“ davor und „wiederholt“ dahinter gehören dazu, nicht in den Titel
    const x = re(`${B}(?:${W.repPre})\\s+$`, "iu").exec(low.slice(0, a)), z = re(`^\\s+(?:${W.repTail})${E}`, "iu").exec(low.slice(b));
    if (x && free(x.index, a)) claim(x.index, a, "kind"); if (z && free(b, b + z[0].length)) claim(b, b + z[0].length, "kind");
  }
  if (W.allDay) each(`${B}(?:${W.allDay})${E}`, m => { f.allDay = true; return [[0, m[0].length, "when"]]; });
  if (W.nextWeek) each(`${B}(?:${W.nextWeek})${E}`, m => { f.date ??= isoDay(nextWd(today, 1, false)); return [[0, m[0].length, "when"]]; }); // Montag der nächsten Woche, ein Wochentag danach gilt
  // Datum: heute/morgen, „am Freitag“, „am 24. Dezember“, „am 24.12.“, „in 3 Tagen“
  each(`${B}(${alt(W.rel)})${E}(?:\\s+(${W.relPart}))?${E}`, m => { // „morgen früh“, „heute Abend“: Tageszeit gilt für die Uhrzeit
    if (lang === "de" && m[1] === "morgen" && /guten\s*$/i.test(low.slice(0, m.index))) return false;
    f.date = isoDay(addDays(today, W.rel[m[1]]));
    if (m[1] === "tonight" || m[1] === "הערב" || (m[2] && !re(`^(?:${W.relAm})$`, "iu").test(m[2]))) f.pm = true;
    else if (m[2] && !/mittag|noon/.test(m[2])) f.am = true; // „morgen früh um 6“ = 6 Uhr
    return [[0, m[0].length, "when"]];
  });
  // „am Sonntag in zwei Wochen“ = nächster Sonntag + 2 Wochen; „in zwei Wochen am Sonntag“ = Sonntag jener Woche
  if (lang !== "he") {
    const WK = lang === "en" ? "weeks?" : "wochen?";
    each(`${B}(?:(?:${W.on})\\s+)?(${WD})\\s+in\\s+${NUM}\\s+${WK}${E}`, m => { const n = num(m[2]); if (!n || n % 1) return false; f.date = isoDay(addDays(nextWd(today, W.wd[m[1]], false), 7 * n)); return [[0, m[0].length, "when"]]; });
    each(`${B}in\\s+${NUM}\\s+${WK}\\s+(?:${W.on})\\s+(${WD})${E}`, m => { const n = num(m[1]); if (!n || n % 1) return false; const d = addDays(today, 7 * n); f.date = isoDay(addDays(d, (W.wd[m[2]] + 6) % 7 - (d.getDay() + 6) % 7)); return [[0, m[0].length, "when"]]; });
  }
  each(`${B}(?:(?:${W.on})\\s+){0,2}(?:${W.wdPre ? `(?:${W.wdPre})\\s*` : ""})?(${WD})${E}`, m => {
    if (lang === "he" && !/^(ביום|יום|ב)/.test(m[0])) return false; // Hebräisch: „שני“ ist auch „zweiter“: nur mit „יום“
    f.date = isoDay(nextWd(today, W.wd[m[1]], false));
    return [[0, m[0].length, "when"]];
  });
  const MON = alt(W.month);
  const ORD = W.ord ? alt(W.ord) : "\\0", dayOf = x => /^\d/.test(x) ? +x : W.ord?.[x];
  each(`${B}(?:(?:am|den|on|the|ב)\\s+)?(\\d{1,2}(?!\\d)|${ORD})(?:\\.|st|nd|rd|th)?\\s*(?:of\\s+)?(?:(${MON})|(\\d{1,2})\\.)(?:\\s*(\\d{4}))?${E}`, m => {
    const d = dayOf(m[1]), mo = m[2] ? W.month[m[2]] : +m[3];
    if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return false;
    f.date = isoDay(dateOf(today, d, mo, m[4] ? +m[4] : null));
    return [[0, m[0].length, "when"]];
  });
  // „am 24 12“ (Erkennung ohne Punkte), „am 25.“ bzw. „am dritten“ ohne Monat: dieser Monat, schon vorbei = nächster
  each(`${B}(?:am|den)\\s+(\\d{1,2})\\s+(\\d{1,2})(?!\\s*(?:${W.oclock || "\\0"}|[:.]|\\d|${alt(W.unit)}))${E}`, m => { const d = +m[1], mo = +m[2]; if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return false; f.date = isoDay(dateOf(today, d, mo, null)); return [[0, m[0].length, "when"]]; });
  each(`${B}(?:am|den|on the|the)\\s+(\\d{1,2}\\.|\\d{1,2}(?:st|nd|rd|th)|${ORD})(?!\\s*\\d)${E}`, m => {
    const d = dayOf(m[1].replace(/\D+$/, "")) ?? dayOf(m[1]); if (!(d >= 1 && d <= 31)) return false;
    const nx = /^\s+(\p{L}+)/u.exec(src.slice(m.index + m[0].length))?.[1]; if (nx && /^\p{Lu}/u.test(nx)) return false; // „am ersten Weihnachtstag“
    const t = new Date(today); t.setHours(0, 0, 0, 0); let x = new Date(t.getFullYear(), t.getMonth(), d); if (x < t) x = new Date(t.getFullYear(), t.getMonth() + 1, d);
    f.date = isoDay(x); return [[0, m[0].length, "when"]];
  });
  each(`${B}(?:on\\s+)?(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?${E}`, m => { f.date = isoDay(dateOf(today, +m[2], W.month[m[1]], null)); return [[0, m[0].length, "when"]]; });
  each(`${B}(?:in|בעוד)\\s+${NUM}\\s+(${alt({ ...W.unit })})${E}`, m => {
    const n = num(m[1]), u = W.unit[m[2]];
    if (!n || u < 1440) return false;
    f.date = isoDay(addDays(today, n * u / 1440));
    return [[0, m[0].length, "when"]];
  });
  // Uhrzeit: „von 10 bis 12 Uhr“, „um 15 Uhr“, „um 15:30“, „15 Uhr 30“, „halb drei“, „bis 16 Uhr“, „für eine Stunde“
  const NOMIN = `\\s*(?:${alt(W.unit)}|${W.oclock || "\\0"}${lang === "en" ? "|[ap]m" : ""})${E}`; // „17 Uhr 17 Uhr“ ist zweimal dieselbe Uhrzeit, nicht 17:17
  const H = `(\\d{1,2}|${alt(W.num)})`, MW = `(\\d{1,2}|${alt(Object.fromEntries(Object.entries(W.num).filter(([, v]) => v >= 5 && v < 60 && v % 1 === 0)))})`, TM = `${H}(?:[:.](\\d{2}))?(?:\\s*(?:${W.oclock || "\\0"})(?:\\s+${MW}(?!${NOMIN}))?)?`;
  const dayPart = s => re(`^\\s*(?:${W.pm})${E}`, "iu").test(s) ? "pm" : re(`^\\s*(?:${W.am})${E}`, "iu").test(s) ? "am" : re(`^\\s*(?:${W.noon})${E}`, "iu").test(s) ? "noon" : "";
  const partLen = s => (s.match(re(`^\\s*(?:${W.pm}|${W.am}|${W.noon})${E}`, "iu"))?.[0] || "").length;
  const hhmm = (h, m, part, explicit) => {
    h = num(h); m = m ? num(String(m)) : 0;
    if (h == null || m == null || h > 24 || m > 59 || h !== Math.floor(h) || m !== Math.floor(m)) return null;
    if ((part === "pm" || f.pm && part !== "am") && h < 12) h += 12;
    else if (part === "noon" && h <= 6) h += 12; // „zwei Uhr mittags“
    else if (!part && !explicit && !f.am && h >= 1 && h <= 5) h += 12; // „um 3“ ohne Tageszeit: nachmittags; „um 6“ eher früh (Aufstehen, Abflug, Training)
    if (part === "am" && h === 12) h = 0;
    return `${pad2(h % 24)}:${pad2(m)}`;
  };
  // „6 pm“ für sich, ohne „at“ (nicht in Spannen „from 2 pm to 4 pm“)
  if (lang === "en") each(`(?<!(?:${W.at}|${W.from}|${W.to}|${W.toH}|${W.past})\\s)${B}(\\d{1,2})(?::(\\d{2}))?\\s*([ap]m)${E}(?!\\s*(?:-|(?:${W.to})${E}))`, m => { const s = hhmm(m[1], m[2], m[3], !!m[2]); if (!s) return false; f.start = s; return [[0, m[0].length, "when"]]; });
  // Tageszeit irgendwo im Satz („abends um 8“, „nachts um 2“): gilt für die Uhrzeit
  each(`${B}(?:${W.pm})${E}`, m => { f.pm = true; return [[0, m[0].length, "when"]]; });
  each(`${B}(?:${W.am})${E}`, m => { if (lang === "en" && m[0] === "am") return false; f.am = true; return [[0, m[0].length, "when"]]; });
  if (W.midnight) each(`${B}(?:${W.midnight})${E}`, () => { f.start = "00:00"; return [[0, Infinity, "when"]]; });
  // „viertel nach zehn“, „zehn vor drei“, „fünf nach halb vier“, „dreiviertel vier“, „quarter past nine“
  if (W.past) each(`${B}(?:(?:${W.at})\\s+)?(${W.quarter}|half|\\d{1,2}|${alt(W.num)})\\s+(${W.past}|${W.toH})\\s+(${W.half && lang === "de" ? W.half + "\\s+" : "\\0"})?${H}${E}`, m => {
    const n = m[1] === W.quarter ? 15 : m[1] === "half" ? 30 : num(m[1]), h = num(m[4]);
    if (n == null || h == null || n >= 60 || h > 24 || n !== Math.floor(n)) return false;
    if (lang === "en" && re(`^(?:${W.toH})$`, "iu").test(m[2]) && (/\d/.test(m[1]) || /(?:from|between)\s*$/.test(low.slice(0, m.index)))) return false; // „from 9 to 10“ ist eine Spanne
    const t = (m[3] ? (h - 1) * 60 + 30 : h * 60) + (re(`^(?:${W.past})$`, "iu").test(m[2]) ? n : -n), hh = Math.floor(((t + 1440) % 1440) / 60);
    const after = low.slice(m.index + m[0].length), s = hhmm(String(hh), String(((t % 60) + 60) % 60), dayPart(after), false);
    if (!s) return false;
    f.start = s;
    return [[0, m[0].length + partLen(after), "when"]];
  });
  if (W.threeQ) each(`${B}(?:(?:${W.at})\\s+)?(?:${W.threeQ})\\s+${H}${E}`, m => { const h = num(m[1]), after = low.slice(m.index + m[0].length); if (h == null) return false; f.start = hhmm(String((h + 23) % 24), "45", dayPart(after), false); return f.start ? [[0, m[0].length + partLen(after), "when"]] : false; });
  // „17 Uhr und 30 Minuten“, „17 Uhr 30 Minuten“: Uhrzeit, keine Dauer
  if (W.oclock) each(`${B}(?:(?:${W.at})\\s+)?(\\d{1,2})\\s*(?:${W.oclock})\\s+(?:(?:und|and)\\s+)?${NUM}\\s*(?:minuten|minute|min|minutes)${E}`, m => { const n = num(m[2]), after = low.slice(m.index + m[0].length); if (n == null || n > 59 || n % 1) return false; const s = hhmm(m[1], String(n).padStart(2, "0"), dayPart(after), true); if (!s) return false; f.start = s; return [[0, m[0].length + partLen(after), "when"]]; });
  // „um 10 30“, „at 6 30“ (Erkennung ohne Doppelpunkt)
  each(`${B}(?:${W.at})\\s+(\\d{1,2})\\s+([0-5]\\d)(?!\\s*(?:${W.oclock || "\\0"}|${alt(W.unit)}|[:.\\d]))${E}`, m => { const after = low.slice(m.index + m[0].length), s = hhmm(m[1], m[2], dayPart(after), false); if (!s) return false; f.start = s; return [[0, m[0].length + partLen(after), "when"]]; });
  if (W.half) each(`${B}(?:(?:${W.at})\\s+)?(?:${W.half})\\s+${H}${E}`, m => {
    const after = low.slice(m.index + m[0].length), part = dayPart(after), h = num(m[1]);
    if (h == null) return false;
    let base = lang === "de" ? h - 1 : h; // „halb drei“ = 2:30, „half past two“ = 2:30
    if (base === 0 && !part && !f.am) base = 12; // „halb eins“ = 12:30
    f.start = hhmm(String((base + 24) % 24), "30", part, false);
    return [[0, m[0].length + partLen(after), "when"]];
  });
  each(`${B}(?:(?:${W.from})\\s*)?${TM}\\s*(?:${W.to})\\s*${TM}${E}`, m => {
    if (!m[2] && !m[3] && !/\d/.test(m[1])) return false;
    const after = low.slice(m.index + m[0].length), part = dayPart(after);
    const s = hhmm(m[1], m[2] || m[3], part, !!m[2]), e = hhmm(m[4], m[5] || m[6], part, !!m[5]);
    if (!s || !e) return false;
    f.start = s; f.end = mins(e) <= mins(s) && mins(e) + 720 > mins(s) && +m[4] <= 12 ? hhmm(String(+m[4] + 12), m[5] || m[6], "", true) : e;
    if (mins(f.end) <= mins(s)) f.end = hhmm(m[4], m[5] || m[6], "am", true) || f.end; // „von 22 bis 6 Uhr“: über Nacht
    return [[0, m[0].length + partLen(after), "when"]];
  });
  each(`${B}(?:${W.at})\\s*${TM}${E}`, m => {
    const after = low.slice(m.index + m[0].length), part = dayPart(after), hasClock = !!(W.oclock && re(W.oclock, "iu").test(m[0]));
    if (!/\d/.test(m[1]) && !hasClock && !part && (re(`^\\s*(?:${alt(W.unit)})${E}`, "iu").test(after) || num(m[1]) < 1)) return false; // „um neun“ ja, „um eine Stunde“ nicht
    const s = hhmm(m[1], m[2] || m[3], part, !!m[2] || /^\d{2}$/.test(m[1]) && +m[1] > 12);
    if (!s) return false;
    f.start = s;
    return [[0, m[0].length + partLen(after), "when"]];
  });
  each(`${B}(?:${W.to})\\s*${TM}${E}`, m => {
    if (!/\d/.test(m[1]) && !(W.oclock && re(W.oclock, "iu").test(m[0])) && !f.start) return false; // „von halb zehn bis elf“
    const after = low.slice(m.index + m[0].length), e = hhmm(m[1], m[2] || m[3], dayPart(after), !!m[2]);
    if (!e) return false;
    f.end = e;
    return [[0, m[0].length + partLen(after), "when"]];
  });
  if (W.oclock) each(`${B}${H}(?:[:.](\\d{2}))?\\s*(?:${W.oclock})(?:\\s+${MW}(?!${NOMIN}))?${E}`, m => {
    const after = low.slice(m.index + m[0].length), part = dayPart(after), s = hhmm(m[1], m[2] || m[3], part, !!m[2]);
    if (!s) return false;
    f.start = s;
    return [[0, m[0].length + partLen(after), "when"]];
  });
  each(`${B}(?:${W.noonAt})${E}`, () => { if (f.start) return false; f.start = "12:00"; return [[0, Infinity, "when"]]; }); // „at noon“, „mittags“ ohne Uhrzeit = 12 Uhr
  if (W.unitWord) each(`${B}(?:${W.forDur})\\s+(${alt(W.unitWord)})${E}`, m => { f.dur = W.unitWord[m[1]]; return [[0, m[0].length, "when"]]; });
  each(`${B}(?:${W.forDur})\\s+${NUM}\\s*${UNIT}${E}`, m => {
    const n = num(m[1]), u = W.unit[m[2]];
    if (n == null || !u || u > 60) return false;
    f.dur = lead(n, u);
    return [[0, m[0].length, "when"]];
  });
  // „es wird eine halbe Stunde dauern“, „zwei Stunden lang“
  if (W.durAfter) each(`${B}${NUM}\\s*${UNIT}\\s+(?:${W.durAfter})${E}`, m => {
    const n = num(m[1]), u = W.unit[m[2]];
    if (f.dur || n == null || !u || u > 60) return false;
    f.dur = lead(n, u);
    return [[0, m[0].length, "when"]];
  });
  // „um 9 Uhr zwei Stunden“, „1 Stunde und 30 Minuten“, „jeden Tag eine Stunde“: Dauer ohne „für“, nur mit Uhrzeit oder Wiederholung
  each(`(?<!(?:in|im|nach|after|within)\\s)${B}${NUM}\\s*${UNIT}(?:\\s+(?:und|and)\\s+${NUM}\\s*${UNIT})?${E}`, m => {
    const n = num(m[1]), u = W.unit[m[2]], n2 = m[3] ? num(m[3]) : 0, u2 = m[4] ? W.unit[m[4]] : 0;
    if (f.dur || !(f.start || f.rep) || n == null || !u || u > 60 || (m[3] && (n2 == null || !u2 || u2 > 60))) return false;
    const d = lead(n, u) + (m[3] ? lead(n2, u2) : 0);
    if (d > 720) return false;
    f.dur = d;
    return [[0, m[0].length, "when"]];
  });
  // wichtig, Anzeigen, Icon, Kalender bzw. Liste
  each(`${B}(?:${W.imp})${E}`, m => { f.imp = true; return [[0, m[0].length, "imp"]]; });
  each(`${B}(?:${W.showList})${E}`, m => { f.show = "list"; return [[0, m[0].length, "show"]]; });
  each(`${B}(?:${W.showCal})${E}`, m => { f.show = "cal"; return [[0, m[0].length, "show"]]; });
  // „Icon Doktor“, „das Icon soll ein Elefant sein“, „icon should be a dog“
  each(`${B}(?:${W.icon})(?:\\s+(?:${W.iconLead || "\\uffff"})${E})*\\s+(?:(?:${W.art || "\\uffff"})\\s+)?([\\p{L}\\p{N}-]+)${E}(\\s+(?:${W.iconTail || "\\uffff"})${E})?`, m => {
    const b = m[0].length - (m[2]?.length || 0), a = b - m[1].length;
    f.icon = src.substr(m.index + a, m[1].length);
    return [[0, a, "kind"], [a, b, "icon"], [b, m[0].length, "kind"]];
  });
  // verhörtes „Icon“ („Heike soll ein Einkaufswagen sein“): nur mit „soll/ist …“ dahinter
  if (W.iconAlias && !f.icon) each(`${B}(?:(?:mit|with)\\s+(?:(?:dem|the)\\s+)?(?:${W.iconAlias})|(?:${W.iconAlias})(?:\\s+(?:${W.iconLead})${E})+)\\s+(?:(?:${W.art})\\s+)?([\\p{L}\\p{N}-]+)${E}(\\s+(?:${W.iconTail})${E})?`, m => {
    const b = m[0].length - (m[2]?.length || 0), a = b - m[1].length;
    f.icon = src.substr(m.index + a, m[1].length);
    return [[0, a, "kind"], [a, b, "icon"], [b, m[0].length, "kind"]];
  });
  const named = (kw, items, key) => items.length && each(`${B}(?:${kw})\\s+(${items.map(([, n]) => norm(n) === n.toLowerCase() ? n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : n.toLowerCase()).join("|")})${E}`, m => {
    const hit = items.find(([, n]) => n.toLowerCase() === m[1]);
    if (!hit) return false;
    f[key] = hit[0];
    const [a] = pos(m, 1);
    return [[0, a, "kind"], [a, m[0].length, "show"]];
  });
  each(`${B}(?:${W.calKw})\\s+(?=(?:(?:in|on|to)\\s+)?(?:${W.listKw})${E})`, m => [[0, m[0].length, "kind"]]); // „im Kalender in der Liste Coding“: verbessert, die Liste gilt
  named(W.calKw, cals, "cal");
  named(W.listKw, lists, "list");
  named(W.calKw, lists.filter(([, n]) => !cals.some(([, c]) => c.toLowerCase() === n.toLowerCase())), "list"); // „im Kalender Coding“ gemeint ist die Liste
  if (W.listIn && !f.list) named(`${W.listIn}\\s+\\p{L}+`, lists, "list"); // ein fremdes Wort vor dem Namen („in der Liste allgemein Alltag“)
  if (W.topic) each(`${B}(?:${W.topic})${E}\\s*:?\\s+(?=\\S)`, m => claims.some(([, y]) => y <= m.index && !low.slice(y, m.index).trim()) ? [[0, m[0].length, "kind"]] : false); // „Thema“ nur direkt nach Erkanntem Stichwort, „Vortrag Thema Klima“ bleibt
  // Art: „Erinnere mich …“ = Task, „Termin …“ = Termin
  each(`^\\s*(?:${W.task})${E}`, m => { kind = f.type = "task"; return [[0, m[0].length, "kind"]]; });
  each(`^\\s*(?:${W.event})${E}`, m => { kind = f.type = "event"; return [[0, m[0].length, "kind"]]; });
  const neg = m => re(`(?:${W.neg || "\\0"})\\s+(?:(?:ein|eine|einen|a|an)\\s+)?$`, "iu").test(low.slice(Math.max(0, m.index - 14), m.index)); // „kein Termin“ heißt Task
  if (W.eventIn) each(`${B}(?:${W.eventIn})${E}`, m => { const t = neg(m) ? "task" : "event"; if (/^(termin|appointment|event)$/.test(m[0])) { if (!f.type) kind = t; } else kind = f.type = t; return [[0, m[0].length, "kind"]]; }); // „es ist ein Termin“; f.type = ausdrücklich gesagt, schlägt jede Vermutung, auch in späteren Aufnahmen irgendwo im Satz
  if (W.taskIn) each(`${B}(?:${W.taskIn})${E}`, m => { kind = f.type = neg(m) ? "event" : "task"; return [[0, m[0].length, "kind"]]; });
  // Subtasks ohne Stichwort: „Einkaufen Milch, Brot und Eier“, „Umzug und zwar …“, „Packliste …“, „Umzug erstens … zweitens …“, „zuerst … dann …“, „Notiz Milch, Brot, Eier“.
  // Läuft nach Datum, Uhrzeit usw. (die beenden die Aufzählung) und vor dem Ort. Ohne „Termin“, Ende oder Dauer wird daraus ein Task
  if (W.enum && !lines.length) {
    const L = W.enum, hard = () => claims.filter(([, , g]) => g !== "kind"), skip = a => { for (let go = true; go;) { go = false; a += /^[\s,.;:]*/.exec(low.slice(a))[0].length; const c = claims.find(([x, y]) => x <= a && y > a); if (c) { a = c[1]; go = true; } } return a; }; // „Einkaufen am Samstag Milch, Brot“: Datum dazwischen überspringen
    const stop = a => { const k = low.slice(a).search(noteStop), p = low.slice(a).search(/[.!?](?=\s|$)/); return Math.min(src.length, k >= 0 ? a + k : Infinity, p >= 0 ? a + p : Infinity, ...claims.filter(([x]) => x > a).map(([x]) => x)); };
    const headed = a => { let t = "", i = 0; [...claims].sort((x, y) => x[0] - y[0]).forEach(([x, y]) => { if (x < a) { if (x > i) t += src.slice(i, x) + " "; i = Math.max(i, y); } }); t += i < a ? src.slice(i, a) : ""; return t.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w && !W.filler.includes(w)); }; // steht vor a schon ein Titel?
    const trim = (a, b) => { // Eintrag ohne „und“, „noch“ am Anfang und „bitte“, „usw.“ am Ende
      for (let m; (m = re(`^(?:[\\s,.;:]+|(?:${L.lead})${E}\\s*)`, "iu").exec(src.slice(a, b))) && m[0];) a += m[0].length;
      for (let m; (m = re(`(?:[\\s,.;:]+|\\s(?:${L.tail}|${L.lead}))$`, "iu").exec(src.slice(a, b))) && m[0];) b -= m[0].length;
      return [a, b];
    };
    const cap = w => /^[\p{Lu}\d]/u.test(w), words = ([a, b]) => src.slice(a, b).split(/\s+/).filter(Boolean);
    // Aufzählung in [a, b] teilen: an Komma und „und“; ohne Komma im Deutschen auch vor jedem Hauptwort („Milch Brot Eier“, die Erkennung setzt oft kein Komma)
    const split = (a, b, verbs) => {
      const parts = [], sep = re(`\\s*(?:;|,(?!\\d))\\s*(?:(?:${L.and})\\s+)?|\\s+(?:${L.and})\\s+${L.vav ? "|\\s+ו(?=[\u0590-\u05FF]{2})" : ""}`, "giu"); let i = a;
      for (const m of src.slice(a, b).matchAll(sep)) { parts.push([i, a + m.index]); i = a + m.index + m[0].length; }
      parts.push([i, b]);
      let out = parts.map(([x, y]) => trim(x, y)).filter(([x, y]) => x < y);
      if (L.noun && !src.slice(a, b).includes(",")) {
        const cut = out.flatMap(([x, y]) => { const ws = [...src.slice(x, y).matchAll(/\S+/gu)], r = []; let from = x; ws.forEach((w, k) => { if (cap(w[0]) && !/^\d/.test(w[0]) && k < ws.length - 1) { r.push([from, x + w.index + w[0].length]); from = x + ws[k + 1].index; } }); return [...r, [from, y]]; });
        if (cut.length > 2 && cut.every(p => cap(words(p).at(-1)))) out = cut;
      }
      const w0 = (words(out[0] || [0, 0])[0] || "").toLowerCase();
      if (out.length < 2 || re(`^(?:${L.bad})$`, "iu").test(w0) || out.some(p => words(p).length > 6)) return null;
      return L.noun && !verbs && !out.every(p => words(p).some(cap)) ? null : out; // Dinge haben im Deutschen ein Hauptwort: „Einkaufsliste schreiben und abschicken“ ist keine Aufzählung
    };
    const put = (items, n = false) => items.forEach(([a, b]) => { if (a < b && free(a, b)) { lines.push({ at: a, t: src.slice(a, b), n }); claim(a, b, "note"); } });
    const lead = (a, b) => { if (free(a, b)) claim(a, b, "kind"); };
    // Zwischenräume, Kommas und „und“ zwischen den Einträgen sind blass
    const glue = (a, b) => { let i = a; claims.filter(([x, y]) => x >= a && y <= b).sort((x, y) => x[0] - y[0]).forEach(([x, y]) => { if (x > i) lead(i, x); i = Math.max(i, y); }); if (i < b) lead(i, b); };
    // 1. Reihenfolge: „erstens … zweitens …“, „Punkt eins … Punkt zwei …“, „zuerst … dann …“
    const marks = [...low.matchAll(re(`${B}(?:(?:${L.lead})\\s+)*(?:(${L.strong})|(${L.count})|(${L.first})|(${L.next}))${E}[\\s:,]*`))].filter(m => !hard().some(([x, y]) => m.index < y && m.index + m[0].length > x)), k0 = marks.findIndex(m => m[1] || m[2] || m[3]);
    if (k0 >= 0) {
      const run = marks.slice(k0), m0 = run[0], runs = run.map((m, k) => { const a = m.index + m[0].length, b = Math.min(stop(a), run[k + 1]?.index ?? Infinity); return [m, trim(a, b)]; }).filter(([, [a, b]]) => a < b);
      if (runs.length && (m0[1] || runs.length > 1 && (m0[2] || headed(m0.index)))) runs.forEach(([m, p]) => { lead(m.index, m.index + m[0].length); put([p]); });
    }
    // 2. Aufzählung hinter Einleitung, Listenwort oder Einkauf
    const list = (pattern, fn) => { if (!lines.length) for (const m of low.matchAll(re(`${B}(?:${pattern})${E}`))) { if (lines.length || hard().some(([x, y]) => m.index < y && m.index + m[0].length > x)) continue; const from = fn(m); if (from == null) continue; const at = skip(from), did = re(`^(?:${L.did})${E}`, "iu").exec(src.slice(at)), a = did ? skip(at + did[0].length) : at, b = stop(a);
      if (re(`^(?:${L.and})${E}`, "iu").test(src.slice(a))) continue; // „Kuchen mitbringen und …“: neue Tätigkeit, keine Aufzählung
      const items = split(a, b, m.verbs), named = did && m.key === false; if (!items) continue; // named: „Folgende Sachen einkaufen Milch, …“ ohne Titel davor: die Tätigkeit wird der Titel
      if (m.key || named) glue(m.index, m.index + m[0].length); if (did && !named) glue(at, at + did[0].length);
      const last = items.at(-1), tail = L.buy && items.slice(0, -1).every(p => cap(words(p).at(-1))) && re(`\\s+(?:${L.buy})$`, "iu").exec(src.slice(...last)); if (tail) last[1] -= tail[0].length; // „Wocheneinkauf Milch, Brot und Eier mitbringen“
      put(items); glue(a, b); } };
    // „Am Samstag Milch, Brot und Eier kaufen“: ab drei Dingen; ohne anderen Titel ist die Tätigkeit der Titel
    if (!lines.length && L.buy) for (const m of low.matchAll(re(`\\s+(?:${L.buy})${E}`))) {
      const b = m.index, from = Math.max(0, ...hard().filter(([x]) => x < b).map(([, y]) => y)), pre = re(`^(?:[\\s,.;:]|(?:${L.we})${E})*`, "iu").exec(src.slice(from, b))[0].length, a = from + pre;
      const items = a < b && src.slice(a, b).includes(",") && split(a, b);
      if (lines.length || !items || items.length < 3 || !items.every(p => words(p).filter(cap).length === 1 && cap(words(p).at(-1)))) continue;
      for (const x of low.slice(0, a).matchAll(re(`${B}(?:${L.we})${E}`))) lead(x.index, x.index + x[0].length); // „Wir müssen am Samstag …“ ist kein Titel
      if (headed(from)) lead(b, b + m[0].length); if (pre) glue(from, a); put(items); glue(a, b);
    }
    const own = m => { const a = m.index + m[0].length, x = re(`^\\s+(?:${L.of})\\s+(?:(?:den|die|das|der|dem|meine[nr]?|the|my|our)\\s+)?([\\p{L}-]+)`, "iu").exec(src.slice(a)); return a + (x && (cap(x[1]) || !L.noun) ? x[0].length : 0); }; // „Packliste für Rom Zahnbürste, …“: „für Rom“ gehört zum Titel
    list(L.drop, m => { m.key = headed(m.index); m.verbs = true; return m.key ? m.index + m[0].length : own(m); });
    list(L.intro, m => { m.key = m.verbs = true; return headed(m.index) ? m.index + m[0].length : null; });
    list(L.own, own);
    list(L.shop, m => m.index + m[0].length);
    // 3. „Notiz Milch, Brot und Eier“: ab drei Dingen; ein Satz („Karte, Ausweis und Geld mitnehmen“) bleibt Notiz
    if (!lines.length && noted && L.noun && f.note && !f.note.includes("\n")) {
      const at = src.lastIndexOf(f.note), items = at >= 0 && f.note.includes(",") && split(at, at + f.note.length);
      if (items?.length > 2 && items.every(p => words(p).length < 4 && cap(words(p).at(-1)))) { items.forEach(([a, b]) => lines.push({ at: a, t: src.slice(a, b), n: false })); f.note = ""; }
    }
    if (lines.length) { writeLines(f.note); if (!f.type && !f.end && !f.dur) kind = "task"; }
  }
  // Ort (nur bei Terminen sinnvoll; Tasks haben keinen): „bei Doktor Weber, Hauptstraße 12“ bis zum nächsten erkannten Stück
  const isTask = () => kind === "task";
  if (W.listIn) each(`${B}(?:${W.listIn})[\\s.,]*$`, m => [[0, m[0].length, "kind"]]); // „… in der Liste“, Satz endet vor dem Namen
  const streetRe = W.street ? `(?:[\\p{L}-]*\\s?(?:${W.street})\\.?)` : null, isStreet = v => !!streetRe && re(`^${streetRe}(?:\\s+\\d+\\s?[a-z]?)?${E}`, "iu").test(v.trim());
  if (!isTask()) each(`${B}(${W.place})\\s+`, m => {
    const a = m.index + m[0].length;
    const next = Math.min(src.length, ...claims.filter(([x]) => x >= a).map(([x]) => x));
    let val = src.slice(a, next);
    if (re(`^(?:(?:der|die|das|the)\\s+)?(?:${[W.titleKw, "liste", "list", "kalender", "calendar"].filter(Boolean).join("|")})${E}`, "iu").test(val)) return /^(?:liste|list|kalender|calendar)(?:\s+\S+)?$/i.test(val.trim()) ? [[0, m[0].length + val.length, "kind"]] : false; // „… an der Titel ist …“, „im Kalender Xyz“ mit unbekanntem Namen: kein Ort
    const first = val.trim()[0] || "";
    if ((lang === "de" || lang === "en") && !/[\p{Lu}\d]/u.test(first) && !isStreet(val)) return false; // Ort beginnt groß, mit Ziffer oder ist eine Straße („bei Edeka“, „in der burgsdorfstraße 2“, nicht „bei schönem Wetter“)
    val = val.replace(/[\s,.;:]+$/, "");
    for (let w; (w = /(?:^|\s)([\p{L}]+)$/u.exec(val)) && (W.filler.includes(w[1]) || /^(termin|eintrag|appointment)$/i.test(w[1]));) val = val.slice(0, w.index).replace(/[\s,.;:]+$/, ""); // „Frau Hesse am“ → „Frau Hesse“
    if (!val || src.slice(m.index, a).trim().length > 12) return false;
    f.loc = val;
    return [[0, m[0].length, "kind"], [m[0].length, m[0].length + val.length, "where"]];
  });
  // danach: Straße für sich, mit Hausnummer, auch klein geschrieben und ohne „in der“ („burgsdorfstraße 2“, „Main Street 5“)
  if (streetRe && !isTask()) each(`${B}(?:(?:${W.place})\\s+)?([\\p{L}-]+\\s?(?:${W.street})\\.?(?:\\s+\\d+\\s?[a-z]?${E})?)${E}`, m => {
    if (f.loc || !/\d/.test(m[1]) && !/(straße|strasse|street|road|avenue|allee|gasse|platz)$/i.test(m[1].replace(/\.$/, ""))) return false; // ohne Hausnummer nur eindeutige Endungen
    if (m[1].length < 5) return false;
    const [a] = pos(m, 1);
    f.loc = src.substr(m.index + a, m[1].length);
    return [[0, a, "kind"], [a, m[0].length, "where"]];
  });
  // „der Titel ist Einkaufen“: ausdrücklicher Titel bis zum nächsten erkannten Stück; dann zählt nur er
  let named_ = null;
  if (W.titleKw) each(`${B}(?:${W.titleKw})${E}(?:\\s+(?:${W.iconLead})${E})*\\s*:?\\s+`, m => {
    const a = m.index + m[0].length, again = low.slice(a).search(re(`[\\s,.;:]+(?:${W.titleKw})${E}`)), next = Math.min(src.length, again >= 0 ? a + again : Infinity, ...claims.filter(([x]) => x >= a).map(([x]) => x)); // „Titel ist Malep, Titel ist Meal Prep“: der letzte zählt
    const val = src.slice(a, next).replace(/[\s,.;:]+$/, "");
    if (!val.trim()) return false;
    named_ = val.trim();
    return [[0, m[0].length, "kind"], [m[0].length, m[0].length + val.length, "title"]];
  });
  // „mit dem Titel morgen einkaufen gehen“: direkt dahinter steht schon etwas Erkanntes; dann ist „Titel“ nur das Stichwort und der Titel der Rest
  if (W.titleKw && !named_) each(`${B}(?:${W.titleKw})${E}\\s*:?\\s+`, m => claims.some(([x]) => x === m.index + m[0].length) ? [[0, m[0].length, "kind"]] : false);
  imps.forEach(([, b]) => { // „das ist ein sehr wichtiger Task …“: das Wort dahinter ist nie der Titel
    const m = re(`^\\s+(?:(?:neue[nrs]?|new)\\s+)?(${NOUN})${E}`, "iu").exec(low.slice(b)); if (!m || !free(b, b + m[0].length)) return;
    claim(b, b + m[0].length, "kind"); if (!f.type && !re(`^(?:${O0.any})$`, "iu").test(m[1])) kind = re(`^(?:${O0.event})$`, "iu").test(m[1]) ? "event" : "task";
  });
  // „wichtigen“ als eigene Pille: aus dem Stück herauslösen, in dem es steckt
  imps.forEach(([a, b]) => {
    const k = claims.findIndex(([x, y]) => x <= a && y >= b);
    if (k < 0) return claim(a, b, "imp");
    const [x, y, g] = claims[k];
    claims.splice(k, 1); claim(x, a, g); claim(a, b, "imp"); claim(b, y, g);
  });
  // Titel: was übrig ist, ohne Füllwörter
  claims.sort((x, y) => x[0] - y[0]);
  const segs = [], titleParts = [];
  let i = 0;
  const pushFree = (a, b) => {
    const chunk = src.slice(a, b);
    const words = [...chunk.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’\-.]*|[^\p{L}\p{N}]+/gu)];
    const isWord = w => /[\p{L}\p{N}]/u.test(w[0][0]);
    const fill = w => W.filler.includes(w.toLowerCase().replace(/[.,]$/, "")) || (lang === "he" && /^ו$/.test(w));
    const wl = words.filter(isWord);
    let lo = 0, hi = wl.length;
    while (lo < hi && fill(wl[lo][0]) && (W.edgeOnly.includes(wl[lo][0].toLowerCase()) || !W.edgeOnly.length || true)) lo++;
    const dangling = w => W.place.split("|").includes(w.toLowerCase()); // „… bei“ am Ende (Satz noch nicht fertig gesprochen): kein Titel
    while (hi > lo && (fill(wl[hi - 1][0]) || dangling(wl[hi - 1][0])) && !(/^in$/i.test(wl[hi - 1][0]) && /^(sign|log|check)$/i.test(wl[hi - 2]?.[0] || ""))) hi--; // „Sign in“ ist ein Titel
    const keep = new Set(wl.slice(lo, hi).filter(w => !(W.inner.includes(w[0].toLowerCase()) || (fill(w[0]) && !W.edgeOnly.includes(w[0].toLowerCase())))));
    words.forEach(w => {
      const g = keep.has(w) ? "title" : isWord(w) ? "kind" : "";
      const last = segs.at(-1);
      if (!isWord(w) && last?.g === "title" && keep.size) { segs.push({ t: w[0], g: "" }); return; }
      if (last && last.g === g) last.t += w[0]; else segs.push({ t: w[0], g });
    });
    const t = [...keep].map(w => w[0].replace(/[.,;:]$/, "").replace(lang === "de" ? /^(ab|an|auf|aus|ein|mit|nach|vor|weg|zurück|her|hin|los|fest|um|durch|zusammen)zu(\p{Ll}{3,}en)$/u : /^$/, "$1$2").replace(lang === "de" ? /^(\p{L}{3,}?)-?termine?$/iu : /^$/, "$1")).join(" "); // „abzustellen“ → „abstellen“, „Kinotermin“ → „Kino“
    if (t) titleParts.push(t);
  };
  claims.forEach(([a, b, g]) => {
    if (a < i) return;
    if (a > i) pushFree(i, a);
    segs.push({ t: src.slice(a, b), g });
    i = b;
  });
  if (i < src.length) pushFree(i, src.length);
  // Leerraum zwischen Pillen ohne Gruppe; Titel-Lücken (Satzzeichen zwischen Titelwörtern) gehören zum Titel
  segs.forEach((s, k) => { if (s.g === "" && /^\s*$/.test(s.t) && segs[k - 1]?.g === "title" && segs[k + 1]?.g === "title") s.g = "title"; });
  for (let k = segs.length - 1; k > 0; k--) if (segs[k].g === segs[k - 1].g) { segs[k - 1].t += segs[k].t; segs.splice(k, 1); } // gleiche Gruppe am Stück = eine Pille
  // Titel: „Zahnarzttermin“ → „Zahnarzt“ (passt so zu früheren Einträgen)
  // mehrere Stücke ergeben selten einen Titel: über vier Wörter zählt nur das erste; doppelte Wörter („einkaufen einkaufen“) einmal
  const tp = named_ ? [named_] : titleParts.join(" ").split(/\s+/).length > 4 ? titleParts.slice(0, 1) : titleParts;
  if (f.type) { const t = f.type; delete f.type; f.type = t; } // feste Reihenfolge der Felder (Tests)
  if (!tp.length && f.loc && kind !== "task" && !named_ && /termin|appointment|eintrag/.test(low)) tp.push(f.loc.replace(lang === "de" ? /^(?:der|die|das|dem|den)\s+/i : /^(?:the)\s+/i, "")); // „Termin beim Notar“: Titel = Notar
  if (tp.length) { const t = [...new Set(tp.join(" ").split(/\s+/).filter(Boolean))].join(" ").replace(/\s+/g, " ").trim().replace(lang === "de" ? /^(\p{L}{3,})termin$/iu : /^$/, "$1"); f.title = /^\p{Ll}+\p{Lu}/u.test(t) ? t : t[0].toLocaleUpperCase(lang) + t.slice(1); } // „iOS“, „iPhone“ bleiben klein
  delete f.pm; delete f.am;
  if (f.title && lang !== "he") f.title = f.title.replace(lang === "en" ? /\s+as$/i : /\s+als$/i, ""); // „Einkaufen … als Erinnerung“
  if (f.loc) f.loc = f.loc.replace(/(^|\s)(frau|herrn?|dr\.?|doktor|mrs?\.?|ms\.?)\s+(\p{Ll})/giu, (_, a, t, c) => a + t[0].toUpperCase() + t.slice(1) + " " + c.toUpperCase()); // „bei Frau feste“: Namen groß
  if (!kind && lines.length && !f.end && !f.dur) kind = "task"; // Aufzählung ohne Ende und Dauer: eher ein Task
  if (!kind) {
    const tw = (f.title || "").split(/\s+/), last = tw.at(-1) || "", first = (tw[0] || "").toLowerCase();
    const inf = lang === "de" && tw.length > 1 && last === last.toLowerCase() && /(en|ern|eln)$/.test(last) && !(W.eventVerbs || []).includes(last); // „Müll rausbringen“, „Blumen gießen“
    const verbs = tw.some(w => W.taskVerbs.includes(w.toLowerCase())) || inf || (lang === "en" && W.taskVerbs.includes(first));
    if (verbs && !f.end && !f.loc && !f.dur && !f.link) kind = "task";
    else kind = f.start || f.end || f.loc || f.link || f.dur || (f.notify != null) ? "event" : verbs || f.imp || f.note || f.show || f.list ? "task" : f.cal ? "event" : null;
  }
  if (kind === "task" && f.cal && !f.list) { const c = cals.find(([id]) => id === f.cal)?.[1], l = lists.find(([, n]) => n.toLowerCase() === c?.toLowerCase()); if (l) f.list = l[0]; } // Task „im Kalender Sport“: die gleichnamige Liste
  return { kind, f, segs: segs.filter(s => s.t), named: !!named_, ...(lines.length ? { subs: true, add: !noted } : {}) };
}
// Mit Korrekturen: „…, ich meinte Burgsdorfstraße“, „nicht um 9, sondern um 10“, „um 10 statt um 9“.
// Der Text wird an den Korrekturwörtern in Stücke geteilt; jedes Stück wird für sich zerlegt und korrigiert das vorige (fixVoice).
// corr: der Text beginnt mit einer Korrektur (beim Nachsprechen korrigiert er die vorige Aufnahme)
// Gesprochene Sprache am Text erkennen (die App kann deutsch sein, gesprochen wird englisch): hebräische Schrift → he; sonst zählen typische Wörter. Unklar → fallback (App-Sprache bzw. was Android erkannt hat)
const LANG_WORDS = {
  de: /\b(und|um|uhr|morgen|übermorgen|heute|termin|ich|mich|mir|der|die|das|dem|den|ein|eine|einen|mit|nicht|ist|zum|zur|nächste[nr]?|jeden|erinnere?|aufgabe|bis|von|im|beim|halb|viertel|minuten|stunden?|woche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|kaufen|anrufen|abends|vormittags|nachmittags)\b/giu,
  en: /\b(and|at|tomorrow|today|the|with|meeting|appointment|remind|me|my|to|on|for|next|every|until|from|in|of|o'?clock|half|quarter|minutes?|hours?|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|buy|call|pm|evening|morning|afternoon|task|event)\b/giu,
};
export function voiceLang(text, fallback = LANG) {
  const t = String(text || "");
  if (/[\u0590-\u05FF]/.test(t)) return "he";
  const n = k => (t.match(LANG_WORDS[k]) || []).length, de = n("de"), en = n("en");
  if (de === en) return fallback === "he" ? "en" : fallback; // lateinische Schrift bei hebräischer App: eher Englisch
  return de > en ? "de" : "en";
}
// Sprachbefehl am Ende („okay, speichern“, „lösch das“): wird nicht ausgewertet, sondern als blasse Pille angehängt; res.cmd = "save" | "drop"
export function parseVoice(text, opts = {}) {
  const W = WORDS[opts.lang || LANG] || DE, src = String(text || "").trim().replace(/(\d)\s*([ap])\.\s?m\b\.?|(\d)\s*([ap])m\b/giu, (_, a, b, c, d) => `${a || c} ${(b || d).toLowerCase()}m`); // Erkennung schreibt „7 A.M“, „2PM“
  const all = k => [W[k], ...Object.values(WORDS).filter(x => x !== W).map(x => x[k])].filter(Boolean).join("|"); // Befehl in jeder Sprache („… delete, löschen, verwerfen“)
  const m = W.cmdSave && src.match(new RegExp(`(^|[\\s,.;:!?])((?:okay|ok|also|so|gut|und|dann|jetzt|bitte|ja)[\\s,]+)*(${all("cmdSave")}|${all("cmdDrop")})[\\s.!?]*$`, "iu"));
  if (!m) return parseBody(src, opts);
  let at = m.index + m[1].length;
  const prevW = /(^|[\s,.;:!?])(\p{L}{4,})[\s,]*$/u.exec(src.slice(0, at)), cw = m[3].toLowerCase().split(/\s+/).at(-1);
  if (prevW && dist(prevW[2].toLowerCase(), cw) <= 2) at = prevW.index + prevW[1].length; // „bewerfen verwerfen“: erster Versuch verhört
  for (let k = 0; k < 3; k++) { const x = src.slice(0, at).match(new RegExp(`(^|[\\s,.;:!?])(${all("cmdSave")}|${all("cmdDrop")}|löschen|lösche|delete|discard|speichern|save|abbrechen|cancel)[\\s,.!?]*$`, "iu")); if (!x) break; at = x.index + x[1].length; } // „delete, löschen, verwerfen“: alle Befehlswörter am Ende weg
  const head = src.slice(0, at), cmd = new RegExp(`^(?:${all("cmdDrop")})$`, "iu").test(m[3].toLowerCase()) ? "drop" : "save";
  const r = head.trim() ? parseBody(head, opts) : { kind: null, f: {}, segs: [], corr: false };
  return { ...r, segs: [...r.segs, { t: src.slice(at), g: "kind" }], cmd };
}
function parseBody(text, opts = {}) {
  const lang = opts.lang || LANG, W = WORDS[lang] || DE, src = String(text || ""), low = src.toLowerCase();
  const cuts = []; // [von, bis, Art]: "corr" = Korrekturwort (blass), "gone" = gestrichen
  const hit = (a, b) => cuts.some(([x, y]) => a < y && b > x);
  const scan = (pattern, fn) => { for (const m of low.matchAll(new RegExp(pattern, "giu"))) if (!hit(m.index, m.index + m[0].length)) fn(m); };
  // „nicht X, sondern Y“: X gestrichen
  scan(`${B}(${W.not})\\s+(.{1,40}?)[,\\s]+(${W.but})${E}[,]?`, m => { cuts.push([m.index, m.index + m[0].length - m[3].length - (m[0].endsWith(",") ? 1 : 0), "gone"], [m.index + m[0].lastIndexOf(m[3]), m.index + m[0].length, "corr"]); });
  // „Mail Prep nicht Mail Prep, Meal Prep“: Wiederholung mit „nicht“ dazwischen, beides gestrichen
  scan(`${B}(\\p{L}[\\p{L} ]{1,40}?)\\s+(?:${W.not})\\s+\\1${E}[,]?`, m => { cuts.push([m.index, m.index + m[0].length, "gone"]); });
  // „statt X“: X bis zum Komma, zum Satzende oder bis dasselbe Einleitungswort wiederkommt („statt um 9 um 10“)
  scan(`${B}(?:${W.instead})${E}\\s+`, m => {
    const a = m.index + m[0].length, rest = low.slice(a), lead = /^[\p{L}\p{N}]+/u.exec(rest)?.[0] || "";
    let end = rest.search(/[,.;]/); if (end < 0) end = rest.length;
    const again = lead ? rest.slice(lead.length).search(new RegExp(`${B}${lead.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${E}`, "u")) : -1;
    if (again >= 0 && again + lead.length < end) end = again + lead.length;
    cuts.push([m.index, a, "corr"], [a, a + end, "gone"]);
  });
  scan(`(?:^|[\\s,.;])(?:${W.corr})${E}[,.:!]?`, m => { const a = m.index + (/^[\s,.;]/.test(m[0]) ? 1 : 0); cuts.push([a, m.index + m[0].length, "corr"]); });
  if (!cuts.length) return parseOne(src, opts);
  cuts.sort((x, y) => x[0] - y[0]);
  // Stücke: zwischen den Schnitten; „gone“ bleibt außen vor; ein Korrekturwort beginnt ein neues Stück
  let res = null, i = 0, corrNext = false, lead = true;
  const segs = [], take = (a, b) => {
    const t = src.slice(a, b);
    if (!t.trim()) { if (t) segs.push({ t, g: "" }); return; }
    let r = parseOne(t, opts);
    if (corrNext && res?.f.start && !r.f.start && /^\s*\d{1,2}(?::\d{2})?(?!\s*(?:\.|\d))/.test(t)) { const r2 = parseOne(W.at.split("|")[0] + " " + t.trim(), opts); if (r2.f.start) r = { ...r2, segs: r.segs.map(x => /^\s*\d/.test(x.t) ? { ...x, g: "when" } : x) }; } // „um 9, nein 10“: Zahl allein = Uhrzeit
    segs.push(...r.segs);
    if (!Object.keys(r.f).length) return; // nur Füllwörter („okay“): zählt nicht als eigenes Stück
    res = !res ? { ...r, corr: corrNext } : corrNext ? fixVoice(res, r) : { kind: r.f.type || res.f.type || res.kind || r.kind, f: { ...r.f, ...res.f, ...(r.f.type ? { type: r.f.type } : {}), ...(res.f.title && r.f.title ? { title: res.f.title + " " + r.f.title } : {}) } };
    lead = false; corrNext = false;
  };
  cuts.forEach(([a, b, k]) => {
    if (a < i) return;
    take(i, a);
    segs.push({ t: src.slice(a, b), g: k === "gone" ? "gone" : "kind" });
    if (k === "corr") corrNext = true;
    i = b;
  });
  take(i, src.length);
  if (!res) return { kind: null, f: {}, segs, corr: true };
  if (lead && corrNext) res.corr = true;
  for (let k = segs.length - 1; k > 0; k--) if (segs[k].g === segs[k - 1].g) { segs[k - 1].t += segs[k].t; segs.splice(k, 1); }
  return { kind: res.f.type || res.kind, f: res.f, segs: segs.filter(x => x.t), corr: !!res.corr, ...(res.subs ? { subs: true, add: !!res.add } : {}) };
}
// Ähnlichkeit zweier Wörter (Levenshtein), für „boxdorfstraße“ → „burgsdorfstraße“
const dist = (a, b) => { const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
// Korrektur einarbeiten: genannte Felder ersetzen; der Ort nur im passenden Teil („Frau Müller in der boxdorfstraße 2“ + „burgsdorfstraße“);
// ein Titel, der nur Gesagtes wiederholt („ein Zahnarzttermin in der …“), lässt den Titel stehen
const joinNote = (prev, next, swap) => { const a = (prev.f.note || "").split("\n").filter(Boolean); if (swap && prev.subs) a.pop(); return [...a, next].join("\n"); }; // Subtasks an die Notiz hängen; swap: statt des zuletzt gesagten
export function fixVoice(prev, next) {
  const f = { ...prev.f, ...next.f }, pf = prev.f, nf = next.f;
  if (next.add) f.note = joinNote(prev, nf.note, true);
  else if (prev.subs && nf.title && !next.named && !nf.note) { f.note = joinNote(prev, "- " + nf.title, true); if (pf.title) f.title = pf.title; else delete f.title; return { kind: f.type || prev.kind, f, segs: [...(prev.segs || []), ...(next.segs || [])], subs: true }; } // „Subtask Milch, nein, Hafermilch“
  if (pf.title && nf.title && !next.named) { // „der Titel ist …“ ersetzt immer
    const words = t => norm(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean), said = new Set(words((prev.segs || []).map(x => x.t).join(" ") + " " + pf.title));
    if (words(nf.title).every(w => said.has(w))) f.title = pf.title; // nur ganze Wörter: „Juan“ steckt in „Juante“, ist aber eine Korrektur
  }
  if (pf.loc && nf.loc) {
    const a = pf.loc.split(/\s+/), b = nf.loc.split(/\s+/), w0 = norm(b[0]);
    let best = -1, bd = Infinity;
    a.forEach((w, k) => { const x = norm(w), d = dist(x, w0); if (d < bd && d <= Math.max(2, Math.floor(Math.max(x.length, w0.length) * .45))) { bd = d; best = k; } });
    if (best >= 0) {
      const n = b.length; // nennt die Korrektur keine Hausnummer, bleibt die alte stehen
      f.loc = [...a.slice(0, best), ...b, ...a.slice(best + n)].join(" ");
    }
  }
  return { kind: f.type || next.kind || prev.kind, f, segs: [...(prev.segs || []), ...(next.segs || [])], ...(next.subs ? { subs: true, add: next.add && prev.add } : {}) };
}
// Protokoll der Spracheingaben (in der App gespeichert, die letzten 600; bleibt bei Updates erhalten): Rohtext je Aufnahme, Erkanntes, Gespeichertes, von Hand Korrigiertes.
// Zum Auswerten und für neue Regeln; lesen über localStorage „voice-log“
export function logVoice(rec) {
  try { // rec.id: derselbe Eintrag wird ersetzt (Zwischenstand beim Wegwechseln aus der App, dann das Ende)
    const a = JSON.parse(localStorage.getItem("voice-log") || "[]"), i = rec.id ? a.findIndex(x => x.id === rec.id) : -1, e = { at: new Date().toISOString(), ...rec };
    if (i >= 0) a[i] = e; else a.push(e);
    localStorage.setItem("voice-log", JSON.stringify(a.slice(-600)));
  } catch {}
}
export function patchVoiceLog(id, patch) { try { const a = JSON.parse(localStorage.getItem("voice-log") || "[]"), e = a.find(x => x.id === id); if (e) { Object.assign(e, patch); localStorage.setItem("voice-log", JSON.stringify(a)); } } catch {} } // z. B. Gegenprobe nachtragen
// nächster Wochentag wd ab heute (heute zählt, wenn includeToday)
function nextWd(today, wd, includeToday) {
  const d = new Date(today); d.setHours(0, 0, 0, 0);
  let n = (wd - d.getDay() + 7) % 7;
  if (n === 0 && !includeToday) n = 7;
  return addDays(d, n);
}
// Tag und Monat ohne Jahr: der nächste solche Tag (schon vorbei = nächstes Jahr)
function dateOf(today, d, mo, y) {
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  let x = new Date(y ?? t.getFullYear(), mo - 1, d);
  if (y == null && x < t) x = new Date(t.getFullYear() + 1, mo - 1, d);
  return x;
}

// Nachsprechen: der neue Teil füllt die darin genannten Felder, später Gesagtes ersetzt früher Gesagtes. Der Text wird angehängt.
export function mergeVoice(prev, next) {
  if (!prev) return next;
  const sep = prev.segs.length && next.segs.length ? [{ t: " ", g: "" }] : [];
  if (next.corr) { const r = fixVoice(prev, next); return { ...r, segs: [...prev.segs, ...sep, ...next.segs] }; } // beginnt mit „ich meinte …“: korrigiert die vorige Aufnahme
  const f = { ...prev.f, ...next.f };
  if (next.add) f.note = joinNote(prev, next.f.note);
  return { kind: f.type || next.kind || prev.kind, f, segs: [...prev.segs, ...sep, ...next.segs], ...(next.subs ? { subs: true, add: !!next.add && !prev.f.note } : {}) }; // ausdrücklich „Termin“/„Task“ gesagt: gilt, bis das Gegenteil gesagt wird
}

// ---------- Ergänzen ohne KI ----------
// 1. Frühere Einträge mit gleichem Titel: je Feld gewinnt der Wert mit dem höchsten Gewicht. Neuere zählen mehr: Gewicht halbiert sich je älterem Eintrag,
//    darum schlägt der letzte Eintrag jede Zahl älterer (der Zahnarzt ist umgezogen: die neue Adresse gilt, auch wenn die alte dreimal vorkam).
// 2. Wortlisten je Kalender bzw. Liste (wie die Icon-Wortlisten). 3. Sonst nichts (die Oberfläche lässt den Standard stehen).
const KEYWORDS = {
  list: {
    Shopping: ["kauf*", "einkauf*", "besorg*", "milch", "brot", "supermarkt", "edeka", "rewe", "aldi", "lidl", "drogerie", "dm", "buy", "groceries", "shopping", "supermarket", "לקנות", "קניות", "סופר", "חלב", "לחם"],
    Finanzen: ["bezahl*", "überweis*", "rechnung*", "steuer*", "bank", "versicherung*", "miete", "pay*", "invoice*", "tax*", "bill*", "rent", "לשלם", "חשבון", "מס", "בנק"],
    Geschenke: ["geschenk*", "gift*", "present*", "מתנה", "מתנות"],
    Arbeit: ["präsentation*", "bericht*", "kunde*", "kunden*", "büro", "chef", "report*", "client*", "office", "boss", "מצגת", "לקוח", "משרד", "דוח"],
    Sport: ["training*", "trainier*", "laufen", "joggen", "gym", "yoga", "crossfit", "schwimm*", "fitness", "workout*", "run", "running", "swim*", "אימון", "ריצה", "יוגה", "שחייה"],
  },
  cal: {
    Arbeit: ["meeting*", "besprechung*", "call", "termin beim chef", "kunde*", "kunden*", "büro", "konferenz*", "präsentation*", "interview*", "office", "client*", "conference", "פגישת עבודה", "ישיבה", "לקוח", "משרד"],
    Sport: ["training*", "laufen", "joggen", "gym", "yoga", "crossfit", "schwimm*", "fitness", "workout*", "fußball", "tennis", "run", "running", "football", "soccer", "swim*", "אימון", "ריצה", "יוגה", "שחייה", "כדורגל"],
    Reisen: ["flug", "flight", "zug", "train", "reise*", "hotel", "urlaub", "trip", "vacation", "holiday", "טיסה", "רכבת", "מלון", "חופשה"],
    Seminare: ["seminar*", "workshop*", "kurs", "course", "webinar*", "סמינר", "סדנה", "קורס"],
    Geburtstage: ["geburtstag*", "birthday*", "יום הולדת"],
  },
};
const kwHit = (title, kws) => { const w = norm(title).split(/[^\p{L}\p{N}]+/u).filter(Boolean), t = " " + w.join(" ") + " "; return kws.some(k => { const n = norm(k.replace(/\*$/, "")); return n.includes(" ") ? t.includes(" " + n + " ") : k.endsWith("*") ? w.some(x => x.startsWith(n)) : w.includes(n); }); };
const created = (x, i) => { const m = /^[a-z](\w{8})/.exec(String(x.id || "")), t = m ? parseInt(m[1], 36) : NaN; return t > 1.5e12 && t < 4e12 ? t : i; }; // Zeitpunkt aus der ID (Präfix + Date.now in Basis 36), sonst die Reihenfolge
export function guessVoice(title, kind, { extra = EXTRA, tasks = TASKS || [], calIds = null, listIds = null } = {}) {
  const out = {}, src = {}, key = norm(title || "").trim();
  if (!key) return { g: out, src };
  const same = (kind === "task" ? tasks : extra).map((x, i) => [x, created(x, i)]).filter(([x]) => norm(x.title || "").trim() === key && !x.feed).sort((a, b) => b[1] - a[1]);
  const vote = (get, field) => {
    const score = new Map();
    same.forEach(([x], rank) => { const v = get(x); if (v == null || v === "") return; const k = JSON.stringify(v); score.set(k, (score.get(k) || 0) + 0.5 ** rank); });
    if (!score.size) return;
    out[field] = JSON.parse([...score].sort((a, b) => b[1] - a[1])[0][0]);
    src[field] = "hist";
  };
  if (kind === "task") {
    vote(x => listIds && !listIds.includes(x.list) ? null : x.list, "list");
    vote(x => x.icon, "icon");
  } else {
    vote(x => calIds && !calIds.includes(x.calendar) ? null : x.calendar, "cal");
    vote(x => x.loc, "loc");
    vote(x => x.start && x.end && !x.allDay ? (mins(x.end) - mins(x.start) + 1440) % 1440 || null : null, "dur");
    vote(x => x.icon, "icon");
    vote(x => x.notify, "notify");
  }
  const field = kind === "task" ? "list" : "cal", ids = kind === "task" ? listIds : calIds;
  if (out[field] == null) {
    const hit = Object.entries(KEYWORDS[kind === "task" ? "list" : "cal"]).find(([id, kws]) => (!ids || ids.includes(id)) && kwHit(title, kws));
    if (hit) { out[field] = hit[0]; src[field] = "word"; }
  }
  return { g: out, src };
}
