// Workout of the Day in der Detailansicht von Crossfit- und Endurance-Terminen (Daten: btwb.js, Gestaltung nach sketch.html#wod)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Die Detailansicht setzt wodSlot(e) ein; Nachladen, „Tippen zum Laden“ und das Aufklappen langer Hinweise erledigt dieses Modul selbst.
import { btwbReady, loadWod, onWod, preloadWods, wodKind, wodState } from "btwb";
import { addDays, esc, eventsForWeek, EVREFS, isoDay, parseDay } from "core";
import { LANG, LOCALE, T, tr } from "i18n";
import { iconHTML } from "icons";
import { fitTitleLines } from "shell";
import { classesOn, classFor, classLink, loadClasses, onClasses, studioId } from "teamup";

const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const BOARD = svg(`<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M7 9h6M7 12.5h9M9 21l3-4 3 4"/>`); // Whiteboard
const CLOCK = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`);
const INFO = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>`);
const SPIN = `<svg class="wod-spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-9-9"/></svg>`;
const PPL = svg(`<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9" r="2.6"/><path d="M15.5 14.2c2.4.1 4.3 1.7 4.9 4.8"/>`);
const JOIN = svg(`<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.7-3.7 3.3-6 6.5-6 1.6 0 3 .5 4.1 1.5M18.5 14v6M15.5 17h6"/>`); // Person mit Plus: anmelden
const WAIT = svg(`<path d="M20.5 11A8.5 8.5 0 1012 20.5"/><path d="M12 7v5l3 2M18.5 15v6M15.5 18h6"/>`); // Uhr mit Plus: auf die Warteliste
const CALX = svg(`<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18M9.5 13.5l5 5M14.5 13.5l-5 5"/>`); // Kalender mit Kreuz: kein Kurs zu der Zeit
const LOCK = svg(`<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3"/>`); // Schloss: Anmeldung noch zu
const label = kind => kind === "endurance" ? "Endurance Workout" : "Workout of the Day";
// Überschrift verlinkt auf BTWB, nur den Startbildschirm (ein Tag oder Workout lässt sich nicht öffnen, siehe HANDOFF): in der Hülle die App über ihren Paketnamen, im Browser die Webseite
const btwbHref = () => "https://beyondthewhiteboard.com/"; // in der Android-Hülle öffnet applinks.js stattdessen die BTWB-App

