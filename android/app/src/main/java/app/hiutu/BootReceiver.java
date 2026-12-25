package app.hiutu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// Nach einem Neustart sind alle Alarme weg: die der Tasks mit Uhrzeit neu setzen, verpasste der letzten Stunde nachholen (die übrigen setzt das Plugin LocalNotifications selbst)
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) { TaskAlarms.afterBoot(c); SyncJob.ensure(c); AgendaWidget.update(c); }
}
