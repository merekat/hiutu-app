package app.hiutu;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import org.json.JSONArray;
import org.json.JSONObject;

// „+ Neue Aufgabe“ im Tasks-Widget: Ein Widget kann kein Textfeld enthalten; darum liegt hier eins genau über der angetippten Zeile, sonst ist nichts zu sehen und die App lädt nicht.
// Wie in der App (startAdd in tasks.js) legt auch ein Tipp daneben an, „Zurück“ verwirft. Der Task geht als Auftrag „add“ an die App (applyTaskAction), das Widget zeigt ihn sofort (ListWidget.added)
public class AddActivity extends Activity {
    private JSONObject data;
    private JSONArray lists;
    private String sel;
    private EditText in;
    private View row;
    private boolean sent, ready; // ready: Android hat das Fenster fertig hereinbewegt

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        data = AgendaWidget.data(this); lists = data.optJSONArray("lists");
        if (lists == null) { finish(); return; } // App noch nie geöffnet
        sel = ListWidget.selected(this, getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0), data);
        Rect at = getIntent().getSourceBounds(); // vom Startbildschirm; fehlt es, steht das Feld über der Tastatur
        if (at == null) { android.util.DisplayMetrics m = getResources().getDisplayMetrics(); at = new Rect(Math.round(14 * m.density), m.heightPixels, m.widthPixels - Math.round(14 * m.density), m.heightPixels + Math.round(36 * m.density)); }
        final Rect r0 = at;
        JSONObject colors = data.optJSONObject("colors");
        float dp = getResources().getDisplayMetrics().density;
        FrameLayout root = new FrameLayout(this), row = new FrameLayout(this);
        this.row = row;
        root.setLayoutDirection(data.optBoolean("rtl") ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        row.setBackgroundColor(AgendaWidget.col(colors, "bg", 0xFFF8FAFD)); // verdeckt die Zeile des Widgets
        GradientDrawable box = new GradientDrawable();
        box.setColor(AgendaWidget.col(colors, "sheet", 0xFFFFFFFF)); box.setCornerRadius(10 * dp); box.setStroke(Math.round(1.5f * dp), AgendaWidget.col(colors, "accent", 0xFF4471C4));
        in = new EditText(this);
        in.setBackground(box); in.setSingleLine(true); in.setIncludeFontPadding(false); in.setGravity(Gravity.CENTER_VERTICAL | Gravity.START); in.setTextSize(14);
        in.setPaddingRelative(Math.round(38 * dp), 0, Math.round(10 * dp), 0); // Text genau dort, wo „Neue Aufgabe“ stand
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES | InputType.TYPE_TEXT_FLAG_AUTO_CORRECT); in.setImeOptions(EditorInfo.IME_ACTION_DONE);
        in.setHint(data.optString("add")); in.setTextColor(AgendaWidget.col(colors, "fg", 0xFF1D2B45)); in.setHintTextColor(AgendaWidget.col(colors, "muted", 0xFF7A8699));
        in.setOnEditorActionListener((v, act, e) -> { if (act == EditorInfo.IME_ACTION_DONE || e != null && e.getAction() == android.view.KeyEvent.ACTION_DOWN) submit(); return true; });
        row.addView(in, new FrameLayout.LayoutParams(-1, -1));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(at.width(), at.height(), Gravity.TOP | Gravity.LEFT);
        root.addView(row, lp);
        row.setVisibility(View.INVISIBLE);
        setContentView(root);
        getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);
        root.setOnClickListener(x -> submit());
        Runnable place = () -> { // Lage auf dem Bildschirm in Lage im Fenster; verdeckt die Tastatur die Zeile, rückt das Feld über sie
            int[] o = new int[2]; root.getLocationOnScreen(o);
            int ime = 0;
            if (Build.VERSION.SDK_INT >= 30 && root.getRootWindowInsets() != null) ime = root.getRootWindowInsets().getInsets(WindowInsets.Type.ime()).bottom;
            row.setX(r0.left - o[0]);
            float y = Math.min(r0.top - o[1], root.getHeight() - ime - r0.height() - 8 * dp);
            if (row.getVisibility() != View.VISIBLE) {
                row.setY(y);
                if (ready) { row.setVisibility(View.VISIBLE); box.setAlpha(0); android.animation.ObjectAnimator.ofInt(box, "alpha", 0, 255).setDuration(200).start(); }
            } else row.animate().y(y).setDuration(180).start();
        };
        root.addOnLayoutChangeListener((v, l, t, r, bt, ol, ot, or, ob) -> { if (bt - t != ob - ot) root.post(place); });
        root.setOnApplyWindowInsetsListener((v, i) -> { root.post(place); return i; });
        show = () -> { if (!ready) { ready = true; place.run(); } };
        root.postDelayed(show, 700); // falls Android das Ende nicht meldet
        in.requestFocus();
    }

    // Manche Startbildschirme schieben das Fenster von unten herein: So lange bleibt das Feld unsichtbar und erscheint dann gleich an seinem Platz
    private Runnable show;
    @Override
    public void onEnterAnimationComplete() { super.onEnterAnimationComplete(); if (show != null) show.run(); }

    private void submit() {
        String title = in.getText().toString().trim();
        if (sent) return;
        if (!title.isEmpty()) {
            sent = true;
            String id = "t" + System.currentTimeMillis();
            boolean meta = lists.optJSONObject(0).optString("n").equals(sel); // „Wichtig“ ist nur eine Sicht: landet mit Stern in der ersten Liste
            ListWidget.added(this, id, title, meta && lists.length() > 1 ? lists.optJSONObject(1).optString("n") : sel, meta);
            sendBroadcast(new Intent(this, TaskActionReceiver.class).putExtra(TaskAlarms.EXTRA_ACT, "add").putExtra(TaskActionReceiver.EXTRA_TASK, id).putExtra(TaskActionReceiver.EXTRA_OCC, "").putExtra(TaskActionReceiver.EXTRA_TITLE, title).putExtra(TaskActionReceiver.EXTRA_LIST, sel));
        }
        finish();
    }

    @Override
    public void finish() { if (row != null) row.setVisibility(View.INVISIBLE); super.finish(); overridePendingTransition(0, 0); }
}
