// Selbsttest: läuft nur mit ?test in der Adresse. test/run.ps1 startet ihn in einem leeren Browserprofil und meldet das Ergebnis.
// Prüft die fehleranfällige Logik (Wiederholungen, Wochenanfang, Teamup-Abgleich, Mitternachtsregel, Symbol-Zuordnungen, Kalender) und klickt einmal durch die Oberfläche.
// Am Ende wird der vorherige Speicherstand wiederhergestellt.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import {
  addCalendar,
  calName,
  calOrder,
  CAL_COLORS,
  removeCalendar,
  renameCalendar
} from "cals";
import {
  feedCal,
  adoptFeed,
  addDays,
  buildRepeat,
  EVREFS,
  markup,
  HOLD_MS,
  EXTRA,
  eventLink,
  eventsForWeek,
  isDemoTask,
  isVideoUrl,
  isNight,
  isoDay,
  locKind,
  locPhone,
  mondayOf,
  occurrenceStart,
  pad2,
  parseDay,
  parseRepeat,
  reloadItems,
  restoreSnap,
  undoList,
  saveExtra,
  saveTasks,
  setPattern,
  setTasks,
  snap,
  listWindows,
  taskDurs,
  suggestsList,
  TASKS,
  closeLayers,
  layerCount,
  longPart,
  sameDay
} from "core";
import { doneSubs, nestTask, readNote, subCount, subRows, toggleSub, writeNote } from "subtasks";
import { cutTime, detailOpen, leadText, openDetail, sameEntries, taskEvent } from "detail";
import { wheelHTML } from "wheel";
import { bandsOf, dayHTML, openPlanMonth } from "planmonth";
import { alarmPlan, digestPlan, eventEnd, inLead, keepsAfterEnd, nativeItem, NOTIF_HEX, noticeActs, signedUp, takeActions, tuLate } from "notify";
import { dnd, fingerLift, resizeGrip, nearestCol, moveEvent, moveTask, nightMove } from "dnd";
import { cardHeight, monthTiles } from "desktop";
import { desk } from "dom";
import { helpGroups } from "help";
import { agendaDay, agSuggestions, nestParents, tp } from "agenda";
import { freeSlots } from "panels";
import { icalEntries, noEmoji, parseIcal } from "ical";
import { openIcs, previewRows, takeBackup, takeTasks } from "icsin";
import { faNameOf, iconFor, iconHTML, loadAllIcons, loadIconRules, saveIconRules, searchIcons, titleIcon, wordIcon } from "icons";
import { mustVerify, applyWritten, mergeItems, orderKeys, planKv, resetForAccount } from "db";
import { closeSettings, DESIGNS, openSettings, settingsOpen } from "settings";
import { openTaskSheet, blankFor, bdayNotify, dirty, draft, fmtLead, openSheet, reduced, sheetOpen, shortAddr, takeShownTime, voiceCommand } from "sheet";
import { hideCoveredHours, clockTick, goTo, planTemplate, show, showList, trayTasks } from "shell";
import { clusterCount, clusterShort, ganttColHTML, hyphenSplits, labelSteps, layoutDay, monthCol, planHours, planMonth, setWeekOffset, T_START, twoLines, weekHeadsHTML, weekOffset } from "views";
import { clearDeleted, deletedIds, ensureIds, getSetting, merge3, readStore, reloadStore, saveLocal, setSetting, trackIds } from "store";
import { applyTaskAction, byOrder, bySuggest, listHidden, nextDue, onlyRolled, placeTask, refreshTasks, rolloverTasks, TASK_LISTS, tasksHTML } from "tasks";
import { taskDragging } from "task-gestures";
import { toggleWidgetButton, widgetButtons, widgetData, widgetRows, widgetTasks } from "widget";
import { buildSearchIndex, searchHit, searchRefs } from "search";
import { fixNames, guessVoice, mergeVoice, parseVoice, phonetic, speakPerson, voiceLang, withPerson } from "voice";
import { CORPUS } from "voice-corpus";
import { dictateText, endDictation, startDictation } from "dictate";
import { kept, serviceOn, serviceRivals, setService } from "services";
import { atQuery, contactOf, whoKind, whoOf } from "contacts";
import { addSub, cleanUrl, editUrl, loadSubs, provider, removeSub, storeIcal, subEntries, subInfo, subList, subName } from "abo";
import { csvOut, icsOut, readCsv, readJson } from "transfer";
import { bookJob } from "background";
import { unbook, book, bookLogin, bookSignIn, bookSignOut, bookState, decide, parseSession } from "tubook";
import { makeQuota, period } from "quota";
import { classKind, FEED, feedUrl, loadClasses, parseIcs, patchFeed, setClassesDay, setFeed, teamupAppUrl } from "teamup";
import { fitWods, forSex, hasClass, joinSlot, noClass, tuSlot } from "wod";
import { checkForm } from "authform";
import { needsGate } from "gate";
import { linkError, openHref, VIEWS_MAIL } from "mailpage";
import { appTarget } from "applinks";
import { offerUndo } from "undo";
import { enoughKnown, sexOf, sexReady, lastTime, parsePast, parseResultPage, withPast, workoutId, findBtwb, heroNote, lbsKg, parseBtwbPage, parseResult, parseWod, rankList, wodHead, wodKind, wodLine } from "btwb";
import { T, dirX, EN, HE, LOCALE } from "i18n";
import { holidaysOn } from "holidays";

