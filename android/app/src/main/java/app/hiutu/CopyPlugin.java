package app.hiutu;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.view.HapticFeedbackConstants;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Text in die Zwischenablage (detail.js: Ort, Telefonnummer, Link lange drücken). Im WebView geht das nur direkt nach einer Bedienung;
// das lange Drücken bricht Android aber vorher ab (contextmenu statt touchend), darum schreibt die Hülle selbst. Dazu ein kurzes Ruckeln wie beim langen Drücken.
@CapacitorPlugin(name = "Copy")
public class CopyPlugin extends Plugin {
    @PluginMethod
    public void text(PluginCall call) {
        String text = call.getString("text");
        if (text == null) { call.reject("text fehlt"); return; }
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText(call.getString("label", "Hiutu"), text));
                getBridge().getWebView().performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                call.resolve();
            } catch (Exception e) { call.reject(e.getMessage()); }
        });
    }
}
