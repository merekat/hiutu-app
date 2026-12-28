// Spracheingabe, Oberfläche: Plus-Knopf gedrückt halten → Mikrofon, Aufnahme, Text in die Sprechblase (sheet.js), Nachsprechen.
// Erkennung: in der Android-Hülle das eigene Plugin „Speech“ (SpeechPlugin.java, Androids eingebaute Spracherkennung), im Browser webkitSpeechRecognition.
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { calName, calNameIn, writableCals } from "cals";
import { contactNames } from "contacts";
import { EXTRA, HOLD_MS, TASKS } from "core";
import { LANG, LOCALE, T } from "i18n";
import { micRect, noMic, openVoiceSheet, reduced, setVoiceCheck, setVoiceClosed, sheetOpen, voiceApply, voiceAudio, voiceCommand, voiceState } from "sheet";
import { listName, listNameIn, TASK_LISTS } from "tasks";
import { fixNames, mergeVoice, parseVoice, patchVoiceLog, speakPerson, voiceLang, voiceOnDevice } from "voice";

const NATIVE = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Speech : null;
// Opera und Brave haben die Schnittstelle, aber keinen Erkennungsdienst dahinter (es kommt nie etwas an): dort keine Spracheingabe
const noService = /\bOPR\/|\bOpera\b/.test(navigator.userAgent) || !!navigator.brave;
const WebRec = noService ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
export const canDictate = () => !!(NATIVE || WebRec);

const $add = document.querySelector(".bar-add");
const micSVG = `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
// Schwebender Knopf über Blase und Abdunklung: liegt genau über dem Plus und verwandelt sich Plus → Mikrofon (und zurück)
const $mic = Object.assign(document.createElement("button"), { type: "button", className: "vx-mic", hidden: true });
$mic.innerHTML = `<svg class="vx-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${micSVG.replace("<svg ", '<svg class="vx-m" ')}`;
$mic.setAttribute("aria-label", T("Weitersprechen"));
document.body.append($mic);