// Teamup: Belegung „14/14 [Personen] 1 wartet“, „2 warten“ als Link auf den Kurs (rechts im Kopf der Box bzw. in der Zeile ohne WOD)
const chipHTML = c => c ? `<a class="wod-tu" href="${classLink(c.id)}" target="_blank" rel="noopener" title="${T("Kurs in Teamup öffnen")}">${c.n}/${c.max}${PPL}${c.wait ? tr({ de: `${c.wait} ${c.wait === 1 ? "wartet" : "warten"}`, en: `${c.wait} waiting`, he: `המתנה: ${c.wait}` }) : ""}</a>` : "";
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
function joinHTML(c, day, start, kind) {
  const now = Date.now();
  if (!c) { const list = day && classesOn(day, kind); return list ? noClassHTML(day, start, list) : ""; } // erst wenn der Tag geladen ist
  if (c.closes && now >= c.closes) return "";
  if (c.opens && now < c.opens) return `<div class="dt-row is-off" aria-disabled="true">${LOCK}<div>${T("Anmeldung {0} möglich", until(c.opens))}</div></div>`;
  const free = c.max - c.n;
  return `<a class="dt-row dt-link" href="${classLink(c.id)}" target="_blank" rel="noopener">${free <= 0 ? `${WAIT}<div>${T("Auf die Warteliste setzen")}</div>`
    : `${JOIN}<div><span>${T("Anmelden")}<span class="dt-aside"> · ${tr({ de: `Noch ${free} ${free === 1 ? "Platz" : "Plätze"} frei`, en: `${free} ${free === 1 ? "spot" : "spots"} left`, he: free === 1 ? "נשאר מקום אחד" : `נשארו ${free} מקומות` })}</span></span></div>`}</a>`;
}
const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// Teamup-Kursart eines Termins: Crossfit und Endurance (wie beim Workout), dazu Yoga (ohne Workout, sonst gleich: Belegung, Anmelden, Status)
export const tuKind = e => wodKind(e) || (e && !e.allDay && !e.reminder && /yoga/i.test(e.title || "") ? "yoga" : "");
// Kein Kurs zur Uhrzeit: offener Crossfit-/Endurance-/Yoga-Termin, zu dessen Start es an dem Tag keinen Kurs dieser Art gibt (erst, wenn der Tag geladen ist)
export function noClass(e) {
  const kind = tuKind(e);
  if (!kind || !studioId() || e?.status !== "planned" || e.cont || !e.day || !e.start) return false;
  const day = dayOf(e.day);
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
  if (!kind || !studioId() || e.status !== "planned" || !e.day || !e.start) return "";
  const day = dayOf(e.day), [h, m] = e.start.split(":").map(Number);
  if (new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m || 0) < new Date()) return ""; // vorbei: nichts mehr anzumelden
  queueMicrotask(() => loadClasses([day]));
  return `<div class="tu-join" data-day="${isoDay(day)}" data-start="${esc(e.start)}" data-kind="${kind}">${joinHTML(classFor(day, e.start, kind), day, e.start, kind)}</div>`;
}
// Ein Teil: Buchstabe (nur bei mehreren), Art mit Dauer, Besonderes, Übungen (Wiederholungen, Name, Last), Hinweis
const lineHTML = l => l.kind ? `<li class="wod-${l.kind}"><span></span><span class="wide">${esc(l.name)}</span></li>`
  : `<li><span class="rep">${esc(l.rep || "")}</span>${l.ld ? `<span>${esc(l.name)}</span><span class="ld">${esc(l.ld)}</span>` : `<span class="wide">${esc(l.name)}</span>`}</li>`;
const partHTML = p => `<div class="wod-part${p.key ? "" : " is-solo"}">${p.key ? `<span class="wod-key">${p.key}</span>` : ""}
  <div class="wod-top"><span class="wod-type">${esc(p.type)}</span>${p.dur ? `<span class="wod-dur">${CLOCK}${esc(p.dur)}</span>` : ""}${p.sub ? `<span class="wod-sub">${esc(p.sub)}</span>` : ""}</div>
  ${p.lines.length ? `<ul class="wod-mv">${p.lines.map(lineHTML).join("")}</ul>` : ""}
  ${p.note ? `<p class="wod-note${p.note.length > 140 ? " is-long" : ""}">${INFO}<span>${esc(p.note)}</span></p>` : ""}</div>`; // lange Hinweise (Hero-WODs) erst nach Antippen ganz
