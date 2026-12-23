// Jüdische Feiertage, offline berechnet über den hebräischen Kalender von Intl (keine Oberfläche, nur Daten).
// holidaysOn(tag) liefert die Namen (deutsch, Anzeige über T) der Feiertage an diesem Tag; Israel: ein Tag Jom Tov, Verschiebungen der Gedenktage wie dort üblich.
const HEB = (() => { try { return new Intl.DateTimeFormat("en-u-ca-hebrew", { month: "long", day: "numeric" }); } catch { return null; } })();
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
// [hebräischer Monat, Tag, Name, Anzahl Tage]; Adar: im Schaltjahr Adar II
const FIXED = [
  ["Tishri", 1, "Rosch ha-Schana", 2], ["Tishri", 10, "Jom Kippur", 1], ["Tishri", 15, "Sukkot", 7], ["Tishri", 22, "Simchat Tora", 1],
  ["Kislev", 25, "Chanukka", 8], ["Shevat", 15, "Tu biSchwat", 1], ["Adar", 14, "Purim", 1], ["Adar II", 14, "Purim", 1],
  ["Nisan", 15, "Pessach", 7], ["Iyar", 18, "Lag baOmer", 1], ["Iyar", 28, "Jom Jeruschalajim", 1], ["Sivan", 6, "Schawuot", 1],
];
const MAP = new Map(), DONE = new Set();
const add = (d, name) => { const k = iso(d); MAP.set(k, [...(MAP.get(k) || []), name]); };
function scan(y) {
  if (DONE.has(y) || !HEB) return;
  DONE.add(y);
  for (let d = new Date(y, 0, 1, 12); d.getFullYear() === y; d = plus(d, 1)) {
    const p = HEB.formatToParts(d), m = p.find(x => x.type === "month")?.value, day = +p.find(x => x.type === "day")?.value;
    FIXED.forEach(([fm, fd, name, n]) => { if (m === fm && day === fd) for (let i = 0; i < n; i++) add(plus(d, i), name); });
    const dow = d.getDay();
    if (m === "Nisan" && day === 27) add(plus(d, dow === 5 ? -1 : dow === 0 ? 1 : 0), "Jom haScho’a"); // Freitag → Donnerstag, Sonntag → Montag
    if (m === "Iyar" && day === 5) { // Unabhängigkeitstag: Freitag/Samstag → Donnerstag davor, Montag → Dienstag; Gedenktag einen Tag vorher
      const a = plus(d, dow === 5 ? -1 : dow === 6 ? -2 : dow === 1 ? 1 : 0);
      add(plus(a, -1), "Jom haSikaron"); add(a, "Jom haAzma’ut");
    }
    if (m === "Av" && day === 9) add(plus(d, dow === 6 ? 1 : 0), "Tischa beAv"); // Schabbat → Sonntag
  }
}
export function holidaysOn(d) {
  scan(d.getFullYear() - 1); scan(d.getFullYear()); // Chanukka reicht ins neue Jahr
  return MAP.get(iso(d)) || [];
}
