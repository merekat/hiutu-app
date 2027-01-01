// Datenbank (Firebase Firestore): Anmeldung (Google, E-Mail mit Passwort) und Abgleich der gespeicherten Werte (SYNC_KEYS in store.js).
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Aufbau: Tasks und Termine liegen je Eintrag in einem eigenen Dokument (users/{uid}/tasks/{id}, users/{uid}/entries/{id} = { v: "<JSON des Eintrags>", o: Reihenfolge, t: ms }),
// damit eine Änderung nur ein kleines Dokument schreibt und später die Android-App (Kotlin) einzelne Einträge ändern kann. Alle übrigen Schlüssel: users/{uid}/kv/{schlüssel} = { v: "<JSON-Text>", t: ms }.
// localStorage bleibt der Zwischenspeicher, Firestore die Quelle. Gelesen wird nur über Listener mit Offline-Cache: nach dem ersten Mal kommen nur geänderte Dokumente vom Server.
// kv: je Schlüssel gewinnt die neuere Änderung (t). Einträge: je Eintrag; nur wo beide Seiten denselben Eintrag geändert haben, entscheidet die Zeit. Beim ersten Verbinden eines Geräts gewinnt der Server.
// Früher lagen auch Tasks und Termine als ein Text unter kv; der wird beim ersten Abgleich einmal in Einzeldokumente übernommen und als kv/legacy-{schlüssel} gesichert.
// Das Firebase-SDK wird erst nachgeladen, wenn das Gerät schon verbunden war oder man sich anmeldet (Selbsttest und Erststart brauchen kein Netz).
import { LANG, T } from "i18n";
import { clearDeleted, deletedIds, ensureIds, getStamp, merge3, NO_BACKUP, SYNC_KEYS, setSaveHook, setStamp } from "store";

// Konfiguration der Web-App (nicht geheim; geschützt wird über die Firestore-Regeln und die Anmeldung)
export const CONFIG = {
  apiKey: "AIzaSyBojfKPQVm7AEUPeuXto-Ptj07wyDwLJc8",
  authDomain: "hiutu-a388f.firebaseapp.com",
  projectId: "hiutu-a388f",
  storageBucket: "hiutu-a388f.firebasestorage.app",
  messagingSenderId: "952588977787",
  appId: "1:952588977787:web:3c3c2abba36008d8f704de"
};
export const SDK = "https://www.gstatic.com/firebasejs/11.2.0/";
const NATIVE_AUTH = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.FirebaseAuthentication : null; // Hülle: Plugin @capacitor-firebase/authentication

// Reine Logik (im Selbsttest geprüft): neuer Stand eines Werts (Einstellungen, Listen, Vorlagen …) aus lokalem Text lv, Server-Text rv und base,
// dem Stand beim letzten Abgleich dieses Geräts ("db-base"). Was sich seit base nur auf einer Seite geändert hat, gilt; haben beide geändert, wird je Schlüssel bzw.
// Element zusammengeführt (store.js merge3; gleicher Wert auf beiden Seiten geändert: der neuere, localNewer). Die Uhrzeiten entscheiden nur noch diesen Fall.
// linked: Gerät war mit diesem Konto schon verbunden (sonst gewinnt der Server). Ergebnis: der Text, der danach lokal und auf dem Server stehen soll.
export function planKv(lv, rv, base, linked, localNewer) {
  if (rv == null) return lv;
  if (lv == null || !linked) return rv;
  if (lv === rv) return lv;
  if (base != null && lv === base) return rv; // nur der Server hat sich geändert
  if (base != null && rv === base) return lv; // nur lokal geändert
  const P = x => { if (x == null) return undefined; try { return JSON.parse(x); } catch { return undefined; } };
  const m = merge3(P(base), P(lv), P(rv), localNewer);
  return m === undefined ? (localNewer ? lv : rv) : JSON.stringify(m);
}

