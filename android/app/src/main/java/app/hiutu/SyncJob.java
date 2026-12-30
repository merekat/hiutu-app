package app.hiutu;

import android.annotation.SuppressLint;
import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.InputStream;
import java.util.Collections;
import java.util.Map;
import org.json.JSONObject;

// Abgleich im Hintergrund (Phase 5): Android startet den Auftrag etwa alle 15 Minuten, auch wenn Hiutu zu ist. Er lädt die App in eine unsichtbare WebView
// unter derselben Adresse wie die Hülle (https://localhost): gleicher Speicher, gleiche Anmeldung, gleiche Planung, keine doppelte Logik.
// Capacitor selbst braucht eine Activity; darum ersetzt SHIM die zwei Plugins, die notify.js zum Planen braucht, und das HTTP für abonnierte Kalender (ical.js fetchIcal). Den Ablauf steuert js/background.js.
public class SyncJob extends JobService {
    static final int JOB_ID = 5005;
    static final long PERIOD_MS = 15 * 60000L, LIMIT_MS = 90000L;
    static final String HOST = "localhost";
    static volatile boolean appVisible = false; // MainActivity: offen gleicht die App selbst ab
    static SyncJob running;

    private static final String SHIM = "if (location.origin === 'https://localhost' && window === top) { const ok = v => Promise.resolve(v), no = () => ok({}), wait = {}; let n = 0;"
        + " window.hiutuHttp = (id, status, data) => { wait[id]({ status, data }); delete wait[id]; }; window.Capacitor = { isNativePlatform: () => true, Plugins: {"
        + " LocalNotifications: { checkPermissions: () => ok({ display: HiutuBg.granted() ? 'granted' : 'denied' }), requestPermissions: () => ok({ display: 'denied' }), getPending: () => ok({ notifications: [] }), cancel: no, schedule: no, createChannel: no, registerActionTypes: no, addListener: no },"
        + " CapacitorHttp: { get: x => new Promise(r => { wait[++n] = r; HiutuBg.get(n, x.url); }) },"
        + " TaskAlarms: { schedule: x => { HiutuBg.schedule(JSON.stringify(x)); return ok({}); }, widget: x => { HiutuBg.widget(JSON.stringify(x)); return ok({}); }, takeQueue: () => ok({ actions: JSON.parse(HiutuBg.takeQueue()) }) },"
        + " Teamup: { request: x => new Promise(r => { wait[++n] = v => r({ status: v.status, text: v.data }); HiutuBg.teamup(n, JSON.stringify(x)); }) } } }; }";

    final Handler main = new Handler(Looper.getMainLooper());
    JobParameters params;
    private WebView web;

