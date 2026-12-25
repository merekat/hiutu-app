package app.hiutu;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

// Tipps in den Widgets: Alle Zeilen einer Liste teilen sich in Android ein Ziel, darum entscheidet diese unsichtbare Activity.
// url: Details in der App öffnen (openTaskUrl in notify.js); task/occ: abhaken bzw. rückgängig, ohne die App zu öffnen; star: wichtig an/aus
public class WidgetActivity extends Activity {
    static final String EXTRA_URL = "url", EXTRA_UNDO = "undo", EXTRA_STAR = "star", EXTRA_IN = "in";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        String url = i.getStringExtra(EXTRA_URL), task = i.getStringExtra(TaskActionReceiver.EXTRA_TASK), occ = i.getStringExtra(TaskActionReceiver.EXTRA_OCC);
        if (task != null && i.hasExtra(EXTRA_STAR)) {
            boolean on = i.getBooleanExtra(EXTRA_STAR, true);
            ListWidget.star(this, task, on);
            sendBroadcast(new Intent(this, TaskActionReceiver.class).putExtra(TaskAlarms.EXTRA_ACT, on ? "star" : "unstar").putExtra(TaskActionReceiver.EXTRA_TASK, task).putExtra(TaskActionReceiver.EXTRA_OCC, ""));
        } else if (task != null && occ != null) {
            boolean undo = i.getBooleanExtra(EXTRA_UNDO, false);
            if (AgendaWidget.check(this, task, occ, !undo, i.hasExtra(EXTRA_IN) ? i.getStringExtra(EXTRA_IN) : "agenda"))
                sendBroadcast(new Intent(this, TaskActionReceiver.class).putExtra(TaskAlarms.EXTRA_ACT, undo ? "reopen" : "done").putExtra(TaskActionReceiver.EXTRA_TASK, task).putExtra(TaskActionReceiver.EXTRA_OCC, occ));
        } else if (url != null && url.startsWith("hiutu://new") && MainActivity.keeps()) { // Eingabefenster schon offen: App wie über ihr Symbol nach vorn holen, dann zeigt Android gleich ihr letztes Bild. Mit Adresse legt es erst ein leeres Startbild darüber
            MainActivity.pending = url;
            startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url != null ? url : "hiutu://agenda")).setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        finish();
    }
}
