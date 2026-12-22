package app.hiutu;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(OverlayPlugin.class); // eigenes Plugin (Links in Apps, applinks.js)
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