const results = [];
const check = (name, ok, info = "") => results.push({ name, ok: !!ok, info });
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `erwartet ${JSON.stringify(want)}, war ${JSON.stringify(got)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const click = sel => { const el = document.querySelector(sel); if (!el) throw new Error("nicht gefunden: " + sel); el.click(); };
const withSetting = (key, val, fn) => { const had = getSetting(key, undefined); setSetting(key, val); try { return fn(); } finally { setSetting(key, had); } };


// Testdaten: die frühere Platzhalter-Woche und die früheren Beispiel-Aufgaben. Die App selbst startet leer; der Selbsttest lädt diese Daten (seedTestData), damit Wochenmuster, Teamup-Abgleich und Listen prüfbar bleiben.
const TEST_PATTERN = [
  [["08:00", "16:00", "Büro", "Arbeit"], ["09:00", "09:30", "Redaktionskonferenz", "Arbeit"], ["09:30", "10:00", "Call: Projekt", "Arbeit"],
    ["16:45", "17:45", "Crossfit", "Sport"], ["16:45", "17:45", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"]],
  [["08:00", "16:00", "Büro", "Arbeit"], ["09:00", "09:30", "Redaktionskonferenz", "Arbeit"], ["11:45", "12:15", "Call: Teammeeting", "Arbeit"], ["13:30", "14:00", "Call: 1&1", "Arbeit"], ["15:00", "15:30", "Coding Lab", "Arbeit"],
    ["18:00", "19:00", "Crossfit", "Sport"], ["18:00", "19:00", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"],
    ["19:15", "20:15", "Endurance", "Sport"], ["19:15", "20:15", "Endurance WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"]],
  [["08:00", "16:00", "Büro", "Arbeit"], ["09:00", "09:30", "Redaktionskonferenz", "Arbeit"],
    ["16:45", "17:45", "Crossfit", "Sport"], ["16:45", "17:45", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"], ["19:30", "24:00", "Besuch", "Privat"]],
  [["00:00", "07:00", "Besuch", "Privat"], ["12:00", "13:00", "Crossfit", "Sport"], ["12:00", "13:00", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"], ["14:30", "15:30", "Freunde treffen", "Privat"], ["16:00", "17:30", "Joggen", "Sport"]],
  [["08:15", "14:15", "Tischlern", "Privat"], ["13:00", "15:00", "Joggen", "Sport"],
    ["16:45", "17:45", "Crossfit", "Sport"], ["16:45", "17:45", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"],
    ["18:00", "19:00", "Endurance", "Sport"], ["18:00", "19:00", "Endurance WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"], ["allday", "", "Geburtstag Anna", "Geburtstage"]],
  [["09:00", "10:00", "Einkaufen", "Privat"], ["19:00", "21:30", "Kino", "Privat", undefined, undefined, "Kinostr. 1"], ["21:30", "24:00", "Besuch", "Privat"]],
  [["00:00", "09:00", "Besuch", "Privat"], ["11:30", "12:30", "Crossfit", "Sport"], ["11:30", "12:30", "WOD", "Sport", undefined, undefined, "Hauptfläche (CrossFit)"],
    ["12:45", "13:30", "Yoga", "Sport"], ["12:45", "13:30", "Yoga", "Sport", undefined, undefined, "Keller"], ["16:00", "18:00", "Meal Prep", "Privat"]],
];
const DUMMY_TASKS = [
  ["Lack", "Alltag", 0, 0, { time: "07:00", repeat: "daily", inCal: false }], ["Lack", "Alltag", 0, 0, { time: "13:00", repeat: "daily", inCal: false }], ["Lack", "Alltag", 0, 0, { time: "21:00", repeat: "daily", inCal: false }],
  ["Schlüssel", "Alltag", 1, 0, { time: "07:00" }], ["Friseur", "Alltag", 1, 0, { time: "08:45" }], ["Auftauen", "Alltag", 3, 0, { time: "07:00" }], ["Mama anrufen", "Alltag"],
  ["Mail beantworten", "Arbeit", 0, 0, { time: "10:00" }], ["Essen planen?", "Arbeit", 0, 0, { time: "11:00" }], ["An Werkzeug erinnern", "Arbeit", 3, 0, { time: "18:30" }],
  ["Backup machen", "Arbeit"], ["Vertrag unterschreiben", "Arbeit", null, 1],
  ["Shake", "Sport", 0, 0, { time: "17:45" }], ["Shake", "Sport", 1, 0, { time: "20:15" }], ["Shake", "Sport", 2, 0, { time: "17:45" }], ["Shake", "Sport", 3, 0, { time: "13:00" }],
  ["Shake", "Sport", 4, 0, { time: "19:00" }], ["Shake", "Sport", 6, 0, { time: "13:30" }], ["Fahrrad reparieren", "Sport"],
  ["Rechnung bezahlen", "Finanzen", 4, 1], ["Steuererklärung", "Finanzen", null, 1], ["Versicherung kündigen", "Finanzen"],
  ["Adventskalender kaufen", "Shopping", 3, 0, { time: "09:30" }], ["Laufschuhe kaufen", "Shopping"], ["Blumenerde kaufen", "Shopping"], ["Zahnpasta kaufen", "Shopping"],
  ["Gutschein", "Geschenke", 6, 0, { time: "08:00" }], ["Mitbringsel", "Geschenke", 6, 0, { time: "14:30" }], ["Geschenk für Kim", "Geschenke", null, 1], ["Geburtstagskarte für Anna", "Geschenke", 4],
];
function seedTestData() {
  setSetting("svc-teamup", true); // Integration gewählt: der Abgleich wird unten geprüft
  setPattern(TEST_PATTERN);
  const mon = mondayOf(new Date());
  setTasks(DUMMY_TASKS.map(([title, list, day, important, extra], k) =>
    ({ id: "d" + k, title, done: false, planned: !!extra?.time, list, important: !!important, due: day == null ? undefined : isoDay(addDays(mon, day)), ...extra })));
  [["Steuerunterlagen sortieren", "Finanzen", 9], ["Keller aufräumen", "Alltag", 6], ["Arzttermin vereinbaren", "Alltag", 4], ["Lauf-Playlist erstellen", "Sport", 3]]
    .forEach(([title, list, carried], k) => TASKS.push({ id: "s" + k, title, done: false, planned: false, list, due: isoDay(new Date()), carried }));
}
const J0 = o => JSON.stringify(o), reloadStoreT = k => reloadStore(k);
function unitTests() {
  { // Notiz eines Tasks: Subtasks, Links, Orte, Telefonnummern (subtasks.js)
    const R = n => { const r = readNote(n); return [r.text, r.subs.map(x => x.t).join("|"), r.refs.map(x => `${x.kind}:${x.v}${x.of ? " < " + x.of : ""}`).join("|")].join(" // "); };
    eq("Notiz: Subtasks aus Strichen und Nummern, lose Zeilen bleiben Text", ["Für Samstag\n- A\n- B", "1. Eins\n2) Zwei", "Milch\nBrot", "Milch - Brot - Eier", "Nur ein Satz", "Bus 9:30 - 10:15", ""].map(R),
      ["Für Samstag // A|B // ", " // Eins|Zwei // ", "Milch\nBrot //  // ", " // Milch|Brot|Eier // ", "Nur ein Satz //  // ", "Bus 9:30 - 10:15 //  // ", " //  // "]);
    eq("Notiz: Links, Orte, Nummern", ["- Kuchen abholen, Kastanienallee 12, 10435 Berlin", "Rezept drucken\nchefkoch.de/x", "Treffen in der Berliner Straße 5a, Köln", "Ort: Café Luzia", "Paket zur Hauptstr. 3 bringen", "https://maps.app.goo.gl/abc", "Papa anrufen +49 211 123456", "Tel. 12345", "Hauptstraße 5, 01069 Dresden, 030 23125014", "meet at 12 Main Street, London", "רחוב הרצל 5, תל אביב"].map(R),
      [" // Kuchen abholen // place:Kastanienallee 12, 10435 Berlin < Kuchen abholen", "Rezept drucken //  // link:chefkoch.de/x", "Treffen //  // place:Berliner Straße 5a, Köln", " //  // place:Café Luzia", "Paket zur Hauptstr. 3 bringen //  // place:Hauptstr. 3", " //  // place:https://maps.app.goo.gl/abc", "Papa anrufen //  // phone:+49 211 123456", " //  // phone:12345", " //  // place:Hauptstraße 5, 01069 Dresden|phone:030 23125014", "meet //  // place:12 Main Street, London", " //  // place:רחוב הרצל 5, תל אביב"]);
    eq("Notiz: Datum, Uhrzeit, IBAN, Mail sind nichts davon", ["Termin 02.01.2027", "02-01-2027", "IBAN DE02 1203 0000 0000 2020 51", "Um 09:30 Uhr, 0,5 l", "Bestellung 4711000", "Mail an a@b.de z.B. morgen"].map(n => readNote(n).refs.length), [0, 0, 0, 0, 0, 0]);
    eq("Notiz: Doppeltes nur einmal, Verschiedenes bleibt", ["- Anrufen 030 23125014\n- Fragen +49 30 23125014", "https://www.chefkoch.de/a/\nchefkoch.de/a\nchefkoch.de/b", "- Holen, Hauptstr. 3\n- Bringen, Hauptstraße 3, 10435 Berlin\n- Essen, Hauptstraße 31"].map(n => readNote(n).refs.map(x => x.v + (x.of ? " < " + x.of : ""))),
      [["030 23125014 < Anrufen, Fragen"], ["https://www.chefkoch.de/a/", "chefkoch.de/b"], ["Hauptstraße 3, 10435 Berlin < Holen, Bringen", "Hauptstraße 31 < Essen"]]);
    eq("Markup: fett, kursiv, durchgestrichen, Überschrift, verschachtelt", ["a **b c** d", "*x* und _y_", "~~weg~~", "# Titel\nText", "**a *b* c**", "<b>**x**</b>"].map(s => markup(s)),
      ["a <strong>b c</strong> d", "<em>x</em> und <em>y</em>", "<s>weg</s>", '<strong class="md-h">Titel</strong>\nText', "<strong>a <em>b</em> c</strong>", "&lt;b&gt;<strong>x</strong>&lt;/b&gt;"]);
    eq("Markup: Rechnungen, Namen mit Unterstrich, einzelne Zeichen und Adressen bleiben", ["5*3*2", "2 * 3 * 4", "mein_datei_name", "** offen", "#5 holen", "a **b", "https://x.de/_a_/*b*"].map(s => markup(s)), ["5*3*2", "2 * 3 * 4", "mein_datei_name", "** offen", "#5 holen", "a **b", "https://x.de/_a_/*b*"]);
    eq("Markup: im Notizfeld bleibt jedes Zeichen stehen", ["# A\n**b *c*** ~~d~~ x.de _e_"].map(s => { const d = document.createElement("div"); d.innerHTML = markup(s, undefined, true); return d.textContent; }), ["# A\n**b *c*** ~~d~~ x.de _e_"]);
    eq("Markup: Zeile mit ** ist kein Subtask, mit * davor schon", ["**Wichtig** heute\n*leise*\n* Milch\n*Brot\n- **Eier** kaufen"].flatMap(n => [readNote(n).text, ...readNote(n).subs.map(x => x.t)]), ["**Wichtig** heute\n*leise*", "Milch", "Brot", "**Eier** kaufen"]);
    eq("Markup: um Nummern, Links und Orte herum", ["**Anrufen 030 23125014**", "**030 23125014**", "**https://x.de/a**", "**Ort: Café Luzia**", "Karte **chefkoch.de/x**"].map(n => { const r = readNote(n); return r.text + "|" + r.refs.map(x => x.v); }), ["**Anrufen**|030 23125014", "|030 23125014", "|https://x.de/a", "|Café Luzia", "Karte|chefkoch.de/x"]);
    const t = { note: "Text\n- A\n- B 030 23125014\n- A" };
    toggleSub(t, "A"); toggleSub(t, "B"); const c1 = subCount(t);
    writeNote(t, "Text", [{ raw: "B2 030 23125014", done: true }, { raw: "  " }, { raw: "A", done: false }, { raw: "A", done: true }]);
    eq("Subtasks: Haken, gleiche Texte einzeln, umbenannt bleibt erledigt", [c1, t.note, t.subs.done, subCount(t)], [[2, 3], "Text\n- B2 030 23125014\n- A\n- A", ["B2", "A\n2"], [2, 3]]);
    const again = (note, rest) => { const x = { note }; writeNote(x, rest, subRows(x)); return x.note; };
    eq("Subtasks: neue Zeilen mit Strich im Notizfeld werden weitere Subtasks, lose bleiben Notiz", [again("- A\n- B", "- C\nD"), again("Text\n- A", "Text\nC\nD"), again("Text\n- A", "Neuer Text"), again("- A", "nur Text"), again("- A", "- C"), again("- A", "Text\nhttps://x.de/a"), again("Text\n- A", "Neu\nC")],
      ["D\n- A\n- B\n- C", "Text\nC\nD\n- A", "Neuer Text\n- A", "nur Text\n- A", "- A\n- C", "Text\nhttps://x.de/a\n- A", "Neu\nC\n- A"]);
    eq("Subtasks: lose Zeilen über den Strichen bleiben Notiz", [readNote("C\nD\n- A").text, readNote("C\nD\n- A").subs.map(x => x.t)], ["C\nD", ["A"]]);
    writeNote(t, "", []); eq("Subtasks: alle gelöscht", [t.note, t.subs, subCount(t)], [undefined, undefined, null]);
    const s = { note: "- A\n- B", repeat: "daily", due: "2026-12-26" }; toggleSub(s, "A", "2026-12-26"); const d0 = [...doneSubs(s, "2026-12-26")]; s.due = "2026-12-27";
    eq("Subtasks: Serie beginnt beim nächsten Mal neu", [d0, [...doneSubs(s)], subCount(s)], [["A"], [], [0, 2]]);
  }
  { // Spracheingabe: Satz in Felder zerlegen (voice.js), heute = Mi 23.12.2026
    const today = new Date(2026, 11, 23), P = (t, lang = "de", o = {}) => parseVoice(t, { today, lang, ...o });
    const a = P("Jeden Donnerstag um 15 Uhr Zahnarzt bei Doktor Weber, Hauptstraße 12, 10115 Berlin Link weber-zahnarzt.de eine Stunde vorher erinnern");
    eq("Sprache: Termin der Skizze", [a.kind, a.f], ["event", { link: "https://weber-zahnarzt.de", notify: 60, rep: "weekly", date: "2026-12-24", start: "15:00", loc: "Doktor Weber, Hauptstraße 12, 10115 Berlin", title: "Zahnarzt" }]);
    eq("Sprache: Pillen decken den ganzen Text ab", a.segs.map(x => x.t).join(""), "Jeden Donnerstag um 15 Uhr Zahnarzt bei Doktor Weber, Hauptstraße 12, 10115 Berlin Link weber-zahnarzt.de eine Stunde vorher erinnern");
    { const r = parseVoice("Reminder Wäsche aufhängen morgen"), z = P("Zahnarzt morgen keine Erinnerung").f, e = parseVoice("Meeting tomorrow at 3 pm no notification", { lang: "en" }).f;
      eq("Sprache: „Reminder“ = Task, „keine Benachrichtigung“", [r.kind, r.f.title, z.title, z.notify, e.title, e.notify], ["task", "Wäsche aufhängen", "Zahnarzt", "none", "Meeting", "none"]);
      eq("Sprache: Hörfehler bei Namen (Odet → Oded)", fixNames("Treffen mit Odet und gut", ["Oded", "Gut"]), "Treffen mit Oded und gut"); }
    { const N = ["Oded", "Meal Prep", "Endurance", "Tim"], Q = t => parseVoice(fixNames(t, N));
      const r = [Q("Task morgen um 18 Uhr einkaufen gehen bewerfen verwerfen"), Q("Eintrag um 18 Uhr morgen odit odet odet Korrektur odet der Titel ist odet"), Q("Eintrag Mail prep morgen Titel ist malep Titel ist meal prep"),
        Q("Eintrag morgen 18 Uhr Mail prep nicht Mail prep meal prep"), Q("Task morgen einkaufen gehen 18 Uhr und als Notiz Petersilie kaufen als Icon ein Elefant"),
        Q("erinnere mich morgen einkaufen zu gehen unter Notiz schreibe mir auf Zitronen als Icon Hund die Notiz ist Zitronen kaufen"), Q("Eintrag in Durance um 18 Uhr morgen")];
      eq("Sprache: Protokoll 24.12. (Befehl verhört, Titel ist, nicht-Wiederholung, als Notiz/Icon, Namen nach Klang)", r.map(x => [x.cmd || "", x.f.title, x.f.note || "", x.f.icon || ""].join("|")),
        ["drop|Einkaufen gehen||", "|Oded||", "|Meal prep||", "|Meal prep||", "|Einkaufen gehen|Petersilie kaufen|Elefant", "|Einkaufen gehen|Zitronen kaufen|Hund", "|Endurance||"]);
      { const K = ["Tatjana Lerchbaumer", "Anna Lindner", "Anna Vogt", "Jan Weber", "Auto Müller", "Mama", "Klaus Mai"], S = t => { const f = speakPerson(t, K, x => parseVoice(x, { lang: "de" })).f, w = f.who; return w ? withPerson(f, w, w.q).title : f.maybe ? f.maybe.q + "?" + f.maybe.l.join("/") : "-"; };
        eq("Sprache: Person mit Wort (anrufen …)", ["Tatjana anrufen", "Morgen um 10 Uhr Tatjana Lerchbaumer anrufen", "Ruf Mama an", "Brief schreiben an Klaus Mai"].map(S), ["Tatjana Lerchbaumer anrufen", "Tatjana Lerchbaumer anrufen", "Ruf Mama an", "Brief schreiben an Klaus Mai"]);
        eq("Sprache: „at“ verknüpft und berichtigt", ["at Tatjana anrufen", "Add Tatiana anrufen", "ät Tatiana Lirchbaumer anrufen", "@tatjana anrufen", "Essen mit at Tatjana Lerch Baumer morgen um 12 Uhr"].map(S), ["Tatjana Lerchbaumer anrufen", "Tatjana Lerchbaumer anrufen", "Tatjana Lerchbaumer anrufen", "Tatjana Lerchbaumer anrufen", "Essen mit Tatjana Lerchbaumer"]);
        eq("Sprache: ganzer Name falsch verstanden", S("Abendessen mit Tatiana Lirchbaumer am Freitag um 19 Uhr"), "Abendessen mit Tatjana Lerchbaumer");
        eq("Sprache: mehrere oder ähnliche Namen nur als Vorschlag", ["Anna anrufen", "Tatiana anrufen", "Praxis Weber anrufen"].map(S), ["Anna?Anna Lindner/Anna Vogt", "Tatiana?Tatjana Lerchbaumer", "Weber?Jan Weber"]);
        eq("Sprache: keine Person, wo keine gemeint ist", ["Milch kaufen", "Auto zur Inspektion am Dienstag", "Abendessen mit Anna am Freitag", "Bank anrufen", "Hat Tatjana Zeit"].map(S), ["-", "-", "-", "-", "-"]);
        eq("Sprache: „bei“ einer Person ist kein Ort", S("Besuch bei Tatjana morgen um 15 Uhr"), "Besuch bei Tatjana Lerchbaumer"); }
      eq("Sprache: Klang-Code", ["Odet", "Odit", "Oded"].map(phonetic), ["022", "022", "022"]); }
    { const E = t => parseVoice(t, { lang: "en" }), a = E("shopping Reminder at 12 a clock correction the titless shopping delete"), b = E("i want to go shopping tomorrow at 12 Creator Reminder delete"), c = E("cooking tomorrow at 12 delete löschen verwerfen");
      eq("Sprache: Englisch in deutscher App (a clock, titless, creator reminder, Befehl in jeder Sprache)", [a.cmd, a.kind, a.f.title, a.f.start, b.kind, b.f.title, c.cmd, c.f.title], ["drop", "task", "Shopping", "12:00", "task", "Shopping", "drop", "Cooking"]); }
    { const N = (t, l) => { const r = P(t, l); return [r.kind, r.f.title, r.f.note].join(" / "); };
      eq("Sprache: Subtasks", ["Task Geburtstag vorbereiten Subtask kuchen abholen und dann Unteraufgabe Deko kaufen Icon Torte", "Einkaufen Notiz für Samstag Untertask Milch noch ein Sub Task Brot", "Einkaufen Notiz Milch Enter Brot Enter Eier", "Einkaufen Enter Milch neue Zeile Brot", "Umzug mit den Unteraufgaben Kartons packen, Schlüssel abgeben und Strom ummelden", "Umzug Subtask eins Kartons Subtask zwei Schlüssel", "Umzug Subtask Kartons nein Kisten", "Umzug Subtask Kartons Subtask Strom nein Subtask Gas"].map(t => N(t)),
        ["task / Geburtstag vorbereiten / - Kuchen abholen\n- Deko kaufen", "task / Einkaufen / für Samstag\n- Milch\n- Brot", "task / Einkaufen / - Milch\n- Brot\n- Eier", "task / Einkaufen / - Milch\n- Brot", "task / Umzug / - Kartons packen\n- Schlüssel abgeben\n- Strom ummelden", "task / Umzug / - Kartons\n- Schlüssel", "task / Umzug / - Kisten", "task / Umzug / - Kartons\n- Gas"]);
      eq("Sprache: Subtasks englisch, hebräisch; „enter the“ bleibt Text", [N("Plan party subtask buy cake next subtask call Tom", "en"), N("Shopping note milk new line bread", "en"), N("Call bank note enter the code", "en"), N("Task with the title subtask", "en"), N("קניות תת משימה חלב תת משימה לחם", "he")],
        ["task / Plan party / - Buy cake\n- Call Tom", "task / Shopping / - Milk\n- Bread", "task / Call bank / enter the code", "task / Subtask / ", "task / קניות / - חלב\n- לחם"]);
      let m = null; ["Umzug Subtask Kartons", "Subtask Strom", "morgen", "Subtask Gas"].forEach(t => { m = mergeVoice(m, P(t)); });
      eq("Sprache: Subtasks beim Nachsprechen kommen dazu", [m.f.title, m.f.note, m.f.date], ["Umzug", "- Kartons\n- Strom\n- Gas", "2026-12-24"]); }
    { const a = P("Bücher zurückbringen morgen Notiz die drei vom Regal oben Icon Bücher").f, b = P("Task lesen Notiz Kapitel drei und dann Icon Buch").f;
      eq("Sprache: Notiz endet vor „Icon …“", [a.note, a.icon, b.note], ["die drei vom Regal oben", "Bücher", "Kapitel drei"]); }
    { const k = P("kinotermin morgen 18 Uhr drei Stunden Dauer erinnere mich eine Stunde vorher dran").f, l = P("Kinotermin morgen 18 Uhr 15 Stunden Dauer").f;
      eq("Sprache: „N Stunden Dauer“, „Kinotermin“ → Kino", [k.title, k.dur, k.start, k.notify, l.title, l.dur], ["Kino", 180, "18:00", 60, "Kino", 900]); }
    eq("Sprache: Korrektur eines verhörten Namens", [P("Juante Treffen morgen Korrektur Juan Treffen").f.title, P("Juante-Treffen Korrektur Juan-Treffen").f.title], ["Juan Treffen", "Juan-Treffen"]);
    { const z = P("zahnarzttermin bei Frau feste morgen um 10 Uhr bis 11 Uhr 15 Minuten vor erinnern ich sagte der Kalender ist Arbeit informieren", "de", { cals: [["Arbeit", "Arbeit"], ["Privat", "Privat"]] }).f;
      eq("Sprache: „15 Minuten vor erinnern“, „der Kalender ist …“ als Korrektur", [z.title, z.notify, z.dur, z.cal, z.loc], ["Zahnarzt", 15, undefined, "Arbeit", "Frau Feste"]); }
    eq("Sprache: Befehle speichern/verwerfen am Ende", ["Zahnarzt morgen um 10 Uhr okay speichern", "Zahnarzt morgen lösch das", "speichern", "Fotos sichern", "Müll wegwerfen", "Meeting tomorrow at 3 save it"].map((t, i) => { const r = P(t, i === 5 ? "en" : "de"); return [r.cmd || null, r.f.title || null]; }),
      [["save", "Zahnarzt"], ["drop", "Zahnarzt"], ["save", null], [null, "Fotos sichern"], [null, "Müll wegwerfen"], ["save", "Meeting"]]);
    eq("Sprache: „bei“ am Ende ist kein Titel (Zwischenstand)", [P("morgen um 10 Uhr bei").f.title, P("Zahnarzt bei").f.title], [undefined, "Zahnarzt"]);
    eq("Sprache: „17 Uhr und 30 Minuten“ ist eine Uhrzeit", [P("Kochen morgen um 17 Uhr und 30 Minuten").f.start, P("die Anfangszeit ist 17 Uhr und 14 Minuten").f.start, P("17 Uhr 15 Minuten").f.dur], ["17:30", "17:14", undefined]);
    eq("Sprache: gesprochene Sprache erkennen", [voiceLang("Meeting with Tom tomorrow at 3 pm", "de"), voiceLang("Morgen um 15 Uhr Zahnarzt", "en"), voiceLang("פגישה מחר", "de"), voiceLang("Zahnarzt", "de"), voiceLang("Dentist", "he")], ["en", "de", "he", "de", "en"]);
    const b = P("Erinnere mich jeden Freitag Milch und Brot zu kaufen wichtig mit Icon Brot nur im Kalender Notiz: Hafermilch nehmen");
    eq("Sprache: Task der Skizze", [b.kind, b.f], ["task", { note: "Hafermilch nehmen", rep: "weekly", date: "2026-12-25", imp: true, show: "cal", icon: "Brot", type: "task", title: "Milch und Brot kaufen" }]);
    eq("Sprache: Titel als eine Pille, Füllwort „zu“ blass", b.segs.filter(x => x.g === "title" || x.t === "zu").map(x => [x.g, x.t]), [["title", "Milch und Brot"], ["kind", "zu"], ["title", "kaufen"]]);
    eq("Sprache: Zeiten und Tage", [
      P("Morgen um halb drei Friseur").f, P("Meeting von 10 bis 11:30 Uhr am Montag").f, P("Training morgen früh um 7 für 90 Minuten").f,
      P("heute Abend um 8 Kino").f, P("jeden Montag und Mittwoch um 18 Uhr Yoga").f, P("am 24. Dezember um 18 Uhr Bescherung").f, P("Arzt in 3 Tagen um 9").f,
    ], [
      { date: "2026-12-24", start: "14:30", title: "Friseur" }, { date: "2026-12-28", start: "10:00", end: "11:30", title: "Meeting" }, { date: "2026-12-24", start: "07:00", dur: 90, title: "Training" },
      { date: "2026-12-23", start: "20:00", title: "Kino" }, { rep: "1w:13", date: "2026-12-28", start: "18:00", title: "Yoga" }, { date: "2026-12-24", start: "18:00", title: "Bescherung" }, { date: "2026-12-26", start: "09:00", title: "Arzt" },
    ]);
    eq("Sprache: „um 10 Uhr 15 Minuten vorher“ (Satz vom Handy)", P("Zahnarzttermin bei Frau Hesse am kommenden Freitag um 10 Uhr 15 Minuten vorher bitte erinnern").f, { notify: 15, date: "2026-12-25", start: "10:00", loc: "Frau Hesse", title: "Zahnarzt" });
    eq("Sprache: „keine Wiederholung“, „von 10 bis 12“, „informieren“ (Satz vom Handy)", P("Zahnarzttermin bei Frau Höste am kommenden Freitag, keine Wiederholung um 10 bis 12 Uhr, 5 Minuten vorher bitte informieren").f, { notify: 5, rep: "none", date: "2026-12-25", start: "10:00", end: "12:00", loc: "Frau Höste", title: "Zahnarzt" });
    eq("Sprache: Füllformulierungen nicht im Titel", [P("Wie ich sagte, ähm, Zahnarzt morgen um 9, trag ein").f.title, P("As I said, dentist tomorrow at 9", "en").f.title], ["Zahnarzt", "Dentist"]);
    eq("Sprache: „am kommenden Tag“ = morgen", [P("Friseur am kommenden Tag um 11").f, P("Haircut the next day at 11 am", "en").f], [{ date: "2026-12-24", start: "11:00", title: "Friseur" }, { date: "2026-12-24", start: "11:00", title: "Haircut" }]);
    eq("Sprache: Dauer „eine halbe Stunde“, „anderthalb Stunden“", [P("Meeting um 15 Uhr dauert eine halbe Stunde").f, P("Zahnarzt um 15 Uhr dauert anderthalb Stunden").f], [{ start: "15:00", dur: 30, title: "Meeting" }, { start: "15:00", dur: 90, title: "Zahnarzt" }]);
    eq("Sprache: Korrekturen (ich sagte, nicht … sondern, statt, nein, I meant)", [
      P("Zahnarzttermin bei Frau Müller in der boxdorfstraße 2 Kalender Sport am kommenden Freitag von 9 Uhr bis 14 Uhr ich sagte burgsdorfstraße ich sagte ein Zahnarzttermin in der burgsdorfstraße 2", "de", { cals: [["Sport", "Sport"]] }).f,
      P("Friseur morgen nicht um 9 sondern um 10 Uhr").f.start, P("Friseur morgen um 10 statt um 9").f.start, P("Friseur morgen statt um 9 um 10").f.start,
      P("Meeting am Freitag nein am Donnerstag um 14 Uhr").f.date, P("Call tomorrow at 9 no wait at 10", "en").f.start,
      mergeVoice(P("Zahnarzt bei Frau Müller in der Boxdorfstraße 2 morgen um 9"), P("ich meinte Burgsdorfstraße")).f.loc, P("Besser schlafen lernen").f.title],
      [{ date: "2026-12-25", start: "09:00", end: "14:00", cal: "Sport", loc: "Frau Müller in der burgsdorfstraße 2", title: "Zahnarzt" }, "10:00", "10:00", "10:00", "2026-12-24", "10:00", "Frau Müller in der Burgsdorfstraße 2", "Besser schlafen lernen"]);
    eq("Sprache: Icon in ganzen Sätzen, Füllwörter vor der Korrektur", (() => { const a = P("Zahnarzt um 7 Uhr Icon ist ein Doktor"), b = mergeVoice(a, P("ich sage dir das Icon soll ein Doktor sein")), c = mergeVoice(b, P("okay ich sagte das Icon soll ein Elefant sein")); return [a.f.icon, b.f.title, c.f.icon, c.f.title, P("call at 9 icon should be a dog", "en").f.icon]; })(), ["Doktor", "Zahnarzt", "Elefant", "Zahnarzt", "dog"]);
    eq("Sprache: Termin statt Task ausdrücklich, Dauer danach, Titel ausdrücklich, verhörtes Icon", (() => { let r = null; ["am einen Termin dass ich morgen einkaufen gehen will es wird eine halbe Stunde dauern erinnere mich 15 Minuten vorher dran es ist kein Tag sondern einen Termin und er beginnt um 16 Uhr", "der Titel ist einkaufen", "einkaufen", "Heike soll ein Einkaufswagen sein"].forEach(x => { r = mergeVoice(r, P(x)); }); return [r.kind, r.f.title, r.f.start, r.f.dur, r.f.notify, r.f.icon, P("Mach einen Task daraus, kein Termin").kind]; })(), ["event", "Einkaufen", "16:00", 30, 15, "Einkaufswagen", "task"]);
    { // Prüfliste (voice-corpus.js): Anteil der Sätze, die ganz richtig erkannt werden; darf nicht sinken
      const cals = ["Privat", "Arbeit", "Sport", "Reisen", "Seminare", "Geburtstage"].map(c => [c, c]), lists = TASK_LISTS.map(l => [l, l]);
      const bad = CORPUS.filter(([t, want, o = {}]) => { const r = P(t, o.lang || "de", { cals, lists }), got = { ...r.f, kind: r.kind }; return Object.keys(want).some(k => JSON.stringify(got[k]) !== JSON.stringify(want[k])); });
      const from = CORPUS.findIndex(([t]) => t === "Einkaufen Milch, Brot und Eier"), lists0 = CORPUS.slice(from).filter(([t, want, o = {}]) => { const r = P(t, o.lang || "de", { cals, lists }); return r.f.note !== want.note || r.f.title !== want.title || r.kind !== want.kind || r.segs.map(x => x.t).join("") !== t; });
      eq("Sprache: Subtasks ohne das Wort „Subtask“ (alle Sätze am Ende der Prüfliste)", lists0.map(x => x[0]), []);
      const rate = 1 - bad.length / CORPUS.length;
      check(`Sprache: Prüfliste ${Math.round(rate * 100)} % von ${CORPUS.length} Sätzen`, rate >= .9, bad.slice(0, 5).map(x => x[0]).join(" | "));
    }
    { // Protokoll vom Handy, ausgewertet am 25.12.2026
      const o = { cals: [["Arbeit", "Arbeit"], ["Sport", "Sport"]], lists: [["Coding", "Coding"], ["Sport", "Sport"]] }, V = (t, lang = "de") => P(fixNames(t, ["Kochen", "Arbeit", "Oded"]), lang, o);
      const I = [["Erstelle eine Erinnerung mit dem Titel morgen einkaufen gehen und trage das in Coding ein"], ["Schuhe putzen pack das in Sport"], ["Zahnarzt morgen um 10 Uhr in Arbeit eintragen"], ["Knöpfe anpassen das kommt in Coding"], ["Vortrag über Coding vorbereiten"], ["Tasche packen für Sport"], ["create a reminder with the title go shopping and put it in Coding", "en"], ["לקנות חלב תכניס את זה לCoding", "he"]].map(([t, l]) => P(t, l, o));
      eq("Sprache: Kalender bzw. Liste ohne das Wort „Kalender“", I.map(x => [x.kind, x.f.title, x.f.list || "", x.f.cal || ""].join("|")), ["task|Einkaufen gehen|Coding|", "task|Schuhe putzen|Sport|Sport", "event|Zahnarzt||Arbeit", "task|Knöpfe anpassen|Coding|", "task|Vortrag über Coding vorbereiten||", "task|Tasche packen für Sport||", "task|Go shopping|Coding|", "task|לקנות חלב|Coding|"]);
      const L = ["Task im Kalender coding checken ob Farbe anpassbar im Kalender coding", "erstelle einen Task mit dem Titel Auswahl ohne Wort im Kalender coding", "Erinnerung der Titel ist Event kürzen die Liste coding", "Task Schuhe putzen im Kalender Sport", "Training um 18 Uhr im Kalender Sport"].map(t => V(t));
      eq("Sprache: „im Kalender Coding“ meint die Liste", L.map(x => [x.kind, x.f.title, x.f.list || "", x.f.cal || ""].join("|")), ["task|Checken ob Farbe anpassbar|Coding|", "task|Auswahl ohne Wort|Coding|", "task|Event kürzen|Coding|", "task|Schuhe putzen|Sport|Sport", "event|Training||Sport"]);
      eq("Sprache: wiederholte Uhrzeit ist keine Minute", [V("Tim treffen morgen 17 Uhr 17 Uhr").f.start, V("Kochen 17 Uhr 30").f.start, V("cooking tomorrow at six o'clock 6 p.m. correction the time is 6 p.m.", "en").f.start, V("meeting from 2 pm to 4 pm", "en").f.end], ["17:00", "17:30", "18:00", "16:00"]);
      eq("Sprache: gleicher Klang, anderes Wort bleibt", ["10 Uhr Beate", "checken", "Odet"].map(t => fixNames(t, ["Kochen", "Arbeit", "Oded"])), ["10 Uhr Beate", "checken", "Oded"]);
      const w = V("am Sonntag in zwei Wochen Post abholen wöchentlich wiederholen"), z = V("in zwei Wochen am Montag Zahnarzt");
      eq("Sprache: „Sonntag in zwei Wochen“, „wöchentlich wiederholen“", [w.f.date, w.f.rep, w.f.title, z.f.date], ["2027-01-10", "weekly", "Post abholen", "2027-01-04"]);
      eq("Sprache: „als Erinnerung“, „Reminder“ mitten im Satz, „der Link ist“", [V("Einkaufen morgen um 10 Uhr als Erinnerung").f.title, V("erstelle mir einen Reminder morgen dass ich einkaufen gehen soll").f.title, V("Zahnarzt morgen um 12 Uhr der Link ist google.com").f.link], ["Einkaufen", "Einkaufen gehen", "https://google.com"]);
      eq("Sprache: Auftrag mit Reminder/Task nie im Titel", ["du sollst einen Reminder einrichten morgen um 10 Uhr Wäsche waschen", "soll einen Reminder einrichten Wäsche waschen", "richte mir einen Reminder ein morgen Wäsche waschen", "stell mir eine Erinnerung für 18 Uhr Wäsche waschen", "ich brauche einen Reminder Wäsche waschen", "Reminder erstellen Wäsche waschen", "füge einen Task hinzu Wäsche waschen", "leg eine Erinnerung an morgen Wäsche waschen"].map(t => { const x = V(t); return x.kind + "|" + x.f.title; }), Array(8).fill("task|Wäsche waschen"));
      const q = V("Zahnarzt morgen um 10 Uhr mit Reminder 30 Minuten vorher");
      eq("Sprache: Reminder eines Termins, „einrichten“ als echter Titel, Termin einrichten", [q.kind, q.f.title, q.f.notify, V("Drucker einrichten morgen").f.title, V("einen Termin einrichten morgen um 10 Uhr Zahnarzt").f.title, V("set me a reminder for the dentist tomorrow at 8", "en").f.title, V("dentist tomorrow at 10 with a reminder 30 minutes before", "en").f.notify], ["event", "Zahnarzt", 30, "Drucker einrichten", "Zahnarzt", "Dentist", 30]);
      const d = V("the title is TV but I don't want you to save it", "en"); eq("Sprache: „I don't want you to save it“ verwirft", [d.cmd, d.f.title], ["drop", "TV"]);
    }
    { // Protokoll vom Handy, ausgewertet am 26.12.2026
      const o = { cals: [["Privat", "Privat"], ["Sport", "Sport"]], lists: [["Alltag", "Alltag"], ["Coding", "Coding"]] }, V = t => { const r = P(t, "de", o); return [r.kind, r.f.title, r.f.list || ""].join("|"); };
      eq("Sprache: Namenskorrektur lässt andere Endungen stehen", ["Ereignisse aus Seminar übernehmen", "Anhänge an Task und Termine"].map(t => fixNames(t, ["Seminare", "Termin"])), ["Ereignisse aus Seminar übernehmen", "Anhänge an Task und Termine"]);
      eq("Sprache: „in der Liste“, „im Kalender in der Liste“, „Thema“", ["erstelle einen Task mit dem Titel Tatjana Brief in der Liste allgemein Alltag", "erstelle einen Task im Kalender in der Liste coding Thema Kontingente integrieren", "Neuer Task in der Liste Coding Suche verbessern", "Vortrag Thema Klima vorbereiten", "erstelle einen Task mit dem Titel iOS Version in der Liste Coding"].map(V),
        ["task|Tatjana Brief|Alltag", "task|Kontingente integrieren|Coding", "task|Suche verbessern|Coding", "task|Vortrag Thema Klima vorbereiten|", "task|iOS Version|Coding"]);
    }
    { // Protokoll vom Handy, ausgewertet am 27.12.2026
      const o = { cals: [["Arbeit", "Arbeit"]], lists: [["Finanzen", "Finanzen"], ["Shopping", "Shopping"]] }, V = t => { const r = P(t, "de", o); return [r.kind, r.f.title, r.f.rep || "", r.f.loc || "", r.f.note || "", r.cmd || ""].join("|"); };
      eq("Sprache: „der sich … wiederholt“, „löschen löschen“, Task als „Tag/Test“ verhört, gezählte Subtasks", ["erstelle einen Termin morgen der sich alle zwei Tage wiederholt im Kalender Arbeit erinnere mich 15 Minuten früher an der Titel ist essen gehen um 12 Uhr löschen löschen", "erstelle einen Tag essen gehen morgen um 13 Uhr der sich jährlich wiederholt im Kalender Finanzen", "erstelle einen Test sign in in der Liste", "Zahnarzt morgen um 12 Uhr im Kalender Xaver", "erstelle einen Task mit dem Titel essen gehen subtask 1 Hund rausbringen subtas 2 anrufen und drittens einkaufen gehen", "Fotos löschen", "erstelle einen Test für die Schüler"].map(V),
        ["event|Essen gehen|2d|||drop", "task|Essen gehen|yearly|||", "task|Sign in||||", "event|Zahnarzt||||", "task|Essen gehen|||- Hund rausbringen\n- Anrufen\n- Einkaufen gehen|", "task|Fotos löschen||||", "|Test für die Schüler||||"]);
    }
    { // „wichtigen Task“ (Protokoll vom Handy, 27.12.2026 14:41)
      const V = (t, l = "de") => { const r = P(t, l); return [r.kind, r.f.title || "", r.f.imp ? "wichtig" : "", r.f.note || ""].join("|"); };
      eq("Sprache: „einen wichtigen Task“ setzt Wichtig, „wichtigen Brief“ bleibt Titel", [V("erstelle einen wichtigen Tag morgen um 13 Uhr mit dem Titel Cornflakes kaufen mit Notiz im Edeka wichtig ja ich sagte der Task ist wichtig"), V("erstelle einen wichtigen Tag mit dem Datum 31.12.2026 um 7 Uhr mit der Notiz Cornflakes kaufen und dem Titel einkaufen"), V("wichtige Aufgabe Milch kaufen"), V("das ist ein sehr wichtiger Task Milch kaufen"), V("ein wichtiger Termin morgen um 10 Uhr Zahnarzt"), V("wichtigen Brief abschicken"), V("Task Reifen wechseln Notiz die Schrauben sind wichtig"), V("create an important task buy milk", "en")],
        ["task|Cornflakes kaufen|wichtig|im Edeka", "task|Einkaufen|wichtig|Cornflakes kaufen", "task|Milch kaufen|wichtig|", "task|Milch kaufen|wichtig|", "event|Zahnarzt|wichtig|", "task|Wichtigen Brief abschicken||", "task|Reifen wechseln||die Schrauben sind wichtig", "task|Buy milk|wichtig|"]);
    }
    eq("Sprache: Straße klein geschrieben ist ein Ort", [P("Zahnarzt in der burgsdorfstraße 2 morgen um 9").f.loc, P("Bahnhof abholen morgen um 9").f.loc], ["burgsdorfstraße 2", undefined]);
    eq("Geburtstage: Vorgabe 9 Uhr + Vortag, zurück wieder Startzeit; eigene Wahl bleibt", (() => { const a = { notify: 0 }, b = { notify: 15 }; bdayNotify(a, true); const x = a.notify; bdayNotify(a, false); bdayNotify(b, true); return [x, a.notify, b.notify]; })(), [[0, 1440], 0, 15]);
    eq("Sprache: „15 Uhr 30“", P("Treffen um 15 Uhr 30 im Café").f, { start: "15:30", loc: "Café", title: "Treffen" });
    eq("Sprache: Art aus dem Satz", [P("Übermorgen Mama anrufen").kind, P("Zahnarzt um 9").kind, P("Kino").kind, P("Termin Kino").kind], ["task", "event", null, "event"]);
    eq("Sprache: Kalender beim Namen", P("Kalender Arbeit Planung um 14 Uhr", "de", { cals: [["Arbeit", "Arbeit"]] }).f, { start: "14:00", cal: "Arbeit", title: "Planung" });
    eq("Sprache: Englisch", [P("Dentist tomorrow at 3 pm at Dr Weber for 45 minutes", "en").f, P("Remind me to buy milk every Friday important", "en").f, P("Lunch with Anna on December 24 at noon", "en").f],
      [{ date: "2026-12-24", start: "15:00", dur: 45, loc: "Dr Weber", title: "Dentist" }, { rep: "weekly", date: "2026-12-25", imp: true, type: "task", title: "Buy milk" }, { date: "2026-12-24", start: "12:00", title: "Lunch with Anna" }]);
    eq("Sprache: Hebräisch", [P("מחר בשעה 15 רופא שיניים", "he").f, P("תזכיר לי לקנות חלב כל יום שישי חשוב", "he").f],
      [{ date: "2026-12-24", start: "15:00", title: "רופא שיניים" }, { rep: "weekly", date: "2026-12-25", imp: true, type: "task", title: "לקנות חלב" }]);
    const m = mergeVoice(a, P("bei Praxis Müller um 16 Uhr"));
    eq("Sprache: Nachsprechen ersetzt nur Genanntes, Text hängt an", [m.f.loc, m.f.start, m.f.title, m.f.notify, m.segs.map(x => x.t).join("").endsWith(" bei Praxis Müller um 16 Uhr")], ["Praxis Müller", "16:00", "Zahnarzt", 60, true]);
    // Ergänzen: der neueste Eintrag gleichen Titels zählt mehr als jede Zahl älterer (Zahnarzt umgezogen)
    const id = t => "e" + t.toString(36) + "x";
    const extra = [1, 2, 3].map(i => ({ id: id(1.7e12 + i), title: "Zahnarzt", calendar: "Privat", loc: "Alte Straße 1", start: "10:00", end: "10:30", notify: 60 })).concat([{ id: id(1.8e12), title: "zahnarzt", calendar: "Privat", loc: "Neue Straße 9", start: "15:00", end: "16:00" }]);
    eq("Sprache: Ergänzen aus früheren Terminen, neuester gewinnt", guessVoice("Zahnarzt", "event", { extra, calIds: ["Privat", "Arbeit"] }), { g: { cal: "Privat", loc: "Neue Straße 9", dur: 60, notify: 60 }, src: { cal: "hist", loc: "hist", dur: "hist", notify: "hist" } });
    eq("Sprache: Ergänzen aus Wortlisten", [guessVoice("Milch und Brot kaufen", "task", { tasks: [], listIds: ["Alltag", "Shopping"] }).g, guessVoice("Flug nach Rom", "event", { extra: [], calIds: ["Privat", "Reisen"] }).g, guessVoice("Steuer bezahlen", "task", { tasks: [], listIds: ["Alltag", "Shopping"] }).g], [{ list: "Shopping" }, { cal: "Reisen" }, {}]);
  }
  eq("Beispiel-Aufgaben erkannt", [{ id: "d3" }, { id: "s0" }, { id: "t1763500000000" }, { id: "x1" }].map(isDemoTask), [true, true, false, false]);
  { // Abgleich von Einstellungen, Listen, Vorlagen … (Dreiwegevergleich gegen den Stand beim letzten Abgleich)
    const J = o => JSON.stringify(o), P = x => JSON.parse(x);
    eq("Abgleich: erstes Verbinden, Server gewinnt; nur lokal vorhanden geht hoch", [planKv("1", "2", null, false, true), planKv("1", null, null, false, true), planKv(null, "2", null, true, true)], ["2", "1", "2"]);
    eq("Abgleich: nur der Server hat geändert, auch wenn die lokale Uhr neuer ist", planKv(J({ a: 1 }), J({ a: 2 }), J({ a: 1 }), true, true), J({ a: 2 }));
    eq("Abgleich: nur lokal geändert, auch wenn die Server-Uhr neuer ist", planKv(J({ a: 3 }), J({ a: 1 }), J({ a: 1 }), true, false), J({ a: 3 }));
    eq("Abgleich: altes Gerät ohne BTWB ändert etwas anderes, BTWB bleibt", P(planKv(J({ a: 1, feed: 2 }), J({ a: 1, btwb: "k" }), J({ a: 1 }), true, true)), { a: 1, feed: 2, btwb: "k" });
    eq("Abgleich: Stand beim letzten Abgleich unbekannt, nichts geht verloren", P(planKv(J({ a: 1, feed: 2 }), J({ a: 1, btwb: "k" }), null, true, true)), { a: 1, feed: 2, btwb: "k" });
    eq("Abgleich: lokal gelöschte Einstellung bleibt gelöscht", P(planKv(J({ a: 1 }), J({ a: 1, x: 5, y: 1 }), J({ a: 1, x: 5 }), true, true)), { a: 1, y: 1 });
    eq("Abgleich: beide ändern denselben Wert, der neuere gilt", [P(planKv(J({ a: 2 }), J({ a: 3 }), J({ a: 1 }), true, true)).a, P(planKv(J({ a: 2 }), J({ a: 3 }), J({ a: 1 }), true, false)).a], [2, 3]);
    { const was = localStorage.getItem("btwb-sex"), parts = [{ rows: [["Test Eins", "5 mins", 1, 0], ["Test Zwei", "6 mins", 1, 0]] }], put = v => { v == null ? localStorage.removeItem("btwb-sex") : localStorage.setItem("btwb-sex", v); reloadStore("btwb-sex"); };
      put(J({ "test eins": "m", "test zwei": "w" })); // wie vom Abgleich gebracht: ohne eigene Anmeldung bei BTWB
      const on = [sexOf("Test Eins"), sexOf("Test Zwei"), sexReady(parts)];
      put("{}"); const off = [sexOf("Test Eins"), sexReady(parts)]; put(was); // auf dem anderen Gerät abgemeldet
      eq("BTWB: abgeglichene Zuordnung trennt das Ranking auch ohne Anmeldung, geleerte nicht mehr", [on, off], [["m", "w", true], ["", false]]); }
    eq("Zusammenführen von Listen: beide fügen hinzu, eine löscht", merge3(["a", "b", "c"], ["a", "c", "x"], ["a", "b", "c", "y"]), ["a", "c", "y", "x"]);
    eq("Zusammenführen von Listen mit Namen: Farbe hier, neue Liste dort", merge3([{ name: "A", color: 1 }], [{ name: "A", color: 2 }], [{ name: "A", color: 1 }, { name: "B", color: 3 }]), [{ name: "A", color: 2 }, { name: "B", color: 3 }]);
    eq("Zusammenführen von Einträgen: geänderte Felder beider Seiten", merge3([{ id: 1, t: "a", s: 1 }], [{ id: 1, t: "b", s: 1 }], [{ id: 1, t: "a", s: 2 }]), [{ id: 1, t: "b", s: 2 }]);
    { const S = { a: { v: J({ id: "a", t: "x", loc: "" }), o: 0 } }, l = { id: "a", t: "y", loc: "" }, R = { a: { v: J({ id: "a", t: "x", loc: "Halle" }), o: 0, t: 1 } };
      eq("Abgleich je Eintrag: Titel hier, Ort dort geändert, beides bleibt", mergeItems([l], S, R, true, 5).list, [{ id: "a", t: "y", loc: "Halle" }]); }
    eq("Zusammenführen: hier gelöscht, dort geändert, bleibt", merge3([{ id: 1, t: "a" }], [], [{ id: 1, t: "b" }]), [{ id: 1, t: "b" }]);
  }
  { // Tab mit altem Stand im Speicher überschreibt nichts, was ein anderer Tab inzwischen gespeichert hat
    const k = "hide-dummy", keep = localStorage.getItem(k);
    localStorage.setItem(k, J0(["a"])); readStore(k);
    localStorage.setItem(k, J0(["a", "b"])); // anderer Tab
    saveLocal(k, J0(["a", "c"])); // dieser Tab, mit altem Stand ["a"]
    eq("Alter Tab: eigene Änderung kommt dazu, die des anderen Tabs bleibt", JSON.parse(localStorage.getItem(k)), ["a", "b", "c"]);
    if (keep == null) localStorage.removeItem(k); else localStorage.setItem(k, keep);
    readStore(k); reloadStoreT(k);
  }
  { // Tasks und Termine je Eintrag
    eq("Reihenfolge: bekannte Werte bleiben, neue vorne und dazwischen", orderKeys(["n", "a", "m", "b", "z"], { a: 0, b: 1 }), [-1, 0, 0.5, 1, 2]);
    eq("Reihenfolge: ohne bekannte Werte durchgezählt", orderKeys(["a", "b"], {}), [0, 1]);
    const V = x => JSON.stringify(x), A = { id: "a", title: "A" }, B = { id: "b", title: "B" }, B2 = { id: "b", title: "B neu" }, C = { id: "c", title: "C" };
    const S = { a: { v: V(A), o: 0 }, b: { v: V(B), o: 1 } };
    const save = mergeItems([C, A, B2], S, S, true, 0);
    eq("Eintrag speichern: nur Neues und Geändertes", [save.put.map(x => x.id).sort(), save.del], [["b", "c"], []]);
    eq("Eintrag löschen (ausdrücklich gelöscht)", mergeItems([A], S, S, true, 0, new Set(["b"])).del, ["b"]);
    { const m = mergeItems([A], S, S, true, 0); eq("Veraltete Liste ohne B löscht nichts, B kommt zurück in die Liste", [m.del, m.list.map(x => x.id)], [[], ["a", "b"]]); }
    const R = { a: { v: V(A), o: 0, t: 1 }, b: { v: V(B2), o: 1, t: 9 }, d: { v: V({ id: "d", title: "D" }), o: 2, t: 9 } };
    const m = mergeItems([A, B, C], S, R, true, 5);
    eq("Abgleich je Eintrag: Server-Änderung und neuer Eintrag kommen an, eigener neuer geht hoch", [m.list.map(x => x.title), m.put.map(x => x.id), m.del], [["A", "B neu", "C", "D"], ["c"], []]);
    eq("Abgleich je Eintrag: auf dem Server gelöscht", mergeItems([A, B], S, { a: R.a }, true, 5).list.map(x => x.id), ["a"]);
    eq("Abgleich je Eintrag: beide geändert, neuere Zeit gewinnt", [mergeItems([A, { id: "b", title: "lokal" }], S, R, true, 5).list[1].title, mergeItems([A, { id: "b", title: "lokal" }], S, R, true, 20).list[1].title], ["B neu", "lokal"]);
    eq("Abgleich je Eintrag: beim Start fehlt B nur lokal, B bleibt", [mergeItems([A], S, { a: R.a, b: { ...S.b, t: 1 } }, true, 5).list.map(x => x.id), mergeItems([A], S, { a: R.a, b: { ...S.b, t: 1 } }, true, 5, new Set(["b"])).del], [["a", "b"], ["b"]]);
    { const day = { id: "x", title: "Täglich", repeat: "daily", due: "2026-12-30", time: "07:00" }, one = { id: "x", title: "Einmal", due: "2026-12-30", time: "07:00", planned: true }, hid = { id: "x", title: "Versteckt", due: "2026-12-30", inCal: false };
      const rolled = [{ ...day, due: "2027-01-01" }, { id: "x", title: "Einmal", due: "2027-01-01", planned: false, carried: 2 }, { ...hid, done: true, doneAt: 5 }];
      const before = [day, one, hid], S1 = x => ({ x: { v: JSON.stringify(x), o: 0 } });
      eq("Nachrücken ist keine Änderung von Hand, Umbenennen schon", [rolled.map((x, i) => onlyRolled(before[i], x)), rolled.map((x, i) => onlyRolled(before[i], { ...x, title: "neu" }))], [[true, true, true], [false, false, false]]);
      eq("Abgleich: anderswo gelöschter Task kommt durch Nachrücken nicht wieder", rolled.map((x, i) => { const m = mergeItems([x], S1(before[i]), {}, true, 5); return m.list.length + m.put.length; }), [0, 0, 0]);
      eq("Abgleich: anderswo gelöscht, hier umbenannt, bleibt", mergeItems([{ ...rolled[0], title: "neu" }], S1(day), {}, true, 5).put.length, 1);
      eq("Abgleich: hier gelöscht, dort nur nachgerückt, bleibt gelöscht; dort umbenannt, bleibt", [rolled[0], { ...rolled[0], title: "neu" }].map(x => mergeItems([], S1(day), { x: { ...S1(x).x, t: 9 } }, true, 5, new Set(["x"])).del.length), [1, 0]); }
    eq("Abgleich je Eintrag: erstes Verbinden, Server gewinnt", mergeItems([C], {}, R, false, 99).list.map(x => x.id), ["a", "b", "d"]);
    const before = snap();
    EXTRA.push({ id: "rx", title: "Alt" }); saveExtra();
    const ref = EXTRA.find(x => x.id === "rx");
    localStorage.setItem("extra-entries", JSON.stringify([{ id: "rx", title: "Neu" }, { id: "ry", title: "Fern" }]));
    reloadItems("extra-entries");
    check("Änderung von anderem Gerät: Liste im Speicher angeglichen, gleiches Objekt bleibt", EXTRA.length === 2 && EXTRA[0] === ref && ref.title === "Neu" && EXTRA[1].title === "Fern");
    restoreSnap(before);
    { // Löschen merken: nur was die eigene Liste hatte und nun fehlt
      const k = "test-del";
      trackIds(k, [{ id: 1 }, { id: 2 }], false); trackIds(k, [{ id: 1 }]);
      const a = [...deletedIds(k)];
      trackIds(k, [{ id: 1 }, { id: 2 }]);
      const b = [...deletedIds(k)];
      trackIds(k, [{ id: 1 }, { id: 2 }, { id: 3 }], false); trackIds(k, [{ id: 1 }, { id: 2 }, { id: 3 }]); trackIds("test-del2", [{ id: 1 }], false); trackIds("test-del2", [{ id: 1 }]);
      eq("Löschen merken: fehlt eine eigene ID, ist sie gelöscht; wieder da, nicht mehr; nie gesehene nie", [a, b, [...deletedIds("test-del2")]], [["2"], [], []]);
      trackIds(k, [{ id: 1 }]); clearDeleted(k, ["2", "3"]);
      eq("Löschen merken: nach dem Löschen auf dem Server vergessen", [...deletedIds(k)], []);
      const d = JSON.parse(localStorage.getItem("db-deleted") || "{}"); delete d[k]; delete d["test-del2"]; localStorage.setItem("db-deleted", JSON.stringify(d));
    }
    { // Rückgängig nimmt nur die eigene Änderung zurück
      const X = { id: "x", t: 1 }, Y = { id: "y", t: 1 }, Y2 = { id: "y", t: 2 }, N = { id: "n" }, R = { id: "r" };
      eq("Rückgängig: Löschen von X zurück, später Dazugekommenes R bleibt", undoList([Y, R], [X, Y], [Y]).map(x => x.id), ["x", "y", "r"]);
      eq("Rückgängig: Neuer Eintrag N weg, R bleibt", undoList([X, N, R], [X], [X, N]).map(x => x.id), ["x", "r"]);
      eq("Rückgängig: Änderung an Y zurück", undoList([X, Y2, R], [X, Y], [X, Y2]).map(x => x.t ?? "-"), [1, 1, "-"]);
    }
    const L = [{ id: "x" }, { id: "x" }, {}];
    check("IDs: fehlende und doppelte werden ergänzt, die erste behält ihre", ensureIds(L, "t") && L[0].id === "x" && L[1].id !== "x" && L[2].id && new Set(L.map(x => x.id)).size === 3 && !ensureIds(L, "t"));
  }
  // Laden: CSS da, Ansicht gezeichnet
  check("CSS geladen", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() !== "", "Variable --bg fehlt: style.css/design.css nicht geladen");
  check("CSS vollständig (--max aus style.css)", getComputedStyle(document.documentElement).getPropertyValue("--max").trim() === "480px", "style.css ist nicht komplett geladen");
  check("Ansicht gezeichnet", document.getElementById("view")?.children.length > 0);

  // Wiederholungen
  const mon = parseDay("2026-11-16"); // ein Montag
  eq("einmalig: nur am Starttag", [0, 1].map(k => !!occurrenceStart({}, mon, 0, addDays(mon, k))), [true, false]);
  eq("täglich", [0, 1, 5].map(k => !!occurrenceStart({ repeat: "daily" }, mon, 0, addDays(mon, k))), [true, true, true]);
  eq("wöchentlich", [0, 6, 7, 14].map(k => !!occurrenceStart({ repeat: "weekly" }, mon, 0, addDays(mon, k))), [true, false, true, true]);
  eq("monatlich", ["2026-12-16", "2026-12-15"].map(d => !!occurrenceStart({ repeat: "monthly" }, mon, 0, parseDay(d))), [true, false]);
  eq("jährlich", ["2027-11-16", "2027-11-17"].map(d => !!occurrenceStart({ repeat: "yearly" }, mon, 0, parseDay(d))), [true, false]);
  const hits = (repeat, ks) => ks.map(k => !!occurrenceStart({ repeat }, mon, 0, addDays(mon, k)));
  eq("alle 2 Wochen", hits("2w", [0, 7, 14, 21, 28]), [true, false, true, false, true]);
  eq("Wochentage Mo/Mi/Fr", hits("1w:135", [0, 1, 2, 3, 4, 5, 6, 7]), [true, false, true, false, true, false, false, true]);
  eq("alle 2 Wochen, Di+Do", hits("2w:24", [1, 3, 8, 10, 15, 17]), [true, true, false, false, true, true]);
  eq("alle 3 Tage", hits("3d", [0, 1, 3, 6]), [true, false, true, true]);
  eq("alle 2 Monate", [0, 1, 2].map(k => !!occurrenceStart({ repeat: "2m" }, parseDay("2026-01-15"), 0, parseDay(`2026-0${k + 1}-15`))), [true, false, true]);
  eq("letzter Tag des Monats", ["2026-01-31", "2026-02-27", "2026-02-28", "2026-03-31", "2026-04-30"].map(d => !!occurrenceStart({ repeat: "1m:L" }, parseDay("2026-01-31"), 0, parseDay(d))), [true, false, true, true, true]);
  eq("alle 2 Monate am letzten Tag", ["2026-02-28", "2026-03-31", "2026-04-30"].map(d => !!occurrenceStart({ repeat: "2m:L" }, parseDay("2026-01-31"), 0, parseDay(d))), [false, true, false]);
  eq("Regel lesen/bauen", [parseRepeat("2w:35"), buildRepeat(2, "w", [5, 3]), parseRepeat("weekly")], [{ n: 2, unit: "w", last: false, days: [3, 5] }, "2w:35", null]);
  eq("bis (until)", [7, 14].map(k => !!occurrenceStart({ repeat: "weekly", until: "2026-11-23" }, mon, 0, addDays(mon, k))), [true, false]);
  eq("ausgelassener Termin (skip)", !!occurrenceStart({ repeat: "daily", skip: ["2026-11-17"] }, mon, 0, addDays(mon, 1)), false);
  eq("mehrtägig belegt Folgetage", [1, 2, 3].map(k => !!occurrenceStart({}, mon, 2, addDays(mon, k))), [true, true, false]);
  eq("vor dem Start nichts", !!occurrenceStart({ repeat: "daily" }, mon, 0, addDays(mon, -1)), false);

  // Wochenanfang
  const wed = parseDay("2026-11-18");
  eq("Woche ab Montag", isoDay(withSetting("weekStart", 1, () => mondayOf(wed))), "2026-11-16");
  eq("Woche ab Sonntag", isoDay(withSetting("weekStart", 0, () => mondayOf(wed))), "2026-11-15");
  eq("Sonntag selbst (Woche ab Sonntag)", isoDay(withSetting("weekStart", 0, () => mondayOf(parseDay("2026-11-22")))), "2026-11-22");
  const mCols = (ws, first) => withSetting("weekStart", ws, () => Array.from({ length: 7 }, (_, i) => monthCol(addDays(parseDay(first), i))).join(""));
  eq("Monatsname: Mo bis Mi unter Sonntag, sonst unter Montag", mCols(1, "2026-11-16"), "6660000");
  eq("Monatsname: Woche ab Sonntag", mCols(0, "2026-11-15"), "6660000");
  const mName = now => { const x = document.createElement("div"); x.innerHTML = withSetting("weekStart", 1, () => weekHeadsHTML(parseDay("2026-09-28"), parseDay(now))); return [...x.querySelectorAll(".m-name")].map(n => n.textContent).join(); };
  eq("Monatsname beim Monatswechsel: einmal, Monat des Tages darüber", [mName("2026-09-30"), mName("2026-10-01")].join(), [10, 9].map(m => new Date(2026, m - 1, 1).toLocaleDateString(LOCALE, { month: "long" })).join());
  const sunWeek = withSetting("weekStart", 0, () => eventsForWeek(mondayOf(wed)));
  check("Wochenmuster folgt dem echten Wochentag", sunWeek.some(e => e.title === "Meal Prep" && isoDay(e.day) === "2026-11-15"), "Meal Prep (sonntags) fehlt am Sonntag 15.11.");

  { // Integrationen: ab Werk keine gewählt, frühere Einrichtung gilt als gewählt, sich ausschließende Dienste
    const L = [{ id: "tA", not: ["tB"] }, { id: "tB" }, { id: "tC" }], on = () => L.map(s => serviceOn(s.id, L)), r = [on()];
    setService("tB", true, L); setService("tC", true, L); r.push(on(), serviceRivals("tA", L).map(s => s.id)); setService("tA", true, L); r.push(on()); setService("tB", true, L); r.push(on());
    L.forEach(s => setSetting("svc-" + s.id, undefined));
    eq("Integrationen: Auswahl und Ausschluss in beide Richtungen", r, [[false, false, false], [false, true, true], ["tB"], [true, false, true], [false, true, true]]);
    const sv = (svc, url) => withSetting("svc-teamup", svc, () => withSetting("teamupStudio", "", () => withSetting("teamupUrl", url, () => [serviceOn("teamup"), !!feedUrl()])));
    eq("Integrationen: Teamup ab Werk aus, eingerichtet an, ausgeschaltet kein Abruf", [sv(undefined, ""), sv(undefined, "https://example.invalid/f.ics"), sv(false, "https://example.invalid/f.ics")], [[false, false], [true, true], [false, false]]);
  }
  { // Kontingent: Zeiträume, Schnitt, mehrere Limits, zu spät abgesagte, Kurskarte; jede App zählt für sich
    const keep = getSetting("quota", undefined), at = (m, d, h = 18) => new Date(2030, m - 1, d, h).getTime(); let regs = [];
    const mk = id => makeQuota({ id, kinds: ["crossfit", "yoga"], kindOf: t => /yoga/i.test(t) ? "yoga" : "crossfit", entries: () => regs, cancelBy: x => x.s - 12 * 36e5 }), q = mk("tA"), other = mk("tB");
    const reg = (n, title = "WOD") => ({ uid: title + n, s: at(1, n), title }), st = (d, k = "crossfit") => { const r = q.quotaFor(at(1, d), k); return r && `${r.state} ${r.after}/${r.n}`; };
    try {
      eq("Kontingent: Zeiträume", [["day"], ["week"], ["month", 1], ["month", 15], ["year"]].map(([per, from]) => period({ per, from }, at(1, 10)).map(isoDay).join()), ["2030-01-10,2030-01-11", "2030-01-07,2030-01-14", "2030-01-01,2030-02-01", "2029-12-15,2030-01-15", "2030-01-01,2031-01-01"]);
      const free = st(15); q.setPlan({ model: "limit" }); q.addLimit({ n: 30 }); q.addLimit({ n: 1, per: "day" }); const [a, b] = q.plan().limits;
      regs = Array.from({ length: 12 }, (_, i) => reg(i + 1, i % 2 ? "WOD" : "Yoga")); const ok = st(15); regs.push(...[1, 2, 3, 4, 5].map(i => reg(20 + i))); const spread = st(15), day = st(21); q.setUsed(a, 29, at(1, 15)); const last = st(15); q.removeLimit(b.id); q.changeLimit(a.id, { for: "yoga" });
      eq("Kontingent: im Schnitt (auch mit späteren Anmeldungen), letzte, Tageslimit, nur eine Kursart", [free, ok, spread, day, last, st(15), st(15, "yoga"), other.plan().model], [null, "ok 13/30", "ok 18/30", "over 2/1", "last 30/30", null, "fast 19/30", "free"]);
      q.setPlan({ fix: {} }); q.changeLimit(a.id, { for: "" }); const L = q.plan().limits[0], x = reg(28), y = reg(29); regs = [reg(5), x, y]; const n = () => q.used(L, at(1, 20)), r = [n()];
      const gone = (z, seen) => { const list = regs; regs = regs.filter(w => w !== z); q.track({ at: seen, list }, regs, z.s - 36e5); r.push(n()); };
      gone(x, x.s - 20 * 36e5); gone(y, y.s - 2 * 36e5); q.setPlan({ late: false }); r.push(n()); q.setPlan({ late: true }); regs.push(y); q.track({ at: 0, list: [] }, regs, y.s - 36e5); r.push(n(), q.lateList().length);
      eq("Kontingent: rechtzeitig abgesagt zählt nicht, zu spät abgesagt schon, wieder angemeldet nur einmal", r, [3, 2, 2, 1, 2, 0]);
      regs = [reg(20)]; q.setPlan({ model: "card" }); q.setCard({ left: 3, total: 10 }, at(1, 10)); const c = [q.cardLeft()]; regs.push(reg(21)); c.push(q.cardLeft(), st(22)); const p = regs; regs = [reg(21)]; q.track({ at: at(1, 11), list: p }, regs, at(1, 12)); c.push(q.cardLeft()); q.setCard({ until: "2030-01-22" }); c.push(st(22), st(23));
      eq("Kontingent: Kurskarte zählt neue Anmeldungen ab, rechtzeitige Absage kommt zurück, Ablauf", c, [3, 2, "ok 9/10", 3, "ok 8/10", "over 8/10"]);
      setSetting("quota", {}); q.setPlan({ model: "limit", limits: [{ id: "a", n: 30, per: "month", from: 1, for: "" }] });
      regs = [1, 2, 3, 4, 5].map(n => reg(n)); const plan5 = st(2); // jeden Tag einer: im Plan, auch wenn spätere Tage schon gebucht sind
      regs = [1, 2, 3, 4, 5].flatMap(n => [reg(n), reg(n, "WOD b")]); const dense = st(2); // zwei am Tag: zu schnell
      regs = [20, 21, 22].map(n => reg(n)); const later = st(2);
      regs = [...[8, 9, 10].flatMap(n => [1, 2, 3, 4].map(k => reg(n, "WOD" + k))), reg(31)]; const bunch = st(2); // Häufung nach diesem Kurs, ein später Kurs verdeckt sie nicht
      eq("Kontingent: spätere Anmeldungen zählen erst an ihrem Tag", [plan5, dense, later, bunch], ["ok 6/30", "fast 11/30", "ok 4/30", "fast 14/30"]);
    } finally { setSetting("quota", keep); }
  }
  { // Anmelden: Kontingent hinter den freien Plätzen, Belegung bleibt in der Datumsbox
    const keep = getSetting("quota", undefined), day = addDays(new Date(new Date().setHours(0, 0, 0, 0)), 400), at = h => new Date(day).setHours(h), k = isoDay(day);
    try { withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", () => {
      setClassesDay(k, [{ id: 1, name: "WOD", start: at(18), n: 9, max: 14 }, { id: 2, name: "WOD", start: at(19), n: 14, max: 14 }]);
      const e = (start, status) => ({ title: "Crossfit", calendar: "Sport", day, start, status }), lab = () => { const d = document.createElement("div"); d.innerHTML = joinSlot(e("18:00", "planned")); const q = d.querySelector(".tu-quota"); return q && `${q.className.slice(9).trim()} ${q.textContent.match(/\d+/g)}`; };
      setSetting("quota", {}); const r = [lab()]; setSetting("quota", { teamup: { model: "card", card: { left: 3, total: 10, at: Date.now(), base: 0 } } }); r.push(lab()); setSetting("quota", { teamup: { model: "card", card: { left: 1, total: 10, at: Date.now(), base: 0 } } }); r.push(lab());
      eq("Anmelden: Kontingent als Label, ohne Limit keins", r.map(x => x?.trim() ?? null), [null, "7,10", "is-last 9,10"]);
      eq("Belegung: steht bei offen, angemeldet und voll", [["18:00", "planned"], ["18:00", "confirmed"], ["19:00", "planned"]].map(a => /\d+\/14</.test(tuSlot(e(...a)))), [true, true, true]);
    }); } finally { setSetting("quota", keep); setClassesDay(k, []); }
  }
  eq("Icon: Kreissäge bei Tischlern, Tischlein und Kreissäge", ["Tischlern", "Tischlein", "Kreissäge"].map(t => [faNameOf(wordIcon(t)), searchIcons(t).slice(0, 3).some(i => faNameOf(i) === "kreissaege")]), Array(3).fill(["kreissaege", true]));
  // ---------- Plan als Monat ----------
  {
    const d = new Date(2030, 0, 8), E = (title, start, end, more) => ({ title, calendar: "Arbeit", day: d, start, end, allDay: false, reminder: false, repeat: "weekly", ...more }), box = document.createElement("div"), draw = (evs, H = 100) => { box.innerHTML = dayHTML(evs, d, new Date(2029, 0, 1), H); return [...box.children]; };
    const work = E("Büro", "08:00", "17:00"), ein = { repeat: undefined, calendar: "Sport" };
    draw([work, E("Runde", "09:00", "10:00"), E("Date 1", "10:00", "10:20"), E("Date 2", "10:20", "10:40"), E("Date 3", "10:40", "11:00"), E("Sport", "18:00", "19:00", ein)]);
    eq("Monat: Termine in der Arbeitszeit stehen in Unterspalten, gleiche kurze als ein Feld", [box.querySelectorAll(".is-host").length, box.querySelectorAll(".pm-c").length, box.querySelector(".pm-c.is-wide b")?.textContent, box.querySelectorAll(".pm-ev").length], [1, 2, "3", 2]);
    draw([work, E("Sport", "18:00", "19:00", ein)]); eq("Monat: langer Termin ohne Inhalt bleibt breit", box.querySelectorAll(".is-host").length, 0);
    draw([E("Kurz", "08:00", "08:15")]); eq("Monat: kurze Serie ist nur ein kleines Icon", [box.querySelectorAll(".pm-mini").length, box.querySelectorAll(".pm-ev").length], [1, 0]);
    const full = Array.from({ length: 9 }, (_, i) => E("T" + i, `${String(8 + i).padStart(2, "0")}:00`, `${String(8 + i).padStart(2, "0")}:45`, { repeat: undefined, calendar: i % 2 ? "Sport" : "Privat" }));
    const rows = draw(full, 60), cut = +box.querySelector(".pm-more")?.textContent.slice(1), seen = box.querySelectorAll(".pm-ev").length;
    eq("Monat: zu voller Tag zählt den Rest vollständig", cut + seen, 9);
    check("Monat: nichts ragt aus der Tagesspalte", rows.every(x => parseFloat(x.style.top) >= 0 && parseFloat(x.style.top) + (parseFloat(x.style.height) || 12) <= 60.5), rows.map(x => x.style.top + "+" + x.style.height).join(" "));
    check("Monat: Tasks behalten die Glocke", iconHTML(iconFor({ calendar: "Tasks", title: "Xyzzy" })).includes(draw([{ title: "Einkaufen", calendar: "Tasks", day: d, start: "10:00", end: "10:00", reminder: true, task: {} }])[0].querySelector("path").getAttribute("d")));
    const m = mondayOf(d), all = i => ({ title: "Reise", calendar: "Reisen", day: addDays(m, i), allDay: true });
    eq("Monat: Ganztägiges an Folgetagen wird ein Band", bandsOf([all(1), all(2), all(3), { ...all(2), title: "Fest" }], m).map(b => [b.s, b.b, b.lane]), [[1, 3, 0], [2, 2, 1]]);
  }
  // Teamup-Abgleich
  const wk = eventsForWeek(mon);
  // Büro 8–16, Redaktionskonferenz 15–17:45 (ragt hinaus), Crossfit 16:45–17:45, Termin am Abend
  { const wd = x => x.length * 7; // 7 px je Zeichen
    check("Plan-Titel: zwei Zeilen, Rest abgekürzt", JSON.stringify([twoLines("Redaktionskonferenz", 77, wd), twoLines("Redaktionskonferenz", 49, wd), twoLines("Redaktionskonferenz", 20, wd)]) === '[["Redaktions-","konferenz"],["Redak-","tions."],null]'); }
  check("Agenda: überstehender Termin ist Kind des Termins, in dem er beginnt", JSON.stringify(nestParents([{ s: 480, t: 960 }, { s: 900, t: 1065 }, { s: 1005, t: 1065 }, { s: 1200, t: 1260 }])) === "[-1,0,1,-1]");
  { // Plan: Test (16–17:15) beginnt nach der Redaktionskonferenz (15–17:45, eingerückt) und liegt darüber, farbig mit Rand (weiß nur, wenn ganz auf dem anderen)
    const d = new Date(2026, 11, 23), ev = (title, start, end) => ({ title, calendar: "Arbeit", day: d, start, end, allDay: false });
    const box = document.createElement("div");
    box.innerHTML = ganttColHTML([ev("Büro", "08:00", "16:00"), ev("Redaktionskonferenz", "15:00", "17:45"), ev("Test", "16:00", "17:15")], d, new Date(2026, 11, 20), 0, false);
    const el = [...box.querySelectorAll(".g-event")], z = n => +el.find(x => x.textContent.includes(n)).style.zIndex;
    check("Plan: später begonnener Termin liegt oben und grenzt sich ab", z("Test") > z("Redaktions") && el.find(x => x.textContent.includes("Test")).classList.contains("is-ringed"));
    const task = important => ({ title: "Anruf", calendar: "Tasks", reminder: true, day: d, start: "10:00", end: "10:00", task: { id: "x", important } });
    const cl = [false, true].map(imp => { box.innerHTML = ganttColHTML([ev("Büro", "08:00", "16:00"), task(imp)], d, new Date(2026, 11, 20), 0, false); const c = box.querySelector(".is-reminder").classList; return [c.contains("is-over"), c.contains("is-ringed")]; });
    eq("Plan: Task auf einem Termin bleibt farbig mit Rand, auch als wichtiger", cl, [[false, true], [false, true]]);
  }
  { // Task nach 21 Uhr: Pfeil nach unten als eigenes Element (am Handy ist der Titel ausgeblendet)
    const d = new Date(2026, 11, 23), box = document.createElement("div");
    box.innerHTML = ganttColHTML([{ title: "Spät", calendar: "Tasks", day: d, start: "21:30", end: "21:30", allDay: false, reminder: true }, { title: "Früh", calendar: "Tasks", day: d, start: "06:30", end: "06:30", allDay: false, reminder: true }], d, new Date(2026, 11, 20), 0, false);
    const ar = t => [...box.querySelectorAll(".is-reminder")].find(x => x.textContent.includes(t))?.querySelector(".pin-ar")?.textContent;
    check("Plan: Task vor 8 / nach 21 Uhr mit Pfeil außerhalb des Titels", ar("Spät") === "↓" && ar("Früh") === "↑");
    box.innerHTML = ganttColHTML([{ title: "A", calendar: "Tasks", day: d, start: "20:30", end: "20:30", allDay: false, reminder: true }, { title: "B", calendar: "Tasks", day: d, start: "21:30", end: "21:30", allDay: false, reminder: true }], d, new Date(2026, 11, 20), 0, false);
    const rn = [...box.querySelectorAll(".is-reminder")].map(x => x.style.getPropertyValue("--rn") + "/" + x.style.getPropertyValue("--ri")).join();
    eq("Plan: Task um 20:30 und nach 21 Uhr nebeneinander", rn, "2/0,2/1");
    { const d = { panel: "start", noTime: true, noDate: true, start: "09:00" }; takeShownTime(d); check("Zeitrad: Fertig bei „Uhrzeit: Keine“ übernimmt die angezeigte Zeit", !d.noTime && !d.noDate && d.start === "09:00"); }
    { const d = { panel: "date", noTime: true, noDate: false }; takeShownTime(d); check("Zeitrad: Fertig in anderem Feld lässt „Keine“ stehen", d.noTime); }
    eq("Meldung: Vorlauf ausgeschrieben", [1, 10, 60, 120, 1440, 2880].map(inLead).join(), "in 1 Minute,in 10 Minuten,in 1 Stunde,in 2 Stunden,morgen,in 2 Tagen");
  }
  // dazu Test 16–17:15: Crossfit liegt ganz in der Redaktionskonferenz und hängt dort, nicht am später begonnenen Test
  check("Agenda: umfassender Termin vor zuletzt begonnenem", JSON.stringify(nestParents([{ s: 480, t: 960 }, { s: 900, t: 1065 }, { s: 960, t: 1035 }, { s: 1005, t: 1065 }])) === "[-1,0,1,1]");
  check("Teamup: kein WOD-Eintrag übrig", !wk.some(e => /\bwod\b/i.test(e.title)));
  check("Teamup: Crossfit bestätigt", wk.filter(e => e.title === "Crossfit").every(e => e.status !== "planned"));
  const off = withSetting("teamup", false, () => eventsForWeek(mon));
  check("Teamup aus: WOD bleibt eigener Eintrag", off.some(e => e.title === "WOD") && off.some(e => e.title === "Crossfit"));
  const other = withSetting("teamupWords", "XYZ", () => eventsForWeek(mon));
  check("Teamup: andere Stichwörter", other.some(e => e.title === "WOD"));

  // Workout of the Day (btwb.js): Kopf, Übungszeilen, Teile, Pfund in kg, welcher Termin welches Workout zeigt
  eq("WOD: Tabata", wodHead('"Tabata" - Shuttle Runs, Rows : 16 x 2 mins / 20 secs'), { type: "Tabata", dur: "37 min", sub: "16 Intervalle: 2 min Arbeit, 20 s Pause" });
  eq("WOD: E2MOM", wodHead("Every 2 mins for 10 mins: Bench Press"), { type: "E2MOM", dur: "10 min", sub: "alle 2 min, 5 Runden" });
  eq("WOD: EMOM ohne „alle 1 min“", wodHead("Every 1 min for 6 mins: Depth Drops").sub, "6 Runden");
  eq("WOD: Alt EMOM nimmt den Takt aus der ersten Zeile", wodHead("Alt EMOM 30 mins: Power Cleans", "Every 2 mins for 30 mins, alternating between:"), { type: "E2MOM", dur: "30 min", sub: "alle 2 min, abwechselnd" });
  eq("WOD: Kürzel FT, RFT, RFQ", ["FT: A", "5 RFT: A", "3 RFQ: A"].map(n => [wodHead(n).type, wodHead(n).sub || ""]), [["For Time", ""], ["For Time", "5 Runden"], ["For Quality", "3 Runden"]]);
  eq("WOD: Wiederholungsschema", wodHead("15-12-9-6-3: Push Press"), { type: "For Time", sub: "15-12-9-6-3 Wdh." });
  eq("WOD: Hero-WOD behält den Namen", wodHead("Roy").type, "Roy");
  eq("WOD: Zeile mit Last und Dezimalkomma", wodLine("9 Sumo Deadlift High-pulls, 52.5/35 kg"), { rep: "9", name: "Sumo Deadlift High-pulls", ld: "52,5/35 kg" });
  eq("WOD: Strecke vorn", wodLine("Run, 400 m"), { rep: "400 m", name: "Run", ld: "" });
  eq("WOD: Satz im Krafttraining", wodLine("Deadlift 5x3 at 75% 1RM"), { rep: "5×3", name: "Deadlift", ld: "75 % 1RM" });
  eq("WOD: Pause und „dann“", [wodLine("Rest 1 min").name, wodLine("-- then --").kind], ["Pause 1 min", "sep"]);
  eq("WOD: Pfund in kg je Gerät", [lbsKg(225), lbsKg(155), lbsKg(50, "Dumbbell Snatch"), lbsKg(35, "Dumbbell Snatch"), lbsKg(53, "Kettlebell Swing"), lbsKg(35, "Kettlebell Swing"), lbsKg(20, "Wall Ball"), lbsKg(14, "Wall Ball")], [102.5, 70, 22.5, 15, 24, 16, 9, 6]);
  eq("WOD: Pfund in der Zeile", wodLine("15 Deadlifts, 225/155 lbs").ld, "102,5/70 kg");
  eq("WOD: Pood in kg", wodLine("10 Kettlebell Swings, 1.5/1 pood").ld, "24/16 kg");
  eq("WOD: Hero-WOD mit Art aus der Beschreibung", wodHead("Jack", "Complete as many rounds as possible in 20 mins of:"), { type: "Jack", dur: "20 min", sub: "AMRAP" });
  { const [a, b] = parseWod([{ name: "Deadlift : 5x3 at 75% 1RM", desc: "Deadlift 5x3 at 75% 1RM\n\nRest as needed between sets." }, { t: "Teams of 2, 12 Days", name: "Chipper: A", desc: "For time:\n2 Push Press, 42.5/30 kg\n3 Front Squats, 42.5/30 kg\n10 Box Jumps, 24/20 in\n11 Box Step-ups, 30/24 in" }]);
    eq("WOD: Teile mit Buchstaben, Hinweis nach Leerzeile", [a.key, a.type, a.note, b.key], ["A", "Kraft", "Rest as needed between sets.", "B"]);
    eq("WOD: vom Titel nur „Teams of 2“", b.sub, "auf Zeit · Teams of 2");
    eq("WOD: gleiche Last nur beim ersten Mal", b.lines.map(l => l.ld), ["42,5/30 kg", "", "24/20 in", "30/24 in"]);
    eq("WOD: ein Teil ohne Buchstaben", parseWod([{ name: "FT: A", desc: "For time:\n1 Burpee" }])[0].key, ""); }
  eq("WOD: Lebensgeschichte bei Hero-WODs fällt weg", ["U.S. Army Staff Sgt. Sean M. Flannery, 29, of Wyomissing, Pennsylvania, assigned to …", "Rest 1:30 between each round U.S. Army First Sergeant Michael \"Hammer\" Bordelon, 37, of Morgan City", "Boston firefighter Michael Kennedy, 33, of Boston, Massachusetts, died fighting a fire.", "Rest 2:30 between sets.", "Time cap: 35 mins", "On Nov. 5 at 1:34 p.m., a terrorist named Major Nidal Hasan attacked fellow soldiers.", "Log your total reps completed for each movement. On July 7, 2016, a sniper coordinated an ambush.", "Each burpee terminates with a jump 1 ft above max standing reach. Maplewood, Missouri, firefighter, Ryan Hummert, 22, was killed.", "Oakland SWAT Sergeant Daniel Sakai, age 35, was killed.", "In honor of USAF SSgt Timothy P. Davis, 28, who was killed.", "Time cap: 16 mins ♀ 65, 75, 85 lb (29, 34, 38 kg)"].map(heroNote), ["", "Rest 1:30 between each round", "", "Rest 2:30 between sets.", "Time cap: 35 mins", "", "Log your total reps completed for each movement.", "Each burpee terminates with a jump 1 ft above max standing reach.", "", "", "Time cap: 16 mins ♀ 65, 75, 85 lb (29, 34, 38 kg)"]);
  eq("Teamup: Kursart (WOD und TeamWOD zu Crossfit, Endurance getrennt)", ["WOD", "TeamWOD", "Endurance WOD", "Yoga", "Open Gym"].map(name => [classKind(name, "crossfit"), classKind(name, "endurance"), classKind(name, "yoga")]), [[true, false, false], [true, false, false], [false, true, false], [false, false, true], [false, false, false]]);
  const val = s => { const r = parseResult(s); return r && [r.k, r.v]; };
  eq("Ranking: Ergebnisse lesen", ["36 mins 54 secs", "1 hour 2 mins", "4 rounds + 8 Burpees + 3 Rows | 222 reps", "10.8 rounds", "346 reps | 54 + 88", "277.5 kg | 90 kg, 95 kg, and 92.5 kg", "Completed | 50 kg, 55 kg, and 60 kg"].map(val), [["time", -2214], ["time", -3720], ["rounds", 40011], ["rounds", 108000], ["reps", 346], ["load", 95], ["load", 60]]);
  eq("Ranking: ohne Wert zählt nicht", ["Completed", "0 secs", " reps | ", "", null].map(parseResult), [null, null, null, null, null]);
  { const rows = [["A", "10 mins", 1, 0], ["B", "9 mins 5 secs", 1, 1], ["C", "436 reps", 1, 0], ["D", "10 mins", 1, 0], ["E", "8 mins", 0, 0]];
    eq("Ranking: Rx für sich, Zeit vor Zeitlimit, gleicher Wert gleicher Platz", rankList(rows, 1).map(r => r.rank + r.name), ["1B", "2A", "2D", "4C"]);
    eq("Ranking: Scaled für sich", rankList(rows, 0).map(r => r.rank + r.name), ["1E"]); }
  { const pg = '<div class="btwb_webwidget" data-track_ids=123,456></div><script id="btwb_config" data-api_key=abcd1234efgh></script>';
    eq("BTWB: Schlüssel und Track aus der Seite, mit und ohne Anführungszeichen", [parseBtwbPage(pg), parseBtwbPage("<i data-track_ids='7, 8' data-api_key=\"abcd-1234_x\">")], [{ key: "abcd1234efgh", track: "123,456" }, { key: "abcd-1234_x", track: "7,8" }]); }
  eq("Ranking: nur Männer", rankList([["A", "10 mins", 1, 0], ["B", "9 mins", 1, 0]], 1, "m", n => n === "A" ? "m" : "w").map(r => r.rank + r.name), ["1A"]);
  { const li = (d, res, desc) => `<li class="workout_session"><span class="user_name"><a>Test Eins</a></span><span class="post-privacy-text"> ${d} </span><div class="item_title"><a>DT</a> : <b><a>${res}</a></b></div><div class="workout-description">${desc}</div></li>`;
    const p = { ...parsePast(`<ul id="workout-history-list">${li("November 03, 2024", "12 mins 50 secs | Not Rx&#39;d", "12 Deadlifts, 50 kg\n9 Cleans, 50 kg")}${li("November 16, 2025", "515 reps | Rx&#39;d", "5 A, 60 kg\n5 B, 70 kg")}${li("November 20, 2025", "Completed | Rx&#39;d", "")}</ul>`), days: { "2024-11-03": [["A", "10 mins", 1, 0], ["B", "11 mins", 1, 0]] } };
    eq("Letztes Mal: Verlauf lesen, neueste zuerst, Last nur bei einer einzigen", p.list, [["2025-11-20", "Completed", 1, ""], ["2025-11-16", "515 reps", 1, ""], ["2024-11-03", "12 mins 50 secs", 0, "50 kg"]]);
    eq("Letztes Mal: jüngstes mit Wert vor dem Tag, nie der Tag selbst", ["2026-01-01", "2025-11-16", "2024-11-03"].map(k => lastTime(p, k)?.d), ["2025-11-16", "2024-11-03", undefined]);
    eq("Letztes Mal: fehlt man in der Rangliste, kommt man dazu", lastTime(p, "2025-01-01").rows.length, 3);
    const last = lastTime(p, "2026-01-01"), rows = [["A", "9 mins", 1, 0]];
    eq("Letztes Mal: nur ohne Ergebnisse des Tages im Ranking", [withPast([{ last }, {}]).map(x => x.old), withPast([{ last }, { rows }]).map(x => [x.old, !!x.rows])], [["2025-11-16", undefined], [[undefined, false], [undefined, true]]]);
    eq("Letztes Mal: Nummer des Workouts", [workoutId("https://www.beyondthewhiteboard.com/workouts/2395-dt?sd=1"), workoutId("")], ["2395", ""]); }
  eq("WOD: welcher Termin", ["Crossfit", "Endurance", "WOD", "Yoga"].map(title => wodKind({ title, day: new Date() })), ["crossfit", "endurance", "crossfit", ""]);

  // Teamup-Feed (iCal): lesen, Platzhalter ersetzen, bestätigen
  const ICS = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:e1\r\nDTSTART:20261119T100000\r\nDTEND:20261119T110000\r\nLOCATION:Halle (Str. 1\\, Berlin\\,\r\n  DE)\r\nSUMMARY:WOD\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:e2\r\nDTSTART:20261120T230000\r\nDTEND:20261121T010000\r\nSUMMARY:Nacht\r\nEND:VEVENT\r\nEND:VCALENDAR";
  const parsed = parseIcs(ICS), feedBefore = FEED, snapBefore = snap();
  eq("Feed: Einträge gelesen", parsed.map(x => x.title), ["WOD", "Nacht"]);
  eq("Feed: Ort entschlüsselt, gefaltete Zeile", parsed[0].loc, "Halle (Str. 1, Berlin, DE)");
  eq("Feed: Z bedeutet UTC", parseIcs("BEGIN:VEVENT\r\nDTSTART:20261117T170000Z\r\nEND:VEVENT")[0].s, Date.UTC(2026, 10, 17, 17, 0, 0));
  EXTRA.push({ title: "Crossfit", calendar: "Sport", date: "2026-11-19", start: "10:00", end: "11:00", status: "planned" }, { title: "Crossfit", calendar: "Sport", date: "2026-11-20", start: "10:00", end: "11:00", status: "planned" });
  setFeed(parsed);
  const fw = withSetting("teamupStudio", "https://goteamup.com/p/1-beispiel/c/schedule", () => withSetting("teamupUrl", "https://example.invalid/feed.ics", () => eventsForWeek(mon)));
  const cf = (w, day) => w.find(e => e.title === "Crossfit" && isoDay(e.day) === day && e.start === "10:00");
  check("Feed: Anmeldung bestätigt den eigenen Termin", cf(fw, "2026-11-19") && cf(fw, "2026-11-19").status === undefined, "Donnerstag 10:00 bleibt offen");
  eq("Feed: bestätigter Termin ist angemeldet (booked), offener nicht", [cf(fw, "2026-11-19")?.booked, cf(fw, "2026-11-20")?.booked], [true, undefined]);
  eq("Feed: bestätigter Termin behält Ort und Link des eigenen Termins (nichts aus Teamup)", [cf(fw, "2026-11-19")?.link, cf(fw, "2026-11-19")?.booked], [undefined, true]);
  check("Feed: ohne Anmeldung bleibt der Termin offen", cf(fw, "2026-11-20")?.status === "planned", "Freitag 10:00 ist nicht mehr offen");
  check("Feed: Platzhalter-WODs ersetzt", !fw.some(e => /\bwod\b/i.test(e.title)));
  const nacht = fw.filter(e => e.title === "Nacht").map(e => `${isoDay(e.day)} ${e.start}-${e.end}`);
  eq("Feed: über Mitternacht je Tag geteilt", nacht, ["2026-11-20 23:00-24:00", "2026-11-21 00:00-01:00"]);
  check("Feed: ohne Adresse unverändert", !withSetting("teamupUrl", "", () => eventsForWeek(mon)).some(e => e.title === "Nacht"));
  { // Sport-Termine mit eigenen Teamup-Titeln (importiert oder selbst angelegt) sind offen, nur die mit passender Anmeldung bestätigt (weit in der Zukunft, damit "vergangen" nie zutrifft)
    const m30 = parseDay("2030-01-07");
    EXTRA.push({ title: "Crossfit", calendar: "Sport", date: "2030-01-08", start: "10:00", end: "11:00", ics: "t1" }, { title: "Crossfit", calendar: "Sport", date: "2030-01-09", start: "10:00", end: "11:00", ics: "t2" }, { title: "Crossfit", calendar: "Sport", date: "2030-01-10", start: "10:00", end: "11:00" });
    setFeed(parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:z1\r\nDTSTART:20300108T100000\r\nDTEND:20300108T110000\r\nSUMMARY:WOD\r\nEND:VEVENT\r\nEND:VCALENDAR"));
    const w30 = withSetting("teamupUrl", "https://example.invalid/feed.ics", () => eventsForWeek(m30)), st = d => w30.find(e => e.title === "Crossfit" && isoDay(e.day) === d)?.status;
    eq("Import + Feed: mit Anmeldung bestätigt, ohne offen, auch selbst angelegte (z. B. verschoben) offen", [st("2030-01-08"), st("2030-01-09"), st("2030-01-10")], [undefined, "planned", "planned"]);
    eq("Alarme: nur bestätigte Anmeldungen entfernen ihre Meldung", withSetting("teamupUrl", "https://example.invalid/feed.ics", () => withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", () => signedUp(new Date(2030, 0, 7, 8)))), ["2030-01-08|10:00"]);
    { // Anmeldung ohne eigenen Termin: die App legt ihn an (WOD → Crossfit), danach bestätigt; ein zweiter Abruf legt nichts doppelt an
      const n0 = EXTRA.length, adopted = getSetting("feedAdopted");
      const f2 = parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:z9\r\nDTSTART:20300112T063000\r\nDTEND:20300112T073000\r\nSUMMARY:WOD\r\nEND:VEVENT\r\nEND:VCALENDAR");
      setFeed(f2);
      const n1 = withSetting("teamupUrl", "https://example.invalid/feed.ics", () => adoptFeed(f2)), n2 = withSetting("teamupUrl", "https://example.invalid/feed.ics", () => adoptFeed(f2));
      const w = withSetting("teamupUrl", "https://example.invalid/feed.ics", () => eventsForWeek(m30)).filter(e => isoDay(e.day) === "2030-01-12" && e.start === "06:30");
      eq("Feed: Anmeldung ohne eigenen Termin wird zu Crossfit, angemeldet, einmal", [n1, n2, w.map(e => [e.title, e.booked, !!e.feed])], [1, 0, [["Crossfit", true, false]]]);
      EXTRA.splice(n0); setSetting("feedAdopted", adopted);
    }
    { // Anmeldung, deren eigener Termin verschoben wurde: der Teamup-Eintrag zeigt keinen Ort aus Teamup; ein eigener Termin darüber (Bearbeiten) nimmt ihn auf
      const n0 = EXTRA.length, f3 = parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:z7\r\nDTSTART:20300111T110000\r\nDTEND:20300111T120000\r\nLOCATION:Halle\r\nSUMMARY:WOD\r\nEND:VEVENT\r\nEND:VCALENDAR");
      setFeed(f3);
      EXTRA.push({ title: "Crossfit", calendar: "Sport", date: "2030-01-11", start: "12:45", end: "13:45", feedUid: f3[0].uid }); // verschoben
      const at11 = () => withSetting("teamupUrl", "https://example.invalid/feed.ics", () => eventsForWeek(m30)).filter(e => isoDay(e.day) === "2030-01-11" && e.start === "11:00");
      const raw = at11();
      EXTRA.push({ title: "Crossfit", calendar: "Sport", date: "2030-01-11", start: "11:00", end: "12:00", feedUid: f3[0].uid, notify: 15 }); // wie nach „Bearbeiten“ gespeichert
      eq("Feed: Anmeldung ohne eigenen Termin ohne Ort/Link aus Teamup; eigener Termin darüber ist angemeldet",
        [raw.map(e => [e.title, !!e.feed, e.loc === "Halle", /goteamup/.test(e.link || "")]), at11().map(e => [e.title, !!e.feed, e.booked, e.notify])],
        [[["WOD", true, false, false]], [["Crossfit", false, true, 15]]]);
      EXTRA.splice(n0);
    }
    EXTRA.push({ title: "Yoga", calendar: "Sport", date: "2030-01-09", start: "18:00", end: "19:00", ics: "t3" }, { title: "Laufen", calendar: "Sport", date: "2030-01-09", start: "18:00", end: "19:00", ics: "t4" });
    const w2 = withSetting("teamupUrl", "https://example.invalid/feed.ics", () => eventsForWeek(m30));
    eq("Import + Feed: Yoga offen, andere Titel normal", ["Yoga", "Laufen"].map(t => w2.find(e => e.title === t)?.status), ["planned", undefined]);
  }
  setFeed(feedBefore); restoreSnap(snapBefore);

  eq("Links in Apps: Teamup-Kurs, Stundenplan, BTWB, sonst nichts", [
    teamupAppUrl("https://goteamup.com/p/123-studio/e/456-wod/"), teamupAppUrl("https://goteamup.com/p/123/e/456/"), teamupAppUrl("https://goteamup.com/p/123-studio/"), teamupAppUrl("https://example.com/p/1/"), teamupAppUrl("https://goteamup.com/p/123-studio/c/schedule?e=789&date=2026-12-21"),
    appTarget("https://beyondthewhiteboard.com/")?.pkg, appTarget("https://www.goteamup.com/p/9/")?.url, appTarget("https://maps.google.com/")],
    ["teamup:///business/123/schedule/event/456", "teamup:///business/123/schedule/event/456", "teamup:///business/123/schedule", null, "teamup:///business/123/schedule/event/789", "com.beyondthewhiteboard.johnnyutah", "teamup:///business/9/schedule", null]);
  { // Über Mitternacht: ein Eintrag, zwei Teile (bis 24:00, ab 00:00), Alarm nur zum Beginn, Ziehen verschiebt den ganzen Termin
    const n0 = EXTRA.length, x = { title: "Nachtschicht", calendar: "Arbeit", date: "2030-01-15", start: "23:00", end: "10:00", notify: 10 };
    EXTRA.push(x);
    const parts = eventsForWeek(new Date(2030, 0, 14)).filter(e => e.title === "Nachtschicht");
    eq("Über Mitternacht: zwei Teile", parts.map(e => [isoDay(e.day), e.start, e.end, !!e.cont, e.occ]), [["2030-01-15", "23:00", "24:00", false, "2030-01-15"], ["2030-01-16", "00:00", "10:00", true, "2030-01-15"]]);
    EXTRA.push({ title: "Messe", calendar: "Reisen", date: "2030-01-25", dateEnd: "2030-01-29", allDay: true, notify: [1440, 10080] });
    eq("Mehrtägig (auch über die Wochengrenze): Alarme nur zum ersten Tag", alarmPlan(new Date(2030, 0, 14, 8, 0)).filter(a => a.name === "Messe").map(a => new Date(a.at).getDate()), [18, 24]);
    EXTRA.splice(EXTRA.findIndex(x => x.title === "Messe"), 1);
    eq("Über Mitternacht: ein Alarm zum Beginn", alarmPlan(new Date(2030, 0, 14, 8, 0)).filter(a => a.name === "Nachtschicht").map(a => [a.title, a.body]), [["Nachtschicht in 10 Minuten", "23:00–10:00 Uhr"]]);
    const cont = parts[1], first = parts[0];
    eq("Über Mitternacht: Ziehen und Länge", [nightMove(cont, new Date(2030, 0, 16), 60), nightMove(first, new Date(2030, 0, 17), 20 * 60), nightMove(cont, new Date(2030, 0, 16), 0, 8 * 60), nightMove(first, new Date(2030, 0, 15), 23 * 60, 1440), nightMove(first, new Date(2030, 0, 15), 13 * 60)],
      [{ date: "2030-01-16", start: "00:00", end: "11:00" }, { date: "2030-01-17", start: "20:00", end: "07:00" }, { date: "2030-01-15", start: "23:00", end: "08:00" }, { date: "2030-01-15", start: "23:00", end: "24:00" }, { date: "2030-01-15", start: "13:00", end: "24:00" }]);
    eq("Über Mitternacht: 00:00 als Ende bleibt am selben Tag", [isNight({ start: "23:00", end: "00:00" }), isNight({ start: "23:00", end: "10:00" })], [false, true]);
    EXTRA.splice(n0);
  }
  { // Vorlage über Mitternacht abgelegt: endet am nächsten Tag statt um 24:00
    const n0 = EXTRA.length, before = snap();
    planTemplate({ title: "Nachtschicht", calendar: "Arbeit", dur: 600 }, parseDay("2030-02-04"), 1200);
    const x = EXTRA[n0], w = eventsForWeek(parseDay("2030-02-04")).filter(e => e.title === "Nachtschicht").map(e => `${isoDay(e.day)} ${e.start}-${e.end}`);
    eq("Vorlage 10 h auf 20 Uhr: 20:00–06:00, über zwei Tage", [x?.start, x?.end, w], ["20:00", "06:00", ["2030-02-04 20:00-24:00", "2030-02-05 00:00-06:00"]]);
    restoreSnap(before);
  }
  { // Suche: „wichtig“ in jeder Sprache findet alle offenen wichtigen Tasks, auch mit Uhrzeit weit weg
    const add = [{ id: "imp1", title: "Eins", important: true, list: TASK_LISTS[0] }, { id: "imp2", title: "Zwei", important: true, list: TASK_LISTS[0], due: isoDay(addDays(new Date(), 500)), time: "10:00" }, { id: "imp3", title: "Drei", list: TASK_LISTS[0] }, { id: "imp4", title: "Vier", important: true, done: true, list: TASK_LISTS[0] }];
    TASKS.push(...add); const idx = buildSearchIndex(), ids = w => idx.filter(x => searchHit(x, [w])).map(x => x.e.task?.id).filter(x => /^imp/.test(x || "")).sort().join();
    eq("Suche: „wichtig“, „important“, „חשוב“", ["wichtig", "important", "חשוב", "wichtige", "wi"].map(ids), ["imp1,imp2", "imp1,imp2", "imp1,imp2", "imp1,imp2", ""]);
    add.forEach(t => TASKS.splice(TASKS.indexOf(t), 1));
  }
  { // Suche: wiederkehrende Aufgabe nur mit dem nächsten Vorkommen, wiederkehrender Termin mit jedem
    const n0 = TASKS.length, e0 = EXTRA.length, d = isoDay(addDays(new Date(), 3));
    TASKS.push({ id: "tSuch", title: "Suchshake", due: d, time: "18:00", repeat: "weekly" });
    EXTRA.push({ title: "Suchtermin", calendar: "Privat", date: d, start: "09:00", end: "10:00", repeat: "weekly" });
    const ix = buildSearchIndex(), hits = t => ix.filter(x => x.title === t).map(x => isoDay(x.e.day));
    EXTRA.push({ title: "Suchalt", calendar: "Privat", date: isoDay(addDays(new Date(), -60)), start: "09:00", end: "10:00", repeat: "weekly", until: isoDay(addDays(new Date(), -20)) });
    const ix2 = buildSearchIndex(), h2 = t => ix2.filter(x => x.title === t).map(x => isoDay(x.e.day));
    eq("Suche: wiederkehrende Aufgabe und Termin je einmal (nächstes Vorkommen), beendete Serie mit dem letzten", [hits("suchshake"), h2("suchtermin"), h2("suchalt").length, h2("suchalt")[0] <= isoDay(addDays(new Date(), -20))], [[d], [d], 1, true]);
    TASKS.splice(n0); EXTRA.splice(e0);
  }
  { // Zwei gleichnamige Tasks zur selben Zeit (auch ausgeblendete): je ein Alarm
    const n0 = TASKS.length;
    TASKS.push({ id: "tA", title: "Shake", due: "2030-01-15", time: "17:45", inCal: false }, { id: "tB", title: "Shake", due: "2030-01-15", time: "17:45", inCal: false });
    const plan = alarmPlan(new Date(2030, 0, 14, 8, 0)), ids = plan.filter(a => a.name === "Shake").map(a => a.id);
    eq("Alarme: gleichnamige Tasks zur selben Zeit getrennt", [ids.length, new Set(ids).size], [2, 2]);
    eq("Alarme: jeder hat Kalender und Kanal (sonst bricht das Planen ab)", plan.filter(a => typeof a.cal !== "string" || !a.ch).length, 0);
    TASKS.push({ id: "tC", title: "Steuer", due: "2030-01-15", time: "09:00", important: true });
    const st = alarmPlan(new Date(2030, 0, 14, 8, 0)).filter(a => a.task === "tC" || a.task === "tA");
    eq("Alarme: Task wichtig/unwichtig und eigenes Symbol (Pfad) für den Kreis", st.map(a => [a.task, a.imp, Array.isArray(a.ic) && a.ic.length === 3 && typeof a.ic[2] === "string"]), [["tC", true, true], ["tA", false, true]]);
    TASKS.splice(n0);
  }
  { // Termin-Meldungen über TaskAlarms.java: Knöpfe als Liste, Farbe des Kalenders, Kanal; Teamup „Anmelden“; ohne Kalender Koralle
    const hex = () => "#4fb3bb";
    eq("Java-Meldung: Termin mit Videolink und Telefon", nativeItem({ id: 1, at: 2, title: "T", body: "B", cal: "Privat", ch: "termine", urls: { join: "https://meet.google.com/x", call: "tel:123" }, act: "join-call", day: "2030-01-15", start: "09:00", name: "T", ic: [1, 1, "M0 0"] }, hex),
      { id: 1, at: 2, title: "T", body: "B", color: "#4fb3bb", ic: [1, 1, "M0 0"], ch: "termine", acts: [{ k: "join", url: "https://meet.google.com/x" }, { k: "call", url: "tel:123" }], day: "2030-01-15", start: "09:00", name: "T", end: 0 });
    eq("Java-Meldung: Teamup und „Hiutu kurz öffnen“", [nativeItem({ act: "signup", url: "u", cal: "Sport", ch: "teamup" }, hex).acts, nativeItem({ cal: "", ch: "termine", act: "" }, hex).color, nativeItem({ cal: "", ch: "termine", act: "" }, hex).acts],
      [[{ k: "signup", url: "u" }], "#e2506a", []]);
    const d = new Date(2030, 0, 15), at = (dd, h, m) => new Date(2030, 0, dd, h, m).getTime();
    eq("Termin-Ende: mit Uhrzeit, über Mitternacht, ganztägig", [eventEnd({ day: d, start: "09:30", end: "10:30" }), eventEnd({ day: d, start: "22:00", night: true, extra: { end: "01:00" } }), eventEnd({ day: d, allDay: true })],
      [at(15, 10, 30), at(16, 1, 0), at(16, 0, 0)]);
    eq("Terminmeldung: verschwindet zum Ende, Ausnahmen bleiben; umgestellt umgekehrt",
      withSetting("evKeepX", ["Zahnarzt"], () => [withSetting("evHide", undefined, () => [keepsAfterEnd("Meeting"), keepsAfterEnd(" zahnarzt ")]), withSetting("evHide", false, () => [keepsAfterEnd("Meeting"), keepsAfterEnd("Zahnarzt")])]),
      [[false, true], [true, false]]);
    eq("Zeitrad nur Stunden (Tag im Plan): ein Rad 0–24, 24 gewählt; sonst Stunde und Minute",
      (() => { const w = document.createElement("div"); w.innerHTML = wheelHTML("24:00", 25); const v = document.createElement("div"); v.innerHTML = wheelHTML("09:35"); return [w.querySelectorAll(".tp-col").length, w.querySelector(".is-sel").dataset.v, w.querySelector(".tp-col").children.length / 9, v.querySelectorAll(".tp-col").length, [...v.querySelectorAll(".is-sel")].map(x => x.dataset.v)]; })(),
      [1, "24", 25, 2, ["9", "35"]]);
    { // Person im Titel (contacts.js)
      const c = { n: "Tatjana Lerchbaumer", tel: [["Mobil", "0171 3920011"], ["Privat", "030 23125011"]], mail: [["Privat", "tatjana@example.com"]], ort: [] }, N = c.n;
      eq("Kontakte: Art nach Titel", [N + " anrufen", N + " zurückrufen", N + " mailen", "E-Mail an " + N, "Essen bei " + N, "bei " + N + " anrufen", "Geschenk für " + N, "Call " + N, "Ring für " + N].map(t => whoKind(t, N)), ["tel", "tel", "mail", "mail", "ort", "tel", "", "tel", ""]);
      const kinds = { tel: ["Ruf {} an", "{} per WhatsApp schreiben", "SMS an {}", "{} Bescheid geben", "{} zum Geburtstag gratulieren", "Mit {} telefonieren"], mail: ["{} antworten", "{} die Unterlagen schicken", "Rechnung an {}", "{} zurückschreiben", "Paket: {} mailen"],
        ort: ["Brief an {}", "Postkarte schreiben an {}", "{} Blumen schicken", "Päckchen für {}", "Zu {} fahren", "Kuchen zu {} bringen", "Bei {} vorbeischauen", "Schlüssel bei {} abgeben", "Geburtstagskarte schreiben {}"], "": ["Geschenk für {}", "Konzertkarten mit {}", "{} fragen"] };
      eq("Kontakte: Synonyme", Object.entries(kinds).flatMap(([k, l]) => l.map(t => t.replace("{}", N)).filter(t => whoKind(t, N) !== k).map(t => `${t} → ${whoKind(t, N) || "nichts"}`)), []);
      eq("Kontakte: von Hand gewählte Art bleibt", whoOf(contactOf(whoOf({ ...c, pick: "mail" }, N + " anrufen")), N + " anrufen"), { n: N, k: "mail", v: "tatjana@example.com", l: "Privat", m: 1 });
      eq("Kontakte: Brief und Paket ohne Knopf Route", ["Brief an ", "Besuch bei "].map(t => Object.keys(noticeActs({ title: t + N, extra: { who: { n: N, k: "ort", v: "Musterweg 12" } } })).join()), ["", "route"]);
      eq("Kontakte: Wort im Namen zählt nicht", whoKind("Geschenk für Anna Call", "Anna Call"), "");
      eq("Kontakte: @ nur am Wortanfang vor dem Cursor", [atQuery("@Tat"), atQuery("Mit @Tatjana K"), atQuery("a@b.de"), atQuery("@ Tat"), atQuery("@Tat anrufen", 4), atQuery("Tat")], [{ at: 0, q: "Tat" }, { at: 4, q: "Tatjana K" }, null, null, { at: 0, q: "Tat" }, null]);
      eq("Kontakte: gespeichert wird nur die passende Angabe", [whoOf(c, N + " anrufen"), whoOf(c, "Essen bei " + N), whoOf(c, "Jemanden anrufen")], [{ n: N, k: "tel", v: "0171 3920011", l: "Mobil" }, { n: N }, undefined]);
      eq("Kontakte: gespeicherte Form bleibt beim Bearbeiten gleich", whoOf(contactOf(whoOf(c, N + " mailen")), N + " mailen"), { n: N, k: "mail", v: "tatjana@example.com", l: "Privat" });
      eq("Kontakte: Knöpfe der Meldung", [{ task: { who: whoOf(c, N + " anrufen") } }, { extra: { who: whoOf(c, N + " mailen") } }, { extra: { who: { n: N, k: "ort", v: "Musterweg 12, Berlin" } } }, { loc: "030 1234567", extra: { who: whoOf(c, N + " anrufen") } }].map(noticeActs),
        [{ call: "tel:01713920011" }, { mail: "mailto:tatjana@example.com" }, { route: "https://www.google.com/maps/dir/?api=1&destination=Musterweg%2012%2C%20Berlin" }, { call: "tel:0301234567" }]);
      eq("Java-Meldung: Task mit Person bekommt den Knopf", nativeItem({ task: "t1", act: "call", urls: { call: "tel:1" } }).acts, [{ k: "call", url: "tel:1" }]);
    }
    eq("Java-Meldung: Teamup mit Direktanmeldung bucht ohne Link", (x => [x.acts, x.book])(nativeItem({ act: "signup", url: "u", cal: "Sport", ch: "teamup", book: { id: 7, kind: "crossfit" } }, hex)), [[{ k: "book", url: "u" }], { id: 7, kind: "crossfit" }]);
    eq("Java-Meldung: Ende wird mitgeschickt", nativeItem({ ch: "termine", end: 123 }, hex).end, 123);
    eq("Java-Meldung: Task mit Farbe nach Wichtigkeit", [nativeItem({ task: "t1", imp: true }).color, nativeItem({ task: "t2" }).color], [NOTIF_HEX.rose, NOTIF_HEX.grey]);
  }
  eq("Dienste halten 30 Tage vor", ["2026-11-24", "2026-11-25", "2026-12-25", "2027-01-05"].map(k => kept(k, new Date(2026, 11, 25))), [false, true, true, true]);
  eq("BTWB angemeldet: Männer und Frauen von der Ergebnis-Seite, leere Plätze fallen weg", parseResultPage(`<ul class="leaderboard"><li><span class="user_name">Nicht Dabei</span></li></ul><div id="list-results"><ul class="leaderboard x"><li><a class="user_name"> Ben A. </a></li><li><a class="user_name">Eva &amp; Co</a></li></ul><ul class="leaderboard"><li></li><li><a class="user_name">Ida B.</a></li></ul></div>`),
    [["Ben A.", "m"], ["Eva & Co", "w"], ["Ida B.", "w"]]);
  eq("Männer/Frauen getrennt erst, wenn höchstens jeder Zehnte unbekannt ist", [[0, 0], [10, 1], [10, 2], [5, 1], [16, 10]].map(([n, u]) => enoughKnown(Array.from({ length: n }, (_, i) => i), i => i < u ? "" : "m")), [true, true, false, false, false]);
  eq("WOD: zwei Angaben, erst Männer, dann Frauen", ["60/42,5 kg", "Row, 250/200 m", "15/12", "10/15 kg", "1/2/3", ""].map(x => [forSex(x, "m"), forSex(x, "w"), forSex(x, "")]),
    [["60 kg", "42,5 kg", "60/42,5 kg"], ["Row, 250 m", "Row, 200 m", "Row, 250/200 m"], ["15", "12", "15/12"], ["10/15 kg", "10/15 kg", "10/15 kg"], ["1/2/3", "1/2/3", "1/2/3"], ["", "", ""]]);
  { // Kein Kurs zur Uhrzeit: nur offene Crossfit/Endurance/Yoga, nur wenn der Tag geladen ist und kein Kurs der Art zur Startzeit
    const d = new Date(2030, 0, 15), at = h => new Date(2030, 0, 15, h).getTime();
    const ev = (title, start, status = "planned") => ({ title, calendar: "Sport", day: d, start, status });
    const r = withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", () => {
      const before = noClass(ev("Crossfit", "15:00"));
      setClassesDay("2030-01-15", [{ id: 1, name: "WOD", start: at(18) }, { id: 2, name: "Endurance WOD", start: at(15) }, { id: 3, name: "Yoga", start: at(19) }]);
      return [before, ...[ev("Crossfit", "15:00"), ev("Crossfit", "18:00"), ev("Endurance", "15:00"), ev("Yoga", "15:00"), ev("Yoga", "19:00"), ev("Crossfit", "15:00", null), ev("Zahnarzt", "15:00")].map(noClass), [ev("Crossfit", "18:00", "done"), ev("Crossfit", "15:00", "done"), ev("Zahnarzt", "18:00", null)].map(e => { const list = [{ title: "Essen", day: d, start: e.start.replace(":00", ":30"), end: "21:00" }]; return [hasClass(e), cutTime({ ...e, end: e.start.replace(":00", ":45") }, list)]; })];
    });
    eq("Nahtlos: nie bei einem Termin mit Kurs", r.pop(), [[true, ""], [false, "15:30"], [false, "18:30"]]);
    const old = new Date(2020, 0, 15), slot = (day, k) => withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", () => { setClassesDay(k, [{ id: 1, name: "WOD", start: new Date(day).setHours(18), n: 14, max: 14, wait: 2 }]); const h = tuSlot({ title: "Crossfit", calendar: "Sport", day, start: "18:00" }); return [h.includes("14/14"), h.includes("<small>")]; });
    eq("Belegung: auch bei vergangenen Kursen, Warteliste nur vor Beginn", [slot(d, "2030-01-15"), slot(old, "2020-01-15")], [[true, true], [true, false]]);
    setClassesDay("2020-01-15", null);
    setClassesDay("2030-01-15", null);
    eq("Kein Kurs: ungeladen nichts, Crossfit 15 ja, 18 nein, Endurance 15 nein, Yoga 15 ja, 19 nein, bestätigt/anderes nein", r, [false, true, false, false, true, false, false, false]);
  }
  { // Alarme der Hülle: Vorlauf im Titel, Zeit und Ort im Text, Route-Knopf, nur im Fenster, feste IDs
    const n0 = EXTRA.length;
    EXTRA.push({ title: "Zahnarzt", calendar: "Privat", date: "2030-01-15", start: "10:00", end: "11:00", notify: [10, 1440, 14400], loc: "Hauptstr. 5 Aufgang 2, 10115 Berlin" });
    const now = new Date(2030, 0, 14, 8, 0), plan = () => alarmPlan(now).filter(a => a.name === "Zahnarzt");
    const p = plan();
    eq("Alarme: Vorlauf, Text, Knopf, Fenster", p.map(a => [a.title, a.body, a.act, new Date(a.at).getHours() + ":" + new Date(a.at).getMinutes()]),
      [["Zahnarzt morgen", "10:00–11:00 Uhr · Hauptstr. 5, 10115 Berlin", "route", "10:0"], ["Zahnarzt in 10 Minuten", "10:00–11:00 Uhr · Hauptstr. 5, 10115 Berlin", "route", "9:50"]]);
    eq("Alarme: gleiche ID beim nächsten Planen", plan().map(a => a.id), p.map(a => a.id));
    EXTRA.push({ title: "Telefonat", calendar: "Privat", date: "2030-01-15", start: "12:00", end: "12:30", notify: [10], loc: "+49 211 123456" });
    eq("Alarm mit Telefonnummer: Nummer nur im Knopf, nicht im Text", alarmPlan(now).filter(a => a.name === "Telefonat").map(a => [a.body, a.act]), [["12:00–12:30 Uhr", "call"]]);
    eq("Benachrichtigung: Knöpfe je nach Ort und Link", [{ loc: "+49 211 123456" }, { loc: "https://zoom.us/j/1" }, { loc: "Hauptstr. 5, Berlin", link: "https://meet.google.com/x" }, { loc: "https://example.org" }].map(e => Object.keys(noticeActs(e))), [["call"], ["join"], ["join", "route"], []]);
    EXTRA.splice(n0);
  }
  { // Widget: „Rückgängig“ nach dem Abhaken macht genau dieses „Erledigt“ rückgängig, einmalig und als Serie; sonst nichts
    const n0 = TASKS.length, d = isoDay(new Date());
    TASKS.push({ id: "tw1", title: "Einmal", due: d, list: "Alltag" }, { id: "tw2", title: "Täglich", due: d, repeat: "daily", list: "Alltag" });
    const T = id => TASKS.find(t => t.id === id), a = (task, act) => applyTaskAction({ task, occ: d, act });
    const r = [a("tw1", "reopen"), a("tw1", "done"), !!T("tw1").done, a("tw1", "reopen"), !!T("tw1").done, a("tw2", "reopen"), a("tw2", "done"), T("tw2").due > d, a("tw2", "reopen"), T("tw2").due === d];
    TASKS.splice(n0);
    eq("Aufträge: im Widget abgehakt und rückgängig", r, [false, true, true, true, false, false, true, true, true, true]);
  }
  eq("Ziehen: auch im Spalt zwischen zwei Tagen der Nachbar", [-9, 10, 51, 54, 160, 170].map(x => nearestCol([0, 55, 110].map(l => ({ left: l, right: l + 50 })), x)), [0, 0, 0, 1, 2, 2]);
  { // Tasks-Widget: anlegen, Stern, abhaken ohne Datum; Listen und Reihenfolge
    const n0 = TASKS.length, T = id => TASKS.find(t => t.id === id), a = (task, act, x = {}) => applyTaskAction({ task, occ: "", act, ...x });
    const r = [a("tl1", "add", { title: " Neu ", list: "Shopping" }), a("tl1", "add", { title: "Neu", list: "Shopping" }), a("tl2", "add", { title: "Eilig", list: "Wichtig" }), a("tl3", "add", { title: " " }), T("tl1").title, T("tl1").list, !!T("tl2").important, a("tl1", "star"), a("tl1", "star")];
    const ids = widgetTasks().filter(t => /^tl/.test(t.id)).map(t => [t.id, t.l, t.imp, t.occ, t.url]);
    r.push(a("tl1", "unstar"), !!T("tl1").important, a("tl1", "done"), !!T("tl1").done, widgetTasks().some(t => t.id === "tl1"), a("tl1", "reopen"), !!T("tl1").done);
    [..."12"].forEach(k => TASKS.splice(TASKS.indexOf(T("tl" + k)), 1));
    eq("Tasks-Widget: Aufträge", [r, TASKS.length - n0], [[true, false, true, false, "Neu", "Shopping", true, true, false, true, false, true, true, false, true, false], 0]);
    eq("Tasks-Widget: Reihenfolge und Adresse", ids, [["tl2", TASK_LISTS[0], true, "", "hiutu://task?tab=plan&id=tl2&occ="], ["tl1", "Shopping", true, "", "hiutu://task?tab=plan&id=tl1&occ="]]);
    eq("Tasks-Widget: Listen", widgetData(new Date(), 1).lists.map(l => [l.n, /^#[0-9a-f]{8}$/.test(l.c)]), ["Wichtig", ...TASK_LISTS].slice(0, 10).map(n => [n, true]));
    const extra = [..."abcdefghij"].map(k => "zz" + k); TASK_LISTS.push(...extra); const many = widgetData(new Date(), 1).lists.length; TASK_LISTS.splice(-extra.length); eq("Tasks-Widget: höchstens 10 Listen", many, 10);
  }
  { // Widget: Zeilen eines Tages (Tasks mit Uhrzeit einsortiert, ohne Uhrzeit am Ende, Abgehaktes fehlt), Adressen für die Details, Farben als #aarrggbb
    const n0 = TASKS.length, day = addDays(new Date(), 3), d = isoDay(day);
    TASKS.push({ id: "tw3", title: "Lose", due: d, list: "Alltag", important: true }, { id: "tw4", title: "Zeit", due: d, time: "00:01", list: "Alltag" }, { id: "tw5", title: "Weg", due: d, list: "Alltag", done: true });
    const rows = widgetRows(day), mine = rows.filter(r => /^tw/.test(r.id || "")), data = widgetData(new Date(), 2);
    TASKS.splice(n0);
    eq("Widget: Zeilen", mine.map(r => [r.k, r.title, r.time || "", !!r.imp, r.url]), [["task", "Zeit", "00:01", false, `hiutu://task?id=tw4&occ=${d}`], ["loose", "Lose", "", true, `hiutu://task?id=tw3&occ=${d}`]]);
    eq("Widget: Beschriftung der Suche", data.find, T("Suche"));
    { const keys = ["wgAgenda", "wgTasks"].flatMap(k => [k, k + "Search", k + "Mic", k + "Plus"]), was = keys.map(k => getSetting(k, undefined)), now = () => { const b = widgetButtons(); return b.agenda + "|" + b.list; }, look = o => { keys.forEach(k => setSetting(k, o[k])); return now(); };
      const got = [{}, { wgAgendaMic: true, wgTasksSearch: true, wgTasksPlus: true }, { wgAgendaSearch: false, wgAgendaPlus: false, wgTasksMic: false }, { wgAgenda: "mic", wgTasks: "plus" }, { wgAgenda: "none", wgTasks: "none" }].map(look);
      look({}); toggleWidgetButton("agenda", "plus"); toggleWidgetButton("list", "plus"); got.push(now()); keys.forEach((k, i) => setSetting(k, was[i]));
      eq("Widget: Knöpfe (Standard, alle, keiner, frühere Einstellung, umschalten)", got, ["search,plus|mic", "search,mic,plus|search,mic,plus", "|", "search,mic|plus", "|", "search|mic,plus"]); }
    eq("Widget: Tage und Farben", [data.days.length, data.days[0].d, Object.entries(data.colors).filter(([k, v]) => k !== "cals" && !/^#[0-9a-f]{8}$/.test(v)).length], [2, isoDay(new Date()), 0]);
  }
  { // Aufträge aus Benachrichtigungs-Knöpfen: Erledigt, Verschieben (nur einmalige), nur wenn der Task an dem Tag noch offen ist; jeder Auftrag einmal
    const n0 = TASKS.length, d = isoDay(addDays(new Date(), 2)), d1 = isoDay(addDays(new Date(), 3));
    TASKS.push({ id: "ta1", title: "Einmal", due: d, time: "09:00", list: "Alltag" }, { id: "ta2", title: "Täglich", due: d, time: "09:00", repeat: "daily", list: "Alltag" }, { id: "ta3", title: "Weg", due: d, time: "09:00", list: "Alltag" });
    const T = id => TASKS.find(t => t.id === id);
    const r = [applyTaskAction({ task: "ta1", occ: d, act: "move" }), T("ta1").due, applyTaskAction({ task: "ta1", occ: d, act: "done" }), !!T("ta1").done,
      applyTaskAction({ task: "ta2", occ: d, act: "move" }), applyTaskAction({ task: "ta2", occ: d, act: "done" }), T("ta2").due, applyTaskAction({ task: "ta2", occ: d, act: "done" }),
      takeActions([{ uid: "u-test-1", task: "ta3", occ: d, act: "done" }]), !!T("ta3").done];
    T("ta3").done = false;
    r.push(takeActions([{ uid: "u-test-1", task: "ta3", occ: d, act: "done" }]), !!T("ta3").done);
    TASKS.splice(n0);
    eq("Aufträge: verschieben, schon verschoben, täglich nur erledigen, doppelt nur einmal", r, [true, d1, false, false, false, true, d1, false, true, true, false, false]);
  }
  { // Erledigt aus der Meldung kommt erst nach dem Nachrücken an (offline über Mitternacht): gilt trotzdem; Verschieben dann nicht mehr
    const n0 = TASKS.length, y = isoDay(addDays(new Date(), -1)), today = isoDay(new Date());
    TASKS.push({ id: "tr1", title: "Gestern", due: today, carried: 1, list: "Alltag" }, { id: "tr2", title: "Gestern 2", due: today, carried: 1, list: "Alltag" });
    const T = id => TASKS.find(t => t.id === id);
    const r = [applyTaskAction({ task: "tr1", occ: y, act: "done" }), !!T("tr1").done, applyTaskAction({ task: "tr2", occ: y, act: "move" }), T("tr2").due];
    TASKS.splice(n0);
    eq("Aufträge nach dem Nachrücken: erledigt ja, verschieben nein", r, [true, true, false, today]);
  }
  eq("Wiederkehrende Tasks: am Monatsletzten bleibt Monatsletzter, sonst in kürzeren Monaten der Letzte; 29.2. → 28.2.",
    [nextDue({ repeat: "monthly" }, "2031-01-31"), nextDue({ repeat: "monthly" }, "2031-03-31"), nextDue({ repeat: "monthly" }, "2031-02-28"), nextDue({ repeat: "monthly" }, "2031-01-30"), nextDue({ repeat: "yearly" }, "2032-02-29"), nextDue({ repeat: "monthly" }, "2031-01-15"), nextDue({ repeat: "weekly" }, "2031-01-15")],
    ["2031-02-28", "2031-04-30", "2031-03-31", "2031-02-28", "2033-02-28", "2031-02-15", "2031-01-22"]);
  eq("Serie ab dem 30.: im Februar der Letzte, danach wieder der 30.", ["2031-02-28", "2031-03-30", "2031-03-31"].map(d => !!occurrenceStart({ repeat: "monthly" }, parseDay("2031-01-30"), 0, parseDay(d))), [true, true, false]);
  { // Abgleichstand erst nach bestätigtem Schreiben: geschriebene rein, gelöschte raus, Rest bleibt
    const S = { a: { v: "1", o: 0 }, b: { v: "2", o: 1 } };
    eq("Abgleich: Stand nach bestätigtem Schreiben", applyWritten(S, [{ id: "c", v: "3", o: 2 }, { id: "a", v: "1b", o: 0 }], ["b"]), { a: { v: "1b", o: 0 }, c: { v: "3", o: 2 } });
    { // Kontowechsel: Einträge und Abgleichstand des alten Kontos weg, lokaler Stand als Sicherung
      const keys = ["tasks-v2", "extra-entries", "db-items", "db-base", "db-prelink-backup"], keep = Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]));
      localStorage.setItem("db-items", "{\"tasks-v2\":{}}"); localStorage.setItem("db-base", "{}");
      resetForAccount();
      eq("Kontowechsel: neu anfangen", [localStorage.getItem("tasks-v2"), localStorage.getItem("extra-entries"), localStorage.getItem("db-items"), localStorage.getItem("db-base"), !!localStorage.getItem("db-prelink-backup")], ["[]", "[]", null, null, true]);
      keys.forEach(k => keep[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, keep[k]));
    }
    eq("Abgleich: Ausgangsstand bleibt unverändert", S.b, { v: "2", o: 1 });
  }
  { // Plan: Termin ganz vor Beginn des Rasters erscheint nicht als Block am Rasterbeginn (auch mit Mindesthöhe)
    const day = new Date(2026, 11, 22), hh = h => pad2(h) + ":00", E = (a, b) => ({ day, start: hh(a), end: hh(b), title: "X", calendar: "Arbeit" });
    const r = [E(T_START - 2, T_START - 1), E(T_START - 1, T_START + 1)].map(e => layoutDay([e], 25).map(it => [it.s, it.t]));
    eq("Plan: früher Termin fällt weg, überlappender beginnt am Raster", r, [[], [[T_START * 60, (T_START + 1) * 60]]]);
  }
  { // Plan reicht weit voraus; am Ende eine Meldung „Hiutu kurz öffnen“ (einen Tag vor dem letzten geplanten Alarm bzw. dem Ende des Zeitraums)
    const n0 = EXTRA.length;
    EXTRA.push({ title: "Täglich", calendar: "Privat", date: "2030-01-01", start: "08:00", end: "09:00", repeat: "daily", notify: 0 });
    const now = new Date(2030, 0, 14, 8, 30), t = performance.now(), full = alarmPlan(now), ms = performance.now() - t;
    const few = alarmPlan(now, 180, 11), r = few.at(-1), last = few.at(-2);
    EXTRA.splice(n0);
    eq("Alarme: weit voraus, am Ende „Hiutu kurz öffnen“", [full.length <= 400, full.filter(a => a.name === "Täglich").length > 40, few.length, r.title, r.at === last.at - 864e5, ms < 3000],
      [true, true, 11, "Hiutu kurz öffnen", true, true]);
  }
  { // Teamup-Meldung: Yoga wie Crossfit, zum Anmeldestart des Kurses (nicht fest 10 Tage), in jedem Kalender, mit Titelzusatz, doppelt eingetragen; schon offene einmal sofort
    setPattern(TEST_PATTERN.map(() => [])); // das Muster hat sonntags selbst ein Yoga um 12:45
    const at = (d, h, m) => new Date(2030, 0, d, h, m).getTime(), studio = "https://goteamup.com/p/42-x/c/schedule", cls = opens => setClassesDay("2030-01-20", [{ id: 5, name: "Yoga", start: at(20, 12, 45), n: 1, max: 14, opens }]);
    const go = (list, fn) => { const n0 = EXTRA.length; EXTRA.push(...list.map(x => ({ title: "Yoga", calendar: "Sport", date: "2030-01-20", start: "12:45", end: "13:30", ...x }))); try { return withSetting("teamupStudio", studio, () => withSetting("teamupUrl", "https://example.invalid/feed.ics", fn)); } finally { EXTRA.splice(n0); } };
    const plan = list => go(list, () => alarmPlan(new Date(2030, 0, 8, 8, 0)).filter(a => a.ch === "teamup").map(a => `${a.title} ${new Date(a.at).getDate()}`));
    cls(at(10, 12, 45));
    const r = [[{}], [{ calendar: "Privat" }], [{ title: "Yoga im Werk" }], [{}, {}], [{}, { calendar: "Privat" }], [{ start: "12:30" }]].map(plan);
    cls(at(13, 9, 0)); r.push(plan([{}]));
    eq("Alarme: Yoga zum Anmeldestart (Kalender, Titelzusatz, doppelt, andere Zeit, anderer Vorlauf)", r, [["Yoga | 13 Plätze frei 10"], ["Yoga | 13 Plätze frei 10"], ["Yoga im Werk | 13 Plätze frei 10"], ["Yoga | 13 Plätze frei 10"], ["Yoga | 13 Plätze frei 10"], [], ["Yoga | 13 Plätze frei 13"]]);
    cls(at(10, 12, 45));
    const now = new Date(2030, 0, 12, 8, 0), late = (told, t = now, sure = true) => go([{}], () => tuLate(t, told, sure)), a = late({}), first = late(null);
    const n = x => x.items.length, id = a.items[0]?.id, reg = go([{}], () => tuLate(new Date(2030, 0, 8, 8, 0), {}, true));
    eq("Teamup-Meldung: schon offen einmal sofort, nicht nach einer Stunde, nicht beim ersten Lauf, nicht nach regulärer Meldung, nicht ohne Stand der Anmeldungen",
      [n(a), a.items[0]?.at === now.getTime(), late(a.told, new Date(2030, 0, 12, 8, 30)).items[0]?.at === now.getTime(), n(late(a.told, new Date(2030, 0, 12, 9, 30))), n(first), first.told?.[id] === at(10, 12, 45), n(late(reg.told)), n(late({}, now, false))], [1, true, true, 0, 0, true, 0, 0]);
    setClassesDay("2030-01-20", null);
    eq("Teamup-Meldung: erster Lauf wartet auf die Kurse", late(null).told, null);
    setPattern(TEST_PATTERN);
  }
  { // Teamup: Anmeldung öffnet für eigene Crossfit-Termine mit Kurs, auch ohne „offen“; ohne Kurs, vor now oder ohne Studio nicht
    const n0 = EXTRA.length, at = (d, h) => new Date(2030, 0, d, h).getTime();
    EXTRA.push({ title: "Crossfit", calendar: "Sport", date: "2030-01-25", start: "11:00", end: "12:00", status: "planned" }, { title: "Crossfit", calendar: "Sport", date: "2030-01-25", start: "18:00", end: "19:00", status: "planned" },
      { title: "Crossfit", calendar: "Sport", date: "2030-01-26", start: "11:00", end: "12:00" }, { title: "Crossfit", calendar: "Sport", date: "2030-01-16", start: "11:00", end: "12:00", status: "planned" });
    setClassesDay("2030-01-25", [{ id: 7, name: "WOD", start: at(25, 11), n: 1, max: 14, opens: at(15, 11) }]);
    setClassesDay("2030-01-26", [{ id: 8, name: "WOD", start: at(26, 11), n: 0, max: 14, opens: at(16, 11) }]);
    setClassesDay("2030-01-16", [{ id: 9, name: "WOD", start: at(16, 11), n: 0, max: 14, opens: at(6, 11) }]);
    const now = new Date(2030, 0, 14, 8, 0), tu = () => alarmPlan(now).filter(a => a.ch === "teamup").map(a => [a.title, a.body, a.act, a.url, new Date(a.at).getDate()]);
    const r = withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", tu), titles = [[13, 14], [14, 14], [3, 0]].map(([n, max]) => {
      setClassesDay("2030-01-25", [{ id: 7, name: "WOD", start: at(25, 11), n, max, opens: at(15, 11) }]);
      return withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", tu)[0][0];
    });
    eq("Alarme: Teamup-Titel bei einem, keinem und unbekannt vielen Plätzen", titles, ["Crossfit | 1 Platz frei", "Crossfit | ausgebucht", "Crossfit | Anmeldung offen"]);
    const off = withSetting("teamupStudio", "", tu), mute = withSetting("teamupNotify", false, () => withSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule", tu));
    ["2030-01-25", "2030-01-26", "2030-01-16"].forEach(k => setClassesDay(k, null)); EXTRA.splice(n0);
    eq("Alarme: Anmelde-Meldung in den Einstellungen abgeschaltet", mute, []);
    eq("Alarme: Teamup-Anmeldung öffnet", [r, off], [[["Crossfit | 13 Plätze frei", "Fr 25.01. · 11:00 Uhr", "signup", "https://goteamup.com/p/42/e/7/", 15], ["Crossfit | 14 Plätze frei", "Sa 26.01. · 11:00 Uhr", "signup", "https://goteamup.com/p/42/e/8/", 16]], []]);
  }

  eq("Ort: Telefon, Videolink, Link, Adresse", [locPhone("+49 211 12 34-56"), locPhone("Tel. 0211/123456"), locPhone("Hauptstr. 5"), locPhone("1234"), locKind("0211 123456"), locKind("https://zoom.us/j/123"), locKind("https://example.org/x"), locKind("https://maps.app.goo.gl/abc"), locKind("Hauptstr. 5, Berlin"), locKind(" ")],
    ["+49211123456", "0211123456", "", "", "phone", "video", "link", "place", "place", ""]);
  eq("Benachrichtigung kurz", [leadText(0), leadText(15), leadText([0, 60]), leadText([1440, 15, 60]), leadText(2880), leadText([])], ["Bei Beginn", "15 Min. vorher", "1 Stunde vorher, bei Beginn", "1 Tag, 1 Stunde und 15 Min. vorher", "2 Tage vorher", ""]);
  eq("Adresse kürzen", [shortAddr("Hauptfläche (Beispielstr. 23, Berlin, Berlin, 12345, DE)"), shortAddr("Hauptstr. 5 Aufgang 2, 10115 Berlin"), shortAddr("irgendwo")], ["Beispielstr. 23, 12345 Berlin", "Hauptstr. 5, 10115 Berlin", "irgendwo"]);

  // iCal-Import (Google-Export): Serien, Auflösung, ganztägig, Mitternacht, Erinnerung (gleitende Zeiten ohne Z: unabhängig von der Zeitzone)
  const ICAL = ["BEGIN:VCALENDAR",
    "BEGIN:VEVENT", "UID:a", "DTSTART:20261116T090000", "DTEND:20261116T100000", "SUMMARY:Wöchentlich", "RRULE:FREQ=WEEKLY;BYDAY=MO", "EXDATE:20261123T090000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:b", "DTSTART:20261117T100000", "DTEND:20261117T110000", "SUMMARY:Alle zwei Wochen", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3", "END:VEVENT",
    "BEGIN:VEVENT", "UID:c", "DTSTART;VALUE=DATE:20261120", "DTEND;VALUE=DATE:20261123", "SUMMARY:Reise", "END:VEVENT",
    "BEGIN:VEVENT", "UID:d", "DTSTART:20261121T233000", "DTEND:20261122T003000", "SUMMARY:Nacht", "END:VEVENT",
    "BEGIN:VEVENT", "UID:e", "DTSTART:20261118T080000", "DTEND:20261118T090000", "SUMMARY:Mit Alarm", "BEGIN:VALARM", "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT",
    "END:VCALENDAR"].join("\r\n");
  eq("Import: Titel ohne Emojis, Zeichen und Ziffern bleiben", ["🏨 Stay at Grand Palace", "Flug ✈️ BER ↔ MUC", "🇩🇪 Tag 3 👨‍👩‍👧 #1", "🎂", "Bier™ & Co"].map(noEmoji), ["Stay at Grand Palace", "Flug BER ↔ MUC", "Tag 3 #1", "🎂", "Bier™ & Co"]);
  const ie = icalEntries(parseIcal(ICAL), "Privat", { today: parseDay("2026-11-16") }), ib = t => ie.entries.filter(x => x.title === t);
  eq("Import: Wochenserie bleibt Serie", [ib("Wöchentlich").length, ib("Wöchentlich")[0]?.repeat, ib("Wöchentlich")[0]?.skip], [1, "weekly", ["2026-11-23"]]);
  eq("Import: 14-tägig bleibt Serie", ib("Alle zwei Wochen").map(x => [x.date, x.repeat]), [["2026-11-17", "2w"]]);
  eq("Import: ganztägig über mehrere Tage", [ib("Reise")[0]?.date, ib("Reise")[0]?.dateEnd, ib("Reise")[0]?.allDay], ["2026-11-20", "2026-11-22", true]);
  eq("Import: über Mitternacht bleibt ein Termin", ib("Nacht").map(x => `${x.date} ${x.start}-${x.end} ${x.dateEnd || ""}`), ["2026-11-21 23:30-00:30 "]);
  { // mehrere Tage mit Uhrzeit: ein Eintrag, in Plan, Text und Erinnerung
    const one = (s, e, extra = []) => icalEntries(parseIcal(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:l", s, e, "SUMMARY:Lang", ...extra, "END:VEVENT", "END:VCALENDAR"].join("\r\n")), "Privat", { today: parseDay("2026-11-16") }).entries;
    const l = one("DTSTART:20261117T150000", "DTEND:20261119T221800", ["BEGIN:VALARM", "TRIGGER:-PT1H", "END:VALARM"]);
    eq("Import: mehrere Tage mit Uhrzeit ist ein Termin", l.map(x => [x.date, x.start, x.dateEnd, x.end, !!x.allDay]), [["2026-11-17", "15:00", "2026-11-19", "22:18", false]]);
    eq("Import: Ende um Mitternacht zählt zum Vortag", one("DTSTART:20261117T100000", "DTEND:20261119T000000").map(x => [x.dateEnd, x.end]), [["2026-11-18", "24:00"]]);
    const keep = [...EXTRA]; EXTRA.push(...l);
    const ev = eventsForWeek(mon).filter(e => e.title === "Lang");
    eq("Mehrere Tage: jeden Tag oben, Uhrzeit am ersten und letzten", [ev.map(e => [isoDay(e.day), e.allDay, longPart(e)])], [[["2026-11-17", true, T("ab {0}", "15:00")], ["2026-11-18", true, ""], ["2026-11-19", true, T("bis {0}", "22:18")]]]);
    eq("Mehrere Tage: Erinnerung vor dem echten Beginn", alarmPlan(parseDay("2026-11-16")).filter(a => a.title.includes("Lang")).map(a => new Date(a.at).toString().slice(4, 21)), ["Nov 17 2026 14:00"]);
    EXTRA.splice(0, EXTRA.length, ...keep);
    const z = parseIcal('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;TZID=America/New_York:20270105T100000\nDTEND;TZID="America/New_York":20270105T110000\nSUMMARY;X="a:b":Call\nEND:VEVENT\nEND:VCALENDAR')[0];
    eq("Import: Zeitzone des Termins", [z.s.toISOString(), z.e.toISOString(), z.title], ["2027-01-05T15:00:00.000Z", "2027-01-05T16:00:00.000Z", "Call"]);
    const v = parseIcal("BEGIN:VCALENDAR\r\nVERSION:1.0\r\nBEGIN:VEVENT\r\nDTSTART:20261117T000000\r\nDTEND:20261118T000000\r\nSUMMARY;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:M=C3=BCn=\r\nchen\r\nRRULE:W1 TU #3\r\nEND:VEVENT\r\nEND:VCALENDAR")[0];
    eq("Import: vCalendar 1.0 (.vcs)", [v.title, v.allDay, v.rrule.FREQ, v.rrule.COUNT, v.rrule.BYDAY], ["München", true, "WEEKLY", "3", "TU"]);
    const rs = previewRows(icalEntries(parseIcal(ICAL), "Privat", { today: parseDay("2026-11-16") }).entries, "2026-11-20", [{ title: "Reise", date: "2026-11-20", allDay: true }]);
    openIcs([{ name: "x.ics", text: ICAL }]);
    const kept = !!sessionStorage.getItem("ics-open"), shown = !!document.querySelector(".panel [data-go]");
    document.querySelector(".panel [data-go]").closest(".panel").querySelector(".sh-x").click();
    eq("Import-Vorschau: offene Datei übersteht ein Neuladen, geschlossene nicht", [shown, kept, sessionStorage.getItem("ics-open")], [true, true, null]);
    eq("Import-Vorschau: Vorhandenes und Vergangenes nicht angekreuzt", rs.filter(r => r.on).map(r => r.x.title), ["Wöchentlich", "Alle zwei Wochen", "Nacht"]);
  }
  { // Export und fremde Formate (transfer.js)
    const src = [{ id: "a", title: "Zahnarzt; Müller, " + "ä".repeat(60), calendar: "Privat", date: "2026-11-18", start: "10:00", end: "11:00", loc: "Köln, Dom", link: "https://example.com/x", notify: [30, 60], note: "Karte\n- Pass" },
      { id: "b", title: "Nacht", calendar: "Arbeit", date: "2026-11-17", start: "23:00", end: "01:00", repeat: "2w", until: "2027-01-31", skip: ["2026-12-01"] }, { id: "c", title: "Urlaub", calendar: "Reisen", date: "2026-11-20", dateEnd: "2026-11-22", allDay: true }, { id: "d", title: "Oma", calendar: "Geburtstage", date: "2026-11-21" }, { id: "e", title: "Spät", calendar: "Privat", date: "2026-11-19", start: "22:00", end: "24:00" }];
    const ics = icsOut(src), got = icalEntries(parseIcal(ics), "Privat", { today: parseDay("2026-11-16") }).entries;
    eq("Export: Termine kommen gleich wieder herein", got.map(x => [x.title, x.date, x.dateEnd, x.start, x.end, x.repeat, x.until, x.skip, x.loc, x.link, x.notify, !!x.allDay].map(v => v ?? null)), src.map(x => [x.title, x.date, x.dateEnd ?? (x.id === "d" ? x.date : null), x.start, x.end, x.id === "d" ? "yearly" : x.repeat, x.until, x.skip, x.loc, x.link, x.notify && [60, 30], x.id === "c" || x.id === "d"].map(v => v ?? null)));
    eq("Export: Zeilen höchstens 75 Bytes", ics.split("\r\n").filter(l => new TextEncoder().encode(l).length > 75), []);
    const tk = [{ title: 'Milch, "bio"', list: "Alltag", due: "2026-11-18", time: "09:30", done: false, important: true, repeat: "weekly", note: "eins\n- zwei" }, { title: "Ohne", list: "Arbeit", done: true }];
    eq("Export: Tasks kommen gleich wieder herein", readCsv(csvOut(tk)).tasks.map(x => [x.title, x.list, x.due, x.time, x.done, x.important, x.repeat, x.note]), tk.map(x => [x.title, x.list, x.due, x.time, x.done, x.important, x.repeat, x.note]));
    const ev = t => readCsv(t).events.map(e => [e.title, isoDay(e.s), hm(e.s), hm(e.e), e.allDay]), hm = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    eq("Import: CSV aus Google und Outlook", [ev("Subject,Start Date,Start Time,End Date,End Time,All Day Event\nCall,11/18/2026,2:00 PM,11/18/2026,3:30 PM,False\nFrei,11/19/2026,,,,True"), ev('"Betreff";"Beginnt am";"Beginnt um";"Endet am";"Endet um"\n"Jour fixe";"18.11.2026";"09:00:00";"18.11.2026";"10:00:00"')], [[["Call", "2026-11-18", "14:00", "15:30", false], ["Frei", "2026-11-19", "00:00", "00:00", true]], [["Jour fixe", "2026-11-18", "09:00", "10:00", false]]]);
    eq("Import: Todoist und Google Tasks", [readCsv("TYPE,CONTENT,DESCRIPTION,PRIORITY,DATE\nsection,Teil,,,\ntask,Müll,Tonne,4,every monday\ntask,Post,,4,2026-11-18", "Haus.csv").tasks.map(x => [x.title, x.list, x.due ?? null, x.note ?? null]), readJson(JSON.stringify({ kind: "tasks#taskLists", items: [{ title: "Meine", items: [{ id: "1", title: "Packen", due: "2026-11-18T00:00:00Z", status: "needsAction" }, { id: "2", parent: "1", title: "Pass", status: "needsAction" }] }] })).tasks.map(x => [x.title, x.list, x.due, x.note])], [[["Müll", "Haus", null, "Tonne\nevery monday"], ["Post", "Haus", "2026-11-18", null]], [["Packen", "Meine", "2026-11-18", "- Pass"]]]);
    eq("Import: fremde Dateien werden abgelehnt", [readCsv("a,b\n1,2"), readJson("{}"), readJson("kaputt")], [null, null, null]);
    const all = snap(), lists = [...TASK_LISTS], n = TASKS.length;
    try {
      takeTasks([{ title: "Importtest", list: "Neue Liste", done: false }, { title: "Importtest", list: "", done: false }, { title: "Fertig", list: "", done: true }]);
      const mid = [TASKS.length - n, TASKS[0].list, TASK_LISTS.includes("Neue Liste")]; document.querySelector(".undo button").click();
      eq("Import: Tasks mit neuer Liste, ohne Doppel, Rückgängig nimmt beides zurück", [mid, TASKS.length - n, TASK_LISTS.length === lists.length], [[1, "Neue Liste", true], 0, true]);
      takeBackup({ "tasks-v2": JSON.stringify([{ id: "zz9", title: "Aus Sicherung", list: "Alltag" }]), "extra-entries": JSON.stringify(EXTRA) });
      eq("Import: Sicherung ergänzt nur Fehlendes", [TASKS.length - n, TASKS.at(-1).title], [1, "Aus Sicherung"]); document.querySelector(".undo button").click();
    } finally { restoreSnap(all); }
  }
  eq("Import: Erinnerung aus VALARM", ib("Mit Alarm")[0]?.notify, 15);
  { // BYSETPOS (letzter Werktag), BYDAY bei täglich und jährlich (4. Donnerstag im November)
    const R = (uid, start, title, rule) => ["BEGIN:VEVENT", "UID:" + uid, "DTSTART:" + start, "DTEND:" + start.replace(/T(\d\d)/, (_, h) => "T" + String(+h + 1).padStart(2, "0")), "SUMMARY:" + title, "RRULE:" + rule, "END:VEVENT"];
    const txt = ["BEGIN:VCALENDAR", ...R("p", "20261130T090000", "Letzter Werktag", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3"),
      ...R("q", "20261116T090000", "Mo und Mi", "FREQ=DAILY;BYDAY=MO,WE;COUNT=3"), ...R("r", "20261126T090000", "Thanksgiving", "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH;COUNT=2"), "END:VCALENDAR"].join("\r\n");
    const x = icalEntries(parseIcal(txt), "Privat", { today: parseDay("2026-11-16"), ahead: 800 }), d = t => x.entries.filter(e => e.title === t).map(e => e.date);
    eq("Import: BYSETPOS und BYDAY bei täglich/jährlich", [d("Letzter Werktag"), d("Mo und Mi"), d("Thanksgiving")],
      [["2026-11-30", "2026-12-31", "2027-01-29"], ["2026-11-16", "2026-11-18", "2026-11-23"], ["2026-11-26", "2027-11-25"]]);
  }
  const icsBefore = snap();
  EXTRA.push(...ib("Wöchentlich"));
  eq("Import: Serie erscheint, ausgelassener Tag nicht", [mon, addDays(mon, 7)].map(m => eventsForWeek(m).filter(e => e.title === "Wöchentlich").map(e => isoDay(e.day))), [["2026-11-16"], []]);
  restoreSnap(icsBefore);
  EXTRA.push({ title: "Zwei", calendar: "Privat", date: "2026-11-17", start: "10:00", end: "11:00", ics: "x|2026-11-17" }, { title: "Zwei", calendar: "Privat", date: "2026-12-01", start: "10:00", end: "11:00", ics: "x|2026-12-01" }, { title: "Zwei", calendar: "Privat", date: "2026-12-01", start: "12:00", end: "13:00", ics: "y|2026-12-01" }, { title: "Alt", calendar: "Privat", date: "2026-11-17", start: "09:00", end: "10:00" }, { title: "Alt", calendar: "Privat", date: "2026-12-01", start: "09:00", end: "10:00" }, { title: "Alt", calendar: "Privat", date: "2026-12-02", start: "09:00", end: "10:00" });
  eq("Gleiche Einzeltermine: nur nach Import-Kennung, nie nach Titel und Zeit", [sameEntries(EXTRA.find(x => x.ics === "x|2026-11-17")).length, sameEntries(EXTRA.find(x => x.title === "Alt")).length], [2, 1]);
  restoreSnap(icsBefore);

  // Mitternachtsregel
  const before = snap(), today = isoDay(new Date()), ago = n => isoDay(addDays(new Date(), -n));
  setTasks([
    { id: "a", title: "A", done: false, due: ago(3) },
    { id: "b", title: "B", done: false, due: ago(2), time: "09:00" },
    { id: "c", title: "C", done: false, due: ago(2), repeat: "daily", time: "07:00" },
    { id: "d", title: "D", done: false, due: ago(1), inCal: false },
    { id: "e", title: "E", done: false, due: isoDay(addDays(new Date(), 2)) },
  ]);
  withSetting("rollover", true, () => rolloverTasks());
  const by = id => TASKS.find(t => t.id === id);
  eq("Nachrücken: Datum heute, 3× gezählt", [by("a").due, by("a").carried], [today, 3]);
  eq("Nachrücken: Uhrzeit fällt weg", [by("b").due, by("b").time], [today, undefined]);
  eq("Nachrücken: Wiederkehrende auf heute, Uhrzeit bleibt", [by("c").due, by("c").time, by("c").carried], [today, "07:00", undefined]);
  eq("Nachrücken: ausgeblendete werden abgehakt", by("d").done, true);
  eq("Nachrücken: Künftige bleiben", by("e").due, isoDay(addDays(new Date(), 2)));
  restoreSnap(before);

  // Symbol-Zuordnungen
  const friend = "🙋🏼‍♂️";
  {
    // Sammeltermine im Plan: kurze Termine (unter 30 Min.), die sich mit Mindesthöhe (25 Min.) überlagern oder aneinander anschließen
    const day = new Date(2026, 11, 22), E = (start, end, title, icon) => ({ day, start, end, title, icon, calendar: "Arbeit" });
    const out = clusterShort([E("08:00", "16:00", "Lang", "fa:newspaper"), E("10:00", "10:10", "A", "fa:headset"), E("10:10", "10:20", "B", "fa:headset"), E("10:20", "10:30", "C", "fa:headset"), E("10:30", "10:40", "D", "fa:headset"), E("10:45", "11:05", "Abst", "fa:users"), E("11:10", "12:00", "Meeting", "fa:users"), E("14:00", "14:15", "X", "fa:headset"), E("14:10", "14:25", "Y", "fa:comments")]);
    const cl = out.filter(e => e.cluster);
    check("Sammeltermin: vier Calls zusammen, Abstimmung und lange Termine einzeln", out.length === 5 && cl.length === 2 && cl[0].cluster.length === 4 && cl[0].end === "10:40" && out.some(e => e.title === "Abst"), out.map(e => e.title).join(" | "));
    check("Videocall-Link erkannt (Teams, Zoom, Meet), andere nicht", ["https://teams.microsoft.com/l/meetup-join/x", "https://us02web.zoom.us/j/1", "https://meet.google.com/abc"].every(u => isVideoUrl(new URL(u))) && !isVideoUrl(new URL("https://goteamup.com/x")) && !isVideoUrl(new URL("https://zoom.us.example.com/")));
    check("Link aus Ort: Web-Adresse ja, Karten-Link nein, Feld Link geht vor", eventLink({ loc: "https://teams.microsoft.com/l/x" })?.hostname === "teams.microsoft.com" && !eventLink({ loc: "https://maps.app.goo.gl/abc" }) && !eventLink({ loc: "Hauptstraße 5" }) && eventLink({ link: "zoom.us/j/1", loc: "https://example.com" })?.hostname === "zoom.us");
    check("Sammeltermin: gleiche Icons zählen, gemischte +N", clusterCount(cl[0].cluster) === "4" && clusterCount(cl[1].cluster) === "+1", cl.map(c => clusterCount(c.cluster)).join(","));
  }
  eq("Symbol: ganzes Wort", titleIcon("Freunde treffen"), friend);
  check("Symbol: kein Treffer im Wortinneren", titleIcon("Freundeskreis") !== friend);
  eq("Symbol: Wortanfang mit *", titleIcon("Einkaufen gehen"), "🧺");
  eq("Symbol: Auto nur aus ganzen Wörtern, sonst nichts geraten", [titleIcon("Elefant besuchen"), faNameOf(iconFor({ calendar: "Privat", title: "Fußball spielen" })), faNameOf(iconFor({ calendar: "Privat", title: "Ballett" })) === "futbol", iconFor({ calendar: "Privat", title: "Xyzzy" })], [undefined, "futbol", false, undefined]);
  eq("Plan-Titel: ganze Wörter, ohne Füllwort am Ende, dann abgekürzt", [labelSteps("Reise nach Frankfurt zur Konferenz").slice(0, 3), labelSteps("FZ-Ressortleiterrunde").slice(0, 3), labelSteps("Speeddate 1, Speeddate 2")[0], labelSteps("Redaktionskonferenz").slice(1, 3), labelSteps("1&1").at(-1)], [["Reise nach Frankfurt zur Konferenz", "Reise nach Frankfurt", "Reise"], ["FZ-Ressortleiterrunde", "FZ", "FZ-Ressortleiterrund."], "Speeddate", ["Redaktionskonferen.", "Redaktionskonfere."], "1&."]);
  eq("Plan-Titel: Trennstellen für zu breite Wörter", [hyphenSplits("Hauptbahnhof").map(x => x.join("|")), hyphenSplits("FZ-Ressortleiterrunde").some(x => x.join("|") === "FZ-|Ressortleiterrunde"), hyphenSplits("Redaktionskonferenz").some(x => x.join("|") === "Redaktions-|konferenz"), hyphenSplits("Teammeeting")[0].join("|")], [["Hauptbahn-|hof", "Haupt-|bahnhof"], true, true, "Team-|meeting"]);
  eq("Tag im Plan: Standard 8–21, Grenzen und Mindestlänge", [withSetting("planStart", undefined, () => withSetting("planEnd", undefined, planHours)), withSetting("planStart", 6, () => withSetting("planEnd", 23, planHours)), withSetting("planStart", 20, () => withSetting("planEnd", 19, planHours)), withSetting("planStart", -3, () => withSetting("planEnd", 30, planHours))], [[8, 21], [6, 23], [20, 22], [0, 24]]);
  eq("Symbol: Titel-Zuordnung vor Kalender-Symbol, Task = Glocke", [iconFor({ calendar: "Arbeit", title: "Zahnarzt" }), iconFor({ calendar: "Arbeit", title: "Xyzzy" }), iconFor({ calendar: "Tasks", title: "Zahnarzt" })], [titleIcon("Zahnarzt"), "💼", "🔔"]);
  eq("Symbol: Zahnarzt hat eine Titel-Zuordnung (Voraussetzung für den Test davor)", !!titleIcon("Zahnarzt") && titleIcon("Zahnarzt") !== "💼", true);
  const rules = loadIconRules();
  saveIconRules([{ words: ["tim"], icon: "🧪" }, { words: ["süddeutsche*"], icon: "📰" }, { words: ["faz"], icon: "🎓" }]);
  eq("Symbol: eigene Zuordnung geht vor", titleIcon("Tim kommt"), "🧪");
  eq("Symbol: Umlaut", titleIcon("Süddeutsche Zeitung"), "📰");
  check("Symbol: FAZ ja, Fazit nein", titleIcon("FAZ Konferenz") === "🎓" && titleIcon("Fazit ziehen") !== "🎓");
  check("Symbol: alte Bild-Symbole (img:) werden nicht mehr gezeigt", iconFor({ calendar: "Privat", title: "Xyzzy", icon: "img:image/media/faz.svg" }) === undefined);
  saveIconRules(rules);

  // Kalender
  eq("Kalender: Tasks zuletzt", calOrder().at(-1), "Tasks");
  const id = addCalendar("Testkalender", "#123456");
  check("Kalender: neuer hat eigene ID", id !== "Testkalender" && CAL_COLORS[id] === "#123456" && calName(id) === "Testkalender");
  renameCalendar(id, "Umbenannt");
  eq("Kalender: Umbenennen ändert nur den Namen", [calName(id), id in CAL_COLORS], ["Umbenannt", true]);
  const undo = removeCalendar(id);
  check("Kalender: entfernt", !(id in CAL_COLORS));
  undo();
  check("Kalender: Rückgängig", id in CAL_COLORS && calOrder().includes(id));
  removeCalendar(id); renameCalendar(id, "");
  const undoB = removeCalendar("Reisen");
  check("Kalender: eingebauter verschwindet aus der Auswahl", !calOrder().includes("Reisen"));
  undoB();
  check("Kalender: eingebauter zurück", calOrder().includes("Reisen"));
  // Anmeldung (gate.js, db.js)
  check("Anmeldung: Eingaben werden geprüft", checkForm("anna", "12345678", true) === "mail" && checkForm("anna@example.com", "1234567", true) === "short" && checkForm("anna@example.com", "1234567", false) === "" && checkForm("anna@example.com", "", false) === "empty" && checkForm("anna@example.com", null, false) === "");
  check("Anmeldung: Fenster nur ohne Konto, verbundenes Gerät bleibt ohne Netz benutzbar", needsGate({ state: "off", linked: true }) && needsGate({ state: "verify" }) && needsGate({ state: "switch", linked: true }) && needsGate({ state: "error", linked: false }) && !needsGate({ state: "error", linked: true }) && !needsGate({ state: "loading", linked: true }, false) && !needsGate({ state: "in", linked: true }));
  check("Mail-Seite: Fehler von Firebase richtig eingeordnet", linkError("auth/invalid-action-code") === "old" && linkError("auth/expired-action-code") === "old" && linkError("auth/network-request-failed") === "net" && linkError("auth/too-many-requests") === "other");
  check("Mail-Seite: Knopf öffnet am Handy die App, sonst die Webseite", openHref("Mozilla/5.0 (Linux; Android 16)", "https://example.com/a/") === "intent://open#Intent;scheme=hiutu;package=app.hiutu;S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fa%2F;end" && openHref("Mozilla/5.0 (Windows NT 10.0)", "https://example.com/a/") === "https://example.com/a/");
  check("Mail-Seite: jede Ansicht zeichnet, Adresse wird maskiert", Object.values(VIEWS_MAIL).every(v => { const h = v({ mail: '"><img src=x>@example.com', pw: "", err: "" }); return h.includes("au-h") && !h.includes("<img"); }));
  check("Anmeldung: nur ein reines Passwort-Konto muss die Adresse bestätigen", mustVerify({ emailVerified: false, providerData: [{ providerId: "password" }] }) && !mustVerify({ emailVerified: true, providerData: [{ providerId: "password" }] }) && !mustVerify({ emailVerified: false, providerData: [{ providerId: "google.com" }, { providerId: "password" }] }));
}

async function uiTests() {
  const step = async (name, fn, wait = 350) => { const n = window.__testErr.length; try { await fn(); } catch (e) { window.__testErr.push(e.message); } await sleep(wait); check("Oberfläche: " + name, window.__testErr.length === n, window.__testErr.slice(n).join(" | ")); };
  await step("Agenda", () => show("today", 0, true));
  await step("Plan", () => show("week", 0, true));
  await step("Tasks", () => show("future", 0, true));
  await step("Tasks: lange Liste bleibt nach dem Neuzeichnen (z. B. Umsortieren) an ihrer Scrollstelle", async () => {
    const n0 = TASKS.length, L = TASK_LISTS[0], st0 = localStorage.getItem("box-open");
    for (let i = 0; i < 40; i++) TASKS.push({ id: "scrolltest" + i, title: "Scrolltest " + i, list: L });
    try {
      localStorage.setItem("box-open", JSON.stringify({ [L]: true }));
      show("future", 0, true); await sleep(100);
      const sc = () => document.querySelector(`.imp-box[data-box="${L}"] .imp-body > div`);
      sc().scrollTop = 300; const y = sc().scrollTop;
      if (y < 100) throw new Error("Liste scrollt nicht: " + y);
      refreshTasks();
      if (Math.abs(sc().scrollTop - y) > 1) throw new Error(`Scrollstelle ${y} → ${sc().scrollTop}`);
    } finally { TASKS.splice(n0); if (st0 == null) localStorage.removeItem("box-open"); else localStorage.setItem("box-open", st0); show("future", 0, true); }
  });
  await step("Agenda: Ablage-Markierung beim Ziehen in Kalenderfarbe, über Terminen und Tasks", async () => {
    const d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, n0 = TASKS.length;
    TASKS.push({ id: "dragtest1", title: "Ziehtest A", due: iso, time: "20:00", planned: true, list: "Alltag", important: true }, { id: "dragtest2", title: "Ziehtest B", due: iso, time: "20:30", planned: true, list: "Alltag" });
    const pe = (n, x, y) => new PointerEvent(n, { bubbles: true, cancelable: true, pointerType: "mouse", button: n === "pointermove" ? -1 : 0, buttons: 1, clientX: x, clientY: y });
    try {
      show("today", 0, true); await sleep(100);
      const card = [...document.querySelectorAll(".agenda .a-card")].find(c => /Ziehtest A/.test(c.textContent)), r = card.getBoundingClientRect(), x = r.left + 40, y = r.top + r.height / 2;
      card.dispatchEvent(pe("pointerdown", x, y));
      document.dispatchEvent(pe("pointermove", x, y + 12));
      const over = [...document.querySelectorAll(".a-plan .g-event.is-reminder")].find(e => /Ziehtest B/.test(e.textContent)), o = over.getBoundingClientRect();
      document.dispatchEvent(pe("pointermove", x, o.top + 1));
      const m = document.querySelector(".a-plan .g-drop"), probe = Object.assign(document.createElement("i"), { style: "color: var(--drop)" });
      if (!m || m.hidden || m.dataset.cal !== card.dataset.cal || !m.classList.contains("is-line")) throw new Error("Markierung fehlt oder ohne Kalender");
      m.append(probe); const want = getComputedStyle(probe).color, got = getComputedStyle(m).borderTopColor; probe.remove();
      if (got !== want) throw new Error(`Farbe ${got} statt ${want}`);
      if (got !== getComputedStyle(card).backgroundColor) throw new Error("wichtiger Task: Linie nicht in seiner Farbe");
      if (+getComputedStyle(m).zIndex <= +getComputedStyle(over).zIndex) throw new Error("Markierung liegt hinter dem Task");
    } finally {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      TASKS.splice(n0); await sleep(400); show("week", 0, true);
    }
  });
  await step("Plan: mehr als 3 Erinnerungen zur gleichen Zeit zeigen 2 und ein Plus", async () => {
    const d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, n0 = TASKS.length;
    for (let i = 0; i < 4; i++) TASKS.push({ id: "pilltest" + i, title: "Pillentest " + i, due: iso, time: "10:00", list: "Alltag" });
    try {
      show("week", 0, true); await sleep(100);
      const col = document.querySelector(".g-col.is-today"), more = col?.querySelectorAll(".g-event.is-more") || [], pills = col?.querySelectorAll(".g-event.is-reminder:not(.is-more)") || [];
      if (more.length !== 1 || !more[0].querySelector("svg") || more[0].textContent.trim() || [...pills].filter(p => p.style.top === more[0].style.top).length !== 2) throw new Error(`Plus ${more.length}, Pillen ${[...pills].map(p => p.textContent.trim() + "@" + p.style.top).join(", ")}`);
    } finally { TASKS.splice(n0); show("week", 0, true); }
  });
  await step("Plan: Stundenzahl auf einem Termin steht lesbar darüber, unter Titel und Task-Pille nicht", async () => {
    const mon = addDays(mondayOf(new Date()), 21), iso = isoDay(mon), n0 = EXTRA.length, t0 = TASKS.length, w0 = weekOffset;
    EXTRA.push({ id: "hourtest", title: "Stundentest", calendar: "Privat", date: iso, start: "09:30", end: "20:50" });
    TASKS.push({ id: "hourpill", title: "Pille", due: iso, time: "18:00", list: "Alltag" });
    try {
      setWeekOffset(3); show("week", 0, true); await sleep(100);
      const at = t => [...document.querySelectorAll(".g-hour")].find(h => h.textContent === t), ev = [...document.querySelectorAll(".g-event")].find(e => /Stundentest/.test(e.textContent));
      if (!ev) throw new Error("Termin fehlt");
      ev.parentElement.querySelectorAll(".g-event").forEach(e => { if (e !== ev && !/Pille/.test(e.textContent)) e.remove(); }); // andere Termine der Testdaten an diesem Tag
      ev.style.insetInlineStart = "0"; ev.style.width = "100%"; hideCoveredHours();
      const h = document.querySelector(".g-hour.is-over"), z = h && +getComputedStyle(h).zIndex;
      if (!h || h.hidden || !(z > +getComputedStyle(ev).zIndex)) throw new Error(`Zahl auf dem Termin fehlt, z ${z}`);
      if (getComputedStyle(h).color === getComputedStyle(ev).backgroundColor) throw new Error("Zahl in Terminfarbe");
      if (!at("18").hidden) throw new Error("Zahl unter der Task-Pille sichtbar");
      if (at("08").hidden || at("08").classList.contains("is-over")) throw new Error("freie Zahl verändert");
    } finally { EXTRA.splice(n0); TASKS.splice(t0); setWeekOffset(w0); show("week", 0, true); }
  });
  await step("Plan als Monat: nach oben wischen öffnet ihn, seitlich blättert, Zurück und nach unten wischen schließen", async () => {
    const swipe = (dx, dy) => { const t = $v(), r = t.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ev = (n, X, Y) => { const p = new Touch({ identifier: 1, target: t, clientX: X, clientY: Y }); t.dispatchEvent(new TouchEvent(n, { bubbles: true, touches: n === "touchend" ? [] : [p], changedTouches: [p] })); }; ev("touchstart", x, y); ev("touchend", x + dx, y + dy); };
    const $v = () => document.querySelector("#view .pm-grid, #view .gantt"), month = () => document.querySelector("#view .pm-ttl")?.textContent, w0 = weekOffset;
    try {
      setWeekOffset(0); show("week", 0, true); swipe(0, -120); await sleep(500);
      const m1 = month(); if (!m1 || document.querySelector("#view .gantt")) throw new Error("Monat nicht offen");
      swipe(-120 * dirX, 0); await sleep(350); const m2 = month(); if (!m2 || m2 === m1) throw new Error("Monat blättert nicht: " + m2);
      swipe(120 * dirX, 0); await sleep(350); if (month() !== m1) throw new Error("zurückblättern: " + month());
      history.back(); await sleep(600); if (planMonth || !document.querySelector("#view .gantt") || weekOffset !== 0) throw new Error("Zurück-Taste führt nicht in die Woche");
      swipe(0, -120); await sleep(500); swipe(0, 120); if (!reduced() && document.querySelectorAll("#view > *").length !== 2) throw new Error("kein Übergang: alte Ansicht fehlt");
      await sleep(500); if (planMonth) throw new Error("nach unten wischen schließt nicht"); if (document.querySelectorAll("#view > *").length !== 1) throw new Error("alte Ansicht liegt nach dem Übergang noch da");
      swipe(0, -120); await sleep(500); click('[data-view="future"]'); await sleep(350); if (planMonth) throw new Error("Reiterwechsel lässt den Monat offen");
      if (layerCount()) throw new Error("Ebenen offen: " + layerCount());
    } finally { setWeekOffset(w0); show("week", 0, true); }
  });
  await step("Plan als Monat: Tageskarte klappt Serientermine der Arbeitszeit ein, öffnet Details und die Woche", async () => {
    const day = addDays(mondayOf(new Date()), 15), iso = isoDay(day), n0 = EXTRA.length, w0 = weekOffset, S = (title, start, end) => EXTRA.push({ id: "pm" + title, title, calendar: "Arbeit", date: iso, start, end, repeat: "weekly" });
    S("Schicht", "09:00", "17:00"); S("Runde A", "10:00", "11:00"); S("Runde B", "12:00", "13:00"); S("Runde C", "14:00", "15:00");
    try {
      setWeekOffset(2); show("week", 0, true); openPlanMonth(); await sleep(500);
      const cell = document.querySelector(`[data-pm="${day.getTime()}"]`); if (!cell) throw new Error("Tag fehlt");
      cell.click(); await sleep(250);
      const li = t => [...document.querySelectorAll(".pm-card li")].find(x => x.textContent.includes(t)); if (!li("Schicht") || !li("Runde A")?.hidden) throw new Error("nicht eingeklappt");
      click(".pm-fold"); if (li("Runde A").hidden) throw new Error("klappt nicht auf");
      li("Runde B").querySelector("button").click(); await sleep(400); if (!detailOpen) throw new Error("Details öffnen nicht");
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); if (!planMonth || !document.querySelector(".pm-card")) throw new Error("Karte nach den Details weg");
      click(".pm-open"); await sleep(500); if (planMonth || weekOffset !== 2) throw new Error("Woche " + weekOffset);
    } finally { EXTRA.splice(n0); setWeekOffset(w0); show("week", 0, true); }
  });
  await step("Suche", () => { click("#bar-search"); const i = document.getElementById("search-in"); i.value = "cross"; i.dispatchEvent(new Event("input")); });
  await step("Suche: Tipp auf freie Stelle schließt sie", async () => { click(".search-list"); await sleep(400); if (!document.querySelector(".search").hidden) throw new Error("Suche blieb offen"); });
  await step("Suche erneut", () => { click("#bar-search"); const i = document.getElementById("search-in"); i.value = "cross"; i.dispatchEvent(new Event("input")); i.click(); if (document.querySelector(".search").hidden) throw new Error("Tipp ins Feld schloss die Suche"); });
  await step("Suche: Enter öffnet das oberste Ergebnis, ohne Eingabe nichts", async () => {
    const i = document.getElementById("search-in"), type = v => { i.value = v; i.dispatchEvent(new Event("input")); }, enter = () => i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    type(""); enter(); if (document.querySelector(".search").hidden) throw new Error("leere Suche hat etwas geöffnet");
    type("cross"); const first = document.querySelector(".search-list .s-hit"), want = searchRefs[Number(first.dataset.ev)]; enter(); await sleep(400);
    const title = document.querySelector(".detail:not([hidden])")?.textContent || "";
    if (!detailOpen || !title.includes(want.title) || !document.querySelector(".search").hidden) throw new Error("nicht geöffnet: " + want.title);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); setWeekOffset(0); show("week", 0, true);
    click("#bar-search"); type("cross");
  });
  await step("Suche: Treffer öffnet Details und dahinter den Plan in seiner Woche", async () => {
    const hit = [...document.querySelectorAll(".search-list .s-hit")].find(h => searchRefs[Number(h.dataset.ev)]?.day && !searchRefs[Number(h.dataset.ev)].taskOnly); if (!hit) throw new Error("kein Treffer mit Tag");
    const e = searchRefs[Number(hit.dataset.ev)]; hit.click(); await sleep(400);
    const tab = document.querySelector('[role="tab"][aria-selected="true"]')?.dataset.view, wk = Math.round((mondayOf(e.day) - mondayOf(new Date())) / (7 * 864e5));
    if (tab !== "week" || weekOffset !== wk || !detailOpen || !document.querySelector(".search").hidden) throw new Error(`Reiter ${tab}, Woche ${weekOffset} statt ${wk}, Details ${detailOpen}`);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); if (detailOpen) throw new Error("Details blieben offen"); show("week", 0, true); setWeekOffset(0); show("week", 0, true);
    click("#bar-search"); const i = document.getElementById("search-in"); i.value = "cross"; i.dispatchEvent(new Event("input"));
  });
  await step("Suche: Task ohne Uhrzeit öffnet die Details", async () => {
    const n0 = TASKS.length, i = document.getElementById("search-in"); TASKS.push({ id: "tksuche", title: "Suchprobe Quarkbrot", list: TASK_LISTS[0] }); saveTasks();
    try { if (document.querySelector(".search").hidden) click("#bar-search"); i.value = "quarkbrot"; i.dispatchEvent(new Event("input")); document.querySelector(".search-list .s-hit").click(); await sleep(400);
      if (!detailOpen || sheetOpen || !document.querySelector(".detail").textContent.includes("Quarkbrot")) throw new Error("keine Details"); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); }
    finally { TASKS.splice(n0); saveTasks(); show("week", 0, true); click("#bar-search"); } });
  await step("Suche: Unterseite der Einstellungen als Treffer, auch über eine einzelne Option", async () => {
    const find = v => { const i = document.getElementById("search-in"); i.value = v; i.dispatchEvent(new Event("input")); return [...document.querySelectorAll(".search-list [data-page]")].map(x => x.dataset.page); };
    const got = ["Automatismen", "Integrationen", "widget", "listenfarb", "tastatur", "design", "wochenanf", "Einstellungen", "xqzv"].map(v => find(v).join());
    if (got.join("|") !== "auto|links|widgets|colors|keys|colors|general||") throw new Error(got.join("|"));
    if (document.querySelector(".search").hidden) throw new Error("Suche zu");
    find("Automatismen"); click('.search-list [data-page="auto"]'); await sleep(400);
    if (!settingsOpen || document.querySelector(".settings .pn-head b, .pn-head b")?.textContent !== "Automatismen") throw new Error("Seite nicht offen");
    closeLayers(); await sleep(400); click("#bar-search"); await sleep(100);
  });
  await step("Suche schließen", () => click(".search-x"));
  await step("Einstellungen: Untertitel einzeilig", () => { openSettings(); const l = [...document.querySelectorAll(".settings .st-row small")].filter(x => x.offsetHeight > parseFloat(getComputedStyle(x).lineHeight) * 1.5); if (l.length) throw new Error(l.map(x => x.textContent).join(" | ")); });
  for (const p of ["general", "colors", "cals", "templates", "auto", "links", "widgets", "keys", "sync"]) {
    await step("Einstellungen › " + p, () => click(`.settings .st-row[data-go="${p}"]`));
    if (p === "cals") { // Symbol-Auswahl öffnet direkt unter der Kalenderzeile
      await step("Einstellungen › cals › Symbol", () => { click('.settings [data-act="calIcon"]'); if (!document.querySelector(".settings .st-calrow.is-editing + .st-iconedit .st-picks")) throw new Error("Symbol-Auswahl fehlt unter der Zeile"); });
      await step("Einstellungen › cals › Symbol zu", async () => { click('.settings [data-act="calIcon"]'); await sleep(600); /* Zuklappen ist animiert */ if (document.querySelector(".settings .st-iconedit")) throw new Error("Symbol-Auswahl blieb offen"); });
    }
    if (p === "colors") await step("Einstellungen › colors: Farben zugeklappt", () => {
      const S = q => document.querySelector(".settings " + q), n = () => document.querySelectorAll(".settings .st-cal").length;
      if (n()) throw new Error("nicht zugeklappt");
      click('.settings [data-fold="farben:cals"]'); if (!S("[data-cal-set]")) throw new Error("Kalenderfarben fehlen"); click('.settings [data-fold="farben:lists"]'); if (n() !== TASK_LISTS.length) throw new Error("Listenfarben: " + n()); click('.settings [data-fold="farben:lists"]');
    });
    if (p === "links") for (const id of ["teamup", "btwb"]) await step("Einstellungen › links › " + id + ": Optionen nur, wenn eingeschaltet", () => {
      const had = getSetting("svc-" + id, undefined), fields = () => document.querySelectorAll(".settings [data-sk]").length, tgl = `.settings [data-svc="${id}"]`;
      setSetting("svc-" + id, false); click(`.settings .st-row[data-go="svc-${id}"]`);
      try {
        const off = fields(); click(tgl); const on = fields(); click(tgl);
        if (off || !on || fields()) throw new Error([off, on, fields()].join());
        if (id === "teamup") { click(tgl); { const was = getSetting("teamupCal", undefined); try { click('.settings [data-tu-cal="Reisen"]'); if (feedCal() !== "Reisen" || document.querySelector(".settings [data-tu-cal].is-on")?.dataset.tuCal !== "Reisen") throw new Error("Kalender für Teamup-Termine"); } finally { setSetting("teamupCal", was); } } const keep = getSetting("quota", undefined), S = k => document.querySelector(".settings " + k); try {
          click('.settings [data-qm="limit"]'); if (!S("[data-lim]") || !S(".st-from")) throw new Error("Limit fehlt"); click('.settings [data-qper="week"]'); if (S(".st-from")) throw new Error("Monatsbeginn bei Woche");
          click('.settings [data-act="limAdd"]'); if (document.querySelectorAll(".settings [data-lim]").length !== 2) throw new Error("zweites Limit"); click('.settings [data-act="limDel"]'); if (document.querySelectorAll(".settings [data-lim]").length !== 1) throw new Error("Limit nicht entfernt");
          click('.settings [data-qm="card"]'); click('.settings [data-act="cardCal"]'); click(".settings .st-cardcal [data-date]"); if (S(".st-cardcal") || !S('[data-act="cardNo"]')) throw new Error("Ablaufdatum"); click('.settings [data-qm="free"]'); if (S(".st-lim")) throw new Error("unbegrenzt zeigt Limits");
        } finally { setSetting("quota", keep); } }
        click(".settings .st-back"); if (!document.querySelector('.settings .st-row[data-go="svc-teamup"]')) throw new Error("Zurück führte nicht zu den Integrationen");
      } finally { setSetting("svc-" + id, had); }
    });
    await step("Einstellungen › " + p + " zurück", () => click(".settings .st-back"));
  }
  await step("Einstellungen › Vorschlagsliste: Antippen übernimmt den Eintrag", async () => {
    const had = getSetting("evKeepX", []); setSetting("evKeepX", []);
    click('.settings .st-row[data-go="notify"]');
    try {
      const f = document.querySelector('.settings [data-combo="keep"]'); f.focus(); if (document.activeElement !== f) throw new Error("kein Fokus");
      f.dispatchEvent(new Event("input", { bubbles: true }));
      const o = document.querySelector(".settings .st-sugg:not([hidden]) [data-sugg]"); if (!o) throw new Error("keine Vorschläge");
      const v = o.dataset.sugg; o.click();
      if (getSetting("evKeepX", [])[0] !== v) throw new Error("nicht übernommen");
    } finally { setSetting("evKeepX", had); click(".settings .st-back"); }
  });
  await step("Quelltext: keine vom System gezeichneten Auswahllisten", async () => {
    const bad = []; for (const m of ["settings", "sheet", "wod", "detail", "agenda", "search"]) if (/<(select|datalist)[\s>]/.test((await (await fetch(`js/${m}.js`)).text()).replace(/^\s*\/\/.*$/gm, ""))) bad.push(m);
    if (bad.length) throw new Error(bad.join());
  });
  await step("BTWB: Schlüssel und Track über den Link finden, Fehler unterscheiden", async () => {
    const pg = '<div data-track_ids=123,456></div><script id="btwb_config" data-api_key=abcd1234efgh></script>', web = { "https://box.example/": '<a href="/impressum">x</a><a href="/workout-of-the-day?a=1">WOD</a>', "https://box.example/workout-of-the-day": pg };
    const get = async u => { if (!web[u]) throw new Error("status"); return web[u]; }, r = await findBtwb("box.example", get);
    const errs = await Promise.all(["kein link", "https://weg.example/", "<p>nichts</p>"].map(x => findBtwb(x, get).then(() => "", e => e.message)));
    if (r.key !== "abcd1234efgh" || r.track !== "123,456" || errs.join() !== "url,status,none") throw new Error(JSON.stringify([r, errs]));
  });
  await step("Einstellungen schließen", () => closeSettings(true));
  await step("Design: gespeichertes oder Standard „pastell“ ist gesetzt, Designs eindeutig", () => {
    const st = localStorage.getItem("design") || "pastell", want = { original: "sonnenaufgang", klar: "koralle" }[st] || st, got = document.documentElement.dataset.design;
    if (want !== got) throw new Error(`Design ${got} statt ${want}`);
    const ids = DESIGNS.map(d => d.id);
    if (new Set(ids).size !== ids.length || ids[0] !== "pastell" || !ids.includes("sonnenaufgang") || !ids.includes("koralle")) throw new Error("DESIGNS: " + ids.join(","));
  });
  await step("Icons: App-Emojis als Font-Awesome-SVG (auch Hautton-Varianten), andere bleiben Emoji", () => {
    for (const e of ["📅", "💼", "🔔", "🎂", "🏋🏼‍♂️", "🏃🏻‍♂️", "🧘🏻‍♂️", "💇🏻‍♂️", "🙋🏼‍♂️", "🪚", "🍲", "🧺", "📞", "🦷", "⭐", "💬", "🧑‍💻", "👩🏻‍💻"]) if (!iconHTML(e).includes("ic-svg")) throw new Error("kein SVG für " + e);
    for (const n of ["headset", "comments", "users", "chalkboard", "bus-side", "road", "location-arrow"]) if (!iconHTML("fa:" + n).includes("ic-svg")) throw new Error("kein SVG für fa:" + n);
    if (iconHTML("🦄") !== "🦄") throw new Error("fremdes Emoji verändert");
  });
  await step("Listen: eigene Reihenfolge in der Gruppe, neue oben, wichtige vor den übrigen", () => {
    const a = { id: "a" }, b = { id: "b" }, c = { id: "c" }, n = { id: "n" }, i = { id: "i", important: true, pos: 5000 };
    placeTask(c, [a, b], 0); // c nach vorn: a und b bekommen einmal Abstände, c davor
    const order = () => [n, a, b, c, i].slice().sort(byOrder).map(x => x.id).join("");
    if (order() !== "incab") throw new Error("Reihenfolge " + order());
    placeTask(a, [n, c, b].filter(x => x.pos != null), 2); // a ans Ende (n ohne pos bleibt oben)
    if (order() !== "incba" || c.pos >= b.pos) throw new Error("Reihenfolge " + order());
    const keep = c.pos; placeTask(b, [c, a], 1); // b zwischen c und a: nur b ändert sich
    if (c.pos !== keep || !(c.pos < b.pos && b.pos < a.pos)) throw new Error("Nachbarn geändert");
  });
  await step("Task in einen Task schieben: Titel, Notiz und eigene Subtasks kommen mit", () => {
    const show = t => readNote(t.note).subs.map(x => (doneSubs(t).has(x.key) ? "x " : "") + x.t).join("|");
    const t = { id: "n1", title: "Einkauf", note: "am Samstag\n- Milch\n- Brot", subs: { done: ["Milch"] } };
    nestTask(t, { id: "n2", title: "Baumarkt", note: "- Schrauben\n- Dübel", subs: { done: ["Dübel"] } });
    if (show(t) !== "x Milch|Brot|Baumarkt|Schrauben|x Dübel" || readNote(t.note).text !== "am Samstag") throw new Error(show(t));
    const u = { id: "n3", title: "Alltag", note: "eine Notiz" };
    nestTask(u, { id: "n4", title: "Praxis anrufen", note: "030 1234567" });
    const r = readNote(u.note);
    if (show(u) !== "Praxis anrufen" || r.text !== "eine Notiz" || r.refs[0]?.of !== "Praxis anrufen") throw new Error(JSON.stringify(r));
  });
  await step("Task in einen Task ziehen: verweilen macht ihn zum Subtask, schnell sortiert um", async () => {
    const l = TASK_LISTS[0], tk = ["a", "b", "c"].map((x, i) => ({ id: "nz" + x, title: "Ziehen " + x, done: false, list: l, important: true, pos: -9e9 + i, ...(x === "c" ? { due: isoDay(new Date()) } : {}) }));
    const before = snap(), row = x => document.querySelector(`.imp-box[data-box="Wichtig"] .imp-row[data-id="nz${x}"]`);
    TASKS.push(...tk); show("future", 0, true); await sleep(50);
    const drag = async (wait, right) => {
      const s = row("c").getBoundingClientRect(), z = row("a").getBoundingClientRect(), x = s.left + 80, ev = (type, y) => new PointerEvent(type, { bubbles: true, pointerType: "mouse", pointerId: 1, clientX: x, clientY: y, button: 0, buttons: 1 });
      row("c").querySelector(".task-title").dispatchEvent(ev("pointerdown", s.top + s.height / 2));
      for (const y of [s.top + s.height / 2 - 10, z.top + z.height / 2 - 2]) document.dispatchEvent(ev("pointermove", y));
      await sleep(wait); const lit = !!document.querySelector(".imp-row.is-nest");
      if (right) document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", pointerId: 1, clientX: x, clientY: z.top + z.height / 2 - 2, button: 2, buttons: 3 }));
      document.dispatchEvent(ev("pointerup", z.top + z.height / 2 - 2));
      return lit;
    };
    try {
      const s0 = snap(); await drag(0, true); await drag(500, true); if (snap() !== s0 || taskDragging() || document.querySelector(".row-line, .is-nest, .is-drag-src")) throw new Error("Rechtsklick bricht nicht ab"); await sleep(400);
      if (await drag(0) || !TASKS.some(t => t.id === "nzc") || !(tk[2].pos < tk[0].pos)) throw new Error("schnell: nicht umsortiert");
      tk[2].pos = -9e9 + 5; show("future", 0, true); await sleep(400);
      if (!await drag(500) || TASKS.some(t => t.id === "nzc") || readNote(TASKS.find(t => t.id === "nza").note).subs[0]?.t !== "Ziehen c") throw new Error("verweilen: kein Subtask");
      document.querySelector(".undo button").click(); await sleep(50);
      if (!TASKS.some(t => t.id === "nzc") || TASKS.find(t => t.id === "nza").note) throw new Error("Rückgängig stellt den Task nicht her");
    } finally { restoreSnap(before); show("future", 0, true); }
  });
  await step("Anzahl je Liste: abschaltbar, Geschenke standardmäßig aus", () => {
    const was = getSetting("count-Alltag", undefined), add = ["Alltag", "Geschenke"].map((list, i) => ({ id: "cn" + i, title: "Z", list, done: false }));
    const num = l => { const d = document.createElement("div"); d.innerHTML = tasksHTML(); return !!d.querySelector(`[data-box="${l}"] .imp-label small`); };
    TASKS.push(...add);
    try {
      setSetting("count-Alltag", undefined); if (!num("Alltag") || num("Geschenke")) throw new Error("falscher Standard");
      setSetting("count-Alltag", false); if (num("Alltag")) throw new Error("aus, aber Zahl da");
    } finally { setSetting("count-Alltag", was); add.forEach(t => TASKS.splice(TASKS.indexOf(t), 1)); }
  });
  await step("Vorschlagslisten: Geschenke standardmäßig aus, Alltag an", () => { if (suggestsList("Geschenke") || !suggestsList("Alltag")) throw new Error("falscher Standard"); });
  await step("Anzeigen: „Nur Kalender“ und „Versteckt“ stehen in der Liste hinter dem Augen-Symbol, „Überall“ offen", () => {
    if (!listHidden({ noList: true }) || !listHidden({ inCal: false }) || listHidden({})) throw new Error("falsch einsortiert");
  });
  await step("Vorschläge: wichtige zuerst, dann Alltag, Shopping zuletzt", () => {
    const l = [{ id: "s", list: "Shopping", carried: 5 }, { id: "f", list: "Finanzen" }, { id: "a", list: "Alltag" }, { id: "i", list: "Shopping", important: true }].sort(bySuggest).map(t => t.id).join("");
    if (l !== "iafs") throw new Error("Reihenfolge " + l);
  });
  const freeLists = () => TASK_LISTS.filter(l => !listWindows()[l] && suggestsList(l) && l !== "Sport"); // Listen ohne Zeitfenster und Sonderregel
  await step("Agenda-Vorschläge: verschiedene Listen reihum auf die Pausen verteilt, nicht alle in die erste", () => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    const [l1, l2] = freeLists();
    if (!l2) return;
    const tk = [["a", l1], ["b", l2]].map(([x, list]) => ({ id: "tq" + x, title: "Vorschlag " + x, done: false, list, important: true }));
    TASKS.push(...tk);
    try {
      const gaps = freeSlots(new Date(d.getFullYear(), d.getMonth(), d.getDate(), T_START, 0)).filter(([a, b]) => b - a >= 60);
      if (gaps.length < 2) return; // nur eine Pause: nichts zu verteilen
      const mine = agSuggestions(d, 12).filter(x => x.task.id.startsWith("tq")).map(x => x.start);
      const gapOf = m => gaps.findIndex(([a, b]) => m >= a && m < b);
      if (mine.length < 2 || gapOf(mine[0]) === gapOf(mine[1])) throw new Error("beide in derselben Pause: " + mine.join(","));
    } finally { tk.forEach(x => TASKS.splice(TASKS.indexOf(x), 1)); }
  });
  // Tag mit mindestens zwei Pausen, alle mindestens 90 Min. (Beispieldaten haben wiederkehrende Termine); nur die Tasks des Tests, Zeitfenster und Dauern wie vorgegeben
  const twoGaps = fn => { const tk = [], keep = TASKS.splice(0, TASKS.length), was = ["windows", "durs"].map(k => getSetting(k, undefined));
    setSetting("windows", {}); setSetting("durs", {});
    try {
      let d = null, gaps = [];
      for (let i = 0; i < 60 && !d; i++) { const x = new Date(2030, 0, 14 + i), g = freeSlots(new Date(2030, 0, 14 + i, 8)); if (g.length >= 2 && g.every(([a, b]) => b - a >= 90)) { d = x; gaps = g; } }
      if (!d) throw new Error("kein Tag mit zwei Pausen gefunden");
      return fn(d, tk, m => gaps.findIndex(([a, b]) => m >= a && m < b), gaps);
    } finally { TASKS.splice(0, TASKS.length, ...keep); ["windows", "durs"].forEach((k, i) => setSetting(k, was[i])); } };
  const mk = (tk, list, rest = {}) => { const t = { id: "tq" + tk.length, title: "Vorschlag " + tk.length, done: false, list, important: true, ...rest }; tk.push(t); TASKS.push(t); return t; };
  const hm = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  await step("Agenda-Vorschläge: gleiche Liste in dieselbe Pause, andere Liste in die nächste", () => twoGaps((d, tk, gap) => {
    const [l1, l2] = freeLists();
    if (!l2) return;
    const a = mk(tk, l1), b = mk(tk, l2), c = mk(tk, l1), got = agSuggestions(d, 12), at = t => got.find(x => x.task === t)?.start;
    if ([a, b, c].some(t => at(t) == null)) throw new Error("nicht alle vorgeschlagen");
    if (gap(at(a)) !== gap(at(c)) || gap(at(b)) === gap(at(a))) throw new Error(`a ${at(a)}, b ${at(b)}, c ${at(c)}`);
  }));
  await step("Agenda-Vorschläge: zu einem schon eingeplanten Task derselben Liste in dessen Pause", () => twoGaps((d, tk, gap, gaps) => {
    const [l1, l2] = freeLists();
    if (!l2) return;
    const p = gaps[0][1] - 30; // eingeplant am Ende der ersten Pause: ohne die Regel käme y reihum in die zweite
    mk(tk, l2, { due: isoDay(d), time: hm(p), planned: true });
    const x = mk(tk, l1), y = mk(tk, l2), got = agSuggestions(d, 12), at = t => got.find(g => g.task === t)?.start;
    if (at(x) == null || at(y) == null || gap(at(y)) !== 0) throw new Error(`x ${at(x)}, y ${at(y)}, eingeplant ${p}`);
  }));
  await step("Agenda-Vorschläge: nach dem Hinzufügen bleiben die übrigen stehen, neue erst, wenn alle weg sind", async () => {
    const before = snap(), [l1] = freeLists(), btn = document.getElementById("bar-agtasks"), grid = document.getElementById("bar-aggrid");
    const shown = () => [...document.querySelectorAll(".a-card.is-sugg, .g-event.is-sugg")].map(x => x.dataset.sugg + "@" + x.dataset.s);
    const add = async i => { document.querySelectorAll(".a-card.is-sugg .a-sadd, .g-event.is-sugg .a-sadd")[i].click(); await sleep(420); };
    try {
      setTasks(Array.from({ length: 7 }, (_, i) => ({ id: "th" + i, title: "Halten " + i, done: false, list: l1, important: true }))); saveTasks();
      for (const raster of [false, true]) {
        show("today", 0, true); await sleep(450);
        document.querySelectorAll(".a-strip")[2].children[1].click(); await sleep(450); // ein Tag der nächsten Woche: hängt nicht an der Uhrzeit
        if (raster) { grid.click(); await sleep(450); }
        btn.click(); await sleep(60);
        const first = shown();
        if (first.length < 3) throw new Error((raster ? "Raster" : "Liste") + ": nur " + first.length + " Vorschläge");
        await add(1);
        const rest = first.filter((_, i) => i !== 1);
        if (shown().join() !== rest.join()) throw new Error((raster ? "Raster" : "Liste") + ": " + first + " -> " + shown());
        [...document.querySelectorAll(".undo:not(.is-note) button")].pop().click(); await sleep(420);
        if (shown().join() !== first.join()) throw new Error("Rückgängig: " + shown());
        if (raster) { btn.click(); await sleep(60); continue; }
        for (let n = first.length; n; n--) await add(0);
        if (!shown().length || shown().some(x => first.includes(x))) throw new Error("danach keine neuen: " + shown());
        btn.click(); await sleep(60);
        setTasks(TASKS.map(t => ({ ...t, due: undefined, time: undefined, planned: undefined }))); saveTasks();
      }
    } finally { restoreSnap(before); show("week", 0, true); }
  });
  await step("Tagesüberblick und Abendrückblick: nur eingeschaltet, abends nur mit offenen Tasks; „Morgen erledigen“ verschiebt einmalige", () => {
    const keys = ["digestDay", "digestEve", "digestDayAt", "digestEveAt", "rollover"], was = keys.map(k => getSetting(k, undefined));
    const d = new Date(); d.setDate(d.getDate() + 3); const iso = isoDay(d), next = isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    const tk = [{ id: "td1", title: "Abend A", done: false, list: "Alltag", due: iso }, { id: "td2", title: "Abend B", done: false, list: "Alltag", due: iso, time: "18:00" }, { id: "td3", title: "Serie", done: false, list: "Alltag", due: iso, repeat: "weekly" }];
    try {
      setSetting("digestDay", false); setSetting("digestEve", false);
      if (digestPlan().length) throw new Error("aus, aber geplant");
      setSetting("digestDay", true); setSetting("digestEve", true); setSetting("digestDayAt", 420); setSetting("digestEveAt", 1200);
      TASKS.push(...tk);
      const p = digestPlan().filter(x => x.occ === iso), eve = p.find(x => x.kind === "eve"), day = p.find(x => x.kind === "day");
      if (!day || new Date(day.at).getHours() !== 7) throw new Error("Tagesüberblick fehlt oder falsche Zeit");
      if (!eve || new Date(eve.at).getHours() !== 20 || !eve.rows.some(r => r.k === "task" && r.title === "Abend B" && !r.time) || !eve.rows.some(r => r.title === "Abend A")) throw new Error("Abendrückblick: " + JSON.stringify(eve?.lines));
      const btn = on => { setSetting("rollover", on); return digestPlan().find(x => x.occ === iso && x.kind === "eve").move; };
      if (btn(true) || !btn(false)) throw new Error("„Morgen erledigen“ nur ohne automatisches Nachziehen");
      if (!applyTaskAction({ act: "tomorrow", occ: iso }) || tk[0].due !== next || tk[1].due !== next || tk[1].time !== "18:00" || tk[2].due !== iso) throw new Error("Morgen erledigen: " + tk.map(t => t.due).join(","));
    } finally { tk.forEach(x => { const i = TASKS.indexOf(x); if (i >= 0) TASKS.splice(i, 1); }); keys.forEach((k, i) => setSetting(k, was[i])); }
  });
  await step("Ablage im Plan: ohne Geschenke und ohne ausgeblendete Tasks", () => {
    const add = [{ id: "tz1", title: "G", list: "Geschenke", done: false }, { id: "tz2", title: "A", list: "Alltag", done: false }, { id: "tz3", title: "H", list: "Alltag", done: false, inCal: false }];
    TASKS.push(...add);
    try { const ids = trayTasks().map(t => t.id); if (ids.includes("tz1") || ids.includes("tz3") || !ids.includes("tz2")) throw new Error("Ablage: " + ids.filter(i => i.startsWith("tz")).join(",")); }
    finally { add.forEach(t => TASKS.splice(TASKS.indexOf(t), 1)); }
  });
  await step("Ablage im Plan: volle Breite, weiße Fläche reicht bis zum Bildschirmrand, Chips starten an der Kalenderkante", async () => {
    show("week", 0, true);
    const btn = document.getElementById("bar-tpl"), tray = document.querySelector(".tray");
    if (tray.hidden) btn.click();
    try {
      tray.getAnimations().forEach(x => x.finish());
      const t = tray.getBoundingClientRect(), box = getComputedStyle(document.body, "::before"), top = innerHeight - parseFloat(box.height);
      if (Math.abs(t.width - document.documentElement.clientWidth) > 1) throw new Error("Breite " + t.width);
      if (Math.abs(t.top - top) > 1.5) throw new Error("Fläche beginnt bei " + top + ", Ablage bei " + t.top);
      if (box.position !== "fixed" || box.bottom !== "0px") throw new Error("Fläche endet nicht am Bildschirmrand");
    } finally { btn.click(); tray.getAnimations().forEach(x => x.finish()); }
  });
  await step("Versteckte Tasks: Auge zu durchgestrichen, aufgeklappt offen und gefärbt", async () => {
    const was = localStorage.getItem("box-open"), add = [{ id: "ty1", title: "Sichtbar", list: "Alltag", done: false }, { id: "ty2", title: "Versteckt", list: "Alltag", done: false, inCal: false }];
    TASKS.push(...add);
    try {
      localStorage.setItem("box-open", JSON.stringify({ Wichtig: false, Alltag: true })); show("future", 0, true);
      const b = [...document.querySelectorAll('[data-box="Alltag"] .nocal-btn, [data-box="Alltag"] .nocal-head')].find(x => x.offsetWidth);
      const look = () => { b.getAnimations({ subtree: true }).forEach(x => x.finish()); return [getComputedStyle(b.querySelector(".eye-x")).opacity, getComputedStyle(b).color]; };
      const zu = look(); b.click(); const auf = look(); b.click(); const wieder = look();
      if (zu[0] !== "1" || auf[0] !== "0" || wieder[0] !== "1" || zu[1] === auf[1]) throw new Error(JSON.stringify([zu, auf, wieder]));
    } finally { add.forEach(t => TASKS.splice(TASKS.indexOf(t), 1)); was == null ? localStorage.removeItem("box-open") : localStorage.setItem("box-open", was); show("week", 0, true); }
  });
  await step("Versteckte Tasks: Schalter im Kopf blättert in langer Liste dorthin, in kurzer nicht", async () => {
    const was = localStorage.getItem("box-open"), mk = n => [...Array(n)].map((_, i) => ({ id: "tv" + i, title: "Zeile " + i, list: "Alltag", done: false })).concat([{ id: "tvh", title: "Versteckt", list: "Alltag", done: false, inCal: false }]);
    const keep = TASKS.splice(0);
    try {
      for (let n = 60, again = 3; n; ) {
        TASKS.splice(0, TASKS.length, ...mk(n)); localStorage.setItem("box-open", JSON.stringify({ Wichtig: false, Alltag: true })); show("future", 0, true);
        await new Promise(r => setTimeout(r, 120));
        const box = document.querySelector('[data-box="Alltag"]'), sc = box.querySelector(".imp-body > div");
        box.querySelector(".nocal-head").click(); await new Promise(r => setTimeout(r, 700)); if (!box.isConnected && again--) continue; // dazwischen neu gezeichnet (Minutenwechsel, clockTick): noch einmal
        const v = box.querySelector('[data-id="tvh"]').getBoundingClientRect(), s = sc.getBoundingClientRect();
        if (v.top < s.top || v.bottom > s.bottom + 1 || (n === 1 && sc.scrollTop) || (n === 60 && !sc.scrollTop)) throw new Error(n + ": " + [v.top, v.bottom, s.top, s.bottom, sc.scrollTop].map(Math.round)); n = n === 60 ? 1 : 0;
      }
    } finally { TASKS.splice(0, TASKS.length, ...keep); was == null ? localStorage.removeItem("box-open") : localStorage.setItem("box-open", was); show("week", 0, true); }
  });
  await step("Strg+1/2/3 wechselt den Reiter", () => {
    const sel = () => [...document.querySelectorAll('[role="tab"]')].findIndex(t => t.getAttribute("aria-selected") === "true");
    for (const n of [1, 3, 2]) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: String(n), ctrlKey: true, bubbles: true, cancelable: true }));
      if (sel() !== n - 1) throw new Error("Strg+" + n + " wechselte nicht (Reiter " + (sel() + 1) + ")");
    }
  });
  await step("Agenda: Wischen in der Wochenleiste wählt den ersten Tag der neuen Woche", async () => {
    show("today"); await sleep(100);
    const first = n => isoDay(addDays(mondayOf(new Date()), 7 * n)), r = [];
    for (const d of [-1, 1]) {
      const clip = document.querySelector(".a-strip-clip"), b = clip.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + 10, w = b.width * .4 * d * dirX;
      const ev = (t, dx) => clip.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x + dx, clientY: y, pointerId: 1 }));
      ev("pointerdown", 0); ev("pointermove", w / 2); ev("pointermove", w); ev("pointerup", w); await sleep(400);
      r.push(isoDay(agendaDay()), document.querySelectorAll(".a-strip")[1].querySelector(".a-day.is-sel") === document.querySelectorAll(".a-strip")[1].firstElementChild);
    }
    show("today");
    if (r.join() !== [first(1), true, first(0), true].join()) throw new Error(r.join());
  });
  await step("Widget: Tipp auf die leere Fläche zeichnet eine schon offene Seite nicht neu", () => {
    for (const [name, other] of [["today", "future"], ["future", "today"]]) {
      show(other); goTo(name); const el = document.querySelector("#view").firstElementChild;
      if (document.querySelector('[role="tab"][aria-selected="true"]').dataset.view !== name) throw new Error(name + " nicht geöffnet");
      goTo(name); if (!el.isConnected) throw new Error(name + " neu gezeichnet");
    }
    goTo("week", addDays(new Date(), 7)); const next = weekOffset; goTo("week", new Date()); // Termin im Widget: Plan in seiner Woche
    if (next !== 1 || weekOffset !== 0) throw new Error("Woche " + next + " / " + weekOffset);
  });
  await step("Widget: offenes Fenster wird ohne Ausblenden ersetzt, Task ohne Datum lässt sich planen", async () => {
    const box = document.querySelector(".detail"), a = taskEvent({ id: "tx1", title: "Alt", list: "Alltag" }), b = taskEvent({ id: "tx2", title: "Neu", list: "Alltag", due: isoDay(new Date()) });
    openDetail({ ...a, day: new Date(), start: "10:00", end: "10:00" }); if (box.querySelector(".dt-plan") || !box.querySelector(".dt-remove")) throw new Error("mit Uhrzeit: Entplanen fehlt"); closeLayers(); // Planen nur ohne festen Zeitpunkt
    openDetail(a); if (!box.querySelector(".dt-plan")) throw new Error("Planen fehlt");
    box.querySelector(".dt-plan").click(); if (detailOpen || !dnd?.sticky || !document.querySelector(".pick-hint")) throw new Error("Task nicht aufgenommen");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(500); if (dnd) throw new Error("Abbrechen geht nicht");
    openDetail(a);
    closeLayers(); if (detailOpen || !box.hidden) throw new Error("altes Fenster noch da");
    openSheet(null, null, null, true); const sh = document.querySelector(".sheet:not(.detail)"); if (dirty() || sh.getAnimations().length) throw new Error("Eingabefenster bewegt sich"); if (!blankFor(null) || blankFor("Wichtig")) throw new Error("leeres Fenster nicht erkannt");
    sh.querySelector(".sh-title").value = "Halb"; if (!dirty()) throw new Error("Eingabe nicht erkannt"); sh.querySelector(".sh-title").value = ""; closeLayers(); if (!sh.hidden) throw new Error("Eingabefenster noch da");
    openDetail(b, true); if (!box.textContent.includes("Neu") || box.getAnimations().length) throw new Error("neues Fenster bewegt sich");
    closeLayers();
  });
  await step("Reiter Tasks: Tipp auf einen Task öffnet die Details, von dort zum Bearbeiten", async () => {
    const had = localStorage.getItem("box-open"), box = document.querySelector(".detail"), day = isoDay(addDays(new Date(), 1));
    const a = { id: "tdt1", title: "Detailtest", done: false, list: TASK_LISTS[1], due: day, time: "09:30" }, b = { id: "tdt2", title: "Serientest", done: false, list: TASK_LISTS[1], due: day, repeat: "daily" };
    TASKS.push(a, b);
    try {
      showList(TASK_LISTS[1]); show("future", 0, true);
      click('.imp-row[data-id="tdt1"] .task-title');
      if (!detailOpen || !box.textContent.includes("Detailtest") || !box.textContent.includes("09:30")) throw new Error("Details fehlen: " + box.textContent.slice(0, 80));
      click(".detail .dt-edit"); const sh = document.querySelector(".sheet:not(.detail)");
      if (detailOpen || sh.hidden || sh.querySelector(".sh-title").value !== "Detailtest") throw new Error("Bearbeiten öffnet nicht");
      closeLayers(); await sleep(300);
      click('.imp-row[data-id="tdt2"] .task-title'); click(".detail .dt-check"); await sleep(700);
      if (b.done || b.due !== isoDay(addDays(new Date(), 2)) || b.skip) throw new Error("Serie: " + b.due + " " + b.skip);
    } finally {
      closeLayers(); for (const x of [a, b]) { const i = TASKS.findIndex(t => t.id === x.id); if (i >= 0) TASKS.splice(i, 1); }
      if (had == null) localStorage.removeItem("box-open"); else localStorage.setItem("box-open", had);
    }
  });
  await step("Subtasks: abhaken bleibt am Platz, beim nächsten Öffnen unten, bearbeiten", async () => {
    const had = localStorage.getItem("box-open"), box = document.querySelector(".detail"), id = "tsu1", get = () => TASKS.find(x => x.id === id), names = () => [...box.querySelectorAll(".su-t")].map(x => x.textContent).join();
    TASKS.push({ id, title: "Subtest", done: false, list: TASK_LISTS[1], note: "Text\n- A chefkoch.de\n- B\n- C" });
    const open = () => click(`.imp-row[data-id="${id}"] .task-title`), badge = () => document.querySelector(`.imp-row[data-id="${id}"] .sub-n`)?.textContent;
    try {
      showList(TASK_LISTS[1]); show("future", 0, true); if (badge() !== "0/3") throw new Error("Zähler " + badge());
      open(); click('.detail [data-sub="A"]');
      if (names() !== "A,B,C" || badge() !== "1/3" || get().done || !detailOpen || !box.querySelector('.dt-link[data-copy="chefkoch.de"]')) throw new Error("Abhaken: " + names() + " " + badge());
      closeLayers(); await sleep(300); open(); if (names() !== "B,C,A") throw new Error("Reihenfolge " + names());
      click(".detail .dt-edit"); const sh = document.querySelector(".sheet:not(.detail)"), ins = () => [...sh.querySelectorAll(".ed-r input")];
      if (sh.querySelector(".tk-note").value !== "Text" || ins().map(x => x.value).join() !== "A chefkoch.de,B,C" || dirty()) throw new Error("Felder " + ins().map(x => x.value).join());
      ins()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); if (sh.hidden || ins().length !== 4) throw new Error("Enter legt keinen an");
      ins()[2].value = "Neu"; ins()[2].dispatchEvent(new Event("input", { bubbles: true })); sh.querySelectorAll(".ed-x")[3].click(); if (ins().length !== 3 || !reduced() && !sh.querySelector(".ed-out")) throw new Error("Löschen klappt die Zeile nicht zu");
      if (!dirty()) throw new Error("Änderung nicht erkannt");
      click(".sheet:not(.detail) .sh-save"); await sleep(400);
      if (get().note !== "Text\n- A chefkoch.de\n- B\n- Neu" || badge() !== "1/3") throw new Error(get().note + badge());
    } finally {
      closeLayers(); const i = TASKS.findIndex(x => x.id === id); if (i >= 0) TASKS.splice(i, 1);
      if (had == null) localStorage.removeItem("box-open"); else localStorage.setItem("box-open", had);
    }
  });
  await step("Termin: Notiz mit Subtasks speichern, abhaken und bearbeiten", async () => {
    const n0 = EXTRA.length, all = snap(), sh = document.querySelector(".sheet:not(.detail)");
    try {
      openSheet(null, { slot: true, title: "Notiztest", date: isoDay(new Date()), start: "22:00", end: "01:00" }, null, true);
      if (sh.querySelector(".tm [data-panel=end] span").textContent !== T("+1 Tag")) throw new Error("„+1 Tag“ fehlt");
      click('.sheet [data-panel="repeat"]'); click('.sheet [data-rp="weekly"]');
      if (!sh.querySelector(".dt-f .is-rep") || !sh.querySelector('[data-panel="repeat"].is-set')) throw new Error("Wiederholung nicht am Datum");
      const n = sh.querySelector(".tk-note"); n.value = "Karte\n- Bilder\n- Pass"; n.dispatchEvent(new Event("input", { bubbles: true }));
      click(".sheet:not(.detail) .sh-save"); await sleep(400);
      const x = () => EXTRA[EXTRA.length - 1], occ = x().date;
      if (EXTRA.length !== n0 + 1 || x().note !== "Karte\n- Bilder\n- Pass") throw new Error("Notiz: " + x()?.note);
      const ev = () => ({ ...eventsForWeek(mondayOf(new Date())).find(e => e.extra === x() && !e.cont) });
      openDetail(ev(), true); click('.detail [data-sub="Pass"]');
      if (x().subs?.done.join() !== "Pass" || x().subs.on !== occ) throw new Error("Haken: " + JSON.stringify(x().subs));
      closeLayers(); openSheet(x(), null, occ, true);
      if (sh.querySelector(".tk-note").value !== "Karte" || sh.querySelectorAll(".ed-r").length !== 2) throw new Error("Bearbeiten zeigt die Subtasks nicht");
      sh.querySelector(".sh-title").value = "Notiztest 2"; click(".sheet .sh-save"); click('.sheet [data-scope="all"]'); await sleep(400);
      if (x().title !== "Notiztest 2" || x().note !== "Karte\n- Bilder\n- Pass" || x().subs?.done.join() !== "Pass") throw new Error("Gespeichert: " + JSON.stringify(x()));
      const subs = () => [...document.querySelectorAll(".detail .su-i")].map(r => r.dataset.sub).join(); // Subtask löschen, Details wieder öffnen, Rückgängig: er steht wieder im offenen Fenster
      openSheet(x(), null, occ, true); sh.querySelectorAll(".ed-r .ed-x")[1].click(); await sleep(350); click(".sheet .sh-save"); click('.sheet [data-scope="all"]'); await sleep(400);
      openDetail(ev(), true); if (subs() !== "Bilder") throw new Error("nicht gelöscht: " + subs());
      click(".undo button"); if (subs() !== "Bilder,Pass" || document.querySelector(".detail").hidden) throw new Error("Rückgängig fehlt in den Details: " + subs());
      click('.detail [data-sub="Bilder"]'); if (!x().subs?.done.includes("Bilder")) throw new Error("Details hängen am alten Eintrag");
    } finally { closeLayers(); EXTRA.splice(0, EXTRA.length, ...JSON.parse(all)[0]); saveExtra(); }
  });
  await step("Tasks-Widget: Tipp auf den Listennamen klappt genau diese Liste auf", () => {
    const had = localStorage.getItem("box-open"), k = TASK_LISTS[1];
    const opened = () => [...document.querySelectorAll(".imp-box.is-open")].map(b => b.dataset.box).join();
    show("today"); showList(k); const fresh = opened(); // aus einem anderen Reiter
    show("future"); const row = document.querySelector(".imp-box"); showList(k); if (!row.isConnected) throw new Error("neu gezeichnet statt aufgeklappt");
    const open = opened();
    if (had == null) localStorage.removeItem("box-open"); else localStorage.setItem("box-open", had);
    if (open !== k || fresh !== k) throw new Error("offen: " + fresh + " / " + open);
  });
  await step("Spracheingabe aus dem Tasks-Widget: beginnt als Task, wechselt nur auf ausdrücklichen Wunsch", async () => {
    startDictation({ engine: false, task: true }); await sleep(500);
    const task = () => draft.type === "reminder", r = [task()];
    for (const t of ["Morgen um 15 Uhr Zahnarzt", "Termin morgen um 15 Uhr Zahnarzt"]) { dictateText(t); r.push(task()); }
    endDictation(); voiceCommand("drop"); await sleep(400);
    startDictation({ engine: false }); await sleep(500); r.push(task()); endDictation(); voiceCommand("drop"); await sleep(400);
    if (r.join() !== "true,true,false,false") throw new Error(r.join());
  });
  await step("Spracheingabe: Blase füllt sich, Nachsprechen ergänzt, Speichern legt den Termin an", async () => {
    show("today", 0, true);
    const n0 = EXTRA.length;
    if (!startDictation({ engine: false })) throw new Error("Blase öffnete nicht");
    await sleep(500);
    dictateText("Erinnere mich an Fenster putzen");
    if (document.querySelector('.sheet [data-panel="date"].is-ask')) throw new Error("Task fragt nach dem Datum, obwohl es freiwillig ist");
    if (document.querySelector('.sheet .dt-f .vx-ok')) throw new Error("Task ohne Datum trägt eine Plakette am Datum");
    dictateText("Erstelle einen Reminder mit dem Titel Test um 12 Uhr");
    if (!document.querySelector('.sheet .dt-f .vx-ok.is-auto')) throw new Error("ergänztes Datum ohne Auto-Plakette");
    for (const [t, n] of [["0 Uhr", 1], ["23:59 Uhr", 0]]) { // Uhrzeit heute schon vorbei: morgen
      dictateText("Erstelle einen Reminder mit dem Titel Test um " + t);
      const w = addDays(new Date(), n).getDate(), b = document.querySelector('.sheet [data-panel="date"] b').textContent;
      if (!new RegExp("(^|\\D)" + w + "(\\D|$)").test(b)) throw new Error(t + ": Datum " + b + " statt Tag " + w);
    }
    dictateText("Erstelle einen Reminder mit dem Titel Test morgen um 12 Uhr");
    if (!document.querySelector('.sheet .dt-f .vx-ok:not(.is-auto)')) throw new Error("gesagtes Datum ohne Haken");
    dictateText("Termin Fenster putzen");
    if (!document.querySelector('.sheet [data-panel="date"].is-ask')) throw new Error("Termin fragt nicht nach dem Datum");
    dictateText("Morgen um 15 Uhr Sprachtest bei Praxis Weber eine Stunde vorher erinnern");
    if (!document.querySelector(".sheet .tm .vx-auto") || !document.querySelector('.sheet [data-notify="60"] .vx-ok')) throw new Error("Ende ohne „auto“ oder Vorlauf ohne Haken");
    endDictation();
    const sh = document.querySelector(".sheet.is-vx");
    if (!sh) throw new Error("keine Sprechblase");
    if (sh.querySelector(".sh-title").value !== "Sprachtest") throw new Error("Titel: " + sh.querySelector(".sh-title").value);
    if (!sh.querySelector(".vx-title") || !sh.querySelector(".vx-when") || !sh.querySelector(".vx-where")) throw new Error("Pillen fehlen");
    if (sh.querySelectorAll(".vx-ok:not(.is-auto)").length < 3) throw new Error("Plaketten fehlen");
    if (!document.querySelector(".vx-mic.is-idle")) throw new Error("Mikrofon nicht im Ruhezustand");
    startDictation({ engine: false }); dictateText("bis 17 Uhr"); endDictation();
    click(".sheet .sh-save"); await sleep(500);
    const x = EXTRA.slice(n0).find(e => e.title === "Sprachtest");
    if (!x) throw new Error("nicht gespeichert");
    const tm = isoDay(addDays(new Date(), 1));
    if (x.date !== tm || x.start !== "15:00" || x.end !== "17:00" || x.loc !== "Praxis Weber" || x.notify !== 60) throw new Error(JSON.stringify(x));
    if (document.querySelector(".sheet.is-vx")) throw new Error("Blase blieb offen");
    EXTRA.splice(EXTRA.indexOf(x), 1); saveExtra();
  }, 700);
  await step("Person sprechen: Name verknüpft, Auswahl bei mehreren, gespeichert", async () => {
    const real = window.Capacitor, before = snap(), P = [["Tatjana Lerchbaumer", "0171 3920011"], ["Anna Lindner", "0171 3920014"], ["Anna Vogt", "0171 3920012"]].map(([n, t]) => ({ n, tel: [["Mobil", t]], mail: [], ort: [] }));
    window.Capacitor = { isNativePlatform: () => true, Plugins: { Contacts: { names: async () => ({ list: P.map(p => p.n) }), search: async ({ q }) => ({ list: P.filter(c => c.n.startsWith(q)) }) } } };
    const val = () => document.querySelector(".sheet .sh-title").value, line = () => document.querySelector(".sheet .sh-who")?.textContent || "";
    try {
      startDictation({ engine: false }); await sleep(500); dictateText("Erinnere mich daran at Tatiana anzurufen"); await sleep(60);
      if (!val().startsWith("Tatjana Lerchbaumer") || !line().startsWith("0171 3920011") || !document.querySelector(".sheet .sh-mirror i")) throw new Error("at: " + val() + "|" + line());
      dictateText("Anna anrufen"); await sleep(60);
      if (val() !== "Anna anrufen" || line() || document.querySelectorAll(".sheet [data-vwho]").length !== 2) throw new Error("Auswahl: " + val() + "|" + line());
      click('.sheet [data-vwho="1"]'); await sleep(60);
      if (val() !== "Anna Vogt anrufen" || !line().startsWith("0171 3920012") || document.querySelector(".sheet [data-vwho]")) throw new Error("gewählt: " + val() + "|" + line());
      endDictation(); click(".sheet .sh-save"); await sleep(500);
      if (TASKS.find(t => t.title === "Anna Vogt anrufen")?.who?.v !== "0171 3920012") throw new Error("Task ohne Nummer");
    } finally { closeLayers(); if (real) window.Capacitor = real; else delete window.Capacitor; restoreSnap(before); show("week", 0, true); }
  }, 500);
  await step("Person im Titel: Vorschläge, Name farbig, passende Angabe, gespeichert an Task und Termin", async () => {
    const real = window.Capacitor, before = snap(), P = [{ n: "Tatjana Lerchbaumer", tel: [["Mobil", "0171 3920011"], ["Privat", "030 23125011"]], mail: [["Privat", "tatjana@example.com"]], ort: [] }, { n: "Tatjana Vogt", tel: [], mail: [], ort: [] }];
    const type = async v => { const i = document.querySelector(".sheet .sh-title"); i.focus(); i.value = v; i.setSelectionRange(v.length, v.length); i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(60); };
    const line = () => { const w = document.querySelector(".sheet .sh-who"); return w.hidden ? "" : w.querySelector("span").textContent; }, list = () => [...document.querySelectorAll(".sheet .sh-at:not([hidden]) button")].map(b => b.textContent);
    window.Capacitor = { isNativePlatform: () => true, Plugins: { Contacts: { search: async ({ q }) => ({ list: P.filter(c => c.n.toLowerCase().startsWith(q.toLowerCase())) }) } } };
    try {
      openTaskSheet({ id: "twho", title: "", done: false, list: "Alltag", due: isoDay(new Date()), time: "23:50" }, true); await sleep(400); const high = () => document.querySelector(".sheet").offsetHeight; let h0 = high(); await type("@Tat");
      if (list().join() !== "Tatjana Lerchbaumer,Tatjana Vogt") throw new Error("Vorschläge: " + list());
      click(".sheet [data-at]"); await sleep(60);
      const i = document.querySelector(".sheet .sh-title");
      if (i.value !== "Tatjana Lerchbaumer " || list().length || line() !== T("Nummer, E-Mail oder Anschrift") || document.querySelector(".sheet .sh-mirror i")?.textContent !== "Tatjana Lerchbaumer") throw new Error("Auswahl: " + i.value + "|" + line());
      if (Math.abs(high() - h0) > 1) throw new Error("Task höher: " + h0 + " → " + high());
      if (document.querySelector(".sheet .sh-wn").offsetParent) throw new Error("Task: Knopf Notiz zu viel");
      await type("Tatjana Lerchbaumer mailen"); if (!line().startsWith("tatjana@")) throw new Error("mailen: " + line());
      await type("Tatjana Lerchbaumer anrufen"); if (!line().startsWith("0171")) throw new Error("anrufen: " + line());
      click('.sheet [data-who="more"]'); await sleep(30); click('.sheet [data-num="mail:0"]'); if (!line().startsWith("tatjana@")) throw new Error("von Hand E-Mail: " + line());
      click('.sheet [data-who="more"]'); await sleep(30); click('.sheet [data-num="tel:1"]'); if (!line().startsWith("030")) throw new Error("andere Nummer: " + line());
      click(".sheet .sh-save"); await sleep(400);
      const t = TASKS.find(x => x.id === "twho"); if (JSON.stringify(t?.who) !== JSON.stringify({ n: "Tatjana Lerchbaumer", k: "tel", v: "030 23125011", l: "Privat" })) throw new Error("Task: " + JSON.stringify(t?.who));
      openDetail(taskEvent(t), true); const a = document.querySelector('.detail a[href="tel:03023125011"]'); closeLayers(); if (!a) throw new Error("Details ohne Nummer");
      openTaskSheet(t); await sleep(60); if (!line().startsWith("030")) throw new Error("Bearbeiten: " + line());
      click(".sheet .sh-x"); await sleep(400); P[0].ort = [["Privat", "Musterweg 12"]]; t.title = "Brief schreiben an Tatjana Lerchbaumer"; t.who = { n: "Tatjana Lerchbaumer", k: "mail", v: "tatjana@example.com" };
      openTaskSheet(t); await sleep(100); if (!line().startsWith("Musterweg")) throw new Error("Brief beim Öffnen: " + line());
      await type("Jemanden anrufen"); if (line() || document.querySelector(".sheet .sh-mirror")) throw new Error("Name weg, Person noch da");
      click(".sheet .sh-x"); await sleep(400);
      openSheet(); await sleep(400); h0 = high(); await type("Mail an @tat"); click(".sheet [data-at]"); await sleep(60); if (!line() || Math.abs(high() - h0) > 1) throw new Error("Termin höher: " + h0 + " → " + high());
      const ta = () => document.querySelector(".sheet .tk-note"); if (ta().offsetParent) throw new Error("Termin: Notiz neben der Angabe offen");
      click(".sheet .sh-wn"); ta().value = "Hallo"; ta().dispatchEvent(new Event("input", { bubbles: true })); if (!ta().offsetParent || Math.abs(high() - h0) > 1) throw new Error("Notiz schreiben: " + h0 + " → " + high());
      click(".sheet .sh-who"); if (ta().offsetParent || !document.querySelector(".sheet .sh-wn.is-set") || list().length) throw new Error("zurück zur Angabe"); click(".sheet .sh-save"); await sleep(400);
      if (EXTRA.find(x => x.title === "Mail an Tatjana Lerchbaumer")?.who?.v !== "tatjana@example.com") throw new Error("Termin ohne Adresse");
      if (EXTRA.find(x => x.title === "Mail an Tatjana Lerchbaumer").note !== "Hallo") throw new Error("Termin ohne Notiz");
    } finally { closeLayers(); if (real) window.Capacitor = real; else delete window.Capacitor; restoreSnap(before); show("week", 0, true); }
  }, 100);
  await step("Neuer Termin", () => openSheet());
  await step("Neuer Termin schließen", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  { // Plan: gespeicherter Termin leuchtet kurz in der dunklen Kalenderfarbe auf
    const n0 = EXTRA.length, d = isoDay(new Date());
    await step("Speichern im Plan: Termin leuchtet auf", async () => {
      setWeekOffset(0); show("week", 0, true);
      const x = { title: "Leuchttest", calendar: "Sport", date: d, start: "10:00", end: "11:00" }; EXTRA.push(x);
      openSheet(x); await sleep(300); click(".sh-save"); await sleep(100);
      const el = [...document.querySelectorAll("#view .g-event[data-ev], #view .g-event[data-group]")].find(g => (g.dataset.ev ?? g.dataset.group).split(",").some(i => EVREFS[Number(i)]?.title === "Leuchttest"));
      if (!el) throw new Error("Termin nicht im Plan");
      if (!el.getAnimations().length) throw new Error("kein Aufleuchten");
      if (el.closest(".g-col")?.style.zIndex !== "2") throw new Error("Tagesspalte nicht angehoben: Welle läge unter dem Folgetag");
    });
    EXTRA.splice(n0); show("week", 0, true);
  }
  { // Serie bearbeiten: Rückfrage, "Nur diesen Termin" lässt die Serie unberührt
    const x = { title: "Serientest", calendar: "Privat", date: "2026-01-05", start: "09:00", end: "10:00", repeat: "weekly" };
    EXTRA.push(x);
    await step("Serie bearbeiten: Rückfrage", () => { openSheet(x, null, "2026-01-12"); click(".sh-save"); if (!document.querySelector(".dt-choices.is-edit")) throw new Error("Rückfrage fehlt"); });
    await step("Serie bearbeiten: nur dieser", () => {
      click('[data-scope="one"]');
      if (x.date !== "2026-01-05" || !(x.skip || []).includes("2026-01-12")) throw new Error("Serie wurde verändert");
      if (!EXTRA.some(e => e.title === "Serientest" && !e.repeat && e.date === "2026-01-12")) throw new Error("Einzeltermin fehlt");
    });
    for (let i = EXTRA.length - 1; i >= 0; i--) if (EXTRA[i].title === "Serientest") EXTRA.splice(i, 1);
  }
  { // Nahtlos: endet, wenn der nächste Termin beginnt; bei Serien nur dieser Tag
    const n0 = EXTRA.length, day = parseDay("2026-01-12"), mk = (title, start, end, more) => EXTRA.push({ title, calendar: "Privat", date: "2026-01-12", start, end, ...more });
    const get = t => eventsForWeek(day).find(e => e.title === t && isoDay(e.day) === "2026-01-12"), tab = document.querySelector('[role="tab"][aria-selected="true"]').dataset.view;
    mk("Nahttest A", "03:10", "04:10", { date: "2026-01-05", repeat: "weekly" }); mk("Nahttest B", "03:55", "05:00"); mk("Nahttest C", "04:15", "04:30");
    await step("Nahtlos: Knopf nur bei überstehendem Ende", () => {
      const r = ["A", "B", "C"].map(k => cutTime(get("Nahttest " + k)));
      if (r.join() !== "03:55,,") throw new Error(r.join());
      if (cutTime({ ...get("Nahttest A"), feed: true }) || cutTime({ ...get("Nahttest A"), status: "planned" })) throw new Error("Kurs bekam den Knopf");
    });
    await step("Nahtlos: nur dieser Tag, Rückgängig stellt her", async () => {
      openDetail(get("Nahttest A")); click(".detail .dt-cut"); await sleep(400);
      if (get("Nahttest A").end !== "03:55") throw new Error("Ende: " + get("Nahttest A").end);
      if (EXTRA[n0].end !== "04:10" || !EXTRA[n0].skip?.includes("2026-01-12")) throw new Error("Serie wurde verändert");
      if (cutTime(get("Nahttest A"))) throw new Error("überlappt noch");
      click(".undo button"); await sleep(400);
      if (get("Nahttest A").end !== "04:10") throw new Error("Rückgängig: " + get("Nahttest A").end);
    });
    EXTRA.splice(n0); show(tab, 0, true);
  }
  { // Serie verschieben: Rückfrage, "Alle Termine" verschiebt den Start um dieselben Tage
    const x = { title: "Serientest2", calendar: "Privat", date: "2026-01-05", start: "09:00", end: "10:00", repeat: "weekly" };
    EXTRA.push(x);
    const ev = eventsForWeek(parseDay("2026-01-12")).find(e => e.title === "Serientest2");
    await step("Serie verschieben: alle", () => {
      moveEvent(ev, parseDay("2026-01-13"), 600);
      if (!document.querySelector('.detail [data-scope="all"]')) throw new Error("Rückfrage fehlt");
      click('.detail [data-scope="all"]');
      if (x.date !== "2026-01-06" || x.start !== "10:00" || x.end !== "11:00") throw new Error(`Serie nicht verschoben: ${x.date} ${x.start}`);
    });
    for (let i = EXTRA.length - 1; i >= 0; i--) if (EXTRA[i].title === "Serientest2") EXTRA.splice(i, 1);
  }
  { // Wiederkehrenden Task im Kalender ziehen: Rückfrage ohne „folgende“; nur dieses Mal = einmaliger Task, Serie überspringt den Tag; ganze Serie = Anker wandert mit
    const mon = mondayOf(addDays(new Date(), 14)), d0 = isoDay(mon), occ = isoDay(addDays(mon, 2)), to = addDays(mon, 3), before = snap();
    const t = { id: "tmv", title: "Serie Task", done: false, list: "Alltag", due: d0, time: "09:00", repeat: "daily", planned: true };
    TASKS.push(t);
    const ev = () => eventsForWeek(mon).find(e => e.task === t && e.occ === occ);
    await step("Wiederkehrender Task ziehen: Rückfrage", () => {
      moveEvent(ev(), to, 600);
      if (!document.querySelector('.detail [data-scope="one"]') || document.querySelector('.detail [data-scope="following"]')) throw new Error("Rückfrage falsch");
      click('.detail [data-scope="one"]');
      const one = TASKS.find(x => x.title === "Serie Task" && !x.repeat);
      if (t.due !== d0 || !(t.skip || []).includes(occ) || !one || one.due !== isoDay(to) || one.time !== "10:00") throw new Error(`nur dieses Mal: ${t.due} ${t.skip} ${one?.due} ${one?.time}`);
    });
    restoreSnap(before); const t2 = TASKS.find(x => x.id === "tmv") || t;
    if (!TASKS.includes(t2)) TASKS.push(t2);
    moveTask({ task: t2, occ }, to, 600, "all", true);
    eq("Wiederkehrender Task: ganze Serie verschiebt den Anker um dieselben Tage", [t2.due, t2.time], [isoDay(addDays(mon, 1)), "10:00"]);
    restoreSnap(before);
  }
  await step("Teamup-Kurse ohne Netz: kein erneuter Abruf gleich nach dem Fehler", async () => {
    const f0 = window.fetch; let n = 0;
    window.fetch = () => { n++; return Promise.reject(new TypeError("offline")); };
    const had = getSetting("teamupStudio", undefined);
    setSetting("teamupStudio", "https://goteamup.com/p/42-x/c/schedule");
    try { const day = addDays(new Date(), 40); await loadClasses([day]); await loadClasses([day]); }
    finally { window.fetch = f0; setSetting("teamupStudio", had); }
    if (n !== 1) throw new Error("Abrufe: " + n);
  });
  await step("Englisch und Hebräisch: jeder Text in T(\"…\") hat einen Eintrag, Platzhalter gleich", async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports, out = [];
    for (const [name, url] of Object.entries(map)) {
      if (name === "tests" || name === "i18n" || name.startsWith("en-") || name.startsWith("fa-")) continue; // i18n: Beispiele im Kommentar
      const src = await (await fetch(url)).text();
      for (const m of src.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)) { const k = JSON.parse('"' + m[1] + '"'); if (!(k in EN)) out.push(name + ": " + k); if (!(k in HE)) out.push("he " + name + ": " + k); }
      for (const m of src.matchAll(/\btr\(\{/g)) { // ganzes Objekt bis zur passenden Klammer (Vorlagen mit ${…} enthalten selbst Klammern)
        let i = m.index + 4, depth = 1; while (depth && i < src.length) { const c = src[i++]; if (c === "{") depth++; else if (c === "}") depth--; }
        const body = src.slice(m.index + 4, i);
        if (!/\bhe:/.test(body) || !/\ben:/.test(body)) out.push("tr ohne en/he: " + name + ": " + body.slice(0, 40));
      }
    }
    const ph = x => (x.match(/\{\d\}/g) || []).sort().join();
    for (const [k, v] of Object.entries(EN)) if (ph(k) !== ph(v)) out.push("Platzhalter: " + k);
    for (const [k, v] of Object.entries(HE)) if (ph(k) !== ph(v)) out.push("Platzhalter he: " + k);
    for (const k of Object.keys(EN)) if (!(k in HE)) out.push("he fehlt: " + k);
    if (out.length) throw new Error(out.slice(0, 8).join(" | ") + (out.length > 8 ? ` (+${out.length - 8})` : ""));
  });
  await step("Vorlaufzeit: Beschriftung nur in glatt aufgehenden Einheiten", async () => {
    const want = [[30, "30 Min."], [90, "90 Min."], [120, "2 Stunden"], [5400, "90 Stunden"], [2880, "2 Tage"], [10080, "1 Woche"], [20160, "2 Wochen"]];
    const bad = want.filter(([n, s]) => fmtLead(n) !== s).map(([n, s]) => `${n}: ${fmtLead(n)} statt ${s}`);
    if (bad.length) throw new Error(bad.join(" | "));
  });
  await step("Jüdische Feiertage: feste und verschobene Tage", async () => {
    const on = (y, m, d) => holidaysOn(new Date(y, m - 1, d, 12)).join();
    const want = [[2026, 9, 12, "Rosch ha-Schana"], [2026, 9, 21, "Jom Kippur"], [2026, 4, 2, "Pessach"], [2026, 3, 3, "Purim"], [2027, 3, 23, "Purim"], [2026, 4, 22, "Jom haAzma’ut"], [2026, 4, 21, "Jom haSikaron"], [2026, 4, 14, "Jom haScho’a"], [2028, 1, 1, "Chanukka"], [2026, 7, 23, "Tischa beAv"]];
    const bad = want.filter(([y, m, d, n]) => !on(y, m, d).includes(n));
    if (bad.length) throw new Error(bad.map(b => b.join("-") + " → " + on(b[0], b[1], b[2])).join(" | "));
    if (on(2026, 4, 23)) throw new Error("23.4.2026 sollte frei sein");
  });
  await step("Neue Minute: Ansicht zeichnet neu (vergangene Termine), nicht bei offenem Menü", async () => {
    show("week", 0, true); document.activeElement?.blur?.();
    const t = Date.now() + 61000;
    if (!clockTick(t)) throw new Error("nicht neu gezeichnet");
    if (clockTick(t)) throw new Error("in derselben Minute doppelt gezeichnet");
    openSheet(null, null); await sleep(200);
    const drawn = clockTick(t + 60000);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(300);
    if (drawn) throw new Error("bei offenem Menü neu gezeichnet");
  });
  await step("Rückgängig: Berühren hält den Ablauf an", async () => {
    offerUndo("Halten", () => {});
    const t = [...document.querySelectorAll(".undo:not(.is-note)")].pop(); // ein älterer Hinweis kann noch ausblenden
    t.dispatchEvent(new PointerEvent("pointerenter"));
    const held = t.classList.contains("is-held") && getComputedStyle(t.querySelector("button")).animationPlayState === "paused";
    t.dispatchEvent(new PointerEvent("pointerleave"));
    if (!held) throw new Error("nicht angehalten");
    if (t.classList.contains("is-held")) throw new Error("läuft nach dem Loslassen nicht weiter");
  });
  await step("Tipp daneben: leer schließt, mit Eingabe Verwerfen | Speichern", async () => {
    const $s = document.querySelector(".sheet"), $c = document.querySelector(".scrim");
    openSheet(); await sleep(200); $c.click(); await sleep(50);
    if (!$s.hidden && !$s.classList.contains("is-closing") && document.querySelector(".sh-act")) throw new Error("leeres Menü fragt nach");
    await sleep(400); openSheet(); await sleep(200);
    const t = $s.querySelector(".sh-title"); t.value = "Rückfrage"; t.dispatchEvent(new Event("input", { bubbles: true }));
    $c.click(); await sleep(50);
    const h = $s.querySelector(".sh-act.is-ask")?.offsetHeight, sv = $s.querySelector(".sh-act .sh-save")?.offsetHeight;
    if (!h || h !== sv) throw new Error("Reihe fehlt oder höher als Speichern");
    $s.querySelector(".sh-drop").click(); await sleep(400);
  });
  await step("Neuer Eintrag: Rückgängig wird angeboten und entfernt ihn", async () => {
    const before = snap(), n = TASKS.length + EXTRA.length, $s = document.querySelector(".sheet");
    await sleep(400); openSheet(); await sleep(200);
    const t = $s.querySelector(".sh-title"); t.value = "Undo-Probe"; t.dispatchEvent(new Event("input", { bubbles: true }));
    $s.querySelector(".sh-save").click(); await sleep(100);
    const b = document.querySelector(".undo button");
    if (TASKS.length + EXTRA.length !== n + 1) { restoreSnap(before); throw new Error("nicht gespeichert"); }
    if (!b) { restoreSnap(before); throw new Error("kein Rückgängig"); }
    b.click(); await sleep(50);
    const left = TASKS.length + EXTRA.length; restoreSnap(before); await sleep(400);
    if (left !== n) throw new Error("Rückgängig entfernt den Eintrag nicht");
  });
  await step("Esc in den Einstellungen macht nichts rückgängig", () => {
    const before = snap();
    TASKS.push({ id: "tesc", title: "Esc", done: false, list: "Alltag" });
    offerUndo("Test", before);
    openSettings(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const still = TASKS.some(x => x.id === "tesc");
    closeSettings(true);
    restoreSnap(before);
    if (!still) throw new Error("Esc hat rückgängig gemacht");
  });
  { // Langer Termin spät verschoben: endet am nächsten Tag statt gekappt oder gesperrt
    const x = { title: "Spättest", calendar: "Privat", date: "2026-01-14", start: "16:00", end: "24:00" };
    EXTRA.push(x);
    const ev = eventsForWeek(parseDay("2026-01-12")).find(e => e.title === "Spättest");
    await step("Verschieben über Mitternacht", () => {
      moveEvent(ev, parseDay("2026-01-14"), 20 * 60 + 30, undefined, true);
      if (x.start !== "20:30" || x.end !== "04:30") throw new Error(`falsch: ${x.start}–${x.end}`);
    });
    for (let i = EXTRA.length - 1; i >= 0; i--) if (EXTRA[i].title === "Spättest") EXTRA.splice(i, 1);
  }
  await step("Ziehen: Rechtsklick bricht ab", () => { // Maus: links gedrückt ziehen, dann zweite Taste (Rechtsklick) = abbrechen, nichts ändert sich
    show("week", 0, true);
    const el = [...document.querySelectorAll(".g-event:not(.is-reminder)")].find(x => x.getBoundingClientRect().height > 10);
    if (!el) throw new Error("kein Termin im Raster");
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 6, ev = (type, o) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "mouse", pointerId: 1, clientX: x, clientY: y, ...o });
    const before = snap();
    el.dispatchEvent(ev("pointerdown", { button: 0, buttons: 1 }));
    document.dispatchEvent(ev("pointermove", { buttons: 1, clientX: x + 30, clientY: y + 40 }));
    if (!document.body.classList.contains("is-dnd")) throw new Error("Ziehen startete nicht");
    document.dispatchEvent(ev("pointermove", { buttons: 3, button: 2, clientX: x + 30, clientY: y + 40 }));
    if (document.body.classList.contains("is-dnd")) throw new Error("Ziehen lief nach Rechtsklick weiter");
    document.dispatchEvent(ev("pointerup", { button: 0, buttons: 0, clientX: x + 30, clientY: y + 40 }));
    if (snap() !== before) throw new Error("Rechtsklick hat trotzdem etwas verändert");
  });
  await step("Ende ändern: am Handy bei kurzen Terminen nie, bei langen an der Unterkante", () => {
    const g = [resizeGrip(20, true), resizeGrip(40, true), resizeGrip(47, true), resizeGrip(120, true), resizeGrip(30, false), resizeGrip(120, false)].join();
    if (g !== "0,0,7,14,10,14") throw new Error(g);
  });
  await step("Ziehen am Handy: Termin und Ablegestelle über dem Finger", async () => {
    if (fingerLift(300, 0, 10, 700, 800) !== 0 || fingerLift(300, 99, 10, 700, 800) !== 38 || fingerLift(300, 99, 200, 700, 800) !== 0 || fingerLift(795, 99, 0, 700, 800) !== 0) throw new Error("fingerLift");
    show("week", 0, true);
    EXTRA.push({ title: "Ziehtest", calendar: "Privat", date: isoDay(addDays(mondayOf(new Date()), 1)), start: "12:00", end: "13:00" }); saveExtra(); show("week", 0, true);
    const el = [...document.querySelectorAll(".g-event")].find(x => EVREFS[+x.dataset.ev]?.title === "Ziehtest");
    if (!el) throw new Error("Testtermin fehlt im Raster");
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 4, ev = (type, o) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 1, clientX: x, clientY: y, ...o }), before = snap();
    el.dispatchEvent(ev("pointerdown", { button: 0, buttons: 1 }));
    await sleep(HOLD_MS + 150);
    if (!dnd?.active) throw new Error("Ziehen startete nicht");
    const s0 = dnd.target.start;
    document.dispatchEvent(ev("pointermove", { buttons: 1, clientY: y + 30 }));
    await sleep(200);
    const ge = document.querySelector(".g-ghost"); ge.style.transition = "none"; // Endlage messen, nicht das Nachgleiten
    const g = ge.getBoundingClientRect(), d = document.querySelector(".g-drop").getBoundingClientRect(), tip = document.querySelector(".g-tip").getBoundingClientRect();
    const s1 = dnd.target.start, bad = s0 !== 720 ? "Halten allein verschiebt: " + s0 : s1 >= 720 ? "Beginn folgt dem Finger statt darüber zu liegen: " + s1 : d.top > y + 30 - 45 ? "Ablegestelle unter dem Finger" : Math.abs(g.top - d.top) > 2 ? `Termin nicht auf der Ablegestelle: ${g.top} / ${d.top}` : tip.bottom > d.top ? "Uhrzeit verdeckt" : "";
    document.dispatchEvent(ev("pointercancel", {}));
    if (bad || snap() !== before) throw new Error(bad || "Abbruch hat etwas verändert");
    for (let i = EXTRA.length - 1; i >= 0; i--) if (EXTRA[i].title === "Ziehtest") EXTRA.splice(i, 1);
    saveExtra(); show("week", 0, true);
  });
  await step("Kalender-Abos: Adressen, Anzeige nur lesbar, keine Doppel, Änderungen und Absagen kommen an", async () => {
    const before = snap(), keep = getSetting("subs", undefined), real = window.fetch, day = addDays(mondayOf(new Date()), 9), d = isoDay(day).replaceAll("-", ""), at = (t, w = day) => eventsForWeek(mondayOf(w)).filter(e => e.title === t);
    const ics = (...ev) => "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Verein\r\n" + ev.map(([uid, title, a, b, more = ""]) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:${a}\r\nDTEND:${b}\r\nSUMMARY:${title}\r\n${more}END:VEVENT\r\n`).join("") + "END:VCALENDAR";
    const alarm = "BEGIN:VALARM\r\nTRIGGER:-PT30M\r\nEND:VALARM\r\n", err = async p => { try { await p; return "kein Fehler"; } catch (e) { return e.message; } };
    let body = ics(["u1", "Abotermin", d + "T100000", d + "T110000", alarm], ["u2", "Schon da", d + "T140000", d + "T150000"], ["u3", "Aboserie", d + "T080000", d + "T083000", "RRULE:FREQ=WEEKLY\r\n"]), url = "";
    try {
      const urls = [" webcal://p1-caldav.icloud.com/published/2/abc ", "https://outlook.office365.com/owa/calendar/x@y/z/calendar.html", "calendar.google.com", "https://calendar.google.com/calendar/ical/a/private-b/basic.ics"].map(cleanUrl);
      if (urls.join() !== "https://p1-caldav.icloud.com/published/2/abc,https://outlook.office365.com/owa/calendar/x@y/z/calendar.ics,,https://calendar.google.com/calendar/ical/a/private-b/basic.ics" || urls.map(provider).join() !== "iCloud,Outlook,,Google") throw new Error("Adressen: " + urls);
      setSetting("subs", []);
      window.fetch = async u => { url = String(u); if (body === null) throw new TypeError("x"); return new Response(body, { status: body === "404" ? 404 : 200 }); };
      EXTRA.push({ title: "schon da", calendar: "Privat", date: isoDay(day), start: "14:00", end: "15:00" }); saveExtra();
      const s = await addSub("webcal://verein.example/kal.ics", "Arbeit");
      if (url !== "https://verein.example/kal.ics" || subName(s) !== "Verein" || subInfo(s).n !== 3) throw new Error("Abo: " + url + " " + subName(s) + " " + subInfo(s).n);
      const e = at("Abotermin")[0];
      if (!e?.ro || e.calendar !== "Arbeit" || e.start !== "10:00" || e.notify !== undefined) throw new Error("Termin: " + JSON.stringify(e));
      if (at("Schon da").length || at("schon da").length !== 1) throw new Error("doppelt");
      if (at("Aboserie", addDays(day, 14)).length !== 1) throw new Error("Serie fehlt");
      setSetting("subs", [{ ...subList()[0], notify: true }]); if (at("Abotermin")[0].notify !== 30) throw new Error("Erinnerung");
      const n = EXTRA.length; moveEvent(e, day, 600 + 60); if (EXTRA.length !== n || at("Abotermin")[0].start !== "10:00") throw new Error("ließ sich verschieben");
      { // Speichern im Plan: nur der eigene Termin leuchtet auf, abonnierte in derselben Woche nicht
        const w0 = weekOffset, x = { title: "Neben Abo", calendar: "Sport", date: isoDay(day), start: "17:00", end: "18:00" }, lit = t => [...document.querySelectorAll("#view .g-event[data-ev]")].find(g => EVREFS[Number(g.dataset.ev)]?.title === t)?.getAnimations().length;
        setWeekOffset(1); show("week", 0, true); EXTRA.push(x); openSheet(x); await sleep(300); click(".sh-save"); await sleep(100);
        const got = [lit("Neben Abo"), lit("Abotermin"), lit("Aboserie")]; EXTRA.splice(n); saveExtra(); setWeekOffset(w0); show("week", 0, true);
        if (!got[0] || got[1] !== 0 || got[2] !== 0) throw new Error("Aufleuchten: " + got);
      }
      openDetail(e, true); const box = document.querySelector(".detail"); if (!box.querySelector(".dt-del").disabled || !box.querySelector(".dt-edit").disabled || !box.textContent.includes("Verein")) throw new Error("Details"); closeLayers();
      if (await err(addSub("https://verein.example/kal.ics", "Arbeit")) !== "twice" || await err(addSub("kein link", "Arbeit")) !== "url") throw new Error("falsche Adressen angenommen");
      body = ics(["u1", "Abotermin", d + "T120000", d + "T130000"], ["u3", "Aboserie", d + "T080000", d + "T083000", "RRULE:FREQ=WEEKLY\r\nEXDATE:" + d + "T080000\r\n"]);
      await loadSubs(true); if (at("Abotermin").map(x => x.start).join() !== "12:00" || at("Aboserie").length) throw new Error("Änderung kam nicht an");
      const v = localStorage.getItem("ical-cache"); await loadSubs(true); if (localStorage.getItem("ical-cache") !== v) throw new Error("schreibt ohne Änderung");
      for (body of [null, "404", "<html>"]) { await loadSubs(true); if (at("Abotermin").length !== 1 || subInfo(s).status.ok) throw new Error("Fehler löscht den Stand"); }
      body = "404"; for (const u of ["https://calendar.google.com/calendar/ical/x/public/basic.ics", "https://calendar.google.com/calendar/embed?src=x"]) if (await err(addSub(u, "Arbeit")) !== "public") throw new Error("öffentliche Google-Adresse: kein Hinweis");
      const G = { id: "g", url: "https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-b/basic.ics" }, eid = (ics, x = {}) => editUrl(G, { day: new Date(2026, 11, 27), extra: { ics, start: "17:00", ...x } }), dec = u => atob(u.split("/eventedit/")[1] || "");
      if (dec(eid("ev1@google.com|2026-12-27")) !== "ev1 abc@g" || dec(eid("ev1@google.com|serie", { inst: true })) !== "ev1_" + new Date(2026, 11, 27, 17).toISOString().replace(/[-:]|\.000/g, "") + " abc@g" || dec(eid("ev1@google.com|x", { inst: "20261220" })) !== "ev1_20261220 abc@g" || dec(eid("ev1@google.com|serie", { inst: true, allDay: true })) !== "ev1_20261227 abc@g") throw new Error("Google: Link zum Termin");
      if (eid("fremd|2026-12-27") !== "https://calendar.google.com/calendar/r/day/2026/12/27" || editUrl({ url: "https://verein.example/a.ics" }, { day, extra: {} })) throw new Error("Link zum Bearbeiten");
      body = "<html>"; if (await err(addSub("https://andere.example/a.ics", "Arbeit")) !== "noical") throw new Error("HTML angenommen");
      body = null; const b2 = await (async (...x) => { const now = Date.now; Date.now = () => parseInt(s.id.slice(4), 36); try { return await addSub(...x); } finally { Date.now = now; } })("https://gesperrt.example/a.ics", "Arbeit"); if (b2.id === s.id) throw new Error("zwei Abos mit gleicher ID"); if (subInfo(b2).n !== null || subList().length !== 2) throw new Error("im Browser gesperrt: nicht abonniert"); // die Handy-App holt es
      storeIcal(b2.id, ics(["v1", "Vom Handy", d + "T160000", d + "T170000"])); if (at("Vom Handy").length !== 1) throw new Error("Abgleich zeigt nichts");
      openSettings(false, "svc-ical"); const S = q => document.querySelector(".settings " + q), row = id => S(`[data-fold="abo:${id}"]`);
      if (document.querySelector(".settings [data-svc]")) throw new Error("Abos brauchen keinen Schalter");
      if (S("[data-abo-cal]") || S(".st-foldbody") || !(S('[data-f="aboUrl"]').compareDocumentPosition(row(s.id)) & 4)) throw new Error("Einstellungen: nicht zugeklappt oder falsche Reihenfolge");
      row(s.id).click(); if (document.querySelectorAll(".settings .st-foldbody").length !== 1) throw new Error("Aufklappen");
      S('[data-abo-cal="Reisen"]').click(); if (subList().map(x => x.cal).join() !== "Reisen,Arbeit" || !S("[data-abo-cal]")) throw new Error("Kalender gilt nicht nur für dieses Abo");
      Object.assign(S("[data-abo-name]"), { value: "Perk" }).dispatchEvent(new Event("change", { bubbles: true })); row(b2.id).click(); if (subName(subList()[0]) !== "Perk" || !row(s.id).textContent.includes("Perk")) throw new Error("Name im Titel");
      closeSettings();
      const back = removeSub(s.id); if (at("Abotermin").length) throw new Error("entfernt, aber noch da"); back(); if (at("Abotermin").length !== 1) throw new Error("Rückgängig");
    } finally { window.fetch = real; subList().forEach(s => removeSub(s.id)); setSetting("subs", keep); restoreSnap(before); show("week", 0, true); }
  });
  await step("Direkt bei Teamup anmelden: prüft zuerst, sendet nur einmal, sonst bleibt der Link", async () => {
    const feed0 = FEED, before = snap(), keep = ["teamupDirect", "teamupStudio", "teamupUrl"].map(k => getSetting(k, undefined)), cap = window.Capacitor, day = addDays(mondayOf(new Date()), 8), k = isoDay(day), at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 11).getTime();
    const page = user => `<script>x(JSON.parse("${JSON.stringify({ current_provider: 7, user: user ? { id: 1 } : null, current_customer: user ? { id: 42 } : null, access_token: "tok" }).replace(/"/g, "\\u0022")}"))</` + "script>";
    const opt = (id, price = 0, r = []) => ({ customer_membership: id, on_allotment_price: { decimal: price }, restrictions: r }), elig = (o = [opt(5)], g = []) => ({ global_restrictions: g.map(code => ({ code })), membership_options: o });
    let user = true, sent = [], el = elig(), onPost = () => { el = elig([], ["already_attending"]); return { status: 200, text: "{}" }; }, n = 100;
    const Teamup = { login: async () => ({ ok: true }), logout: async () => {}, request: async o => { if (!o.body) return { status: 200, text: page(user) }; if (/register$/.test(o.path)) { sent.push([o.path, o.body, o.headers.Authorization, o.headers["Teamup-Provider-ID"]].join(" ")); return onPost(); } return { status: 200, text: JSON.stringify(el) }; } };
    const cls = (more = {}) => { const c = { id: ++n, name: "WOD", start: at, n: 3, max: 14, wait: 0, opens: 1, closes: 0, cancel: at - 36e5, ...more }; setClassesDay(k, [c]); return c; };
    const e = { title: "Crossfit", calendar: "Sport", day, date: k, start: "11:00", end: "12:00", status: "planned" }, box = () => document.querySelector(".detail .tu-join"), why = async (c = cls()) => { const r = await book(c); return r.state + ":" + (r.why || ""); };
    try {
      if (decide(elig([opt(1), opt(2)])).why !== "choice" || decide(elig([opt(1, 9)])).why !== "paid" || decide(elig([opt(1, 0, [{}])])).why !== "paid" || decide(elig([opt(1)], ["event_full"])).why !== "full" || decide(elig([{ customer_membership: 1, restrictions: [] }])).why !== "paid" || decide(elig([opt(1), opt(2, 0, [{}])])).membership !== 1) throw new Error("Entscheidung");
      if (parseSession("<html>") !== null || parseSession(page(true)).customer !== 42 || parseSession(page(false)).user) throw new Error("Sitzung");
      setSetting("teamupStudio", "https://goteamup.com/p/7-box/c/schedule"); setSetting("teamupDirect", undefined);
      window.Capacitor = { isNativePlatform: () => true, Plugins: { Teamup } };
      user = false; if (await bookSignIn({}) || bookLogin()) throw new Error("ohne Nutzer angemeldet");
      user = true; if (!await bookSignIn({})) throw new Error("Anmeldung");
      let c = cls(); openDetail(e, true); if (box().querySelector("[data-book]") || !box().querySelector("a.dt-link")) throw new Error("ohne Schalter kein Link"); closeLayers();
      setSetting("teamupDirect", true); openDetail(e, true); const btn = box().querySelector("[data-book]"); if (!btn) throw new Error("Knopf fehlt");
      btn.click(); btn.click(); await sleep(60);
      if (sent.length !== 1 || sent[0] !== `/api/v2/events/${c.id}/register {"customer":42,"customer_membership":5} Token tok 7`) throw new Error("gesendet: " + sent.join(" | "));
      if (bookState(c.id).state !== "ok" || !box().textContent.includes(T("Angemeldet"))) throw new Error("nicht bestätigt");
      await book(c); if (sent.length !== 1) throw new Error("noch einmal gesendet"); closeLayers(); patchFeed("e" + c.id, null);
      sent = []; el = elig(); onPost = () => ({ status: 0, text: "" }); if (await why() !== "link:unknown" || sent.length !== 1) throw new Error("Abbruch");
      onPost = () => ({ status: 400, text: "" }); if (await why() !== "link:refused") throw new Error("abgelehnt");
      sent = []; el = elig([opt(1), opt(2)]); if (await why() !== "link:choice" || await why(cls({ cancel: 1 })) !== "link:late" || sent.length) throw new Error("trotzdem gesendet");
      cls(); openDetail(e, true); box().querySelector("[data-book]").click(); await sleep(60); if (!box().querySelector("a.dt-link small")) throw new Error("Rückfall auf den Link fehlt"); closeLayers();
      // Abmelden: Rückfrage, einmal senden, Stand gleich im Feed
      setSetting("teamupUrl", "https://example.invalid/feed.ics"); user = true; sent = []; el = elig([], ["already_attending"]); onPost = () => { el = elig(); return { status: 200, text: "{}" }; }; c = cls();
      EXTRA.push({ id: "tu-ab", title: "Crossfit", calendar: "Sport", date: k, start: "11:00", end: "12:00" }); setFeed([{ uid: "e" + c.id, title: "WOD", s: at, e: at + 36e5, loc: "", allDay: false }]);
      const mine = () => eventsForWeek(mondayOf(day)).find(x => x.title === "Crossfit" && x.day && isoDay(x.day) === k && x.start === "11:00"), tap = q => box().querySelector(q).click();
      if (!mine().booked) throw new Error("Beispiel nicht angemeldet");
      setSetting("teamupDirect", false); openDetail(mine(), true); if (box()) throw new Error("Abmelden ohne Schalter"); closeLayers(); setSetting("teamupDirect", true);
      openDetail(mine(), true); box().querySelector(".dt-row").click(); if (box().querySelector(".tu-ask")) throw new Error("ganze Zeile meldet ab"); tap('[data-leave="ask"]'); if (sent.length || !box().querySelector(".tu-ask")) throw new Error("Rückfrage fehlt");
      tap('[data-leave=""]'); if (box().querySelector(".tu-ask")) throw new Error("Doch nicht"); tap('[data-leave="ask"]'); tap('[data-leave="go"]'); await sleep(80);
      if (sent.length !== 1 || !sent[0].startsWith(`/api/v2/events/${c.id}/unregister {"customer":42} `)) throw new Error("abgemeldet: " + sent);
      if (mine().booked || mine().status !== "planned" || !box().querySelector("[data-book]") || !document.querySelector(".detail .dt-title").textContent.includes(T("unbestätigt"))) throw new Error("Stand nach dem Abmelden: " + JSON.stringify([mine().booked, mine().status, box()?.textContent, document.querySelector(".detail .dt-title")?.textContent]));
      onPost = () => { el = elig([], ["already_attending"]); return { status: 200, text: "{}" }; }; tap("[data-book]"); await sleep(80); if (!mine().booked || !box().querySelector("[data-leave]")) throw new Error("wieder angemeldet"); closeLayers();
      sent = []; onPost = () => ({ status: 0, text: "" }); const u = await unbook(c); if (u.why !== "unknown" || sent.length !== 1 || !mine().booked) throw new Error("Abbruch beim Abmelden");
      // Knopf in der Benachrichtigung (background.js bookJob): bucht einmal, meldet das Ergebnis, sonst Begründung und Knopf zum Kurs
      const tap2 = async id => { const r = await bookJob({ day: k, name: "Crossfit", body: "Mo", book: { id, kind: "crossfit" } }); return [r.title.split(" | ")[1], r.body, r.k || ""].join("/"); }, is = (got, ...want) => { if (got !== want.join("/")) throw new Error("Benachrichtigung: " + got); };
      sent = []; el = elig(); onPost = () => { el = elig([], ["already_attending"]); return { status: 200, text: "{}" }; }; c = cls(); is(await tap2(c.id), T("Angemeldet"), "Mo", ""); is(await tap2(c.id), T("Angemeldet"), "Mo", ""); if (sent.length !== 1) throw new Error("Benachrichtigung sendet " + sent.length + "-mal");
      patchFeed("e" + c.id, null); sent = []; el = elig([], ["event_full"]); is(await tap2(cls().id), T("Nicht angemeldet"), T("Der Kurs ist inzwischen voll."), "inapp"); is(await tap2(-1), T("Nicht angemeldet"), T("Den Kurs gibt es nicht mehr."), "inapp"); if (sent.length) throw new Error("Benachrichtigung: trotzdem gesendet");
      el = elig(); onPost = () => ({ status: 0, text: "" }); is(await tap2(cls().id), T("Anmeldung unklar"), T("Unklar, ob die Anmeldung geklappt hat."), "look"); if (sent.length !== 1) throw new Error("Benachrichtigung: unklar und noch einmal gesendet");
      user = false; if (await why() !== "link:login" || !bookLogin().lost) throw new Error("abgelaufen");
    } finally { await bookSignOut().catch(() => {}); window.Capacitor = cap; setClassesDay(k, null); localStorage.removeItem("teamup-ahead"); setFeed(feed0); ["teamupDirect", "teamupStudio", "teamupUrl"].forEach((x, i) => setSetting(x, keep[i])); restoreSnap(before); closeLayers(); }
  });
  await step("Kein Kurs zur Uhrzeit: Tipp auf eine Kurszeit verschiebt und schließt die Details", async () => {
    const before = snap(), day = addDays(mondayOf(new Date()), 1), at = () => EXTRA.find(x => x.title === "Kurstest")?.start;
    try {
      EXTRA.push({ title: "Kurstest", calendar: "Privat", date: isoDay(day), start: "12:00", end: "13:00" }); saveExtra(); show("week", 0, true);
      openDetail(EVREFS.find(x => x.title === "Kurstest"), true);
      document.querySelector(".detail").insertAdjacentHTML("beforeend", '<button class="tu-alt" data-at="17:15"></button>');
      await sleep(450); click(".detail .tu-alt"); await sleep(400);
      if (detailOpen || at() !== "17:15") throw new Error("offen " + detailOpen + ", Beginn " + at());
      [...document.querySelectorAll(".undo:not(.is-note) button")].pop().click(); await sleep(100);
      if (at() !== "12:00") throw new Error("Rückgängig: " + at());
    } finally { restoreSnap(before); show("week", 0, true); }
  });
  await step("Zweiter Finger bricht auch in Agenda und Tasks ab", async () => {
    const before = snap(), ev = (type, x, y, o) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 1, isPrimary: true, clientX: x, clientY: y, ...o });
    try {
      setTasks([{ id: "zf", title: "Zwei Finger", list: TASK_LISTS[0], done: false, important: true, due: isoDay(new Date()) }]); saveTasks();
      const start = snap();
      for (const [view, sel, active] of [["today", '.a-chip[data-task="zf"]', () => !!tp?.active], ["future", '.tasks .imp-row[data-id="zf"]', taskDragging]]) {
        show(view, 0, true); await sleep(450);
        const el = document.querySelector(sel); if (!el) throw new Error(view + ": Task fehlt");
        const r = el.getBoundingClientRect(), x = r.left + 60, y = r.top + r.height / 2;
        el.dispatchEvent(ev("pointerdown", x, y, { button: 0, buttons: 1 })); await sleep(HOLD_MS + 250);
        if (!active()) throw new Error(view + ": Ziehen startete nicht");
        document.dispatchEvent(ev("pointermove", x, y - 60, { buttons: 1 }));
        document.body.dispatchEvent(ev("pointerdown", 30, 300, { pointerId: 2, isPrimary: false, button: 0 }));
        if (active()) throw new Error(view + ": läuft weiter");
        document.dispatchEvent(ev("pointerup", x, y - 60, { button: 0 })); await sleep(400);
        if (snap() !== start) throw new Error(view + ": etwas verändert");
      }
    } finally { restoreSnap(before); show("week", 0, true); }
  });
  await step("Agenda: Monatsname steht wie im Plan, nie unter der gewählten Pille", async () => {
    show("today", 0, true); await sleep(450); // Klicksperre vom vorigen Ziehen abwarten
    try {
      for (let i = 0; i < 7; i++) {
        document.querySelectorAll(".a-strip")[1].children[i].click(); await sleep(60);
        const days = [...document.querySelectorAll(".a-strip")[1].children], at = days.findIndex(x => x.querySelector(".m-name")), sel = days.findIndex(x => x.classList.contains("is-sel"));
        if (sel !== i || at !== (i < 3 ? 6 : 0)) throw new Error("Tag " + i + ": gewählt " + sel + ", Monat unter " + at);
      }
    } finally { document.querySelector(".a-day.is-today")?.click(); show("week", 0, true); }
  });
  await step("Ziehen aus der Leiste: zurück in die Leiste bricht ab, auch über dem Menü", async () => {
    show("week", 0, true);
    const btn = document.getElementById("bar-tpl"), tray = document.querySelector(".tray"), before = snap();
    if (tray.hidden) btn.click();
    try {
      tray.getAnimations().forEach(x => x.finish());
      for (const mode of ["Leiste", "Menü", "Zweiter Finger", "Plan"]) {
        const chip = tray.querySelector(".task-chip"), r = chip.getBoundingClientRect(), g = document.querySelector(".g-body").getBoundingClientRect(), x = innerWidth / 2;
        const ev = (type, cx, cy, o) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 1, isPrimary: true, clientX: cx, clientY: cy, ...o });
        chip.dispatchEvent(ev("pointerdown", r.left + 20, r.top + 10, { button: 0, buttons: 1 }));
        await sleep(HOLD_MS + 150);
        if (!dnd?.active) throw new Error("Ziehen startete nicht");
        if (dnd.target || !document.querySelector(".g-tip").hidden) throw new Error("Halten in der Leiste zielt schon in den Plan");
        document.dispatchEvent(ev("pointermove", x, g.top + g.height / 2, { buttons: 1 }));
        if (!dnd.target) throw new Error("kein Ziel im Plan");
        const y = mode === "Leiste" ? r.top + 10 : mode === "Menü" ? innerHeight - 20 : g.top + g.height / 2;
        document.dispatchEvent(ev("pointermove", x, y, { buttons: 1 }));
        if (mode === "Zweiter Finger") { document.body.dispatchEvent(ev("pointerdown", 30, 300, { pointerId: 2, isPrimary: false, button: 0 })); if (dnd) throw new Error("zweiter Finger bricht nicht ab"); }
        else if (mode !== "Plan" && (dnd.target || document.querySelector(".g-drop") || document.querySelector(".g-tip").textContent !== T("Abbrechen"))) throw new Error(mode + ": zielt weiter in den Plan");
        document.dispatchEvent(ev("pointerup", x, y, { button: 0 }));
        await sleep(350);
        if (dnd || document.querySelector(".g-ghost, .g-tip, .is-dragging-src")) throw new Error(mode + ": Reste des Ziehens");
        if ((snap() === before) !== (mode !== "Plan")) throw new Error(mode + (mode === "Plan" ? ": nicht eingeplant" : ": trotzdem eingeplant"));
      }
      [...document.querySelectorAll(".undo:not(.is-note) button")].pop().click(); await sleep(400);
      if (snap() !== before) throw new Error("Rückgängig");
    } finally { if (!tray.hidden) btn.click(); tray.getAnimations().forEach(x => x.finish()); }
  });
  await step("Details: langer Titel, Mehr und Weniger, Task und Termin", async () => {
    const long = "Bei der Hausverwaltung wegen der Nebenkostenabrechnung nachfragen, warum die Heizkosten doppelt so hoch sind wie im Vorjahr, und um eine korrigierte Abrechnung bis Ende Januar bitten", b = () => document.querySelector(".detail .dt-title b"), lines = () => Math.round(b().offsetHeight / parseFloat(getComputedStyle(b()).lineHeight));
    const mk = title => [taskEvent({ id: "tLang", title, list: TASK_LISTS[0] }), { title, calendar: "Privat", day: new Date(), start: "10:00", end: "11:00" }];
    for (const e of mk(long)) {
      openDetail(e, true);
      if (lines() !== 2 || !/…\u00a0Mehr$/.test(b().textContent) || !long.startsWith(b().textContent.split("…")[0])) throw new Error("zu: " + b().textContent);
      b().click(); if (lines() < 3 || b().textContent.replace(/\u00a0Weniger$/, "") !== long) throw new Error("offen: " + b().textContent);
      click(".detail .t-more"); if (lines() !== 2) throw new Error("bleibt offen");
      closeLayers(); await sleep(50);
    }
    for (const t of ["Kurz", "Donaudampfschifffahrtsgesellschaft".repeat(8)]) { openDetail(mk(t)[0], true); const more = !!document.querySelector(".detail .t-more"); if (more !== (t !== "Kurz") || lines() > 2) throw new Error(t.slice(0, 9) + lines()); closeLayers(); await sleep(50); }
  });
  await step("Details: Name einer Person hinterlegt, Text und Mehr/Weniger bleiben", async () => {
    const n = "Tatjana Lerchbaumer", b = () => document.querySelector(".detail .dt-title b"), mark = () => [...b().querySelectorAll(".dt-who")].map(x => x.textContent).join("|"), long = "Geschenk für die Feier absprechen, Uhrzeit klären, Kuchen bestellen, Einladungen schreiben und danach alles in Ruhe durchgehen mit ";
    const open = (title, who = { n }) => openDetail(taskEvent({ id: "tWho", title, list: TASK_LISTS[0], who }), true);
    for (const t of ["Call: " + n, n + " anrufen"]) { open(t); if (mark() !== n || b().textContent !== t) throw new Error(t + ": " + mark()); closeLayers(); await sleep(50); }
    open("Call: " + n, null); if (mark()) throw new Error("ohne Person markiert"); closeLayers(); await sleep(50);
    open(long + n); if (mark()) throw new Error("gekürzt, trotzdem markiert: " + mark());
    click(".detail .t-more"); if (mark() !== n || b().textContent !== long + n + "\u00a0Weniger") throw new Error("offen: " + mark() + "|" + b().textContent); // der Name reicht in das letzte Wort, an dem „Weniger“ hängt
    click(".detail .t-more"); if (mark()) throw new Error("bleibt markiert");
    closeLayers(); await sleep(50);
  });
  await step("Workout: zu lang für die Details wird gekürzt, Knopf zeigt alles", () => {
    openDetail({ ...eventsForWeek(mondayOf(new Date())).find(e => !e.reminder && !e.allDay) }, true); const box = document.querySelector(".detail"), slot = document.createElement("div");
    const make = n => { slot.innerHTML = `<div class="wod-fit"><div class="wod-part" style="height:${n}px"></div></div><button type="button" class="wod-more" hidden><span></span></button>`; fitWods(); };
    Object.assign(slot, { className: "wod-slot" }).dataset.day = "2020-01-01"; slot.dataset.kind = "crossfit"; box.querySelector(".dt-rows, .dt-row").before(slot);
    try {
      const fit = () => slot.querySelector(".wod-fit"), more = () => slot.querySelector(".wod-more"), over = () => box.scrollHeight - box.clientHeight;
      make(100); if (fit().classList.contains("is-cut") || !more().hidden) throw new Error("kurzes Workout gekürzt");
      make(3000); if (!fit().classList.contains("is-cut") || more().hidden || over() > 1) throw new Error("nicht gekürzt: " + over());
      more().click(); if (fit().offsetHeight < 3000 || more().getAttribute("aria-expanded") !== "true") throw new Error("Knopf zeigt nicht alles");
      more().click(); if (!fit().classList.contains("is-cut")) throw new Error("bleibt offen");
      slot.querySelector(".wod-fit").innerHTML = `<div class="wod-part"><ul class="wod-mv">${"<li><span>9</span><span class=wide>Row</span></li>".repeat(200)}</ul></div><div class="wod-part"></div>`; more().click(); more().click();
      const f = fit().getBoundingClientRect(), li = [...fit().querySelectorAll("li")], seen = li.filter(x => getComputedStyle(x).visibility === "visible"), end = x => x.lastElementChild.getBoundingClientRect().bottom;
      if (!seen.length || seen.length === li.length || end(seen.at(-1)) > f.bottom || getComputedStyle(fit().lastElementChild).visibility !== "hidden") throw new Error("Schnitt nicht nach ganzer Zeile: " + seen.length);
      more().click(); if (li.some(x => getComputedStyle(x).visibility !== "visible")) throw new Error("offen, aber Zeilen fehlen");
    } finally { closeLayers(); }
  });
  await step("Agenda: Task ohne Uhrzeit öffnet die Details", async () => {
    const n0 = TASKS.length; TASKS.push({ id: "tkohne", title: "Ohne Uhrzeit", list: TASK_LISTS[0], due: isoDay(new Date()) });
    try { show("today", 0, true); document.querySelector('.a-chip[data-task="tkohne"]').click(); await sleep(400); if (!detailOpen || sheetOpen) throw new Error("keine Details"); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); }
    finally { TASKS.splice(n0); show("today", 0, true); } });
  await step("Termin-Details", () => openDetail(eventsForWeek(mondayOf(new Date())).find(e => !e.reminder && !e.allDay)));
  await step("Details schließen", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await step("Erledigt-Archiv", () => { show("future", 0, true); click("#bar-done"); });
  await step("Erledigt-Archiv schließen", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
}

// Desktop-Ansicht (js/desktop.js): eigener Durchlauf in breitem Fenster, ?test=desktop (test/run.ps1)
async function desktopTests() {
  const step = async (name, fn) => { const n = window.__testErr.length; try { await fn(); } catch (e) { window.__testErr.push(e.message); } await sleep(200); check("Desktop: " + name, window.__testErr.length === n, window.__testErr.slice(n).join(" | ")); };
  const need = (ok, msg) => { if (!ok) throw new Error(msg); }, $ = s => document.querySelector("#view " + s), all = s => [...document.querySelectorAll("#view " + s)];
  const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o })), hit = el => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const mouse = (t, el, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: "mouse", pointerId: 1, isPrimary: true, button: t === "pointermove" ? -1 : 0, buttons: t === "pointerup" ? 0 : 1, clientX: x, clientY: y }));
  const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const drag = async (el, to) => { const [x, y] = mid(el), [X, Y] = to; mouse("pointerdown", el, x, y); for (let i = 1; i <= 6; i++) { mouse("pointermove", document.elementFromPoint(x + (X - x) * i / 6, y + (Y - y) * i / 6) || document.body, x + (X - x) * i / 6, y + (Y - y) * i / 6); await sleep(30); } mouse("pointerup", document.elementFromPoint(X, Y) || document.body, X, Y); await sleep(500); };
  await step("drei Spalten statt Reitern", () => { show("week", 0, true); need(desk() && $(".dk-a .a-list") && $(".dk-p .g-body") && $(".dk-t .imp-box"), "Spalte fehlt"); need(getComputedStyle(document.querySelector(".top")).display === "none", "Reiter sichtbar"); need(document.documentElement.scrollWidth <= innerWidth, "Seite breiter als das Fenster"); });
  await step("Agenda und Tasks beginnen auf Höhe des Rasters", () => { const y = [".dk-p .g-body", ".dk-t .imp-box"].map(s => $(s).getBoundingClientRect().top); need(Math.abs(y[0] - y[1]) < 1.5, y.join(" / ")); });
  eq("Desktop: Kartenhöhe nach Dauer", [5, 15, 60, 600].map(cardHeight), [32, 32, 62, 150]);
  { const at = (start, end, title = "Test") => ({ start, end, title, calendar: calOrder()[0], day: new Date(2030, 0, 7) }), now = new Date(2029, 0, 1), t = l => monthTiles(l, 150, now);
    eq("Desktop: Monat, Gleichzeitiges steht nebeneinander", t([at("09:00", "12:00", "A"), at("09:00", "12:00", "B")]).list.map(u => u.col), [0, 1]);
    eq("Desktop: Monat, kurze gleiche Termine hintereinander sind ein Feld", t([at("10:00", "10:20"), at("10:20", "10:40"), at("10:40", "11:00")]).list.map(u => u.n), [3]);
    const many = Array.from({ length: 60 }, (_, i) => at("09:00", "20:00", "X" + i)), r = t(many); check("Desktop: Monat, Überzähliges wird gezählt, nichts ragt hinaus", r.list.length + r.rest === 60 && r.rest > 0 && r.list.every(u => u.col < 4 && u.y + u.h <= 150.01)); }
  await step("Blättern: Pfeile und Tasten, heute", () => { setWeekOffset(0); show("week", 0, true); hit($('[data-pweek="1"]')); need(weekOffset === 1, "Pfeil: " + weekOffset); key(dirX > 0 ? "ArrowRight" : "ArrowLeft"); need(weekOffset === 2, "Taste: " + weekOffset); key("t"); need(weekOffset === 0, "heute: " + weekOffset); });
  await step("Tag im Plan wählt den Tag der Agenda", async () => { const i = all(".dk-p .g-head").findIndex(h => !h.classList.contains("is-today")); hit(all(".dk-p .g-head")[i]); await sleep(50); need(sameDay(agendaDay(), addDays(mondayOf(new Date()), i)), "falscher Tag"); need(all(".dk-p .g-head")[i].classList.contains("is-shown"), "nicht markiert"); key("t"); need(sameDay(agendaDay(), new Date()), "nicht zurück"); });
  await step("Monat: öffnen, blättern, bleibt beim Neuzeichnen, zurück", async () => {
    hit($('[data-mode="m"]')); await sleep(400); need(planMonth && $(".pm-day") && $(".pm-ev"), "kein Monat"); const m = planMonth.first.getMonth(); show("future", 0, true); await sleep(50); need(planMonth, "Neuzeichnen der Tasks schließt den Monat");
    need(all(".pm-ev").every(e => e.offsetWidth <= e.parentElement.offsetWidth / 3.5), "Feld zu breit"); hit($('[data-pweek="1"]')); await sleep(400); need(planMonth.first.getMonth() === (m + 1) % 12, "blättert nicht"); key("w"); await sleep(400); need(!planMonth && $(".g-body"), "nicht zurück"); key("t"); });
  await step("Erledigt: Spalte je Liste, einzeln scrollbar, zurückholen", async () => {
    const n0 = TASKS.length, L = TASK_LISTS[0]; for (let i = 0; i < 40; i++) TASKS.push({ id: "dk" + i, title: "Probe " + i, list: L, done: true, doneAt: Date.now() });
    try { hit($("[data-tdone]")); await sleep(400); need(all(".dk-col").length === TASK_LISTS.length, "Spalten"); const u = $(".dk-col ul"); need(u.scrollHeight > u.clientHeight + 100, "scrollt nicht einzeln"); hit($('[data-undone="dk5"]')); await sleep(500); need(!TASKS.find(t => t.id === "dk5").done, "nicht zurückgeholt"); key("e"); await sleep(400); need($(".g-body") && !$(".dk-done"), "schließt nicht"); }
    finally { TASKS.splice(n0); saveTasks(); show("week", 0, true); } });
  await step("Details neben dem Eintrag", async () => { const el = all(".dk-p .g-event[data-ev]:not(.is-reminder)")[0], r = el.getBoundingClientRect(); el.click(); await sleep(400); const d = document.querySelector(".sheet.detail"), b = d.getBoundingClientRect(); need(detailOpen && d.classList.contains("dk-pop"), "nicht am Eintrag"); need(b.left >= r.right || b.right <= r.left, "verdeckt den Eintrag"); need(b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, "ragt hinaus"); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); need(!detailOpen, "bleibt offen"); });
  await step("Task ohne Uhrzeit: Details daneben", async () => {
    const n0 = TASKS.length; TASKS.push({ id: "tkohne", title: "Ohne Uhrzeit", list: TASK_LISTS[0], due: isoDay(new Date()) });
    try { show("today", 0, true); document.querySelector('.a-chip[data-task="tkohne"]').click(); await sleep(400); if (!detailOpen || sheetOpen) throw new Error("keine Details"); if (!document.querySelector(".sheet.detail").classList.contains("dk-pop")) throw new Error("nicht am Eintrag"); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400); }
    finally { TASKS.splice(n0); show("week", 0, true); } });
  await step("Task aus der Liste in Plan und Agenda ziehen", async () => {
    const before = snap(), st = localStorage.getItem("box-open"), L = TASK_LISTS[0]; TASKS.unshift({ id: "dkzug", title: "Zugprobe", list: L }); localStorage.setItem("box-open", JSON.stringify({ [L]: true }));
    try {
      show("week", 0, true); const row = () => $('.dk-t .imp-row[data-id="dkzug"]'), t = () => TASKS.find(x => x.id === "dkzug"); need(row(), "Zeile fehlt");
      await drag(row(), mid($(".dk-p .g-body"))); need(t().due && t().time, "nicht im Plan: " + JSON.stringify(t())); need(!document.querySelector(".dk-proxy"), "Stellvertreter bleibt liegen");
      Object.assign(t(), { due: undefined, time: undefined, planned: false }); show("week", 0, true); await drag(row(), mid($(".dk-a"))); need(t().due === isoDay(agendaDay()) && !t().time, "nicht in der Agenda: " + JSON.stringify(t()));
    } finally { restoreSnap(before); if (st == null) localStorage.removeItem("box-open"); else localStorage.setItem("box-open", st); show("week", 0, true); } });
  await step("Kreis beim Gedrückthalten sitzt mittig um den Plus-Knopf", () => { const mid = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.right, r.top + r.bottom]; }, a = mid(".bar-add"), b = mid(".bar-add .add-ring"); need(a.every((x, i) => Math.abs(x - b[i]) < .5), a + " / " + b); });
  await step("Navigation und Tastenübersicht", async () => { click("#bar-set"); await sleep(400); need(settingsOpen, "Einstellungen zu"); closeSettings(); await sleep(400); const h = helpGroups().map(g => g[0]); need(h.includes(T("Drei Spalten")) && !h.includes(T("Überall")), h.join()); });
}

