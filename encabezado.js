// Encabezado ilustrado de Espinar (pasajero y conductor).
// Dibuja montañas, la Torre de Espinar y un taxi que recorre el camino.
// Al tocar el taxi: acelera, da un saltito, prende las luces y toca la bocina.
// Solo es visual: no interviene en el funcionamiento de los portales.
(function () {
  const cont = document.getElementById("escenaEspinar");
  if (!cont) return;

  // ---------- Estilos del encabezado ----------
  const estilo = document.createElement("style");
  estilo.textContent = `
    .hero-ilustrado { position: relative; overflow: hidden; border-radius: 1.75rem; color: #fff;
      background:
        radial-gradient(90% 70% at 88% 8%, rgba(197,180,150,.22), transparent 55%),
        radial-gradient(70% 60% at 0% 0%, rgba(47,143,134,.25), transparent 60%),
        linear-gradient(165deg, #082022 0%, #0b2e31 45%, #124846 100%);
      box-shadow: 0 22px 44px -22px rgba(8,32,34,.65), inset 0 1px 0 rgba(255,255,255,.06); }
    /* Textura de grano muy suave */
    .hero-ilustrado::after { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: .09; mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
    #escenaEspinar { position: absolute; left: 0; right: 0; bottom: 0; height: 150px; }
    #escenaEspinar svg { width: 100%; height: 100%; display: block; }
    #carro { cursor: pointer; -webkit-tap-highlight-color: transparent; }
    #carro:focus { outline: none; }
    .hero-vidrio { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
    @keyframes heroSubir { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    .hero-revelar { opacity: 0; animation: heroSubir .8s cubic-bezier(.2,.7,.2,1) forwards; }
    .hero-d1 { animation-delay: .12s; } .hero-d2 { animation-delay: .24s; }
    @keyframes titilar { 0%,100% { opacity: .15; } 50% { opacity: .7; } }
    .estrella { animation: titilar 4s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) { .hero-revelar, .estrella { animation: none !important; opacity: 1 !important; } }
  `;
  document.head.appendChild(estilo);

  // ---------- Ilustración ----------
  cont.innerHTML = `
  <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="gMontLejos" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a6f69"/><stop offset="1" stop-color="#123f40"/></linearGradient>
      <linearGradient id="gMontMedio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c5a56"/><stop offset="1" stop-color="#0d3335"/></linearGradient>
      <linearGradient id="gLoma" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16484a"/><stop offset="1" stop-color="#0a2729"/></linearGradient>
      <linearGradient id="gNiebla" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7dcc6" stop-opacity="0"/><stop offset=".5" stop-color="#e7dcc6" stop-opacity=".07"/><stop offset="1" stop-color="#e7dcc6" stop-opacity="0"/></linearGradient>
      <radialGradient id="gLuna"><stop offset="0" stop-color="#f3ead6" stop-opacity=".55"/><stop offset="1" stop-color="#f3ead6" stop-opacity="0"/></radialGradient>
      <linearGradient id="gPiedra" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#eadcbc"/><stop offset=".55" stop-color="#d8c69f"/><stop offset="1" stop-color="#b39d74"/></linearGradient>
      <linearGradient id="gTaxi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset=".55" stop-color="#facc15"/><stop offset="1" stop-color="#d4a00c"/></linearGradient>
      <linearGradient id="gHaz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff7d6" stop-opacity=".9"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></linearGradient>
    </defs>

    <!-- Cielo: luna y estrellas -->
    <circle cx="364" cy="40" r="26" fill="url(#gLuna)"/>
    <circle cx="364" cy="40" r="8" fill="#efe4cc" opacity=".85"/>
    <circle class="estrella" cx="40" cy="22" r=".9" fill="#fff"/>
    <circle class="estrella" cx="120" cy="12" r=".7" fill="#fff" style="animation-delay:1.2s"/>
    <circle class="estrella" cx="215" cy="26" r=".8" fill="#fff" style="animation-delay:2.1s"/>
    <circle class="estrella" cx="262" cy="8" r=".6" fill="#fff" style="animation-delay:.6s"/>

    <!-- Cordillera lejana con nieve -->
    <path d="M0,96 L38,64 L62,78 L104,40 L140,72 L176,52 L214,80 L252,46 L292,76 L330,58 L370,84 L400,70 L400,150 L0,150 Z" fill="url(#gMontLejos)" opacity=".75"/>
    <path d="M104,40 L94,49 L101,47 L106,51 L112,46 Z M252,46 L243,54 L250,52 L255,56 L261,52 Z M38,64 L31,70 L37,69 L42,72 Z M176,52 L169,58 L175,57 L180,60 Z" fill="#f4efe4" opacity=".75"/>
    <rect x="0" y="70" width="400" height="34" fill="url(#gNiebla)"/>

    <!-- Cerros medios -->
    <path d="M0,112 C40,92 70,98 100,104 C140,112 165,88 205,92 C240,96 255,110 280,108 L280,150 L0,150 Z" fill="url(#gMontMedio)"/>

    <!-- Loma de la torre -->
    <path d="M232,122 C262,100 300,96 330,100 C360,104 382,112 410,118 L410,150 L232,150 Z" fill="url(#gLoma)"/>

    <!-- Torre de Espinar -->
    <g transform="translate(296,33)">
      <path d="M12,74 L28,74 L33,82 L7,82 Z" fill="#b39d74" opacity=".8"/>
      <path d="M10,77 H30 M9,79.5 H31" stroke="#8c7853" stroke-width=".5" opacity=".7"/>
      <rect x="0" y="54" width="40" height="20" rx="4" fill="url(#gPiedra)"/>
      <rect x="0" y="54" width="40" height="2.2" rx="1" fill="#a68f66"/>
      <path d="M17,74 V66 a3,3 0 0 1 6,0 V74 Z" fill="#7a6743"/>
      <rect x="6" y="28" width="28" height="26" fill="url(#gPiedra)"/>
      <rect x="4" y="26" width="32" height="2.6" fill="#a68f66"/>
      <path d="M17,36 h6 v8 h-6 Z M18.2,34 h3.6 v2 h-3.6 Z" fill="#a68f66" opacity=".85"/>
      <rect x="7" y="11" width="26" height="15" fill="url(#gPiedra)"/>
      <path d="M10,25 V17 a3.5,3.5 0 0 1 7,0 V25 Z M23,25 V17 a3.5,3.5 0 0 1 7,0 V25 Z" fill="#0b2a2d"/>
      <path d="M11.8,22.5 a1.7,1.9 0 0 1 3.4,0 Z M24.8,22.5 a1.7,1.9 0 0 1 3.4,0 Z" fill="#c5b496"/>
      <rect x="5" y="8.6" width="30" height="2.6" fill="#a68f66"/>
      <path d="M12,8.8 Q20,-1 28,8.8 Z" fill="url(#gPiedra)"/>
      <rect x="18.6" y="0.6" width="2.8" height="3" fill="#d8c69f"/>
      <path d="M20,0.6 V-6 M17.8,-3.8 H22.2" stroke="#e7dcc6" stroke-width="1" stroke-linecap="round"/>
      <path d="M5,8.6 V4 L6.5,1.5 L8,4 V8.6 Z M32,8.6 V4 L33.5,1.5 L35,4 V8.6 Z" fill="#d8c69f"/>
      <!-- Lado en sombra para dar volumen -->
      <path d="M26,28 H34 V54 H26 Z M27,11 H33 V26 H27 Z M28,54 H40 V74 H28 Z" fill="#000" opacity=".08"/>
    </g>

    <!-- Carretera -->
    <path id="viaBorde" d="M-40,141 C60,126 150,146 240,134 S370,120 440,128" fill="none" stroke="#071c1e" stroke-width="15" stroke-linecap="round"/>
    <path d="M-40,141 C60,126 150,146 240,134 S370,120 440,128" fill="none" stroke="#c5b496" stroke-opacity=".7" stroke-width="1" stroke-dasharray="7 7"/>
    <path id="via" d="M-40,138 C60,123 150,143 240,131 S370,117 440,125" fill="none" stroke="none"/>

    <!-- Taxi -->
    <g id="carro" role="button" tabindex="0" aria-label="Taxi">
      <g id="carroCuerpo">
        <ellipse cx="0" cy="5.2" rx="17" ry="1.8" fill="#000" opacity=".35"/>
        <polygon id="haz" points="17,-1.6 52,-8 52,6" fill="url(#gHaz)" opacity=".18"/>
        <path d="M-16.5,3.5 V-1.2 Q-16,-4.2 -11.5,-4.4 L-7.2,-4.6 L-3.2,-9.2 Q-2.2,-10.2 -0.2,-10.2 H7.4 Q9.2,-10.2 10.2,-9 L13.4,-4.6 L15.4,-4.4 Q17.4,-3.8 17.4,-1.2 V3.5 Z" fill="url(#gTaxi)"/>
        <path d="M-5.6,-4.6 L-2.4,-8.6 H2 V-4.6 Z M3.6,-4.6 V-8.6 H7.9 L10.9,-4.6 Z" fill="#0b2a2d" opacity=".82"/>
        <path d="M-3.6,-7.4 L-2.6,-8.2 H-1" stroke="#fff" stroke-width=".5" opacity=".5"/>
        <rect x="-0.6" y="-12.6" width="5.4" height="2.6" rx=".8" fill="#fff8dc" stroke="#0b2a2d" stroke-width=".4"/>
        <path d="M-15,0.4 H16" stroke="#0b2a2d" stroke-width="1.2" stroke-dasharray="1.4 1.4" opacity=".55"/>
        <rect id="faro" x="15.8" y="-2.4" width="1.8" height="1.6" rx=".4" fill="#fff7d6"/>
        <rect x="-16.9" y="-2.4" width="1.2" height="1.6" rx=".3" fill="#ef4444"/>
        <g class="rueda" data-x="-9"><circle r="3.5" fill="#0b1f22"/><circle r="1.7" fill="#9aa7ad"/><path d="M0,-1.7 V1.7 M-1.7,0 H1.7" stroke="#0b1f22" stroke-width=".5"/></g>
        <g class="rueda" data-x="10"><circle r="3.5" fill="#0b1f22"/><circle r="1.7" fill="#9aa7ad"/><path d="M0,-1.7 V1.7 M-1.7,0 H1.7" stroke="#0b1f22" stroke-width=".5"/></g>
      </g>
    </g>
  </svg>`;

  // ---------- Movimiento e interacción del taxi ----------
  const via = cont.querySelector("#via");
  const carro = cont.querySelector("#carro");
  const cuerpo = cont.querySelector("#carroCuerpo");
  const haz = cont.querySelector("#haz");
  const ruedas = [...cont.querySelectorAll(".rueda")];
  const L = via.getTotalLength();
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const VEL_BASE = 26;          // unidades por segundo
  let s = L * 0.12, v = VEL_BASE, giro = 0;
  let impulsoHasta = 0, saltoDesde = -1, ultimo = performance.now();

  function colocar(salto) {
    const p = via.getPointAtLength(Math.min(Math.max(s, 0), L));
    const q = via.getPointAtLength(Math.min(Math.max(s + 2, 0), L));
    const ang = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI;
    carro.setAttribute("transform", `translate(${p.x.toFixed(2)},${(p.y - 3 - salto).toFixed(2)}) rotate(${ang.toFixed(2)}) scale(1.3)`);
    ruedas.forEach(r => r.setAttribute("transform", `translate(${r.dataset.x},3.5) rotate(${giro.toFixed(1)})`));
  }

  function cuadro(ahora) {
    const dt = Math.min((ahora - ultimo) / 1000, 0.05);
    ultimo = ahora;
    const objetivo = ahora < impulsoHasta ? VEL_BASE * 5 : VEL_BASE;
    v += (objetivo - v) * Math.min(1, dt * (ahora < impulsoHasta ? 6 : 1.4));
    s += v * dt;
    if (s > L) s = 0;                       // vuelve a entrar por la izquierda
    giro = (giro + v * dt * 22) % 360;
    let salto = 0;
    if (saltoDesde >= 0) {
      const t = (ahora - saltoDesde) / 380;
      if (t >= 1) saltoDesde = -1; else salto = Math.sin(Math.PI * t) * 5;
    }
    haz.setAttribute("opacity", ahora < impulsoHasta ? (0.45 + 0.35 * Math.abs(Math.sin(ahora / 70))).toFixed(2) : "0.18");
    colocar(salto);
    requestAnimationFrame(cuadro);
  }

  // Bocina corta y suave (solo suena cuando la persona toca el taxi)
  let audio = null;
  function bocina() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.16].forEach(desfase => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = "triangle"; o.frequency.value = 440;
        const t0 = audio.currentTime + desfase;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
        o.connect(g).connect(audio.destination);
        o.start(t0); o.stop(t0 + 0.13);
      });
    } catch (e) { /* sin audio: no pasa nada */ }
  }

  function tocarTaxi(e) {
    e.preventDefault();
    const ahora = performance.now();
    impulsoHasta = ahora + 900;
    saltoDesde = ahora;
    bocina();
    if (reducido) { colocar(0); }
  }
  carro.addEventListener("pointerdown", tocarTaxi);
  carro.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") tocarTaxi(e); });

  if (reducido) { s = L * 0.45; colocar(0); }
  else requestAnimationFrame((t) => { ultimo = t; cuadro(t); });
})();
