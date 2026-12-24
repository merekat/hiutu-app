package app.hiutu;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.HapticFeedbackConstants;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.ParcelFileDescriptor;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

// Spracheingabe (dictate.js): Androids eingebaute Spracherkennung, kein Dienst von außen. Meldet Zwischenstände ("partial"), das Ergebnis ("final"),
// Fehler ("error", code = SpeechRecognizer.ERROR_*) und das Ende ("end"); nach einer Sprechpause beendet Android die Aufnahme selbst.
@CapacitorPlugin(name = "Speech", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "mic") })
public class SpeechPlugin extends Plugin {
    private SpeechRecognizer sr;
    private int run = 0; // jede Aufnahme zählt hoch: Meldungen eines älteren Erkenners (z. B. ERROR_CLIENT nach stopListening) kommen nicht mehr an
    private boolean listening = false;
    private boolean srOnDevice = false;
    // Mitschnitt (Android 13+): die App nimmt selbst auf, gibt den Ton über eine Röhre an die Erkennung und hebt ihn als WAV auf (Protokoll, Gegenprobe mit der anderen Erkennung)
    private static final int RATE = 16000;
    private AudioRecord ar;
    private ByteArrayOutputStream pcm;
    private volatile OutputStream pipeOut;
    private ParcelFileDescriptor pipeIn;
    private volatile boolean segMode = false;
    private final StringBuilder segText = new StringBuilder();

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(r);
    }

    // Erkennung auf dem Gerät (Android System Intelligence) prüfen: verfügbar, welche Sprachen installiert bzw. ladbar (Android 13+)
    @PluginMethod
    public void probe(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            boolean od = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
            r.put("onDevice", od);
            if (!od || Build.VERSION.SDK_INT < 33) { call.resolve(r); return; }
            SpeechRecognizer p = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            p.checkRecognitionSupport(i, getContext().getMainExecutor(), new android.speech.RecognitionSupportCallback() {
                @Override public void onSupportResult(android.speech.RecognitionSupport s) {
                    r.put("installed", new JSArray(s.getInstalledOnDeviceLanguages()));
                    r.put("pending", new JSArray(s.getPendingOnDeviceLanguages()));
                    r.put("supported", new JSArray(s.getSupportedOnDeviceLanguages()));
                    r.put("online", new JSArray(s.getOnlineLanguages()));
                    p.destroy(); call.resolve(r);
                }
                @Override public void onError(int e) { r.put("error", e); p.destroy(); call.resolve(r); }
            });
        });
    }

    // Sprachpaket für die Erkennung auf dem Gerät laden (Android 13+)
    @PluginMethod
    public void download(PluginCall call) {
        String lang = call.getString("lang", "de-DE");
        getActivity().runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT < 33) { call.resolve(); return; }
            SpeechRecognizer p = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            p.triggerModelDownload(i);
            p.destroy(); call.resolve();
        });
    }

    // kurzes Ruckeln, wenn das Gedrückthalten des Plus-Knopfs die Aufnahme auslöst (navigator.vibrate geht im WebView nicht)
    @PluginMethod
    public void buzz(PluginCall call) {
        getActivity().runOnUiThread(() -> { getBridge().getWebView().performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); call.resolve(); });
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) { requestPermissionForAlias("mic", call, "micResult"); return; }
        begin(call);
    }

    @PermissionCallback
    private void micResult(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) begin(call);
        else call.reject("Kein Zugriff aufs Mikrofon", "not-allowed");
    }

    private void begin(PluginCall call) {
        String lang = call.getString("lang", "de-DE");
        boolean offline = Boolean.TRUE.equals(call.getBoolean("offline", false));
        boolean onDevice = Boolean.TRUE.equals(call.getBoolean("onDevice", false)) && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext()); // Erkennung auf dem Gerät (Android System Intelligence) statt Google-Dienst, falls vorhanden
        boolean record = Build.VERSION.SDK_INT >= 33 && Boolean.TRUE.equals(call.getBoolean("record", false));
        ArrayList<String> hints = new ArrayList<>();
        try { JSArray h = call.getArray("hints"); if (h != null) for (Object o : h.toList()) if (o instanceof String) hints.add((String) o); } catch (Exception ignored) {}
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("Spracherkennung nicht verfügbar", "unavailable"); return; }
            // ein Erkenner für alle Aufnahmen: neu anlegen und abbauen kappt jedes Mal die Verbindung zum Dienst ("Connection … lost", dann ERROR_SERVER_DISCONNECTED)
            if (sr != null && srOnDevice != onDevice) { sr.destroy(); sr = null; }
            if (sr == null) { sr = onDevice && Build.VERSION.SDK_INT >= 31 ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext()) : SpeechRecognizer.createSpeechRecognizer(getContext()); srOnDevice = onDevice; }
            else if (listening) sr.cancel();
            final int my = ++run;
            final boolean[] segRetry = { false }; final Intent[] intent = { null }; final RecognitionListener[] self = { null };
            final RecognitionListener lis = new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { notifyListeners("ready", new JSObject()); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) {}
                @Override public void onBufferReceived(byte[] bytes) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(Bundle b) { if (my != run) return; if (!segMode) { send("partial", b); return; } String t = first(b); emit("partial", t.isEmpty() ? segText.toString() : (segText.length() > 0 ? segText + " " : "") + t); }
                @Override public void onResults(Bundle b) { if (my != run || !listening) return; listening = false; closePipe(); if (segMode && first(b).isEmpty()) emit("final", segText.toString()); else send("final", b); notifyListeners("end", new JSObject()); }
                // Mitschnitt: eine durchgehende Sitzung in Abschnitten (Pausen beenden sie nicht); Ende erst, wenn die Röhre zugeht (Tipp aufs Mikrofon)
                @Override public void onSegmentResults(Bundle b) { if (my != run) return; String t = first(b).trim(); if (!t.isEmpty()) { if (segText.length() > 0) segText.append(" "); segText.append(t); emit("partial", segText.toString()); } }
                @Override public void onEndOfSegmentedSession() { if (my != run || !listening) return; listening = false; closePipe(); emit("final", segText.toString()); notifyListeners("end", new JSObject()); }
                @Override public void onError(int code) { if (my != run || !listening) return;
                    if (segMode && code == SpeechRecognizer.ERROR_SERVER_DISCONNECTED && !segRetry[0]) { segRetry[0] = true; new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> { if (my != run || !listening) return; if (!feedMic(intent[0])) { listening = false; JSObject o = new JSObject(); o.put("code", code); notifyListeners("error", o); notifyListeners("end", new JSObject()); return; } sr.destroy(); sr = srOnDevice ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext()) : SpeechRecognizer.createSpeechRecognizer(getContext()); sr.setRecognitionListener(self[0]); sr.startListening(intent[0]); }, 300); return; } // Dienst beim Ton aus der Röhre oft noch nicht bereit: einmal mit frischem Erkenner, Mikrofon läuft weiter
                    listening = false; closePipe(); JSObject o = new JSObject(); o.put("code", code); notifyListeners("error", o); notifyListeners("end", new JSObject()); }
                @Override public void onEvent(int t, Bundle b) {}
                @Override public void onLanguageDetection(Bundle b) { // Android 14+: welche Sprache gesprochen wird
                    if (my != run || b == null) return;
                    String l = b.getString(SpeechRecognizer.DETECTED_LANGUAGE);
                    if (l != null) { JSObject o = new JSObject(); o.put("lang", l); notifyListeners("lang", o); }
                }
            };
            self[0] = lis;
            sr.setRecognitionListener(lis);
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
            detectLang(i, lang);
            if (offline) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true); // zweiter Versuch nach einem Verbindungsfehler: nur auf dem Gerät
            if (Build.VERSION.SDK_INT >= 33 && hints != null && !hints.isEmpty()) i.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, hints); // Titel und Orte früherer Einträge bevorzugt erkennen
            intent[0] = i;
            if (!record) stopMic(); // ohne Mitschnitt kein eigenes Mikrofon nebenher (das bekäme neben der Erkennung nur Stille)
            segMode = record && feedMic(i);
            segText.setLength(0);
            if (segMode) i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
            if (segMode) { sr.destroy(); srOnDevice = onDevice; sr = onDevice ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext()) : SpeechRecognizer.createSpeechRecognizer(getContext()); sr.setRecognitionListener(lis); } // Ton aus der Röhre: frischer Erkenner (ein wiederverwendeter meldet sofort ERROR_SERVER_DISCONNECTED)
            listening = true;
            sr.startListening(i);
            call.resolve();
        });
    }

    // Sprache selbst erkennen und mitten im Satz wechseln (Android 14+): Deutsch, Englisch, Hebräisch, auch wenn die App anders eingestellt ist
    private static void detectLang(Intent i, String lang) {
        if (Build.VERSION.SDK_INT < 34) return;
        ArrayList<String> langs = new ArrayList<>(); langs.add(lang); for (String l : new String[] { "de-DE", "en-US", "he-IL" }) if (!l.regionMatches(true, 0, lang, 0, 2)) langs.add(l); // je Sprache nur eine Variante (App: en-GB)
        i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true);
        i.putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, langs);
        i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED);
        i.putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, langs);
    }
    private static String first(Bundle b) { ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return r != null && !r.isEmpty() && r.get(0) != null ? r.get(0) : ""; }
    private void emit(String event, String text) { JSObject o = new JSObject(); o.put("text", text); notifyListeners(event, o); }
    private void send(String event, Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        JSObject o = new JSObject();
        o.put("text", r != null && !r.isEmpty() ? r.get(0) : "");
        notifyListeners(event, o);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> { closePipe(); if (sr != null && listening) sr.stopListening(); call.resolve(); }); // Android liefert danach das Ergebnis und „end“ (Röhre zu = Ende des Tons)
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        getActivity().runOnUiThread(() -> { run++; listening = false; closePipe(); if (sr != null) sr.cancel(); call.resolve(saveWav(stopMic())); }); // Mitschnitt auch beim Schließen sichern // Erkenner bleibt für die nächste Aufnahme
    }

    // ---------- Mitschnitt ----------
    private Intent audioExtras(Intent i, ParcelFileDescriptor in, int rate) {
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, in);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, rate);
        return i;
    }
    // Mikrofon läuft über mehrere Erkenner-Runden weiter (Pause → automatisch weiter), jede Runde bekommt eine neue Röhre
    private boolean feedMic(Intent i) {
        try {
            if (ar == null) {
                int buf = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE);
                ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf);
                if (ar.getState() != AudioRecord.STATE_INITIALIZED) { ar.release(); ar = null; return false; }
                pcm = new ByteArrayOutputStream();
                ar.startRecording();
                final AudioRecord mine = ar; final ByteArrayOutputStream out = pcm;
                new Thread(() -> {
                    byte[] b = new byte[3200];
                    while (ar == mine) {
                        int n = mine.read(b, 0, b.length);
                        if (n <= 0) continue;
                        if (out.size() < RATE * 2 * 180) out.write(b, 0, n); // höchstens 3 Minuten
                        OutputStream p = pipeOut;
                        if (p != null) try { p.write(b, 0, n); } catch (IOException e) { pipeOut = null; }
                    }
                }).start();
            }
            closePipe();
            ParcelFileDescriptor[] pp = ParcelFileDescriptor.createPipe();
            pipeIn = pp[0];
            pipeOut = new ParcelFileDescriptor.AutoCloseOutputStream(pp[1]);
            audioExtras(i, pipeIn, RATE);
            return true;
        } catch (Exception e) { stopMic(); return false; }
    }
    private void closePipe() {
        OutputStream p = pipeOut; pipeOut = null;
        if (p != null) try { p.close(); } catch (IOException ignored) {}
        if (pipeIn != null) { try { pipeIn.close(); } catch (IOException ignored) {} pipeIn = null; }
    }
    private byte[] stopMic() {
        AudioRecord a = ar; ar = null;
        if (a != null) { try { a.stop(); } catch (Exception ignored) {} a.release(); }
        byte[] r = pcm != null ? pcm.toByteArray() : null; pcm = null;
        return r;
    }
    private File voiceDir() { File d = new File(getContext().getFilesDir(), "voice"); d.mkdirs(); return d; }
    private static void writeWav(File f, byte[] data, int rate) throws IOException {
        ByteBuffer h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        h.put("RIFF".getBytes()).putInt(36 + data.length).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
         .putInt(rate).putInt(rate * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(data.length);
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(h.array()); o.write(data); }
    }

    // Aufnahme zu Ende (Tipp aufs Mikrofon, Pause ohne Weitersprechen): Mitschnitt als WAV sichern; ältere als die letzten 150 weg
    @PluginMethod
    public void finish(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            closePipe();
            call.resolve(saveWav(stopMic()));
        });
    }
    private JSObject saveWav(byte[] d) {
        JSObject r = new JSObject();
        if (d != null && d.length > RATE) try { // unter einer halben Sekunde: nichts gesagt
            File f = new File(voiceDir(), System.currentTimeMillis() + ".wav");
            writeWav(f, d, RATE);
            r.put("file", f.getName());
            File[] all = voiceDir().listFiles();
            if (all != null && all.length > 150) { Arrays.sort(all, (x, y) -> x.getName().compareTo(y.getName())); for (int k = 0; k < all.length - 150; k++) all[k].delete(); }
        } catch (IOException ignored) {}
        return r;
    }

    // Gegenprobe und Prüfstand: eine WAV-Datei (Mitschnitt oder künstliche Stimme) durch eine Erkennung schicken, ohne Ton und ohne Mikrofon
    @PluginMethod
    public void transcribe(PluginCall call) {
        String name = call.getString("file", ""), lang = call.getString("lang", "de-DE");
        boolean onDevice = Boolean.TRUE.equals(call.getBoolean("onDevice", false)), detect = Boolean.TRUE.equals(call.getBoolean("detect", false));
        if (Build.VERSION.SDK_INT < 33) { call.reject("Android 13 nötig"); return; }
        File f = name.startsWith("/") ? new File(name) : new File(voiceDir(), name);
        byte[] all; int rate, start;
        try {
            all = Files.readAllBytes(f.toPath());
            ByteBuffer bb = ByteBuffer.wrap(all).order(ByteOrder.LITTLE_ENDIAN);
            rate = bb.getInt(24);
            int p = 12; start = -1; int len = 0;
            while (p + 8 <= all.length) { String id = new String(all, p, 4); int sz = bb.getInt(p + 4); if (id.equals("data")) { start = p + 8; len = Math.min(sz, all.length - start); break; } p += 8 + sz + (sz & 1); }
            if (start < 0) { call.reject("keine Tondaten"); return; }
            all = Arrays.copyOfRange(all, start, start + len);
        } catch (Exception e) { call.reject("Datei: " + e.getMessage()); return; }
        if (rate != RATE) { // Erkennung erwartet 16 kHz (künstliche Stimme liefert z. B. 24 kHz): linear umrechnen
            int nIn = all.length / 2, nOut = (int) ((long) nIn * RATE / rate);
            ByteBuffer in = ByteBuffer.wrap(all).order(ByteOrder.LITTLE_ENDIAN), out = ByteBuffer.allocate(nOut * 2).order(ByteOrder.LITTLE_ENDIAN);
            for (int k = 0; k < nOut; k++) { double x = (double) k * rate / RATE; int a = (int) x; double t = x - a; short s0 = in.getShort(Math.min(a, nIn - 1) * 2), s1 = in.getShort(Math.min(a + 1, nIn - 1) * 2); out.putShort((short) Math.round(s0 + (s1 - s0) * t)); }
            all = out.array(); rate = RATE;
        }
        final byte[] data = all; final int r0 = rate;
        getActivity().runOnUiThread(() -> {
            try {
                SpeechRecognizer x = onDevice ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext()) : SpeechRecognizer.createSpeechRecognizer(getContext());
                ParcelFileDescriptor[] pp = ParcelFileDescriptor.createPipe();
                final boolean[] done = { false }; final String[] last = { "" }, heard = { null }; final StringBuilder segs = new StringBuilder();
                Runnable end = () -> { try { pp[0].close(); } catch (IOException ignored) {} x.destroy(); };
                x.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle b) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float v) {}
                    @Override public void onBufferReceived(byte[] bytes) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onPartialResults(Bundle b) { String t = first(b); if (!t.isEmpty()) last[0] = t; } // Ersatz, falls das Ergebnis leer kommt
                    @Override public void onEndOfSegmentedSession() { if (done[0]) return; done[0] = true; JSObject o = new JSObject(); o.put("text", segs.length() > 0 ? segs.toString() : last[0]); o.put("via", "segments"); call.resolve(o); end.run(); }
                    @Override public void onSegmentResults(Bundle b) { String t = first(b); if (!t.isEmpty()) segs.append(segs.length() > 0 ? " " : "").append(t); }
                    @Override public void onEvent(int t, Bundle b) {}
                    @Override public void onLanguageDetection(Bundle b) { if (b != null && b.getString(SpeechRecognizer.DETECTED_LANGUAGE) != null) heard[0] = b.getString(SpeechRecognizer.DETECTED_LANGUAGE); }
                    @Override public void onResults(Bundle b) {
                        if (done[0]) return; done[0] = true;
                        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        JSObject o = new JSObject(); String best = ""; if (r != null) for (String h : r) if (h != null && !h.isEmpty()) { best = h; break; }
                        String via = "final"; if (best.isEmpty()) { best = segs.length() > 0 ? segs.toString() : last[0]; via = segs.length() > 0 ? "segments" : "partial"; } o.put("via", via);
                        o.put("text", best); if (heard[0] != null) o.put("lang", heard[0]); if (r != null) o.put("all", new JSArray(r)); if (b != null) o.put("keys", new JSArray(b.keySet())); call.resolve(o); end.run();
                    }
                    @Override public void onError(int code) { if (done[0]) return; done[0] = true; JSObject o = new JSObject(); o.put("error", code); call.resolve(o); end.run(); }
                });
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
                i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
                if (detect) detectLang(i, lang);
                String fmt = call.getString("format", null);
                if (fmt != null) i.putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, fmt.equals("quality") ? RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY : RecognizerIntent.FORMATTING_OPTIMIZE_LATENCY);
                audioExtras(i, pp[0], r0);
                final long pace = Boolean.TRUE.equals(call.getBoolean("fast", false)) ? 25 : 100;
                final int tail = call.getInt("tail", 10); final boolean keepOpen = Boolean.TRUE.equals(call.getBoolean("keepOpen", false));
                if (Boolean.TRUE.equals(call.getBoolean("segmented", false))) i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
                x.startListening(i);
                new Thread(() -> { // Ton in Echtzeit-Häppchen, dann Röhre zu (= fertig gesprochen)
                    try (OutputStream o = new ParcelFileDescriptor.AutoCloseOutputStream(pp[1])) {
                        int step = r0 * 2 / 10;
                        for (int k = 0; k < data.length; k += step) { o.write(data, k, Math.min(step, data.length - k)); Thread.sleep(pace); }
                        for (int k = 0; k < tail; k++) { o.write(new byte[r0 * 2 / 10]); Thread.sleep(keepOpen ? 100 : 0); } // Stille hinterher
                        while (keepOpen && !done[0]) Thread.sleep(100); // offen lassen, bis die Erkennung von selbst endet
                    } catch (Exception ignored) {}
                }).start();
                getBridge().getWebView().postDelayed(() -> { if (!done[0]) { done[0] = true; JSObject o = new JSObject(); o.put("error", -1); call.resolve(o); end.run(); } }, 30000);
            } catch (Exception e) { call.reject(e.getMessage()); }
        });
    }

    // Künstliche Stimme in eine Datei (nichts ist zu hören): Prüfstand mit den Beispielsätzen
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private final Map<String, PluginCall> ttsCalls = new HashMap<>();
    @PluginMethod
    public void synth(PluginCall call) {
        String text = call.getString("text", ""), lang = call.getString("lang", "de-DE");
        Runnable go = () -> {
            tts.setLanguage(Locale.forLanguageTag(lang));
            String id = "u" + System.nanoTime();
            File f = new File(getContext().getCacheDir(), id + ".wav");
            ttsCalls.put(id, call);
            if (tts.synthesizeToFile(text, null, f, id) != TextToSpeech.SUCCESS) { ttsCalls.remove(id); call.reject("synth"); }
        };
        if (tts != null && ttsReady) { go.run(); return; }
        if (tts != null) { call.reject("Stimme lädt noch"); return; }
        tts = new TextToSpeech(getContext(), st -> {
            ttsReady = st == TextToSpeech.SUCCESS;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { PluginCall c = ttsCalls.remove(id); if (c != null) { JSObject o = new JSObject(); o.put("file", new File(getContext().getCacheDir(), id + ".wav").getAbsolutePath()); c.resolve(o); } }
                @Override public void onError(String id) { PluginCall c = ttsCalls.remove(id); if (c != null) c.reject("tts"); }
            });
            if (ttsReady) go.run(); else call.reject("keine Stimme");
        });
    }

    @Override
    protected void handleOnDestroy() { if (sr != null) { sr.destroy(); sr = null; } stopMic(); if (tts != null) tts.shutdown(); }
}
