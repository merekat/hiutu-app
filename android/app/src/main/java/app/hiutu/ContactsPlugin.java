package app.hiutu;

import android.Manifest;
import android.content.ContentResolver;
import android.database.Cursor;
import android.provider.ContactsContract;
import android.provider.ContactsContract.CommonDataKinds.Email;
import android.provider.ContactsContract.CommonDataKinds.Nickname;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.provider.ContactsContract.CommonDataKinds.StructuredPostal;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Kontakte des Handys nach Namen suchen („@Tat…“ im Titel, contacts.js): höchstens 8 Treffer mit Telefon, E-Mail und Anschrift. Android gleicht Google-Kontakte selbst ab.
// Gelesen wird nur, was zum getippten Namen passt; nichts wird zwischengespeichert oder verschickt.
@CapacitorPlugin(name = "Contacts", permissions = { @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }) })
public class ContactsPlugin extends Plugin {
    private static final int MAX = 8;
    private boolean asked; // je App-Start höchstens einmal fragen, nicht bei jedem Buchstaben

    @PluginMethod
    public void search(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) { read(call); return; }
        if (asked) { denied(call); return; }
        asked = true;
        requestPermissionForAlias("contacts", call, "answered");
    }

    // Spracheingabe (voice.js, speakPerson): nur die Namen und Spitznamen, zum Abgleich mit dem Gesprochenen. Fragt nie nach der Erlaubnis (die Aufnahme läuft)
    @PluginMethod
    public void names(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) { denied(call); return; }
        new Thread(() -> {
            try {
                java.util.LinkedHashSet<String> all = new java.util.LinkedHashSet<>();
                ContentResolver cr = getContext().getContentResolver();
                String name = ContactsContract.Contacts.DISPLAY_NAME_PRIMARY;
                try (Cursor c = cr.query(ContactsContract.Contacts.CONTENT_URI, new String[] { name }, null, null, ContactsContract.Contacts.STARRED + " DESC")) {
                    while (c != null && c.moveToNext() && all.size() < 5000) add(all, c.getString(0));
                }
                try (Cursor c = cr.query(ContactsContract.Data.CONTENT_URI, new String[] { Nickname.NAME }, ContactsContract.Data.MIMETYPE + " = ?", new String[] { Nickname.CONTENT_ITEM_TYPE }, null)) {
                    while (c != null && c.moveToNext() && all.size() < 6000) add(all, c.getString(0));
                }
                JSArray out = new JSArray();
                for (String n : all) out.put(n);
                JSObject r = new JSObject(); r.put("list", out); call.resolve(r);
            } catch (Exception e) { call.reject(e.getMessage()); }
        }).start();
    }
    private static String clean(String n) { return n == null ? "" : n.trim().replaceAll("\\s+", " "); }
    private static void add(java.util.Set<String> to, String n) { n = clean(n); if (!n.isEmpty()) to.add(n); }

    @PermissionCallback
    private void answered(PluginCall call) { if (getPermissionState("contacts") == PermissionState.GRANTED) read(call); else denied(call); }

    private void denied(PluginCall call) { JSObject r = new JSObject(); r.put("denied", true); call.resolve(r); }

    private void read(PluginCall call) {
        String q = call.getString("q", "");
        new Thread(() -> {
            try { JSObject r = new JSObject(); r.put("list", find(q == null ? "" : q.trim())); call.resolve(r); }
            catch (Exception e) { call.reject(e.getMessage()); }
        }).start();
    }

    private JSArray find(String q) throws Exception {
        ContentResolver cr = getContext().getContentResolver();
        String like = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_"), name = ContactsContract.Contacts.DISPLAY_NAME_PRIMARY;
        Map<Long, JSObject> found = new LinkedHashMap<>();
        // Anfang des Namens oder eines seiner Wörter; Favoriten zuerst
        try (Cursor c = cr.query(ContactsContract.Contacts.CONTENT_URI, new String[] { ContactsContract.Contacts._ID, name },
            name + " LIKE ? ESCAPE '\\' OR " + name + " LIKE ? ESCAPE '\\'", new String[] { like + "%", "% " + like + "%" },
            ContactsContract.Contacts.STARRED + " DESC, " + name + " COLLATE LOCALIZED ASC")) {
            while (c != null && c.moveToNext() && found.size() < MAX) {
                String n = c.getString(1);
                if (n == null || n.trim().isEmpty()) continue;
                JSObject o = new JSObject();
                o.put("n", clean(n)); o.put("tel", new JSArray()); o.put("mail", new JSArray()); o.put("ort", new JSArray());
                found.put(c.getLong(0), o);
            }
        }
        // Spitzname („Mama“): Der Kontakt erscheint unter dem Namen, unter dem gesucht wurde
        try (Cursor c = cr.query(ContactsContract.Data.CONTENT_URI, new String[] { ContactsContract.Data.CONTACT_ID, Nickname.NAME },
            ContactsContract.Data.MIMETYPE + " = ? AND " + Nickname.NAME + " LIKE ? ESCAPE '\\'", new String[] { Nickname.CONTENT_ITEM_TYPE, like + "%" }, null)) {
            while (c != null && c.moveToNext()) {
                String n = clean(c.getString(1));
                JSObject o = found.get(c.getLong(0));
                if (n.isEmpty()) continue;
                if (o != null) { if (n.equalsIgnoreCase(q) && !q.equalsIgnoreCase(o.getString("n"))) o.put("n", n); continue; }
                if (found.size() >= MAX) break;
                o = new JSObject();
                o.put("n", n); o.put("tel", new JSArray()); o.put("mail", new JSArray()); o.put("ort", new JSArray());
                found.put(c.getLong(0), o);
            }
        }
        JSArray out = new JSArray();
        if (found.isEmpty()) return out;
        StringBuilder ids = new StringBuilder();
        for (Long id : found.keySet()) ids.append(ids.length() > 0 ? "," : "").append(id);
        Map<String, List<String>> seen = new LinkedHashMap<>();
        try (Cursor c = cr.query(ContactsContract.Data.CONTENT_URI,
            new String[] { ContactsContract.Data.CONTACT_ID, ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1, ContactsContract.Data.DATA2, ContactsContract.Data.DATA3 },
            ContactsContract.Data.CONTACT_ID + " IN (" + ids + ") AND " + ContactsContract.Data.MIMETYPE + " IN (?,?,?)",
            new String[] { Phone.CONTENT_ITEM_TYPE, Email.CONTENT_ITEM_TYPE, StructuredPostal.CONTENT_ITEM_TYPE },
            ContactsContract.Data.IS_SUPER_PRIMARY + " DESC, " + ContactsContract.Data.IS_PRIMARY + " DESC, " + ContactsContract.Data._ID + " ASC")) { // als Standard markierte zuerst
            while (c != null && c.moveToNext()) {
                JSObject o = found.get(c.getLong(0));
                String mime = c.getString(1), v = c.getString(2), custom = c.getString(4);
                if (o == null || v == null || v.trim().isEmpty()) continue;
                int type = c.getInt(3);
                String k = Phone.CONTENT_ITEM_TYPE.equals(mime) ? "tel" : Email.CONTENT_ITEM_TYPE.equals(mime) ? "mail" : "ort";
                v = k.equals("ort") ? v.trim().replaceAll("\\s*[\\r\\n]+\\s*", ", ") : v.trim();
                // dieselbe Nummer steht oft doppelt da (Google und WhatsApp, mit und ohne Leerzeichen)
                List<String> had = seen.computeIfAbsent(c.getLong(0) + k, x -> new ArrayList<>());
                boolean twice = false;
                for (String h : had) if (k.equals("tel") ? android.telephony.PhoneNumberUtils.compare(h, v) : h.equalsIgnoreCase(v)) twice = true;
                if (twice) continue;
                had.add(v);
                CharSequence label = k.equals("tel") ? Phone.getTypeLabel(getContext().getResources(), type, custom) : k.equals("mail") ? Email.getTypeLabel(getContext().getResources(), type, custom) : StructuredPostal.getTypeLabel(getContext().getResources(), type, custom);
                JSArray pair = new JSArray();
                pair.put(label == null ? "" : label.toString()); pair.put(v);
                ((JSArray) o.get(k)).put(pair);
            }
        }
        for (JSObject o : found.values()) out.put(o);
        return out;
    }
}
