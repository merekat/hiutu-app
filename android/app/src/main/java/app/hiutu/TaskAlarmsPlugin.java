package app.hiutu;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Brücke für notify.js: Alarme der Tasks mit Uhrzeit setzen, Aufträge aus den Knöpfen abholen
@CapacitorPlugin(name = "TaskAlarms")
public class TaskAlarmsPlugin extends Plugin {
    // open: beim Verlassen der App ist noch ein Fenster offen (MainActivity.onNewIntent); sonst: das neue Fenster steht, Seite wieder zeigen
    @PluginMethod
    public void layer(PluginCall call) {
        boolean open = Boolean.TRUE.equals(call.getBoolean("open", false));
        if (open) { MainActivity.layerOpen = true; MainActivity.layerKeep = Boolean.TRUE.equals(call.getBoolean("keep", false)); }
        else if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).reveal());
        call.resolve();
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        TaskAlarms.accept(getContext(), call.getData(), true);
        call.resolve();
    }

    @PluginMethod
    public void widget(PluginCall call) {
        AgendaWidget.accept(getContext(), call.getData());
        call.resolve();
    }

    // Bildschirmtastatur für das gerade fokussierte Feld (Plus im Widget, notify.js)
    @PluginMethod
    public void keyboard(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            android.webkit.WebView w = getBridge().getWebView();
            w.requestFocus();
            getContext().getSystemService(android.view.inputmethod.InputMethodManager.class).showSoftInput(w, 0);
        });
        call.resolve();
    }

    @PluginMethod
    public void takeQueue(PluginCall call) {
        JSObject r = new JSObject();
        r.put("actions", TaskAlarms.takeQueue(getContext()));
        call.resolve(r);
    }
}
