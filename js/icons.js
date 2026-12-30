// Symbole: Icon-Datenbank für die Auswahl, Emoji-Suche, Symbol-Zuordnungen (Wortlisten) und welches Symbol ein Eintrag bekommt
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { calIcon, FIXED_CAL_ICON } from "cals";
import { FA } from "fa-icons";
import { bumpData, getSetting, readStore, saveLocal, setSetting } from "store";
// Icon-Auswahl: [Emoji oder "fa:Name", Stichwörter]. Die ersten 31 sind die Vorschläge ohne Suchbegriff.
const P = c => String.fromCodePoint(c, 0x1F3FB); // Person mit hellem Hautton
const LIFT = "\u{1F3CB}\u{1F3FB}\u200D\u2642\uFE0F";
export const ICON_DB = [
  [P(0x1F3C3), "joggen laufen rennen lauf running sport jogging run jog ריצה הריצה ריצת ריצות לרוץ גוגינג"],
  ["fa:yoga", "yoga meditation entspannung lotussitz achtsamkeit meditation mindfulness stretching pilates יוגה מדיטציה פילאטיס מתיחות"],
  [LIFT, "gewichtheben krafttraining hantel crossfit wod endurance gym fitness training weightlifting weights strength barbell workout כושר אימון אימונים משקולות קרוספיט"],
  ["fa:bizeps", "bizeps training push-up pushup push up liegestütz liegestütze kraft sport arm muskel biceps pushups muscle שרירים שריר שכיבות סמיכה בייספס"],
  [P(0x1F6B4), "radfahren fahrrad rad bike cycling bicycle cycle biking אופניים רכיבה אופנים"],
  [P(0x1F3CA), "schwimmen schwimmbad swimming swim pool שחייה שחיה בריכה לשחות"],
  ["⚽", "fußball fussball ball football soccer כדורגל כדור כדור-רגל"],
  ["🍲", "essen kochen meal prep eintopf cooking cook stew mealprep בישול לבשל תבשיל"],
  ["🍽️", "restaurant abendessen essen gehen dinner supper eating out מסעדה ערב"],
  ["☕", "kaffee café pause coffee break קפה הפסקה"],
  ["🧺", "einkaufen wäsche korb supermarkt einkaufswagen shopping groceries laundry supermarket shop קניות לקנות סופר סופרמרקט כביסה"],
  ["🪚", "tischlern tischler tischlerei tischlein kreissäge handkreissäge handwerk säge basteln carpentry woodwork woodworking saw circular-saw crafts diy נגרות נגר מסור יצירה יצירות"],
  ["💼", "arbeit job büro work office עבודה משרד"],
  ["📞", "telefon anruf call anrufen phone calling טלפון שיחה שיחות להתקשר"],
  ["💻", "computer laptop meeting online webinar מחשב לפטופ וובינר זום מקוון"],
  ["🎓", "seminar schulung kurs lernen universität training course class lecture university study learning קורס קורסים לימודים אוניברסיטה הרצאה סמינר"],
  ["✈️", "flug reise urlaub flughafen fliegen flight travel holiday vacation airport flying טיסה טיסות לטוס תעופה חופשה"],
  ["🧳", "koffer reise urlaub packen suitcase luggage packing trip מזוודה מזוודות אריזה לארוז"],
  ["🦷", "zahnarzt zahn dentist dental tooth teeth שיניים שן רופא-שיניים רופאת-שיניים שיננית"],
  ["🏥", "arzt krankenhaus untersuchung doctor hospital appointment checkup gp clinic רופא רופאה בדיקה מרפאה חולים ביקורת"],
  ["🎂", "geburtstag kuchen feier birthday cake celebration bday הולדת יומולדת עוגה"],
  ["🎬", "kino film cinema movie movies קולנוע סרט סרטים"],
  ["🎵", "musik konzert leipzig bach gewandhaus music concert gig מוזיקה מוסיקה קונצרט הופעה נגינה"],
  ["💖", "freunde familie liebe date herz friends family love heart חברים משפחה אהבה דייט"],
  // Font-Awesome-Icons ohne Emoji-Vorbild ("fa:" + Name aus fa-icons.js)
  ["fa:headset", "headset kopfhörer support hotline call telefonkonferenz konferenz teammeeting headphones אוזניות תמיכה"],
  ["fa:comments", "comments comment gespräch gespräche chat kommentare besprechung austausch conversation discussion דיון התייעצות"],
  ["fa:users", "users user team gruppe leute personen meeting konferenz people group צוות קבוצה אנשים ישיבה"],
  ["fa:chalkboard", "chalkboard tafel schule unterricht workshop seminar präsentation school lesson teaching classroom סדנה שיעור שיעורים כיתה"],
  ["fa:bus-side", "bus bus-side bus side busfahrt öpnv nahverkehr fahrt ausflug coach transport אוטובוס אוטובוסים"],
  ["fa:road", "road straße strasse fahrt autofahrt strecke weg street journey route דרך כביש נסיעה נסיעות"],
  ["fa:location-arrow", "location arrow location-arrow standort ort navigation route anfahrt directions place מיקום כתובת ניווט"],
  [P(0x1F6B6), "spazieren wandern gehen spaziergang walk walking stroll הליכה לצעוד צעידה"],
  [P(0x1F938), "turnen gymnastik akrobatik gymnastics acrobatics התעמלות אקרובטיקה"],
  ["🎾", "tennis racket טניס"], ["🏀", "basketball כדורסל"], ["🏓", "tischtennis פינגפונג טניס-שולחן"], ["🥾", "wandern bergsteigen טרק מסלול הרים"], ["⛷️", "ski skifahren skiing סקי"],
  ["🍕", "pizza essen פיצה"], ["🍷", "wein bar abend wine pub drinks evening יין בר משקאות פאב"], ["🥗", "salat mittagessen salad lunch סלט צהריים"], ["🍳", "frühstück brunch breakfast בוקר"],
  ["🧹", "putzen aufräumen haushalt cleaning tidying housework chores hoovering ניקיון ניקוי לנקות סידורים"], ["🔧", "reparatur werkzeug repair tools fix תיקון תיקונים כלים לתקן"], ["🌱", "garten pflanzen gießen blumen garden gardening plants watering flowers גינה גינון צמחים פרחים השקיה להשקות"],
  ["📊", "präsentation auswertung zahlen presentation report figures מצגת דוח נתונים"], ["✍️", "schreiben redaktion artikel writing editorial article כתיבה מאמר עריכה"], ["📰", "zeitung news newspaper עיתון חדשות"],
  ["📚", "lesen buch lernen bibliothek reading book library קריאה ספר ספרים ספרייה לקרוא"], ["🎤", "konferenz vortrag rede conference talk speech כנס נאום"], ["🤝", "treffen besprechung vertrag contract פגישה פגישת פגישות מפגש חוזה"],
  ["🚅", "zug bahn fahrt ice train railway rail רכבת רכבות"], ["🚗", "auto fahrt stuttgart car drive driving מכונית רכב"], ["🏨", "hotel übernachtung overnight stay מלון לינה"], ["🏖️", "strand urlaub meer beach seaside sea חוף ים"], ["🗺️", "karte ausflug map trip excursion outing טיול טיולים מפה"],
  ["💊", "medikament tabletten apotheke medication medicine pills pharmacy chemist תרופה תרופות כדורים מרקחת"], ["💇", "friseur haare haarschnitt hairdresser haircut barber hair מספרה תספורת שיער"],
  ["🎮", "gaming spielen zocken games video משחק משחקים גיימינג"], ["🎉", "party feier celebration מסיבה"], ["🎁", "geschenk present gift מתנה מתנות"], ["🐶", "hund tier gassi dog pet walkies vet כלב כלבים וטרינר"], ["🎨", "malen kunst painting art drawing ציור לצייר אמנות"],
  ["📷", "foto fotografieren photo photography photos צילום תמונה תמונות"], ["🚀", "projekt launch start project פרויקט השקה"], ["⭐", "wichtig stern important star חשוב כוכב"],
  ["🔔", "erinnerung glocke reminder bell תזכורת"], ["📅", "kalender termin datum calendar appointment date לוח-שנה יומן תאריך תור"], ["⏰", "wecker frist deadline uhr alarm clock שעון מעורר דדליין מועד"], ["🔑", "schlüssel key keys מפתח מפתחות"],
  ["📦", "paket abholen post parcel package collect post חבילה דואר איסוף"], ["💡", "idee idea רעיון"],
  ["🙋🏼‍♂️", "freunde user group gruppe konferenz meeting"],
  // Städte und Orte
  ["🐻", "berlin hauptstadt bär capital bear ברלין"],
  ["⚓", "hamburg hafen harbour port המבורג נמל"],
  ["🥨", "münchen muenchen bayern brezel munich bavaria pretzel מינכן"],
  ["⛪", "köln koeln dom cologne cathedral קלן"],
  ["🏦", "frankfurt bank banken mainhattan banking פרנקפורט בנק"],
  ["🍺", "düsseldorf duesseldorf altbier bier beer דיסלדורף בירה"],
  ["🐝", "dortmund borussia bvb דורטמונד"],
  ["🏭", "essen zollverein ruhrgebiet ruhrpott"],
  ["🏡", "dorf drispeth land landleben haus garten"],
  ["⛵", "rügen ruegen insel ostsee kreidefelsen boot segeln island sailing boat baltic אי"],
  // Deutsche Medien
  ["fa:kettlebell", "kettlebell kugelhantel hantel crossfit training kraft gewicht workout dumbbell קטלבל"]
];
// Monochrome Icons (Font Awesome, lokal in fa-icons.js) statt der Emojis, die die App vergibt (Kalender, Vorlagen, Standard-Zuordnungen, Fallbacks) und der Icon-Liste (ICON_DB).
// Farbe = Schriftfarbe des Eintrags. Schlüssel: erster Codepunkt des Emojis, damit Hautton- und Geschlechtsvarianten (🏋🏻‍♂️, 🏋🏼‍♂️ …) mitzählen. Andere Emojis bleiben Emojis.
const EMOJI_FA = {
  0x1F4C5: "calendar-days", // 📅
  0x1F4BC: "briefcase", // 💼 Arbeit
  0x1F496: "heart", 0x2764: "heart", // 💖, ❤️
  0x1F3CB: "dumbbell", // 🏋 Crossfit, WOD, Endurance
  0x1F3C3: "person-running", // 🏃 Joggen
  0x1F9D8: "yoga", // 🧘 Yoga (eigenes Icon, Font Awesome Free hat keins)
  0x1F4DE: "phone", // 📞 Call
  0x1F487: "scissors", // 💇 Friseur
  0x1F9B7: "tooth", // 🦷 Zahnarzt
  0x1F64B: "user-group", // 🙋 Freunde
  0x1FA9A: "kreissaege", // 🪚 Tischlern (eigenes Icon)
  0x1F372: "bowl-food", // 🍲 Meal Prep
  0x1F9FA: "cart-shopping", 0x1F6D2: "cart-shopping", // 🧺 Einkaufen, 🛒
  0x1F393: "graduation-cap", // 🎓 Seminare
  0x1F685: "train", // 🚅 Reisen
  0x1F514: "bell", // 🔔 Tasks, Erinnerungen
  0x1F382: "cake-candles", // 🎂 Geburtstage
  0x2B50: "star", // ⭐
  0x1F4AC: "comment", // 💬 Sprechblase
  // weitere Emojis aus der Icon-Liste (ICON_DB), die in Einträgen und Symbol-Zuordnungen vorkommen können
  0x1F6B4: "person-biking", // 🚴 Radfahren
  0x1F3CA: "person-swimming", // 🏊 Schwimmen
  0x26BD: "futbol", // ⚽ Fußball
  0x1F37D: "utensils", // 🍽 Restaurant
  0x2615: "mug-hot", // ☕ Kaffee
  0x1F4BB: "laptop", // 💻 Computer
  0x2708: "plane", // ✈ Flug
  0x1F9F3: "suitcase", // 🧳 Koffer
  0x1F3E5: "hospital", // 🏥 Arzt
  0x1F3AC: "film", // 🎬 Kino
  0x1F3B5: "music", // 🎵 Musik
  0x1F6B6: "person-walking", // 🚶 Spazieren
  0x1F938: "child-reaching", // 🤸 Turnen
  0x1F3BE: "baseball", // 🎾 Tennis
  0x1F3C0: "basketball", // 🏀 Basketball
  0x1F3D3: "table-tennis-paddle-ball", // 🏓 Tischtennis
  0x1F97E: "person-hiking", // 🥾 Wandern
  0x26F7: "person-skiing", // ⛷ Ski
  0x1F355: "pizza-slice", // 🍕 Pizza
  0x1F377: "wine-glass", // 🍷 Wein
  0x1F957: "leaf", // 🥗 Salat
  0x1F373: "mug-saucer", // 🍳 Frühstück
  0x1F9F9: "broom", // 🧹 Putzen
  0x1F527: "wrench", // 🔧 Reparatur
  0x1F331: "seedling", // 🌱 Garten
  0x1F4CA: "chart-column", // 📊 Präsentation
  0x270D: "pen", // ✍ Schreiben
  0x1F4F0: "newspaper", // 📰 Zeitung
  0x1F4DA: "book", // 📚 Lesen
  0x1F3A4: "microphone", // 🎤 Konferenz
  0x1F91D: "handshake", // 🤝 Treffen
  0x1F697: "car", // 🚗 Auto
  0x1F3E8: "hotel", // 🏨 Hotel
  0x1F3D6: "umbrella-beach", // 🏖 Strand
  0x1F5FA: "map", // 🗺 Ausflug
  0x1F48A: "pills", // 💊 Medikament
  0x1F3AE: "gamepad", // 🎮 Gaming
  0x1F389: "champagne-glasses", // 🎉 Party
  0x1F381: "gift", // 🎁 Geschenk
  0x1F436: "dog", // 🐶 Hund
  0x1F3A8: "palette", // 🎨 Malen
  0x1F4F7: "camera", // 📷 Foto
  0x1F680: "rocket", // 🚀 Projekt
  0x23F0: "clock", // ⏰ Frist
  0x1F511: "key", // 🔑 Schlüssel
  0x1F4E6: "box", // 📦 Paket
  0x1F4A1: "lightbulb", // 💡 Idee
  0x1F43B: "paw", // 🐻 Berlin
  0x2693: "anchor", // ⚓ Hamburg
  0x1F968: "bread-slice", // 🥨 München
  0x26EA: "church", // ⛪ Köln
  0x1F3E6: "building-columns", // 🏦 Frankfurt
  0x1F37A: "beer-mug-empty", // 🍺 Düsseldorf
  0x1F3BB: "music", // 🎻 Leipzig
  0x1F41D: "bug", // 🐝 Dortmund
  0x1F3ED: "industry", // 🏭 Essen
  0x1F3E1: "house", // 🏡 Dorf, Haus
  0x26F5: "sailboat", // ⛵ Rügen
};
const faSVG = ([w, h, d]) => `<svg class="ic-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}"/></svg>`;
const SVG_HTML = Object.fromEntries(Object.entries(EMOJI_FA).map(([k, n]) => [k, faSVG(FA[n])]));
// Zusammengesetzte Emojis (🧑‍💻 = Person + Laptop): erst das erste Zeichen, dann die Teile nach dem Verbinder (ZWJ), z. B. 💻
const svgFor = ico => SVG_HTML[ico.codePointAt(0)] || ico.split("\u200D").slice(1).map(p => SVG_HTML[p.codePointAt(0)]).find(Boolean);
// Welches Font-Awesome-Icon ein Eintrag tatsächlich zeigt ("fa:Name" oder Emoji, das auf ein Icon abgebildet ist); gleiche Bilder gelten in Listen als doppelt
export const faNameOf = ico => !ico ? "" : ico.startsWith("fa:") ? ico.slice(3) : EMOJI_FA[ico.codePointAt(0)] || ico.split("\u200D").slice(1).map(p => EMOJI_FA[p.codePointAt(0)]).find(Boolean) || "";
// doppelte Bilder entfernen (das erste bleibt)
export const uniqueIcons = list => { const seen = new Set(); return list.filter(i => { const k = faNameOf(i) || i; if (seen.has(k)) return false; seen.add(k); return true; }); };
// Alle Font-Awesome-Icons (fa-all.js, ca. 1 MB) laden erst nach dem Start; bis dahin gibt es nur die kleine Auswahl aus fa-icons.js
let FA_ALL = null, faAllList = [];
const faAllWaiters = [];
export const onAllIcons = fn => { if (FA_ALL) fn(); else faAllWaiters.push(fn); };
let faAllLoading = null;
export function loadAllIcons() {
  return faAllLoading ||= import("fa-all").then(m => {
    FA_ALL = m.FA_ALL;
    faAllList = Object.entries(FA_ALL).map(([n, v]) => ["fa:" + n, norm(v[3])]);
    wordIndex = null; // Wortindex fürs Auto-Icon neu aufbauen, jetzt mit allen Icons
    faAllWaiters.splice(0).forEach(fn => fn());
  }).catch(() => {});
}
// Schon einmal gezeigte Icons aus fa-all.js und die Wörter, die zu ihnen geführt haben, merkt sich das Gerät (fa-used-v1, nur lokal):
// beim nächsten Start sind sie sofort da, ohne auf fa-all.js zu warten
let faUsed = null, faUsedTimer = 0;
const loadFaUsed = () => { if (!faUsed) { try { faUsed = JSON.parse(localStorage.getItem("fa-used-v1") || "{}"); } catch { faUsed = {}; } faUsed.icons ||= {}; faUsed.words ||= {}; } return faUsed; };
const saveFaUsed = () => { clearTimeout(faUsedTimer); faUsedTimer = setTimeout(() => { try { localStorage.setItem("fa-used-v1", JSON.stringify(faUsed)); } catch {} }, 500); };
const faData = name => {
  if (FA[name]) return FA[name];
  const used = loadFaUsed().icons;
  if (FA_ALL?.[name]) {
    if (!used[name]) { const [w, h, d] = FA_ALL[name]; used[name] = [w, h, d]; saveFaUsed(); }
    return FA_ALL[name];
  }
  if (!used[name] && !FA_ALL) loadAllIcons(); // unbekanntes Icon vor dem Nachladen: fa-all.js sofort holen statt nach dem Start
  return used[name];
};
// Pfad des Icons als [Breite, Höhe, SVG-Pfad] oder null (Bild, unbekannt): für das kleine Symbol der Android-Meldungen (TaskAlarms.java zeichnet ihn weiß)
export const iconPath = ico => { if (!ico || ico.startsWith("img:")) return null; const n = faNameOf(ico), p = n && faData(n); return p ? [p[0], p[1], p[2]] : null; };
export const iconHTML = ico => ico ? (ico.startsWith("img:") ? "·" : ico.startsWith("fa:") ? (faData(ico.slice(3)) ? faSVG(faData(ico.slice(3))) : "·") : svgFor(ico) || ico) : "·";
// Suchbegriffe ohne Umlaute/Akzente und Groß-/Kleinschreibung vergleichen ("fußball" = "fussball")
// Hebräisch: Maqaf wird zum Leerzeichen, Punktierung (Nikud/Kantillation) fällt weg
export const norm = s => s.toLowerCase().replace(/ß/g, "ss").replace(/\u05be/g, " ").normalize("NFD").replace(/[\u0300-\u036f\u0591-\u05c7]/g, "");
export function searchIcons(query) {
  const toks = norm(query).split(/\s+/).filter(Boolean);
  const hit = kw => toks.every(t => kw.includes(t));
  // ganze Wörter vor Teilstücken ("rad" vor "fahrrad")
  const rank = kw => toks.every(t => kw.split(/\s+/).includes(t)) ? 0 : 1;
  const pick = list => list.filter(([, kw]) => hit(kw)).sort((a, b) => rank(a[1]) - rank(b[1])).map(x => x[0]);
  // erst unsere gepflegte Liste, dann alle Font-Awesome-Icons (sobald geladen); keine Emojis: nur, was als Font-Awesome-Icon erscheint
  const curated = pick(ICON_DB.map(([e, kw]) => [e, norm(kw)])).filter(e => e.startsWith("fa:") || svgFor(e));
  const fa = pick(faAllList);
  return uniqueIcons([...curated, ...fa]).slice(0, 90);
}

