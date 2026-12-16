package com.sevnquest.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Jembatan web -> widget: menyimpan snapshot JSON dari aplikasi lalu menyegarkan semua widget di layar utama. */
@CapacitorPlugin(name = "SevnWidget")
public class SevnWidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("json");
        if (json == null || json.isEmpty()) {
            call.reject("json kosong");
            return;
        }
        SevnWidgetProvider.save(getContext(), json);
        SevnWidgetProvider.updateAll(getContext());
        call.resolve();
    }
}