(async () => {
  const saved = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); saved[k] = localStorage.getItem(k); }
  await sleep(600);
  seedTestData(); // die App startet leer: Testdaten laden
  const DESK = /[?&]test=desktop\b/.test(location.search);
  if (DESK) try { await desktopTests(); } catch (e) { check("Desktop-Tests liefen durch", false, e.stack || e.message); }
  else try { unitTests(); } catch (e) { check("Unit-Tests liefen durch", false, e.stack || e.message); }
  if (!DESK) try {
    await loadAllIcons();
    check("alle Icons: deutsch und englisch findbar, auch außerhalb der Auswahl", searchIcons("traktor").includes("fa:tractor") && searchIcons("tractor").includes("fa:tractor") && iconHTML("fa:tractor").includes("<svg"));
  } catch (e) { check("alle Icons laden", false, e.stack || e.message); }
  if (!DESK) try { await uiTests(); } catch (e) { check("UI-Tests liefen durch", false, e.stack || e.message); }
  check("keine Fehler beim Laden und Bedienen", window.__testErr.length === 0, window.__testErr.join(" | "));
  localStorage.clear(); for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v); // Speicherstand wie vorher
  const bad = results.filter(r => !r.ok);
  const out = Object.assign(document.createElement("pre"), { id: "test-result" });
  out.dataset.status = bad.length ? "FAIL" : "PASS";
  out.textContent = `${results.length - bad.length}/${results.length} bestanden\n` + results.map(r => `${r.ok ? "ok  " : "FEHLER"} ${r.name}${r.ok ? "" : " – " + r.info}`).join("\n");
  out.style.cssText = "position:fixed;inset:0;z-index:99999;margin:0;padding:12px;overflow:auto;background:#fff;color:#111;font:12px/1.4 monospace;white-space:pre-wrap";
  document.body.append(out);
  document.title = (bad.length ? "FAIL " : "PASS ") + document.title;
})();
