// Person aus den Kontakten des Handys in einem Titel („@Tat…“): Suche, passende Angabe zum Titel, gespeicherte Form
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ohne Oberfläche. Kontakte liest nur die Android-Hülle (ContactsPlugin.java, Berechtigung beim ersten „@“); am Rechner erscheinen die gespeicherten Angaben.
// Am Task bzw. Termin steht who = { n: Name, k: Art, v: Angabe, l: Bezeichnung }: nur die Angabe, die zum Titel passt, nie der ganze Kontakt. Der Name bleibt normaler Text im Titel
const plugin = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Contacts : null;
export const hasContacts = () => !!plugin();

// Wörter im Titel, die sagen, was gebraucht wird (Deutsch, Englisch, Hebräisch). Die Reihenfolge entscheidet, das erste passende gilt: „wegen Brief anrufen“ ist ein Anruf, „Brief schreiben“ keine E-Mail.
// Trifft die Liste nicht, wählt man die Angabe im Menü selbst (pick)
const word = list => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "iu");
const SEND = "(?:ver|ab|zu|los|hin)?(?:zu)?(?:schicken|senden)|send|ship";
const POST = [
  word("\\p{L}*briefe?|(?:post|gruß|grußs|glückwunsch|geburtstags|weihnachts|einladungs|dankes|trauer|beileids|hochzeits|ansichts|urlaubs|oster|neujahrs)karten?|karte|(?:\\p{L}+-?)?pakete?|päckchen|einschreiben|post|per post|porto|briefmarken?|letters?|(?:post)?cards?|parcels?|packages?|מכתב|גלויה|חבילה"),
  new RegExp(`(?<!\\p{L})(?:geschenke?|blumen|blumenstrauß|strauß|buch|bücher|gifts?|presents?|flowers|books?|מתנה|פרחים)(?!\\p{L}).*(?:${SEND}|לשלוח)`, "iu"),
];
const KIND_RE = [
  ["tel", word("(?:zurück|an|durch)?rufen|(?:zurück|an|durch)zurufen|(?:an|rück)rufe?|ruf|rufe|telefonieren|telefonat|telefontermin|telefon|telefonisch|anklingeln|durchklingeln|klingeln|bimmeln|handy|sms|simsen|whats ?app(?:en)?|signal|telegram|facetime|call|calling|phone|ring up|text|להתקשר|שיחה|לצלצל|טלפון|וואטסאפ|סמס")],
  ["mail", word("(?:an)?mailen|mail|mails|e-?mails?|(?:zurück|an)gemailt|per mail|rundmail|newsletter|emailing|מייל|אימייל")],
  ...POST.map(re => ["ort", re]),
  ["tel", word("bescheid|gratulieren|nachricht|absprechen|absprache|rücksprache|durchgeben|nachfragen|message|congratulate|הודעה")], // kurz melden: Nummer
  ["mail", word(`(?:zurück|an)?schreiben|zurückzuschreiben|antworten|beantworten|antwort|weiterleiten|${SEND}|unterlagen|rechnung|angebot|bewerbung|write|reply|respond|answer|forward|invoice|לכתוב|לענות|לשלוח`)],
  ["ort", word("besuchen|besuche?|vorbeifahren|vorbeischauen|vorbeigehen|vorbeikommen|vorbeibringen|hinfahren|hinbringen|hingehen|fahren|hinbringen|bringen|liefern|lieferung|abholen|abliefern|abgeben|einwerfen|umzug|bei|zu|zum|zur|visit|at|drop off|drop by|pick up|deliver|delivery|drive to|לבקר|ביקור|אצל|להביא|לאסוף|למסור")],
];
export const isPost = title => POST.some(re => re.test(title)); // Brief oder Paket: Anschrift ja, Knopf „Route“ nein
// Art der Angabe zum Titel: "tel" | "mail" | "ort" | "" (der Name selbst zählt nicht)
export function whoKind(title, name = "") {
  const t = name ? title.replace(name, " ") : title;
  return KIND_RE.find(([, re]) => re.test(t))?.[0] || "";
}
// Gerade getipptes „@…“ vor dem Cursor: { at: Stelle des @, q: Suchtext } oder null. Mitten im Wort (E-Mail-Adresse) zählt es nicht
export function atQuery(text, caret = text.length) {
  const m = /(?:^|[\s(])@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  return m && !/^\s/.test(m[1]) ? { at: caret - m[1].length - 1, q: m[1].trimEnd() } : null;
}
// Welche Angabe gilt: die von Hand gewählte (pick, gespeichert als m: 1), sonst die zum Titel
export const kindFor = (c, title) => c.pick || whoKind(title, c.n);
// Kontakt c = { n, tel, mail, ort: [[Bezeichnung, Angabe], …] } → gespeicherte Form für diesen Titel
export function whoOf(c, title) {
  if (!c || !title.includes(c.n)) return undefined; // Name aus dem Titel gelöscht: Verknüpfung weg
  const k = kindFor(c, title), x = k && c[k]?.[0];
  return x ? { n: c.n, k, v: x[1], l: x[0] || undefined, m: c.pick ? 1 : undefined } : { n: c.n };
}
// Gespeicherte Form → Kontakt mit dem, was bekannt ist (part: der Rest steht nur im Handy)
export const contactOf = w => w?.n ? { n: w.n, tel: [], mail: [], ort: [], part: true, pick: w.m ? w.k : undefined, ...(w.k ? { [w.k]: [[w.l || "", w.v]] } : {}) } : null;

let run = 0;
// Suche: Liste der Kontakte, "denied" ohne Erlaubnis, null = überholt (es wurde weitergetippt) oder nicht möglich
export async function findContacts(q) {
  const p = plugin(), mine = ++run;
  if (!p) return null;
  try {
    const r = await p.search({ q });
    return mine !== run ? null : r.denied ? "denied" : r.list || [];
  } catch (err) { console.warn("Kontakte", err); return null; }
}
// Genau dieser Name (gespeicherter Eintrag, dessen Titel jetzt eine andere Angabe braucht); läuft neben der Suche
export async function lookupContact(n) { try { return (await plugin().search({ q: n })).list?.find(c => c.n === n) || null; } catch { return null; } }
// Alle Namen und Spitznamen für den Abgleich beim Sprechen (voice.js, speakPerson); [] ohne Erlaubnis, gefragt wird dabei nie
export async function contactNames() { try { return (await plugin().names()).list || []; } catch { return []; } }
export const stopSearch = () => { run++; };