// Stand des Abgleichs, steht in jedem geschriebenen Dokument (c). Die Firestore-Regeln können damit Schreibzugriffe alter App-Fassungen ablehnen (siehe PLAN.md).
const PROTO = 2;
// Tasks und Termine: Schlüssel → Sammlung je Eintrag
export const ITEM_KEYS = { "tasks-v2": "tasks", "extra-entries": "entries" };
const KV_KEYS = SYNC_KEYS.filter(k => !(k in ITEM_KEYS));
const itemId = x => String(x.id).replace(/\//g, "_");

// Reihenfolge je Eintrag (o): bekannte Werte bleiben, solange sie aufsteigen; neue oder verschobene Einträge bekommen einen Wert dazwischen.
// So schreibt ein neuer Task vorne in der Liste nur sich selbst und nicht alle dahinter.
export function orderKeys(ids, known) {
  const o = new Array(ids.length);
  let last = -Infinity, pend = [];
  const fill = hi => {
    const n = pend.length;
    pend.forEach((i, j) => { o[i] = last === -Infinity ? (hi === Infinity ? j : hi - (n - j)) : hi === Infinity ? last + j + 1 : last + (hi - last) * (j + 1) / (n + 1); });
    pend = [];
  };
  ids.forEach((id, i) => { const k = known[id]; if (typeof k === "number" && k > last) { fill(k); o[i] = k; last = k; } else pend.push(i); });
  fill(Infinity);
  return o;
}
// Abgleich einer Eintragsliste (im Selbsttest geprüft). list: lokale Einträge; synced: { id: { v, o } } beim letzten Abgleich; remote: { id: { v, o, t } };
// linked: Gerät war schon verbunden; localT: Zeit der letzten lokalen Änderung; deleted: IDs, die dieses Gerät ausdrücklich gelöscht hat (store.js trackIds).
// Liefert die neue Liste, den neuen Abgleichstand und was hoch- bzw. wegzuschreiben ist. Mit remote = synced ergibt es genau die lokalen Änderungen (fürs Speichern).
// Gelöscht wird auf dem Server nur, was in deleted steht. Fehlt ein Eintrag lokal nur (veraltete Liste), kommt er vom Server zurück in die Liste.
// Ein Eintrag, auf beiden Seiten seit dem letzten Abgleich (s) geändert: Felder, die nur eine Seite geändert hat, kommen von dort; dasselbe Feld: die neuere Seite
const joinItem = (s, l, r, localNewer) => {
  const P = x => { try { return JSON.parse(x); } catch { return undefined; } };
  const m = merge3(s ? P(s.v) : undefined, P(l.v), P(r.v), localNewer);
  return m === undefined ? (localNewer ? l : r) : { v: JSON.stringify(m), o: localNewer ? l.o : r.o };
};
// Inhalt von Hand geändert? Reihenfolge und Änderungen der App selbst (Nachrücken um Mitternacht, angemeldet in start.js) zählen nicht: Sonst belebt jedes Gerät, das nach einer
// Löschung zum ersten Mal wieder öffnet, den gelöschten Task neu, weil es ihn vor dem Abgleich nachgerückt hat (so kamen Ende 2026 tägliche Tasks immer wieder)
let autoChange = () => false;
export const setAutoChange = fn => { autoChange = fn; }; // (früherer Eintrag, heutiger Eintrag) → true, wenn nur die App ihn geändert hat
const edited = (s, x) => { if (x.v === s.v) return false; try { return !autoChange(JSON.parse(s.v), JSON.parse(x.v)); } catch { return true; } };
export function mergeItems(list, synced, remote, linked, localT, deleted = new Set()) {
  const ids = list.map(itemId), lo = orderKeys(ids, Object.fromEntries(Object.entries(synced).map(([k, x]) => [k, x.o])));
  const loc = new Map(ids.map((id, i) => [id, { v: JSON.stringify(list[i]), o: lo[i] }]));
  const out = new Map();
  if (!linked && Object.keys(remote).length) for (const [id, r] of Object.entries(remote)) out.set(id, { v: r.v, o: r.o });
  else for (const id of new Set([...loc.keys(), ...Object.keys(remote)])) {
    const l = loc.get(id), r = remote[id], s = synced[id];
    const lCh = l && (!s || l.v !== s.v || l.o !== s.o), rCh = r && (!s || r.v !== s.v || r.o !== s.o);
    if (l && r) out.set(id, !lCh ? r : !rCh ? l : joinItem(s, l, r, (r.t || 0) <= localT)); // beide geändert: je Feld zusammenführen
    else if (l) { if (!s || edited(s, l)) out.set(id, l); } // nur lokal: neu (behalten) oder auf dem Server gelöscht (weg, außer hier von Hand geändert)
    else if (r) { if (!s || !deleted.has(id) || edited(s, r)) out.set(id, r); } // nur auf dem Server: neu oder lokal bloß nicht vorhanden (übernehmen); ausdrücklich gelöscht (weg, außer dort von Hand geändert)
  }
  const put = [...out].filter(([id, x]) => !remote[id] || remote[id].v !== x.v || remote[id].o !== x.o).map(([id, x]) => ({ id, ...x }));
  const del = Object.keys(remote).filter(id => !out.has(id));
  const sorted = [...out].sort((a, b) => a[1].o - b[1].o);
  return { list: sorted.map(([, x]) => JSON.parse(x.v)), synced: Object.fromEntries(sorted.map(([id, x]) => [id, { v: x.v, o: x.o }])), put, del };
}

const readBase = () => { try { return JSON.parse(localStorage.getItem("db-base") || "{}"); } catch { return {}; } };
const setBase = (k, v) => { const b = readBase(); b[k] = v; try { localStorage.setItem("db-base", JSON.stringify(b)); } catch {} };
const readList = key => { try { const v = JSON.parse(localStorage.getItem(key)); if (Array.isArray(v)) { ensureIds(v, key === "tasks-v2" ? "t" : "e"); return v; } } catch {} return []; };
const readSynced = key => { try { return JSON.parse(localStorage.getItem("db-items") || "{}")[key] || {}; } catch { return {}; } };
const writeSynced = (key, m) => { try { const all = JSON.parse(localStorage.getItem("db-items") || "{}"); all[key] = m; localStorage.setItem("db-items", JSON.stringify(all)); } catch {} };
// Abgleichstand nach einem vom Server bestätigten Schreiben (im Selbsttest geprüft): geschriebene Einträge rein, gelöschte raus.
// Erst nach der Bestätigung: lehnt der Server ab (Regeln), gilt der Eintrag nicht als abgeglichen und wird beim nächsten Abgleich nicht lokal gelöscht
export function applyWritten(synced, put, del) {
  const s = { ...synced };
  put.forEach(x => { s[x.id] = { v: x.v, o: x.o }; });
  del.forEach(id => { delete s[id]; });
  return s;
}

// ---------- Zustand für die Einstellungen ----------
// state: "off" (nicht verbunden) | "loading" | "in" (angemeldet, Abgleich läuft/fertig) | "error"
// | "verify" (neues Konto, E-Mail-Adresse noch nicht bestätigt: kein Abgleich) | "switch" (anderes Konto als das dieses Geräts: erst nach Rückfrage, siehe acceptSwitch)
let state = "off", user = null, error = "", lastSync = 0;
const listeners = [], remoteListeners = [];
export const dbStatus = () => ({ state, email: user?.email || "", uid: user?.uid || "", error, lastSync, linked: !!localStorage.getItem("db-linked"), last: localStorage.getItem("db-mail") || "" }); // last: Adresse des Kontos, mit dem dieses Gerät zuletzt abgeglichen hat
export const onDb = fn => { listeners.push(fn); };
export const onRemote = fn => { remoteListeners.push(fn); }; // wird mit den geänderten Schlüsseln gerufen, wenn der Server lokale Werte geändert hat (start.js übernimmt sie und lädt neu)
const emit = () => listeners.forEach(f => { try { f(); } catch {} });
const set = (s, e = "") => { state = s; error = e; emit(); };

// ---------- SDK ----------
let fb = null;
async function loadSdk() {
  if (fb) return fb;
  const [app, auth, fs] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  const a = app.initializeApp(CONFIG);
  const db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); // Offline-Cache
  fb = { auth: auth.getAuth(a), db, A: auth, F: fs };
  fb.auth.languageCode = LANG; // Sprache der Mails (Bestätigen, neues Passwort)
  return fb;
}
const col = name => fb.F.collection(fb.db, "users", user.uid, name);
const allLocal = () => Object.fromEntries(SYNC_KEYS.filter(k => !NO_BACKUP.includes(k)).map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v != null)); // für Sicherungen: alle Schlüssel als Text

