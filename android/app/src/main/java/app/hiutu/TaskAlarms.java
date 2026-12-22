package app.hiutu;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

// Alarme für Tasks mit Uhrzeit, mit den Knöpfen „Erledigt“ und „Verschieben“ (wirken ohne die App zu öffnen, TaskActionReceiver).
// Die App übergibt die Liste (TaskAlarmsPlugin.schedule); sie liegt in den SharedPreferences, damit Alarm, Knopf und Neustart (BootReceiver) sie ohne App finden.
// Eintrag: { id, at, title, body, color, task, occ, move }; Tagesüberblick/Abendrückblick zusätzlich { kind: "day" | "eve", lines: [...] } (showDigest)
final class TaskAlarms {
    static final String PREFS = "hiutu-task-alarms", KEY_ITEMS = "items", KEY_QUEUE = "queue", KEY_SHOWN = "shown", CHANNEL = "aufgaben";
    static final long MISSED_MS = 3600000L; // nach einem Neustart oder Neuplanen: verpasste Meldungen der letzten Stunde nachholen
    static final String EXTRA_ID = "id", EXTRA_ACT = "act";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static JSONArray items(Context c) {
        try { return new JSONArray(prefs(c).getString(KEY_ITEMS, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static JSONObject find(Context c, int id) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null && o.optInt("id") == id) return o; }
        return null;
    }

    // Neue Liste: alte Alarme weg, neue setzen. Schon gezeigte (bis 2 Tage alt) bleiben gespeichert, ohne Alarm:
    // die App plant nur Künftiges, ihre Benachrichtigung kann aber noch offen sein, und deren Knöpfe brauchen den Eintrag
    static void replace(Context c, JSONArray next) {
        JSONArray old = items(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        long now = System.currentTimeMillis();
        java.util.Set<Integer> ids = new java.util.HashSet<>();
        for (int i = 0; i < next.length(); i++) { JSONObject o = next.optJSONObject(i); if (o != null) ids.add(o.optInt("id")); }
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o == null) continue;
            am.cancel(alarmIntent(c, o.optInt("id")));
            long at = o.optLong("at");
            if (at <= now && at > now - 2 * 86400000L && !ids.contains(o.optInt("id"))) next.put(o);
        }
        prefs(c).edit().putString(KEY_ITEMS, next.toString()).apply();
        showMissed(c); // fällig, aber noch nicht gezeigt (die App plante genau zwischen Termin und Zustellung neu, die ihren Alarm eben gelöscht hat)
        scheduleAll(c);
    }

