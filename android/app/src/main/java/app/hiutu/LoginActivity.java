package app.hiutu;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

// Anmeldeseite eines Dienstes in einem eigenen Fenster (BtwbPlugin.java, TeamupPlugin.java). Oben steht, wofür die Anmeldung da ist; nach der Anmeldung schließt sich das Fenster selbst.
// Hell in jedem Design, weil auch die Seiten hell sind. Extras: host, url (Startseite), done (JS-Ausdruck je geladener Seite, true = angemeldet). Eingaben liest niemand.
public class LoginActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        float dp = getResources().getDisplayMetrics().density;
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(true);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.WHITE);
        ViewCompat.setOnApplyWindowInsetsListener(box, (v, in) -> { Insets i = in.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsetsCompat.CONSUMED; });
        LinearLayout head = new LinearLayout(this);
        head.setLayoutDirection(getIntent().getBooleanExtra("rtl", false) ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView info = new TextView(this), cancel = new TextView(this);
        info.setText(getIntent().getStringExtra("info"));
        info.setTextSize(14);
        info.setTextColor(0xFF1D2540);
        info.setPaddingRelative((int) (16 * dp), (int) (12 * dp), (int) (8 * dp), (int) (12 * dp));
        cancel.setText(getIntent().getStringExtra("cancel"));
        cancel.setTextSize(14);
        cancel.setTextColor(0xFF2F5FC4);
        cancel.setGravity(Gravity.CENTER);
        cancel.setMinHeight((int) (48 * dp));
        cancel.setPadding((int) (16 * dp), 0, (int) (16 * dp), 0);
        cancel.setOnClickListener(v -> finish());
        head.addView(info, new LinearLayout.LayoutParams(0, -2, 1));
        head.addView(cancel);
        box.addView(head);
        String host = getIntent().getStringExtra("host");
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) {
                if (!url.startsWith(host + "/")) return;
                v.evaluateJavascript(getIntent().getStringExtra("done"), r -> { if ("true".equals(r) && !isFinishing()) { CookieManager.getInstance().flush(); setResult(RESULT_OK); finish(); } });
            }
        });
        box.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(box);
        web.loadUrl(getIntent().getStringExtra("url"));
    }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