// ---------- Abgleich ----------
// ready: erster Abgleich mit dem Server ist durch (kv und beide Eintragssammlungen); vorher bleiben lokale Änderungen lokal und gehen beim ersten Abgleich mit.
let ready = false, unsubs = [];
const timers = {};
const fail = e => set("error", e.code === "permission-denied" ? T("Keine Berechtigung: Die Firestore-Regeln lassen dieses Konto nicht zu.") : e.message);
function push(key, value, t = Date.now()) { // Wert hochladen; erst wenn der Server ihn hat, gilt er als abgeglichener Stand (base)
  return fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid, "kv", key), { v: value, t, c: PROTO }).then(() => setBase(key, value), fail);
}
// Einen Wert mit dem Stand vom Server abgleichen (erster Abgleich und jede Änderung von anderen Geräten). true = lokal geändert
function syncKv(k, r, linked) {
  const lv = localStorage.getItem(k), out = planKv(lv, r?.v ?? null, readBase()[k] ?? null, linked, getStamp(k) >= (r?.t || 0));
  if (out == null) return false;
  if (out !== lv) { try { localStorage.setItem(k, out); } catch {} setStamp(k, Math.max(getStamp(k), r?.t || 0)); }
  if (out !== r?.v) push(k, out, Math.max(Date.now(), (r?.t || 0) + 1)); else setBase(k, out);
  return out !== lv;
}
async function writeItems(key, put, del) { // in Paketen (Firestore: höchstens 500 Schreibvorgänge je Paket); danach sind die Löschungen erledigt
  const ops = [...put.map(x => ["put", x]), ...del.map(id => ["del", id])], t = Date.now();
  let ok = true;
  for (let i = 0; i < ops.length; i += 400) {
    const b = fb.F.writeBatch(fb.db);
    ops.slice(i, i + 400).forEach(([op, x]) => op === "put" ? b.set(fb.F.doc(fb.db, "users", user.uid, ITEM_KEYS[key], x.id), { v: x.v, o: x.o, t, c: PROTO }) : b.delete(fb.F.doc(fb.db, "users", user.uid, ITEM_KEYS[key], x)));
    const part = ops.slice(i, i + 400);
    await b.commit().then(() => writeSynced(key, applyWritten(readSynced(key), part.filter(([op]) => op === "put").map(([, x]) => x), part.filter(([op]) => op === "del").map(([, x]) => x))),
      e => { ok = false; fail(e); });
  }
  if (ok && del.length) clearDeleted(key, del);
}
const delSet = key => new Set([...deletedIds(key)].map(id => id.replace(/\//g, "_")));
function flushItems(key) { // lokale Änderungen an Tasks/Terminen: nur geänderte Einträge schreiben
  const synced = readSynced(key), list = readList(key), m = mergeItems(list, synced, synced, true, 0, delSet(key));
  if (m.list.length !== list.length) { // der Liste fehlte etwas, das nie gelöscht wurde (veralteter Tab): zurück in die Liste und in die Ansicht
    try { localStorage.setItem(key, JSON.stringify(m.list)); } catch {}
    remoteListeners.forEach(f => f([key]));
  }
  if (!m.put.length && !m.del.length) return;
  writeItems(key, m.put, m.del); // merkt den Abgleichstand erst nach der Bestätigung (applyWritten)
}
// ---------- Sicherungen in der Datenbank ----------
// users/{uid}/backups/{id} = { v: alle abgeglichenen Werte als Text, t, n: [Termine, Tasks] }. h-00 … h-23: je Stunde die erste Sicherung (überschrieben, also die
// letzten 24 Stunden); d-JJJJ-MM-TT: die erste jedes Tages, 14 Tage lang. Zurückholen: Einstellungen › Konto (ergänzt nur Fehlendes).
const BACKUP_DAYS = 14, pad = n => String(n).padStart(2, "0"), dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function autoBackup() {
  if (!ready || !user || !fb) return;
  const now = new Date(), day = dayKey(now), hour = day + "T" + pad(now.getHours());
  let last = {}; try { last = JSON.parse(localStorage.getItem("db-backup") || "{}"); } catch {}
  if (last.uid === user.uid && last.h === hour) return;
  const v = JSON.stringify(allLocal());
  if (v.length > 900000) return; // Firestore: höchstens 1 MB je Dokument
  const data = { c: PROTO, v, t: Date.now(), n: [readList("extra-entries").length, readList("tasks-v2").length] }, uid = user.uid;
  const b = fb.F.writeBatch(fb.db), ref = id => fb.F.doc(fb.db, "users", uid, "backups", id);
  b.set(ref("h-" + pad(now.getHours())), data);
  if (last.uid !== uid || last.d !== day) {
    b.set(ref("d-" + day), data);
    for (let k = BACKUP_DAYS; k < BACKUP_DAYS + 7; k++) b.delete(ref("d-" + dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - k)))); // ältere Tage weg
  }
  b.commit().then(() => { try { localStorage.setItem("db-backup", JSON.stringify({ uid, d: day, h: hour })); } catch {} }).catch(() => {});
}
setInterval(autoBackup, 10 * 60 * 1000);
export async function listBackups() { // alle Sicherungen, neueste zuerst
  if (!user || !fb) return [];
  const s = await fb.F.getDocs(col("backups")), out = [];
  s.forEach(d => { const x = d.data(); if (typeof x.v === "string") out.push({ id: d.id, t: x.t || 0, n: x.n || [], v: x.v }); });
  return out.sort((a, b) => b.t - a.t);
}
// lokale Änderung → nach kurzer Pause hochladen (Änderungen in schneller Folge werden zusammengefasst)
setSaveHook(key => {
  if (!ready) return;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => send(key), 700);
});
function send(key) {
  clearTimeout(timers[key]); delete timers[key];
  if (!ready) return; // inzwischen abgemeldet: geht beim nächsten Abgleich mit
  key in ITEM_KEYS ? flushItems(key) : push(key, localStorage.getItem(key)); autoBackup();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) Object.keys(timers).forEach(send); }); // App wird verlassen: nicht auf die Pause warten, im Hintergrund hält Android die Seite an
