// Workout of the Day in der Detailansicht von Crossfit- und Endurance-Terminen (Daten: btwb.js, Gestaltung nach sketch.html#wod)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Die Detailansicht setzt wodSlot(e) ein; Nachladen, „Tippen zum Laden“ und das Aufklappen langer Hinweise erledigt dieses Modul selbst.
import { btwbLogin, btwbMe, btwbReady, btwbSex, isMe, loadWod, onWod, preloadWods, rankCmp, rankList, sexReady, wodKind, wodState } from "btwb";
import { addDays, esc, eventsForWeek, EVREFS, FLOW, isoDay, parseDay } from "core";
import { dirX, LANG, LOCALE, T, tr } from "i18n";
import { iconHTML } from "icons";
import { fitTitleLines } from "shell";
import { refreshDetail } from "detail";
import { teamupQuota } from "quota";
import { book, bookOn, bookState, clearBook, unbook } from "tubook";
import { classesOn, classFor, classLink, loadClasses, onClasses, studioId } from "teamup";

const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const BOARD = svg(`<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M7 9h6M7 12.5h9M9 21l3-4 3 4"/>`); // Whiteboard
const CLOCK = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`);
const INFO = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>`);
const SPIN = `<svg class="wod-spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-9-9"/></svg>`;
const PPL = svg(`<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9" r="2.6"/><path d="M15.5 14.2c2.4.1 4.3 1.7 4.9 4.8"/>`);
const JOIN = svg(`<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.7-3.7 3.3-6 6.5-6 1.6 0 3 .5 4.1 1.5M18.5 14v6M15.5 17h6"/>`); // Person mit Plus: anmelden
const LEAVE = svg(`<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.7-3.7 3.3-6 6.5-6 1.6 0 3 .5 4.1 1.5M15.5 17h6"/>`); // Person mit Minus: abmelden
const WAIT = svg(`<path d="M20.5 11A8.5 8.5 0 1012 20.5"/><path d="M12 7v5l3 2M18.5 15v6M15.5 18h6"/>`); // Uhr mit Plus: auf die Warteliste
const CALX = svg(`<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18M9.5 13.5l5 5M14.5 13.5l-5 5"/>`); // Kalender mit Kreuz: kein Kurs zu der Zeit
const LOCK = svg(`<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3"/>`); // Schloss: Anmeldung noch zu
const label = kind => kind === "endurance" ? "Endurance Workout" : "Workout of the Day";
// Überschrift verlinkt auf BTWB, nur den Startbildschirm (ein Tag oder Workout lässt sich nicht öffnen, siehe HANDOFF): in der Hülle die App über ihren Paketnamen, im Browser die Webseite
const btwbHref = () => "https://beyondthewhiteboard.com/"; // in der Android-Hülle öffnet applinks.js stattdessen die BTWB-App

// Teamup: Belegung als Link auf den Kurs, rechts in der Datumsbox: neben dem Datum „14/14“, neben der Uhrzeit „2 warten“, falls jemand wartet und der Kurs noch nicht begonnen hat (detail.js); erst, wenn die Anmeldung offen ist
const chipHTML = c => { if (!c || (c.opens && Date.now() < c.opens)) return ""; const wait = c.wait && c.start > Date.now() ? tr({ de: `${c.wait} ${c.wait === 1 ? "wartet" : "warten"}`, en: `${c.wait} waiting`, he: `המתנה: ${c.wait}` }) : "", say = `${T("Kurs in Teamup öffnen")}: ${c.n}/${c.max}${wait && `, ${wait}`}`;
  return `<a class="wod-tu" href="${classLink(c.id)}" target="_blank" rel="noopener" title="${say}" aria-label="${say}"><span>${PPL}<bdi>${c.n}/${c.max}</bdi></span>${wait && `<small>${wait}</small>`}</a>`; };
// Termin mit Kurs in Teamup: feste Zeiten, also nie „Nahtlos“ (detail.js)
export const hasClass = e => !!(tuKind(e) && studioId() && e.day && e.start && classFor(dayOf(e.day), e.start, tuKind(e)));
export function tuSlot(e) {
  const kind = tuKind(e);
  if (!kind || !studioId() || !e.day || !e.start) return "";
  const day = dayOf(e.day);
  queueMicrotask(() => loadClasses([day]));
  return `<span class="tu-occ" data-day="${isoDay(day)}" data-start="${esc(e.start)}" data-kind="${kind}">${chipHTML(classFor(day, e.start, kind))}</span>`;
}
// Wie lange noch bis zur Anmeldung, in der Sprache der App: „in 4 Tagen“, „in 5 Stunden“, „in 20 Minuten“
const until = t => { const d = t - Date.now(), rtf = new Intl.RelativeTimeFormat(LANG, { numeric: "always" });
  return d >= 864e5 ? rtf.format(Math.floor(d / 864e5), "day") : d >= 36e5 ? rtf.format(Math.floor(d / 36e5), "hour") : rtf.format(Math.max(1, Math.ceil(d / 6e4)), "minute"); };
