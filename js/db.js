// Datenbank (Firebase Firestore): Anmeldung mit Google und Abgleich der gespeicherten Werte (SYNC_KEYS in store.js).
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Aufbau: Jeder Schlüssel ist ein Dokument users/{uid}/kv/{schlüssel} = { v: "<JSON-Text>", t: <ms der letzten Änderung> }. localStorage bleibt der Zwischenspeicher, Firestore die Quelle.
// Je Schlüssel gewinnt die neuere Änderung (t). Beim ersten Verbinden eines Geräts gewinnt der Server (vorher legt die App still eine Sicherung der lokalen Daten im Browser ab; Download manuell in den Einstellungen).
// Das Firebase-SDK wird erst nachgeladen, wenn das Gerät schon verbunden war oder man sich anmeldet (Selbsttest und Erststart brauchen kein Netz).
import { getStamp, SYNC_KEYS, setSaveHook, setStamp } from "store";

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

const readLocal = () => Object.fromEntries(SYNC_KEYS.map(k => { const v = localStorage.getItem(k); return [k, v == null ? null : { v, t: getStamp(k) }]; }).filter(([, x]) => x));

// ---------- Zustand für die Einstellungen ----------
// state: "off" (nicht verbunden) | "loading" | "in" (angemeldet, Abgleich läuft/fertig) | "error"
let state = "off", user = null, error = "", lastSync = 0;
const listeners = [], remoteListeners = [];
export const dbStatus = () => ({ state, email: user?.email || "", uid: user?.uid || "", error, lastSync, linked: !!localStorage.getItem("db-linked") });
export const onDb = fn => { listeners.push(fn); };
export const onRemote = fn => { remoteListeners.push(fn); }; // wird gerufen, wenn der Server lokale Werte geändert hat (start.js lädt dann neu)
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
const col = () => fb.F.collection(fb.db, "users", user.uid, "kv");

// ---------- Abgleich ----------
let ready = false, unsub = null;
const timers = {};
function push(key, value, t) {
  return fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid, "kv", key), { v: value, t }).catch(e => set("error", e.message));
}
// lokale Änderung → nach kurzer Pause hochladen (Änderungen in schneller Folge werden zusammengefasst)
setSaveHook((key, value) => {
  if (!ready) return;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => push(key, value, getStamp(key)), 700);
});
function apply(key, r) { // Wert vom Server lokal übernehmen
  try { localStorage.setItem(key, r.v); setStamp(key, r.t); return true; } catch { return false; }
}
function backup() { // vor dem ersten Übernehmen: lokale Daten als Datei sichern
  const all = readLocal();
  if (!Object.keys(all).length) return;
  const data = JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, x]) => [k, x.v])), null, 1);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([data], { type: "application/json" })), download: `hiutu-sicherung-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(a); a.click(); a.remove();
}
function stashLocal(all) { // letzte lokale Daten vor dem Überschreiben im Browser ablegen (wird nicht synchronisiert)
  try { localStorage.setItem("db-prelink-backup", JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, x]) => [k, x.v])))); } catch {}
}
export function exportBackup() { backup(); }
async function syncNow() {
  const snap = await fb.F.getDocs(col());
  const remote = {};
  snap.forEach(d => { const x = d.data(); if (typeof x.v === "string") remote[d.id] = { v: x.v, t: x.t || 0 }; });
  const linked = localStorage.getItem("db-linked") === user.uid;
  const local = readLocal(), plan = planSync(SYNC_KEYS, local, remote, linked);
  if (!linked && plan.some(([k, a]) => a === "pull" && local[k])) stashLocal(local); // eigene lokale Daten würden überschrieben: still im Browser sichern (kein Download)
  let changed = false;
  for (const [k, act] of plan) {
    if (act === "pull") changed = apply(k, remote[k]) || changed;
    else if (act === "push") await push(k, local[k].v, local[k].t || Date.now());
  }
  try { localStorage.setItem("db-linked", user.uid); } catch {}
  ready = true; lastSync = Date.now();
  if (!unsub) unsub = fb.F.onSnapshot(col(), s => { // Änderungen von anderen Geräten
    let ch = false;
    s.docChanges().forEach(c => {
      if (c.type === "removed" || c.doc.metadata.hasPendingWrites) return;
      const x = c.doc.data(), key = c.doc.id;
      if (!SYNC_KEYS.includes(key) || typeof x.v !== "string" || (x.t || 0) <= getStamp(key)) return;
      ch = apply(key, { v: x.v, t: x.t || 0 }) || ch;
    });
    lastSync = Date.now(); emit();
    if (ch) remoteListeners.forEach(f => f());
  }, e => set("error", e.message));
  set("in");
  if (changed) remoteListeners.forEach(f => f());
}

async function onUser(u) {
  user = u;
  if (!u) { ready = false; if (unsub) { unsub(); unsub = null; } return set("off"); }
  set("loading");
  try { await syncNow(); } catch (e) { set("error", e.code === "permission-denied" ? "Keine Berechtigung: Die Firestore-Regeln lassen dieses Konto nicht zu." : e.message); }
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
  try { await fb.A.signInWithPopup(fb.auth, prov); }
  catch (e) {
    if ((e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") && fb.A.signInWithRedirect) { // Popups gesperrt (z. B. eingebettete Vorschau): im selben Fenster anmelden
      try { await fb.A.signInWithRedirect(fb.auth, prov); return; } catch (e2) { e = e2; }
    }
    set(user ? "in" : "off", e.code === "auth/popup-closed-by-user" ? "" : e.message); }
}
export async function signOutDb() { if (fb) await fb.A.signOut(fb.auth); set("off"); } // db-linked bleibt: dasselbe Konto später wieder anmelden gleicht normal ab statt den Server zu bevorzugen
export async function syncAgain() { if (user && fb) { set("loading"); try { await syncNow(); } catch (e) { set("error", e.message); } } }