export const backupText = () => JSON.stringify(allLocal(), null, 1); // alles dieses Geräts als Text (Einstellungen › Konto › Export)
let stashed = false; // beim Kontowechsel schon abgelegt: danach ist das Gerät leer, ein zweites Ablegen würde die Sicherung mit leeren Listen überschreiben
function stashLocal() { // letzte lokale Daten vor dem Überschreiben im Browser ablegen (wird nicht synchronisiert)
  if (stashed) return;
  try { localStorage.setItem("db-prelink-backup", JSON.stringify(allLocal())); } catch {}
}

// Erster Abgleich der Einstellungen (kv). legacy: alte Gesamttexte von Tasks/Terminen für die einmalige Übernahme.
let legacy = {}, changedAtStart = false, linkedAtStart = false;
function firstKv(remote) {
  if (!linkedAtStart && KV_KEYS.some(k => remote[k] && localStorage.getItem(k) != null && localStorage.getItem(k) !== remote[k].v)) stashLocal(); // erste Verbindung: Server gewinnt, lokaler Stand bleibt als Sicherung
  for (const k of KV_KEYS) changedAtStart = syncKv(k, remote[k], linkedAtStart) || changedAtStart;
}
function firstItems(key, remote) {
  let list = readList(key), synced = readSynced(key);
  const old = legacy[key];
  if (!Object.keys(remote).length && old) { // einmalige Übernahme aus dem alten Gesamttext (kv), der neuere Stand gewinnt
    let oldList = []; try { oldList = JSON.parse(old.v); } catch {}
    if (Array.isArray(oldList)) ensureIds(oldList, key === "tasks-v2" ? "t" : "e");
    if (Array.isArray(oldList) && (!linkedAtStart || old.t > getStamp(key))) { list = oldList; changedAtStart = true; }
    synced = {};
  }
  if (!linkedAtStart && Object.keys(remote).length && list.length) stashLocal();
  const m = mergeItems(list, synced, remote, linkedAtStart, getStamp(key), delSet(key));
  if (JSON.stringify(m.list) !== JSON.stringify(readList(key))) { try { localStorage.setItem(key, JSON.stringify(m.list)); } catch {} changedAtStart = true; }
  writeSynced(key, Object.fromEntries(Object.entries(remote).map(([id, r]) => [id, { v: r.v, o: r.o }]))); // abgeglichen ist, was der Server hat; Geschriebenes kommt nach der Bestätigung dazu
  writeItems(key, m.put, m.del);
  if (old) { // alten Gesamttext als Sicherung umbenennen, damit er nach dem Leeren der Liste nicht wieder auflebt
    const b = fb.F.writeBatch(fb.db);
    b.set(fb.F.doc(fb.db, "users", user.uid, "kv", "legacy-" + key), { v: old.v, t: old.t, c: PROTO });
    b.delete(fb.F.doc(fb.db, "users", user.uid, "kv", key));
    b.commit().catch(fail);
  }
}
function liveItems(key, changes) { // Änderungen von anderen Geräten einarbeiten
  const synced = readSynced(key), list = readList(key);
  const cur = mergeItems(list, synced, synced, true, 0, delSet(key)); // lokale, noch nicht geschriebene Änderungen bleiben erhalten
  const m = new Map(Object.entries(cur.synced).map(([id, x]) => [id, x]));
  const base = { ...synced };
  let ch = false;
  changes.forEach(c => {
    const id = c.doc.id, x = c.doc.data();
    const l = m.get(id), lCh = l && (!base[id] || l.v !== base[id].v); // lokal geändert und noch nicht hochgeladen
    if (c.type === "removed") { if (base[id]) { const s = base[id]; delete base[id]; if (!l || !edited(s, l)) m.delete(id); ch = true; } return; } // dort gelöscht: weg, außer hier gerade von Hand geändert
    if (typeof x.v !== "string") return;
    if (base[id]?.v === x.v && base[id]?.o === x.o) return;
    const r = { v: x.v, o: x.o };
    m.set(id, lCh ? joinItem(base[id], l, { ...r, t: x.t }, false) : r); // hier auch geändert: je Feld zusammenführen
    base[id] = r; ch = true;
  });
  if (!ch) return false;
  const sorted = [...m].sort((a, b) => a[1].o - b[1].o);
  try { localStorage.setItem(key, JSON.stringify(sorted.map(([, x]) => JSON.parse(x.v)))); } catch {}
  writeSynced(key, base);
  return true;
}
// Aufträge aus Knöpfen in Android-Benachrichtigungen (TaskActionReceiver.java): users/{uid}/actions/{uid des Auftrags} = { task, occ, act, t }.
// Erst nach dem ersten Abgleich der Einträge (die Tasks sind dann aktuell); jeder Auftrag geht an onActions und wird danach gelöscht.
const actionFns = [];
export const onActions = fn => { actionFns.push(fn); };
function listenActions() {
  unsubs.push(fb.F.onSnapshot(col("actions"), s => {
    s.docChanges().filter(c => c.type === "added" && !c.doc.metadata.hasPendingWrites)
      .map(c => ({ ref: c.doc.ref, a: { uid: c.doc.id, ...c.doc.data() } })).sort((x, y) => (x.a.t || 0) - (y.a.t || 0)) // in der Reihenfolge des Antippens (abgehakt, wieder geöffnet), nicht der zufälligen IDs
      .forEach(({ ref, a }) => {
        actionFns.forEach(f => f(a));
        fb.F.deleteDoc(ref).catch(() => {});
      });
  }, fail));
}
function listen() {
  const pending = new Set(["kv", ...Object.keys(ITEM_KEYS)]);
  const done = name => { pending.delete(name); if (pending.size) return; listenActions(); ready = true; lastSync = Date.now(); try { localStorage.setItem("db-linked", user.uid); localStorage.setItem("db-mail", user.email || ""); localStorage.removeItem("db-wait"); } catch {} set("in"); autoBackup(); if (changedAtStart) remoteListeners.forEach(f => f(SYNC_KEYS)); };
  const startItems = () => Object.keys(ITEM_KEYS).forEach(key => {
    let first = true;
    unsubs.push(fb.F.onSnapshot(col(ITEM_KEYS[key]), { includeMetadataChanges: true }, s => {
      if (first) {
        if (s.metadata.fromCache) return; // auf den Stand vom Server warten
        first = false;
        const remote = {};
        s.forEach(d => { const x = d.data(); if (typeof x.v === "string") remote[d.id] = { v: x.v, o: x.o, t: x.t || 0 }; });
        firstItems(key, remote);
        return done(key);
      }
      const ch = s.docChanges().filter(c => !c.doc.metadata.hasPendingWrites);
      if (ch.length && liveItems(key, ch)) remoteListeners.forEach(f => f([key]));
      lastSync = Date.now(); emit();
    }, fail));
  });
  let first = true;
  unsubs.push(fb.F.onSnapshot(col("kv"), { includeMetadataChanges: true }, s => {
    if (first) {
      if (s.metadata.fromCache) return;
      first = false;
      const remote = {};
      s.forEach(d => { const x = d.data(); if (typeof x.v === "string") (d.id in ITEM_KEYS ? legacy : remote)[d.id] = { v: x.v, t: x.t || 0 }; });
      firstKv(remote);
      startItems(); // Einträge erst nach kv: die alten Gesamttexte sind dann bekannt
      return done("kv");
    }
    const ch = [];
    s.docChanges().forEach(c => {
      if (c.type === "removed" || c.doc.metadata.hasPendingWrites) return;
      const x = c.doc.data(), key = c.doc.id;
      if (!KV_KEYS.includes(key) || typeof x.v !== "string") return;
      if (syncKv(key, { v: x.v, t: x.t || 0 }, true)) ch.push(key);
    });
    lastSync = Date.now(); emit();
    if (ch.length) remoteListeners.forEach(f => f(ch));
  }, fail));
}
function stopListening() { unsubs.forEach(u => u()); unsubs = []; ready = false; }
// Anderes Konto als zuletzt: neu anfangen. Die Einträge des alten Kontos verschwinden vom Gerät (sie liegen auf dessen Server), der lokale Stand bleibt als Sicherung im Browser
export function resetForAccount() {
  stashLocal();
  Object.keys(ITEM_KEYS).forEach(key => { try { localStorage.setItem(key, "[]"); } catch {} clearDeleted(key, [...deletedIds(key)]); });
  ["db-items", "db-base", ...NO_BACKUP].forEach(k => localStorage.removeItem(k));
}
function syncNow() {
  stopListening();
  const prev = localStorage.getItem("db-linked"), other = !!prev && prev !== user.uid;
  stashed = false;
  if (other) { resetForAccount(); stashed = true; }
  legacy = {}; changedAtStart = other; linkedAtStart = prev === user.uid;
  listen();
}

