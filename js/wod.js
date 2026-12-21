// Workout of the Day in der Detailansicht von Crossfit- und Endurance-Terminen (Daten: btwb.js, Gestaltung nach sketch.html#wod)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Die Detailansicht setzt wodSlot(e) ein; Nachladen, „Tippen zum Laden“ und das Aufklappen langer Hinweise erledigt dieses Modul selbst.
import { btwbReady, loadWod, onWod, preloadWods, wodKind, wodState } from "btwb";
import { addDays, esc, EVREFS, isoDay, parseDay } from "core";
import { fitTitleLines } from "shell";

const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const BOARD = svg(`<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M7 9h6M7 12.5h9M9 21l3-4 3 4"/>`); // Whiteboard
const CLOCK = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`);
const INFO = svg(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>`);
const SPIN = `<svg class="wod-spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-9-9"/></svg>`;
const label = kind => kind === "endurance" ? "Endurance Workout" : "Workout of the Day";
// Überschrift verlinkt auf BTWB, nur den Startbildschirm (ein Tag oder Workout lässt sich nicht öffnen, siehe HANDOFF): in der Hülle die App über ihren Paketnamen, im Browser die Webseite
const btwbHref = () => window.Capacitor?.isNativePlatform?.() ? "intent:#Intent;package=com.beyondthewhiteboard.johnnyutah;S.browser_fallback_url=https%3A%2F%2Fbeyondthewhiteboard.com;end" : "https://beyondthewhiteboard.com/";

// Ein Teil: Buchstabe (nur bei mehreren), Art mit Dauer, Besonderes, Übungen (Wiederholungen, Name, Last), Hinweis
const lineHTML = l => l.kind ? `<li class="wod-${l.kind}"><span></span><span class="wide">${esc(l.name)}</span></li>`
  : `<li><span class="rep">${esc(l.rep || "")}</span>${l.ld ? `<span>${esc(l.name)}</span><span class="ld">${esc(l.ld)}</span>` : `<span class="wide">${esc(l.name)}</span>`}</li>`;
const partHTML = p => `<div class="wod-part${p.key ? "" : " is-solo"}">${p.key ? `<span class="wod-key">${p.key}</span>` : ""}
  <div class="wod-top"><span class="wod-type">${esc(p.type)}</span>${p.dur ? `<span class="wod-dur">${CLOCK}${esc(p.dur)}</span>` : ""}${p.sub ? `<span class="wod-sub">${esc(p.sub)}</span>` : ""}</div>
  ${p.lines.length ? `<ul class="wod-mv">${p.lines.map(lineHTML).join("")}</ul>` : ""}
  ${p.note ? `<p class="wod-note${p.note.length > 140 ? " is-long" : ""}">${INFO}<span>${esc(p.note)}</span></p>` : ""}</div>`; // lange Hinweise (Hero-WODs) erst nach Antippen ganz
