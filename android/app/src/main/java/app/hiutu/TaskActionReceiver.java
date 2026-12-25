package app.hiutu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FirebaseFirestore;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.json.JSONObject;

// Knopf in der Benachrichtigung: schließt sie und legt einen Auftrag an (users/{uid}/actions/{uid des Auftrags}), ohne die App zu öffnen.
// Ausgeführt wird er von der App mit ihrer eigenen Logik (notify.js, applyTaskAction), auf dem Gerät, auf dem sie gerade offen ist.
public class TaskActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        int id = i.getIntExtra(TaskAlarms.EXTRA_ID, -1);
        String act = i.getStringExtra(TaskAlarms.EXTRA_ACT);
        if ("gone".equals(act)) { if (TaskAlarms.summaryActive(c)) TaskAlarms.summary(c, id); return; } // weggewischt: nur die Sammelmeldung anpassen
        int row = i.getIntExtra(TaskAlarms.EXTRA_ROW, -1);
        JSONObject o;
        if (row >= 0) o = TaskAlarms.markRow(c, id, row); // Kreis im Überblick/Rückblick: die Meldung bleibt, der Task ist darin abgehakt ({ id: Task, occ })
        else { NotificationManagerCompat.from(c).cancel(id); if (TaskAlarms.summaryActive(c)) TaskAlarms.summary(c, id); o = TaskAlarms.find(c, id); }
        if (o == null || act == null) return;
        String task = row >= 0 ? o.optString("id") : o.optString("task");
        String uid = UUID.randomUUID().toString();
        long t = System.currentTimeMillis();
        try { TaskAlarms.queue(c, new JSONObject().put("uid", uid).put("task", task).put("occ", o.optString("occ")).put("act", act).put("t", t)); } catch (Exception ignored) {}
        FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) return; // ohne Anmeldung: nur die Warteschlange auf dem Gerät
        Map<String, Object> doc = new HashMap<>();
        doc.put("task", task); doc.put("occ", o.optString("occ")); doc.put("act", act); doc.put("t", t); doc.put("c", 2); // wie PROTO in db.js: die Firestore-Regel lehnt Schreiben ohne c >= 2 ab
        // goAsync: höchstens ~8 s (Android meldet nach 10 s „App reagiert nicht“). Offline bestätigt Firestore nie;
        // der Auftrag liegt dann schon in der Warteschlange und Firestore sendet ihn später selbst
        PendingResult pr = goAsync();
        java.util.concurrent.atomic.AtomicBoolean done = new java.util.concurrent.atomic.AtomicBoolean();
        Runnable finish = () -> { if (done.compareAndSet(false, true)) pr.finish(); };
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(finish, 8000);
        FirebaseFirestore.getInstance().collection("users").document(user.getUid()).collection("actions").document(uid).set(doc)
            .addOnCompleteListener(x -> finish.run());
    }
}