let session = null; // { done: Ergebnis der fertigen Aufnahmen, cur: laufende, rec: läuft gerade, eng: Erkennung }
// gesprochene Sprache je Text (Deutsch, Englisch, Hebräisch, unabhängig von der App-Sprache); Kalender und Listen auch unter ihrem Namen in dieser Sprache
let names = null; // bekannte Namen je Aufnahme-Sitzung (Kalender, Listen, Titel und Orte)
const parse = text => {
  const lang = voiceLang(text, session?.heard || LANG);
  const both = (ids, a, b) => ids.flatMap(id => [[id, a(id)], ...(b(id, lang) !== a(id) ? [[id, b(id, lang)]] : [])]);
  if (names?.s !== session) names = { s: session, list: [...writableCals().map(calName), ...TASK_LISTS.map(listName), ...hints()] };
  return speakPerson(text, session?.people, t => parseVoice(fixNames(t, names.list), { lang, cals: both(writableCals(), calName, calNameIn), lists: both(TASK_LISTS, listName, listNameIn) }));
};
const placeMic = () => { const r = micRect(); Object.assign($mic.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" }); };
addEventListener("resize", () => { if (!$mic.hidden) placeMic(); });

// Sprechen beginnen: Blase öffnen (falls zu), Aufnahme starten. engine: false = ohne Erkennung (Selbsttest füttert den Text über dictateText)
export function startDictation({ engine = true, task = false } = {}) {
  if (!session) {
    if (!openVoiceSheet(task)) return false;
    session = { done: null, cur: null, rec: false, texts: [] }; // texts: Rohtext je Aufnahme (fürs Protokoll)
    { const s = session; contactNames().then(l => { s.people = l; }); } // Namen aus den Kontakten, nur solange die Blase offen ist
    placeMic();
    $mic.hidden = noMic;
    $mic.className = "vx-mic";
    $add.classList.add("is-hidden");
    requestAnimationFrame(() => $mic.classList.add("is-rec"));
  }
  if (session.rec) return true;
  session.rec = true;
  session.cur = session.carry = null;
  session.stopping = false;
  session.t0 = Date.now();
  $mic.className = "vx-mic is-rec";
  voiceState("rec");
  if (engine) listen();
  return true;
}
// Text der laufenden Aufnahme (Zwischenstand oder fertig): zerlegen und an die Blase geben
export function dictateText(text) {
  if (!session) return;
  const full = session.carry ? session.carry + " " + text : text; // nach einer Pause fortgesetzt: ein Satz, nicht zwei („erinnere mich | 15 Minuten vorher“)
  session.cur = full;
  const p = parse(full), s = session;
  clearTimeout(s.cmdT);
  if (p.cmd && s.rec && NATIVE) s.cmdT = setTimeout(() => { if (session === s && s.rec && s.cur === full) { s.stopping = true; NATIVE.stop().catch(() => {}); } }, 900); // „okay, speichern“: der Mitschnitt beendet sich bei Pausen nicht selbst, also nach kurzer Stille selbst beenden
  const res = mergeVoice(session.done, p);
  voiceApply(res, [...session.texts, full]);
  return res;
}
// Aufnahme zu Ende (Pause, Tipp aufs Mikrofon oder Fehler): Mikrofon wird hell, die Blase bleibt zum Prüfen offen
export function endDictation(err) {
  if (!session?.rec) return;
  session.rec = false;
  const t = session.cur || session.carry, p = t && parse(t), prev = session.done, s = session;
  if (t) { session.done = mergeVoice(session.done, p); session.texts.push(t); }
  if (p?.cmd) { const s = session; setTimeout(() => { if (session === s && !s.rec) voiceCommand(p.cmd); }, 700); } // „okay, speichern“ / „lösch das“: kurz sichtbar, dann ausführen
  session.cur = session.carry = null;
  session.eng = null;
  if (NATIVE) NATIVE.finish().then(r => { voiceAudio(r?.file); if (r?.file && t && !p?.cmd) timeCheck(s, prev, t, r.file); }).catch(() => {}); // Mitschnitt sichern (Protokoll)
  $mic.className = "vx-mic is-idle";
  voiceState(err || "idle");
}
// Die Erkennung auf dem Gerät verschluckt im Deutschen oft die Minuten („17 Uhr“ statt „17:30“), der Google-Dienst nicht (Vergleich 2026-12-24).
// Kommt im Deutschen eine Uhrzeit vor, geht derselbe Mitschnitt still noch einmal durch den Google-Dienst; dessen Text ersetzt dann den eigenen (ca. 1–2 s später)
function timeCheck(s, prev, t, file) {
  if (!onDevice() || voiceLang(t, LANG) !== "de" || !/\d\s*uhr|\b(halb|viertel)\b|\d:\d/i.test(t)) return;
  NATIVE.transcribe({ file, lang: "de-DE", onDevice: false, segmented: true, fast: true }).then(g => {
    const k = s.texts.lastIndexOf(t);
    if (session !== s || s.rec || k < 0 || !g?.text?.trim() || g.text.trim() === t.trim()) return;
    s.texts[k] = g.text.trim();
    s.done = mergeVoice(prev, parse(s.texts[k]));
    voiceApply(s.done, s.texts);
  }).catch(() => {});
}
// Blase geschlossen (Speichern, ✕, Zurück): Aufnahme abbrechen, Mikrofon dreht zurück zum Plus
setVoiceClosed(() => {
  if (!session) return;
  const eng = session.eng;
  session = null;
  Promise.resolve(eng?.cancel?.()).then(r => voiceAudio(r?.file)).catch(() => {}); // Mitschnitt auch beim Schließen sichern
  $mic.className = "vx-mic";
  setTimeout(() => { if (!session) { $mic.hidden = true; $add.classList.remove("is-hidden"); } }, reduced() ? 0 : 380);
});
// Gegenprobe: dieselben Mitschnitte still durch die jeweils andere Erkennung (Google-Dienst ↔ auf dem Gerät), Ergebnis ins Protokoll („alt“)
// Erkennung auf dem Gerät: welche Sprachpakete installiert sind (einmal je Start gefragt). Fehlt das der App-Sprache (en-GB), aber eine andere Variante ist da (en-US), gilt diese;
// fehlt die Sprache ganz, wird das Paket im Hintergrund geladen und bis dahin der Google-Dienst genutzt
let devInfo = null, noDev = false, asked = false;
if (NATIVE?.probe) NATIVE.probe().then(r => { devInfo = r || {}; }).catch(() => { devInfo = {}; });
const devLang = () => {
  const inst = devInfo?.installed || [];
  if (!devInfo || inst.includes(LOCALE)) return LOCALE;
  const alt = inst.find(x => x.slice(0, 2) === LOCALE.slice(0, 2));
  if (alt) return alt;
  if (!asked && NATIVE?.download && (devInfo.supported || []).some(x => x.slice(0, 2) === LOCALE.slice(0, 2))) { asked = true; NATIVE.download({ lang: LOCALE }).catch(() => {}); }
  return null;
};
const onDevice = () => voiceOnDevice() && !noDev && !!devLang();
setVoiceCheck(async (id, files) => {
  if (!NATIVE?.transcribe || LANG === "he") return;
  const od = !onDevice(), texts = [];
  for (const file of files) { const r = await NATIVE.transcribe({ file, lang: LOCALE, onDevice: od, segmented: true, detect: true }).catch(e => ({ error: e?.message || "?" })); texts.push(r.text ?? "#" + r.error); }
  patchVoiceLog(id, { audio: files, alt: { eng: od ? "device" : "google", texts } });
});
// Tipp aufs Mikrofon: während der Aufnahme beenden (die Erkennung liefert dann noch das Ergebnis, sonst nach 1,5 s ohne), danach weitersprechen
$mic.addEventListener("click", () => {
  if (!session) return;
  if (!session.rec) return startDictation();
  const s = session;
  if (!s.eng) return endDictation();
  s.stopping = true; // gewolltes Ende: nicht automatisch weiterhören
  s.eng.stop();
  setTimeout(() => { if (session === s && s.rec) endDictation(); }, 1500);
});

if (noMic) document.addEventListener("click", e => { if (e.target.closest(".vx-live")) $mic.click(); });

// ---------- Erkennung ----------
// Wörter, die die Erkennung bevorzugt hören soll (Android 13+): Titel und Orte der letzten Einträge, damit seltene Namen („Frau Höste“) wiedererkannt werden
const hints = () => { const out = new Set(LANG === "de" ? ["Icon", "Termin", "Task", "Notiz", "Subtask", "Ort"] : LANG === "en" ? ["icon", "event", "task", "note", "subtask"] : []); [...EXTRA].reverse().forEach(e => { if (out.size < 120) { if (e.title) out.add(e.title); if (e.loc && e.loc.length < 60) out.add(e.loc.split(",")[0]); } }); [...(TASKS || [])].slice(0, 60).forEach(t => t.title && out.add(t.title)); return [...out].slice(0, 150); };
// Fehler der Erkennung in Worte: Android liefert Zahlen (SpeechRecognizer.ERROR_*), der Browser Wörter
const ERR = code => {
  const c = String(code ?? "");
  if (/^(9|not-allowed|service-not-allowed|denied)$/.test(c)) return T("Kein Zugriff aufs Mikrofon.");
  if (/^(6|7|no-speech|no-match)$/.test(c)) return noMic ? T("Nichts verstanden. Tippe hier und sprich noch einmal.") : T("Nichts verstanden. Tippe aufs Mikrofon und sprich noch einmal.");
  if (/^(1|2|4|11|network)$/.test(c)) return T("Keine Verbindung zur Spracherkennung.");
  if (/^(12|13|language-not-supported)$/.test(c)) return T("Für diese Sprache fehlt die Spracherkennung auf dem Gerät.");
  return T("Spracherkennung nicht verfügbar (Fehler {0}).", c || "?");
};
function listen(retry = 0) {
  const s = session;
  let dead = false;
  const my = s.run = (s.run || 0) + 1, live = () => session === s && s.rec && s.run === my && !dead; // nur die eigene Aufnahme zählt (Nachzügler einer früheren werden übergangen)
  if (NATIVE) {
    const subs = [];
    // dead: abgemeldet; das Abmelden selbst dauert einen Moment, bis dahin noch eintreffende Meldungen zählen nicht
    const off = () => { dead = true; subs.forEach(p => p.then?.(h => h.remove())); };
    s.eng = { stop: () => NATIVE.stop().catch(() => {}), cancel: () => { off(); return NATIVE.cancel(); } };
    subs.push(NATIVE.addListener("lang", e => { if (live() && e.lang) s.heard = String(e.lang).slice(0, 2).replace("iw", "he"); })); // Android 14+: erkannte Sprache (nur Hilfe, wenn der Text selbst unklar ist)
    subs.push(NATIVE.addListener("partial", e => { if (live()) dictateText(e.text || ""); }));
    subs.push(NATIVE.addListener("final", e => { if (live() && e.text) dictateText(e.text); }));
    subs.push(NATIVE.addListener("error", e => {
      if (!live()) return;
      if ([12, 13].includes(e.code) && onDevice()) { noDev = true; off(); setTimeout(() => { if (session === s && s.rec && s.run === my) listen(retry); }, 150); return; } // Sprachpaket fehlt auf dem Gerät: still über den Google-Dienst, künftig gleich
      if (!s.cur && !s.carry && retry < 2 && [1, 2, 4, 5, 8, 11].includes(e.code)) { off(); setTimeout(() => { if (session === s && s.rec && s.run === my) listen(retry + 1); }, 250); return; } // Verbindung weg oder Dienst noch belegt: einmal neu, beim zweiten Mal nur auf dem Gerät
      if (!s.cur && (s.carry || s.done) && [6, 7].includes(e.code)) return endDictation(); // nach einer Fortsetzung nichts mehr gesagt: einfach fertig
      endDictation(s.cur ? null : ERR(e.code));
    }));
    // Android beendet nach einer kurzen Pause von selbst: solange nicht aufs Mikrofon getippt wurde, gleich weiterhören (bis 2 Minuten), das Gesagte bleibt
    subs.push(NATIVE.addListener("end", () => {
      if (!live()) return;
      off();
      if (s.cur && !s.stopping && Date.now() - s.t0 < 120000 && !parse(s.cur).cmd) { s.carry = s.cur; s.cur = null; listen(); return; } // nach einem Sprachbefehl nicht weiterhören
      endDictation();
    }));
    NATIVE.start({ lang: onDevice() ? devLang() : LOCALE, hints: hints(), offline: retry > 1, record: retry === 0 && localStorage.getItem("voice-record") !== "0", onDevice: onDevice() }).catch(e => { const mine = live(); off(); if (mine) endDictation(ERR(e?.code || e?.message)); });
    return;
  }
  if (!WebRec) return endDictation(T("Spracherkennung nicht verfügbar."));
  const r = new WebRec();
  r.lang = LOCALE; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  s.eng = { stop: () => r.stop(), cancel: () => r.abort() };
  let heard = false;
  const dog = setTimeout(() => { if (live() && !heard) { try { r.abort(); } catch {} endDictation(T("Der Browser liefert keine Spracherkennung. Nutze Chrome oder Edge.")); } }, 8000); // Browser ohne Dienst: nach 8 s ohne Ton eine klare Meldung
  r.onaudiostart = () => { heard = true; };
  r.onresult = e => { heard = true; if (!live()) return; dictateText([...e.results].map(x => x[0].transcript).join(" ")); };
  r.onerror = e => { if (live()) endDictation(e.error === "aborted" ? null : s.cur || s.done ? null : ERR(e.error)); };
  r.onend = () => { clearTimeout(dog); if (live()) endDictation(); };
  try { r.start(); } catch (e) { endDictation(ERR(e?.name)); }
}

// ---------- Plus-Knopf gedrückt halten ----------
// Ring läuft in HOLD_MS voll, dann kurze Vibration und die Aufnahme beginnt; kurzer Tipp öffnet wie bisher das Menü
let holdT = 0, held = false, downAt = null;
const cancelHold = () => { clearTimeout(holdT); $add.classList.remove("is-hold"); downAt = null; };
$add.addEventListener("pointerdown", e => {
  if (!canDictate() || sheetOpen || e.button > 0) return;
  held = false;
  downAt = [e.clientX, e.clientY];
  $add.classList.add("is-hold");
  holdT = setTimeout(() => {
    $add.classList.remove("is-hold");
    held = true;
    if (NATIVE) NATIVE.buzz().catch(() => {}); else try { navigator.vibrate?.(20); } catch {} // im WebView sperrt Chrome navigator.vibrate vor dem ersten Tipp
    startDictation();
  }, HOLD_MS);
});
$add.addEventListener("pointermove", e => { if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 12) cancelHold(); });
["pointerup", "pointercancel", "pointerleave"].forEach(t => $add.addEventListener(t, cancelHold));
$add.addEventListener("contextmenu", e => { if (canDictate()) e.preventDefault(); }); // Android: langes Drücken öffnet sonst das Kontextmenü
$add.addEventListener("click", e => { if (held) { held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true); // nach dem Halten kein Menü
if (canDictate()) $add.classList.add("can-voice"); // Mikrofon-Abzeichen nur, wo Sprechen geht