// Neues Konto mit Passwort: erst die Adresse bestätigen. Hängt auch Google am Konto, ist es schon belegt (im Selbsttest geprüft)
export const mustVerify = u => !u.emailVerified && u.providerData.length > 0 && u.providerData.every(p => p.providerId === "password");
let accepted = ""; // Konto, zu dem der Wechsel auf diesem Gerät bestätigt ist
async function onUser(u) {
  user = u;
  if (!u) { stopListening(); return set("off"); }
  if (mustVerify(u)) { stopListening(); wait(); return set("verify"); }
  const prev = localStorage.getItem("db-linked");
  if (prev && prev !== u.uid && accepted !== u.uid) { stopListening(); return set("switch"); } // das Gerät wird erst geleert, wenn man es ausdrücklich will
  set("loading");
  try { syncNow(); } catch (e) { set("error", e.code === "permission-denied" ? T("Keine Berechtigung: Die Firestore-Regeln lassen dieses Konto nicht zu.") : e.message); }
}
export function acceptSwitch() { if (user) { accepted = user.uid; onUser(user); } }
const wait = () => { try { localStorage.setItem("db-wait", "1"); } catch {} }; // Anmeldung begonnen, aber noch nicht abgeglichen: beim nächsten Start weitermachen

let conn = null; // läuft das Laden schon, warten alle auf dasselbe (prepare und gleich danach „Anmelden“)
const connect = () => conn ||= (async () => {
  try {
    await loadSdk();
    fb.A.onAuthStateChanged(fb.auth, onUser, e => set("error", e.message));
  } catch (e) { conn = null; set("error", T("Firebase nicht erreichbar: {0}", e.message)); }
})();

