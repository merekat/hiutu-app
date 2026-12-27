package app.hiutu;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.widget.RemoteViewsCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

// Tasks-Widget: eine Liste wie im Reiter Tasks (sketch.html), „+ Neue Aufgabe“ (AddActivity), unten alle Listen als Punkte, darüber rechts die Knöpfe (AgendaWidget.buttons). Daten aus js/widget.js (lists, tasks).
// Listenwechsel (Tipp auf einen Punkt): Name, Punkt und Liste gibt es zweimal; die verdeckte Seite wird gefüllt und nach vorn geholt, die Animationen stehen im Layout (wl_tasks.xml).
// setDisplayedChild spielt sie bei jedem Aufruf ab, und Android wiederholt bei Teil-Aktualisierungen alle früheren Aufrufe. Darum steht es nur in der Fassung für den Wechsel (turn);
// kurz danach und bei jeder anderen Änderung geht eine ruhige Fassung hinaus, die beide Seiten gleich füllt und nichts umschaltet. So stimmt es auch, wenn der Startbildschirm neu startet.
// Abhaken und „Rückgängig“ teilt es sich mit dem Agenda-Widget. Stern und neue Tasks merkt es selbst, bis die App den Auftrag übernommen hat (settle).
public class ListWidget extends AppWidgetProvider {
    static final String KEY_STAR = "widget-star", KEY_NEW = "widget-new", GO = "app.hiutu.LIST_GO", HOME = "app.hiutu.LIST_HOME";
    private static final String KEY_SEL = "list-sel-", KEY_PAGE = "list-page-";
    private static final int[] NAME = { R.id.wl_name_a, R.id.wl_name_b }, MARK = { R.id.wl_mark_a, R.id.wl_mark_b }, PAGE = { R.id.wl_page_a, R.id.wl_page_b }, LIST = { R.id.wl_list_a, R.id.wl_list_b }, LAYOUT = { R.layout.wl_list_a, R.layout.wl_list_b };

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final long TURN_MS = 900; // Wechsel ist zu Ende gelaufen

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { home(c, Long.MAX_VALUE); update(c); }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (GO.equals(i.getAction())) select(c, i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0), i.getStringExtra(TaskActionReceiver.EXTRA_LIST));
        if (HOME.equals(i.getAction())) home(c, i.getLongExtra("due", Long.MAX_VALUE));
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = TaskAlarms.prefs(c).edit();
        for (int id : ids) e.remove(KEY_SEL + id).remove(KEY_PAGE + id);
        e.apply();
    }

    static void select(Context c, int id, String list) {
        if (list == null || list.equals(selected(c, id, AgendaWidget.data(c)))) return;
        SharedPreferences p = TaskAlarms.prefs(c);
        p.edit().putString(KEY_SEL + id, list).putInt(KEY_PAGE + id, 1 - p.getInt(KEY_PAGE + id, 0)).apply();
        Context app = c.getApplicationContext();
        AppWidgetManager.getInstance(app).updateAppWidget(id, build(app, id, true));
        main.removeCallbacksAndMessages(null);
        main.postDelayed(() -> update(app), TURN_MS);
        home(app, Long.MAX_VALUE);
    }

    // Nach dem Entsperren steht das Widget auf „Wichtig“: Sobald das Handy gesperrt ist, wird die Auswahl vergessen. Das Entsperren selbst meldet Android nur laufenden Apps.
    // Darum hört die App mit, solange sie lebt, und sieht sonst alle 30 Sekunden nach, aber nur bei gewählter anderer Liste und ohne das Handy zu wecken (im Schlaf kommt der Blick erst beim Einschalten des Displays: An der Verspätung ist er zu erkennen, auch wenn schon wieder entsperrt ist)
    private static final long LOOK_MS = 30000, LATE_MS = 5000;
    private static BroadcastReceiver lock;
    private static void home(Context ctx, long due) {
        Context c = ctx.getApplicationContext();
        List<String> picked = new ArrayList<>();
        for (String k : TaskAlarms.prefs(c).getAll().keySet()) if (k.startsWith(KEY_SEL)) picked.add(k);
        if (picked.isEmpty()) return;
        if (due != Long.MAX_VALUE && SystemClock.elapsedRealtime() > due + LATE_MS || c.getSystemService(KeyguardManager.class).isKeyguardLocked() || !c.getSystemService(PowerManager.class).isInteractive()) { forget(c, picked); return; }
        if (lock == null) {
            lock = new BroadcastReceiver() { @Override public void onReceive(Context x, Intent i) {
                List<String> all = new ArrayList<>();
                for (String k : TaskAlarms.prefs(c).getAll().keySet()) if (k.startsWith(KEY_SEL)) all.add(k);
                if (!all.isEmpty()) forget(c, all);
            } };
            c.registerReceiver(lock, new IntentFilter(Intent.ACTION_SCREEN_OFF)); // kommt nur vom System
        }
        long at = SystemClock.elapsedRealtime() + LOOK_MS;
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, ListWidget.class).setAction(HOME).putExtra("due", at), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        try { am.setExact(AlarmManager.ELAPSED_REALTIME, at, pi); } catch (RuntimeException e) { try { am.set(AlarmManager.ELAPSED_REALTIME, at, pi); } catch (RuntimeException ignored) {} }
    }
    private static void forget(Context c, List<String> keys) {
        SharedPreferences.Editor e = TaskAlarms.prefs(c).edit();
        for (String k : keys) e.remove(k);
        e.apply();
        update(c);
    }

    // Offene Liste dieses Widgets; ohne Auswahl „Wichtig“ (Platz 0)
    static String selected(Context c, int id, JSONObject data) {
        String s = TaskAlarms.prefs(c).getString(KEY_SEL + id, "");
        JSONArray l = data.optJSONArray("lists");
        for (int i = 0; l != null && i < l.length(); i++) if (l.optJSONObject(i).optString("n").equals(s)) return s;
        return l == null || l.length() == 0 ? "" : l.optJSONObject(0).optString("n");
    }

    static void update(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, ListWidget.class))) m.updateAppWidget(id, build(c, id, false));
    }

    // ---------- Was die App noch nicht übernommen hat ----------
    private static JSONObject stars(Context c) { try { return new JSONObject(TaskAlarms.prefs(c).getString(KEY_STAR, "{}")); } catch (Exception e) { return new JSONObject(); } }
    private static JSONArray fresh(Context c) { try { return new JSONArray(TaskAlarms.prefs(c).getString(KEY_NEW, "[]")); } catch (Exception e) { return new JSONArray(); } }

    static synchronized void star(Context c, String task, boolean on) {
        JSONObject s = stars(c);
        try { s.put(task, on); } catch (Exception ignored) {}
        TaskAlarms.prefs(c).edit().putString(KEY_STAR, s.toString()).apply();
        update(c);
    }

    static synchronized void added(Context c, String id, String title, String list, boolean imp) {
        JSONArray a = fresh(c), n = new JSONArray();
        try { n.put(new JSONObject().put("id", id).put("title", title).put("l", list).put("imp", imp).put("occ", "").put("url", "hiutu://task?tab=plan&id=" + id + "&occ=")); } catch (Exception ignored) {}
        for (int i = 0; i < a.length(); i++) n.put(a.opt(i)); // Neues steht vorn, wie in der App
        TaskAlarms.prefs(c).edit().putString(KEY_NEW, n.toString()).apply();
        update(c);
    }

    // Neuer Stand aus der App: nur behalten, was noch in der Warteschlange liegt. true, wenn dabei etwas weggefallen ist (dann neu zeichnen)
    static synchronized boolean settle(Context c) {
        JSONObject s = stars(c), s2 = new JSONObject();
        JSONArray n = fresh(c), n2 = new JSONArray();
        if (s.length() + n.length() == 0) return false;
        try {
            JSONArray q = new JSONArray(TaskAlarms.prefs(c).getString(TaskAlarms.KEY_QUEUE, "[]"));
            for (int i = 0; i < q.length(); i++) {
                JSONObject o = q.optJSONObject(i); if (o == null) continue;
                String k = o.optString("task"), act = o.optString("act");
                if (act.endsWith("star") && s.has(k)) s2.put(k, s.opt(k));
                if (act.equals("add")) for (int j = 0; j < n.length(); j++) if (n.optJSONObject(j).optString("id").equals(k)) n2.put(n.opt(j));
            }
        } catch (Exception ignored) {}
        TaskAlarms.prefs(c).edit().putString(KEY_STAR, s2.toString()).putString(KEY_NEW, n2.toString()).apply();
        return s2.length() + n2.length() != s.length() + n.length();
    }

    // ---------- Zeichnen ----------
    // Freier Platz unter der letzten Zeile (px): so viel, dass ganz nach unten gescrollt oben eine ganze Zeile steht statt einer angeschnittenen. Höhen wie in wl_tasks.xml und wl_row.xml
    private static int foot(Context c, int id) {
        android.content.res.Resources r = c.getResources();
        boolean land = r.getConfiguration().orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        int h = AppWidgetManager.getInstance(c).getAppWidgetOptions(id).getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        float dp = r.getDisplayMetrics().density;
        int row = Math.round(38 * dp), room = Math.round(h * dp) - Math.round(12 * dp) - Math.round(30 * dp) - row - Math.round(66 * dp);
        return h == 0 || room < row ? Math.round(8 * dp) : room % row;
    }
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { update(c); } // Größe geändert
    private static RemoteViews build(Context c, int id, boolean turn) {
        JSONObject data = AgendaWidget.data(c), colors = data.optJSONObject("colors");
        JSONArray lists = data.optJSONArray("lists");
        int bg = AgendaWidget.col(colors, "bg", 0xFFF8FAFD), fg = AgendaWidget.col(colors, "fg", 0xFF1D2B45), accent = AgendaWidget.col(colors, "accent", 0xFF4471C4), p = TaskAlarms.prefs(c).getInt(KEY_PAGE + id, 0);
        String sel = selected(c, id, data), title = c.getString(R.string.wl_name);
        int mark = R.drawable.wl_point, markCol = accent;
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wl_tasks);
        v.setInt(android.R.id.background, "setLayoutDirection", data.optBoolean("rtl") ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        AgendaWidget.tint(v, R.id.wg_bg, bg);
        v.setOnClickPendingIntent(android.R.id.background, AgendaWidget.tap(c, 4, new Intent().putExtra(WidgetActivity.EXTRA_URL, "hiutu://tasks"))); // leere Fläche: App im Reiter Tasks
        v.removeAllViews(R.id.wl_dots);
        for (int i = 0; lists != null && i < lists.length(); i++) {
            JSONObject l = lists.optJSONObject(i);
            boolean on = l.optString("n").equals(sel);
            int lc = AgendaWidget.col(l, "c", accent), icon = i == 0 ? R.drawable.wg_star_on : R.drawable.wl_point;
            RemoteViews d = new RemoteViews(c.getPackageName(), R.layout.wl_dot);
            d.setImageViewResource(R.id.wl_dot_i, icon);
            AgendaWidget.tint(d, R.id.wl_dot_i, lc);
            if (on) { d.setViewVisibility(R.id.wl_dot_bg, View.VISIBLE); AgendaWidget.tint(d, R.id.wl_dot_bg, AgendaWidget.fade(lc, bg, .22f)); title = l.optString("t"); mark = icon; markCol = lc; }
            d.setContentDescription(R.id.wl_dot, l.optString("t"));
            Intent go = new Intent(c, ListWidget.class).setAction(GO).setData(Uri.parse("hiutu://list/" + id + "/" + i)).addFlags(Intent.FLAG_RECEIVER_FOREGROUND).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra(TaskActionReceiver.EXTRA_LIST, l.optString("n"));
            d.setOnClickPendingIntent(R.id.wl_dot, PendingIntent.getBroadcast(c, 0, go, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            v.addView(R.id.wl_dots, d);
        }
        PendingIntent open = AgendaWidget.tap(c, 1000 + id, new Intent().putExtra(WidgetActivity.EXTRA_URL, "hiutu://tasks?list=" + Uri.encode(sel))); // Name und Punkt: gleich diese Liste aufgeklappt
        if (turn) { v.removeAllViews(PAGE[p]); v.addView(PAGE[p], new RemoteViews(c.getPackageName(), LAYOUT[p])); } // neu eingehängt: nur dann erscheinen die Zeilen nacheinander
        boolean rtl = data.optBoolean("rtl"); float dp = c.getResources().getDisplayMetrics().density;
        int start = Math.round(9 * dp), end = Math.round(12 * dp), foot = foot(c, id);
        for (int k = 0; k < 2; k++) {
            if (turn && k != p) continue; // blendet gerade mit altem Inhalt aus
            v.setImageViewResource(MARK[k], mark); AgendaWidget.tint(v, MARK[k], markCol);
            v.setTextViewText(NAME[k], title); v.setTextColor(NAME[k], fg);
            v.setOnClickPendingIntent(NAME[k], open); v.setOnClickPendingIntent(MARK[k], open);
            RemoteViewsCompat.RemoteCollectionItems.Builder items = new RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(4);
            rows(c, items, data, sel, bg, fg);
            if (foot > 0) items.addItem(4, AgendaWidget.foot(c, foot, new Intent().putExtra(WidgetActivity.EXTRA_URL, "hiutu://tasks")));
            RemoteViewsCompat.setRemoteAdapter(c, v, id, LIST[k], items.build());
            v.setPendingIntentTemplate(LIST[k], AgendaWidget.rowTap(c));
            v.setViewPadding(LIST[k], rtl ? end : start, 0, rtl ? start : end, 0);
        }
        if (turn) { v.setDisplayedChild(R.id.wl_marks, p); v.setDisplayedChild(R.id.wl_names, p); v.setDisplayedChild(R.id.wl_pages, p); }
        boolean btn = AgendaWidget.buttons(c, v, data, "list", "mic", "mic:task", "hiutu://search?tab=tasks", "hiutu://new?list=" + Uri.encode(sel), 2000 + id, 7);
        v.setViewVisibility(R.id.wl_room, btn ? View.VISIBLE : View.GONE);
        int muted = AgendaWidget.col(colors, "muted", 0xFF7A8699);
        AgendaWidget.tint(v, R.id.wl_add_i, muted); v.setTextViewText(R.id.wl_add_t, data.optString("add")); v.setTextColor(R.id.wl_add_t, muted);
        // veränderbar: Nur dann reicht der Startbildschirm mit, wo auf dem Bildschirm die Zeile liegt (getSourceBounds)
        v.setOnClickPendingIntent(R.id.wl_add, PendingIntent.getActivity(c, id, new Intent(c, AddActivity.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION), PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)));
        AgendaWidget.undoPill(c, v, data, "list");
        return v;
    }

    private static void rows(Context c, RemoteViewsCompat.RemoteCollectionItems.Builder out, JSONObject data, String sel, int bg, int fg) {
        JSONObject colors = data.optJSONObject("colors"), stars = stars(c), done = AgendaWidget.done(c);
        JSONArray old = data.optJSONArray("tasks"), neu = fresh(c), lists = data.optJSONArray("lists");
        boolean meta = lists == null || lists.length() == 0 || lists.optJSONObject(0).optString("n").equals(sel);
        java.util.Set<String> seen = new java.util.HashSet<>();
        List<JSONObject> imp = new ArrayList<>(), rest = new ArrayList<>();
        for (JSONArray a : new JSONArray[] { neu, old }) for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            if (t == null || !seen.add(t.optString("id"))) continue;
            boolean on = stars.has(t.optString("id")) ? stars.optBoolean(t.optString("id")) : t.optBoolean("imp");
            if (meta ? !on : !t.optString("l").equals(sel)) continue;
            String key = t.optString("id") + "|" + t.optString("occ");
            if (done.has(key) && !key.equals(AgendaWidget.fresh) && !key.equals(AgendaWidget.closing) && !t.optBoolean("rep")) continue; // abgehakt; wiederkehrende bleiben stehen wie in der App
            (on ? imp : rest).add(t);
        }
        int n = imp.size();
        imp.addAll(rest);
        RemoteViews prev = null; // Inhalt des vorigen Platzes, sobald die Lücke darüber liegt
        boolean below = false, any = false;
        for (int i = 0; i < imp.size(); i++) {
            JSONObject t = imp.get(i);
            String key = t.optString("id") + "|" + t.optString("occ");
            long rid = t.optString("id").hashCode() * 31L + 3;
            boolean rep = t.optBoolean("rep");
            if (!rep && key.equals(AgendaWidget.closing) && done.has(key)) { below = true; prev = new RemoteViews(c.getPackageName(), R.layout.wl_blank); continue; }
            any = true;
            if (below) { RemoteViews now = row(c, data, t, i < n, bg, fg, false); out.addItem(rid, move(c, box(c, R.layout.wl_up_out, prev), box(c, R.layout.wl_up_in, now))); prev = now; }
            else if (!rep && key.equals(AgendaWidget.fading)) out.addItem(rid, move(c, box(c, R.layout.wl_gone, row(c, data, t, i < n, bg, fg, false))));
            else out.addItem(rid, row(c, data, t, i < n, bg, fg, true));
        }
        if (below && any) out.addItem(2, move(c, box(c, R.layout.wl_up_out, prev))); // der letzte Platz leert sich, erst danach fällt er weg
        if (any) return;
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wl_none);
        v.setTextViewText(R.id.wg_text, lists != null ? data.optString("none") : c.getString(R.string.wg_open));
        v.setTextColor(R.id.wg_text, AgendaWidget.col(colors, "muted", 0xFF7A8699));
        v.setOnClickFillInIntent(R.id.wg_text, new Intent().putExtra(WidgetActivity.EXTRA_URL, "hiutu://tasks"));
        out.addItem(1, v);
    }

    // Platz in Bewegung: jeder Inhalt steckt in einer frisch eingehängten Hülle, die ihre Animation von selbst abspielt
    static RemoteViews move(Context c, RemoteViews... boxes) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wl_row_up);
        v.removeAllViews(R.id.wl_move);
        for (RemoteViews b : boxes) v.addView(R.id.wl_move, b);
        return v;
    }

    static RemoteViews box(Context c, int layout, RemoteViews row) { RemoteViews v = new RemoteViews(c.getPackageName(), layout); v.addView(R.id.wl_box, row); return v; }

    // Eine Zeile; live = antippbar (nicht während der Bewegung)
    private static RemoteViews row(Context c, JSONObject data, JSONObject t, boolean on, int bg, int fg, boolean live) {
        JSONObject colors = data.optJSONObject("colors");
        JSONArray lists = data.optJSONArray("lists");
        String id = t.optString("id"), occ = t.optString("occ");
        boolean ticked = AgendaWidget.isDone(c, id, occ) && (id + "|" + occ).equals(AgendaWidget.fresh);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.wl_row);
        v.setTextViewText(R.id.wg_text, t.optString("title"));
        v.setTextColor(R.id.wg_text, ticked ? AgendaWidget.fade(fg, bg, .5f) : fg);
        v.setInt(R.id.wg_text, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG | (ticked ? Paint.STRIKE_THRU_TEXT_FLAG : 0));
        v.setViewVisibility(R.id.wg_star_i, ticked ? View.INVISIBLE : View.VISIBLE);
        v.setImageViewResource(R.id.wg_star_i, on ? R.drawable.wg_star_on : R.drawable.wg_star_off);
        AgendaWidget.tint(v, R.id.wg_star_i, on && lists != null ? AgendaWidget.col(lists.optJSONObject(0), "c", fg) : AgendaWidget.col(colors, "starOff", 0xFFB9C2D0));
        int ink = AgendaWidget.col(colors, "ink", fg);
        AgendaWidget.tint(v, R.id.wg_ring, ticked ? AgendaWidget.fade(ink, bg, .5f) : ink);
        if (!live) return v;
        v.setContentDescription(R.id.wg_star, data.optString("star") + ": " + t.optString("title"));
        v.setContentDescription(R.id.wg_check, data.optString("done") + ": " + t.optString("title"));
        v.setOnClickFillInIntent(R.id.wg_hit, new Intent().putExtra(WidgetActivity.EXTRA_URL, t.optString("url")));
        v.setOnClickFillInIntent(R.id.wg_star, new Intent().putExtra(TaskActionReceiver.EXTRA_TASK, id).putExtra(WidgetActivity.EXTRA_STAR, !on));
        v.setOnClickFillInIntent(R.id.wg_check, new Intent().putExtra(TaskActionReceiver.EXTRA_TASK, id).putExtra(TaskActionReceiver.EXTRA_OCC, occ).putExtra(WidgetActivity.EXTRA_IN, "list"));
        return v;
    }
}
