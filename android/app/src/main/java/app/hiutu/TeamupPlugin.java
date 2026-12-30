package app.hiutu;

import android.app.Activity;
import android.content.Intent;
import android.webkit.CookieManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

// Direkt bei Teamup anmelden (Beta, tubook.js entscheidet und prüft). Das Passwort tippt der Nutzer auf der Seite von Teamup ein (LoginActivity);
// Hiutu liest und speichert es nicht, nur das Cookie der Anmeldung bleibt wie im Browser. Es geht ausschließlich an goteamup.com.
@CapacitorPlugin(name = "Teamup")
public class TeamupPlugin extends Plugin {
    static final String HOST = "https://goteamup.com";

    @PluginMethod
    public void login(PluginCall call) {
        String path = call.getString("path", "");
        if (!path.startsWith("/p/")) { call.reject("Adresse"); return; }
        Intent i = new Intent(getContext(), LoginActivity.class);
        i.putExtra("info", call.getString("info", "")).putExtra("cancel", call.getString("cancel", "×")).putExtra("rtl", call.getBoolean("rtl", false));
        // Angemeldet: eine Seite des Kundenbereichs, deren Sitzungsdaten einen Nutzer nennen
        i.putExtra("host", HOST).putExtra("url", HOST + path).putExtra("done", "/\\/c\\/(?!login)/.test(location.pathname)&&!/user\\\\u0022: null/.test(document.documentElement.innerHTML)");
        startActivityForResult(call, i, "loginDone");
    }

    @ActivityCallback
    private void loginDone(PluginCall call, ActivityResult r) {
        if (call != null) call.resolve(new JSObject().put("ok", r.getResultCode() == Activity.RESULT_OK));
    }

    // Eine Anfrage an goteamup.com: { path, body?, headers? } → { status, text }; status 0 = nicht erreichbar oder abgebrochen. Mit body ist es ein POST; wiederholt wird nie
    @PluginMethod
    public void request(PluginCall call) {
        String path = call.getString("path", ""), body = call.getString("body");
        JSObject headers = call.getObject("headers", new JSObject());
        if (!allowed(path)) { call.reject("Adresse"); return; }
        new Thread(() -> { Answer a = http(path, body, headers); call.resolve(new JSObject().put("status", a.status).put("text", a.text)); }).start();
    }

    static final class Answer { int status = 0; String text = ""; }
    private static boolean allowed(String path) { return path.startsWith("/p/") || path.startsWith("/api/v2/"); }
    // Auch für die Anmeldung aus der Benachrichtigung (SyncJob.Port.teamup); nicht im Hauptthread
    static Answer http(String path, String body, org.json.JSONObject headers) {
        Answer a = new Answer();
        if (!allowed(path)) return a;
        HttpURLConnection c = null;
        int status = 0;
        String text = "";
        try {
            CookieManager cm = CookieManager.getInstance();
            c = (HttpURLConnection) new URL(HOST + path).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(20000);
            String cookie = cm.getCookie(HOST);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36");
            for (java.util.Iterator<String> k = headers.keys(); k.hasNext(); ) { String n = k.next(); c.setRequestProperty(n, headers.optString(n)); }
            if (body != null) {
                byte[] b = body.getBytes(StandardCharsets.UTF_8);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(b.length); // verhindert, dass Android ein POST nach Verbindungsabbruch still wiederholt
                c.setRequestProperty("Content-Type", "application/json");
                c.getOutputStream().write(b);
            }
            int code = c.getResponseCode();
            for (Map.Entry<String, List<String>> h : c.getHeaderFields().entrySet()) if ("Set-Cookie".equalsIgnoreCase(h.getKey())) for (String v : h.getValue()) cm.setCookie(HOST, v); // Teamup verlängert die Sitzung so
            try (InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] x = new byte[16384];
                if (in != null) for (int n; (n = in.read(x)) > 0; ) buf.write(x, 0, n);
                text = buf.toString("UTF-8");
            }
            status = code;
        } catch (Exception e) { status = 0; text = ""; }
        finally { if (c != null) c.disconnect(); }
        a.status = status; a.text = text;
        return a;
    }

    @PluginMethod
    public void logout(PluginCall call) {
        CookieManager cm = CookieManager.getInstance();
        String all = cm.getCookie(HOST);
        if (all != null) for (String x : all.split(";")) {
            String name = x.split("=", 2)[0].trim();
            for (String d : new String[] { "", "; Domain=goteamup.com" }) cm.setCookie(HOST, name + "=; Max-Age=0; Path=/" + d);
        }
        cm.flush();
        call.resolve();
    }
}
