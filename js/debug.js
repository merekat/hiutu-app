// Fehlersuche am Handy: mit ?debug in der Adresse zeigt ein kleines Fenster die letzten Touch- und Zeigerereignisse, Abbrüche und Fehler
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
// Ohne ?debug passiert nichts. Wird nur von start.js geladen und von keinem Modul importiert.
if (/[?&]debug\b/.test(location.search)) {
  const box = Object.assign(document.createElement("pre"), { id: "debug-log" });
  Object.assign(box.style, { position: "fixed", left: "0", right: "0", bottom: "0", maxHeight: "34vh", margin: "0", padding: "6px 8px", overflow: "auto", zIndex: "9999", pointerEvents: "none", font: "10px/1.35 monospace", color: "#0f0", background: "rgba(0,0,0,.78)", whiteSpace: "pre-wrap" });
  document.body.appendChild(box);
  const t0 = performance.now(), lines = [];
  const log = s => { lines.push(`${String(Math.round(performance.now() - t0)).padStart(6)} ${s}`); if (lines.length > 40) lines.shift(); box.textContent = lines.join("\n"); box.scrollTop = box.scrollHeight; };
  let moves = 0;
  ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "auxclick", "touchstart", "touchend", "touchcancel", "contextmenu", "dragstart", "selectstart", "visibilitychange", "scroll"].forEach(n => document.addEventListener(n, e => {
    moves = 0;
    log(`${n}${e.pointerType ? " " + e.pointerType : ""}${e.target?.closest ? " @" + (e.target.closest("[class]")?.className || e.target.tagName || "").toString().split(" ")[0] : ""}${n === "pointercancel" ? "  <-- Abbruch" : ""}`);
  }, true));
  let lastBtn = 0;
  document.addEventListener("pointermove", e => { if (e.buttons !== lastBtn) { lastBtn = e.buttons; log(`pointermove buttons=${e.buttons}`); } if (++moves === 1) log("pointermove …"); }, true); // Tastenwechsel mitten im Ziehen (z. B. Rechtsklick) sichtbar machen
  document.addEventListener("touchmove", e => { if (moves <= 1) log(`touchmove cancelable=${e.cancelable}`); }, { capture: true, passive: true });
  addEventListener("error", e => log("FEHLER " + e.message + " @" + (e.filename || "").split("/").pop() + ":" + e.lineno));
  addEventListener("unhandledrejection", e => log("Promise-Fehler " + (e.reason?.message || e.reason)));
  addEventListener("resize", () => log(`resize ${innerWidth}x${innerHeight}`));
  log("Debug an: " + navigator.userAgent.replace(/^Mozilla\/5.0 /, "").slice(0, 70));
}
