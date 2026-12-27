package app.hiutu;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

// Kalenderdatei angetippt oder geteilt (Intent-Filter im Manifest): Inhalt lesen und an die Seite geben, dort öffnet sich die Vorschau (icsin.js).
// Das Ereignis wird aufgehoben, bis die Seite zuhört (Kaltstart).
@CapacitorPlugin(name = "IcsFile")
public class IcsFilePlugin extends Plugin {
    private static final int MAX = 10 * 1024 * 1024;

    @Override
    public void load() { if (getActivity() instanceof MainActivity) take(getActivity().getIntent()); }

    @Override
    protected void handleOnNewIntent(Intent i) { take(i); }

    private void take(Intent i) {
        if (i == null || i.getAction() == null || i.getBooleanExtra("hiutu.read", false)) return;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_VIEW.equals(i.getAction())) { if (i.getData() != null) uris.add(i.getData()); }
        else if (Intent.ACTION_SEND.equals(i.getAction())) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) uris.add(u); }
        else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) uris.addAll(l); }
        uris.removeIf(u -> u == null || !ContentResolver.SCHEME_CONTENT.equals(u.getScheme())); // hiutu://…: Meldung oder Widget
        if (uris.isEmpty()) return;
        i.putExtra("hiutu.read", true); // nur einmal, auch wenn die Seite neu geladen wird
        new Thread(() -> {
            JSArray files = new JSArray(); boolean error = false; int left = MAX;
            for (Uri u : uris) {
                try {
                    byte[] b = read(u, left); left -= b.length;
                    JSObject f = new JSObject(); f.put("name", name(u)); f.put("text", text(b)); files.put(f);
                } catch (Exception e) { error = true; }
            }
            JSObject o = new JSObject(); o.put("files", files); o.put("error", error);
            notifyListeners("files", o, true);
        }).start();
    }

    // Export (transfer.js): Speicherort im Dialog von Android wählen, dann schreiben. ok: false = abgebrochen
    @PluginMethod
    public void save(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("mime", "text/plain")).putExtra(Intent.EXTRA_TITLE, call.getString("name", "hiutu"));
        try { startActivityForResult(call, i, "saved"); } catch (Exception e) { call.reject("nicht möglich"); }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult r) {
        if (call == null) return;
        Uri u = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getData() : null;
        if (u == null) { call.resolve(new JSObject().put("ok", false)); return; }
        new Thread(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(u, "wt")) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
                out.flush(); call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) { call.reject("nicht gespeichert"); }
        }).start();
    }

    private byte[] read(Uri u, int max) throws IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(u)) {
            if (in == null) throw new IOException("leer");
            ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
            while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > max) throw new IOException("zu groß"); }
            return out.toByteArray();
        }
    }

    // UTF-8, sonst (ältere Programme) Windows-1252
    private static String text(byte[] b) {
        try { return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(b)).toString(); } catch (CharacterCodingException e) { return new String(b, Charset.forName("windows-1252")); }
    }

    private String name(Uri u) {
        try (Cursor c = getContext().getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignored) { }
        return u.getLastPathSegment() == null ? "ics" : u.getLastPathSegment();
    }
}