const boxHTML = (kind, parts, fresh, c) => `<div class="dt-wod${fresh ? " is-new" : ""}"><div class="wod-hd">${BOARD}<a class="wod-ttl" href="${btwbHref()}" target="_blank" rel="noopener" title="${T("Beyond the Whiteboard öffnen")}">${label(kind)}</a>${chipHTML(c)}</div>${parts.map(partHTML).join("")}</div>`;
// Ohne WOD: keine blaue Box, sondern eine Zeile wie Datum und Ort, damit „liegt vor“ und „liegt nicht vor“ auf einen Blick zu unterscheiden sind
const rowHTML = (kind, text, icon = BOARD, cls = "", attrs = "", c = null) => `<div class="dt-row wod-row${cls}"${attrs}>${icon}<div>${label(kind)}<small>${text}</small></div>${chipHTML(c)}</div>`;
const TAP = ' role="button" tabindex="0"';
function innerHTML(day, kind, fresh, start) {
  const c = start ? classFor(day, start, kind) : null;
  if (kind === "yoga") return c ? `<div class="dt-row wod-row">${PPL}<div>${T("Yoga-Kurs")}</div>${chipHTML(c)}</div>` : ""; // kein Workout: nur die Belegung, sobald der Kurs geladen ist
  const s = wodState(day, kind);
  if (s.state === "ok") return boxHTML(kind, s.parts, fresh, c);
  if (s.state === "later") return rowHTML(kind, T("Noch nicht veröffentlicht"), BOARD, "", "", c);
  if (s.state === "loading") return rowHTML(kind, T("Wird geladen …"), SPIN, "", ' aria-busy="true"', c);
  if (s.state === "off") return rowHTML(kind, `${s.again ? T("Weiterhin keine Verbindung") : T("Keine Verbindung zu BTWB")}<b>${T("Tippen zum Laden")}</b>`, BOARD, ` wod-retry-row${s.again ? " is-again" : ""}`, TAP, c);
  return ""; // vergangen und nichts eingetragen
}
// Platz für das Workout in den Details; ohne Schlüssel und Track (Einstellungen) oder bei anderen Terminen leer
export function wodSlot(e) {
  const kind = tuKind(e);
  if (!kind || !e.day || (kind === "yoga" ? !studioId() || !e.start : !btwbReady())) return "";
  const day = dayOf(e.day);
  queueMicrotask(() => { if (kind !== "yoga") loadWod(day); if (e.start && studioId()) loadClasses([day]); }); // nur wenn nötig (nichts gespeichert oder veraltet); danach zeichnen onWod/onClasses den Platz neu
  return `<div class="wod-slot" data-day="${isoDay(day)}" data-kind="${kind}"${e.start ? ` data-start="${esc(e.start)}"` : ""}>${innerHTML(day, kind, false, e.start)}</div>`;
}
// Abruf fertig (oder gestartet): alle sichtbaren Plätze dieses Tages neu. Ändert sich die Höhe, gleitet sie weich auf die neue (die Detailansicht wächst mit);
// kam das Workout gerade erst, blendet die Box dabei ein
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Plan: Crossfit/Endurance bekommt einen Punkt, sobald das Workout geladen ist (style.css)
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
const redraw = k => document.querySelectorAll(`.wod-slot[data-day="${k}"]`).forEach(el => {
  const was = el.querySelector("[aria-busy]") != null, h0 = el.offsetHeight;
  el.getAnimations().forEach(a => a.cancel());
  el.innerHTML = innerHTML(parseDay(k), el.dataset.kind, was, el.dataset.start);
  const h1 = el.offsetHeight;
  if (h0 === h1 || reduced() || !el.isConnected) return;
  el.style.overflow = "hidden";
  const a = el.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" });
  a.onfinish = a.oncancel = () => { el.style.overflow = ""; };
});
onWod(redraw);
// Teamup: Belegung (in der Box bzw. Zeile) und Anmelde-Zeile neu, sobald die Kurse des Tages da sind
onClasses(k => {
  redraw(k); markNoClass(k);
  document.querySelectorAll(`.tu-join[data-day="${k}"]`).forEach(el => { const day = parseDay(k), html = joinHTML(classFor(day, el.dataset.start, el.dataset.kind), day, el.dataset.start, el.dataset.kind); if (el.innerHTML !== html) el.innerHTML = html; });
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
const retry = el => { const slot = el.closest(".wod-slot"); if (slot) loadWod(parseDay(slot.dataset.day), true); };
document.addEventListener("click", e => {
  const r = e.target.closest(".wod-retry-row"); if (r) return retry(r);
  const n = e.target.closest(".wod-note.is-long"); if (n) n.classList.toggle("is-open");
});
document.addEventListener("keydown", e => { const r = e.target.closest?.(".wod-retry-row"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); retry(r); } });
