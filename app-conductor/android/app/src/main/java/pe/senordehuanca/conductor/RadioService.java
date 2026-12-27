package pe.senordehuanca.conductor;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.firestore.DocumentChange;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.ListenerRegistration;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayDeque;

/**
 * Radio de la empresa en segundo plano.
 * Queda encendido con una notificación ("Radio encendida") y reproduce los mensajes de voz
 * del canal aunque la app esté cerrada o la pantalla apagada.
 * Mientras la app está a la vista no reproduce nada: ahí suena la radio de la pantalla (radio.js).
 */
public class RadioService extends Service {
    static final String PREFS = "radio_fondo";
    /** true cuando la página de la app ya está escuchando la radio (la avisa radio.js) */
    static volatile boolean paginaEscucha = false;
    static final String ACCION_APAGAR = "pe.senordehuanca.conductor.RADIO_APAGAR";
    private static final String CANAL = "radio_empresa";
    private static final int ID_NOTIF = 4107;
    private static final String TAG = "RadioFondo";

    private ListenerRegistration escucha;
    private FirebaseFirestore db;
    private String miId = "", etiqueta = "";
    private final ArrayDeque<String> cola = new ArrayDeque<>();
    private MediaPlayer reproductor;
    private boolean sonando = false;
    private PowerManager.WakeLock wake;
    private AudioManager audio;
    private AudioFocusRequest foco;
    private final Handler hilo = new Handler(Looper.getMainLooper());

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACCION_APAGAR.equals(intent.getAction())) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("activa", false).apply();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!p.getBoolean("activa", false)) { stopSelf(); return START_NOT_STICKY; }
        miId = p.getString("miId", "");
        etiqueta = p.getString("etiqueta", "");
        try {
            mostrar("Radio encendida", "Escuchando el canal de la empresa" + (etiqueta.isEmpty() ? "" : " · " + etiqueta), true);
        } catch (Exception e) {
            // Android no deja encender el servicio desde segundo plano: se encenderá al abrir la app
            Log.w(TAG, "no se pudo iniciar en primer plano", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        conectar(p);
        return START_STICKY;
    }

    // ---------------------------------------------------------------- Firestore
    private void conectar(SharedPreferences p) {
        if (escucha != null) return;
        try {
            String nombre = "radio-" + p.getString("projectId", "");
            FirebaseApp app;
            try { app = FirebaseApp.getInstance(nombre); }
            catch (IllegalStateException e) {
                app = FirebaseApp.initializeApp(this, new FirebaseOptions.Builder()
                        .setProjectId(p.getString("projectId", ""))
                        .setApiKey(p.getString("apiKey", ""))
                        .setApplicationId(p.getString("appId", ""))
                        .build(), nombre);
            }
            db = FirebaseFirestore.getInstance(app);
            final long desde = System.currentTimeMillis();
            escucha = db.collection("radio").whereGreaterThan("ms", desde).addSnapshotListener((snap, error) -> {
                if (error != null || snap == null) { Log.w(TAG, "escucha", error); return; }
                for (DocumentChange c : snap.getDocumentChanges()) {
                    if (c.getType() != DocumentChange.Type.ADDED) continue;
                    DocumentSnapshot d = c.getDocument();
                    String de = d.getString("de");
                    if (de != null && de.equals(miId)) continue;          // los propios no suenan
                    if (MainActivity.visible && paginaEscucha) continue;  // con la app abierta (y en turno) suena la pantalla
                    Long ms = d.getLong("ms");
                    if (ms != null && System.currentTimeMillis() - ms > 120000) continue; // muy antiguos (llegaron tarde)
                    cola.add(d.getId());
                }
                siguiente();
            });
        } catch (Exception e) {
            Log.e(TAG, "no se pudo conectar", e);
        }
    }

    // ---------------------------------------------------------------- Reproducción
    private void siguiente() {
        if (sonando || cola.isEmpty() || db == null) return;
        final String id = cola.poll();
        sonando = true;
        db.collection("radio").document(id).get().addOnSuccessListener(meta -> {
            final String quien = meta.exists() && meta.getString("etiqueta") != null ? meta.getString("etiqueta") : "Radio";
            db.collection("radioAudio").document(id).get().addOnSuccessListener(d -> {
                String b64 = d.getString("audio");
                String mime = d.getString("mime");
                if (b64 == null) { terminar(null); return; }
                try {
                    File f = new File(getCacheDir(), "radio_" + id + (mime != null && mime.contains("mp4") ? ".m4a" : ".webm"));
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(Base64.decode(b64, Base64.DEFAULT)); }
                    reproducir(f, quien);
                } catch (Exception e) { Log.w(TAG, "audio", e); terminar(null); }
            }).addOnFailureListener(e -> terminar(null));
        }).addOnFailureListener(e -> terminar(null));
    }

    private void reproducir(File f, String quien) {
        try {
            tomarCpu();
            pedirFoco();
            mostrar("🔊 " + quien, "Radio de la empresa", false);
            ToneGenerator tono = new ToneGenerator(AudioManager.STREAM_MUSIC, 70);
            tono.startTone(ToneGenerator.TONE_PROP_BEEP, 150);
            hilo.postDelayed(tono::release, 400);
            reproductor = new MediaPlayer();
            reproductor.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            reproductor.setDataSource(f.getAbsolutePath());
            reproductor.setOnCompletionListener(mp -> terminar(f));
            reproductor.setOnErrorListener((mp, w, x) -> { terminar(f); return true; });
            reproductor.prepare();
            hilo.postDelayed(() -> { if (reproductor != null) reproductor.start(); }, 250);
        } catch (Exception e) {
            Log.w(TAG, "reproducir", e);
            terminar(f);
        }
    }

    private void terminar(File f) {
        if (reproductor != null) { try { reproductor.release(); } catch (Exception ignored) {} reproductor = null; }
        if (f != null) f.delete();
        sonando = false;
        if (cola.isEmpty()) {
            soltarFoco();
            soltarCpu();
            try { mostrar("Radio encendida", "Escuchando el canal de la empresa" + (etiqueta.isEmpty() ? "" : " · " + etiqueta), true); } catch (Exception ignored) {}
        }
        hilo.postDelayed(this::siguiente, 300);
    }

    private void pedirFoco() {
        if (audio == null) audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && foco == null) {
            foco = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build();
            audio.requestAudioFocus(foco);
        }
    }
    private void soltarFoco() {
        if (audio != null && foco != null && Build.VERSION.SDK_INT >= 26) audio.abandonAudioFocusRequest(foco);
        foco = null;
    }
    private void tomarCpu() {
        if (wake == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "huanca:radio");
        }
        if (!wake.isHeld()) wake.acquire(60_000);
    }
    private void soltarCpu() { if (wake != null && wake.isHeld()) wake.release(); }

    // ---------------------------------------------------------------- Notificación
    private void mostrar(String titulo, String texto, boolean silenciosa) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Radio de la empresa", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Mantiene la radio encendida para escuchar a la central y a los conductores");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        int fl = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent abrir = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), fl);
        PendingIntent apagar = PendingIntent.getService(this, 1,
                new Intent(this, RadioService.class).setAction(ACCION_APAGAR), fl);
        Notification n = new NotificationCompat.Builder(this, CANAL)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setOngoing(true)
                .setOnlyAlertOnce(silenciosa)
                .setContentIntent(abrir)
                .addAction(0, "Apagar radio", apagar)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID_NOTIF, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID_NOTIF, n);
    }

    @Override
    public void onDestroy() {
        if (escucha != null) { escucha.remove(); escucha = null; }
        if (reproductor != null) { try { reproductor.release(); } catch (Exception ignored) {} reproductor = null; }
        soltarFoco();
        soltarCpu();
        super.onDestroy();
    }
}
