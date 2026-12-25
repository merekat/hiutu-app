package app.hiutu;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

// Mikrofon im Widget: das Sprachfenster der App über dem Startbildschirm. Dieselbe Seite wie in der App, nur durchsichtig; an der Brücke „HiutuOverlay“ erkennt sie das
// (index.html, js/overlay.js) und zeigt nur das Fenster. hide: Fenster ist zu, der Rest (Speichern, Widgets, Abgleich) läuft unsichtbar zu Ende; close: fertig
public class VoiceActivity extends BridgeActivity {
    static final String EXTRA_MODE = "mode"; // mic, mic:task (beginnt als Task), mic:full (Mikrofon-Widget: volle Größe, ohne Knopf)
    private static final long LIMIT_MS = 10000, ENTER_MS = 600;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean closing, ready;

    // Capacitor stellt sonst auf das deckende Design um (BridgeActivity) und malt dessen Farbe hinter die Seite (SystemBars)
    @Override public void setTheme(int id) { super.setTheme(R.style.AppTheme_Overlay); }

    @Override
    protected void onCreate(Bundle b) {
        MainActivity.plugins(this);
        super.onCreate(null);
        EdgeToEdge.enable(this);
        main.postDelayed(() -> ready = true, ENTER_MS); // falls onEnterAnimationComplete ausbleibt
    }

    // Manche Startbildschirme schieben das Fenster herein: So lange zeigt die Seite nichts, Knopf und Fenster erscheinen dann gleich an ihrem Platz
    @Override public void onEnterAnimationComplete() { super.onEnterAnimationComplete(); ready = true; }

    @SuppressLint("JavascriptInterface")
    @Override
    protected void load() {
        WebView w = findViewById(com.getcapacitor.android.R.id.webview);
        w.setBackgroundColor(Color.TRANSPARENT);
        w.addJavascriptInterface(new Port(), "HiutuOverlay");
        super.load();
    }

    // Noch einmal angetippt, während der letzte Rest lief: frisch beginnen
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (!closing || bridge == null) return;
        closing = ready = false; main.removeCallbacksAndMessages(null); main.postDelayed(() -> ready = true, ENTER_MS);
        bridge.getWebView().reload();
    }

    @Override
    public void onStart() { super.onStart(); SyncJob.appOpened(); }

    @Override
    public void onStop() { super.onStop(); SyncJob.appVisible = false; if (!closing) end(); } // weggewischt oder Startbildschirm: nichts hängen lassen

    private void end() { if (!isFinishing()) finishAndRemoveTask(); }

    private class Port {
        @JavascriptInterface public String mode() { String m = getIntent().getStringExtra(EXTRA_MODE); return m == null ? "mic" : m; }
        // Lage des angetippten Knopfs in der Seite (links,oben,rechts,unten in Bildschirmpunkten), leer = unbekannt
        @JavascriptInterface public String anchor() {
            android.graphics.Rect r = getIntent().getSourceBounds();
            if (r == null) return "";
            int[] o = new int[2]; findViewById(com.getcapacitor.android.R.id.webview).getLocationOnScreen(o);
            return (r.left - o[0]) + "," + (r.top - o[1]) + "," + (r.right - o[0]) + "," + (r.bottom - o[1]);
        }
        // Was Status- und Navigationsleiste von der Seite verdecken (oben,unten)
        @JavascriptInterface public String bars() {
            android.view.View w = findViewById(com.getcapacitor.android.R.id.webview), d = getWindow().getDecorView();
            androidx.core.view.WindowInsetsCompat all = androidx.core.view.ViewCompat.getRootWindowInsets(d);
            if (all == null) return "0,0";
            androidx.core.graphics.Insets s = all.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() | androidx.core.view.WindowInsetsCompat.Type.displayCutout());
            int[] o = new int[2]; w.getLocationInWindow(o);
            return Math.max(0, s.top - o[1]) + "," + Math.max(0, o[1] + w.getHeight() - (d.getHeight() - s.bottom));
        }
        @JavascriptInterface public boolean ready() { return ready; }
        @JavascriptInterface public boolean closing() { return closing; }
        @JavascriptInterface public void hide() { closing = true; main.post(() -> { moveTaskToBack(true); main.postDelayed(VoiceActivity.this::end, LIMIT_MS); }); }
        @JavascriptInterface public void close() { main.post(VoiceActivity.this::end); }
    }
}
