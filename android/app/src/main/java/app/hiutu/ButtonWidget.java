package app.hiutu;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONObject;

// Zwei Widgets mit je einem Knopf (1 × 1): Plus öffnet die App mit Eingabefenster, Mikrofon das Sprachfenster über dem Startbildschirm. Derselbe Knopf wie im Agenda-Widget (AgendaWidget.button)
public abstract class ButtonWidget extends AppWidgetProvider {
    public static class Plus extends ButtonWidget {}
    public static class Mic extends ButtonWidget {}

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { update(c); }

    static void update(Context c) { draw(c, Plus.class, R.layout.wb_plus, "plus"); draw(c, Mic.class, R.layout.wb_mic, "mic"); }

    private static void draw(Context c, Class<? extends ButtonWidget> type, int layout, String kind) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, type));
        if (ids.length == 0) return;
        JSONObject data = AgendaWidget.data(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        AgendaWidget.button(c, v, data, AgendaWidget.BTN, kind, "mic:full", "", "hiutu://new", 5);
        m.updateAppWidget(ids, v);
    }
}
