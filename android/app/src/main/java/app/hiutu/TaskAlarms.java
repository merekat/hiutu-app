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

// Alle Alarme der Hülle: Tasks mit Uhrzeit (Knöpfe „Erledigt“ und „Verschieben“ wirken ohne die App zu öffnen, TaskActionReceiver),
// Termine (Route, Anrufen, Beitreten), Teamup „Anmelden“, „Hiutu kurz öffnen“, Tagesüberblick und Abendrückblick.
// Die App übergibt die Liste (TaskAlarmsPlugin.schedule); sie liegt in den SharedPreferences, damit Alarm, Knopf und Neustart (BootReceiver) sie ohne App finden.
// Eintrag: Task { id, at, title, body, color, ic, task, occ, move }; Termin { id, at, title, body, color, ic, ch, acts: [{k, url}], day, start, name }; Tagesüberblick/Abendrückblick zusätzlich { kind: "day" | "eve", lines: [...] } (showDigest)
final class TaskAlarms {
    static final String PREFS = "hiutu-task-alarms", KEY_ITEMS = "items", KEY_QUEUE = "queue", KEY_SHOWN = "shown", KEY_COLORS = "colors", KEY_TEXTS = "texts", KEY_SIG = "sig", CHANNEL = "aufgaben";
    static final long MISSED_MS = 3600000L; // nach einem Neustart oder Neuplanen: verpasste Meldungen der letzten Stunde nachholen
    static final String EXTRA_ID = "id", EXTRA_ACT = "act", EXTRA_ITEM = "item";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static JSONArray items(Context c) {
        try { return new JSONArray(prefs(c).getString(KEY_ITEMS, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static JSONObject find(Context c, int id) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null && o.optInt("id") == id) return o; }
        return null;
    }

    // Plan aus notify.js übernehmen: { items, colors, texts (Knöpfe, Zählzeilen, Kanäle in der Sprache der App, tx), signed: bestätigte Anmeldungen als "Tag|Beginn" }.
    // always: die App selbst (setzt immer neu); der Job im Hintergrund (SyncJob) setzt nur, wenn sich die Liste geändert hat
    static synchronized void accept(Context c, JSONObject plan, boolean always) {
        JSONObject colors = plan.optJSONObject("colors"), texts = plan.optJSONObject("texts");
        SharedPreferences.Editor ed = prefs(c).edit();
        if (colors != null) ed.putString(KEY_COLORS, colors.toString());
        if (texts != null) ed.putString(KEY_TEXTS, texts.toString());
        ed.apply();
        JSONArray items = plan.optJSONArray("items");
        if (items == null) items = new JSONArray();
        dropSigned(c, plan.optJSONArray("signed"));
        String sig = items.length() + "|" + items.toString().hashCode();
        if (!always && sig.equals(prefs(c).getString(KEY_SIG, ""))) return;
        replace(c, items);
        prefs(c).edit().putString(KEY_SIG, sig).apply();
    }

    // Anmeldung im Teamup-Feed bestätigt: die Meldung „Plätze frei“ dazu verschwindet, auch wenn sie nicht weggewischt wurde
    static void dropSigned(Context c, JSONArray signed) {
        if (signed == null || signed.length() == 0) return;
        java.util.Set<String> done = new java.util.HashSet<>();
        for (int i = 0; i < signed.length(); i++) done.add(signed.optString(i));
        JSONArray old = items(c), keep = new JSONArray();
        AlarmManager am = c.getSystemService(AlarmManager.class);
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o == null) continue;
            if (!"teamup".equals(o.optString("ch")) || !done.contains(o.optString("day") + "|" + o.optString("start"))) { keep.put(o); continue; }
            int id = o.optInt("id");
            am.cancel(alarmIntent(c, id));
            NotificationManagerCompat.from(c).cancel(id);
            if (summaryActive(c)) summary(c, id);
        }
        if (keep.length() != old.length()) prefs(c).edit().putString(KEY_ITEMS, keep.toString()).apply();
    }

    // Task im Widget abgehakt: seine schon gezeigte Meldung verschwindet
    static void dismiss(Context c, String task, String occ) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || !task.equals(o.optString("task")) || !occ.equals(o.optString("occ"))) continue;
            NotificationManagerCompat.from(c).cancel(o.optInt("id"));
            if (summaryActive(c)) summary(c, o.optInt("id"));
        }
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
            } catch (SecurityException e) {
                try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, o.optLong("at"), pi); } catch (RuntimeException ignored) { return; }
            } catch (RuntimeException e) { return; } // Android erlaubt einer App höchstens 500 Alarme (IllegalStateException): die späteren fallen weg, statt dass die App abstürzt; die Liste ist nach Zeit sortiert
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

    static void show(Context c, JSONObject o) { show(c, o, false); }
    // again: schon gezeigte Meldung neu einordnen (in die eigene Gruppe, ohne erneut zu klingeln)
    static void show(Context c, JSONObject o, boolean again) {
        java.util.Set<String> shown = new java.util.HashSet<>(prefs(c).getStringSet(KEY_SHOWN, new java.util.HashSet<>()));
        shown.add(String.valueOf(o.optInt("id")));
        if (shown.size() > 200) { // nur für „schon gezeigt?“ (showMissed): behalten, was noch gespeichert ist (gezeigte bis 2 Tage), sonst käme eine eben gezeigte doppelt
            java.util.Set<String> keep = new java.util.HashSet<>();
            JSONArray a = items(c);
            for (int i = 0; i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null) keep.add(String.valueOf(x.optInt("id"))); }
            shown.retainAll(keep);
        }
        prefs(c).edit().putStringSet(KEY_SHOWN, shown).apply();
        if (!o.optString("kind").isEmpty()) { showDigest(c, o, again); return; }
        long end = o.optLong("end"), left = end - System.currentTimeMillis(); // Termin vorbei: keine Meldung mehr (z. B. nachgeholt nach Neustart); sonst verschwindet sie zum Ende
        if (end > 0 && left <= 0) return;
        // Task (task gesetzt): Erledigt/Verschieben über TaskActionReceiver. Termin, Teamup-Anmeldung, „Hiutu kurz öffnen“: Knöpfe aus acts [{k, url}]
        boolean isTask = !o.optString("task").isEmpty();
        if (isTask && AgendaWidget.isDone(c, o.optString("task"), o.optString("occ"))) return; // im Widget schon abgehakt, die App hat es nur noch nicht übernommen
        String chId = isTask ? CHANNEL : o.optString("ch", "termine");
        channel(c, chId);
        int id = o.optInt("id");
        // Antippen: App öffnen und den Task bzw. Termin zeigen (notify.js liest die Adresse über appUrlOpen bzw. getLaunchUrl)
        String url = isTask ? "hiutu://task?id=" + android.net.Uri.encode(o.optString("task")) + "&occ=" + o.optString("occ")
            : !o.optString("day").isEmpty() ? "hiutu://event?day=" + o.optString("day") + "&start=" + android.net.Uri.encode(o.optString("start")) + "&title=" + android.net.Uri.encode(o.optString("name")) : "hiutu://open";
        Intent open = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        int col = parseColor(o.optString("color"), 0xFF8D93A3);
        // Eigene Knöpfe (sketch.html › Knöpfe, Variante 1) im aufgeklappten Layout und im Pop-up; eingeklappt zeigt Android ohnehin keine Knöpfe
        String[][] kb;
        PendingIntent[] pis;
        if (isTask) {
            JSONArray acts = o.optJSONArray("acts"); // Person im Titel: Anrufen, E-Mail oder Route zuerst (höchstens ein Knopf, contacts.js)
            JSONObject a = acts != null ? acts.optJSONObject(0) : null;
            int n0 = a != null ? 1 : 0, n = n0 + (o.optBoolean("move") ? 2 : 1);
            kb = new String[n][];
            pis = new PendingIntent[n];
            if (a != null) { String k = a.optString("k"); kb[0] = new String[] { k, tx(c, k, LABELS.containsKey(k) ? LABELS.get(k) : k) }; pis[0] = linkIntent(c, k, a.optString("url")); }
            kb[n0] = new String[] { "done", tx(c, "done", "Erledigt") };
            if (n > n0 + 1) kb[n0 + 1] = new String[] { "move", tx(c, "move", "Verschieben") };
            for (int i = n0; i < n; i++) pis[i] = actionIntent(c, id, kb[i][0]);
        } else {
            JSONArray acts = o.optJSONArray("acts");
            int n = acts != null ? acts.length() : 0;
            kb = new String[n][];
            pis = new PendingIntent[n];
            for (int i = 0; i < n; i++) {
                JSONObject a = acts.optJSONObject(i);
                String k = a != null ? a.optString("k") : "", u = a != null ? a.optString("url") : "";
                kb[i] = new String[] { k, tx(c, k, LABELS.containsKey(k) ? LABELS.get(k) : k) };
                pis[i] = k.equals("book") ? bookIntent(c, o) : linkIntent(c, k, u);
            }
        }
        android.widget.RemoteViews big = new android.widget.RemoteViews(c.getPackageName(), R.layout.notif_task);
        big.setTextViewText(R.id.nt_title, o.optString("title"));
        if (o.optString("body").isEmpty()) big.setViewVisibility(R.id.nt_body, android.view.View.GONE); else big.setTextViewText(R.id.nt_body, o.optString("body"));
        if (kb.length == 0) big.setViewVisibility(R.id.kb_row, android.view.View.GONE);
        buttons(c, big, col, kb, pis, false);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, chId)
            .setContentTitle(o.optString("title"))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setCustomHeadsUpContentView(big)
            .setAutoCancel(true)
            .setCategory(isTask ? NotificationCompat.CATEGORY_REMINDER : NotificationCompat.CATEGORY_EVENT)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setColor(col)
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .extend(watch(kb, pis));
        int level = iconLevel(c, o);
        if (level >= 0) b.setSmallIcon(R.drawable.ic_notif, level); else b.setSmallIcon(smallIcon(c, o));
        if (!o.optString("body").isEmpty()) b.setContentText(o.optString("body"));
        if (end > 0) b.setTimeoutAfter(left);
        if (o.optBoolean("quiet")) b.setOnlyAlertOnce(true); // Zwischenstand (BookJob): nicht noch einmal klingeln
        post(c, id, b, again);
    }

    // Tagesüberblick (morgens) und Abendrückblick (abends): Liste der Zeilen, leise; Antippen öffnet die Agenda, abends „Morgen erledigen“ (TaskActionReceiver, act "tomorrow"), nur wenn Tasks nicht von selbst nachrücken (move, notify.js digestPlan)
    static final String DIGEST_CHANNEL = "ueberblick";
    static void showDigest(Context c, JSONObject o) { showDigest(c, o, false); }
    static void showDigest(Context c, JSONObject o, boolean again) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(DIGEST_CHANNEL) == null) { // die App legt ihn sonst selbst an (notify.js); gleiche Vorgaben
            NotificationChannel ch = new NotificationChannel(DIGEST_CHANNEL, tx(c, "chDigest", "Tagesüberblick und Abendrückblick"), NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        int id = o.optInt("id");
        Intent open = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("hiutu://agenda?day=" + o.optString("occ")))
            .setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        boolean eve = o.optString("kind").equals("eve");
        JSONArray rows = o.optJSONArray("rows");
        int evs = 0, nOpen = 0, col = parseColor(o.optString("color"), 0xFF8D93A3);
        for (int i = 0; rows != null && i < rows.length(); i++) { JSONObject r = rows.optJSONObject(i); if (r == null) continue; String k = r.optString("k"); if (k.equals("task")) { if (!r.optBoolean("done")) nOpen++; } else if (!k.equals("hr")) evs++; }
        // So viele Zeilen, wie in die Meldung passen: Android schneidet ab seiner Höchsthöhe ab, darum wird der Inhalt gemessen (Schriftgröße, Knopf am Abend)
        int max = 10;
        android.widget.RemoteViews big = digestView(c, o, rows, max, evs, nOpen, eve, col);
        while (max > 1 && digestHeight(c, big) > digestRoom(c)) big = digestView(c, o, rows, --max, evs, nOpen, eve, col);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, DIGEST_CHANNEL)
            .setSmallIcon(R.drawable.ic_notif, eve ? 2 : 1)
            .setContentTitle(o.optString("title"))
            .setContentText(digestBody(c, evs, nOpen, eve))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        b.setColor(col);
        if (eve && o.optBoolean("move")) b.extend(watch(eveKb(c), new PendingIntent[] { actionIntent(c, id, "tomorrow") }));
        post(c, id, b, again);
    }
    static String[][] eveKb(Context c) { return new String[][] { { "tomorrow", tx(c, "tomorrow", "Morgen erledigen") } }; }
    // Höhe in dp, die Android dem Inhalt lässt: ausgeklappt höchstens 358 dp, davon gehen Kopf und Rand ab (Nothing Phone, Android 16: rund 281 aus einem Screenshot, Emulator mit Android 17: 304); vor Android 12 geschätzt
    static float digestRoom(Context c) { return (android.os.Build.VERSION.SDK_INT >= 31 ? 280 : 210) - Math.max(0, c.getResources().getConfiguration().fontScale - 1) * 20; }
    static float digestHeight(Context c, android.widget.RemoteViews big) {
        try {
            float dp = c.getResources().getDisplayMetrics().density;
            android.view.View v = big.apply(c, new android.widget.FrameLayout(c));
            v.measure(android.view.View.MeasureSpec.makeMeasureSpec(Math.round(300 * dp), android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(0, android.view.View.MeasureSpec.UNSPECIFIED));
            return v.getMeasuredHeight() / dp;
        } catch (Exception e) { android.util.Log.w("HiutuDigest", e); return 0; }
    }
    static android.widget.RemoteViews digestView(Context c, JSONObject o, JSONArray rows, int max, int evs, int nOpen, boolean eve, int col) {
        int id = o.optInt("id");
        // Eigenes Layout wie in sketch.html: Titel, Termine mit Zeit und Farbbalken, Linie, Tasks mit Kreis rechts (wichtige rosé). Kopf von Android („Hiutu“, Symbol, Pfeil), ohne Uhrzeit
        android.widget.RemoteViews big = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_big);
        big.setTextViewText(R.id.digest_title, o.optString("title"));
        // Abgehakte Tasks verschwinden (markRow merkt sie als done); die Linie nur, wenn davor Termine und danach noch Tasks stehen
        int n = rows != null ? rows.length() : 0, shown = 0, hidden = 0;
        for (int i = 0; i < n; i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null || r.optBoolean("done")) continue;
            String k = r.optString("k");
            if (k.equals("hr") && (evs == 0 || nOpen == 0)) continue;
            if (k.equals("hr") && shown + 1 >= max) { shown = max; continue; } // keine Linie als letzte Zeile
            if (shown >= max) { if (!k.equals("hr")) hidden++; continue; }
            shown++;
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
                if (r.optBoolean("imp")) { v.setInt(R.id.digest_ring, "setColorFilter", hex(c, "roseRing")); v.setInt(R.id.digest_ring, "setBackgroundResource", R.drawable.digest_ring_fill); v.setTextColor(R.id.digest_text, hex(c, "rose")); }
                if (!r.optString("id").isEmpty()) v.setOnClickPendingIntent(R.id.digest_hit, rowIntent(c, id, i)); // Kreis rechts: abhaken, ohne die App zu öffnen; die Zeile verschwindet
            }
            big.addView(R.id.digest_rows, v);
        }
        if (hidden > 0) { // zu viele Zeilen: der Rest als Hinweis
            android.widget.RemoteViews more = new android.widget.RemoteViews(c.getPackageName(), R.layout.digest_bd);
            more.setTextViewText(R.id.digest_text, tx(c, "more", "+ {0} weitere").replace("{0}", String.valueOf(hidden)));
            more.setViewVisibility(R.id.digest_icon, android.view.View.GONE);
            big.addView(R.id.digest_rows, more);
        }
        if (eve && o.optBoolean("move")) { big.setViewVisibility(R.id.kb_row, android.view.View.VISIBLE); buttons(c, big, col, eveKb(c), new PendingIntent[] { actionIntent(c, id, "tomorrow") }, true); } // abends: eigene Farben des Knopfs (buttons, eve)
        return big;
    }

    // Sammelmeldung: Die Meldungen bleiben einzeln, bis Android sie selbst bündelt (Android 16 schon ab 2, ältere ab 4; abschalten lässt sich das nicht).
    // Dann hängen wir alle in die eigene Gruppe um, damit die Gruppe Rosé ist statt Systemlila; neue kommen gleich hinein, solange die Sammelmeldung steht.
    // Auf dem Handy geprüft am 2026-12-23 (Android 16 bündelt nach ~60 ms).
    static final String GROUP = "hiutu", SUM_TAG = "sammel";
    static final int SUM_ID = 1;
    static void post(Context c, int id, NotificationCompat.Builder b, boolean again) {
        boolean inGroup = again || summaryActive(c);
        // Weggewischt oder abgelaufen: Zählzeile der Sammelmeldung anpassen, nach der letzten Meldung verschwindet sie
        b.setDeleteIntent(PendingIntent.getBroadcast(c, id, new Intent(c, TaskActionReceiver.class).setAction("app.hiutu.GONE").putExtra(EXTRA_ID, id).putExtra(EXTRA_ACT, "gone"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (inGroup) b.setGroup(GROUP).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN);
        if (again) b.setOnlyAlertOnce(true);
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException e) { return; } // ohne Erlaubnis für Benachrichtigungen
        if (inGroup) { if (!again) summary(c, 0); }
        else watchGroup(c);
    }

    static boolean summaryActive(Context c) {
        for (android.service.notification.StatusBarNotification sb : c.getSystemService(NotificationManager.class).getActiveNotifications())
            if (sb.getId() == SUM_ID && SUM_TAG.equals(sb.getTag())) return true;
        return false;
    }

    static boolean mine(android.service.notification.StatusBarNotification sb) { return sb.getTag() == null && sb.getNotification().getGroup() == null && (sb.getNotification().flags & android.app.Notification.FLAG_GROUP_SUMMARY) == 0; }

    // Kurz nach dem Zeigen nachsehen, ob Android gebündelt hat (Schlüssel „Aggregate…“ ab Android 16, vorher „ranker_group“)
    static void watchGroup(Context c) {
        Context app = c.getApplicationContext();
        new Thread(() -> {
            NotificationManager nm = app.getSystemService(NotificationManager.class);
            long t0 = System.currentTimeMillis();
            while (System.currentTimeMillis() - t0 < 2000) {
                for (android.service.notification.StatusBarNotification sb : nm.getActiveNotifications()) {
                    String k = sb.getGroupKey();
                    if (mine(sb) && (k.contains("Aggregate") || k.contains("ranker_group") || summaryActive(app))) { regroup(app); return; }
                }
                try { Thread.sleep(60); } catch (InterruptedException e) { return; }
            }
        }).start();
    }

    static synchronized void regroup(Context c) {
        boolean any = false; // auch wenn die Gruppe schon steht: Kommen mehrere Meldungen in derselben Sekunde, bliebe sonst eine außerhalb oder in Androids eigener Gruppe
        for (android.service.notification.StatusBarNotification sb : c.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (!mine(sb)) continue;
            JSONObject o = find(c, sb.getId());
            if (o != null) { show(c, o, true); any = true; }
        }
        if (any) summary(c, 0);
    }

    // Sammelmeldung zeigen oder anpassen; gone: eben entfernte Meldung (steht womöglich noch in der Liste). Ohne Meldungen in der Gruppe: weg.
    // Verschwinden alle Meldungen zu ihrem Ende (setTimeoutAfter), geht die Sammelmeldung mit der letzten; wischt man sie weg, räumt Android selbst auf.
    static synchronized void summary(Context c, int gone) {
        java.util.List<String> titles = new java.util.ArrayList<>();
        long until = 0; boolean forever = false;
        for (android.service.notification.StatusBarNotification sb : c.getSystemService(NotificationManager.class).getActiveNotifications()) {
            android.app.Notification n = sb.getNotification();
            if (sb.getTag() != null || sb.getId() == gone || !GROUP.equals(n.getGroup()) || (n.flags & android.app.Notification.FLAG_GROUP_SUMMARY) != 0) continue;
            CharSequence t = n.extras.getCharSequence(android.app.Notification.EXTRA_TITLE);
            titles.add(t != null ? t.toString() : "");
            if (n.getTimeoutAfter() > 0) until = Math.max(until, sb.getPostTime() + n.getTimeoutAfter()); else forever = true;
        }
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (titles.isEmpty()) { nm.cancel(SUM_TAG, SUM_ID); return; }
        channel(c, "termine");
        NotificationCompat.InboxStyle inbox = new NotificationCompat.InboxStyle();
        for (String t : titles) inbox.addLine(t);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, "termine")
            .setSmallIcon(R.drawable.ic_notif, 0)
            .setColor(hex(c, "group")) // Schwarz: kommt bei keiner Meldung vor, muss sich von ihnen unterscheiden (oben)
            .setContentTitle(titles.size() == 1 ? titles.get(0) : tx(c, "sum", "{0} Meldungen").replace("{0}", String.valueOf(titles.size())))
            .setStyle(inbox)
            .setGroup(GROUP).setGroupSummary(true).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setSilent(true).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, SUM_ID, new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("hiutu://open")).setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (!forever) { long left = until - System.currentTimeMillis(); if (left <= 0) { nm.cancel(SUM_TAG, SUM_ID); return; } b.setTimeoutAfter(left); }
        try { nm.notify(SUM_TAG, SUM_ID, b.build()); } catch (SecurityException ignored) {}
    }

    // Eingeklappte Zeile: „4 Termine · 3 Tasks“, abends „3 Tasks“; zählt nach dem Abhaken neu
    static String digestBody(Context c, int evs, int open, boolean eve) {
        String t = open == 1 ? tx(c, "task1", "1 Task") : tx(c, "taskN", "{0} Tasks").replace("{0}", String.valueOf(open)),
            e = evs == 1 ? tx(c, "ev1", "1 Termin") : tx(c, "evN", "{0} Termine").replace("{0}", String.valueOf(evs));
        if (eve) return t;
        return evs > 0 && open > 0 ? e + " · " + t : evs > 0 ? e : t;
    }
    // Stufe des Icons in der gemeinsamen Symboldatei ic_notif (tools/build-notif-icons.js): 0 = Hiutu-Logo, 1 = Sonne, 2 = Mond, ab 3 die gängigen Icons; -1: nicht dabei (dann smallIcon).
    // Trägt keine Meldung einer Gruppe dieselbe Datei wie die Sammelmeldung, färbt Android alle schwarz
    static int iconLevel(Context c, JSONObject o) {
        JSONArray ic = o.optJSONArray("ic");
        if (ic == null || ic.length() != 3) return 0;
        int id = c.getResources().getIdentifier("ic_l_" + Integer.toHexString(ic.optString(2).hashCode()), "integer", c.getPackageName());
        return id != 0 ? c.getResources().getInteger(id) : -1;
    }
    // Ohne Symboldatei: das Icon des Termins bzw. Tasks (ic = [Breite, Höhe, SVG-Pfad] aus notify.js), weiß gezeichnet; sonst das Hiutu-Logo
    static androidx.core.graphics.drawable.IconCompat smallIcon(Context c, JSONObject o) {
        JSONArray ic = o.optJSONArray("ic");
        if (ic != null && ic.length() == 3) {
            try {
                android.graphics.Path p = androidx.core.graphics.PathParser.createPathFromPathData(ic.getString(2));
                float w = (float) ic.getDouble(0), h = (float) ic.getDouble(1), size = 96, pad = 6, sc = (size - 2 * pad) / Math.max(w, h);
                android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap((int) size, (int) size, android.graphics.Bitmap.Config.ARGB_8888);
                android.graphics.Canvas cv = new android.graphics.Canvas(bmp);
                cv.translate((size - w * sc) / 2, (size - h * sc) / 2);
                cv.scale(sc, sc);
                android.graphics.Paint paint = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
                paint.setColor(Color.WHITE);
                cv.drawPath(p, paint);
                return androidx.core.graphics.drawable.IconCompat.createWithBitmap(bmp);
            } catch (Exception ignored) {}
        }
        return androidx.core.graphics.drawable.IconCompat.createWithResource(c, R.drawable.ic_stat_hiutu);
    }

    // Farbe aus NOTIF_HEX (notify.js), mit jeder Planung übergeben; Grau nur, falls noch nie geplant wurde (dann gibt es auch keine Meldungen)
    static int hex(Context c, String k) {
        try { return Color.parseColor(new JSONObject(prefs(c).getString(KEY_COLORS, "{}")).getString(k)); } catch (Exception e) { return 0xFF6B7487; }
    }
    // Text in der Sprache der App (texts aus notify.js, mit jeder Planung übergeben wie die Farben); Deutsch, falls noch nie geplant wurde
    static String tx(Context c, String k, String def) {
        try { String v = new JSONObject(prefs(c).getString(KEY_TEXTS, "{}")).optString(k); return v.isEmpty() ? def : v; } catch (Exception e) { return def; }
    }
    static int parseColor(String s, int def) { try { return Color.parseColor(s); } catch (Exception e) { return def; } }
    static int mix(int a, int b, float t) { // t Anteil von a
        return 0xFF000000 | (Math.round(Color.red(a) * t + Color.red(b) * (1 - t)) << 16) | (Math.round(Color.green(a) * t + Color.green(b) * (1 - t)) << 8) | Math.round(Color.blue(a) * t + Color.blue(b) * (1 - t));
    }
    // Eigene Knöpfe: getönte Pille, blass im Ton der Meldung (wie das Aquarell-Design): Fläche 12 % der Farbe auf Weiß, Schrift und Symbol mittel (dunkle Farben aufgehellt, helle abgedunkelt)
    // eve: Abendrückblick wie in sketch.html › Knöpfe (eigene Knöpfe, „Offen von heute“): Fläche helles Blau #eceff8, Schrift und Symbol #4b5a8c (2026-12-23)
    static void buttons(Context c, android.widget.RemoteViews parent, int col, String[][] kb, PendingIntent[] pis, boolean eve) {
        double lum = (0.2126 * Color.red(col) + 0.7152 * Color.green(col) + 0.0722 * Color.blue(col)) / 255;
        int bg = eve ? 0xFFECEFF8 : mix(col, 0xFFFFFFFF, .12f);
        int fg = eve ? 0xFF4B5A8C : lum < .25 ? mix(col, 0xFFFFFFFF, .82f) : mix(col, 0xFF000000, .78f);
        for (int i = 0; i < kb.length; i++) {
            String[] k = kb[i];
            boolean icon = kb.length > 2 && k[0].equals("move"); // drei Knöpfe: „Verschieben“ nur als Symbol, sonst passen sie nicht nebeneinander
            android.widget.RemoteViews v = new android.widget.RemoteViews(c.getPackageName(), icon ? R.layout.kb_btn_ico : R.layout.kb_btn);
            v.setInt(R.id.kb_bg, "setColorFilter", bg);
            v.setImageViewResource(R.id.kb_ico, ICONS.containsKey(k[0]) ? ICONS.get(k[0]) : R.drawable.kb_ic_done);
            v.setInt(R.id.kb_ico, "setColorFilter", fg);
            if (icon) v.setContentDescription(R.id.kb_hit, k[1]);
            else { v.setTextViewText(R.id.kb_text, k[1]); v.setTextColor(R.id.kb_text, fg); }
            v.setOnClickPendingIntent(R.id.kb_hit, pis[i]);
            parent.addView(R.id.kb_row, v);
        }
    }
    // Smartwatch: zeigt keine eigenen Layouts, darum dort dieselben Aktionen als Android-Aktionen (nur auf der Uhr, am Handy nicht doppelt)
    static NotificationCompat.WearableExtender watch(String[][] kb, PendingIntent[] pis) {
        NotificationCompat.WearableExtender w = new NotificationCompat.WearableExtender();
        for (int i = 0; i < kb.length; i++) w.addAction(new NotificationCompat.Action(0, kb[i][1], pis[i]));
        return w;
    }

    // Knöpfe der Termin-Meldungen: Beschriftung und Symbol je Art
    static final java.util.Map<String, String> LABELS = new java.util.HashMap<>();
    static final java.util.Map<String, Integer> ICONS = new java.util.HashMap<>();
    static {
        LABELS.put("route", "Route"); LABELS.put("call", "Anrufen"); LABELS.put("join", "Beitreten"); LABELS.put("signup", "Anmelden"); LABELS.put("mail", "E-Mail"); LABELS.put("book", "Anmelden"); LABELS.put("inapp", "In Teamup anmelden"); LABELS.put("look", "In Teamup nachsehen");
        ICONS.put("done", R.drawable.kb_ic_done); ICONS.put("move", R.drawable.kb_ic_move); ICONS.put("tomorrow", R.drawable.kb_ic_tomorrow);
        ICONS.put("route", R.drawable.kb_ic_route); ICONS.put("call", R.drawable.kb_ic_call); ICONS.put("join", R.drawable.kb_ic_join); ICONS.put("signup", R.drawable.kb_ic_signup); ICONS.put("mail", R.drawable.kb_ic_mail); ICONS.put("book", R.drawable.kb_ic_signup); ICONS.put("inapp", R.drawable.kb_ic_signup); ICONS.put("look", R.drawable.kb_ic_signup);
    }
    // Route, Anrufen, Beitreten öffnen den Link direkt (Maps, Telefon, Videocall), ohne Hiutu. Anmelden geht über Hiutu (hiutu://link):
    // die Teamup-App ignoriert einen Deep Link beim Kaltstart, applinks.js schickt ihn darum nach 400 ms erneut
    static PendingIntent linkIntent(Context c, String k, String url) {
        Intent i = k.equals("signup") || k.equals("inapp") || k.equals("look")
            ? new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("hiutu://link?url=" + android.net.Uri.encode(url))).setClass(c, MainActivity.class)
            : new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, (k + url).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    // Teamup „Anmelden“ mit Direktanmeldung: bucht im Hintergrund (BookJob). Der Eintrag reist mit: Aus der Liste fällt er nach zwei Tagen, die Meldung kann länger stehen
    static PendingIntent bookIntent(Context c, JSONObject o) {
        Intent i = new Intent(c, TaskActionReceiver.class).setAction("app.hiutu.BOOK").putExtra(EXTRA_ID, o.optInt("id")).putExtra(EXTRA_ACT, "book").putExtra(EXTRA_ITEM, o.toString());
        return PendingIntent.getBroadcast(c, o.optInt("id"), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    // Kanäle wie in notify.js (dort legt die App sie an; hier nur, falls die App seit der Installation nie lief)
    static void channel(Context c, String id) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(id) != null) return;
        String name = id.equals(CHANNEL) ? tx(c, "chTasks", "Aufgaben mit Uhrzeit") : id.equals("teamup") ? tx(c, "chTeamup", "Teamup-Anmeldung") : tx(c, "chEvents", "Termine");
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }

    // Kreis vor einem Task im Überblick/Rückblick: eigene Aktion je Zeile (die Aktion unterscheidet die PendingIntents)
    static final String EXTRA_ROW = "row";
    static PendingIntent rowIntent(Context c, int id, int row) {
        Intent i = new Intent(c, TaskActionReceiver.class).setAction("app.hiutu.DIGEST_DONE_" + id + "_" + row).putExtra(EXTRA_ID, id).putExtra(EXTRA_ACT, "done").putExtra(EXTRA_ROW, row);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Zeile abgehakt: in der gespeicherten Meldung vermerken und sie ohne die Zeile neu zeigen. Ist nichts mehr zu zeigen (abends: kein Task offen), verschwindet sie. Gibt Task und Tag zurück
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
            boolean open = false, evs = false;
            for (int k = 0; k < rows.length(); k++) { JSONObject x = rows.optJSONObject(k); if (x == null) continue; String xk = x.optString("k"); if (xk.equals("task") && !x.optBoolean("done")) open = true; else if (xk.equals("ev") || xk.equals("bd")) evs = true; }
            if (!open && (o.optString("kind").equals("eve") || !evs)) { NotificationManagerCompat.from(c).cancel(id); if (summaryActive(c)) summary(c, id); } // nichts mehr zu zeigen: weg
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
