// Detailansicht (Tipp auf einen Termin)
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { pickupTask } from "dnd";
import { calName, CAL_COLORS, CAL_ICONS } from "cals";
import {
  addDays,
  feedOwnTitle,
  closeLayer,
  pullClose,
  esc,
  EVREFS,
  eventsForWeek,
  EXTRA,
  HIDE,
  isoDay,
  isVideoUrl,
  layerClosed,
  layerOpen,
  leads,
  locIsLink,
  locPhone,
  mondayOf,
  parseDay,
  safeUrl,
  saveExtra,
  saveHide,
  saveTasks,
  sheetIn,
  sheetOut,
  shortLink,
  snap,
  markup,
  TASKS,
  longEnd,
  longText
} from "core";
import { fmtMin, gridDay, moveEvent, SNAP, suppressClickUntil, trimEvent } from "dnd";
import { $view, tabs } from "dom";
import { LOCALE, RTL, T, tr } from "i18n";
import { editUrl, provider, subList, subName } from "abo";
import { iconFor, iconHTML } from "icons";
import { monthOpen } from "month";
import { renderSearch, resetSearchIndex, searchIndex, searchOpen } from "search";
import {
  locUrl,
  LOC_SVG,
  openSheet,
  openTaskSheet,
  reduced,
  repeatText,
  sheetOpen,
  shortAddr
} from "sheet";
import { show } from "shell";
import { dialNumber, doneSubs, readNote, toggleSub } from "subtasks";
import { listName, listOf, nextDue, subBadge, TASK_COLORS } from "tasks";
import { offerUndo, showNote } from "undo";
import { feedActive } from "teamup";
import { buildTemplates, TEMPLATES } from "templates";
import { fitWods, hasClass, joinSlot, tuSlot, wodSlot } from "wod";
import { shortTitle, SPAN, T_END, T_START } from "views";
// ---------- Detailansicht (Tipp auf einen Termin) ----------
const $dscrim = Object.assign(document.createElement("div"), { className: "scrim", hidden: true });
const $detail = Object.assign(document.createElement("section"), { className: "sheet detail", hidden: true });
document.body.append($dscrim, $detail);
export let detailOpen = false, detailEv = null, detailMode = "view";
let groupItems = null; // Sammeltermin im Plan: seine Termine (Liste); aus ihr geöffnete Details haben einen Zurück-Knopf


