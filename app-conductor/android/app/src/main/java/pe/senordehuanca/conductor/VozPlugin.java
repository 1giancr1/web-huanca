package pe.senordehuanca.conductor;

import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;

/**
 * Indicaciones por voz de la navegación (como Google Maps) y pantalla siempre encendida mientras guía.
 * window.Capacitor.Plugins.Voz.hablar({ texto })
 * window.Capacitor.Plugins.Voz.detener()
 * window.Capacitor.Plugins.Voz.pantalla({ encendida: true|false })
 */
@CapacitorPlugin(name = "Voz")
public class VozPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean lista = false;
    private String pendiente = null;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), estado -> {
            if (estado != TextToSpeech.SUCCESS) return;
            Locale peru = new Locale("es", "PE");
            int r = tts.setLanguage(peru);
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(new Locale("es"));
            // Suena como guía de navegación: baja la música un momento en lugar de cortarla
            tts.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            lista = true;
            if (pendiente != null) { decir(pendiente); pendiente = null; }
        });
    }

    private void decir(String texto) {
        Bundle p = new Bundle();
        tts.speak(texto, TextToSpeech.QUEUE_FLUSH, p, "guia");
    }

    @PluginMethod
    public void hablar(PluginCall call) {
        String texto = call.getString("texto", "");
        if (texto == null || texto.isEmpty()) { call.resolve(); return; }
        if (lista) decir(texto); else pendiente = texto;
        call.resolve();
    }

    @PluginMethod
    public void detener(PluginCall call) {
        if (tts != null) tts.stop();
        call.resolve();
    }

    @PluginMethod
    public void pantalla(PluginCall call) {
        final boolean encendida = Boolean.TRUE.equals(call.getBoolean("encendida", false));
        getActivity().runOnUiThread(() -> {
            if (encendida) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) { tts.stop(); tts.shutdown(); tts = null; }
        super.handleOnDestroy();
    }
}