    static void ensure(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        JobInfo p = js.getPendingJob(JOB_ID);
        if (p != null && p.getIntervalMillis() == PERIOD_MS) return; // neu eintragen würde die Wartezeit von vorn beginnen lassen
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, SyncJob.class)).setPeriodic(PERIOD_MS).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }

    // App wird geöffnet: Sie übernimmt, der Auftrag hört auf
    static void appOpened() { appVisible = true; SyncJob j = running; if (j != null) j.finish("{\"res\":\"App geöffnet\"}"); }

    @Override
    public boolean onStartJob(JobParameters p) {
        if (appVisible || BookJob.active) return false;
        running = this;
        return begin(p);
    }

    boolean begin(JobParameters p) {
        params = p;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) { finish("{\"res\":\"WebView zu alt\"}"); return false; }
        try { load(); } catch (Exception e) { finish("{\"res\":\"Start: " + e.getClass().getSimpleName() + "\"}"); return false; }
        main.postDelayed(() -> finish("{\"res\":\"Zeit abgelaufen\"}"), LIMIT_MS);
        return true;
    }
    // Für BookJob: was zu tun ist (leer = Abgleich), das Ergebnis und was nach dem Ende kommt
    String job() { return ""; }
    void booked(String json) {}
    void ended() {}

    @Override
    public boolean onStopJob(JobParameters p) { finish("{\"res\":\"von Android beendet: " + (android.os.Build.VERSION.SDK_INT >= 31 ? p.getStopReason() : 0) + "\"}"); return false; }

    @SuppressLint("SetJavaScriptEnabled")
    private void load() {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Port(web), "HiutuBg");
        WebViewCompat.addDocumentStartJavaScript(web, SHIM, Collections.singleton("https://localhost"));
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.i("HiutuSync", m.message()); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? asset(r.getUrl().getPath()) : null; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); } // nur die eigene Seite: sie bekommt die Brücke
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { finish("{\"res\":\"WebView beendet\"}"); return true; }
        });
        web.measure(View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(800, View.MeasureSpec.EXACTLY));
        web.layout(0, 0, 400, 800);
        web.loadUrl("https://localhost/");
        web.onPause(); // Seite gilt als verborgen: nicht zeichnen, Skripte laufen weiter
    }

    private WebResourceResponse asset(String path) {
        if (path == null || path.equals("/")) path = "/index.html";
        String ext = path.substring(path.lastIndexOf('.') + 1);
        Map<String, String> types = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "svg", "image/svg+xml", "png", "image/png");
        try {
            InputStream in = getAssets().open("public" + path);
            return new WebResourceResponse(types.getOrDefault(ext, "application/octet-stream"), "png".equals(ext) ? null : "utf-8", in);
        } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0])); }
    }

    void finish(String json) {
        if (Looper.myLooper() != Looper.getMainLooper()) { main.post(() -> finish(json)); return; }
        if (params == null) return;
        JobParameters p = params; params = null; if (running == this) running = null;
        main.removeCallbacksAndMessages(null);
        android.util.Log.i("HiutuSync", json); // Ergebnis, nur im Logcat
        if (web != null) { web.destroy(); web = null; }
        jobFinished(p, false);
        ended();
    }

    private class Port {
        private final WebView own;
        Port(WebView w) { own = w; }
        @JavascriptInterface public boolean granted() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }
        @JavascriptInterface public String job() { return SyncJob.this.job(); }
        @JavascriptInterface public void booked(String json) { main.post(() -> SyncJob.this.booked(json)); }
        @JavascriptInterface public String takeQueue() { return TaskAlarms.takeQueue(SyncJob.this).toString(); }
        @JavascriptInterface public void schedule(String json) {
            if (params == null) return; // schon beendet, die offene App plant selbst
            try { TaskAlarms.accept(SyncJob.this, new JSONObject(json), false); } catch (Exception e) { android.util.Log.w("HiutuSync", e); }
        }
        @JavascriptInterface public void widget(String json) {
            if (params == null) return;
            try { AgendaWidget.accept(SyncJob.this, new JSONObject(json)); } catch (Exception e) { android.util.Log.w("HiutuSync", e); }
        }
        // Adresse ohne CORS lesen (abonnierte Kalender); status 0 = nicht erreichbar
        @JavascriptInterface public void get(int id, String url) {
            new Thread(() -> {
                int status = 0; String text = "";
                try {
                    if (!url.startsWith("https://") && !url.startsWith("http://")) throw new java.io.IOException("Adresse");
                    java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(20000);
                    try {
                        status = c.getResponseCode();
                        if (status < 400) try (InputStream in = c.getInputStream()) {
                            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16384];
                            for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > 20_000_000) throw new java.io.IOException("zu groß"); }
                            text = out.toString("UTF-8");
                        }
                    } finally { c.disconnect(); }
                } catch (Exception e) { status = 0; text = ""; }
                answer(id, status, text);
            }).start();
        }
        // Anfrage an Teamup mit der Anmeldung aus der App (tubook.js): dieselbe wie TeamupPlugin.request
        @JavascriptInterface public void teamup(int id, String json) {
            new Thread(() -> {
                try {
                    JSONObject x = new JSONObject(json), h = x.optJSONObject("headers");
                    TeamupPlugin.Answer a = TeamupPlugin.http(x.getString("path"), x.has("body") ? x.getString("body") : null, h == null ? new JSONObject() : h);
                    answer(id, a.status, a.text);
                } catch (Exception e) { answer(id, 0, ""); }
            }).start();
        }
        private void answer(int id, int status, String text) {
            String js = "hiutuHttp(" + id + "," + status + "," + JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
            main.post(() -> { if (web == own) own.evaluateJavascript(js, null); }); // nie in die Seite des nächsten Auftrags (BookJob)
        }
        @JavascriptInterface public void done(String json) { finish(json); }
    }
}
