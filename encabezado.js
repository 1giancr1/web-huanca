// Encabezado ilustrado de Espinar (portales del pasajero y del conductor).
// Escena por capas: cielo de atardecer, nubes, sol, cordillera con relieve y nieve,
// la Torre de Espinar, un cóndor planeando, ichu y la carretera con el taxi.
// - Toca el taxi: acelera, salta, prende luces, suelta humo y toca la bocina.
// - Toca la torre: las campanas repican.
// Solo es visual: no interviene en el funcionamiento de los portales.
(function () {
  const cont = document.getElementById("escenaEspinar");
  if (!cont) return;
  const hero = cont.closest(".hero-ilustrado");
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const W = 400, H = 180;

  // ---------------------------------------------------------------------------
  // ESTILOS
  // ---------------------------------------------------------------------------
  const estilo = document.createElement("style");
  estilo.textContent = `
    .hero-ilustrado { position: relative; overflow: hidden; border-radius: 1.75rem; color: #fff; isolation: isolate;
      background:
        radial-gradient(60% 45% at 90% 78%, rgba(240,190,120,.42), transparent 70%),
        radial-gradient(80% 60% at 10% 0%, rgba(47,143,134,.22), transparent 60%),
        linear-gradient(180deg, #051719 0%, #092a2d 38%, #134440 68%, #3f6150 100%);
      box-shadow: 0 24px 48px -24px rgba(8,32,34,.7), inset 0 1px 0 rgba(255,255,255,.07); }
    .hero-ilustrado::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 30; opacity: .07; mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
    #escenaEspinar { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
    #escenaEspinar .capa { position: absolute; left: 0; right: 0; bottom: 0; height: ${H}px; width: 100%; display: block; overflow: visible; }
    #escenaEspinar .nube { position: absolute; border-radius: 50%; filter: blur(2px);
      background: radial-gradient(ellipse at center, rgba(238,226,204,.26) 0%, rgba(238,226,204,.10) 45%, transparent 70%);
      animation: nubeViaja linear infinite; }
    @keyframes nubeViaja { from { transform: translateX(-160px); } to { transform: translateX(520px); } }
    #escenaEspinar .sol { position: absolute; width: 30px; height: 30px; border-radius: 50%;
      background: radial-gradient(circle at 40% 40%, #fff3d4, #f4c983 60%, #e9a95c);
      box-shadow: 0 0 40px 18px rgba(244,190,120,.35), 0 0 90px 40px rgba(244,190,120,.18); }
    #carro, #torre { pointer-events: visiblePainted; cursor: pointer; -webkit-tap-highlight-color: transparent; outline: none; }
    #torre .campana { transform-box: fill-box; transform-origin: 50% 0%; }
    #torre.repicar .campana { animation: repique .5s ease-in-out 4; }
    #torre.repicar .campana + .campana { animation-delay: .12s; }
    @keyframes repique { 0%,100% { transform: rotate(0); } 25% { transform: rotate(16deg); } 75% { transform: rotate(-16deg); } }
    #torre .halo-torre { opacity: 0; transition: opacity .6s; }
    #torre.repicar .halo-torre { opacity: 1; }
    .condor-x { animation: condorX 46s linear infinite; }
    .condor-y { animation: condorY 7s ease-in-out infinite alternate; }
    @keyframes condorX { from { transform: translateX(-40px); } to { transform: translateX(460px); } }
    @keyframes condorY { from { transform: translateY(0) rotate(-2deg); } to { transform: translateY(9px) rotate(3deg); } }
    .ichu { transform-box: fill-box; transform-origin: 50% 100%; animation: mecer 5s ease-in-out infinite alternate; }
    @keyframes mecer { from { transform: rotate(-3deg); } to { transform: rotate(3.5deg); } }
    .humo { transform-box: fill-box; transform-origin: center; opacity: 0; }
    .humo.sale { animation: humo .9s ease-out forwards; }
    @keyframes humo { 0% { opacity: .55; transform: translate(0,0) scale(.6); } 100% { opacity: 0; transform: translate(-9px,-4px) scale(2.4); } }
    .hero-vidrio { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
    @keyframes heroSubir { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    .hero-revelar { opacity: 0; animation: heroSubir .9s cubic-bezier(.2,.7,.2,1) forwards; }
    .hero-d1 { animation-delay: .15s; } .hero-d2 { animation-delay: .3s; }
    .pista-escena { position: absolute; right: 12px; bottom: 10px; z-index: 40; font-size: 10px; font-weight: 700; letter-spacing: .02em;
      color: #f3ead6; padding: 4px 10px; border-radius: 999px; background: rgba(8,32,34,.45); border: 1px solid rgba(255,255,255,.18);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); opacity: 0; transform: translateY(6px); transition: opacity .6s, transform .6s; pointer-events: none; }
    .pista-escena.ver { opacity: 1; transform: none; }
    @media (prefers-reduced-motion: reduce) {
      .hero-revelar, .nube, .condor-x, .condor-y, .ichu { animation: none !important; opacity: 1 !important; }
    }
  `;
  document.head.appendChild(estilo);

  // ---------------------------------------------------------------------------
  // UTILIDADES
  // ---------------------------------------------------------------------------
  function azar(semilla) {
    return function () {
      semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0;
      let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Cresta montañosa natural a partir de puntos clave (desplazamiento del punto medio)
  function cresta(clave, aspereza, iter, semilla) {
    const r = azar(semilla);
    let pts = clave.map(p => [p[0], p[1]]);
    let amp = aspereza;
    for (let k = 0; k < iter; k++) {
      const nuevos = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
        nuevos.push([(a[0] + b[0]) / 2 + (r() - .5) * largo * .08, (a[1] + b[1]) / 2 + (r() - .5) * largo * amp], b);
      }
      pts = nuevos; amp *= .58;
    }
    return pts;
  }
  const f = n => n.toFixed(1);
  const camino = pts => pts.map((p, i) => (i ? "L" : "M") + f(p[0]) + "," + f(p[1])).join(" ");
  const cerrado = pts => camino(pts) + ` L${W + 20},${H} L-20,${H} Z`;

  // Caras en sombra (la luz viene del sol, a la derecha): ladera izquierda de cada pico
  function sombras(clave, pts, intensidad) {
    let d = "";
    for (let i = 1; i < clave.length - 1; i++) {
      const [px, py] = clave[i];
      if (!(py < clave[i - 1][1] && py < clave[i + 1][1])) continue;
      const vx = clave[i - 1][0];
      const tramo = pts.filter(p => p[0] >= vx && p[0] <= px);
      if (tramo.length < 2) continue;
      // Cara en sombra: entre la ladera izquierda, el "lomo" que baja del pico y una línea
      // inclinada desde el valle (sin bordes verticales duros)
      const lomo = px - (px - vx) * .1;
      const desdeValle = vx + (px - vx) * .45;
      d += camino(tramo) + ` L${f(lomo)},${H} L${f(desdeValle)},${H} Z `;
    }
    return d;
  }
  // Nieve en las cumbres que superan la línea de nieve
  function nieve(pts, linea, semilla) {
    const r = azar(semilla);
    const abajo = pts.map(p => [p[0], p[1] < linea ? p[1] + (linea - p[1]) * .82 + r() * 2.2 : p[1]]).reverse();
    return camino(pts) + " " + abajo.map(p => "L" + f(p[0]) + "," + f(p[1])).join(" ") + " Z";
  }

  // ---------------------------------------------------------------------------
  // MONTAÑAS
  // ---------------------------------------------------------------------------
  const claveLejos = [[-20,96],[22,72],[58,84],[104,36],[146,74],[186,56],[222,82],[264,42],[302,70],[338,60],[372,84],[420,72]];
  const claveMedio = [[-20,120],[34,100],[82,112],[128,88],[172,114],[214,98],[252,118],[292,104],[334,122],[372,110],[420,120]];
  const claveCerca = [[-20,150],[36,138],[92,146],[146,136],[196,150],[236,142],[268,128],[300,119],[340,118],[378,126],[420,134]];
  const lejos = cresta(claveLejos, .32, 6, 11);
  const medio = cresta(claveMedio, .26, 6, 23);
  const cerca = cresta(claveCerca, .12, 5, 37);

  const capaMontes = `
  <svg class="capa" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <filter id="roca" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".022 .04" numOctaves="5" seed="7" result="ruido"/>
        <feDiffuseLighting in="ruido" surfaceScale="2.6" lighting-color="#fff" result="luz"><feDistantLight azimuth="330" elevation="45"/></feDiffuseLighting>
        <feComposite in="SourceGraphic" in2="luz" operator="arithmetic" k1=".55" k2=".56" k3="0" k4="0" result="tex"/>
        <feComposite in="tex" in2="SourceAlpha" operator="in"/>
      </filter>
      <filter id="rocaSuave" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".03 .09" numOctaves="3" seed="4" result="ruido"/>
        <feDiffuseLighting in="ruido" surfaceScale="2.2" lighting-color="#fff" result="luz"><feDistantLight azimuth="330" elevation="48"/></feDiffuseLighting>
        <feComposite in="SourceGraphic" in2="luz" operator="arithmetic" k1=".55" k2=".55" k3="0" k4="0" result="tex"/>
        <feComposite in="tex" in2="SourceAlpha" operator="in"/>
      </filter>
      <linearGradient id="gLejos" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a8f86"/><stop offset=".6" stop-color="#2d625d"/><stop offset="1" stop-color="#1c4746"/></linearGradient>
      <linearGradient id="gMedio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a706a"/><stop offset=".7" stop-color="#1b4a48"/><stop offset="1" stop-color="#12393a"/></linearGradient>
      <linearGradient id="gCerca" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b5b4f"/><stop offset=".5" stop-color="#163f3d"/><stop offset="1" stop-color="#0a2628"/></linearGradient>
      <linearGradient id="gNieve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#cfdcd7"/></linearGradient>
      <linearGradient id="gSombra" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03161a" stop-opacity=".55"/><stop offset="1" stop-color="#03161a" stop-opacity="0"/></linearGradient>
      <linearGradient id="gBruma" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9c8a4" stop-opacity="0"/><stop offset=".55" stop-color="#d9c8a4" stop-opacity=".16"/><stop offset="1" stop-color="#d9c8a4" stop-opacity="0"/></linearGradient>
      <linearGradient id="gContraluz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4c983" stop-opacity="0"/><stop offset="1" stop-color="#f4c983" stop-opacity=".22"/></linearGradient>
      <filter id="difuso" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <clipPath id="cLejos"><path d="${cerrado(lejos)}"/></clipPath>
      <clipPath id="cMedio"><path d="${cerrado(medio)}"/></clipPath>
      <clipPath id="cCerca"><path d="${cerrado(cerca)}"/></clipPath>
    </defs>

    <!-- Cordillera lejana nevada -->
    <g filter="url(#roca)" opacity=".92">
      <path d="${cerrado(lejos)}" fill="url(#gLejos)"/>
      <path d="${nieve(lejos, 64, 5)}" fill="url(#gNieve)" clip-path="url(#cLejos)"/>
    </g>
    <g clip-path="url(#cLejos)"><path d="${sombras(claveLejos, lejos)}" fill="url(#gSombra)" filter="url(#difuso)" opacity=".7"/></g>
    <rect x="-20" y="0" width="${W + 40}" height="${H}" fill="url(#gContraluz)" clip-path="url(#cLejos)"/>
    <rect x="-20" y="66" width="${W + 40}" height="44" fill="url(#gBruma)"/>

    <!-- Cerros medios -->
    <g filter="url(#roca)">
      <path d="${cerrado(medio)}" fill="url(#gMedio)"/>
    </g>
    <g clip-path="url(#cMedio)"><path d="${sombras(claveMedio, medio)}" fill="url(#gSombra)" filter="url(#difuso)" opacity=".75"/></g>
    <rect x="-20" y="0" width="${W + 40}" height="${H}" fill="url(#gContraluz)" clip-path="url(#cMedio)" opacity=".7"/>
    <rect x="-20" y="100" width="${W + 40}" height="40" fill="url(#gBruma)" opacity=".8"/>

    <!-- Lomas cercanas (puna) -->
    <g filter="url(#rocaSuave)">
      <path d="${cerrado(cerca)}" fill="url(#gCerca)"/>
    </g>
    <path d="${camino(cerca)}" fill="none" stroke="#e9c98f" stroke-opacity=".28" stroke-width=".8"/>
  </svg>`;

  // ---------------------------------------------------------------------------
  // TORRE DE ESPINAR (dibujada en una caja de 100 x 262 y luego escalada)
  // ---------------------------------------------------------------------------
  // Hiladas de piedra para dar textura de sillar
  function hiladas(x1, x2, y1, y2, paso, desfase) {
    let d = "";
    for (let y = y1 + paso, k = 0; y < y2; y += paso, k++) {
      d += `M${x1},${y} H${x2} `;
      for (let x = x1 + ((k % 2) ? paso * 1.6 : desfase); x < x2; x += paso * 3.2) d += `M${f(x)},${y - paso} V${y} `;
    }
    return d;
  }
  const torreSvg = `
    <defs>
      <linearGradient id="gPiedra" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a99169"/><stop offset=".35" stop-color="#cdb791"/><stop offset=".8" stop-color="#e6d6b2"/><stop offset="1" stop-color="#f1e3c2"/></linearGradient>
      <linearGradient id="gPiedraV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
      <linearGradient id="gCilindro" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8e7853"/><stop offset=".5" stop-color="#cbb48c"/><stop offset="1" stop-color="#ead9b5"/></linearGradient>
      <linearGradient id="gHueco" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1d1e"/><stop offset="1" stop-color="#1f3333"/></linearGradient>
      <radialGradient id="gCampana" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#f1d48a"/><stop offset=".6" stop-color="#b88a35"/><stop offset="1" stop-color="#6e4f19"/></radialGradient>
      <radialGradient id="gHaloTorre"><stop offset="0" stop-color="#f4d9a0" stop-opacity=".45"/><stop offset="1" stop-color="#f4d9a0" stop-opacity="0"/></radialGradient>
      <pattern id="pFriso" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#c2aa80"/><circle cx="4" cy="4" r="2" fill="none" stroke="#8f7852" stroke-width=".9"/><circle cx="4" cy="4" r=".7" fill="#8f7852"/></pattern>
      <pattern id="pColumna" width="6" height="5" patternUnits="userSpaceOnUse"><rect width="6" height="5" fill="#d9c59e"/><path d="M0,5 L6,0" stroke="#a48c63" stroke-width="1"/></pattern>
    </defs>
    <ellipse class="halo-torre" cx="50" cy="95" rx="95" ry="120" fill="url(#gHaloTorre)"/>
    <!-- Sombra proyectada -->
    <ellipse cx="30" cy="232" rx="70" ry="8" fill="#021012" opacity=".35"/>

    <!-- Escalinata con muros laterales -->
    <path d="M30,232 H70 L84,262 H16 Z" fill="#b8a27b"/>
    <path d="M27,236 H73 M24,242 H76 M21,248 H79 M18,255 H82" stroke="#8c7653" stroke-width="1.2" opacity=".8"/>
    <path d="M22,232 H30 L16,262 H6 Z" fill="#9c8661"/>
    <path d="M70,232 H78 L94,262 H84 Z" fill="#d6c29c"/>

    <!-- Base ancha con extremos redondeados -->
    <rect x="-6" y="226" width="112" height="7" rx="2" fill="#9f8962"/>
    <path d="M14,198 H86 A14,14 0 0 1 100,212 V226 H0 V212 A14,14 0 0 1 14,198 Z" fill="url(#gPiedra)"/>
    <path d="M0,212 A14,14 0 0 1 14,198 H22 V226 H0 Z" fill="url(#gCilindro)" opacity=".55"/>
    <path d="M78,198 H86 A14,14 0 0 1 100,212 V226 H78 Z" fill="url(#gCilindro)" opacity=".35"/>
    <path d="${hiladas(2, 98, 198, 226, 5.6, 3)}" stroke="#7f6a48" stroke-width=".45" opacity=".35"/>
    <path d="M42,226 V211 A8,8 0 0 1 58,211 V226 Z" fill="#4a3d26"/>
    <path d="M44,226 V211.5 A6,6 0 0 1 56,211.5 V226 Z" fill="#6d5a37"/>
    <path d="M50,205.5 V226" stroke="#3d321f" stroke-width=".8"/>
    <rect x="-3" y="194" width="106" height="5" rx="1" fill="#a48d65"/>
    <rect x="-3" y="194" width="106" height="1.4" fill="#e6d6b2" opacity=".7"/>

    <!-- Fuste -->
    <rect x="14" y="118" width="72" height="76" fill="url(#gPiedra)"/>
    <rect x="14" y="118" width="72" height="76" fill="url(#gPiedraV)"/>
    <path d="${hiladas(14, 86, 118, 194, 5.4, 4)}" stroke="#7f6a48" stroke-width=".45" opacity=".33"/>
    <rect x="14" y="123" width="72" height="8" fill="url(#pFriso)"/>
    <rect x="14" y="122" width="72" height="1.2" fill="#8f7852"/>
    <rect x="14" y="131" width="72" height="1.2" fill="#8f7852"/>
    <!-- Escudo labrado -->
    <g fill="#bfa57b" stroke="#7c6644" stroke-width=".8">
      <path d="M38,150 C34,146 34,141 38,139 C36,145 41,147 42,150 Z"/>
      <path d="M62,150 C66,146 66,141 62,139 C64,145 59,147 58,150 Z"/>
      <path d="M43,144 H57 V158 C57,164 50,168 50,168 C50,168 43,164 43,158 Z"/>
      <path d="M44,144 L46,139 L48,142 L50,137 L52,142 L54,139 L56,144 Z"/>
      <path d="M50,148 V162 M45.5,154 H54.5" stroke-width=".9"/>
      <path d="M40,170 C44,174 56,174 60,170 L58,176 C54,178 46,178 42,176 Z"/>
    </g>
    <rect x="14" y="118" width="3" height="76" fill="#000" opacity=".1"/>
    <rect x="83" y="118" width="3" height="76" fill="#fff7e2" opacity=".25"/>

    <!-- Cornisa media -->
    <rect x="9" y="110" width="82" height="4.5" rx=".8" fill="#a48d65"/>
    <rect x="11" y="114.5" width="78" height="4" fill="#c2aa80"/>
    <rect x="9" y="110" width="82" height="1.2" fill="#efe0bd" opacity=".7"/>

    <!-- Campanario -->
    <rect x="14" y="58" width="72" height="52" fill="url(#gPiedra)"/>
    <path d="${hiladas(14, 86, 58, 110, 5.4, 2)}" stroke="#7f6a48" stroke-width=".4" opacity=".25"/>
    <path d="M24,108 V74 A10,10 0 0 1 44,74 V108 Z M56,108 V74 A10,10 0 0 1 76,74 V108 Z" fill="url(#gHueco)"/>
    <path d="M22.5,108 V74 A11.5,11.5 0 0 1 45.5,74 V108 M54.5,108 V74 A11.5,11.5 0 0 1 77.5,74 V108" fill="none" stroke="#8f7852" stroke-width="1.4"/>
    <path d="M25,103 H43 M57,103 H75" stroke="#7c6644" stroke-width="1"/>
    <g class="campana">
      <path d="M34,76 V79" stroke="#3a2a10" stroke-width="1"/>
      <path d="M27.5,94 C27.5,85 29.5,79 34,79 C38.5,79 40.5,85 40.5,94 L42,96 H26 Z" fill="url(#gCampana)"/>
      <circle cx="34" cy="97.6" r="1.6" fill="#6e4f19"/>
    </g>
    <g class="campana">
      <path d="M66,76 V79" stroke="#3a2a10" stroke-width="1"/>
      <path d="M59.5,94 C59.5,85 61.5,79 66,79 C70.5,79 72.5,85 72.5,94 L74,96 H58 Z" fill="url(#gCampana)"/>
      <circle cx="66" cy="97.6" r="1.6" fill="#6e4f19"/>
    </g>
    <!-- Columnas labradas -->
    <rect x="14" y="62" width="6.5" height="44" fill="url(#pColumna)"/>
    <rect x="46.8" y="62" width="6.4" height="44" fill="url(#pColumna)"/>
    <rect x="79.5" y="62" width="6.5" height="44" fill="url(#pColumna)"/>
    <path d="M12.5,58 H22 V62 H12.5 Z M45.3,58 H54.7 V62 H45.3 Z M78,58 H87.5 V62 H78 Z" fill="#b39c74"/>
    <path d="M12.5,106 H22 V110 H12.5 Z M45.3,106 H54.7 V110 H45.3 Z M78,106 H87.5 V110 H78 Z" fill="#b39c74"/>
    <rect x="14" y="58" width="3" height="52" fill="#000" opacity=".1"/>

    <!-- Cornisa superior con friso -->
    <rect x="10" y="48" width="80" height="9" fill="url(#pFriso)"/>
    <rect x="7" y="44" width="86" height="4.5" rx=".8" fill="#a48d65"/>
    <rect x="7" y="44" width="86" height="1.2" fill="#efe0bd" opacity=".7"/>
    <rect x="10" y="56.5" width="80" height="1.6" fill="#8f7852"/>

    <!-- Pináculos en las esquinas -->
    <g fill="url(#gPiedra)">
      <path d="M10,44 V33 H22 V44 Z"/><path d="M78,44 V33 H90 V44 Z"/>
      <path d="M9,33 H23 V30.5 H9 Z" fill="#a48d65"/><path d="M77,33 H91 V30.5 H77 Z" fill="#a48d65"/>
      <circle cx="16" cy="26.5" r="4"/><circle cx="84" cy="26.5" r="4"/>
      <path d="M16,22.5 V17 M84,22.5 V17" stroke="#d8c39c" stroke-width="1.4" stroke-linecap="round"/>
    </g>
    <!-- Cúpula con nervaduras -->
    <path d="M28,44 C28,28 36,21 50,21 C64,21 72,28 72,44 Z" fill="url(#gPiedra)"/>
    <path d="M50,21 V44 M50,21 C43,26 40,34 39,44 M50,21 C57,26 60,34 61,44 M50,21 C38,25 32,34 31,44 M50,21 C62,25 68,34 69,44" fill="none" stroke="#8f7852" stroke-width=".7" opacity=".7"/>
    <rect x="26" y="42" width="48" height="2.5" fill="#a48d65"/>
    <!-- Linterna y cruz -->
    <rect x="45.5" y="13" width="9" height="8.5" fill="url(#gPiedra)"/>
    <path d="M44.5,13 H55.5 V11 H44.5 Z" fill="#a48d65"/>
    <path d="M47,15.5 V20 M50,15.5 V20 M53,15.5 V20" stroke="#5b4a2c" stroke-width=".8"/>
    <path d="M50,11 V-1 M45.5,3.2 H54.5" stroke="#e8d7b0" stroke-width="1.6" stroke-linecap="round"/>
    <!-- Luz del atardecer en el borde derecho -->
    <path d="M86,58 V194 M100,212 V226 M93,44 V48.5" stroke="#ffe3ad" stroke-width="1.2" opacity=".55"/>
  `;

  // ---------------------------------------------------------------------------
  // CÓNDOR, ICHU, CARRETERA Y TAXI
  // ---------------------------------------------------------------------------
  const condor = `
    <g class="condor-x"><g class="condor-y"><g transform="translate(0,30) scale(.9)" fill="#051315" opacity=".82">
      <path d="M0,0 C-5,-2.6 -11,-2.2 -17,1 L-19.5,1.4 L-17.6,2.2 L-19.8,3 L-17.2,3.2 L-18.8,4.4 L-15.6,3.8 C-10,2 -4,1.6 0,2.6 C4,1.6 10,2 15.6,3.8 L18.8,4.4 L17.2,3.2 L19.8,3 L17.6,2.2 L19.5,1.4 L17,1 C11,-2.2 5,-2.6 0,0 Z"/>
      <path d="M-1.6,0.4 C-1.4,-1.2 1.4,-1.2 1.6,0.4 L1,2.4 H-1 Z"/>
      <path d="M-1.2,-0.2 C-0.4,-0.9 0.4,-0.9 1.2,-0.2" stroke="#e9e3d6" stroke-width=".7" fill="none"/>
    </g></g></g>`;

  function matas(cx, cy, n, alto, semilla, demora) {
    const r = azar(semilla);
    let d = "";
    for (let i = 0; i < n; i++) {
      const ang = (-60 + 120 * (i / (n - 1))) + (r() - .5) * 12;
      const h = alto * (.65 + r() * .5);
      const rad = ang * Math.PI / 180;
      const tx = cx + Math.sin(rad) * h, ty = cy - Math.cos(rad) * h;
      const qx = cx + Math.sin(rad) * h * .35 + (r() - .5) * 3, qy = cy - Math.cos(rad) * h * .7;
      d += `M${f(cx + (r() - .5) * 3)},${f(cy)} Q${f(qx)},${f(qy)} ${f(tx)},${f(ty)} `;
    }
    return `<path class="ichu" style="animation-delay:${demora}s" d="${d}" fill="none" stroke="#c9b27a" stroke-width=".9" stroke-linecap="round" opacity=".9"/>
            <path class="ichu" style="animation-delay:${demora + .7}s" d="${d}" fill="none" stroke="#8d8452" stroke-width=".6" stroke-linecap="round" opacity=".6" transform="translate(1.5,0)"/>`;
  }

  const VIA = "M-80,168 C30,155 130,174 236,161 S380,148 480,158";
  const capaVia = `
  <svg class="capa" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="gTaxi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a8"/><stop offset=".35" stop-color="#fbd33f"/><stop offset=".8" stop-color="#e8b10d"/><stop offset="1" stop-color="#b98908"/></linearGradient>
      <linearGradient id="gVidrio" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9cc3c4"/><stop offset=".5" stop-color="#2c4c50"/><stop offset="1" stop-color="#0f2427"/></linearGradient>
      <radialGradient id="gLlanta" cx=".4" cy=".4" r=".7"><stop offset="0" stop-color="#e6ecee"/><stop offset=".6" stop-color="#9aa7ad"/><stop offset="1" stop-color="#5e6b70"/></radialGradient>
      <linearGradient id="gHaz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff6d2" stop-opacity=".95"/><stop offset="1" stop-color="#fff6d2" stop-opacity="0"/></linearGradient>
      <pattern id="pDamero" width="2.4" height="1.2" patternUnits="userSpaceOnUse"><rect width="2.4" height="1.2" fill="#fbd33f"/><rect width="1.2" height=".6" fill="#14201f"/><rect x="1.2" y=".6" width="1.2" height=".6" fill="#14201f"/></pattern>
      <linearGradient id="gAsfalto" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b3436"/><stop offset="1" stop-color="#081b1d"/></linearGradient>
    </defs>

    ${condor}

    <!-- Carretera -->
    <path d="${VIA}" fill="none" stroke="#061517" stroke-width="22" stroke-linecap="round" opacity=".55" transform="translate(0,2)"/>
    <path d="${VIA}" fill="none" stroke="url(#gAsfalto)" stroke-width="19" stroke-linecap="round"/>
    <path d="${VIA}" fill="none" stroke="#e7d3a6" stroke-opacity=".35" stroke-width=".8" transform="translate(0,-9)"/>
    <path d="${VIA}" fill="none" stroke="#e7d3a6" stroke-opacity=".75" stroke-width="1" stroke-dasharray="9 8"/>
    <path id="via" d="${VIA}" fill="none" stroke="none"/>

    <!-- Ichu (paja de la puna) -->
    ${matas(18, 150, 9, 10, 3, 0)}
    ${matas(84, 156, 8, 8, 5, .6)}
    ${matas(196, 150, 9, 9, 7, 1.1)}
    ${matas(262, 147, 7, 8, 9, .3)}
    ${matas(392, 143, 9, 11, 13, .9)}

    <!-- Taxi (mirando a la derecha: capó adelante, maletera atrás) -->
    <g id="carro" role="button" tabindex="0" aria-label="Taxi">
      <ellipse cx="0" cy="7.6" rx="23" ry="2.2" fill="#000" opacity=".38"/>
      <polygon id="haz" points="22.6,-3 64,-11 64,7" fill="url(#gHaz)" opacity=".16"/>
      <circle class="humo" cx="-24" cy="2" r="2.2" fill="#d6d3cb"/>
      <circle class="humo" cx="-25" cy="0.5" r="1.8" fill="#d6d3cb" style="animation-delay:.12s"/>
      <circle class="humo" cx="-23" cy="-0.5" r="1.5" fill="#d6d3cb" style="animation-delay:.24s"/>
      <!-- Carrocería -->
      <path d="M-22.4,3.4 V-2.2 Q-22.2,-5.4 -19,-5.7 L-15.4,-6.1 L-11.6,-11.7 Q-10.8,-12.7 -9.4,-12.7 H3.4 Q4.7,-12.7 5.6,-11.8 L11.2,-6.3 L19.2,-5.1 Q22.6,-4.5 22.8,-1.2 V3.4 Z" fill="url(#gTaxi)"/>
      <path d="M-21.6,-4.6 Q-20,-5.4 -15.4,-5.8 L11.6,-5.9 L19,-4.8" fill="none" stroke="#fff6c8" stroke-width=".6" opacity=".7"/>
      <!-- Ventanas -->
      <path d="M-14,-6.5 L-10.7,-11.5 H-3.4 V-6.5 Z" fill="url(#gVidrio)"/>
      <path d="M-1.9,-6.5 V-11.5 H3.3 L8.6,-6.5 Z" fill="url(#gVidrio)"/>
      <path d="M-9.6,-10.6 L-12.2,-7.2 M1.2,-10.8 L3.6,-7.4" stroke="#fff" stroke-width=".55" opacity=".45"/>
      <!-- Franja a cuadros y detalles -->
      <rect x="-20.6" y="-1.6" width="41.4" height="2.4" fill="url(#pDamero)" opacity=".95"/>
      <path d="M-2.6,-6 V2.6" stroke="#8a6a08" stroke-width=".5" opacity=".6"/>
      <rect x="-1.4" y="-4.6" width="2.6" height=".8" rx=".4" fill="#8a6a08" opacity=".7"/>
      <path d="M9.6,-6.6 L11.4,-7.4 L11.8,-6.2 Z" fill="#14201f"/>
      <!-- Letrero TAXI -->
      <rect x="-6.2" y="-15.9" width="8.6" height="3.4" rx="1" fill="#fffbe8" stroke="#14201f" stroke-width=".45"/>
      <text x="-1.9" y="-13.3" text-anchor="middle" font-size="2.5" font-weight="800" font-family="Arial, sans-serif" fill="#14201f">TAXI</text>
      <!-- Luces -->
      <path id="faro" d="M21.2,-3.9 H22.7 V-1.8 H21 Z" fill="#fffbe0"/>
      <rect x="-22.9" y="-3.6" width="1.5" height="2.2" rx=".4" fill="#e23b3b"/>
      <!-- Parachoques -->
      <rect x="19.8" y="1.6" width="3.4" height="1.9" rx=".7" fill="#3a3f40"/>
      <rect x="-23" y="1.6" width="3.2" height="1.9" rx=".7" fill="#3a3f40"/>
      <!-- Ruedas -->
      <circle cx="-13" cy="3.4" r="5.1" fill="#0b1416"/>
      <circle cx="13.6" cy="3.4" r="5.1" fill="#0b1416"/>
      <g class="rueda" data-x="-13"><circle r="4.2" fill="#121a1c"/><circle r="2.6" fill="url(#gLlanta)"/><path d="M0,-2.5 V2.5 M-2.4,-.8 L2.4,.8 M-2.4,.8 L2.4,-.8" stroke="#4d585c" stroke-width=".45"/><circle r=".8" fill="#2a3234"/></g>
      <g class="rueda" data-x="13.6"><circle r="4.2" fill="#121a1c"/><circle r="2.6" fill="url(#gLlanta)"/><path d="M0,-2.5 V2.5 M-2.4,-.8 L2.4,.8 M-2.4,.8 L2.4,-.8" stroke="#4d585c" stroke-width=".45"/><circle r=".8" fill="#2a3234"/></g>
    </g>
  </svg>`;

  // ---------------------------------------------------------------------------
  // ARMADO DE LA ESCENA
  // ---------------------------------------------------------------------------
  const nubes = [
    { top: 14, w: 150, h: 26, dur: 95, delay: -20 },
    { top: 32, w: 110, h: 18, dur: 120, delay: -70 },
    { top: 52, w: 180, h: 30, dur: 140, delay: -5 },
    { top: 70, w: 90, h: 14, dur: 80, delay: -45 }
  ].map(n => `<div class="nube" style="top:${n.top}%;left:0;width:${n.w}px;height:${n.h}px;animation-duration:${n.dur}s;animation-delay:${n.delay}s"></div>`).join("");

  cont.innerHTML = `
    ${nubes}
    <div class="sol" style="right:7%;bottom:${H - 74}px"></div>
    ${capaMontes}
    <svg class="capa" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g id="torre" role="button" tabindex="0" aria-label="Torre de Espinar" transform="translate(301,24) scale(.385)">${torreSvg}</g>
    </svg>
    ${capaVia}`;

  // Pista para descubrir la interacción (solo la primera visita)
  let pista = null;
  try {
    if (!localStorage.getItem("sh_pista_escena")) {
      pista = document.createElement("div");
      pista.className = "pista-escena";
      pista.textContent = "Toca el taxi o la torre";
      (hero || cont).appendChild(pista);
      setTimeout(() => pista && pista.classList.add("ver"), 2200);
      setTimeout(() => pista && pista.classList.remove("ver"), 8000);
    }
  } catch (e) {}
  function ocultarPista() {
    try { localStorage.setItem("sh_pista_escena", "1"); } catch (e) {}
    if (pista) pista.classList.remove("ver");
  }

  // ---------------------------------------------------------------------------
  // SONIDOS (solo cuando la persona toca)
  // ---------------------------------------------------------------------------
  let audio = null;
  function ctx() { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); return audio; }
  function tono(frec, ini, dur, vol, tipo) {
    const a = ctx(), o = a.createOscillator(), g = a.createGain();
    o.type = tipo; o.frequency.value = frec;
    const t0 = a.currentTime + ini;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + dur + .02);
  }
  function bocina() { try { [0, .17].forEach(d => { tono(415, d, .12, .05, "triangle"); tono(523, d, .12, .03, "triangle"); }); } catch (e) {} }
  function campanas() {
    try {
      [[0, 392], [.5, 330], [1, 392], [1.5, 294]].forEach(([d, fr]) => {
        tono(fr, d, 1.8, .045, "sine"); tono(fr * 2.4, d, 1.1, .015, "sine"); tono(fr * 3.01, d, .7, .008, "sine");
      });
    } catch (e) {}
  }

  // ---------------------------------------------------------------------------
  // TORRE: repique de campanas
  // ---------------------------------------------------------------------------
  const torre = cont.querySelector("#torre");
  let repicando = false;
  function tocarTorre(e) {
    e.preventDefault(); ocultarPista();
    if (repicando) return;
    repicando = true;
    torre.classList.add("repicar");
    campanas();
    if (navigator.vibrate) navigator.vibrate([12, 60, 12]);
    setTimeout(() => { torre.classList.remove("repicar"); repicando = false; }, 2100);
  }
  torre.addEventListener("pointerdown", tocarTorre);
  torre.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") tocarTorre(e); });

  // ---------------------------------------------------------------------------
  // TAXI: recorre la carretera de izquierda a derecha
  // ---------------------------------------------------------------------------
  const via = cont.querySelector("#via");
  const carro = cont.querySelector("#carro");
  const haz = cont.querySelector("#haz");
  const ruedas = [...cont.querySelectorAll(".rueda")];
  const humos = [...cont.querySelectorAll(".humo")];
  const L = via.getTotalLength();
  const ESCALA = .92, VEL_BASE = 24;
  let s = L * .16, v = VEL_BASE, giro = 0, impulsoHasta = 0, saltoDesde = -1, ultimo = performance.now();

  function colocar(salto, ahora) {
    const p = via.getPointAtLength(Math.min(Math.max(s, 0), L));
    const q = via.getPointAtLength(Math.min(Math.max(s + 3, 0), L));
    const ang = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI;
    const vaiven = reducido ? 0 : Math.sin(ahora / 110) * .25;
    carro.setAttribute("transform", `translate(${f(p.x)},${(p.y - 7.6 * ESCALA - salto + vaiven).toFixed(2)}) rotate(${ang.toFixed(2)}) scale(${ESCALA})`);
    ruedas.forEach(r => r.setAttribute("transform", `translate(${r.dataset.x},3.4) rotate(${giro.toFixed(1)})`));
  }

  function cuadro(ahora) {
    const dt = Math.min((ahora - ultimo) / 1000, .05);
    ultimo = ahora;
    const acelerando = ahora < impulsoHasta;
    v += ((acelerando ? VEL_BASE * 5 : VEL_BASE) - v) * Math.min(1, dt * (acelerando ? 5 : 1.3));
    s += v * dt;
    if (s > L) s = 0;
    giro = (giro + v * dt * 24) % 360;
    let salto = 0;
    if (saltoDesde >= 0) {
      const t = (ahora - saltoDesde) / 420;
      if (t >= 1) saltoDesde = -1; else salto = Math.sin(Math.PI * t) * 6;
    }
    haz.setAttribute("opacity", acelerando ? (.5 + .35 * Math.abs(Math.sin(ahora / 65))).toFixed(2) : ".16");
    colocar(salto, ahora);
    requestAnimationFrame(cuadro);
  }

  function tocarTaxi(e) {
    e.preventDefault(); ocultarPista();
    const ahora = performance.now();
    impulsoHasta = ahora + 950;
    saltoDesde = ahora;
    humos.forEach(h => { h.classList.remove("sale"); void h.getBBox(); h.classList.add("sale"); });
    bocina();
    if (navigator.vibrate) navigator.vibrate(15);
    if (reducido) colocar(0, ahora);
  }
  carro.addEventListener("pointerdown", tocarTaxi);
  carro.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") tocarTaxi(e); });

  if (reducido) { s = L * .45; colocar(0, 0); }
  else requestAnimationFrame(t => { ultimo = t; cuadro(t); });
})();
