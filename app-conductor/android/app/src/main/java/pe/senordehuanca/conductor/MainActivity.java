package pe.senordehuanca.conductor;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** true mientras la app está a la vista: así la radio de fondo no suena doble */
    static volatile boolean visible = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RadioFondoPlugin.class);   // radio en segundo plano
        registerPlugin(VozPlugin.class);          // indicaciones por voz de la navegación
        RadioService.paginaEscucha = false;       // la página nueva todavía no escucha
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
    }
}
