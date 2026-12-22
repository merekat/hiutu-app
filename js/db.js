// Datenbank (Firebase Firestore): Anmeldung mit Google und Abgleich der gespeicherten Werte (SYNC_KEYS in store.js).
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Aufbau: Tasks und Termine liegen je Eintrag in einem eigenen Dokument (users/{uid}/tasks/{id}, users/{uid}/entries/{id} = { v: "<JSON des Eintrags>", o: Reihenfolge, t: ms }),
// damit eine Änderung nur ein kleines Dokument schreibt und später die Android-App (Kotlin) einzelne Einträge ändern kann. Alle übrigen Schlüssel: users/{uid}/kv/{schlüssel} = { v: "<JSON-Text>", t: ms }.
// localStorage bleibt der Zwischenspeicher, Firestore die Quelle. Gelesen wird nur über Listener mit Offline-Cache: nach dem ersten Mal kommen nur geänderte Dokumente vom Server.
// kv: je Schlüssel gewinnt die neuere Änderung (t). Einträge: je Eintrag; nur wo beide Seiten denselben Eintrag geändert haben, entscheidet die Zeit. Beim ersten Verbinden eines Geräts gewinnt der Server.
// Früher lagen auch Tasks und Termine als ein Text unter kv; der wird beim ersten Abgleich einmal in Einzeldokumente übernommen und als kv/legacy-{schlüssel} gesichert.
// Das Firebase-SDK wird erst nachgeladen, wenn das Gerät schon verbunden war oder man sich anmeldet (Selbsttest und Erststart brauchen kein Netz).
import { ensureIds, getStamp, SYNC_KEYS, setSaveHook, setStamp } from "store";

// Konfiguration der Web-App (nicht geheim; geschützt wird über die Firestore-Regeln und die Anmeldung)
const CONFIG = {
  apiKey: "AIzaSyBojfKPQVm7AEUPeuXto-Ptj07wyDwLJc8",
  authDomain: "hiutu-a388f.firebaseapp.com",
  projectId: "hiutu-a388f",
  storageBucket: "hiutu-a388f.firebasestorage.app",
  messagingSenderId: "952588977787",
  appId: "1:952588977787:web:3c3c2abba36008d8f704de"
};
const SDK = "https://www.gstatic.com/firebasejs/11.2.0/";
const NATIVE_AUTH = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.FirebaseAuthentication : null; // Hülle: Plugin @capacitor-firebase/authentication

// Reine Logik (im Selbsttest geprüft): Was geschieht je Schlüssel?
// local/remote: { schlüssel: { v, t } } (fehlt = nicht vorhanden); linked: Gerät war mit diesem Konto schon verbunden.
// "pull" = Wert vom Server übernehmen, "push" = lokalen Wert hochladen, "none" = nichts.
export function planSync(keys, local, remote, linked) {
  return keys.map(k => {
    const l = local[k], r = remote[k];
    if (!r) return [k, l ? "push" : "none"];
    if (!l) return [k, "pull"];
    if (!linked) return [k, "pull"]; // erste Verbindung dieses Geräts: der Server gewinnt
    return [k, r.t > l.t ? "pull" : r.t < l.t ? "push" : "none"];
  });
}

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
// linked: Gerät war schon verbunden; localT: Zeit der letzten lokalen Änderung. Liefert die neue Liste, den neuen Abgleichstand und was hoch- bzw. wegzuschreiben ist.
// Mit remote = synced ergibt es genau die lokalen Änderungen (fürs Speichern).
export function mergeItems(list, synced, remote, linked, localT) {
  const ids = list.map(itemId), lo = orderKeys(ids, Object.fromEntries(Object.entries(synced).map(([k, x]) => [k, x.o])));
  const loc = new Map(ids.map((id, i) => [id, { v: JSON.stringify(list[i]), o: lo[i] }]));
  const out = new Map();
  if (!linked && Object.keys(remote).length) for (const [id, r] of Object.entries(remote)) out.set(id, { v: r.v, o: r.o });
  else for (const id of new Set([...loc.keys(), ...Object.keys(remote)])) {
    const l = loc.get(id), r = remote[id], s = synced[id];
    const lCh = l && (!s || l.v !== s.v || l.o !== s.o), rCh = r && (!s || r.v !== s.v || r.o !== s.o);
    if (l && r) out.set(id, !lCh ? r : !rCh ? l : (r.t || 0) > localT ? r : l);
    else if (l) { if (!s || lCh) out.set(id, l); } // nur lokal: neu (behalten) oder auf dem Server gelöscht (weg, außer lokal geändert)
    else if (r) { if (!s || rCh) out.set(id, r); } // nur auf dem Server: neu (übernehmen) oder lokal gelöscht (weg, außer dort geändert)
  }
  const put = [...out].filter(([id, x]) => !remote[id] || remote[id].v !== x.v || remote[id].o !== x.o).map(([id, x]) => ({ id, ...x }));
  const del = Object.keys(remote).filter(id => !out.has(id));
  const sorted = [...out].sort((a, b) => a[1].o - b[1].o);
  return { list: sorted.map(([, x]) => JSON.parse(x.v)), synced: Object.fromEntries(sorted.map(([id, x]) => [id, { v: x.v, o: x.o }])), put, del };
}