// ---------- Symbol-Zuordnungen: Wortliste -> Symbol ----------
// Ein Wort trifft nur als ganzes Wort ("tim" trifft "Tim", nicht "Timing"); mit * am Ende trifft es alles, was so beginnt ("einkauf*" trifft "Einkaufen").
// Mehrere Wörter mit Leerzeichen ("die zeit") gelten als zusammenhängende Wortfolge. Groß-/Kleinschreibung und Umlaute spielen keine Rolle.
// Reihenfolge: die erste passende eigene Zuordnung gewinnt. Es gibt nur noch eigene Zuordnungen (Einstellungen); nichts ist mehr fest eingebaut.
// LEGACY_ICON_RULES: die früher fest eingebauten Standard-Zuordnungen. Sie werden einmal in die eigene Liste kopiert (loadIconRules) und danach nicht mehr gelesen; nach der Migration auf allen Geräten kann diese Tabelle gelöscht werden.
const LEGACY_ICON_RULES = [
  // Deutsche Medien (eigene Icons im gleichen Stil)
  [["zahnarzt*"], "🦷"],
  [["call", "redaktionskonferenz*"], "📞"],
  [["friseur*"], "💇🏻‍♂️"],
  [["freunde"], "🙋🏼‍♂️"],
  [["tischler*"], "🪚"],
  [["meal prep", "mealprep"], "🍲"],
  [["einkauf*"], "🧺"],
  [["jogg*", "laufen*"], "🏃🏻‍♂️"],
  [["yoga*"], "🧘🏻‍♂️"],
  [["endurance*"], "🏋🏼‍♂️"], // Endurance: derselbe Heber wie Crossfit, nächster Hautton
  [["crossfit*", "wod"], "🏋🏻‍♂️"],
];
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = w => { const pre = w.trim().endsWith("*"), k = norm(w.trim().replace(/\*$/, "")); return k ? new RegExp("(^|[^a-z0-9\\u05d0-\\u05ea])" + reEsc(k) + (pre ? "" : "(?![a-z0-9\\u05d0-\\u05ea])")) : null; };
const compile = rules => rules.map(([words, icon]) => [words.map(wordRe).filter(Boolean), icon]);
// Eigene Zuordnungen: [{ words: ["tim", "felix*"], icon: "🙋🏼‍♂️" }] ("icon-rules-v2"; v1 kannte nur Wortanfänge, deshalb bekommt dort jedes Wort ein *)
let iconRulesCache = null, userCompiled = null;
// Einmalig: die früher fest eingebauten Zuordnungen (außer den gelöschten) wandern in die eigene Liste, damit nichts verloren geht; danach gehören sie dem Nutzer und stehen nirgends mehr im Code
function migrateLegacyRules(list) {
  if (getSetting("iconBuiltinMigrated", false)) return list;
  const off = loadIconOff(), key = (words, icon) => `${[...words].join("|")}→${icon}`, have = new Set(list.map(r => key(r.words || [], r.icon)));
  const add = LEGACY_ICON_RULES.filter(([words, icon], i) => !off.has(i) && !have.has(key(words, icon))).map(([words, icon]) => ({ words: [...words], icon }));
  setSetting("iconBuiltinMigrated", true);
  if (!add.length) return list;
  list = [...list, ...add];
  try { saveLocal("icon-rules-v2", JSON.stringify(list)); bumpData(); } catch {}
  return list;
}
let iconRulesRaw; // Zwischenspeicher gilt, solange der gespeicherte Text gleich bleibt
export const loadIconRules = () => {
  const raw = readStore("icon-rules-v2");
  if (iconRulesCache && raw === iconRulesRaw) return iconRulesCache;
  iconRulesRaw = raw; userCompiled = null;
  try {
    iconRulesCache = JSON.parse(raw);
    if (!Array.isArray(iconRulesCache)) { iconRulesCache = (JSON.parse(localStorage.getItem("icon-rules-v1") || "[]")).map(r => ({ ...r, words: (r.words || []).map(w => w.endsWith("*") ? w : w + "*") })); saveLocal("icon-rules-v2", JSON.stringify(iconRulesCache)); localStorage.removeItem("icon-rules-v1"); }
  } catch { iconRulesCache = []; }
  iconRulesCache = migrateLegacyRules(iconRulesCache);
  // eigene Bild-Symbole (Medienlogos, "img:…") gibt es nicht mehr: solche Zuordnungen fallen weg
  if (iconRulesCache.some(r => r.icon?.startsWith("img:"))) saveIconRules(iconRulesCache.filter(r => !r.icon?.startsWith("img:")));
  iconRulesRaw = localStorage.getItem("icon-rules-v2");
  return iconRulesCache;
};
export const saveIconRules = list => { iconRulesCache = list; userCompiled = null; bumpData(); try { saveLocal("icon-rules-v2", JSON.stringify(list)); } catch {} iconRulesRaw = undefined; };
// Früher gelöschte Standard-Zuordnungen (Positionen in LEGACY_ICON_RULES); wird nur noch von der Migration gelesen
let iconOffCache = null;
const loadIconOff = () => { try { iconOffCache = new Set(JSON.parse(readStore("icon-off-v1") || "[]")); } catch { iconOffCache = new Set(); } return iconOffCache; };
const firstHit = (list, t) => list.find(([res]) => res.some(re => re.test(t)))?.[1];
export const titleIcon = title => {
  const t = norm(title || "");
  userCompiled = userCompiled || compile(loadIconRules().map(r => [r.words || [], r.icon]));
  return firstHit(userCompiled, t);
};
export const DEFAULT_ICON = "⭐"; // nur noch als wählbares Symbol in der Auswahl, nie automatisch
// Auto-Icon aus dem Titel: nur ganze Wörter, die genau einem Suchwort eines Icons entsprechen ("Fußball" → Ball, "Ballett" nicht);
// zuerst unsere gepflegte Liste (ICON_DB), dann alle Font-Awesome-Icons (sobald geladen). Füllwörter zählen nicht.
const STOP = new Set(["und", "mit", "der", "die", "das", "den", "dem", "des", "fuer", "fur", "bei", "von", "vom", "zum", "zur", "ein", "eine", "einen", "auf", "aus", "nach", "neu", "neue", "termin", "the", "and", "for", "with", "from", "into", "new", "my",
  // Hebräisch (Füllwörter ab 3 Buchstaben zählen für den Index; kürzere werden ohnehin nie aufgenommen)
  "עם", "של", "את", "אל", "על", "זה", "זאת", "גם", "או", "לא", "כל", "שלי", "שלו", "ללא", "אצל", "לפני", "אחרי", "היום", "מחר"]);