    static void scheduleAll(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        JSONArray a = items(c);
        long now = System.currentTimeMillis();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || o.optLong("at") <= now) continue;
            PendingIntent pi = alarmIntent(c, o.optInt("id"));
            try {
                // canScheduleExactAlarms gibt es erst ab Android 12 (API 31); davor sind exakte Alarme ohne Erlaubnis erlaubt
                if (android.os.Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, o.optLong("at"), pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, o.optLong("at"), pi);
            } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, o.optLong("at"), pi); }
        }
    }

    static PendingIntent alarmIntent(Context c, int id) {
        Intent i = new Intent(c, TaskAlarmReceiver.class).putExtra(EXTRA_ID, id);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent actionIntent(Context c, int id, String act) {
        Intent i = new Intent(c, TaskActionReceiver.class).setAction("app.hiutu.TASK_" + act).putExtra(EXTRA_ID, id).putExtra(EXTRA_ACT, act);
        return PendingIntent.getBroadcast(c, id * 2 + (act.equals("done") ? 0 : 1), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Nach dem Neustart (BootReceiver): verpasste Meldungen der letzten Stunde zeigen, danach alle künftigen Alarme setzen
    static void afterBoot(Context c) {
        showMissed(c);
        scheduleAll(c);
    }

    // Fällige Meldungen der letzten Stunde, die noch nicht gezeigt wurden
    static void showMissed(Context c) {
        long now = System.currentTimeMillis();
        JSONArray a = items(c);
        java.util.Set<String> shown = prefs(c).getStringSet(KEY_SHOWN, new java.util.HashSet<>());
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && o.optLong("at") <= now && o.optLong("at") > now - MISSED_MS && !shown.contains(String.valueOf(o.optInt("id")))) show(c, o);
        }
    }

    static void show(Context c, JSONObject o) {
        java.util.Set<String> shown = new java.util.HashSet<>(prefs(c).getStringSet(KEY_SHOWN, new java.util.HashSet<>()));
        shown.add(String.valueOf(o.optInt("id")));
        if (shown.size() > 200) { // nur für „schon gezeigt?“ (showMissed): behalten, was noch gespeichert ist (gezeigte bis 2 Tage), sonst käme eine eben gezeigte doppelt
            java.util.Set<String> keep = new java.util.HashSet<>();
            JSONArray a = items(c);
            for (int i = 0; i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null) keep.add(String.valueOf(x.optInt("id"))); }
            shown.retainAll(keep);
        }
        prefs(c).edit().putStringSet(KEY_SHOWN, shown).apply();
        if (!o.optString("kind").isEmpty()) { showDigest(c, o); return; }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) == null) { // die App legt den Kanal sonst selbst an (notify.js); gleiche Vorgaben
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Aufgaben mit Uhrzeit", NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        int id = o.optInt("id");
        // Antippen: App öffnen und den Task zeigen (notify.js liest die Adresse über appUrlOpen bzw. getLaunchUrl)
        Intent open = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("hiutu://task?id=" + android.net.Uri.encode(o.optString("task")) + "&occ=" + o.optString("occ")))
            .setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        int col = parseColor(o.optString("color"), 0xFF8D93A3);
        // Eigene Knöpfe (sketch.html › Knöpfe, Variante 1) im aufgeklappten Layout und im Pop-up; eingeklappt zeigt Android ohnehin keine Knöpfe
        String[][] kb = o.optBoolean("move") ? new String[][] { { "done", "Erledigt" }, { "move", "Verschieben" } } : new String[][] { { "done", "Erledigt" } };
        android.widget.RemoteViews big = new android.widget.RemoteViews(c.getPackageName(), R.layout.notif_task);
        big.setTextViewText(R.id.nt_title, o.optString("title"));
        if (o.optString("body").isEmpty()) big.setViewVisibility(R.id.nt_body, android.view.View.GONE); else big.setTextViewText(R.id.nt_body, o.optString("body"));
        buttons(c, big, id, col, kb);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(c.getResources().getIdentifier("ic_stat_hiutu", "drawable", c.getPackageName()))
            .setContentTitle(o.optString("title"))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setCustomHeadsUpContentView(big)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setColor(col)
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .extend(watch(c, id, kb));
        if (!o.optString("body").isEmpty()) b.setContentText(o.optString("body"));
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) {} // ohne Erlaubnis für Benachrichtigungen
    }

    // Tagesüberblick (morgens) und Abendrückblick (abends): Liste der Zeilen, leise; Antippen öffnet die Agenda, abends „Alle auf morgen“ (TaskActionReceiver, act "tomorrow")
    static final String DIGEST_CHANNEL = "ueberblick";
    static void showDigest(Context c, JSONObject o) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(DIGEST_CHANNEL) == null) { // die App legt ihn sonst selbst an (notify.js); gleiche Vorgaben
            NotificationChannel ch = new NotificationChannel(DIGEST_CHANNEL, "Tagesüberblick und Abendrückblick", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        int id = o.optInt("id");
        Intent open = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("hiutu://agenda?day=" + o.optString("occ")))
            .setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        boolean eve = o.optString("kind").equals("eve");
        // Eigenes Layout wie in sketch.html: Titel, Termine mit Zeit, Farbbalken und Dauer, Linie, Tasks mit Kreis (wichtige rosé). Kopf von Android („Hiutu“, Symbol, Pfeil), ohne Uhrzeit
        android.widget.RemoteViews big = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_big);
        big.setTextViewText(R.id.digest_title, o.optString("title"));
        JSONArray rows = o.optJSONArray("rows");
        int max = 10, n = rows != null ? rows.length() : 0;
        for (int i = 0; i < n && i < max; i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null) continue;
            String k = r.optString("k");
            android.widget.RemoteViews v;
            if (k.equals("hr")) v = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_hr);
            else if (k.equals("bd")) { v = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_bd); v.setTextViewText(R.id.digest_text, r.optString("title")); }
            else if (k.equals("ev")) {
                v = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_ev);
                v.setTextViewText(R.id.digest_time, r.optString("time"));
                v.setTextViewText(R.id.digest_text, r.optString("title"));
                int bar; try { bar = Color.parseColor(r.optString("color", "#97a0b2")); } catch (Exception ignored) { bar = 0xFF97A0B2; }
                v.setInt(R.id.digest_bar, "setColorFilter", bar); // abgerundeter Balken (digest_bar.xml) in Kalenderfarbe
            } else {
                v = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_task);
                v.setTextViewText(R.id.digest_text, r.optString("title"));
                v.setTextViewText(R.id.digest_small, r.optString("time"));
                if (r.optBoolean("done")) { v.setImageViewResource(R.id.digest_ring, R.drawable.digest_ring_done); v.setTextColor(R.id.digest_text, 0xFF8A93A6); }
                else {
                    if (r.optBoolean("imp")) { v.setImageViewResource(R.id.digest_ring, R.drawable.digest_ring_imp); v.setTextColor(R.id.digest_text, 0xFFC2405A); }
                    if (!r.optString("id").isEmpty()) v.setOnClickPendingIntent(R.id.digest_hit, rowIntent(c, id, i)); // Kreis: abhaken, ohne die App zu öffnen
                }
            }
            big.addView(R.id.digest_rows, v);
        }
        if (n > max) { // zu viele Zeilen: der Rest als Hinweis
            android.widget.RemoteViews more = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_bd);
            more.setTextViewText(R.id.digest_text, "+ " + (n - max) + " weitere");
            more.setViewVisibility(R.id.digest_icon, android.view.View.GONE);
            big.addView(R.id.digest_rows, more);
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, DIGEST_CHANNEL)
            .setSmallIcon(eve ? R.drawable.ic_stat_moon : R.drawable.ic_stat_sun)
            .setContentTitle(o.optString("title"))
            .setContentText(o.optString("body"))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        int col = parseColor(o.optString("color"), 0xFF8D93A3);
        b.setColor(col);
        if (eve) { String[][] kb = { { "tomorrow", "Alle auf morgen" } }; big.setViewVisibility(R.id.kb_row, android.view.View.VISIBLE); buttons(c, big, id, col, kb); b.extend(watch(c, id, kb)); }
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) {}
    }

    static int parseColor(String s, int def) { try { return Color.parseColor(s); } catch (Exception e) { return def; } }
    static int mix(int a, int b, float t) { // t Anteil von a
        return 0xFF000000 | (Math.round(Color.red(a) * t + Color.red(b) * (1 - t)) << 16) | (Math.round(Color.green(a) * t + Color.green(b) * (1 - t)) << 8) | Math.round(Color.blue(a) * t + Color.blue(b) * (1 - t));
    }
    // Eigene Knöpfe: getönte Pille, blass im Ton der Meldung (wie das Aquarell-Design): Fläche 12 % der Farbe auf Weiß, Schrift und Symbol mittel (dunkle Farben aufgehellt, helle abgedunkelt)
    static void buttons(Context c, android.widget.RemoteViews parent, int id, int col, String[][] kb) {
        int bg = mix(col, 0xFFFFFFFF, .12f);
        double lum = (0.2126 * Color.red(col) + 0.7152 * Color.green(col) + 0.0722 * Color.blue(col)) / 255;
        int fg = lum < .25 ? mix(col, 0xFFFFFFFF, .82f) : mix(col, 0xFF000000, .78f);
        for (String[] k : kb) {
            android.widget.RemoteViews v = new android.widget.RemoteViews(c.getPackageName(), R.layout.kb_btn);
            v.setInt(R.id.kb_bg, "setColorFilter", bg);
            v.setImageViewResource(R.id.kb_ico, k[0].equals("done") ? R.drawable.kb_ic_done : k[0].equals("move") ? R.drawable.kb_ic_move : R.drawable.kb_ic_tomorrow);
            v.setInt(R.id.kb_ico, "setColorFilter", fg);
            v.setTextViewText(R.id.kb_text, k[1]);
            v.setTextColor(R.id.kb_text, fg);
            v.setOnClickPendingIntent(R.id.kb_hit, actionIntent(c, id, k[0]));
            parent.addView(R.id.kb_row, v);
        }
    }
    // Smartwatch: zeigt keine eigenen Layouts, darum dort dieselben Aktionen als Android-Aktionen (nur auf der Uhr, am Handy nicht doppelt)
    static NotificationCompat.WearableExtender watch(Context c, int id, String[][] kb) {
        NotificationCompat.WearableExtender w = new NotificationCompat.WearableExtender();
        for (String[] k : kb) w.addAction(new NotificationCompat.Action(0, k[1], actionIntent(c, id, k[0])));
        return w;
    }

    // Kreis vor einem Task im Überblick/Rückblick: eigene Aktion je Zeile (die Aktion unterscheidet die PendingIntents)
    static final String EXTRA_ROW = "row";
    static PendingIntent rowIntent(Context c, int id, int row) {
        Intent i = new Intent(c, TaskActionReceiver.class).setAction("app.hiutu.DIGEST_DONE_" + id + "_" + row).putExtra(EXTRA_ID, id).putExtra(EXTRA_ACT, "done").putExtra(EXTRA_ROW, row);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Zeile abgehakt: in der gespeicherten Meldung vermerken und sie neu zeigen (gefüllter Kreis). Abends: ist nichts mehr offen, verschwindet sie. Gibt Task und Tag zurück
    static synchronized JSONObject markRow(Context c, int id, int row) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || o.optInt("id") != id) continue;
            JSONArray rows = o.optJSONArray("rows");
            JSONObject r = rows != null ? rows.optJSONObject(row) : null;
            if (r == null || r.optBoolean("done")) return null;
            try { r.put("done", true); } catch (Exception ignored) {}
            prefs(c).edit().putString(KEY_ITEMS, a.toString()).apply();
            boolean open = false;
            for (int k = 0; k < rows.length(); k++) { JSONObject x = rows.optJSONObject(k); if (x != null && x.optString("k").equals("task") && !x.optBoolean("done")) open = true; }
            if (o.optString("kind").equals("eve") && !open) NotificationManagerCompat.from(c).cancel(id);
            else showDigest(c, o);
            return r;
        }
        return null;
    }

    // Auftrag merken, bis die App ihn übernimmt (zusätzlich zu Firestore: so geht nichts verloren, die App erkennt Doppelte an der uid)
    static synchronized void queue(Context c, JSONObject action) {
        try {
            JSONArray q = new JSONArray(prefs(c).getString(KEY_QUEUE, "[]"));
            q.put(action);
            prefs(c).edit().putString(KEY_QUEUE, q.toString()).apply();
        } catch (Exception ignored) {}
    }

    static synchronized JSONArray takeQueue(Context c) {
        JSONArray q;
        try { q = new JSONArray(prefs(c).getString(KEY_QUEUE, "[]")); } catch (Exception e) { q = new JSONArray(); }
        prefs(c).edit().remove(KEY_QUEUE).apply();
        return q;
    }
}
