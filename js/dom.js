// Die festen Elemente der Seite (aus index.html). Eigene Datei ohne Abhängigkeiten: Dateien, die beim Laden schon auf $view u. a. zugreifen, brauchen so keine Rücksicht auf die Lade-Reihenfolge.
export const $view = document.getElementById("view");
export const $range = document.getElementById("range");
export const $toggle = document.querySelector(".toggle");
export const tabs = [...document.querySelectorAll(".toggle button")];
export const $bar = document.querySelector(".bar");
export const desk = () => document.documentElement.classList.contains("is-desk"); // Desktop-Ansicht: alle drei Seiten nebeneinander (desktop.js)