// Beim Start: war das Gerät schon verbunden, still wieder anmelden (die Sitzung bleibt im Browser erhalten)
export function initDb() { if (localStorage.getItem("db-linked") || localStorage.getItem("db-wait")) { set("loading"); connect(); } }
// Anmelden und Verknüpfen. Alle liefern "" (geklappt), "cancel" (abgebrochen) oder den Fehlercode von Firebase; Texte dazu in gate.js (authText)
const code = e => /popup-closed|cancelled-popup|cancel/i.test((e.code || "") + (e.message || "")) ? "cancel" : e.code || e.message || "?";
async function act(fn) {
  await connect();
  if (!fb) { set(localStorage.getItem("db-linked") ? "error" : "off", error); return "auth/network-request-failed"; }
  try { await fn(); return ""; } catch (e) { return code(e); }
}
export const prepare = () => { connect(); }; // SDK schon laden, bevor man tippt: Der Browser öffnet das Google-Fenster nur unmittelbar nach dem Tipp
const nativeMail = (email, password) => NATIVE_AUTH?.signInWithEmailAndPassword({ email, password }).catch(() => {}); // Aufträge aus Benachrichtigungen (TaskActionReceiver.java) schreibt die native Seite, sie braucht dasselbe Konto
const googleNative = async skip => fb.A.GoogleAuthProvider.credential((await NATIVE_AUTH.signInWithGoogle(skip ? { skipNativeAuth: true } : undefined)).credential?.idToken);
export const signIn = () => act(async () => {
  if (NATIVE_AUTH) return fb.A.signInWithCredential(fb.auth, await googleNative()); // Android-Hülle: kein Popup; nativ mit Google anmelden, die Web-Sitzung (Firestore) übernimmt dasselbe Konto
  const prov = new fb.A.GoogleAuthProvider();
  try { await fb.A.signInWithPopup(fb.auth, prov); }
  catch (e) {
    if (e.code !== "auth/popup-blocked" && e.code !== "auth/operation-not-supported-in-this-environment") throw e;
    wait(); await fb.A.signInWithRedirect(fb.auth, prov); // Popups gesperrt (z. B. eingebettete Vorschau): im selben Fenster anmelden
  }
});
export const signInMail = (mail, pw) => act(async () => { await fb.A.signInWithEmailAndPassword(fb.auth, mail, pw); nativeMail(mail, pw); });
export const signUpMail = (mail, pw) => act(async () => {
  const r = await fb.A.createUserWithEmailAndPassword(fb.auth, mail, pw);
  await fb.A.sendEmailVerification(r.user).catch(() => {}); // „Erneut senden“ steht im nächsten Schritt
  nativeMail(mail, pw);
});
export const sendVerify = () => act(() => fb.A.sendEmailVerification(user));
export const sendReset = mail => act(() => fb.A.sendPasswordResetEmail(fb.auth, mail));
export const checkVerified = () => act(async () => { // Link angeklickt? Dann weiter mit dem Abgleich
  await user.reload(); user = fb.auth.currentUser;
  if (mustVerify(user)) throw { code: "unverified" };
  await user.getIdToken(true); onUser(user);
});
// Anmeldearten des Kontos. Verknüpfen ändert nur, womit man hineinkommt: Die Kennung (uid) und damit alle Daten bleiben dieselben
export const methods = () => (user?.providerData || []).map(p => ({ id: p.providerId, mail: p.email || "", ok: p.providerId !== "password" || user.emailVerified }));
async function fresh(fn) { // Firebase verlangt für Änderungen am Konto eine frische Anmeldung: mit Google bestätigen und noch einmal
  try { return await fn(); } catch (e) {
    if (e.code !== "auth/requires-recent-login" || !methods().some(m => m.id === "google.com")) throw e;
    if (NATIVE_AUTH) await fb.A.reauthenticateWithCredential(user, await googleNative(true)); else await fb.A.reauthenticateWithPopup(user, new fb.A.GoogleAuthProvider());
    return fn();
  }
}
const changed = async uid => { await user.reload(); user = fb.auth.currentUser; if (user.uid !== uid) throw { code: "uid" }; try { localStorage.setItem("db-mail", user.email || ""); } catch {} emit(); };
export const linkGoogle = () => act(async () => {
  const uid = user.uid;
  if (NATIVE_AUTH) await fb.A.linkWithCredential(user, await googleNative(true)); // ohne native Anmeldung: die legte sonst ein zweites Konto für diese Google-Adresse an
  else await fb.A.linkWithPopup(user, new fb.A.GoogleAuthProvider());
  await changed(uid);
});
export const unlinkMethod = id => act(async () => {
  if (!methods().some(m => m.id !== id && m.ok)) throw { code: "last" }; // eine Anmeldeart bleibt immer, sonst käme niemand mehr an die Daten
  const uid = user.uid; await fresh(() => fb.A.unlink(user, id)); await changed(uid);
});
export async function signOutDb() { if (fb) await fb.A.signOut(fb.auth); await NATIVE_AUTH?.signOut().catch(() => {}); localStorage.removeItem("db-wait"); set("off"); } // db-linked bleibt: dasselbe Konto später wieder anmelden gleicht normal ab statt den Server zu bevorzugen
export const dbWritten = () => fb ? fb.F.waitForPendingWrites(fb.db) : Promise.resolve(); // alles Geschriebene vom Server bestätigt (background.js)
export function syncAgain() { if (user && fb) { set("loading"); syncNow(); } }
