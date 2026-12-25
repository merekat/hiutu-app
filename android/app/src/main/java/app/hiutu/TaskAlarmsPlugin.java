package app.hiutu;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Brücke für notify.js: Alarme der Tasks mit Uhrzeit setzen, Aufträge aus den Knöpfen abholen
@CapacitorPlugin(name = "TaskAlarms")
public class TaskAlarmsPlugin extends Plugin {
    @PluginMethod
    public void schedule(PluginCall call) {
        TaskAlarms.accept(getContext(), call.getData(), true);
        call.resolve();
    }

    @PluginMethod
    public void takeQueue(PluginCall call) {
        JSObject r = new JSObject();
        r.put("actions", TaskAlarms.takeQueue(getContext()));
        call.resolve(r);
    }
}
