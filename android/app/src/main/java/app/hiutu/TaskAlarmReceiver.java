package app.hiutu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

// Alarm eines Tasks mit Uhrzeit: Benachrichtigung mit „Erledigt“ (und „Verschieben“)
public class TaskAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        JSONObject o = TaskAlarms.find(c, i.getIntExtra(TaskAlarms.EXTRA_ID, -1));
        if (o != null) TaskAlarms.show(c, o);
    }
}
