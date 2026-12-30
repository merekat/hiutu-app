package app.hiutu;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.os.PersistableBundle;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayDeque;
import org.json.JSONArray;
import org.json.JSONObject;

// „Anmelden“ in der Meldung „Plätze frei“: bucht den Kurs, ohne die App zu öffnen. Die App läuft dafür unsichtbar wie beim Abgleich (SyncJob),
// geprüft und gebucht wird mit derselben Logik wie in den Details (js/background.js bookJob, js/tubook.js). Mehrere Anmeldungen laufen nacheinander.
public class BookJob extends SyncJob {
    static final long LATE_MS = 120000L; // so lange nach dem Tipp darf noch gebucht werden
    static volatile boolean active = false; // solange ruht der Abgleich
    private final ArrayDeque<JobParameters> rest = new ArrayDeque<>();
    private JSONObject item;
    private boolean told;

    static void start(Context c, JSONObject o) {
        int job = 6000 + Math.floorMod(o.optInt("id"), 1000);
        if (c.getSystemService(JobScheduler.class).getPendingJob(job) != null) return; // zweiter Tipp, während die Anmeldung läuft
        note(c, o, o.optInt("id"), o.optString("title"), TaskAlarms.tx(c, "bookBusy", "Meldet dich bei Teamup an …"), null, null, true);
        PersistableBundle x = new PersistableBundle();
        x.putString("item", o.toString()); x.putLong("t", System.currentTimeMillis());
        JobInfo.Builder b = new JobInfo.Builder(job, new ComponentName(c, BookJob.class)).setExtras(x);
        if (android.os.Build.VERSION.SDK_INT >= 31) b.setExpedited(true); else b.setOverrideDeadline(0); // sofort; ohne Netz gleich „nicht erreichbar“ statt später unbemerkt zu buchen
        if (c.getSystemService(JobScheduler.class).schedule(b.build()) != JobScheduler.RESULT_SUCCESS) unclear(c, o);
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        SyncJob j = running;
        if (j != null) j.finish("{\"res\":\"Anmeldung geht vor\"}");
        active = true;
        rest.add(p);
        main.post(this::next);
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        if (params != null && params.getJobId() == p.getJobId()) finish("{\"res\":\"von Android beendet\"}");
        else if (rest.removeIf(x -> x.getJobId() == p.getJobId())) unclear(this, itemOf(p));
        return false;
    }

    private void next() {
        if (params != null) return;
        JobParameters p = rest.poll();
        if (p == null) { active = false; return; }
        item = itemOf(p); told = false;
        if (System.currentTimeMillis() - p.getExtras().getLong("t") > LATE_MS) { params = p; finish("{\"res\":\"zu spät gestartet\"}"); return; }
        begin(p);
    }

    @Override String job() { return item == null ? "" : item.toString(); }

    // Ergebnis aus bookJob: { title, body, k, url }; k = Knopf zum Kurs in Teamup, falls es nicht ging
    @Override void booked(String json) {
        if (params == null || told) return;
        try {
            JSONObject r = new JSONObject(json);
            result(this, item, r.getString("title"), r.optString("body"), r.optString("k"), r.optString("url"));
            told = true;
        } catch (Exception e) { android.util.Log.w("HiutuBook", e); }
    }

    @Override void ended() { if (!told) { told = true; unclear(this, item); } main.post(this::next); }

    private static JSONObject itemOf(JobParameters p) { try { return new JSONObject(p.getExtras().getString("item", "{}")); } catch (Exception e) { return new JSONObject(); } }

    // Abgebrochen, ohne dass Teamup geantwortet hat: nichts behaupten, zum Nachsehen in Teamup führen
    private static void unclear(Context c, JSONObject o) {
        JSONObject a = o.optJSONArray("acts") != null ? o.optJSONArray("acts").optJSONObject(0) : null;
        result(c, o, o.optString("name") + " | " + TaskAlarms.tx(c, "bookUnclear", "Anmeldung unklar"), TaskAlarms.tx(c, "bookUnclearText", "Unklar, ob die Anmeldung geklappt hat."), "look", a == null ? "" : a.optString("url"));
    }

    // Das Ergebnis ist eine eigene Meldung: Die ursprüngliche entfernt TaskAlarms.dropSigned, sobald der Feed die Anmeldung bestätigt
    private static void result(Context c, JSONObject o, String title, String body, String k, String url) {
        int id = o.optInt("id");
        note(c, o, id ^ 0x40000000, title, body, k, url, false);
        NotificationManagerCompat.from(c).cancel(id);
        if (TaskAlarms.summaryActive(c)) TaskAlarms.summary(c, id);
    }

    private static void note(Context c, JSONObject o, int id, String title, String body, String k, String url, boolean busy) {
        try {
            JSONArray acts = new JSONArray();
            if (k != null && !k.isEmpty() && url != null && !url.isEmpty()) acts.put(new JSONObject().put("k", k).put("url", url));
            TaskAlarms.show(c, new JSONObject(o.toString()).put("id", id).put("title", title).put("body", body).put("acts", acts).put("quiet", busy).put("end", System.currentTimeMillis() + (busy ? 5 * 60000L : 12 * 3600000L)));
        } catch (Exception e) { android.util.Log.w("HiutuBook", e); }
    }
}
