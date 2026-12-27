// Subtasks im Fenster „Aufgabe bearbeiten“: je Subtask ein Feld mit Griff zum Sortieren und Knopf zum Löschen
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { esc } from "core";
import { T } from "i18n";
import { splitPaste } from "subtasks";
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const GRIP = `<svg viewBox="0 0 24 24" aria-hidden="true">${[6, 12, 18].map(y => `<circle cx="9" cy="${y}" r="1.8"/><circle cx="15" cy="${y}" r="1.8"/>`).join("")}</svg>`;
const rowHTML = r => `<div class="ed-r${r.done ? " is-done" : ""}"><button type="button" class="ed-g" aria-label="${T("Subtask verschieben (Pfeiltasten)")}">${GRIP}</button><input value="${esc(r.raw)}" placeholder="${T("Subtask")}" aria-label="${T("Subtask")}" enterkeyhint="enter" autocomplete="off"><button type="button" class="ed-x" aria-label="${T("Subtask löschen")}">${svg("M7 7l10 10M17 7L7 17")}</button></div>`;
export const subEditHTML = rows => `<div class="ed-box" role="group" aria-label="${T("Subtasks")}">${rows.map(rowHTML).join("")}<button type="button" class="ed-add">${svg("M12 5v14M5 12h14")}${T("Subtask")}</button></div>`;
const readRows = box => [...box.querySelectorAll(".ed-r")].map(r => ({ raw: r.querySelector("input").value, done: r.classList.contains("is-done") }));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// root = Fenster, changed(rows) nach jeder Änderung
export function initSubEdit(root, changed) {
  const tell = box => changed(readRows(box));
  const add = (box, after, texts = [""]) => {
    const tmp = document.createElement("div"); tmp.innerHTML = texts.map(raw => rowHTML({ raw })).join("");
    const els = [...tmp.children];
    if (after) after.after(...els); else box.querySelector(".ed-add").before(...els);
    tell(box); els.at(-1).querySelector("input").focus();
  };
  // Gelöscht: die Zeile zählt sofort nicht mehr (ed-out statt ed-r), blendet aus und klappt zu; das Fenster schrumpft dabei mit
  const drop = r => {
    const box = r.closest(".ed-box"), all = [...box.querySelectorAll(".ed-r")], i = all.indexOf(r), n = all[i - 1] || all[i + 1], typing = r.contains(document.activeElement) && document.activeElement.matches("input"), h = getComputedStyle(r).height;
    r.classList.replace("ed-r", "ed-out"); tell(box);
    if (typing) n?.querySelector("input")?.focus();
    r.inert = true;
    if (calm() || !r.isConnected) return r.remove();
    r.animate([{ height: h, opacity: 1 }, { height: h, opacity: 0, offset: .35 }, { height: "0px", borderBottomWidth: "0px", opacity: 0 }], { duration: 300, easing: "ease-in-out", fill: "forwards" }).onfinish = () => r.remove();
    setTimeout(() => r.remove(), 600); // Absicherung, falls die Animation nicht zu Ende läuft (z. B. Tab im Hintergrund)
  };
  root.addEventListener("input", e => { const box = e.target.closest(".ed-box"); if (box) tell(box); });
  root.addEventListener("click", e => {
    const x = e.target.closest(".ed-x"), a = e.target.closest(".ed-add");
    if (x) drop(x.closest(".ed-r")); else if (a) add(a.closest(".ed-box"));
  });
  root.addEventListener("keydown", e => { // vor dem Fenster selbst: dort speichert Enter
    const r = e.target.closest?.(".ed-r"); if (!r || e.isComposing || e.ctrlKey || e.metaKey) return;
    if (e.target.matches("input")) {
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (e.target.value.trim()) add(r.closest(".ed-box"), r); }
      else if (e.key === "Backspace" && !e.target.value) { e.preventDefault(); drop(r); }
    } else if (e.target.matches(".ed-g") && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault(); e.stopPropagation();
      const up = e.key === "ArrowUp", n = up ? r.previousElementSibling : r.nextElementSibling;
      if (n?.matches(".ed-r")) { if (up) n.before(r); else n.after(r); e.target.focus(); tell(r.closest(".ed-box")); }
    }
  }, true);
  root.addEventListener("paste", e => { // mehrere Zeilen einfügen: je Zeile ein Subtask
    const r = e.target.closest(".ed-r"), ls = r ? splitPaste(e.clipboardData?.getData("text") || "") : [];
    if (ls.length < 2) return;
    e.preventDefault();
    const inp = r.querySelector("input");
    if (!inp.value.trim()) inp.value = ls.shift();
    add(r.closest(".ed-box"), r, ls);
  });
  root.addEventListener("pointerdown", e => { // Griff ziehen: Nachbarn rücken, sobald die Zeile ihre Mitte überschreitet
    const g = e.target.closest(".ed-g"); if (!g || e.button) return;
    e.preventDefault();
    const r = g.closest(".ed-r"), box = r.closest(".ed-box"), id = e.pointerId, z = r.getBoundingClientRect().height / parseFloat(getComputedStyle(r).height) || 1; // z: Vergrößerung der Fenster am Handy
    let y0 = e.clientY; r.classList.add("is-drag");
    const move = ev => {
      if (ev.pointerId !== id) return;
      for (const [n, dir] of [[r.previousElementSibling, -1], [r.nextElementSibling, 1]]) {
        const h = n?.matches(".ed-r") ? n.getBoundingClientRect().height : 0;
        if (!h || (ev.clientY - y0) * dir <= h / 2) continue;
        if (dir < 0) n.before(r); else n.after(r);
        y0 += dir * h;
        if (!calm()) n.animate([{ transform: `translateY(${dir * h / z}px)` }, { transform: "none" }], { duration: 160, easing: "ease-out" });
        break;
      }
      r.style.transform = `translateY(${(ev.clientY - y0) / z}px)`;
    };
    const end = ev => { if (ev.pointerId !== id) return; r.classList.remove("is-drag"); r.style.transform = ""; removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); if (box.isConnected) tell(box); };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  });
}
