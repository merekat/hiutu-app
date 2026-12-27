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

// Freiwillige Anmeldung bei Beyond the Whiteboard (btwb.js): Nur angemeldet zeigt BTWB, wer bei den Männern und wer bei den Frauen steht.
// Das Passwort tippt der Nutzer auf der Seite von BTWB ein (LoginActivity); Hiutu liest und speichert es nicht, nur das Cookie der Anmeldung bleibt wie im Browser.
@CapacitorPlugin(name = "Btwb")
public class BtwbPlugin extends Plugin {
    static final String HOST = "https://www.beyondthewhiteboard.com";

    @PluginMethod
    public void login(PluginCall call) {
        Intent i = new Intent(getContext(), LoginActivity.class);
        i.putExtra("host", HOST).putExtra("url", HOST + "/signin").putExtra("done", "(()=>{var r=document.getElementById('remember_me');if(r)r.checked=true;return !/^\\/(signin|session|forgot|password|reset|signup|register|users\\/new)/.test(location.pathname)})()");
        i.putExtra("info", call.getString("info", "")).putExtra("cancel", call.getString("cancel", "×")).putExtra("rtl", call.getBoolean("rtl", false));
        startActivityForResult(call, i, "loginDone");
    }

    @ActivityCallback
    private void loginDone(PluginCall call, ActivityResult r) {
        if (call != null) call.resolve(new JSObject().put("ok", r.getResultCode() == Activity.RESULT_OK));
    }

    // Ergebnis-Seite eines Workouts laden: { state: "ok" | "login" | "error", html }. Nur Adressen von BTWB, damit das Cookie nirgendwo anders hingeht
    @PluginMethod
    public void page(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith(HOST + "/")) { call.reject("Adresse"); return; }
        new Thread(() -> {
            JSObject out = new JSObject();
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(12000);
                c.setReadTimeout(20000);
                String cookie = CookieManager.getInstance().getCookie(HOST);
                if (cookie != null) c.setRequestProperty("Cookie", cookie);
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36");
                int code = c.getResponseCode();
                String to = String.valueOf(c.getHeaderField("Location"));
                if (code == 401 || (code >= 300 && code < 400 && to.contains("signin"))) out.put("state", "login");
                else if (code != 200) out.put("state", "error");
                else {
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    try (InputStream in = c.getInputStream()) { byte[] x = new byte[16384]; int n; while ((n = in.read(x)) > 0) buf.write(x, 0, n); }
                    out.put("state", "ok").put("html", buf.toString("UTF-8"));
                }
            } catch (Exception e) { out.put("state", "error"); }
            finally { if (c != null) c.disconnect(); }
            call.resolve(out);
        }).start();
    }

    // Abmelden: alle Cookies von BTWB löschen
    @PluginMethod
    public void logout(PluginCall call) {
        CookieManager cm = CookieManager.getInstance();
        String all = cm.getCookie(HOST);
        if (all != null) for (String x : all.split(";")) {
            String name = x.split("=", 2)[0].trim();
            for (String d : new String[] { "", "; Domain=beyondthewhiteboard.com", "; Domain=www.beyondthewhiteboard.com" }) cm.setCookie(HOST, name + "=; Max-Age=0; Path=/" + d);
        }
        cm.flush();
        call.resolve();
    }
}
