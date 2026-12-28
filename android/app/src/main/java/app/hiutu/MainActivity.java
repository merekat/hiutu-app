package app.hiutu;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Eigene Plugins, auch für das Sprachfenster über dem Startbildschirm (VoiceActivity)
    static void plugins(BridgeActivity a) {
        a.registerPlugin(OverlayPlugin.class); // eigenes Plugin (Links in Apps, applinks.js)
        a.registerPlugin(IcsFilePlugin.class); // eigenes Plugin (Kalenderdateien öffnen, icsin.js)
        a.registerPlugin(ContactsPlugin.class); // eigenes Plugin (Personen im Titel, contacts.js)
        a.registerPlugin(CopyPlugin.class); // eigenes Plugin (Zwischenablage, detail.js)
        a.registerPlugin(SpeechPlugin.class); // eigenes Plugin (Spracheingabe: Androids Spracherkennung, dictate.js)
        a.registerPlugin(TaskAlarmsPlugin.class); // eigenes Plugin (Tasks mit Uhrzeit: Alarme und Knöpfe, notify.js)
        a.registerPlugin(TeamupPlugin.class); // eigenes Plugin (direkt anmelden, Beta, tubook.js)
        a.registerPlugin(BtwbPlugin.class); // eigenes Plugin (Anmeldung bei Beyond the Whiteboard, btwb.js)
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        plugins(this);
        // Von Android wiederhergestellt oder über „Letzte Apps“ geöffnet: der alte Auftrag (Meldung, Widget) ist erledigt, sonst ginge dasselbe Fenster noch einmal auf
        if (savedInstanceState != null || (getIntent().getFlags() & android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) setIntent(new android.content.Intent(this, MainActivity.class));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        alive = true; pending = null; soft = getWindow().getAttributes().softInputMode;
        SyncJob.ensure(this); // Abgleich im Hintergrund
    }

    // Offenes Fenster (Infofenster, Menü) beim Verlassen der App: Kommt sie über ein Widget oder eine Meldung zurück, bleibt die Seite unsichtbar, bis das neue Fenster steht. Sonst blitzte das alte noch auf
    static volatile String pending; // Adresse vom Plus im Widget, die beim Zurückkommen ausgeführt wird (WidgetActivity)
    private static boolean alive;
    static boolean keeps() { return alive && layerOpen && layerKeep; }
    static volatile boolean layerOpen, layerKeep; // layerKeep: Fenster für einen neuen Eintrag oder ungespeicherte Eingabe offen, beim Plus bleibt es sichtbar
    @Override
    protected void onNewIntent(android.content.Intent i) {
        if (layerOpen && bridge != null && i.getData() != null && "hiutu".equals(i.getData().getScheme()) && !(layerKeep && "new".equals(i.getData().getHost()))) {
            android.webkit.WebView w = bridge.getWebView();
            w.setAlpha(.004f); // nicht 0: sonst zeichnet Android die Seite gar nicht und beim Einblenden stünde kurz ihr altes Bild da
            w.clearFocus(); // sonst klappt die Tastatur des alten Fensters noch auf
            getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN | (soft & ~android.view.WindowManager.LayoutParams.SOFT_INPUT_MASK_STATE));
            w.removeCallbacks(late);
            w.postDelayed(late, 4000); // falls sich die Seite nicht meldet. Nach längerer Pause reagiert sie mitunter erst nach über einer Sekunde
        }
        super.onNewIntent(i);
    }
    @Override
    public void onRestart() {
        super.onRestart();
        String url = pending; pending = null;
        if (url != null) onNewIntent(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)));
    }
    @Override
    public void onDestroy() { alive = false; layerOpen = false; super.onDestroy(); }
    private final Runnable late = this::show;
    private int soft; // Tastatur-Verhalten aus dem Manifest
    // Die Seite meldet, dass das neue Fenster steht (TaskAlarmsPlugin.layer): erst zeigen, wenn es auch gezeichnet ist
    void reveal() {
        layerOpen = false;
        android.webkit.WebView w = bridge.getWebView();
        if (w.getAlpha() < .01f) w.postVisualStateCallback(0, new android.webkit.WebView.VisualStateCallback() { @Override public void onComplete(long id) { w.postOnAnimation(MainActivity.this::show); } });
    }
    private void show() {
        android.webkit.WebView w = bridge.getWebView();
        w.removeCallbacks(late);
        getWindow().setSoftInputMode(soft);
        if (w.getAlpha() < .01f) w.animate().alpha(1f).setDuration(120).start();
    }

    @Override
    public void onStart() { super.onStart(); AgendaWidget.update(this); ListWidget.update(this); SyncJob.appOpened(); if (TaskAlarms.summaryActive(this)) TaskAlarms.summary(this, 0); } // eine angetippte Meldung ist weg: Sammelmeldung anpassen. Widget neu zeichnen: nach „Beenden erzwingen“ sind seine Tipp-Ziele weg

    @Override
    public void onStop() { super.onStop(); SyncJob.appVisible = false; }
}