let wordIndex = null;
function buildWordIndex() {
  const idx = new Map();
  const add = (ico, kw) => norm(kw).split(/\s+/).forEach(w => { if (w.length >= 3 && !STOP.has(w) && !idx.has(w)) idx.set(w, ico); });
  ICON_DB.forEach(([e, kw]) => { if (e.startsWith("fa:") || svgFor(e)) add(e, kw); });
  faAllList.forEach(([e, kw]) => add(e, kw));
  return idx;
}
// Hebräisch: Vorsilben (ה ב ל ו כ מ ש, bis zu zwei) abstreifen, wenn das ganze Wort nicht im Index steht ("בבריכה" → "בריכה")
const HE_START = /^[\u05d0-\u05ea]/, HE_PRE = "והבכלמש";
function indexKey(w) {
  if (wordIndex.has(w)) return w;
  if (HE_START.test(w)) for (let i = 1; i <= 2 && w.length - i >= 3 && HE_PRE.includes(w[i - 1]); i++) if (wordIndex.has(w.slice(i))) return w.slice(i);
}
export function wordIcon(title) {
  wordIndex = wordIndex || buildWordIndex();
  const words = norm(title || "").split(/[^a-z0-9\u05d0-\u05ea]+/), seen = loadFaUsed().words;
  const remember = (w, ico) => { if (FA_ALL && seen[w] !== ico) { seen[w] = ico; saveFaUsed(); } }; // für den nächsten Start merken
  // Hebräische Wortpaare zuerst ("רופא שיניים" = Zahnarzt, nicht Arzt): im Index als "רופא-שיניים"
  for (let i = 0; i + 1 < words.length; i++) if (HE_START.test(words[i])) {
    const k = indexKey(words[i] + "-" + words[i + 1]);
    if (k) return wordIndex.get(k);
  }
  for (const w of words) { const k = indexKey(w); if (k) { const ico = wordIndex.get(k); remember(w, ico); return ico; } }
  if (!FA_ALL) for (const w of words) if (seen[w]) return seen[w]; // vor dem Nachladen: beim letzten Mal gefundenes Icon
}
// Reihenfolge: eigenes Icon, festes Kalender-Icon (Geburtstage), Task-Glocke, eigene Zuordnung zum Titel (wichtiger als der Kalender), Kalender-Icon, ganzes Wort im Titel. Sonst kein Symbol.
export const iconFor = e => (e.icon?.startsWith("img:") ? "" : e.icon) || FIXED_CAL_ICON[e.calendar] || (e.calendar === "Tasks" ? calIcon("Tasks") : "") || titleIcon(e.title) || wordIcon(e.title) || calIcon(e.calendar); // Titel vor Kalender: „Kino“ im Kalender mit eigenem Symbol zeigt den Film, nicht das Kalender-Symbol
