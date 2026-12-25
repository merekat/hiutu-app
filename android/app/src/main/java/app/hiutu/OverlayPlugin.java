package app.hiutu;

import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Links in fremde Apps mit zweiter Sendung (applinks.js): Die alte Teamup-App übergeht beim Kaltstart den Kurs im Link, erst die zweite Sendung öffnet ihn.
// Die zweite Sendung kommt, wenn Hiutu nicht mehr vorn ist; Android blockiert sie dann (Start aus dem Hintergrund). Mit der Erlaubnis
// „Über anderen Apps einblenden“ darf Hiutu das, solange es ein Fenster über anderen Apps zeigt (ab Android 15): dafür kurz ein unsichtbares 1×1-Fenster.
@CapacitorPlugin(name = "Overlay")
public class OverlayPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void check(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", Settings.canDrawOverlays(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void request(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    // url öffnen, nach resend ms noch einmal (0: nur einmal), nach again ms ein drittes Mal (0: nicht). Das unsichtbare Fenster bleibt bis nach der letzten Sendung
    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        int resend = call.getInt("resend", 0), again = call.getInt("again", 0);
        if (url == null) { call.reject("url fehlt"); return; }
        Context ctx = getContext();
        try { ctx.startActivity(view(url)); } catch (Exception e) { call.reject(e.getMessage()); return; }
        if (resend > 0) main.postDelayed(() -> {
            View v = null;
            WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            if (Settings.canDrawOverlays(ctx)) try {
                v = new View(ctx);
                WindowManager.LayoutParams p = new WindowManager.LayoutParams(1, 1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE, PixelFormat.TRANSLUCENT);
                wm.addView(v, p);
            } catch (Exception e) { v = null; }
            final View shown = v;
            main.postDelayed(() -> {
                try { ctx.startActivity(view(url)); } catch (Exception ignored) {}
                int rest = Math.max(0, again - resend);
                if (rest > 0 && shown != null) main.postDelayed(() -> { try { ctx.startActivity(view(url)); } catch (Exception ignored) {} }, rest); // ohne Fenster würde Android sie ohnehin blockieren
                if (shown != null) main.postDelayed(() -> { try { wm.removeView(shown); } catch (Exception ignored) {} }, rest + 500);
            }, shown != null ? 80 : 0); // dem Fenster einen Moment geben, bis es als sichtbar gilt
        }, resend);
        call.resolve();
    }

    private static Intent view(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return i;
    }
}
