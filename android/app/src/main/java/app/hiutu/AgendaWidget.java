package app.hiutu;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.widget.RemoteViewsCompat;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

// Agenda-Widget: der heutige Tag wie in der Agenda (sketch.html). Es zeichnet die Zeilen aus js/widget.js (accept), gespeichert für sieben Tage, und kennt sonst keine Logik der App.
// Vergangene Termine bleiben stehen und werden abgeblasst wie in der App: Neu gezeichnet wird bei Beginn und Ende jedes Termins und um Mitternacht (tick, ohne das Handy zu wecken).
// Abhaken: durchgestrichen, dann weg, dazu fünf Sekunden „Erledigt · Rückgängig“. Der Auftrag geht über TaskActionReceiver; bis die App ihn übernommen hat, merkt KEY_DONE ihn.
public class AgendaWidget extends AppWidgetProvider {
    static final String KEY_DATA = "widget", KEY_DONE = "widget-done", TICK = "app.hiutu.WIDGET_TICK";
    static final long STRIKE_MS = 520, FADE_MS = 250, SLIDE_MS = 330, UNDO_MS = 5600; // durchgestrichen, ausblenden, Lücke schließen (completeRow in tasks.js); „Rückgängig“ (Dauer auch in wg_drain.xml)
    static String fresh, undo, where = "agenda"; // eben abgehakt (noch durchgestrichen sichtbar) bzw. rückgängig zu machen, als "Task|Tag"; where: in welchem Widget (nur dort steht „Rückgängig“)
    static String fading, closing; // diese Zeile blendet gerade aus bzw. ihre Lücke geht gerade zu
    private static boolean drain; // „Rückgängig“ beginnt neu abzulaufen
    private static final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { update(c); }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        String a = i.getAction();
        if (TICK.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a)) update(c);
    }

    // Neuer Stand aus der App. Abgehaktes bleibt nur gemerkt, solange sein Auftrag noch in der Warteschlange liegt: sonst hat die App ihn schon berücksichtigt
    static synchronized void accept(Context c, JSONObject data) {
        JSONObject done = done(c), keep = new JSONObject();
        try {
            JSONArray q = new JSONArray(TaskAlarms.prefs(c).getString(TaskAlarms.KEY_QUEUE, "[]"));
            for (int i = 0; i < q.length(); i++) { JSONObject o = q.optJSONObject(i); if (o == null) continue; String k = o.optString("task") + "|" + o.optString("occ"); if (done.has(k)) keep.put(k, 1); }
        } catch (Exception ignored) {}
        String next = data.toString();
        boolean pending = ListWidget.settle(c);
        if (!pending && next.equals(TaskAlarms.prefs(c).getString(KEY_DATA, "")) && keep.length() == done.length()) return;
        TaskAlarms.prefs(c).edit().putString(KEY_DATA, next).putString(KEY_DONE, keep.toString()).apply();
        update(c);
    }

    static JSONObject done(Context c) { try { return new JSONObject(TaskAlarms.prefs(c).getString(KEY_DONE, "{}")); } catch (Exception e) { return new JSONObject(); } }
    static boolean isDone(Context c, String task, String occ) { return done(c).has(task + "|" + occ); }

    private static synchronized boolean mark(Context c, String key, boolean on) {
        JSONObject d = done(c);
        if (d.has(key) == on) return false;
        try { if (on) d.put(key, 1); else d.remove(key); } catch (Exception ignored) {}
        TaskAlarms.prefs(c).edit().putString(KEY_DONE, d.toString()).apply();
        return true;
    }

    // In der Benachrichtigung abgehakt: ohne Rückgängig einfach weg
    static void hide(Context c, String task, String occ) { if (mark(c, task + "|" + occ, true)) update(c); }

    // Kreis bzw. „Rückgängig“ im Widget; false: war schon so (zweiter Tipp auf dieselbe Zeile)
    static boolean check(Context ctx, String task, String occ, boolean on, String in) {
        Context c = ctx.getApplicationContext();
        String key = task + "|" + occ;
        if (!mark(c, key, on)) return false;
        main.removeCallbacksAndMessages(null);
        closing = on ? fresh : null; // die vorige war noch nicht weg: ihre Lücke geht jetzt zu
        fresh = on ? key : null; undo = on ? key : null; where = in; fading = null; drain = on;
        update(c);
        drain = false;
        if (on) {
            TaskAlarms.dismiss(c, task, occ);
            main.postDelayed(() -> { closing = null; fading = key; update(c); }, STRIKE_MS);
            main.postDelayed(() -> { fresh = fading = null; closing = key; update(c); }, STRIKE_MS + FADE_MS);
            main.postDelayed(() -> { closing = null; update(c); }, STRIKE_MS + FADE_MS + SLIDE_MS);
            main.postDelayed(() -> { undo = null; update(c); }, UNDO_MS);
        }
        return true;
    }

    static void update(Context c) {
        ListWidget.update(c);
        ButtonWidget.update(c);
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, AgendaWidget.class));
        if (ids.length == 0) return;
        JSONObject data = data(c);
        long now = System.currentTimeMillis();
        String iso = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(now));
        JSONObject day = null;
        JSONArray days = data.optJSONArray("days");
        for (int i = 0; days != null && i < days.length(); i++) if (iso.equals(days.optJSONObject(i).optString("d"))) day = days.optJSONObject(i);
        for (int id : ids) m.updateAppWidget(id, build(c, id, data, day, now));
        tick(c, day, now);
    }

    // Nächster Zeitpunkt, an dem sich etwas ändert: Beginn oder Ende eines Termins, spätestens Mitternacht. RTC ohne WAKEUP: schläft das Handy, kommt es beim Aufwachen
    private static void tick(Context c, JSONObject day, long now) {
        Calendar n = Calendar.getInstance();
        n.add(Calendar.DATE, 1); n.set(Calendar.HOUR_OF_DAY, 0); n.set(Calendar.MINUTE, 0); n.set(Calendar.SECOND, 1); n.set(Calendar.MILLISECOND, 0);
        long at = n.getTimeInMillis();
        JSONArray rows = day != null ? day.optJSONArray("rows") : null;
        for (int i = 0; rows != null && i < rows.length(); i++) for (String k : new String[] { "s", "e" }) { long t = rows.optJSONObject(i).optLong(k); if (t > now && t < at) at = t; }
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, AgendaWidget.class).setAction(TICK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        try { am.setExact(AlarmManager.RTC, at, pi); } catch (RuntimeException e) { try { am.set(AlarmManager.RTC, at, pi); } catch (RuntimeException ignored) {} }
    }

    static int col(JSONObject colors, String k, int def) { return colors != null ? TaskAlarms.parseColor(colors.optString(k), def) : def; }
    static int fade(int fg, int bg, float t) { return TaskAlarms.mix(fg, bg, t); } // Deckkraft wie opacity in style.css, auf den Grund gerechnet
    static void tint(RemoteViews v, int id, int color) { v.setInt(id, "setColorFilter", color | 0xFF000000); if (Color.alpha(color) < 255) v.setInt(id, "setImageAlpha", Color.alpha(color)); }

    static PendingIntent tap(Context c, int req, Intent i) { return PendingIntent.getActivity(c, req, i.setClass(c, WidgetActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }

    // Ziel aller Zeilen einer Liste. Muss veränderbar sein: die Zeilen tragen ihres erst ein (setOnClickFillInIntent). Die Activity selbst ist fest
    static PendingIntent rowTap(Context c) { return PendingIntent.getActivity(c, 2, new Intent(c, WidgetActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION), PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)); }

    // „Erledigt · Rückgängig“ (wg_undo.xml) in dem Widget, in dem abgehakt wurde
    static void undoPill(Context c, RemoteViews v, JSONObject data, String in) {
        JSONObject colors = data.optJSONObject("colors");
        String u = in.equals(where) ? undo : null;
        v.setViewVisibility(R.id.wg_undo, u != null ? View.VISIBLE : View.GONE);
        if (u == null) return;
        int cut = u.lastIndexOf('|'), fg = col(colors, "fg", 0xFF1D2B45), accent = col(colors, "accent", 0xFF4471C4);
        tint(v, R.id.wg_undo_ico, accent);
        int sheet = col(colors, "sheet", 0xFFFFFFFF), soft = col(colors, "soft", 0xFFE3EDF8);
        boolean runs = android.os.Build.VERSION.SDK_INT >= 31; // davor lässt sich die Fläche weder färben noch rund beschneiden: dort steht sie still
        tint(v, R.id.wg_undo_bg, sheet); tint(v, R.id.wg_undo_btn, runs ? fade(soft, sheet, .35f) : soft);
        if (runs) {
            v.setColorStateList(R.id.wg_undo_drain, "setIndeterminateTintList", android.content.res.ColorStateList.valueOf(soft));
            if (drain) v.setViewVisibility(R.id.wg_undo_drain, View.GONE); // aus und wieder an: läuft von vorn
            v.setViewVisibility(R.id.wg_undo_drain, View.VISIBLE);
        }
        v.setTextViewText(R.id.wg_undo_t, data.optString("done")); v.setTextColor(R.id.wg_undo_t, fg);
        v.setTextViewText(R.id.wg_undo_b, data.optString("undo")); v.setTextColor(R.id.wg_undo_b, accent);
        v.setOnClickPendingIntent(R.id.wg_undo, tap(c, 3, new Intent().putExtra(WidgetActivity.EXTRA_UNDO, true).putExtra(WidgetActivity.EXTRA_IN, in).putExtra(TaskActionReceiver.EXTRA_TASK, u.substring(0, cut)).putExtra(TaskActionReceiver.EXTRA_OCC, u.substring(cut + 1))));
    }

    // Die gewählten Knöpfe eines Widgets (wg_btns.xml, dort steht auch die Reihenfolge); def gilt, bis die App ihre Auswahl geschickt hat. false: keiner
    static boolean buttons(Context c, RemoteViews v, JSONObject data, String widget, String def, String voice, String find, String plus, int reqPlus, int reqFind) {
        JSONObject btn = data.optJSONObject("btn");
        String on = btn != null && btn.has(widget) ? btn.optString(widget) : def;
        boolean s = on.contains("search"), m = on.contains("mic"), p = on.contains("plus");
        button(c, v, data, FIND, s ? "search" : "none", voice, find, plus, reqFind);
        button(c, v, data, TALK, m ? "mic" : "none", voice, find, plus, 0);
        button(c, v, data, BTN, p ? "plus" : "none", voice, find, plus, reqPlus);
        return s || m || p;
    }

    // Ein Knopf (in ButtonWidget das ganze Widget). slot: Knopf, Fläche, Symbol; kind (Einstellungen › Widgets, js/widget.js widgetButtons):
    // search = Suche in der App, mic = Sprachfenster, plus = App mit Eingabefenster, none = keiner. voice: womit das Sprachfenster beginnt (overlay.js); find, plus: Adressen (openTaskUrl in notify.js)
    static final int[] BTN = { R.id.wg_btn, R.id.wg_btn_bg, R.id.wg_btn_i }, FIND = { R.id.wg_find, R.id.wg_find_bg, R.id.wg_find_i }, TALK = { R.id.wg_talk, R.id.wg_talk_bg, R.id.wg_talk_i };
    static void button(Context c, RemoteViews v, JSONObject data, int[] slot, String kind, String voice, String find, String plus, int req) {
        JSONObject colors = data.optJSONObject("colors");
        boolean on = !kind.equals("none"), mic = kind.equals("mic"), search = kind.equals("search");
        v.setViewVisibility(slot[0], on ? View.VISIBLE : View.GONE);
        if (!on) return;
        v.setImageViewResource(slot[2], search ? R.drawable.wg_search : mic ? R.drawable.wg_mic : R.drawable.wg_plus);
        boolean light = mic || search; // weiß mit Symbol in der Akzentfarbe; das Plus wie der Plus-Knopf der App
        int face = light ? col(colors, "sheet", 0xFFFFFFFF) : col(colors, "fab", 0xFF4471C4);
        if (android.os.Build.VERSION.SDK_INT >= 31) v.setColorStateList(slot[0], "setBackgroundTintList", android.content.res.ColorStateList.valueOf(face)); // sonst schimmert am Rand Weiß durch
        tint(v, slot[1], face); tint(v, slot[2], light ? col(colors, "accent", 0xFF4471C4) : col(colors, "fabFg", 0xFFFFFFFF));
        v.setContentDescription(slot[0], data.optString(search ? "find" : kind));
        if (!mic) { v.setOnClickPendingIntent(slot[0], tap(c, req, new Intent().putExtra(WidgetActivity.EXTRA_URL, search ? find : plus))); return; }
        v.setOnClickPendingIntent(slot[0], PendingIntent.getActivity(c, 0, new Intent(c, VoiceActivity.class).setData(android.net.Uri.fromParts("hiutu", voice, null)).putExtra(VoiceActivity.EXTRA_MODE, voice).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION), PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0))); // veränderbar: der Startbildschirm reicht mit, wo der Knopf liegt (VoiceActivity.anchor)
    }

    static JSONObject data(Context c) { try { return new JSONObject(TaskAlarms.prefs(c).getString(KEY_DATA, "{}")); } catch (Exception e) { return new JSONObject(); } }

    private static RemoteViews build(Context c, int id, JSONObject data, JSONObject day, long now) {
        JSONObject colors = data.optJSONObject("colors");
        int bg = col(colors, "bg", 0xFFF8FAFD), fg = col(colors, "fg", 0xFF1D2B45), muted = col(colors, "muted", 0xFF7A8699), accent = col(colors, "accent", 0xFF4471C4);
        boolean rtl = data.optBoolean("rtl");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wg_agenda);
        v.setInt(android.R.id.background, "setLayoutDirection", rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        tint(v, R.id.wg_bg, bg);
        v.setTextViewText(R.id.wg_title, day != null ? day.optString("title") : c.getString(R.string.wg_name));
        v.setTextColor(R.id.wg_title, fg);
        v.setOnClickPendingIntent(android.R.id.background, tap(c, 1, new Intent())); // leere Fläche: App öffnen; in der Liste übernehmen das die Zeilen (wg_row)
        tint(v, R.id.wg_title_line, col(colors, "line", 0xFFE6EBF2));

        RemoteViewsCompat.RemoteCollectionItems.Builder items = new RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(7);
        int n = rows(c, items, data, day, now, bg, fg, muted, rtl);
        boolean btn = buttons(c, v, data, "agenda", "search,plus", "mic", "hiutu://search", "hiutu://new", 5, 6);
        if (n > 0) items.addItem(3, foot(c, Math.round((btn ? 64 : 12) * c.getResources().getDisplayMetrics().density), new Intent())); // letzte Zeile lässt sich über die Knöpfe schieben
        RemoteViewsCompat.setRemoteAdapter(c, v, id, R.id.wg_list, items.build());
        v.setPendingIntentTemplate(R.id.wg_list, rowTap(c));
        v.setViewVisibility(R.id.wg_list, n > 0 ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.wg_free, n > 0 ? View.GONE : View.VISIBLE);
        if (n == 0) {
            tint(v, R.id.wg_free_ico, accent);
            v.setTextViewText(R.id.wg_free_t, day != null ? data.optString("free") : c.getString(R.string.wg_open));
            v.setTextColor(R.id.wg_free_t, fg);
            v.setTextViewText(R.id.wg_free_s, day != null ? data.optString("freeSub") : "");
            v.setTextColor(R.id.wg_free_s, muted);
        }
        undoPill(c, v, data, "agenda");
        return v;
    }
    static RemoteViews foot(Context c, int px, Intent go) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wg_foot);
        v.setViewPadding(R.id.wg_row, 0, 0, 0, px); v.setOnClickFillInIntent(R.id.wg_row, go);
        return v;
    }

    // Nimmt die Zeilen auf. Unterhalb einer eben entfernten (below) rücken sie weich nach oben: Jede kann nur in ihrem eigenen Platz zeichnen, darum zeigt jeder Platz
    // auch die Zeile davor (prev), die gerade aus ihm hinausrückt. Höhen in dp wie in den Layouts
    private static class Rows {
        final Context c; final RemoteViewsCompat.RemoteCollectionItems.Builder out;
        boolean below; int count, prevH; RemoteViews prev;
        Rows(Context c, RemoteViewsCompat.RemoteCollectionItems.Builder out) { this.c = c; this.out = out; }

        void add(long id, RemoteViews v, int h) {
            out.addItem(id, below ? slide(v) : v); count++;
            prev = v; prevH = h;
        }
        void gone() { if (android.os.Build.VERSION.SDK_INT >= 31) { below = true; prev = null; } }
        void end() { // der letzte Platz leert sich, erst danach fällt er weg
            if (!below || prev == null) return;
            RemoteViews b = new RemoteViews(c.getPackageName(), R.layout.wl_blank);
            if (android.os.Build.VERSION.SDK_INT >= 31) b.setViewLayoutHeight(R.id.wl_blank, 33, android.util.TypedValue.COMPLEX_UNIT_DIP);
            out.addItem(2, slide(b));
        }
        private RemoteViews slide(RemoteViews v) {
            RemoteViews now = ListWidget.box(c, R.layout.wg_slide, v);
            if (prev == null || android.os.Build.VERSION.SDK_INT < 31) return ListWidget.move(c, now);
            RemoteViews up = ListWidget.box(c, R.layout.wg_slide, prev);
            up.setViewLayoutMargin(R.id.wl_box, RemoteViews.MARGIN_TOP, -prevH, android.util.TypedValue.COMPLEX_UNIT_DIP);
            return ListWidget.move(c, up, now);
        }
    }

    private static int rows(Context c, RemoteViewsCompat.RemoteCollectionItems.Builder items, JSONObject data, JSONObject day, long now, int bg, int fg, int muted, boolean rtl) {
        JSONArray rows = day != null ? day.optJSONArray("rows") : null;
        if (rows == null) return 0;
        JSONObject colors = data.optJSONObject("colors"), cals = colors != null ? colors.optJSONObject("cals") : null, done = done(c);
        Rows out = new Rows(c, items);
        int step = Math.round(18 * c.getResources().getDisplayMetrics().density);
        boolean evBefore = false, line = false;
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            String k = r.optString("k"), key = r.optString("id") + "|" + r.optString("occ");
            boolean ev = k.equals("ev"), loose = k.equals("loose");
            boolean past = ev && r.optLong("e") <= now; float o = past ? .55f : 1f; // vorbei: Deckkraft wie .a-item.is-past
            boolean ticked = !r.optString("id").isEmpty() && done.has(key);
            boolean leaves = ticked && key.equals(closing);
            if (ticked && !key.equals(fresh) && !leaves) continue; // abgehakt
            if (loose && !line) { // Strich nur, wenn darüber etwas steht
                line = true;
                if (out.count > 0) { RemoteViews h = new RemoteViews(c.getPackageName(), R.layout.wg_hr); tint(h, R.id.wg_line, col(colors, "line", 0xFFE6EBF2)); h.setOnClickFillInIntent(R.id.wg_row, new Intent()); out.add(1, h, 30); }
            }
            if (leaves) { out.gone(); continue; }
            RemoteViews v;
            if (k.equals("all") || ev) {
                JSONObject cal = cals != null ? cals.optJSONObject(r.optString("cal")) : null;
                int cc = col(cal, "c", 0xFFE6E9EF), cf = col(cal, "f", fg);
                boolean plan = r.optBoolean("plan");
                if (ev && evBefore && !past && !r.optString("gap").isEmpty()) { // Lücken vor Vergangenem zeigt auch die App nicht
                    RemoteViews g = new RemoteViews(c.getPackageName(), R.layout.wg_gap);
                    g.setTextViewText(R.id.wg_text, r.optString("gap")); g.setTextColor(R.id.wg_text, r.optLong("s") <= now ? fade(muted, bg, .4f) : muted); g.setOnClickFillInIntent(R.id.wg_text, new Intent());
                    out.add(key("gap", r), g, 20);
                }
                v = new RemoteViews(c.getPackageName(), ev ? R.layout.wg_ev : R.layout.wg_all);
                tint(v, R.id.wg_fill, plan ? bg : fade(cc, bg, o));
                v.setTextColor(R.id.wg_text, fade(cf, bg, plan ? .5f * o : o));
                if (ev) {
                    evBefore = true;
                    boolean live = !past && r.optLong("s") <= now;
                    int live0 = col(colors, "live", fg);
                    v.setViewVisibility(R.id.wg_edge, plan ? View.VISIBLE : View.GONE);
                    if (plan) tint(v, R.id.wg_edge, fade(col(cal, "dot", cf), bg, .6f * o));
                    v.setTextViewText(R.id.wg_t, r.optString("time")); v.setTextColor(R.id.wg_t, live ? live0 : fade(fg, bg, o));
                    v.setTextViewText(R.id.wg_dur, r.optString("dur")); v.setTextColor(R.id.wg_dur, fade(muted, bg, o));
                }
            } else {
                boolean imp = r.optBoolean("imp");
                int tb = col(colors, imp ? "imp" : "task", 0xFFE2E6ED), tf = col(colors, imp ? "impFg" : "taskFg", 0xFF2A3447), ring = col(colors, imp ? "impRing" : "ring", tf);
                v = new RemoteViews(c.getPackageName(), R.layout.wg_task);
                v.setViewVisibility(R.id.wg_time, loose ? View.GONE : View.VISIBLE); // ohne Uhrzeit: bis ganz nach links
                v.setTextViewText(R.id.wg_t, r.optString("time")); v.setTextColor(R.id.wg_t, fg);
                tint(v, R.id.wg_fill, ticked ? fade(tb, bg, .5f) : tb);
                v.setTextColor(R.id.wg_text, ticked ? fade(tf, bg, .5f) : tf);
                v.setInt(R.id.wg_text, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG | (ticked ? Paint.STRIKE_THRU_TEXT_FLAG : 0));
                v.setViewVisibility(R.id.wg_check, r.optString("id").isEmpty() ? View.GONE : View.VISIBLE);
                tint(v, R.id.wg_ring, ticked ? fade(ring, bg, .5f) : ring);
                v.setContentDescription(R.id.wg_check, data.optString("done") + ": " + r.optString("title"));
                v.setOnClickFillInIntent(R.id.wg_check, new Intent().putExtra(TaskActionReceiver.EXTRA_TASK, r.optString("id")).putExtra(TaskActionReceiver.EXTRA_OCC, r.optString("occ")));
            }
            v.setTextViewText(R.id.wg_text, r.optString("title"));
            v.setOnClickFillInIntent(R.id.wg_row, new Intent());
            v.setOnClickFillInIntent(R.id.wg_hit, new Intent().putExtra(WidgetActivity.EXTRA_URL, r.optString("url")));
            int in = r.optInt("depth") * step; // verschachtelt: eingerückt wie in der Agenda
            if (ev || k.equals("task")) v.setViewPadding(R.id.wg_indent, rtl ? 0 : in, 0, rtl ? in : 0, 0);
            if (ticked && key.equals(fading)) v = ListWidget.move(c, ListWidget.box(c, R.layout.wl_gone, v));
            out.add(key(k, r), v, ev ? 46 : k.equals("all") ? 40 : 33);
        }
        out.end();
        return out.count;
    }
    private static long key(String kind, JSONObject r) { return (kind + r.optString("url") + r.optString("time")).hashCode() * 31L + 7; }
}
