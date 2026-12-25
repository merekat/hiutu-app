package app.hiutu;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(OverlayPlugin.class); // eigenes Plugin (Links in Apps, applinks.js)
        registerPlugin(CopyPlugin.class); // eigenes Plugin (Zwischenablage, detail.js)
        registerPlugin(SpeechPlugin.class); // eigenes Plugin (Spracheingabe: Androids Spracherkennung, dictate.js)
        registerPlugin(TaskAlarmsPlugin.class); // eigenes Plugin (Tasks mit Uhrzeit: Alarme und Knöpfe, notify.js)
        registerPlugin(BtwbPlugin.class); // eigenes Plugin (Anmeldung bei Beyond the Whiteboard, btwb.js)
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        SyncJob.ensure(this); // Abgleich im Hintergrund
    }

    @Override
    public void onStart() { super.onStart(); SyncJob.appOpened(); if (TaskAlarms.summaryActive(this)) TaskAlarms.summary(this, 0); } // eine angetippte Meldung ist weg: Sammelmeldung anpassen

    @Override
    public void onStop() { super.onStop(); SyncJob.appVisible = false; }
}