// Notiz mit anklickbaren, gekürzten Links; alles andere wird maskiert
const linkify = text => markup(text, p => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(shortLink(p.url))}</a>`);
// Knopf "Beitreten" (grau wie die Zeilen der Details); als Link (href) oder als Teil einer Link-Zeile
const joinHTML = href => `<${href ? `a href="${esc(href)}" target="_blank" rel="noopener noreferrer"` : "span"} class="dt-join"><svg viewBox="0 0 24 24"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/></svg>${T("Beitreten")}</${href ? "a" : "span"}>`;
const COPY_BTN = `<button type="button" class="dt-copy" aria-label="${T("In die Zwischenablage kopieren")}" title="${T("Kopieren")}"><svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5v-.5a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2h.5"/></svg></button>`; // nur am Desktop sichtbar (style.css)
const withLink = e => locIsLink(e) ? { ...e, link: e.loc.trim(), loc: "" } : e; // Web-Adresse unter "Ort" (core.js, locIsLink) erscheint als Link
// Benachrichtigung kurz, die früheste zuerst: "Bei Beginn", "15 Min. vorher", "1 Tag, 1 Stunde und 15 Min. vorher", "2 Stunden vorher, bei Beginn" (Stunden ausgeschrieben)
const leadUnit = n => n % 1440 === 0 ? (n === 1440 ? tr({ de: "1 Tag", en: "1 day", he: "יום" }) : tr({ de: `${n / 1440} Tage`, en: `${n / 1440} days`, he: `${n / 1440} ימים` })) : n % 60 === 0 ? tr({ de: `${n / 60} ${n === 60 ? "Stunde" : "Stunden"}`, en: `${n / 60} ${n === 60 ? "hour" : "hours"}`, he: n === 60 ? "שעה" : `${n / 60} שעות` }) : tr({ de: `${n} Min.`, en: `${n} min`, he: `${n} דק׳` });
const andJoin = a => a.length > 1 ? a.slice(0, -1).join(", ") + tr({ de: " und ", en: " and ", he: " ו-" }) + a.at(-1) : a[0] || "";
export const leadText = notify => {
  const l = [...new Set(leads(notify))].filter(n => typeof n === "number" && n >= 0).sort((a, b) => b - a), before = l.filter(n => n > 0).map(leadUnit);
  if (!before.length) return l.includes(0) ? T("Bei Beginn") : "";
  return andJoin(before) + T(" vorher") + (l.includes(0) ? T(", bei Beginn") : "");
};
// Überlappt der nächste Termin das Ende von e, liefert das dessen Beginn (dort endet e nach „Nahtlos“), sonst "". Liegt der andere ganz in e, gibt es nichts zu kürzen;
// Tasks haben kein Ende, Kurse (Teamup) feste Zeiten
export function cutTime(e, list = eventsForWeek(mondayOf(e.day))) {
  const fixed = e.reminder || e.allDay || e.holiday || e.ro || e.night || e.feed || e.booked || e.status === "planned" || e.extra?.dateEnd || hasClass(e);
  if (fixed || !e.start) return "";
  return list.filter(x => !x.reminder && !x.allDay && !x.hideInWeek && isoDay(x.day) === isoDay(e.day) && x.start > e.start && x.start < e.end && x.end >= e.end).map(x => x.start).sort()[0] || "";
}
const cutHTML = at => at && `<button type="button" class="dt-join dt-cut" data-cut="${at}" aria-label="${T("Nahtlos: endet dann um {0}", at)}" title="${T("Nahtlos: endet dann um {0}", at)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12h17M12 1v6.5M8.5 4L12 7.5 15.5 4M12 23v-6.5M8.5 20l3.5-3.5 3.5 3.5"/></svg>${T("Nahtlos")}</button>`;
const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const row = (icon, inner, btn = "") => `<div class="dt-row">${svg(icon)}<div>${inner}</div>${btn}</div>`;
// Zeilen für Link, Telefonnummer (Tipp ruft an) und Ort; of = Subtask, zu dem sie gehören
const beside = (html, l) => l ? `<span>${html}<span class="dt-aside"> · ${esc(l)}</span></span>` : html; // Bezeichnung aus dem Kontakt (Mobil, Privat) in derselben Zeile
const under = of => of ? `<small>${esc(of)}</small>` : "";
function linkRow(link, of = "") {
  const url = safeUrl(link);
  return url ? `<a class="dt-row dt-link" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" data-copy="${esc(link.trim())}">${svg(LOC_SVG[isVideoUrl(url) ? "video" : "link"])}<div>${esc(url.host.replace(/^www\./, ""))}${under(of)}</div>${COPY_BTN}${isVideoUrl(url) ? joinHTML() : ""}</a>` : row(LOC_SVG.link, esc(link) + under(of));
}
const phoneRow = (v, of = "", tag = "") => `<a class="dt-row dt-link" href="tel:${dialNumber(v)}" data-copy="${esc(v)}">${svg(LOC_SVG.phone)}<div>${beside(`<bdi dir="ltr">${esc(v)}</bdi>`, tag)}${under(of)}</div>${COPY_BTN}</a>`;
const mailRow = (v, tag = "") => `<a class="dt-row dt-link" href="mailto:${esc(encodeURIComponent(v).replace("%40", "@"))}" data-copy="${esc(v)}">${svg(LOC_SVG.mail)}<div>${beside(`<bdi dir="ltr">${esc(v)}</bdi>`, tag)}</div>${COPY_BTN}</a>`;
// Person im Titel (contacts.js): die eine Angabe, die zum Titel passt; steht dasselbe schon unter Ort, keine zweite Zeile
const whoRow = (w, loc = "") => !w?.k || w.v === loc.trim() ? "" : w.k === "tel" ? phoneRow(w.v, "", w.l) : w.k === "mail" ? mailRow(w.v, w.l) : placeRow(w.v, "", "", w.l);
function placeRow(loc, of = "", locLink = "", tag = "") {
  const info = locUrl(loc);
  return `<a class="dt-row dt-link" href="${info ? esc(info.url) : locLink && safeUrl(locLink) ? esc(safeUrl(locLink).href) : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(loc)}" target="_blank" rel="noopener" data-copy="${esc(loc.trim())}">${svg(LOC_SVG.place)}<div>${beside(esc(shortAddr(info ? info.label : loc)), tag)}${under(of)}</div>${COPY_BTN}</a>`;
}
// Termin aus einem abonnierten Kalender: Herkunft als Zeile; Löschen geht nicht, Bearbeiten führt dorthin, wo er geführt wird
const subOf = e => subList().find(x => x.id === e.extra.sub);
const aboRow = e => { const s = subOf(e); return s ? row(LOC_SVG.link, T("Abonnierter Kalender „{0}“", esc(subName(s)))) : ""; };
function aboActions(e) {
  const s = subOf(e), url = s && editUrl(s, e);
  return `<div class="dt-actions"><button type="button" class="dt-del" disabled>${T("Löschen")}</button>${url ? `<a class="dt-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${T("In {0} bearbeiten", provider(s.url))}</a>` : `<button type="button" class="dt-edit" disabled>${T("Bearbeiten")}</button>`}</div>`;
}
// Subtasks: Erledigtes steht unten, sobald das Fenster aufgeht; beim Abhaken bleibt die Zeile an ihrem Platz (tickSub)
function subsHTML(e, subs) {
  const done = doneSubs(e.task || e.extra, e.occ), sorted = [...subs.filter(x => !done.has(x.key)), ...subs.filter(x => done.has(x.key))];
  return `<div class="su-box">${sorted.map(x => `<button type="button" class="su-i" role="checkbox" aria-checked="${done.has(x.key)}" data-sub="${esc(x.key)}"><span class="su-t">${markup(x.t)}</span><span class="su-c"><svg viewBox="0 0 24 24"><path d="M6.5 12.5l4 4 7.5-8.5"/></svg></span></button>`).join("")}</div>`;
}
function tickSub(b) {
  const k = detailEv.task ? "task" : "extra", t = detailEv[k] = (k === "task" ? TASKS : EXTRA).find(x => x.id === detailEv[k].id) || detailEv[k]; // nach einem Abgleich ist es ein neues Objekt
  const on = toggleSub(t, b.dataset.sub, detailEv.occ);
  if (k === "task") saveTasks(); else saveExtra();
  b.setAttribute("aria-checked", String(on));
  $view.querySelectorAll(".imp-row .sub-n").forEach(n => { if (n.closest(".imp-row").dataset.id === t.id) n.outerHTML = subBadge(t); }); // „2/5“ in der Liste dahinter
  if (!on || reduced()) return;
  const c = b.querySelector(".su-c"), ring = (el, px, o) => el.animate([{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--ink) 30%, transparent)" }, { boxShadow: `0 0 0 ${px}px color-mix(in srgb, var(--ink) 0%, transparent)` }], { easing: "ease-out", ...o });
  c.animate([{ transform: "scale(1)" }, { transform: "scale(1.3)", offset: .4 }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out" });
  ring(c, 8, { duration: 420 });
  if (k === "task" && ![...$detail.querySelectorAll(".su-i")].some(x => x.getAttribute("aria-checked") === "false")) ring($detail.querySelector(".dt-circle"), 12, { duration: 800, delay: 300, iterations: 2 }); // alles erledigt: der Task selbst bleibt offen, sein Kreis macht auf sich aufmerksam
}
function detailHTML(e) {
  e = withLink(e);
  const cut = e.day ? cutHTML(cutTime(e)) : "", dayText = weekday => (e.night ? parseDay(e.occ) : e.day).toLocaleDateString(LOCALE, { weekday, day: "numeric", month: "long" }).replace(".,", ",");
  const date = !e.day ? "" : e.long ? longText(e) : cut && dayText("long").length > 21 ? dayText("short") : dayText("long"); // neben „Nahtlos“ langes Datum mit kurzem Wochentag: keine dritte Zeile; über Mitternacht: der Tag des Beginns, auch im Teil ab 00:00
  const when = e.long ? T("{0} Tage", Math.round((longEnd(e) - parseDay(e.occ)) / 864e5) + 1) : e.allDay ? T("Ganztägig") : e.reminder ? (e.start ? tr({ de: e.start + " Uhr", en: e.start, he: e.start }) : "") : e.night ? tr({ de: `${e.extra.start} – ${e.extra.end} Uhr (nächster Tag)`, en: `${e.extra.start} – ${e.extra.end} (next day)`, he: `${e.extra.start} – ${e.extra.end} (למחרת)` }) : tr({ de: `${e.start} – ${e.end} Uhr`, en: `${e.start} – ${e.end}`, he: `${e.start} – ${e.end}` });
  const lead = e.notify == null ? "" : leadText(e.notify);
  const rp = e.repeat || e.task?.repeat, rpText = rp ? repeatText(rp) || T("Wiederkehrend") : "";
  const whenLine = [when, when ? rpText.replace(/^\p{Lu}/u, c => c.toLowerCase()) : rpText].filter(Boolean).map(esc).join(" · "); // „18:00 – 19:00 Uhr · wöchentlich“
  const note = readNote((e.task || e.extra)?.note); // Notiz des Tasks bzw. Termins
  const rows = [
    e.reminder ? "" : wodSlot(e), // Workout of the Day (bzw. Yoga-Kurs) ganz oben, vor dem Datum (wod.js)
    note.text ? row(`<path d="M5 7h14M5 12h14M5 17h9"/>`, `<span class="dt-notetxt">${linkify(note.text)}</span>`) : "", // Notiz steht über dem Done-Feld
    note.subs.length ? subsHTML(e, note.subs) : "",
    e.reminder && !e.day ? "" : row(`<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>`, `${date}${whenLine ? `<small>${whenLine}</small>` : ""}`, (e.reminder ? "" : tuSlot(e)) + cut), // Datum, darunter Uhrzeit und Wiederholung (auch bei Tasks), rechts die Belegung des Kurses (wod.js)
    e.reminder ? "" : joinSlot(e), // Crossfit/Endurance/Yoga unbestätigt: Anmelden, Warteliste oder ab wann (wod.js)
    !e.reminder && lead ? row(`<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20a2 2 0 004 0"/>`, esc(lead)) : "", // ohne Benachrichtigung keine Zeile
    e.link ? linkRow(e.link) : "",
    e.loc && locPhone(e.loc) ? phoneRow(e.loc.trim()) : e.loc ? placeRow(e.loc, "", e.locLink) : "",
    e.ro ? "" : whoRow((e.task || e.extra)?.who, e.loc),
    e.ro ? aboRow(e) : "",
    note.refs.map(r => r.kind === "phone" ? phoneRow(r.v, r.of) : r.kind === "place" ? placeRow(r.v, r.of) : linkRow(r.v, r.of)).join("") // aus der Notiz (subtasks.js)
  ].join("");
  const ico = e.reminder ? (e.icon || CAL_ICONS.Tasks) : iconFor(e);
  return `<div class="sh-grab"></div>
    <div class="dt-head">
      ${groupItems && detailMode === "view" ? `<button type="button" class="dt-back" aria-label="${T("Zurück zur Liste")}"><svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg></button>` : ""}
      <span class="dt-ico${e.task?.important ? " is-imp" : ""}" data-cal="${e.calendar}" style="--c:${CAL_COLORS[e.calendar]}">${iconHTML(ico || "📅")}</span>
      <div class="dt-title"><b>${esc(shortTitle(e))}</b><span>${e.task ? `<i style="--c:${TASK_COLORS[listOf(e.task)]}"></i>${esc(listName(listOf(e.task)))}` : `<i data-cal="${e.calendar}" style="--c:${CAL_COLORS[e.calendar]}"></i>${esc(calName(e.calendar))}`}${stateText(e)}</span></div>
      ${e.reminder ? `<button type="button" class="dt-check" aria-label="${T("Erledigt")}"><span class="dt-circle"><svg viewBox="0 0 24 24"><path d="M6.5 12.5l4 4 7.5-8.5"/></svg></span></button>` : ""}
    </div>
    ${detailMode === "scope" ? `<div class="dt-ask">${T("Welche Termine ändern?")}</div>
    <div class="dt-choices is-edit">
      <button type="button" data-scope="one">${T("Nur diesen Termin")}<small>${esc(parseDay(e.occ).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "long" }))}</small></button>
      ${e.task ? "" : `<button type="button" data-scope="following">${T("Diesen und alle folgenden")}</button>`}<!-- Tasks: nur dieses Mal oder die ganze Serie -->
      <button type="button" data-scope="all">${T("Alle Termine")}</button>
    </div>
    <button type="button" class="dt-cancel dt-scope-cancel">${T("Abbrechen")}</button>` : detailMode === "delete" ? `<div class="dt-ask">${T("Welche Termine löschen?")}</div>
    <div class="dt-choices">
      <button type="button" data-del="one">${T("Nur diesen Termin")}<small>${esc(parseDay(e.occ).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "long" }))}</small></button>
      ${e.repeat ? `<button type="button" data-del="following">${T("Diesen und alle folgenden")}</button>
      <button type="button" data-del="all">${T("Alle Termine")}</button>` : `<button type="button" data-del="group">${T("Alle Termine dieser Serie")}<small>${T("„{0}“ · {1} Einträge", esc(shortTitle(e)), sameEntries(e.extra).length)}</small></button>`}
    </div>
    <button type="button" class="dt-cancel">${T("Abbrechen")}</button>` : `<div class="dt-rows">${rows}</div>
    ${e.holiday ? "" : e.ro ? aboActions(e) : e.reminder ? `<div class="dt-actions"><button type="button" class="dt-remove${e.task && !e.start ? " dt-plan" : ""}">${!e.task ? T("Entfernen") : e.start ? T("Entplanen") : T("Planen")}</button>${e.extra || e.task ? `<button type="button" class="dt-edit">${T("Bearbeiten")}</button>` : ""}</div>`
      : e.extra ? `<div class="dt-actions"><button type="button" class="dt-del">${T("Löschen")}</button><button type="button" class="dt-edit">${T("Bearbeiten")}</button></div>`
      : e.feed ? `<div class="dt-actions"><button type="button" class="dt-del dt-fdel">${T("Löschen")}</button><button type="button" class="dt-edit dt-fedit">${T("Bearbeiten")}</button></div>` // aus dem Teamup-Feed: Löschen erklärt nur, Bearbeiten legt einen eigenen Termin darüber
      : !e.task ? `<div class="dt-actions"><button type="button" class="dt-del dt-pdel">${T("Löschen")}</button><button type="button" class="dt-edit dt-pedit">${T("Bearbeiten")}</button></div>` : ""}`}`;
}