const boxHTML = (kind, parts, fresh) => `<div class="dt-wod${fresh ? " is-new" : ""}"><div class="wod-hd">${BOARD}<a class="wod-ttl" href="${btwbHref()}" target="_blank" rel="noopener" title="Beyond the Whiteboard öffnen">${label(kind)}</a></div>${parts.map(partHTML).join("")}</div>`;
// Ohne WOD: keine blaue Box, sondern eine Zeile wie Datum und Ort, damit „liegt vor“ und „liegt nicht vor“ auf einen Blick zu unterscheiden sind
const rowHTML = (kind, text, icon = BOARD, cls = "", attrs = "") => `<div class="dt-row wod-row${cls}"${attrs}>${icon}<div>${label(kind)}<small>${text}</small></div></div>`;
const TAP = ' role="button" tabindex="0"';
function innerHTML(day, kind, fresh) {
  const s = wodState(day, kind);
  if (s.state === "ok") return boxHTML(kind, s.parts, fresh);
  if (s.state === "later") return rowHTML(kind, "Noch nicht veröffentlicht");
  if (s.state === "loading") return rowHTML(kind, "Wird geladen …", SPIN, "", ' aria-busy="true"');
  if (s.state === "off") return rowHTML(kind, `${s.again ? "Weiterhin keine Verbindung" : "Keine Verbindung zu BTWB"}<b>Tippen zum Laden</b>`, BOARD, ` wod-retry-row${s.again ? " is-again" : ""}`, TAP);
  return ""; // vergangen und nichts eingetragen
}
// Platz für das Workout in den Details; ohne Schlüssel und Track (Einstellungen) oder bei anderen Terminen leer
export function wodSlot(e) {
  const kind = wodKind(e);
  if (!btwbReady() || !kind || !e.day) return "";
  const day = new Date(e.day.getFullYear(), e.day.getMonth(), e.day.getDate());
  queueMicrotask(() => loadWod(day)); // nur wenn nötig (nichts gespeichert oder veraltet); danach zeichnet onWod den Platz neu
  return `<div class="wod-slot" data-day="${isoDay(day)}" data-kind="${kind}">${innerHTML(day, kind)}</div>`;
}
// Abruf fertig (oder gestartet): alle sichtbaren Plätze dieses Tages neu. Ändert sich die Höhe, gleitet sie weich auf die neue (die Detailansicht wächst mit);
// kam das Workout gerade erst, blendet die Box dabei ein
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Plan: Crossfit/Endurance bekommt einen Punkt, sobald das Workout geladen ist (style.css)
function markPlan(k) {
  document.querySelectorAll(".g-event[data-ev]").forEach(el => {
    const e = EVREFS[+el.dataset.ev], kind = wodKind(e);
    if (!kind || !e.day || (k && isoDay(e.day) !== k)) return;
    const on = wodState(e.day, kind).state === "ok", dot = el.querySelector(":scope > .wm-dot");
    if (on === !!dot) return;
    if (on) el.insertAdjacentHTML("beforeend", `<span class="wm-dot" title="Workout geladen"></span>`); else dot.remove();
    fitTitleLines(el); // breit nimmt der Punkt Platz in der Titelzeile: Titel neu einpassen, sonst läuft er unter den Punkt
  });
}
onWod(markPlan);
onWod(k => document.querySelectorAll(`.wod-slot[data-day="${k}"]`).forEach(el => {
  const was = el.querySelector("[aria-busy]") != null, h0 = el.offsetHeight;
  el.getAnimations().forEach(a => a.cancel());
  el.innerHTML = innerHTML(parseDay(k), el.dataset.kind, was);
  const h1 = el.offsetHeight;
  if (h0 === h1 || reduced() || !el.isConnected) return;
  el.style.overflow = "hidden";
  const a = el.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" });
  a.onfinish = a.oncancel = () => { el.style.overflow = ""; };
}));
// Plan und Agenda: Workouts der sichtbaren Tage im Hintergrund vorladen, damit die Details sie gleich zeigen (Agenda: die ganze Woche des gewählten Tags)
export function preloadView(root) {
  if (!btwbReady()) return;
  const days = EVREFS.filter(e => wodKind(e) && e.day).map(e => e.day);
  const ag = root?.querySelector(".agenda[data-day]");
  if (ag) { const d = parseDay(ag.dataset.day), mon = addDays(d, -((d.getDay() + 6) % 7)); for (let i = 0; i < 7; i++) days.push(addDays(mon, i)); }
  markPlan();
  if (days.length) preloadWods(days);
}
const retry = el => { const slot = el.closest(".wod-slot"); if (slot) loadWod(parseDay(slot.dataset.day), true); };
document.addEventListener("click", e => {
  const r = e.target.closest(".wod-retry-row"); if (r) return retry(r);
  const n = e.target.closest(".wod-note.is-long"); if (n) n.classList.toggle("is-open");
});
document.addEventListener("keydown", e => { const r = e.target.closest?.(".wod-retry-row"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); retry(r); } });
