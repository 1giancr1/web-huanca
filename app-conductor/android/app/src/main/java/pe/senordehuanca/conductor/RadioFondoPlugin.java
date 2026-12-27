package pe.senordehuanca.conductor;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Puente entre la página (radio.js) y la radio en segundo plano (RadioService).
 * window.Capacitor.Plugins.RadioFondo.iniciar({ projectId, apiKey, appId, miId, etiqueta })
 * window.Capacitor.Plugins.RadioFondo.detener()
 * window.Capacitor.Plugins.RadioFondo.estado() → { activa, sinRestriccionBateria }
 * window.Capacitor.Plugins.RadioFondo.pedirSinRestriccionBateria()
 */
@CapacitorPlugin(name = "RadioFondo", permissions = {
        @Permission(alias = "notificaciones", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class RadioFondoPlugin extends Plugin {

    // Al abrir la app: si la radio estaba encendida (por ejemplo, después de actualizar la app), se vuelve a encender
    @Override
    public void load() {
        if (getContext().getSharedPreferences(RadioService.PREFS, Context.MODE_PRIVATE).getBoolean("activa", false)) {
            try { ContextCompat.startForegroundService(getContext(), new Intent(getContext(), RadioService.class)); }
            catch (Exception ignored) { }
        }
    }

    @PluginMethod
    public void iniciar(PluginCall call) {
        getContext().getSharedPreferences(RadioService.PREFS, Context.MODE_PRIVATE).edit()
                .putBoolean("activa", true)
                .putString("projectId", call.getString("projectId", ""))
                .putString("apiKey", call.getString("apiKey", ""))
                .putString("appId", call.getString("appId", ""))
                .putString("miId", call.getString("miId", ""))
                .putString("etiqueta", call.getString("etiqueta", ""))
                .apply();
        // En Android 13+ la notificación necesita permiso (si no se da, la radio igual funciona)
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notificaciones") != PermissionState.GRANTED) {
            requestPermissionForAlias("notificaciones", call, "trasPermiso");
            return;
        }
        encender(call);
    }

    @PermissionCallback
    private void trasPermiso(PluginCall call) { encender(call); }

    private void encender(PluginCall call) {
        try {
            Intent i = new Intent(getContext(), RadioService.class);
            // Si ya estaba encendida con otra unidad, se reinicia con los datos nuevos
            getContext().stopService(i);
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve(estadoActual());
        } catch (Exception e) {
            call.reject("No se pudo encender la radio en segundo plano: " + e.getMessage());
        }
    }

    @PluginMethod
    public void detener(PluginCall call) {
        getContext().getSharedPreferences(RadioService.PREFS, Context.MODE_PRIVATE).edit().putBoolean("activa", false).apply();
        getContext().stopService(new Intent(getContext(), RadioService.class));
        call.resolve(estadoActual());
    }

    @PluginMethod
    public void estado(PluginCall call) { call.resolve(estadoActual()); }

    // La página avisa si ya está escuchando (para que no suene doble ni se pierdan mensajes)
    @PluginMethod
    public void pagina(PluginCall call) {
        RadioService.paginaEscucha = Boolean.TRUE.equals(call.getBoolean("escucha", false));
        call.resolve();
    }

    // Para que Android no "duerma" la radio cuando el celular está quieto mucho rato
    @PluginMethod
    public void pedirSinRestriccionBateria(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            i.setData(Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve(estadoActual());
        } catch (Exception e) {
            call.reject("No se pudo abrir el ajuste de batería");
        }
    }

    private JSObject estadoActual() {
        JSObject r = new JSObject();
        r.put("activa", getContext().getSharedPreferences(RadioService.PREFS, Context.MODE_PRIVATE).getBoolean("activa", false));
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        r.put("sinRestriccionBateria", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        return r;
    }
}