// Liste eines Sammeltermins: Kopf wie in den Details, je Termin eine Zeile (Titel, Uhrzeit; mit Videocall-Link: Knopf "Beitreten", sonst Pfeil zu den Details)
function groupHTML(items) {
  const e0 = items[0], same = items.every(x => iconFor(x) === iconFor(e0)), end = items.reduce((m, x) => x.end > m ? x.end : m, e0.end);
  const rows = items.map((x, k) => {
    const url = withLink(x).link ? safeUrl(withLink(x).link) : null;
    return `<div class="dt-row dt-gitem" data-gi="${k}" tabindex="0" role="button">${same ? "" : `<span class="dt-gico" data-cal="${x.calendar}" style="--c:${CAL_COLORS[x.calendar]}">${iconHTML(iconFor(x) || "📅")}</span>`}<div><b>${esc(shortTitle(x))}</b><small>${x.reminder ? x.start : `${x.start} – ${x.end}`}</small></div>${isVideoUrl(url)
      ? joinHTML(url.href)
      : `<svg class="dt-chev" viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg>`}</div>`;
  }).join("");
  return `<div class="sh-grab"></div>
    <div class="dt-head">
      <span class="dt-ico" data-cal="${e0.calendar}" style="--c:${CAL_COLORS[e0.calendar]}">${iconHTML(iconFor(e0) || "📅")}</span>
      <div class="dt-title"><b>${items.length} ${items.every(x => x.reminder) ? T("Tasks") : T("Termine")}</b><span><i data-cal="${e0.calendar}" style="--c:${CAL_COLORS[e0.calendar]}"></i>${esc(calName(e0.calendar))} · ${e0.reminder ? e0.start : `${e0.start} – ${end}`}</span></div>
    </div>
    <div class="dt-rows">${rows}</div>`;
}
// Wechsel zwischen Liste und Details eines Sammeltermins: alter Inhalt blendet kurz aus, dann wächst bzw. schrumpft das Blatt weich auf die neue Höhe,
// während der neue Inhalt einblendet und leicht von oben hereingleitet (Zeiten und Kurve wie beim Seitenwechsel in den Einstellungen)
let swapRun = 0;
// Status unter dem Titel (Teamup): unbestätigt → angemeldet (im Feed gebucht) → teilgenommen (gebucht und vorbei); nicht gebucht und vorbei: nicht teilgenommen
function stateText(e) {
  const booked = e.booked || e.feed, planned = e.status === "planned";
  if (!booked && !planned) return "";
  const [h, m] = String(e.end || e.start || "").split(":").map(Number), past = e.day && !isNaN(h) && new Date(e.day.getFullYear(), e.day.getMonth(), e.day.getDate(), h, m || 0) < new Date();
  if (past && !booked && !feedActive()) return ""; // ohne Feed weiß die App nicht, ob man da war
  return " · " + (booked ? (past ? T("teilgenommen") : T("angemeldet")) : past ? T("nicht teilgenommen") : T("unbestätigt"));
}
// Offene Details neu zeichnen, wenn sich der Termin von außen geändert hat (an- oder abgemeldet, wod.js), dazu die Ansicht dahinter
export function refreshDetail() {
  if (!detailOpen || !detailEv?.day || detailMode !== "view" || groupItems) return;
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  const e = eventsForWeek(mondayOf(detailEv.day)).find(x => x.day && isoDay(x.day) === isoDay(detailEv.day) && x.start === detailEv.start && x.title === detailEv.title);
  if (e) { detailEv = e; drawDetail(detailHTML(e)); }
}
// Rückgängig bei offenen Details: den wiederhergestellten Eintrag zeigen, zurückgekehrte Subtasks klappen auf. before/after: Zustände aus snap()
export function undoDetail(before, after) {
  if (!detailOpen || detailMode === "scope") return;
  const [bx, , bt] = JSON.parse(before), [ax, , at] = JSON.parse(after);
  const now = (e, k) => { // derselbe Eintrag im heutigen Stand; ein bearbeiteter Termin kann eine neue ID haben, dann ist es der eine, den das Rückgängig zurückgebracht hat
    const list = k === "task" ? TASKS : EXTRA, [b, a] = k === "task" ? [bt, at] : [bx, ax], was = new Map(a.map(x => [x.id, JSON.stringify(x)]));
    const back = b.filter(x => was.get(x.id) !== JSON.stringify(x)), id = list.some(x => x.id === e[k].id) ? e[k].id : back.length === 1 ? back[0].id : null, t = list.find(x => x.id === id);
    if (!t) return null;
    const day = e.day && isoDay(e.day), at0 = d => d ? eventsForWeek(mondayOf(d)).filter(x => x[k] === t) : [], near = at0(e.day), date = t.due || t.date;
    return near.find(x => x.day && isoDay(x.day) === day) || near[0] || at0(date && parseDay(date))[0] || (k === "task" ? taskEvent(t) : null);
  };
  const fresh = e => e.task ? now(e, "task") : e.extra && !e.extra.sub ? now(e, "extra") : e;
  if (!detailEv) { // Liste eines Sammeltermins
    groupItems = groupItems.map(fresh).filter(Boolean);
    return groupItems.length ? drawDetail(groupHTML(groupItems)) : closeDetail();
  }
  const e = fresh(detailEv);
  if (!e) return closeDetail(); // das Anlegen wurde zurückgenommen
  if (groupItems) groupItems = groupItems.map(x => x === detailEv ? e : fresh(x)).filter(Boolean);
  const rows = () => [...$detail.querySelectorAll(".su-i")], had = new Set(rows().map(r => r.dataset.sub)), hadBox = had.size > 0, h0 = $detail.offsetHeight, y = $detail.scrollTop;
  swapRun++; $detail.style.height = $detail.style.overflow = "";
  detailEv = e; detailMode = "view"; drawDetail(detailHTML(e)); $detail.scrollTop = y;
  if (reduced()) return;
  const o = { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" }, box = $detail.querySelector(".su-box");
  const back = hadBox ? rows().filter(r => !had.has(r.dataset.sub)) : box ? [box] : [], h1 = $detail.offsetHeight;
  if (!back.length) { if (h0 !== h1) $detail.animate([{ height: h0 + "px", overflow: "hidden" }, { height: h1 + "px", overflow: "hidden" }], o); return; }
  back.forEach(r => { const h = r.offsetHeight + "px"; r.animate([{ height: 0, minHeight: 0, paddingBlock: 0, opacity: 0, overflow: "hidden" }, { height: h, minHeight: 0, opacity: 1, overflow: "hidden" }], o); });
  back[0].scrollIntoView({ block: "nearest" });
}
function drawDetail(html) { $detail.innerHTML = html; fitTitle(); fitWods(); }
// Langer Titel: höchstens zwei Zeilen, dahinter „Mehr“ in derselben Textzeile; Tipp auf den Titel klappt ihn auf und zu. Der Text wird so gekürzt, dass „Mehr“ noch hineinpasst
function fitTitle(open) { layTitle(open); markWho(); }
// Name einer verknüpften Person im Titel mit einem grauen Hauch hinterlegen (style.css, .dt-who); gekürzter Name: keine Markierung. layTitle setzt den Text jedes Mal neu, darum wird hier nur eingepackt
function markWho() {
  const n = (detailEv?.task || detailEv?.extra)?.who?.n, b = n && $detail.querySelector(".dt-title b"); if (!b) return;
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), nodes = []; let text = "";
  while (w.nextNode()) { nodes.push([w.currentNode, text.length]); text += w.currentNode.data.replace(/\u00a0/g, " "); }
  const i = text.indexOf(n); if (i < 0) return;
  const r = document.createRange(), at = k => nodes.findLast(([, s]) => s <= k), a = at(i), z = at(i + n.length - 1);
  r.setStart(a[0], i - a[1]); r.setEnd(z[0], i + n.length - z[1]);
  const el = document.createElement("span"); el.className = "dt-who";
  el.append(r.extractContents()); r.insertNode(el);
}
function layTitle(open = !!$detail.querySelector(".dt-title.is-open")) {
  const box = $detail.querySelector(".dt-title"), b = box?.querySelector("b");
  if (!b || !detailEv || $detail.hidden) return;
  const full = shortTitle(detailEv), line = parseFloat(getComputedStyle(b).lineHeight), fits = () => b.offsetHeight <= line * 2.5;
  b.textContent = full;
  const long = !fits();
  $detail.querySelector(".dt-head").classList.toggle("is-tall", b.offsetHeight > line * 1.5);
  box.classList.toggle("can-open", long); box.classList.toggle("is-open", long && open);
  if (!long) return;
  const more = document.createElement("span"); // kein <button>: der wäre ein eigenes Kästchen und säße durch Runden 1 px unter der Grundlinie
  more.className = "t-more"; more.tabIndex = 0; more.setAttribute("role", "button"); more.setAttribute("aria-expanded", String(open));
  more.innerHTML = `${open ? tr({ de: "Weniger", en: "Less", he: "פחות" }) : T("Mehr")}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  if (open) { // bleibt beim letzten Wort, rutscht nie allein in eine Zeile
    const at = full.trimEnd().lastIndexOf(" ") + 1, last = document.createElement("span"), tail = full.slice(at);
    last.className = tail.length < 20 ? "t-last" : ""; last.append(tail + "\u00a0", more);
    b.textContent = full.slice(0, at); b.append(last);
    return;
  }
  const put = n => { b.textContent = full.slice(0, n).replace(/[\s,.;:–-]+$/, "") + "…\u00a0"; b.append(more); };
  let lo = 1, hi = full.length;
  while (lo < hi) { const n = Math.ceil((lo + hi) / 2); put(n); if (fits()) lo = n; else hi = n - 1; }
  const word = full[lo] === " " ? lo : full.lastIndexOf(" ", lo);
  put(word > lo / 3 ? word : lo); // ganze Wörter; nur ein übergroßes Wort wird mittendrin gekürzt
}
const toggleTitle = () => fitTitle(!$detail.querySelector(".dt-title.is-open"));
addEventListener("resize", () => { if (detailOpen) { fitTitle(); fitWods(); } });
$detail.addEventListener("keydown", e => { if (e.target.matches(".t-more") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); toggleTitle(); $detail.querySelector(".t-more")?.focus(); } });
function swapDetail(html) {
  const run = ++swapRun;
  if (reduced()) { drawDetail(html); return; }
  const ease = "cubic-bezier(.2, .8, .2, 1)", kids = () => [...$detail.children].filter(el => !el.classList.contains("sh-grab"));
  const h0 = $detail.offsetHeight;
  $detail.style.height = h0 + "px"; $detail.style.overflow = "hidden"; // Höhe halten, solange der alte Inhalt ausblendet
  const outs = kids().map(el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: "ease-in", fill: "forwards" }));
  Promise.all(outs.map(a => a.finished.catch(() => {}))).then(() => {
    if (run !== swapRun) return;
    drawDetail(html);
    $detail.style.height = ""; fitWods();
    const h1 = $detail.offsetHeight;
    const grow = $detail.animate([{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 300, easing: ease });
    grow.onfinish = grow.oncancel = () => { if (run === swapRun) $detail.style.overflow = ""; };
    kids().forEach(el => el.animate([{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }], { duration: 280, delay: 40, easing: ease, fill: "backwards" }));
  });
}
export function openGroup(items) {
  if (!items?.length || detailOpen) return;
  openDetail(items[0]);
  groupItems = items; detailEv = null;
  drawDetail(groupHTML(items));
}

// Serie verschieben/verlängern: erst fragen, welche Termine betroffen sind; pick("one" | "following" | "all") wird nach der Wahl aufgerufen.
// Abbrechen (auch Hintergrund, Zurück, Rechtsklick) ändert nichts und ruft cancel: der Plan zeichnet den Termin wieder an seiner alten Stelle und Länge
let scopePick = null, scopeCancel = null;
export function askScope(e, pick, cancel) {
  if (detailOpen) return cancel?.();
  openDetail(e);
  detailMode = "scope"; scopePick = pick; scopeCancel = cancel;
  drawDetail(detailHTML(e));
}
document.addEventListener("contextmenu", e => { if (detailOpen && detailMode === "scope") { e.preventDefault(); closeDetail(); } }); // Rechtsklick in der Rückfrage = Abbrechen
let detailReturn = null; // Termin im Plan, der per Tastatur geöffnet wurde: bekommt beim Schließen den Fokus zurück
// Task aus einer Liste (Reiter Tasks, Tasks-Widget), auch ohne Uhrzeit oder Datum: dieselben Details wie im Plan
export const taskEvent = t => ({ title: t.title, calendar: "Tasks", reminder: true, icon: t.icon, notify: 0, task: t, repeat: t.repeat, occ: t.due || isoDay(new Date()), day: t.due ? parseDay(t.due) : null, allDay: false, start: t.due && t.time || null, end: t.due && t.time || null });
export function openDetail(e, instant = false) { // instant: ersetzt ein eben noch offenes Fenster ohne Bewegung
  if (!e || detailOpen) return;
  detailReturn = document.activeElement?.matches?.(".g-event, .g-chip, .a-card, .a-wide") ? document.activeElement : null;
  detailEv = e;
  detailMode = "view";
  groupItems = null;
  swapRun++; $detail.style.height = $detail.style.overflow = ""; // laufenden Wechsel (swapDetail) verwerfen
  $detail.innerHTML = detailHTML(e);
  $detail.scrollTop = 0; $detail.classList.remove("is-scrolled");
  $dscrim.hidden = $detail.hidden = false;
  fitTitle(); fitWods(); // messen, darum erst sichtbar
  detailOpen = true;
  layerOpen("detail", () => closeDetail());
  if (!instant && !reduced()) {
    $dscrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    sheetIn($detail);
  }
}
function closeDetail(instant = false) {
  if (!detailOpen) return;
  swapRun++;
  detailOpen = false;
  if (detailMode === "scope" && scopePick) { scopePick = null; const c = scopeCancel; scopeCancel = null; c?.(); } // Rückfrage ohne Wahl geschlossen
  layerClosed("detail");
  if (searchOpen) { resetSearchIndex(); renderSearch(); } // Änderungen (Löschen/Bearbeiten) in der Trefferliste übernehmen
  if (instant !== true && detailReturn?.isConnected) detailReturn.focus({ preventScroll: true });
  const done = () => { if (!detailOpen) $dscrim.hidden = $detail.hidden = true; };
  if (instant === true || reduced()) return done();
  closeLayer($dscrim, $detail, done);
}
$dscrim.addEventListener("click", () => closeDetail());
$detail.addEventListener("scroll", () => $detail.classList.toggle("is-scrolled", $detail.scrollTop > 2), { passive: true }); // langes Workout: Kopf bekommt beim Scrollen einen weichen Schatten
// Einzeltermine, die aus derselben Quelle stammen (z. B. eine Google-Serie, die als lauter Einzeltermine importiert wurde): gleiche Import-Kennung vor "|", sonst gleicher Titel, Kalender, Wochentag, Ort und gleiche Zeit
const icsUid = x => (x.ics || "").split("|")[0];
// Einzeltermine derselben importierten Serie (gleiche Kennung aus der ICS-Datei). Selbst angelegte Termine gehören nie zusammen, auch bei gleichem Titel und gleicher Zeit.
export const sameEntries = x => EXTRA.filter(y => y === x || (!!icsUid(x) && !y.repeat && !y.reminder && icsUid(y) === icsUid(x)));
// Löschen: "all" entfernt den Eintrag/die Serie, "group" alle gleichen Einzeltermine, "one" blendet nur diesen Termin aus, "following" beendet die Serie davor
function deleteEntry(ev, mode, label = T("Gelöscht"), also) {
  const x = ev.extra, i = EXTRA.indexOf(x), before = snap();
  if (i < 0) return;
  also?.(); // z. B. die Erinnerung als Aufgabe behalten (nach dem Snapshot, damit Rückgängig beides zurücknimmt)
  if (mode === "group" && !x.repeat) { const g = new Set(sameEntries(x)); for (let k = EXTRA.length - 1; k >= 0; k--) if (g.has(EXTRA[k])) EXTRA.splice(k, 1); }
  else if (mode === "all" || !x.repeat) EXTRA.splice(i, 1);
  else if (mode === "one") (x.skip = x.skip || []).push(ev.occ);
  else if (ev.occ <= x.date) EXTRA.splice(i, 1); // erster Termin: ganze Serie
  else x.until = isoDay(addDays(parseDay(ev.occ), -1));
  saveExtra();
  closeDetail();
  show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true);
  offerUndo(label, before);
}
// Erinnerung abhaken = sie verschwindet (Serie: nur dieses Vorkommen). Demo-Erinnerungen werden ausgeblendet.
// Entfernen = nur aus dem Kalender nehmen: die Erinnerung bleibt als offene Aufgabe unter "Tasks" erhalten (Gestaltung folgt)
function keepAsTask(ev) {
  const t = TASKS.find(t => t.planned && !t.done && t.title === ev.title);
  if (t) t.planned = false; else TASKS.push({ id: "t" + Date.now(), title: ev.title, done: false, planned: false });
  saveTasks();
}
// Plan: der abgehakte Eintrag blendet aus (und schrumpft leicht), erst dann wird neu gezeichnet; in anderen Ansichten sofort
function planFade(ev, then) {
  const el = !reduced() && $view.querySelector(".gantt") ? [...$view.querySelectorAll(".g-event")].find(x => EVREFS[+x.dataset.ev] === ev) : null;
  if (!el) return then();
  const a = el.animate([{ opacity: getComputedStyle(el).opacity, transform: "scale(1)" }, { opacity: 0, transform: "scale(.85)" }], { duration: 240, easing: "ease-in", fill: "forwards" });
  a.onfinish = then;
  a.oncancel = then;
}
function completeReminder(ev, keep = false) {
  const label = keep ? T("Entfernt") : T("Erledigt");
  if (ev.task) { // Aufgabe im Kalender: Done = erledigt (Serie: nur dieses Vorkommen), Entplanen = Uhrzeit und Datum weg (Serie: Datum bleibt, es trägt die Wiederholung), bleibt in der Liste
    const before = snap(), t = ev.task;
    if (keep) { t.time = undefined; t.planned = false; if (!t.repeat) t.due = undefined; }
    else if (t.repeat) { if (ev.occ <= isoDay(new Date()) || ev.occ === t.due) t.due = nextDue(t, ev.occ); else (t.skip = t.skip || []).push(ev.occ); } // heute/vergangen oder das nächste fällige: nächste Fälligkeit; späteres Vorkommen: nur dieses überspringen
    else t.done = true;
    saveTasks();
    closeDetail();
    return planFade(ev, () => { show(tabs.find(x => x.getAttribute("aria-selected") === "true").dataset.view, 0, true); offerUndo(label, before); });
  }
  if (ev.extra) return deleteEntry(ev, ev.repeat ? "one" : "all", label, keep ? () => keepAsTask(ev) : undefined);
  const before = snap();
  if (keep) keepAsTask(ev);
  HIDE.add(`${ev.title}|${isoDay(ev.day)}|${ev.allDay ? "allday" : ev.start}`); saveHide(); // Ganztägige Platzhalter stehen im Muster mit "allday" als Zeit
  closeDetail();
  planFade(ev, () => { show(tabs.find(t => t.getAttribute("aria-selected") === "true").dataset.view, 0, true); offerUndo(label, before); });
}
$detail.addEventListener("click", e => {
  const t = e.target;
  const alt = t.closest(".tu-alt"); // Kein Kurs zur Uhrzeit: mit einem Klick auf eine Kurszeit des Tages verschieben (Dauer bleibt)
  if (alt && detailEv) {
    const ev = detailEv, [h, m] = alt.dataset.at.split(":").map(Number);
    closeDetail(); // danach ist der Plan mit dem verschobenen Termin zu sehen; bei Serien fragt moveEvent erst, welche Termine
    return moveEvent(ev, ev.day, h * 60 + m);
  }
  const cut = t.closest(".dt-cut"); // endet, wenn der nächste Termin beginnt
  if (cut && detailEv) {
    const ev = detailEv, before = snap();
    closeDetail();
    trimEvent(ev, cut.dataset.cut);
    return offerUndo(T("Endet jetzt um {0}", cut.dataset.cut), before);
  }
  if (groupItems && t.closest(".dt-back")) { detailEv = null; detailMode = "view"; swapDetail(groupHTML(groupItems)); return; }
  const gi = t.closest("[data-gi]");
  if (groupItems && gi && !t.closest("a")) { detailEv = groupItems[+gi.dataset.gi]; detailMode = "view"; swapDetail(detailHTML(detailEv)); return; }
  if (t.closest(".dt-title.can-open")) return toggleTitle();
  const su = t.closest(".su-i");
  if (su && (detailEv?.task || detailEv?.extra)) return tickSub(su);
  const chk = t.closest(".dt-check");
  if (detailEv && chk) { // Haken füllt sich und zeichnet sich, dann verschwindet die Erinnerung
    if (chk.classList.contains("is-done")) return;
    chk.classList.add("is-done");
    const circ = chk.querySelector(".dt-circle"); // gleiche Animation wie beim Abhaken in den Listen: Feder + violetter Ring
    if (!reduced()) {
      circ.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)", offset: .4 }, { transform: "scale(1.08)" }], { duration: 320, easing: "ease-out" });
      circ.animate([{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--seg-active) 50%, transparent)" }, { boxShadow: "0 0 0 10px color-mix(in srgb, var(--seg-active) 0%, transparent)" }], { duration: 480, easing: "ease-out" });
    }
    const ev = detailEv;
    return void setTimeout(() => { if (detailEv === ev) completeReminder(ev); }, reduced() ? 0 : 520);
  }
  if (detailEv?.task && t.closest(".dt-plan")) { const tk = detailEv.task; closeDetail(true); return pickupTask(tk); } // Task ohne Uhrzeit: Chip aufnehmen und im Plan ablegen (dnd.js)
  if (detailEv && t.closest(".dt-remove")) return completeReminder(detailEv, true);
  if (detailEv?.task && t.closest(".dt-edit")) { const tk = detailEv.task; closeDetail(true); return openTaskSheet(tk); }
  if (detailEv?.feed && t.closest(".dt-fdel")) { // Anmeldung aus Teamup: hier nicht löschbar
    const b = t.closest(".dt-fdel");
    if (!reduced()) b.animate([{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "none" }], { duration: 260 });
    return showNote(T("Aus Teamup übernommen. Abmelden geht nur in Teamup."));
  }
  if (detailEv?.feed && t.closest(".dt-fedit")) { // Anmeldung aus Teamup bearbeiten: neuer eigener Termin zur selben Zeit (mit Werten der Vorlage); der Teamup-Eintrag geht in ihm auf und bestätigt ihn
    const ev = detailEv; buildTemplates();
    const title = feedOwnTitle(ev.title) || ev.title, tp = TEMPLATES.find(x => x.title === title) || {};
    closeDetail(true);
    return openSheet(null, { slot: true, feedUid: ev.feedUid, title, calendar: ev.calendar, date: isoDay(ev.day), start: ev.start, end: ev.end, icon: tp.icon || ev.icon || null, notify: tp.notify ?? null, loc: tp.loc || "", link: tp.link || "", showLoc: !!tp.loc, showLink: !!tp.link });
  }
  if (detailEv && !detailEv.extra && !detailEv.task && t.closest(".dt-pdel")) { // Platzhalter: ausblenden
    const ev = detailEv, before = snap();
    HIDE.add(`${ev.title}|${isoDay(ev.day)}|${ev.allDay ? "allday" : ev.start}`); saveHide(); // Ganztägige Platzhalter stehen im Muster mit "allday" als Zeit
    closeDetail();
    show(tabs.find(x => x.getAttribute("aria-selected") === "true").dataset.view, 0, true);
    return offerUndo(T("Gelöscht"), before);
  }
  if (detailEv && !detailEv.extra && !detailEv.task && t.closest(".dt-pedit")) { // Platzhalter: als eigener Eintrag herauslösen, dann bearbeiten
    const ev = detailEv;
    HIDE.add(`${ev.title}|${isoDay(ev.day)}|${ev.allDay ? "allday" : ev.start}`); saveHide(); // Ganztägige Platzhalter stehen im Muster mit "allday" als Zeit
    const x = { title: ev.title, calendar: ev.calendar, status: ev.status, icon: ev.icon, notify: ev.notify, loc: ev.loc, locLink: ev.locLink, link: ev.link, allDay: !!ev.allDay, date: isoDay(ev.day), start: ev.start, end: ev.end };
    EXTRA.push(x); saveExtra();
    closeDetail(true);
    return openSheet(x);
  }
  if (detailMode === "scope") {
    const sc = t.closest("[data-scope]"), pick = scopePick;
    if (sc) { scopePick = scopeCancel = null; closeDetail(true); if (pick) pick(sc.dataset.scope); return; }
    if (t.closest(".dt-scope-cancel")) closeDetail();
    return;
  }
  if (!detailEv || !detailEv.extra) return;
  if (t.closest(".dt-edit")) { const x = detailEv.extra; closeDetail(true); return openSheet(x, null, detailEv.occ); }
  if (t.closest(".dt-del")) {
    if (detailEv.repeat || sameEntries(detailEv.extra).length > 1) { detailMode = "delete"; drawDetail(detailHTML(detailEv)); return; } // Serie oder mehrere gleiche Einzeltermine: erst fragen
    return deleteEntry(detailEv, "all");
  }
  const del = t.closest("[data-del]");
  if (del) return deleteEntry(detailEv, del.dataset.del);
  if (t.closest(".dt-cancel")) { detailMode = "view"; drawDetail(detailHTML(detailEv)); }
});
$detail.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-gi]")) { e.preventDefault(); e.stopPropagation(); e.target.click(); } }); // Zeile der Liste per Tastatur öffnen
let detailDragY = null;
$detail.addEventListener("pointerdown", e => { detailDragY = e.target.closest(".sh-grab") ? e.clientY : null; });
// Ort, Telefonnummer, Link: lange drücken kopiert den Text in die Zwischenablage (kurz tippen öffnet ihn wie bisher).
// Handy (App): Android meldet langes Drücken als contextmenu und bricht die Berührung ab; ohne Bedienung darf der WebView nicht in die Zwischenablage
// schreiben, darum übernimmt das die Hülle (CopyPlugin.java). Browser: Maus halten, kopiert beim Loslassen (dann gilt es als Bedienung).
const COPY = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Copy : null;
let copyHold = null, copyUntil = 0;
const copyText = text => {
  copyUntil = Date.now() + 800; // der folgende Klick öffnet nichts
  const ok = () => showNote(locPhone(text) ? T("Telefonnummer kopiert") : /^https?:/i.test(text) ? T("Link kopiert") : T("Adresse kopiert")), fail = () => showNote(T("Kopieren nicht möglich"));
  if (COPY) return COPY.text({ text }).then(ok, fail);
  const old = () => { const t = Object.assign(document.createElement("textarea"), { value: text }); t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); const r = document.execCommand("copy"); t.remove(); r ? ok() : fail(); };
  navigator.clipboard?.writeText ? navigator.clipboard.writeText(text).then(ok, old) : old();
};
$detail.addEventListener("click", e => { // Desktop: Kopieren-Symbol am Ende der Zeile
  const b = e.target.closest(".dt-copy");
  if (!b) return;
  e.preventDefault(); e.stopImmediatePropagation();
  copyText(b.closest("[data-copy]").dataset.copy);
}, true);
$detail.addEventListener("contextmenu", e => { // langes Drücken (Touch) bzw. Rechtsklick
  const a = e.target.closest("[data-copy]");
  if (!a) return;
  e.preventDefault();
  if (copyHold?.mouse) return; // Maus: kopiert beim Loslassen
  copyText(a.dataset.copy);
});
$detail.addEventListener("pointerdown", e => {
  const a = e.target.closest("[data-copy]");
  if (!a || e.pointerType !== "mouse" || e.button > 0) return;
  const h = copyHold = { a, x: e.clientX, y: e.clientY, held: false, mouse: true };
  h.t = setTimeout(() => { h.held = true; }, 500);
});
const dropHold = e => { const h = copyHold; copyHold = null; if (!h) return; clearTimeout(h.t); if (h.held && e?.type === "pointerup") copyText(h.a.dataset.copy); };
$detail.addEventListener("pointermove", e => { if (copyHold && Math.hypot(e.clientX - copyHold.x, e.clientY - copyHold.y) > 8) dropHold(); });
$detail.addEventListener("pointerup", e => { if (e.pointerType === "mouse") dropHold(e); });
$detail.addEventListener("click", e => { if (Date.now() < copyUntil && e.target.closest("[data-copy]")) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
document.addEventListener("pointerup", e => { if (detailDragY != null && e.clientY - detailDragY > 50) closeDetail(); detailDragY = null; });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeDetail(); });
pullClose($detail, $dscrim, closeDetail);
// Plan per Tab: Termine und Chips sind fokussierbar, Enter/Leertaste öffnet die Details
document.addEventListener("keydown", e => {
  if (!detailOpen && (e.key === "Enter" || e.key === " ") && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.matches?.(".g-event, .g-chip, .a-card, .a-chip, .a-wide, .a-un")) { e.preventDefault(); e.target.click(); }
});
// Tipp auf einen Termin (Gantt, Chips, Listen) öffnet die Details
document.addEventListener("click", e => {
  if (e.target.closest("a[href]")) return; // Link-Chip in einer Karte: nur der Link, keine Details
  const el = e.target.closest("[data-ev]");
  if (Date.now() < suppressClickUntil || sheetOpen || monthOpen || detailOpen) return;
  if (el) return openDetail(EVREFS[Number(el.dataset.ev)]);
  const grp = e.target.closest("[data-group]");
  if (grp) return openGroup(grp.dataset.group.split(",").map(i => EVREFS[+i]).filter(Boolean)); // Sammeltermin im Plan: Liste
  if (e.target.closest(".g-body")) newEntryAt(e.clientX, e.clientY); // leere Stelle im Raster: neuer Eintrag
});

// Neuer Eintrag am angetippten Tag, zur angetippten Uhrzeit (auf 15 Minuten gerundet, Dauer 1 Std.)
function newEntryAt(x, y) {
  const body = $view.querySelector(".g-body");
  if (!body) return;
  const b = body.getBoundingClientRect(), cols = [...body.querySelectorAll(".g-col")];
  let i = cols.findIndex(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right + 2; });
  if (i < 0) i = (x < b.left + b.width / 2) !== RTL ? 0 : cols.length - 1; // RTL: der erste Tag steht rechts
  let m = T_START * 60 + Math.round(((y - b.top) / b.height * SPAN) / SNAP) * SNAP;
  m = Math.max(T_START * 60, Math.min(m, T_END * 60 - SNAP));
  openSheet(null, { slot: true, date: isoDay(gridDay(i)), start: fmtMin(m), end: fmtMin(Math.min(m + 60, 1440)) });
}

// Task im Fenster geöffnet (Enter auf dem Eintrag): ein weiteres Enter hakt ihn ab (nicht, wenn gerade ein Knopf oder Feld den Fokus hat)
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !detailOpen || !detailEv) return;
  if (/^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  const chk = $detail.querySelector(".dt-check");
  if (chk) { e.preventDefault(); chk.click(); }
});