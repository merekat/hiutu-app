<div align="center">

<img src="icons/icon.svg" width="112" alt="Hiutu icon">

# Hiutu: calendar and to-dos, seamlessly joined

**Events and to-dos in one place. Radically simple, mobile-first, with a week view that stays readable on a phone.**<br>
Templates, reminders, Teamup bookings and sync across devices. No ads, no tracking.

<a href="https://merekat.github.io/hiutu-app/"><img src="https://img.shields.io/badge/Open-Web_App-4471c4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open the web app"></a>

<img src="https://img.shields.io/badge/Web-no_build_step-4471c4?style=flat-square" alt="Web, no build step">
<img src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 8.0+">
<img src="https://img.shields.io/badge/JavaScript-ES_modules-f7df1e?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript ES modules">
<img src="https://img.shields.io/badge/Sync-Firebase-ffca28?style=flat-square&logo=firebase&logoColor=black" alt="Sync with Firebase">
<img src="https://img.shields.io/badge/License-All_rights_reserved-lightgrey?style=flat-square" alt="License: all rights reserved">

<br><br>

<img src="docs/hero.png" width="100%" alt="Three phone screens: agenda for today, week plan and task lists">

**Contents:** [Why Hiutu](#why-hiutu) · [Features](#features) · [Run locally](#run-locally) · [Teamup](#teamup) · [Android](#android) · [Tests](#tests) · [Structure](#structure) · [License](#license)

</div>

## At a glance

```text
Problem   Events sit in a calendar, to-dos in a separate app, and the week view on a phone is a crowded mess.
Hiutu     One app where events and to-dos work together, and a week view designed for a small screen.
Setup     Open the web app. Sign in with Google to sync, or install the Android app for reliable reminders.
```

## Why Hiutu

- **Calendar and to-dos, seamlessly joined.** A to-do is not a second-class item next to your events. Give it a time and it appears in your day; drag it into the week and it becomes part of the plan. Unfinished to-dos carry over instead of disappearing, and the agenda suggests free slots for them. Most calendar apps keep tasks in a side panel or a separate app. Hiutu treats both as one plan.
- **Radically simple.** The design leaves out everything that is not needed: no badges, counters or banners competing for attention, no settings you have to touch before it works. Each screen shows what matters right now and nothing else.
- **Mobile-first.** Every screen is designed for the phone first: one hand, short taps, gestures. The desktop layout is the larger version of it, not the other way round.
- **A week you can read.** Week views on a phone are usually cluttered and overcrowded: tiny boxes, cut-off titles, overlapping events. Hiutu shows each event by its icon and color when space is short. It shortens and hyphenates titles sensibly, stacks overlapping events and groups short ones. So a busy week stays readable at a glance.

The app is built for my own use. The code is public so you can read it. It is not open source (see License). The interface is in German.

## Features

- **Three views:** Agenda (today), Plan (the week, the start view) and Tasks, plus search and a month overview.
- **Events and tasks** with repeats, reminders, locations, links and icons.
- **Task lists** with suggestions for free time slots, overdue tasks that carry over, and an archive of completed tasks.
- **Teamup matching:** Bookings from your private Teamup calendar feed confirm your own planned sport events at the same time.
- **Customizable:** calendars with their own names and colors, templates, icon rules, several color schemes, and undo.
- **Sync across devices** with an account (email and password, or Google; Firebase Auth and Firestore). One account can hold several sign-in methods.
- **Android app:** a Capacitor shell for reliable reminders, including after a restart and in battery saver mode.

## Run locally

The app is plain HTML, CSS and ES modules with no build step. The modules load only over HTTP, not from `file://`. On Windows:

```powershell
powershell -File serve.ps1
```

Then open `http://localhost:8080/`. To use a different port, add `-Port 8131`.

## Teamup

1. In Teamup, open Registrations › Calendar export and copy the private calendar address.
2. In the app, paste it under Einstellungen › Automatismen › Teamup-Kalenderadresse. The schedule address of your studio goes in the field below it, for links to each class.

The calendar address is a secret. It stays on the device and must never be committed to the repository.

## Android

```powershell
npm install
npm run sync
cd android
./gradlew installDebug
```

`npm run sync` copies the web app into the shell. The signing key stays outside the repository.

## Tests

```powershell
powershell -File test\run.ps1
```

The script checks the imports and CSS variables, runs the logic tests and clicks through the interface once in headless Edge or Chrome. The same self-test runs in the browser at `index.html?test`.

## Structure

The source code is in `js/*.js` as ES modules. The import map in `index.html` wires them together. The base modules are `store` (settings), `cals` (calendars), `icons`, `templates`, `teamup` and `core` (data, dates and repeats). The interface modules build on them.

## License

Copyright © 2026 merekat. All rights reserved. You may read the code. You may not copy, modify or distribute it without permission. See [LICENSE](LICENSE).
