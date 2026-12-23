package app.hiutu;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

// Brücke für notify.js: Alarme der Tasks mit Uhrzeit setzen, Aufträge aus den Knöpfen abholen
@CapacitorPlugin(name = "TaskAlarms")
public class TaskAlarmsPlugin extends Plugin {
    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray items = call.getArray("items");
        JSObject colors = call.getObject("colors");
        if (colors != null) TaskAlarms.prefs(getContext()).edit().putString(TaskAlarms.KEY_COLORS, colors.toString()).apply();
        JSObject texts = call.getObject("texts"); // Knöpfe, Zählzeilen, Kanäle in der Sprache der App (TaskAlarms.tx)
        if (texts != null) TaskAlarms.prefs(getContext()).edit().putString(TaskAlarms.KEY_TEXTS, texts.toString()).apply();
        TaskAlarms.replace(getContext(), items != null ? items : new JSONArray());
        call.resolve();
    }

    @PluginMethod
    public void takeQueue(PluginCall call) {
        JSObject r = new JSObject();
        r.put("actions", TaskAlarms.takeQueue(getContext()));
        call.resolve(r);
    }
}