const readLocal = () => Object.fromEntries(KV_KEYS.map(k => { const v = localStorage.getItem(k); return [k, v == null ? null : { v, t: getStamp(k) }]; }).filter(([, x]) => x));
const readList = key => { try { const v = JSON.parse(localStorage.getItem(key)); if (Array.isArray(v)) { ensureIds(v, key === "tasks-v2" ? "t" : "e"); return v; } } catch {} return []; };
const readSynced = key => { try { return JSON.parse(localStorage.getItem("db-items") || "{}")[key] || {}; } catch { return {}; } };
const writeSynced = (key, m) => { try { const all = JSON.parse(localStorage.getItem("db-items") || "{}"); all[key] = m; localStorage.setItem("db-items", JSON.stringify(all)); } catch {} };

// ---------- Zustand für die Einstellungen ----------
// state: "off" (nicht verbunden) | "loading" | "in" (angemeldet, Abgleich läuft/fertig) | "error"
let state = "off", user = null, error = "", lastSync = 0;
const listeners = [], remoteListeners = [];
export const dbStatus = () => ({ state, email: user?.email || "", uid: user?.uid || "", error, lastSync, linked: !!localStorage.getItem("db-linked") });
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
  return fb;
}
const col = name => fb.F.collection(fb.db, "users", user.uid, name);
const allLocal = () => Object.fromEntries(SYNC_KEYS.map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v != null)); // für Sicherungen: alle Schlüssel als Text

