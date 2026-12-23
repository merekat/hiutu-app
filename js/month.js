// Monatsansicht
// ES-Modul: was andere Dateien brauchen, steht als export; was diese Datei von anderen braucht, als import (Auflösung über die Import-Map in index.html).
import { addDays, fmtDay, isWeekend, layerClosed, layerOpen, mondayOf, sameDay, startOfDay } from "core";
import { shownMonday } from "dnd";
import { $view } from "dom";
import { show } from "shell";
import { dirX, hebTag, LOCALE, T } from "i18n";
import { setWeekOffset, weekOffset } from "views";
// ---------- Monatsansicht (öffnet über den Pfeil unter dem Donnerstag) ----------
const $month = document.createElement("section");
$month.className = "month";
$month.hidden = true;
document.body.appendChild($month);
export let monthOpen = false, monthFirst = null; // monthFirst = 1. Tag des angezeigten Monats

const MONTH_CHIPS = 6; // Monate links und rechts vom gezeigten in der Monatsleiste

function monthsHTML(first) {
  return Array.from({ length: MONTH_CHIPS * 2 + 1 }, (_, i) => {
    const d = i - MONTH_CHIPS, m = new Date(first.getFullYear(), first.getMonth() + d, 1);
    return d === 0
      ? `<button class="m-chip is-on" data-m="0">${m.toLocaleDateString(LOCALE, { month: "long" })}<small>${m.getFullYear()}</small></button>`
      : `<button class="m-chip" data-m="${d}">${m.toLocaleDateString(LOCALE, { month: "short" }).replace(".", "")}${m.getMonth() === 0 ? `<small>${m.getFullYear()}</small>` : ""}</button>`;
  }).join("");
}

function monthHTML(first, now) {
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0), today = startOfDay(now);
  const shownMonday = addDays(mondayOf(now), weekOffset * 7);
  const weekdays = Array.from({ length: 7 }, (_, i) => `<span>${fmtDay(addDays(shownMonday, i))}</span>`).join("");
  let rows = "";
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      const cls = ["m-day", isWeekend(d) ? "is-weekend" : "", d.getMonth() !== first.getMonth() ? "is-other" : "", sameDay(d, now) ? "is-today" : d < today ? "is-past" : ""].join(" ");
      return `<button class="${cls}" data-t="${startOfDay(d).getTime()}"${d.getMonth() !== first.getMonth() ? ' tabindex="-1"' : ""}><span class="m-num">${d.getDate()}${hebTag(d)}</span></button>`;
    }).join("");
    rows += `<div class="m-week${sameDay(mon, shownMonday) ? " is-shown" : ""}">${days}</div>`;
  }
  return `<div class="m-months" role="tablist" aria-label="${T("Monat")}">${monthsHTML(first)}</div>
    <div class="m-wd">${weekdays}</div>
    <div class="m-grid">${rows}</div>
    <button class="m-close" aria-label="${T("Monatsansicht schließen")}"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button>`;
}

// gewählten Monat in der Leiste mittig rücken; from = alte Scrollposition, damit die Leiste sanft weiterläuft
function centerChip(from = null) {
  const bar = $month.querySelector(".m-months"), on = bar.querySelector(".is-on");
  const x = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  if (from == null || matchMedia("(prefers-reduced-motion: reduce)").matches) { bar.scrollLeft = x; return; }
  bar.scrollLeft = from;
  bar.scrollTo({ left: x, behavior: "smooth" });
}

function renderMonth() { $month.innerHTML = monthHTML(monthFirst, new Date()); }

function openMonth() {
  if (monthOpen) return;
  const thursday = addDays(mondayOf(new Date()), weekOffset * 7 + 3);
  monthFirst = new Date(thursday.getFullYear(), thursday.getMonth(), 1);
  renderMonth();
  const top = document.querySelector(".top").getBoundingClientRect().bottom;
  const bar = document.querySelector(".bar").getBoundingClientRect().top;
  $month.style.top = top + "px";
  $month.style.bottom = Math.max(0, innerHeight - bar + 6) + "px";
  $month.hidden = false;
  centerChip();
  monthOpen = true;
  layerOpen("month", () => closeMonth());
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $month.animate(
      [{ opacity: 0, transform: "translateY(-18px)" }, { opacity: 1, transform: "none" }],
      { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" }
    );
  }
}

export function closeMonth(instant = false) {
  if (!monthOpen) return;
  monthOpen = false;
  layerClosed("month");
  if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) { $month.hidden = true; return; }
  // Zufahren: erst gleitet der Inhalt der Monatsansicht nach oben weg (ihre Fläche deckt den Plan weiter ab), dann blendet der Plan darunter ein
  const outs = [...$month.children].map(el => el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-18px)" }], { duration: 220, easing: "ease-in", fill: "forwards" }));
  if (!outs.length) { $month.hidden = true; return; }
  outs[0].onfinish = () => {
    outs.forEach(a => a.cancel());
    if (monthOpen) return;
    $month.hidden = true;
    $view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  };
}

export function shiftMonth(d) {
  if (!monthOpen) return;
  if (!d) return;
  monthFirst = new Date(monthFirst.getFullYear(), monthFirst.getMonth() + d, 1);
  const bar = $month.querySelector(".m-months"), chip = bar.querySelector(`[data-m="${d}"]`);
  // alte Position so umrechnen, dass der angetippte Monat dort steht, wo er war
  const rel = chip ? chip.offsetLeft - bar.scrollLeft : 0;
  renderMonth();
  if (chip) { const on = $month.querySelector(".m-months .is-on"); centerChip(on.offsetLeft - rel); } else centerChip();
  $month.querySelector(".m-grid").animate(
    [{ opacity: 0, transform: `translateX(${d * 24 * dirX}px)` }, { opacity: 1, transform: "none" }],
    { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" }
  );
}

// Monat in der Leiste oder Tag antippen: zu diesem Monat bzw. dieser Woche springen
$month.addEventListener("click", e => {
  const nav = e.target.closest(".m-chip");
  if (nav) return shiftMonth(Number(nav.dataset.m));
  if (e.target === $month) return closeMonth(); // freie Fläche unter dem Monat
  if (e.target.closest(".m-close")) {
    if (!suppressClick) closeMonth();
    return;
  }
  const day = e.target.closest(".m-day");
  if (!day) return;
  const target = new Date(Number(day.dataset.t));
  setWeekOffset(Math.round((mondayOf(target) - mondayOf(new Date())) / (7 * 864e5)));
  closeMonth(true);
  show("week", 1);
});

// Pfeil: antippen oder nach unten ziehen öffnet, im Monat nach oben ziehen schließt
let dragY = null, suppressClick = false;
document.addEventListener("pointerdown", e => {
  dragY = e.target.closest(".month-handle, .m-close") ? e.clientY : null;
});
document.addEventListener("pointerup", e => {
  if (dragY == null) return;
  const dy = e.clientY - dragY;
  dragY = null;
  if (dy > 24 && e.target.closest) { suppressClick = true; openMonth(); setTimeout(() => (suppressClick = false), 0); }
  else if (dy < -24 && monthOpen) { suppressClick = true; closeMonth(); setTimeout(() => (suppressClick = false), 0); }
});
document.addEventListener("click", e => {
  if (suppressClick) return;
  if (e.target.closest(".month-handle")) openMonth();
});
document.addEventListener("keydown", e => {
  if (!monthOpen) return;
  if (e.key === "Escape") closeMonth();
  else if (e.key === "ArrowRight") shiftMonth(1);
  else if (e.key === "ArrowLeft") shiftMonth(-1);
});