const hm = t => new Date(t).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
// Kein Kurs zur Uhrzeit des Termins: graue Zeile, darunter die Kurszeiten dieser Art am selben Tag; ein Klick verschiebt den Termin dorthin (detail.js)
// Zeiten, zu denen an dem Tag schon ein anderer Crossfit-/Endurance-Termin steht, fallen weg
function noClassHTML(day, start, list) {
  const taken = new Set(eventsForWeek(addDays(day, -((day.getDay() + 6) % 7))).filter(x => x.day && isoDay(x.day) === isoDay(day) && x.start && x.start !== start && tuKind(x)).map(x => x.start));
  const hhmm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const free = list.filter(x => !taken.has(hhmm(x.start)));
  if (list.length && !free.length) return `<div class="dt-row is-off">${CALX}<div>${T("Kein Kurs um {0} Uhr", esc(start))}</div></div>`; // alle Kurszeiten schon mit eigenem Termin
  const alt = free.map(x => `<button type="button" class="tu-alt" data-at="${hhmm(x.start)}">${hm(x.start)}</button>`).join(" · ");
  return `<div class="dt-row is-off">${CALX}<div>${T("Kein Kurs um {0} Uhr", esc(start))}<small>${alt ? T("Verschieben auf {0} Uhr", alt) : T("An diesem Tag gibt es keinen Kurs")}</small></div></div>`;
}
// Unbestätigt: Anmelden (mit freien Plätzen), voll: Warteliste, vor dem Öffnen grau mit Restzeit, nach Anmeldeschluss nichts; ohne passenden Kurs der Hinweis oben
const spots = (n, short = false) => tr({ de: `${short ? "" : "Noch "}${n} ${n === 1 ? "Platz" : "Plätze"} frei`, en: `${n} ${n === 1 ? "spot" : "spots"} left`, he: n === 1 ? "נשאר מקום אחד" : `נשארו ${n} מקומות` });
// Kontingent der Mitgliedschaft hinter den freien Plätzen: „17 von 30“ (dieser Kurs noch nicht mitgezählt), gelb bei mehr als im Schnitt, rot bei der letzten oder aufgebraucht; ohne Limit nichts (quota.js)
function quotaHTML(c, kind) {
  const q = teamupQuota.quotaFor(c.start, kind); if (!q) return "";
  return ` · <span class="tu-quota${q.state === "fast" ? " is-fast" : q.state === "ok" ? "" : " is-last"}">${tr({ de: `${q.after - 1} von ${q.n}`, en: `${q.after - 1} of ${q.n}`, he: `${q.after - 1} מתוך ${q.n}` })}</span>`;
}
// Warum die direkte Anmeldung nicht ging (tubook.js); der Link bleibt der Ausweg
export const whyNot = w => ({ gone: T("Den Kurs gibt es nicht mehr."), late: T("Die Absagefrist ist vorbei, darum fragt Teamup noch einmal nach."), full: T("Der Kurs ist inzwischen voll."), limit: T("Dein Limit an Anmeldungen ist erreicht."), choice: T("Mehrere Mitgliedschaften passen, wähle in Teamup eine aus."), paid: T("Keine Mitgliedschaft deckt den Kurs ohne Aufpreis ab."), login: T("Deine Anmeldung in Hiutu ist abgelaufen. Erneuere sie in den Einstellungen unter Teamup."), net: T("Teamup ist gerade nicht erreichbar."), refused: T("Teamup hat die Anmeldung abgelehnt."), unknown: T("Unklar, ob die Anmeldung geklappt hat.") })[w] || T("Teamup braucht noch eine Angabe von dir.");
// Angemeldet und „In Hiutu anmelden“ an: Abmelden mit Rückfrage (sketch.html, Variante 1)
const LEAVE_TXT = tr({ de: "Abmelden", en: "Cancel registration", he: "ביטול ההרשמה" }); // T("Abmelden") ist das Abmelden vom Konto
let askOut = 0;
function leaveHTML(c) {
  if (!c || c.start <= Date.now()) return "";
  const b = bookState(c.id), late = c.cancel && Date.now() >= c.cancel, by = c.cancel ? new Date(c.cancel).toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" }).replace(".,", ",") : "";
  if (b?.state === "busy") return `<div class="dt-row is-off" role="status">${SPIN}<div>${T("Meldet dich bei Teamup ab …")}</div></div>`;
  if (b?.state === "link" && b.out) return `<a class="dt-row dt-link" href="${classLink(c.id)}" target="_blank" rel="noopener">${LEAVE}<div>${b.why === "unknown" ? T("In Teamup nachsehen") : T("In Teamup abmelden")}<small role="status">${b.why === "unknown" ? T("Unklar, ob die Abmeldung geklappt hat.") : b.why === "refused" ? T("Teamup hat die Abmeldung abgelehnt.") : whyNot(b.why)}</small></div></a>`;
  if (askOut === c.id) return `<div class="tu-ask"><div><b>${T("Vom Kurs abmelden?")}</b><small>${late ? T("Die Absagefrist ist vorbei, die Einheit bekommst du nicht zurück.") : by ? T("Kostenlos bis {0}. Der Termin bleibt unbestätigt stehen.", by) : T("Der Termin bleibt unbestätigt stehen.")}</small></div><div class="dt-actions"><button type="button" class="bt-soft" data-leave="">${T("Doch nicht")}</button><button type="button" class="bt-red" data-leave="go">${LEAVE_TXT}</button></div></div>`;
  return `<div class="dt-row">${LEAVE}<div><span><button type="button" class="tu-leave" data-leave="ask">${LEAVE_TXT}</button>${late || by ? `<span class="dt-aside"> · ${late ? T("Absagefrist vorbei") : T("kostenlos bis {0}", by)}</span>` : ""}</span></div></div>`; // nur das Wort ist der Knopf, nicht die ganze Zeile
}
function joinHTML(c, day, start, kind, booked = false) {
  if (booked) return leaveHTML(c);
  const now = Date.now();
  if (!c) { const list = day && classesOn(day, kind); return list ? noClassHTML(day, start, list) : ""; } // erst wenn der Tag geladen ist
  if (c.closes && now >= c.closes) return "";
  if (c.opens && now < c.opens) return `<div class="dt-row is-off" aria-disabled="true">${LOCK}<div>${T("Anmeldung {0} möglich", until(c.opens))}</div></div>`;
  const free = c.max - c.n, b = bookState(c.id);
  if (b?.state === "ok") return `<div class="dt-row" role="status">${JOIN}<div>${T("Angemeldet")}<small>${T("Von Teamup bestätigt")}</small></div></div>`;
  if (b?.state === "busy") return `<div class="dt-row is-off" role="status">${SPIN}<div>${T("Meldet dich bei Teamup an …")}</div></div>`;
  if (b) return `<a class="dt-row dt-link" href="${classLink(c.id)}" target="_blank" rel="noopener">${JOIN}<div>${b.why === "unknown" ? T("In Teamup nachsehen") : T("In Teamup anmelden")}<small role="status">${whyNot(b.why)}</small></div></a>`;
  if (free > 0 && bookOn()) return `<button type="button" class="dt-row dt-link" data-book="${c.id}">${JOIN}<div><span>${T("Direkt anmelden")}<span class="dt-aside"> · ${spots(free, !!quotaHTML(c, kind))}${quotaHTML(c, kind)}</span></span></div></button>`;
  return `<a class="dt-row dt-link" href="${classLink(c.id)}" target="_blank" rel="noopener">${free <= 0 ? `${WAIT}<div>${T("Auf die Warteliste setzen")}</div>`
    : `${JOIN}<div><span>${T("Anmelden")}<span class="dt-aside"> · ${spots(free)}${quotaHTML(c, kind)}</span></span></div>`}</a>`;
}
const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// Teamup-Kursart eines Termins: Crossfit und Endurance (wie beim Workout), dazu Yoga (ohne Workout, sonst gleich: Belegung, Anmelden, Status)
export const tuKind = e => wodKind(e) || (e && !e.allDay && !e.reminder && /yoga/i.test(e.title || "") ? "yoga" : "");
// Kein Kurs zur Uhrzeit: offener Crossfit-/Endurance-/Yoga-Termin, zu dessen Start es an dem Tag keinen Kurs dieser Art gibt (erst, wenn der Tag geladen ist)
export function noClass(e) {
  const kind = tuKind(e);
  if (!kind || !studioId() || e?.status !== "planned" || e.cont || !e.day || !e.start) return false;
  const day = dayOf(e.day);
  if (Date.now() - day > 3 * 864e5) return false; // länger vorbei: nicht mehr grau markieren
  return !!classesOn(day, kind) && !classFor(day, e.start, kind);
}
// Plan und Agenda: solche Termine grau, Symbol Kalender mit Kreuz; in der Agenda dazu „Kein Kurs um 15:00“ unter dem Titel (sketch.html, Variante 1)
function markNoClass(k) {
  document.querySelectorAll(".g-event[data-ev], .a-card[data-ev]").forEach(el => {
    const e = EVREFS[+el.dataset.ev];
    if (!e?.day || (k && isoDay(e.day) !== k)) return;
    const on = noClass(e), ico = el.querySelector(":scope > .ico, :scope > .a-ico");
    if (on === el.classList.contains("is-nocls")) return;
    el.classList.toggle("is-nocls", on);
    if (ico) { if (on) { el.dataset.ico = ico.innerHTML; ico.innerHTML = iconHTML("fa:calendar-xmark"); } else if (el.dataset.ico != null) { ico.innerHTML = el.dataset.ico; delete el.dataset.ico; } }
    const txt = el.classList.contains("a-card") && el.querySelector(".a-txt");
    if (txt) { txt.querySelector(".a-nocls")?.remove(); if (on) txt.querySelector(":scope > b").insertAdjacentHTML("afterend", `<small class="a-nocls">${T("Kein Kurs um {0}", esc(e.start))}</small>`); }
  });
}
export function joinSlot(e) {
  const kind = tuKind(e);
  const booked = !!(e.booked || e.feed) && bookOn();
  if (!kind || !studioId() || !(booked || e.status === "planned") || !e.day || !e.start) return "";
  const day = dayOf(e.day), [h, m] = e.start.split(":").map(Number);
  if (new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m || 0) < new Date()) return ""; // vorbei: nichts mehr anzumelden
  queueMicrotask(() => loadClasses([day]));
  const c0 = classFor(day, e.start, kind); askOut = 0; if (c0) clearBook(c0.id); // neu geöffnet: neuer Versuch erlaubt
  return `<div class="tu-join" data-day="${isoDay(day)}" data-start="${esc(e.start)}" data-kind="${kind}"${booked ? " data-booked" : ""}>${joinHTML(c0, day, e.start, kind, booked)}</div>`;
}
// Ein Teil: Buchstabe (nur bei mehreren), Art mit Dauer, Besonderes, Übungen (Wiederholungen, Name, Last), Hinweis
// Zwei Angaben in einer Zeile („60/42,5 kg“, „15/12 Row Calories“, „250/200 m“): erst Männer, dann Frauen. Mit Auswahl bleibt nur die passende; ist die zweite größer, ist es kein solches Paar
export const forSex = (s, sex) => sex && s ? String(s).replace(/(?<![\d/.,])(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)(?![\d/])/g, (all, m, w) => parseFloat(m.replace(",", ".")) > parseFloat(w.replace(",", ".")) ? (sex === "m" ? m : w) : all) : s;
const lineHTML = (l, sex) => lineRow({ ...l, rep: forSex(l.rep, sex), name: forSex(l.name, sex), ld: forSex(l.ld, sex) });
const lineRow = l => l.kind ? `<li class="wod-${l.kind}"><span></span><span class="wide">${esc(l.name)}</span></li>`
  : `<li><span class="rep">${esc(l.rep || "")}</span>${l.ld ? `<span>${esc(l.name)}</span><span class="ld">${esc(l.ld)}</span>` : `<span class="wide">${esc(l.name)}</span>`}</li>`;