// ---------- Abgleich ----------
// ready: erster Abgleich mit dem Server ist durch (kv und beide Eintragssammlungen); vorher bleiben lokale Änderungen lokal und gehen beim ersten Abgleich mit.
let ready = false, unsubs = [];
const timers = {};
const fail = e => set("error", e.code === "permission-denied" ? "Keine Berechtigung: Die Firestore-Regeln lassen dieses Konto nicht zu." : e.message);
function push(key, value, t) {
  return fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid, "kv", key), { v: value, t }).catch(fail);
}
async function writeItems(key, put, del) { // in Paketen (Firestore: höchstens 500 Schreibvorgänge je Paket)
  const ops = [...put.map(x => ["put", x]), ...del.map(id => ["del", id])], t = Date.now();
  for (let i = 0; i < ops.length; i += 400) {
    const b = fb.F.writeBatch(fb.db);
    ops.slice(i, i + 400).forEach(([op, x]) => op === "put" ? b.set(fb.F.doc(fb.db, "users", user.uid, ITEM_KEYS[key], x.id), { v: x.v, o: x.o, t }) : b.delete(fb.F.doc(fb.db, "users", user.uid, ITEM_KEYS[key], x)));
    await b.commit().catch(fail);
  }
}
function flushItems(key) { // lokale Änderungen an Tasks/Terminen: nur geänderte Einträge schreiben
  const synced = readSynced(key), m = mergeItems(readList(key), synced, synced, true, 0);
  if (!m.put.length && !m.del.length) return;
  writeSynced(key, m.synced);
  writeItems(key, m.put, m.del);
}
// lokale Änderung → nach kurzer Pause hochladen (Änderungen in schneller Folge werden zusammengefasst)
setSaveHook(key => {
  if (!ready) return;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => key in ITEM_KEYS ? flushItems(key) : push(key, localStorage.getItem(key), getStamp(key)), 700);
});
function apply(key, r) { // Wert vom Server lokal übernehmen
  try { localStorage.setItem(key, r.v); setStamp(key, r.t); return true; } catch { return false; }
}
function backup() { // lokale Daten als Datei sichern (nur auf Klick)
  const all = allLocal();
  if (!Object.keys(all).length) return;
  const data = JSON.stringify(all, null, 1);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([data], { type: "application/json" })), download: `hiutu-sicherung-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(a); a.click(); a.remove();
}
function stashLocal() { // letzte lokale Daten vor dem Überschreiben im Browser ablegen (wird nicht synchronisiert)
  try { localStorage.setItem("db-prelink-backup", JSON.stringify(allLocal())); } catch {}
}
export function exportBackup() { backup(); }

// Erster Abgleich der Einstellungen (kv). legacy: alte Gesamttexte von Tasks/Terminen für die einmalige Übernahme.
let legacy = {}, changedAtStart = false, linkedAtStart = false;
function firstKv(remote) {
  const local = readLocal(), plan = planSync(KV_KEYS, local, remote, linkedAtStart);
  if (!linkedAtStart && plan.some(([k, a]) => a === "pull" && local[k])) stashLocal();
  for (const [k, act] of plan) {
    if (act === "pull") changedAtStart = apply(k, remote[k]) || changedAtStart;
    else if (act === "push") push(k, local[k].v, local[k].t || Date.now());
  }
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
  const m = mergeItems(list, synced, remote, linkedAtStart, getStamp(key));
  if (JSON.stringify(m.list) !== JSON.stringify(readList(key))) { try { localStorage.setItem(key, JSON.stringify(m.list)); } catch {} changedAtStart = true; }
  writeSynced(key, m.synced);
  writeItems(key, m.put, m.del);
  if (old) { // alten Gesamttext als Sicherung umbenennen, damit er nach dem Leeren der Liste nicht wieder auflebt
    const b = fb.F.writeBatch(fb.db);
    b.set(fb.F.doc(fb.db, "users", user.uid, "kv", "legacy-" + key), { v: old.v, t: old.t });
    b.delete(fb.F.doc(fb.db, "users", user.uid, "kv", key));
    b.commit().catch(fail);
  }
}
function liveItems(key, changes) { // Änderungen von anderen Geräten einarbeiten
  const synced = readSynced(key), list = readList(key);
  const cur = mergeItems(list, synced, synced, true, 0); // lokale, noch nicht geschriebene Änderungen bleiben erhalten
  const m = new Map(Object.entries(cur.synced).map(([id, x]) => [id, x]));
  const base = { ...synced };
  let ch = false;
  changes.forEach(c => {
    const id = c.doc.id, x = c.doc.data();
    if (c.type === "removed") { if (base[id]) { delete base[id]; m.delete(id); ch = true; } return; }
    if (typeof x.v !== "string") return;
    if (base[id]?.v === x.v && base[id]?.o === x.o) return;
    base[id] = { v: x.v, o: x.o }; m.set(id, { v: x.v, o: x.o }); ch = true;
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
    s.docChanges().forEach(c => {
      if (c.type !== "added" || c.doc.metadata.hasPendingWrites) return;
      const a = { uid: c.doc.id, ...c.doc.data() };
      actionFns.forEach(f => f(a));
      fb.F.deleteDoc(c.doc.ref).catch(() => {});
    });
  }, fail));
}
function listen() {
  const pending = new Set(["kv", ...Object.keys(ITEM_KEYS)]);
  const done = name => { pending.delete(name); if (pending.size) return; listenActions(); ready = true; lastSync = Date.now(); try { localStorage.setItem("db-linked", user.uid); } catch {} set("in"); if (changedAtStart) remoteListeners.forEach(f => f(SYNC_KEYS)); };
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
      if (!KV_KEYS.includes(key) || typeof x.v !== "string" || (x.t || 0) <= getStamp(key)) return;
      if (apply(key, { v: x.v, t: x.t || 0 })) ch.push(key);
    });
    lastSync = Date.now(); emit();
    if (ch.length) remoteListeners.forEach(f => f(ch));
  }, fail));
}
function stopListening() { unsubs.forEach(u => u()); unsubs = []; ready = false; }
function syncNow() {
  stopListening();
  legacy = {}; changedAtStart = false; linkedAtStart = localStorage.getItem("db-linked") === user.uid;
  listen();
}

async function onUser(u) {
  user = u;
  if (!u) { stopListening(); return set("off"); }
  set("loading");
  try { syncNow(); } catch (e) { set("error", e.code === "permission-denied" ? "Keine Berechtigung: Die Firestore-Regeln lassen dieses Konto nicht zu." : e.message); }
}

let started = false;
async function connect() {
  if (started) return;
  started = true;
  try {
    await loadSdk();
    fb.A.onAuthStateChanged(fb.auth, onUser, e => set("error", e.message));
  } catch (e) { started = false; set("error", "Firebase nicht erreichbar: " + e.message); }
}

// Beim Start: war das Gerät schon verbunden, still wieder anmelden (die Sitzung bleibt im Browser erhalten)
export function initDb() { if (localStorage.getItem("db-linked")) { set("loading"); connect(); } }
export async function signIn() {
  set("loading");
  await connect();
  if (!fb) return;
  const prov = new fb.A.GoogleAuthProvider();
  if (NATIVE_AUTH) { // Android-Hülle: kein Popup; nativ mit Google anmelden, die Web-Sitzung (Firestore) übernimmt dasselbe Konto
    try {
      const r = await NATIVE_AUTH.signInWithGoogle();
      await fb.A.signInWithCredential(fb.auth, fb.A.GoogleAuthProvider.credential(r.credential?.idToken));
    } catch (e) { set(user ? "in" : "off", /cancel/i.test(e.message || "") ? "" : e.message); }
    return;
  }
  try { await fb.A.signInWithPopup(fb.auth, prov); }
  catch (e) {
    if ((e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") && fb.A.signInWithRedirect) { // Popups gesperrt (z. B. eingebettete Vorschau): im selben Fenster anmelden
      try { await fb.A.signInWithRedirect(fb.auth, prov); return; } catch (e2) { e = e2; }
    }
    set(user ? "in" : "off", e.code === "auth/popup-closed-by-user" ? "" : e.message); }
}
export async function signOutDb() { if (fb) await fb.A.signOut(fb.auth); await NATIVE_AUTH?.signOut().catch(() => {}); set("off"); } // db-linked bleibt: dasselbe Konto später wieder anmelden gleicht normal ab statt den Server zu bevorzugen
export function syncAgain() { if (user && fb) { set("loading"); syncNow(); } }
