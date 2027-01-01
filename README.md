<div align="center">

<img src="icons/icon.svg" width="112" alt="Hiutu icon">

# Hiutu: calendar and to-dos, seamlessly joined

**Events and to-dos in one place. Radically simple, mobile-first, with a week view that stays readable on a phone.**<br>
Voice input, reminders, home screen widgets, calendar subscriptions and sync across devices. No ads, no tracking.

<a href="https://merekat.github.io/hiutu-app/"><img src="https://img.shields.io/badge/Open-Web_App-4471c4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open the web app"></a>

<img src="https://img.shields.io/badge/Web-no_build_step-4471c4?style=flat-square" alt="Web, no build step">
<img src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 8.0+">
<img src="https://img.shields.io/badge/JavaScript-ES_modules-f7df1e?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript ES modules">
<img src="https://img.shields.io/badge/Sync-Firebase-ffca28?style=flat-square&logo=firebase&logoColor=black" alt="Sync with Firebase">
<img src="https://img.shields.io/badge/License-All_rights_reserved-lightgrey?style=flat-square" alt="License: all rights reserved">

<br><br>

<img src="docs/hero.png" width="100%" alt="Three phone screens: agenda for today, week plan and task lists">

**Contents:** [Why Hiutu](#why-hiutu) · [Features](#features) · [Run locally](#run-locally) · [Connected apps](#connected-apps) · [Android](#android) · [Tests](#tests) · [Structure](#structure) · [License](#license)

</div>

## At a glance

```text
Problem   Events sit in a calendar, to-dos in a separate app, and the week view on a phone is a crowded mess.
Hiutu     One app where events and to-dos work together, and a week view designed for a small screen.
Setup     Open the web app and create an account (email or Google). Build the Android app for reminders and widgets.
```

## Why Hiutu

- **Calendar and to-dos, seamlessly joined.** A to-do is not a second-class item next to your events. Give it a time and it appears in your day; drag it into the week and it becomes part of the plan. Unfinished to-dos carry over instead of disappearing, and the agenda suggests free slots for them. Most calendar apps keep tasks in a side panel or a separate app. Hiutu treats both as one plan.
- **Radically simple.** The design leaves out everything that is not needed: no banners or promotions competing for attention, no settings you have to touch before it works. Each screen shows what matters right now and nothing else.
- **Mobile-first.** Every screen is designed for the phone first: one hand, short taps, gestures. On a wide desktop screen, the same three views sit side by side.
- **A week you can read.** Week views on a phone are usually cluttered and overcrowded: tiny boxes, cut-off titles, overlapping events. Hiutu shows each event by its icon and color when space is short. It shortens and hyphenates titles sensibly, stacks overlapping events and groups short ones. So a busy week stays readable at a glance.

The app is built for my own use. The code is public so you can read it. It is not open source (see License). The interface is available in German, English and Hebrew (right to left).

## Features

**Planning**

- **Three views:** Agenda (today), Plan (the week) and Tasks. Swipe up in the Plan to see the whole month. You choose which view opens first.
- **Desktop layout:** from 1280 px width with a mouse or trackpad, all three views are shown next to each other, with keyboard shortcuts.
- **Events and tasks** with repeats, reminders, notes, subtasks, locations, links and icons. Events can run past midnight or over several days.
- **Task lists** with suggestions for free time slots, overdue tasks that carry over, and an archive of completed tasks.
- **Drag and drop** to move events, schedule tasks, or turn a task into a subtask of another one. Undo brings changes back.
- **Search** across events and tasks.

**Input**

- **Voice input:** hold the plus button and speak. Hiutu turns the sentence into title, date, time, place and more, and you check it before saving. The parsing uses fixed rules, not an AI model. Speech recognition comes from Android or the browser.
- **People (Android):** type `@` in a title to link a contact. Only the detail that fits the title is stored, for example the phone number for a call.
- **Templates and icon rules** for events you enter often.

**Data**

- **Sync across devices** with an account (email and password, or Google), using Firebase Auth and Firestore. Once open, the app keeps working without a connection; only the Android app can also be started offline. Automatic backups are kept in the cloud.
- **Import** from iCalendar, CSV, JSON and ZIP files, with a preview. **Export** events as `.ics`, tasks as `.csv`, or everything as `.json`.
- **Customizable:** calendars with their own names and colors, and three color schemes.

**Android app**

- **Reliable reminders**, including after a restart and in battery saver mode, with buttons such as "Done" that work without opening the app.
- **Morning overview and evening review** as optional notifications.
- **Widgets:** Agenda, Tasks, and two single buttons for plus and microphone.
- **Background sync**, about every 15 minutes. Android may run it less often while the phone is idle.

## Run locally

The app is plain HTML, CSS and ES modules with no build step. The modules load only over HTTP, not from `file://`. On Windows:

```powershell
powershell -File serve.ps1
```

Then open `http://localhost:8080/?offen`. The `?offen` parameter skips the sign-in window and works only on localhost.

| Option | Effect |
| --- | --- |
| `-Port 8131` | Uses a different port. |
| `-Live` | Reloads open tabs when `http://localhost:8080/__reload` is requested. |

To force a language, add `?lang=de`, `?lang=en` or `?lang=he` to the address.

## Connected apps

All connections are optional. Set them up under Settings › Connected apps.

**Calendar subscriptions.** Paste an iCal address from Google, Outlook, Apple or another provider. Subscribed calendars are read-only. Google, Microsoft and Apple do not let web pages fetch these addresses, so the Android app fetches them and syncs the events to your other devices.

**Teamup** (class bookings at a gym or studio)

1. In Teamup, open Registrations › Calendar export and copy the private calendar address.
2. In Hiutu, open Settings › Connected apps › Teamup and paste it as the Teamup calendar address. Enter the schedule address of your studio in the field below it.

Your bookings then confirm your own planned events at the same time. Hiutu also shows free spots, tracks the quota of your membership and, on Android, notifies you when registration opens. Booking a class directly from Hiutu is a beta feature on Android and off by default. It uses an unofficial interface and can stop working at any time.

**Beyond the Whiteboard.** Shows the workout of the day and the ranking of your box in the event details. If you sign in to Beyond the Whiteboard in the Android app, Hiutu also shows the ranking from the last time you did the same workout, and your earlier result next to today's.

Calendar addresses are secrets: anyone who has one can read that calendar. They are saved with your settings, so they sync through your account and are part of the `.json` export. Never commit them to the repository.

## Android

The Android app is a [Capacitor](https://capacitorjs.com/) shell around the web app, with native Java code for alarms, widgets, speech and background sync. It needs Android 8.0 or later. There is no ready-made download yet, so you build it yourself:

```powershell
npm install
npm run sync
cd android
.\gradlew.bat installDebug
```

`npm run sync` copies the web app into the shell and generates the notification icons. Run it again after every change to the web app.

Google sign-in needs `android/app/google-services.json` from the Firebase project. This file and the signing keys are not in the repository.

## Tests

```powershell
powershell -File test\run.ps1
```

The script checks the imports and CSS variables, runs the logic tests and clicks through the interface in headless Edge or Chrome. The same self-test runs in the browser at `index.html?test`.

## Structure

| Path | Content |
| --- | --- |
| `index.html` | Entry page with the import map that connects the modules |
| `js/` | Source code as ES modules, started by `start.js` |
| `style.css`, `design.css`, `desktop.css` | Layout, color schemes, desktop layout |
| `android/` | Android shell and native code |
| `test/` | Test scripts |
| `tools/` | Build scripts for the icons and the Android web bundle |

The modules are layered. Data modules never import interface modules:

- **Base:** `store` (settings), `cals` (calendars), `icons`, `templates`, `core` (data, dates and repeats)
- **Connections:** `services`, `teamup`, `quota`, `tubook`, `btwb`, `ical`, `abo` (subscriptions)
- **Data in and out:** `db` (Firestore), `transfer` (import and export), `voice` (sentence parsing), `contacts`
- **Interface:** `shell`, `agenda`, `views`, `planmonth`, `tasks`, `sheet`, `detail`, `settings`, `desktop` and others

Texts are written in German in the code and translated through `i18n`. The dictionaries are `js/en-*.js` and `js/he.js`.

## License

Copyright © 2026 merekat. All rights reserved. You may read the code. You may not copy, modify or distribute it without permission. See [LICENSE](LICENSE).