const partHTML = (p, i, sex) => `<div class="wod-part${p.key ? "" : " is-solo"}" data-p="${i}">${p.key ? `<span class="wod-key">${p.key}</span>` : ""}
  <div class="wod-top"><span class="wod-type">${esc(p.type)}</span>${p.dur ? `<span class="wod-dur">${CLOCK}${esc(p.dur)}</span>` : ""}${p.sub ? `<span class="wod-sub">${esc(p.sub)}</span>` : ""}</div>
  ${p.lines.length ? `<ul class="wod-mv">${p.lines.map(l => lineHTML(l, sex)).join("")}</ul>` : ""}
  ${p.note ? `<p class="wod-note${p.note.length > 140 ? " is-long" : ""}">${INFO}<span>${esc(p.note)}</span></p>` : ""}</div>`; // lange Hinweise (Hero-WODs) erst nach Antippen ganz
// ---------- Ranking: je Teil eine Rangliste, Rx und Scaled getrennt; Männer oder Frauen ----------
// Auswahl je Platz (Tag und Art), gilt nur, solange die Details offen sind: tab "w"/"r", rx je Teil, sex "m"/"w"
const VIEW = new Map(), viewOf = key => VIEW.get(key) || VIEW.set(key, { tab: "w", rx: {} }).get(key);
// Männer/Frauen getrennt nur mit Anmeldung bei BTWB und wenn die Zuordnung für diesen Tag reicht (v.can, btwb.js sexReady); sonst alle in einer Liste, und im Workout gilt die eigene Angabe aus den Einstellungen
const sexSel = v => v.can ? v.sex ?? btwbSex() : "", workSex = v => v.can ? sexSel(v) : btwbSex();
const segHTML = (attr, cur, opts, name) => `<span class="wod-seg" role="group" aria-label="${name}">${opts.map(([v, t, l]) => `<button type="button" ${attr}="${v}" aria-pressed="${String(cur) === String(v)}"${l ? ` aria-label="${l}"` : ""}>${t}</button>`).join("")}</span>`;
const MALE = svg(`<circle cx="9.5" cy="14.5" r="5.5"/><path d="M13.5 10.5L20 4M14.5 4H20v5.5"/>`), FEMALE = svg(`<circle cx="12" cy="8.5" r="5.5"/><path d="M12 14v8M8.3 18.3h7.4"/>`);
const sexSeg = v => segHTML("data-sex", sexSel(v), [["m", MALE, T("Männer")], ["w", FEMALE, T("Frauen")]], T("Männer oder Frauen"));
// Früheres Ergebnis zum selben Workout (btwb.js lastTime): vor den ersten Ergebnissen des Tages die Rangliste von damals, danach nur die eigene Zeile an der Stelle, an der sie heute läge
const PAST_ICO = svg(`<path d="M3.5 12a8.5 8.5 0 108.5-8.5A8.5 8.5 0 005 7.2M4.5 3.5v4h4M12 7.5V12l3 2"/>`);
const pastDay = (d, month = "short") => parseDay(d).toLocaleDateString(LOCALE, { day: "numeric", month, year: "numeric" });
const pastTxt = l => `${l.ld && !l.rx ? `<bdi>${esc(l.ld)}</bdi> · ` : ""}<bdi>${esc(l.txt)}</bdi>`; // die Last nur, wenn sie von der Vorgabe abweicht; vorn, damit die Werte untereinander stehen
const pastWho = l => T("Du am {0}", pastDay(l.d));
const rankRow = (r, me, txt = "") => `<li${me ? ' class="is-me"' : ""}><span class="rk-n">${r.rank}</span><span class="rk-w"><bdi>${esc(r.name)}</bdi></span>${r.pr ? `<em title="${T("Persönliche Bestleistung")}">PR</em>` : ""}<span class="rk-s">${txt || `<bdi>${esc(r.txt)}</bdi>`}</span></li>`;
const RK_ROW = 28, RK_SHOW = 5; // Rangliste: Zeilenhöhe und sichtbare Zeilen (style.css, .rk-wheel)
// Eigenen Platz in die Mitte (nach jedem Zeichnen); am Anfang und Ende hält die Liste an; all: auch die schon gedrehten
function centerWheels(slot, all = false) {
  slot?.querySelectorAll(".rk-wheel").forEach(el => { if (all || !el._set) { el.scrollTop = (el.dataset.at - (RK_SHOW >> 1)) * RK_ROW; el._set = true; } });
}
// Rangliste scrollen: Touch macht der Browser selbst (Einrasten im CSS). Mausrad, Touchpad und Ziehen mit der Maus laufen über eine Feder, die ihr Tempo behält,
// wenn das Ziel weiterwandert; erst wenn die Eingabe ruht, rückt das Ziel auf die nächste ganze Zeile
const G = new WeakMap(), glideOf = el => G.get(el) || G.set(el, { v: 0, to: 0, pos: 0, on: false }).get(el);
function glide(el, to) {
  const g = glideOf(el);
  g.to = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, to));
  if (reduced()) { el.scrollTop = Math.round(g.to / RK_ROW) * RK_ROW; return; }
  if (g.on) return;
  g.on = true; g.pos = el.scrollTop; g.t = performance.now(); el.style.scrollSnapType = "none";
  const step = t => {
    if (!g.on || !el.isConnected) return;
    const dt = Math.min(.034, Math.max(0, (t - g.t) / 1000)), w = 15, x = g.pos - g.to, k = (g.v + w * x) * dt, e = Math.exp(-w * dt); // kritisch gedämpft: kein Überschwingen
    g.t = t; g.v = (g.v - w * k) * e; g.pos = g.to + (x + k) * e; el.scrollTop = g.pos;
    if (!g.wait && Math.abs(g.pos - g.to) < .25 && Math.abs(g.v) < 4) { el.scrollTop = g.to; stopGlide(el); return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function stopGlide(el) { const g = glideOf(el); g.on = false; g.v = 0; clearTimeout(g.wait); g.wait = 0; el.style.scrollSnapType = ""; }
const toRow = y => Math.round(y / RK_ROW) * RK_ROW;
document.addEventListener("wheel", e => {
  const el = e.target.closest?.(".rk-wheel"); if (!el || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  const g = glideOf(el), px = (e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 200 : e.deltaY) * .56; // eine Raste des Mausrads: zwei Zeilen
  clearTimeout(g.wait); g.wait = setTimeout(() => { g.wait = 0; glide(el, toRow(g.to)); }, 90);
  glide(el, (g.on ? g.to : el.scrollTop) + px);
}, { passive: false });
let rkDrag = null;
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.(".rk-wheel"); if (!el || e.button !== 0) return;
  stopGlide(el); if (e.pointerType !== "mouse") return;
  e.preventDefault(); el.style.scrollSnapType = "none";
  rkDrag = { el, y: e.clientY, top: el.scrollTop, z: el.getBoundingClientRect().height / el.offsetHeight || 1, v: 0, ly: e.clientY, lt: performance.now() };
});
document.addEventListener("pointermove", e => {
  const d = rkDrag; if (!d) return;
  const now = performance.now(), dt = Math.max(1, now - d.lt);
  d.v += ((d.ly - e.clientY) / d.z / dt * 1000 - d.v) * Math.min(1, dt / 40); d.ly = e.clientY; d.lt = now; // Tempo geglättet, px/s
  d.el.scrollTop = d.top - (e.clientY - d.y) / d.z;
});
const rkEnd = () => { const d = rkDrag; rkDrag = null; if (!d) return; const v = performance.now() - d.lt < 80 ? d.v : 0; glideOf(d.el).v = v; glide(d.el, toRow(d.el.scrollTop + v * .15)); };
document.addEventListener("pointerup", rkEnd); document.addEventListener("pointercancel", rkEnd);
function rankHTML(p, i, v) {
  const l = p.last, mineIs = n => isMe(n) || (!!l && n === l.name);
  const sex = sexSel(v), groups = [1, 0].filter(rx => rankList(p.rows, rx).length), mine = p.rows.find(r => mineIs(r[0]));
  const rx = groups.includes(v.rx[i]) ? v.rx[i] : mine && groups.includes(mine[2]) ? mine[2] : groups[0]; // Start: die eigene Wertung
  const all = rankList(p.rows, rx), list = sex ? rankList(p.rows, rx, sex) : all, me = list.findIndex(r => mineIs(r.name));
  const rows = list.map(r => rankRow(r, mineIs(r.name), p.old && mineIs(r.name) ? pastTxt(l) : ""));
  let at = me, foot = "";
  if (l && !p.old) { // Ergebnisse des Tages: dazu nur das eigene vom letzten Mal
    if (list.length && l.rx === rx) { const k = list.findIndex(r => rankCmp(l, r) <= 0), n = k < 0 ? list.length : k; rows.splice(n, 0, `<li class="is-past"><span class="rk-n">${PAST_ICO}</span><span class="rk-w">${pastWho(l)}</span><span class="rk-s">${pastTxt(l)}</span></li>`); if (me < 0) at = n; else if (n <= me) at++; }
    else foot = `<p class="rk-past">${PAST_ICO}<span>${pastWho(l)}</span><b>${pastTxt(l)}</b></p>`; // andere Wertung als die gezeigte: unter der Liste
  }
  const spin = rows.length > RK_SHOW; // mehr Plätze, als hineinpassen: scrollbar, man selbst möglichst in der Mitte
  return `<div class="wod-part${p.key ? "" : " is-solo"}" data-p="${i}">${p.key ? `<span class="wod-key">${p.key}</span>` : ""}
  <div class="wod-top"><span class="wod-type">${esc(p.type)}</span><span class="rk-sw">${groups.length > 1 ? segHTML(`data-part="${i}" data-rx`, rx, [[1, "Rx"], [0, "Scaled"]], T("Wertung")) : `<span class="rk-one">${rx ? "Rx" : "Scaled"}</span>`}</span></div>
  <div class="rk-body">${list.length ? `<ol class="rk${spin ? " rk-wheel" : ""}"${spin ? ` data-at="${at < 0 ? 2 : at}" tabindex="0" aria-label="${T("Ranking")}"` : ""}>${rows.join("")}</ol>` : `<p class="rk-note">${T("Keine Ergebnisse in dieser Auswahl")}</p>`}${foot}${p.old ? `<p class="rk-past">${PAST_ICO}<span>${T("Ergebnisse vom {0}", pastDay(p.old, "long"))}</span></p>` : ""}</div></div>`;
}
const rankPage = (parts, v) => `${btwbLogin()?.lost && !v.can ? `<p class="rk-note">${T("Deine Anmeldung bei BTWB ist abgelaufen. Melde dich in den Einstellungen neu an, dann siehst du Männer und Frauen wieder getrennt.")}</p>` : ""}${parts.map((p, i) => p.rows ? rankHTML(p, i, v) : "").join("")}${btwbMe() ? "" : `<p class="rk-note">${T("Trag deinen BTWB-Namen in den Einstellungen ein, dann siehst du deinen Platz.")}</p>`}`;
// Umschalter nur, wenn es Workout und Ranking gibt; sonst steht da, was es gibt. Beide Seiten liegen übereinander, die verdeckte hat keine Höhe
const workHTML = (parts, v) => `<div class="wod-fit">${parts.map((p, i) => partHTML(p, i, workSex(v))).join("")}</div><button type="button" class="wod-more" aria-expanded="false" hidden><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
// Langes Workout: Passen die Details sonst nicht ganz aufs Display, ist es gekürzt, bis man auf „Mehr anzeigen“ tippt. Geschnitten wird nach einer ganzen Zeile (was darunter läge, ist unsichtbar: is-below), die Karte endet dort wie jede andere; der Knopf steht für sich unter allen Karten. Gemessen wird immer an der ganzen Länge
const WOD_MIN = 170; // so viel bleibt mindestens stehen
// Unterkante der letzten Zeile, die noch in h passt (ab der zweiten eines Teils, sonst bliebe nur eine Überschrift stehen)
function cutAt(fit, h) {
  const y = fit.getBoundingClientRect(), z = y.height / fit.offsetHeight || 1, end = x => (x.getBoundingClientRect().bottom - y.top) / z; let best = 0, row = 0;
  fit.querySelectorAll(".wod-mv li:nth-child(n + 2) > :last-child").forEach(x => { const b = end(x), to = Math.min(b + 11, end(x.closest(".wod-part"))); if (to <= h && to > best) { best = to; row = b; } });
  fit.querySelectorAll(".wod-mv li, .wod-note, .wod-part").forEach(x => x.classList.toggle("is-below", !!row && (end(x.matches("li") ? x.lastElementChild : x) > row + 1) && (!x.matches(".wod-part") || (x.getBoundingClientRect().top - y.top) / z >= row)));
  return Math.round(best) || h;
}
export function fitWods() {
  document.querySelectorAll(".detail .wod-slot").forEach(slot => {
    const box = slot.closest(".detail"), fit = slot.querySelector(".wod-fit"), more = slot.querySelector(".wod-more"), v = viewOf(slot.dataset.day + slot.dataset.kind); if (!fit || box.hidden) return;
    const put = clip => { fit.style.maxHeight = clip ? clip + "px" : ""; fit.classList.toggle("is-cut", !!clip); };
    if (v.tab !== "r") { // im Ranking ist die Workout-Seite zugeklappt: dort gilt das letzte Maß
      const y = box.scrollTop; put(0); more.hidden = true; const over = box.scrollHeight - box.clientHeight;
      if (over > 24) { more.hidden = false; v.clip = Math.max(WOD_MIN, fit.offsetHeight - (box.scrollHeight - box.clientHeight)); v.clip = v.clip > fit.offsetHeight - 24 ? 0 : cutAt(fit, v.clip); } else v.clip = 0;
      if (!v.full) put(v.clip); box.scrollTop = y;
    } else if (!v.full) put(v.clip);
    more.hidden = !v.clip;  more.setAttribute("aria-expanded", !!v.full);
    more.querySelector("span").textContent = v.full ? T("Weniger anzeigen") : T("Mehr anzeigen"); // nur der Text: der Pfeil dreht sich weich
  });
}
// Auf- und Zuklappen: Höhe und Scrollstand laufen gemeinsam, der Knopf wandert mit
let wodRun = 0;
function toggleWod(b) {
  const slot = b.closest(".wod-slot"), v = viewOf(slot.dataset.day + slot.dataset.kind), fit = slot.querySelector(".wod-fit"), box = slot.closest(".detail"), h0 = fit.offsetHeight, y0 = box.scrollTop, run = ++wodRun;
  v.full = !v.full; fitWods();
  const h1 = fit.offsetHeight, y1 = v.full ? y0 : 0, end = () => { fit.style.height = ""; fit.classList.remove("is-moving"); };
  if (reduced() || h0 === h1) { end(); box.scrollTop = y1; return; }
  const max = fit.style.maxHeight, cut = fit.classList.contains("is-cut"), ms = Math.min(620, 320 + Math.abs(h1 - h0) * .5), t0 = performance.now(), set = p => { fit.style.height = mix(h0, h1, p) + "px"; box.scrollTop = mix(y0, y1, p); };
  fit.classList.remove("is-cut"); fit.classList.add("is-moving"); fit.style.maxHeight = "none"; set(0); // erst am Ende verschwindet, was unter dem Schnitt liegt
  const step = t => {
    if (run !== wodRun || !fit.isConnected) return;
    const x = Math.min(1, Math.max(0, (t - t0) / ms));
    if (x === 1) { end(); fit.classList.toggle("is-cut", cut); fit.style.maxHeight = max; box.scrollTop = y1; return; }
    set(x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2); requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function bodyHTML(parts, key) {
  const v = viewOf(key), work = parts.some(p => p.lines.length || p.note || p.dur), rank = parts.some(p => p.rows);
  if (!rank) return workHTML(parts, v);
  if (!work) return rankPage(parts, v);
  const days = [...new Set(parts.filter(p => p.old).map(p => p.old))]; // Rangliste von damals: der Reiter nennt Monat und Jahr
  const name = !days.length ? T("Ranking") : days.length > 1 ? T("Früheres Ranking") : T("Ranking {0}", parseDay(days[0]).toLocaleDateString(LOCALE, { month: "short", year: "numeric" }));
  const r = v.tab === "r", tab = (k, t) => `<button type="button" role="tab" aria-selected="${v.tab === k}" data-wtab="${k}">${t}</button>`;
  return `<div class="wod-tabs" role="tablist">${tab("w", T("Workout"))}${tab("r", name)}</div>
  <div class="wod-view"><div class="wod-page" role="tabpanel"${r ? " inert" : ""}>${workHTML(parts, v)}</div><div class="wod-page" role="tabpanel"${r ? "" : " inert"}>${rankPage(parts, v)}</div></div>`;
}
const boxHTML = (kind, parts, fresh, key) => {
  const v = viewOf(key); v.can = sexReady(parts);
  const on = v.can && parts.some(p => p.rows || p.lines.some(l => [l.rep, l.name, l.ld].some(x => forSex(x, "m") !== forSex(x, "")))); // Umschalter nur, wenn er etwas ändert
  return `<div class="dt-wod${fresh ? " is-new" : ""}" style="--p:${+(viewOf(key).tab === "r")}"><div class="wod-hd">${BOARD}<a class="wod-ttl" href="${btwbHref()}" target="_blank" rel="noopener" title="${T("Beyond the Whiteboard öffnen")}">${label(kind)}</a>${on ? sexSeg(v) : ""}</div>${bodyHTML(parts, key)}</div>`;
};
// Ohne WOD: keine blaue Box, sondern eine Zeile wie Datum und Ort, damit „liegt vor“ und „liegt nicht vor“ auf einen Blick zu unterscheiden sind
const rowHTML = (kind, text, icon = BOARD, cls = "", attrs = "") => `<div class="dt-row wod-row${cls}"${attrs}>${icon}<div>${label(kind)}<small>${text}</small></div></div>`;
const TAP = ' role="button" tabindex="0"';
function innerHTML(day, kind, fresh) {
  const s = wodState(day, kind);
  if (s.state === "ok") return boxHTML(kind, s.parts, fresh, isoDay(day) + kind);
  if (s.state === "later") return rowHTML(kind, T("Noch nicht veröffentlicht"));
  if (s.state === "loading") return rowHTML(kind, T("Wird geladen …"), SPIN, "", ' aria-busy="true"');
  if (s.state === "off") return rowHTML(kind, `${s.again ? T("Weiterhin keine Verbindung") : T("Keine Verbindung zu BTWB")}<b>${T("Tippen zum Laden")}</b>`, BOARD, ` wod-retry-row${s.again ? " is-again" : ""}`, TAP);
  return ""; // vergangen und nichts eingetragen
}
// Platz für das Workout in den Details; ohne Schlüssel und Track (Einstellungen) oder bei anderen Terminen leer
export function wodSlot(e) {
  const kind = tuKind(e);
  if (!kind || !e.day || kind === "yoga" || !btwbReady()) return "";
  const day = dayOf(e.day);
  VIEW.delete(isoDay(day) + kind); // Details öffnen immer mit dem Workout
  queueMicrotask(() => { loadWod(day); document.querySelectorAll(".wod-slot").forEach(x => centerWheels(x)); }); // nur wenn nötig (nichts gespeichert oder veraltet); danach zeichnet onWod den Platz neu
  return `<div class="wod-slot" data-day="${isoDay(day)}" data-kind="${kind}">${innerHTML(day, kind, false)}</div>`;
}
// Abruf fertig (oder gestartet): alle sichtbaren Plätze dieses Tages neu. Ändert sich die Höhe, gleitet sie weich auf die neue (die Detailansicht wächst mit);
// kam das Workout gerade erst, blendet die Box dabei ein
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Plan: Crossfit/Endurance bekommt einen Punkt, solange das Workout geladen ist (style.css); nach 30 Tagen fällt es weg (services.js) und der Punkt mit, bis man den Termin öffnet
function markPlan(k) {
  document.querySelectorAll(".g-event[data-ev], .a-card[data-ev]").forEach(el => {
    const e = EVREFS[+el.dataset.ev], kind = wodKind(e);
    if (!kind || !e.day || (k && isoDay(e.day) !== k)) return;
    const card = el.classList.contains("a-card"), host = card ? el.querySelector(".a-txt > b") : el; // Agenda: hinter dem Titel der Karte
    if (!host) return;
    const on = wodState(e.day, kind).state === "ok", dot = host.querySelector(":scope > .wm-dot");
    if (on === !!dot) return;
    if (on) host.insertAdjacentHTML("beforeend", `<span class="wm-dot" title="${T("Workout geladen")}"></span>`); else dot.remove();
    if (!card) fitTitleLines(el); // Plan breit: der Punkt nimmt Platz in der Titelzeile, Titel neu einpassen, sonst läuft er unter den Punkt
  });
}
onWod(markPlan);
// Wechsel Workout/Ranking (Finger wie Animation, p von 0 bis 1): Die Karten bleiben stehen und wachsen oder schrumpfen auf ihre neue Größe,
// der alte Inhalt blendet zuerst aus, der neue danach ein. Gezeichnet werden die Karten dabei von eigenen Flächen (.wod-ghost) hinter beiden Seiten
const pagesOf = slot => { const view = slot.querySelector(".wod-view"); return view && { view, tabs: slot.querySelector(".wod-tabs"), box: slot.querySelector(".dt-wod"), pages: [...view.querySelectorAll(":scope > .wod-page")] }; };
const clamp = x => Math.min(1, Math.max(0, x)), mix = (a, b, p) => a + (b - a) * p;
function measure(s) { // einmal je Wechsel: Lage aller Karten auf beiden Seiten
  s.view.classList.add("is-moving");
  const cards = s.pages.map(pg => [...pg.querySelectorAll(".wod-part")].map(el => ({ el, id: el.dataset.p, y: el.offsetTop, h: el.offsetHeight }))); // offset*, nicht getBoundingClientRect: die Oberfläche ist skaliert (zoom)
  const ids = [...new Set(cards.flat().map(c => c.id))].sort((a, b) => a - b);
  s.view.geo = { h: s.pages.map(x => x.offsetHeight), rows: ids.map(id => {
    const ghost = document.createElement("i"); ghost.className = "wod-ghost"; s.view.prepend(ghost);
    return { ghost, c: cards.map(l => l.find(x => x.id === id)) };
  }) };
}
function setP(s, p) {
  p = clamp(p);
  if (!s.view.geo) measure(s);
  const { h, rows } = s.view.geo, fade = [clamp(1 - p / .45), clamp((p - .55) / .45)];
  s.view.style.height = mix(h[0], h[1], p) + "px";
  s.box.style.setProperty("--p", p);
  s.pages.forEach((x, i) => { x.style.opacity = fade[i]; });
  let shift = [0, 0]; // so weit sind die Karten einer Seite gerade verschoben: Eine Karte, die es nur auf einer Seite gibt, bleibt unter ihrer Vorgängerin
  for (const { ghost, c: [a, b] } of rows) {
    const only = a ? 0 : 1, one = a || b, y = a && b ? mix(a.y, b.y, p) : one.y + shift[only], ht = a && b ? mix(a.h, b.h, p) : one.h;
    ghost.style.transform = `translateY(${y}px)`; ghost.style.height = ht + "px"; ghost.style.opacity = a && b ? 1 : fade[only];
    [a, b].forEach((c, i) => {
      if (!c) return;
      shift[i] = y + ht - c.y - c.h;
      c.el.style.transform = `translateY(${y - c.y}px)`; c.el.style.clipPath = `inset(0 0 ${Math.max(0, c.h - ht)}px 0)`; // Inhalt wandert mit seiner Karte und ragt nicht heraus
    });
  }
}
function endP(s, p) {
  s.view.querySelectorAll(".wod-ghost").forEach(x => x.remove());
  s.view.geo?.rows.forEach(r => r.c.forEach(c => { if (c) c.el.style.transform = c.el.style.clipPath = ""; }));
  s.view.geo = null; s.view.classList.remove("is-moving"); s.view.style.height = "";
  s.pages.forEach(x => { x.style.opacity = ""; }); s.box.style.setProperty("--p", p);
}
function goTab(slot, tab, from = null) {
  const s = pagesOf(slot), v = viewOf(slot.dataset.day + slot.dataset.kind); if (!s) return;
  const p0 = from ?? (v.tab === "r" ? 1 : 0), p1 = tab === "r" ? 1 : 0, run = s.view.run = {};
  v.tab = tab;
  s.tabs.querySelectorAll("[data-wtab]").forEach(b => b.setAttribute("aria-selected", b.dataset.wtab === tab));
  s.pages.forEach((x, i) => { x.inert = i !== p1; });
  const done = () => {
    s.view.run = null;
    endP(s, p1); if (!p1) centerWheels(slot, true); // beim nächsten Mal wieder bei einem selbst
  };
  if (reduced() || p0 === p1) return done();
  const t0 = performance.now(), step = t => {
    if (s.view.run !== run || !s.view.isConnected) return; // neuer Wechsel oder neu gezeichnet
    const x = Math.min(1, Math.max(0, (t - t0) / 420));
    if (x === 1) return done();
    setP(s, mix(p0, p1, x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)); requestAnimationFrame(step);
  };
  setP(s, p0); requestAnimationFrame(step);
}
// Wischen in der Box: Der Wechsel folgt dem Finger; ab einem Viertel der Breite oder mit Schwung wechselt sie. Senkrecht bleibt Scrollen und Herunterziehen (detail.js),
// waagerecht gehört die Geste dieser Box: capture und stopPropagation, damit das Fenster nicht mitgezogen wird
let sw = null;
document.addEventListener("touchstart", e => {
  const slot = e.target.closest?.(".wod-slot"), s = slot && pagesOf(slot);
  sw = s && e.touches.length === 1 ? { slot, s, x: e.touches[0].clientX, y: e.touches[0].clientY, p0: viewOf(slot.dataset.day + slot.dataset.kind).tab === "r" ? 1 : 0, on: false } : null;
}, { capture: true, passive: true });
document.addEventListener("touchmove", e => {
  if (!sw) return;
  const { clientX: x, clientY: y } = e.touches[0], dx = x - sw.x;
  if (!sw.on) {
    if (Math.abs(y - sw.y) > 8 && Math.abs(y - sw.y) >= Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 8) return;
    sw.on = true; sw.x = x; sw.t = e.timeStamp; sw.p = sw.p0; sw.s.view.run = {};
  }
  if (e.cancelable) e.preventDefault();
  e.stopPropagation();
  const p = clamp(sw.p0 - dirX * (x - sw.x) / sw.s.view.offsetWidth);
  sw.v = (p - sw.p0) / Math.max(1, e.timeStamp - sw.t); sw.p = p; setP(sw.s, p);
}, { capture: true, passive: false });
const swEnd = e => {
  const g = sw; sw = null; if (!g?.on) return;
  const d = g.p - g.p0, go = e.type === "touchend" && (Math.abs(d) > .25 || (Math.abs(d) > .05 && Math.abs(g.v) > .0012));
  if (g.slot.isConnected) goTab(g.slot, (go ? d > 0 : g.p0) ? "r" : "w", g.p);
};
document.addEventListener("touchend", swEnd, true);
document.addEventListener("touchcancel", swEnd, true);
const redraw = (k, soft) => document.querySelectorAll(`.wod-slot[data-day="${k}"]`).forEach(el => {
  const was = el.querySelector("[aria-busy]") != null, h0 = el.offsetHeight;
  el.getAnimations().forEach(a => a.cancel());
  el.innerHTML = innerHTML(parseDay(k), el.dataset.kind, was); centerWheels(el); fitWods();
  const h1 = el.offsetHeight;
  if (soft || h0 === h1 || reduced() || !el.isConnected) return;
  el.style.overflow = "hidden";
  const a = el.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" });
  a.onfinish = a.oncancel = () => { el.style.overflow = ""; };
});
onWod(k => redraw(k));
// Teamup: Belegung (Zeile mit dem Datum) und Anmelde-Zeile neu, sobald die Kurse des Tages da sind
onClasses(k => {
  markNoClass(k);
  document.querySelectorAll(`.tu-occ[data-day="${k}"]`).forEach(el => { const c = classFor(parseDay(k), el.dataset.start, el.dataset.kind), html = chipHTML(c); if (c) el.parentElement.querySelector(".dt-cut")?.remove(); if (el.innerHTML !== html) el.innerHTML = html; });
  drawJoin(k);
});
function drawJoin(k, move = false) {
  document.querySelectorAll(`.tu-join[data-day="${k}"]`).forEach(el => {
    const day = parseDay(k), html = joinHTML(classFor(day, el.dataset.start, el.dataset.kind), day, el.dataset.start, el.dataset.kind, "booked" in el.dataset), old = el.firstElementChild;
    if ((old?.outerHTML || "") === html) return;
    el.innerHTML = html;
    if (move) morphJoin(el, old);
  });
}
// Wechsel in der Anmelde-Zeile (Rückfrage auf und zu, Anmelden läuft …): Die Fläche wächst oder schrumpft auf die neue Höhe, der alte Inhalt blendet darüber aus, der neue ein
function morphJoin(el, old) {
  const now = el?.firstElementChild;
  if (!old || !now || reduced()) return;
  const h1 = now.offsetHeight; old.classList.add("tu-old"); old.inert = true; el.append(old);
  const h0 = old.offsetHeight, o = { duration: 320, easing: FLOW.ease };
  const id = el.dataset.move = String(performance.now()); // solange schneidet die Zeile ab, was über ihre Fläche ragt (der alte Inhalt ist beim Zuklappen höher)
  const g = now.animate([{ height: h0 + "px", overflow: "hidden" }, { height: h1 + "px", overflow: "hidden" }], o);
  g.onfinish = g.oncancel = () => { if (el.dataset.move === id) delete el.dataset.move; };
  [...now.children].forEach(x => x.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { ...o, duration: 240, delay: 130, fill: "backwards" }));
  const a = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: "ease-in", fill: "forwards" });
  a.onfinish = a.oncancel = () => old.remove();
}
document.addEventListener("click", ev => { // Direkt an- und abmelden (Beta)
  const b = ev.target.closest?.("[data-book], [data-leave]"), box = b?.closest(".tu-join"); if (!box) return;
  const k = box.dataset.day, c = classFor(parseDay(k), box.dataset.start, box.dataset.kind);
  const drawn = r => {
    if (r.state !== "ok" && r.state !== "out") return drawJoin(k, true);
    const old = document.querySelector(`.tu-join[data-day="${k}"]`)?.firstElementChild; // die Details zeichnen sich neu: der Übergang läuft von der alten Zeile zur neuen
    drawJoin(k); refreshDetail(); morphJoin(document.querySelector(`.tu-join[data-day="${k}"]`), old);
  };
  if (!c) return;
  if (String(c.id) === b.dataset.book) book(c, drawn);
  else if (b.dataset.leave === "go") { askOut = 0; unbook(c, drawn); }
  else if ("leave" in b.dataset) { askOut = b.dataset.leave ? c.id : 0; drawJoin(k, true); if (!ev.detail) box.querySelector(":scope > :first-child button")?.focus({ preventScroll: true }); } // per Tastatur: Fokus bleibt in der Zeile
});
// Plan und Agenda: Workouts der sichtbaren Tage im Hintergrund vorladen, damit die Details sie gleich zeigen (Agenda: die ganze Woche des gewählten Tags)
export function preloadView(root) {
  const days = EVREFS.filter(e => wodKind(e) && e.day).map(e => dayOf(e.day));
  const ag = root?.querySelector(".agenda[data-day]");
  if (ag) { const d = parseDay(ag.dataset.day), mon = addDays(d, -((d.getDay() + 6) % 7)); for (let i = 0; i < 7; i++) days.push(addDays(mon, i)); }
  const today = dayOf(new Date()), ahead = [...days, ...EVREFS.filter(e => tuKind(e) === "yoga" && e.day).map(e => dayOf(e.day))].filter(d => d >= today); // Teamup: Belegung und Anmeldung nur für heute und später
  if (studioId() && ahead.length) loadClasses(ahead);
  markNoClass(); // was schon geladen ist, sofort
  if (!btwbReady()) return;
  markPlan();
  if (days.length) preloadWods(days);
}
// Rx/Scaled und Männer/Frauen: Jede Karte gleitet für sich auf ihre neue Höhe (die Karten darunter gehen mit), die alte Liste gleitet hinaus, die neue überlappend herein, beide in Richtung der Marke im Umschalter; im Workout ebenso nur die Werte, die sich ändern
function softSwitch(slot, b) {
  const page = () => slot.querySelector(".wod-page:not([inert])") || slot.querySelector(".dt-wod"), cards = () => [...page().querySelectorAll(".wod-part")];
  const seg = b.closest(".wod-seg"), segs = () => [...slot.querySelectorAll(".wod-seg")], n = segs().indexOf(seg), on = seg.querySelector('[aria-pressed="true"]'), from = on && { left: on.offsetLeft + "px", width: on.offsetWidth + "px" };
  const was = new Map(cards().map(el => { const body = el.querySelector(":scope > .rk-body"); return [el.dataset.p, { h: el.offsetHeight, body, top: el.querySelector(".rk-wheel")?.scrollTop, box: body && { left: body.offsetLeft, top: body.offsetTop, width: body.offsetWidth }, cells: [...el.querySelectorAll(".wod-mv span")].map(x => ({ x, text: x.textContent, left: x.offsetLeft, top: x.offsetTop, width: x.offsetWidth })) }]; }));
  const btns = [...seg.children], way = 14 * dirX * Math.sign(btns.indexOf(b) - btns.indexOf(on)); // Weg in px, neue Auswahl rechts: von rechts herein
  redraw(slot.dataset.day, true);
  if (reduced()) return;
  const out = (el, ghost, box) => { // alten Inhalt an seiner Stelle hinausgleiten lassen
    ghost.inert = true; ghost.classList.add("is-leaving"); Object.assign(ghost.style, { left: box.left + "px", top: box.top + "px", width: box.width + "px" }); el.append(ghost);
    ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-way}px)` }], { duration: 120, easing: "linear", fill: "forwards" }).onfinish = () => ghost.remove();
  };
  const into = el => el.animate([{ opacity: 0, transform: `translateX(${way}px)` }, { opacity: 1, transform: "none" }], { duration: 260, delay: 80, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "backwards" });
  const o = { duration: 340, easing: "cubic-bezier(.3, 0, .2, 1)" }, now = segs()[n], to = now?.querySelector('[aria-pressed="true"]');
  if (from && to) {
    const pill = document.createElement("i"); pill.className = "wod-pill"; now.prepend(pill); now.classList.add("is-sliding");
    pill.animate([from, { left: to.offsetLeft + "px", width: to.offsetWidth + "px" }], { ...o, fill: "forwards" }).onfinish = () => { now.classList.remove("is-sliding"); pill.remove(); };
  }
  for (const el of cards()) {
    const w = was.get(el.dataset.p), body = el.querySelector(":scope > .rk-body"), h = el.offsetHeight;
    if (!w) continue;
    [...el.querySelectorAll(".wod-mv span")].forEach((x, k) => { const c = w.cells[k]; if (c && x.textContent !== c.text) { out(el, c.x, c); into(x); } });
    if (!body || !w.body) continue;
    if (body.innerHTML === w.body.innerHTML) { if (w.top != null) body.querySelector(".rk-wheel").scrollTop = w.top; continue; } // unveränderte Karte: Rad bleibt, wo es stand
    out(el, w.body, w.box); if (w.top != null) w.body.querySelector(".rk-wheel").scrollTop = w.top;
    into(body); el.classList.add("is-sizing");
    el.animate([{ height: w.h + "px" }, { height: h + "px" }], o).onfinish = () => el.classList.remove("is-sizing");
  }
}
function rankClick(b) { // Reiter, Rx/Scaled, Männer/Frauen
  const slot = b.closest(".wod-slot"), v = viewOf(slot.dataset.day + slot.dataset.kind), d = b.dataset;
  if (d.wtab) return goTab(slot, d.wtab);
  if (d.rx != null) v.rx[d.part] = +d.rx; else v.sex = d.sex;
  const sel = d.rx != null ? `[data-part="${d.part}"][data-rx="${d.rx}"]` : d.sex != null ? `[data-sex="${d.sex}"]` : "";
  softSwitch(slot, b);
  if (sel) slot.querySelector(sel)?.focus({ preventScroll: true });
}
const retry = el => { const slot = el.closest(".wod-slot"); if (slot) loadWod(parseDay(slot.dataset.day), true); };
document.addEventListener("click", e => {
  const r = e.target.closest(".wod-retry-row"); if (r) return retry(r);
  const b = e.target.closest(".wod-slot :is([data-wtab], [data-rx], [data-sex])"); if (b) return rankClick(b);
  const n = e.target.closest(".wod-note.is-long"); if (n) { n.classList.toggle("is-open"); fitWods(); }
  const m = e.target.closest(".wod-more"); if (m) toggleWod(m);
});
document.addEventListener("keydown", e => { const r = e.target.closest?.(".wod-retry-row"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); retry(r); } });
