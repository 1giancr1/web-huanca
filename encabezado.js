// Encabezado ilustrado de Espinar (portales del pasajero y del conductor).
// - Cuatro montañas pintadas píxel a píxel (relieve, quebradas, roca, nieve y neblina):
//   las dos principales nevadas al fondo y dos más bajas y verdes adelante.
// - Pocas nubes difusas que avanzan y cambian de forma.
// - La Torre de Espinar arriba, como dibujo de líneas transparente (al tocarla repican las campanas).
// - Carretera con ichu, un cóndor y el taxi (al tocarlo acelera, salta, echa humo y toca la bocina).
// Solo es visual: no interviene en el funcionamiento de los portales.
(function () {
  const cont = document.getElementById("escenaEspinar");
  if (!cont) return;
  const hero = cont.closest(".hero-ilustrado") || cont.parentElement;
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const W = 400, H = 180, BASE = 152;
  const HV = 153;   // alto visible de la escena (encabezado 15 % más bajo)

  // ---------------------------------------------------------------------------
  // ESTILOS
  // ---------------------------------------------------------------------------
  const estilo = document.createElement("style");
  estilo.textContent = `
    .hero-ilustrado { position: relative; overflow: hidden; border-radius: 1.75rem; color: #fff; isolation: isolate;
      background:
        radial-gradient(55% 40% at 88% 74%, rgba(240,190,120,.34), transparent 70%),
        radial-gradient(80% 60% at 10% 0%, rgba(47,143,134,.2), transparent 60%),
        linear-gradient(180deg, #051719 0%, #092a2d 40%, #164a45 72%, #3d6150 100%);
      box-shadow: 0 24px 48px -24px rgba(8,32,34,.7), inset 0 1px 0 rgba(255,255,255,.07); }
    .hero-ilustrado::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 30; opacity: .06; mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
    #escenaEspinar { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
    #escenaEspinar .capa { position: absolute; left: 0; right: 0; bottom: 0; height: ${HV}px; width: 100%; display: block; }
    #escenaEspinar canvas.capa { opacity: 0; transition: opacity 1.1s ease; }
    #escenaEspinar canvas.capa.lista { opacity: 1; }
    #escenaEspinar .sol { position: absolute; width: 28px; height: 28px; border-radius: 50%;
      background: radial-gradient(circle at 40% 40%, #fff3d4, #f4c983 60%, #e9a95c);
      box-shadow: 0 0 40px 18px rgba(244,190,120,.3), 0 0 90px 40px rgba(244,190,120,.15); }

    /* Nubes difusas que cambian de forma */
    .nube-grupo { position: absolute; left: 0; width: 170px; height: 46px; animation: nubeViaja linear infinite; will-change: transform; }
    .nube-grupo span { position: absolute; border-radius: 50%; filter: blur(5px); will-change: transform;
      background: radial-gradient(ellipse at center, rgba(242,236,222,.55) 0%, rgba(242,236,222,.24) 45%, transparent 72%);
      animation: nubeForma ease-in-out infinite alternate; }
    @keyframes nubeViaja { from { transform: translateX(-200px); } to { transform: translateX(560px); } }
    @keyframes nubeForma {
      0%   { transform: translate(0,0) scale(1,1); }
      50%  { transform: translate(10px,-4px) scale(1.3,.82); }
      100% { transform: translate(-8px,3px) scale(.82,1.2); } }

    /* Estrellas que titilan */
    .estrella { position: absolute; width: 2px; height: 2px; border-radius: 50%; background: #fffaf0;
      box-shadow: 0 0 4px 1px rgba(255,248,230,.55); animation: titilar ease-in-out infinite; }
    .estrella.destello { width: 9px; height: 9px; background: none; box-shadow: none; }
    .estrella.destello::before, .estrella.destello::after { content: ""; position: absolute; left: 50%; top: 50%; background: #fffaf0; border-radius: 1px; transform: translate(-50%,-50%); }
    .estrella.destello::before { width: 1.2px; height: 9px; box-shadow: 0 0 4px rgba(255,248,230,.7); }
    .estrella.destello::after { width: 9px; height: 1.2px; box-shadow: 0 0 4px rgba(255,248,230,.7); }
    @keyframes titilar { 0%,100% { opacity: .25; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.1); } }

    /* Torre en líneas */
    .torre-lineas { position: absolute; z-index: 1; right: 22px; top: 50px; width: 44px; height: 70px; color: #dde1e4; opacity: .5; pointer-events: none; transition: opacity .6s; }
    .torre-lineas svg { width: 100%; height: 100%; overflow: visible; }
    .torre-lineas #torre { pointer-events: visiblePainted; cursor: pointer; -webkit-tap-highlight-color: transparent; outline: none; }
    .torre-lineas.repicar { opacity: .8; }
    .torre-lineas .campana { transform-box: fill-box; transform-origin: 50% 0%; }
    .torre-lineas.repicar .campana { animation: repique .5s ease-in-out 4; }
    .torre-lineas.repicar .campana + .campana { animation-delay: .12s; }
    @keyframes repique { 0%,100% { transform: rotate(0); } 25% { transform: rotate(16deg); } 75% { transform: rotate(-16deg); } }

    #carro { pointer-events: visiblePainted; cursor: pointer; -webkit-tap-highlight-color: transparent; outline: none; }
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
      .hero-revelar, .nube-grupo, .nube-grupo span, .condor-x, .condor-y, .ichu, .estrella { animation: none !important; opacity: 1 !important; }
      #escenaEspinar canvas.capa { transition: none; }
    }
  `;
  document.head.appendChild(estilo);

  // ---------------------------------------------------------------------------
  // RUIDO (para el relieve)
  // ---------------------------------------------------------------------------
  function hash(x, y, s) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function ruido(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  // Ruido de crestas: forma lomos y quebradas como los de una montaña
  function crestas(x, y, s, oct) {
    let suma = 0, amp = .5, fr = 1, norma = 0;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(ruido(x * fr, y * fr, s + i * 17) * 2 - 1);
      suma += n * n * amp; norma += amp; amp *= .5; fr *= 2.03;
    }
    return suma / norma;
  }
  // Variante con crestas más finas y marcadas (para el sombreado nítido)
  function crestasAgudas(x, y, s, oct) {
    let suma = 0, amp = .5, fr = 1, norma = 0;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(ruido(x * fr, y * fr, s + i * 17) * 2 - 1);
      n = n * n; n = n * n;
      suma += n * amp; norma += amp; amp *= .55; fr *= 2.1;
    }
    return suma / norma;
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const suave = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------------------------------------------------------------------------
  // MONTAÑAS (de atrás hacia adelante)
  // ---------------------------------------------------------------------------
  const MONTES = [
    { c: 305, h: 84, wl: 80, wr: 70, sub: [{ dx: -36, h: .64, w: 22 }, { dx: 30, h: .52, w: 20 }], nieve: true, dist: .55, s: 11 },
    { c: 118, h: 70, wl: 74, wr: 88, sub: [{ dx: 38, h: .7, w: 26 }, { dx: -30, h: .5, w: 18 }], nieve: true, dist: .42, s: 23 },
    { c: 232, h: 44, wl: 70, wr: 64, sub: [{ dx: -26, h: .76, w: 20 }], nieve: false, dist: .22, s: 37 },
    { c: 26, h: 48, wl: 58, wr: 76, sub: [{ dx: 30, h: .7, w: 22 }], nieve: false, dist: .16, s: 51 }
  ];
  function perfil(m, x) {
    const d = x - m.c, w = d < 0 ? m.wl : m.wr;
    let p = Math.exp(-1.55 * Math.pow(Math.abs(d) / w, 1.3));
    for (const s of m.sub) p = Math.max(p, s.h * Math.exp(-Math.pow((x - m.c - s.dx) / s.w, 2)));
    const rugoso = (crestas(x * .045, m.s * .37, m.s, 4) - .5) * .17 + (ruido(x * .3, 3.3, m.s + 5) - .5) * .035;
    return m.h * p * (1 + rugoso);
  }
  // Loma cercana de pasto (la más adelante)
  function loma(x) {
    return 137 + Math.sin(x * .018 + .6) * 5 + Math.sin(x * .047 + 2) * 3.5 + (ruido(x * .08, 1.7, 77) - .5) * 3;
  }

  const HAZE = [52, 92, 86], NIEVE_LUZ = [244, 248, 246], NIEVE_SOMBRA = [140, 166, 163];
  const PASTO = [34, 78, 61], ROCA = [78, 98, 90], CALIDO = [242, 201, 138];

  function sombrear(m, ux, uy, out) {
    const a = (BASE - uy) / m.h;
    const picoY = BASE - m.h;
    const u = (ux - m.c) / (Math.max(uy - picoY, 0) + 7);           // líneas que bajan desde la cumbre
    const n1 = crestas(u * 2.3 + m.s, uy * .032, m.s + 5, 6);
    // Detalle nítido: lomos finos y la cara que mira al sol, con más contraste
    const a1 = crestasAgudas(u * 2.3 + m.s, uy * .032, m.s + 5, 6);
    const a2 = crestasAgudas((u + .025) * 2.3 + m.s, uy * .032, m.s + 5, 6);
    const dn = (a2 - a1) * 2.2;                                       // cara orientada hacia el sol (derecha)
    const w = ux < m.c ? m.wl : m.wr;
    const macro = Math.tanh((ux - m.c) / (w * .45));
    // Grano de roca y pasto a tres escalas: da nitidez de cerca
    const grano = ruido(ux * 2.2, uy * 2.2, m.s + 9) * .45 + ruido(ux * 5.5, uy * 5.5, m.s + 13) * .35 + ruido(ux * 11, uy * 11, m.s + 17) * .2;
    let L = .58 + .2 * macro + 2.2 * dn + (n1 - .5) * .26 + a1 * .32 + (grano - .5) * .2;
    L = clamp(L, .22, 1.28);

    const t = suave(.2, .72, a + (n1 - .5) * .3);
    let r = PASTO[0] + (ROCA[0] - PASTO[0]) * t, g = PASTO[1] + (ROCA[1] - PASTO[1]) * t, b = PASTO[2] + (ROCA[2] - PASTO[2]) * t;
    r *= L; g *= L; b *= L;
    if (L > .95) { const k = (L - .95) * .25; r += (CALIDO[0] - r) * k; g += (CALIDO[1] - g) * k; b += (CALIDO[2] - b) * k; }

    if (m.nieve) {
      const linea = .62 + (n1 - .5) * .5;
      const nv = suave(linea, linea + .028, a);
      if (nv > 0) {
        const k = clamp((L - .35) / .8, 0, 1);
        const nr = NIEVE_SOMBRA[0] + (NIEVE_LUZ[0] - NIEVE_SOMBRA[0]) * k;
        const ng = NIEVE_SOMBRA[1] + (NIEVE_LUZ[1] - NIEVE_SOMBRA[1]) * k;
        const nb = NIEVE_SOMBRA[2] + (NIEVE_LUZ[2] - NIEVE_SOMBRA[2]) * k;
        r += (nr - r) * nv; g += (ng - g) * nv; b += (nb - b) * nv;
      }
    }
    // Neblina por distancia (más en las partes bajas)
    const hz = clamp(m.dist * .7 * (.55 + .45 * (1 - clamp(a, 0, 1))), 0, .7);
    out[0] = r + (HAZE[0] - r) * hz; out[1] = g + (HAZE[1] - g) * hz; out[2] = b + (HAZE[2] - b) * hz;
  }
  function sombrearLoma(ux, uy, out) {
    const top = loma(ux);
    const prof = clamp((uy - top) / 40, 0, 1);
    const n = ruido(ux * .35, uy * .6, 91), n2 = ruido(ux * 3.6, uy * 3.6, 93);
    const L = .95 - prof * .45 + (n - .5) * .16 + (n2 - .5) * .12;
    out[0] = 30 * L; out[1] = 74 * L; out[2] = 58 * L;
    if (uy - top < 1.2) { out[0] += 40; out[1] += 44; out[2] += 30; }   // borde iluminado
  }

  // Pinta la cordillera en un canvas (una sola vez; se repite si cambia el ancho)
  const lienzo = document.createElement("canvas");
  lienzo.className = "capa";
  let anchoPintado = 0, tareaPintado = 0;
  function pintar() {
    const cw = cont.clientWidth || hero.clientWidth;
    if (!cw || Math.abs(cw - anchoPintado) < 2) return;
    anchoPintado = cw;
    // Resolución real de la pantalla (nítido en celulares), con un tope para no trabar equipos lentos
    let r = Math.min(window.devicePixelRatio || 1, 3);
    if (cw * r * HV * r > 1.6e6) r = Math.sqrt(1.6e6 / (cw * HV));
    const pw = Math.round(cw * r), ph = Math.round(HV * r);
    const ctx = lienzo.getContext("2d");
    const img = ctx.createImageData(pw, ph);
    const px = img.data;
    const s = Math.max(cw / W, HV / H), offX = (cw - W * s) / 2, offY = HV - H * s;
    const pxu = s * r;
    const capas = MONTES.length + 1;
    const tops = new Float32Array(pw * capas);
    for (let x = 0; x < pw; x++) {
      const ux = (x / r - offX) / s;
      MONTES.forEach((m, i) => { tops[x * capas + i] = BASE - perfil(m, ux); });
      tops[x * capas + MONTES.length] = loma(ux);
    }
    const c = [0, 0, 0];
    const id = ++tareaPintado;
    let y = 0;
    // Se pinta por partes (unos 25 ms cada vez) para que la página siga respondiendo
    (function tramo() {
      if (id !== tareaPintado) return;
      const limite = performance.now() + 25;
      for (; y < ph && performance.now() < limite; y++) {
        const uy = (y / r - offY) / s;
        for (let x = 0; x < pw; x++) {
          const ux = (x / r - offX) / s;
          let R = 0, G = 0, B = 0, A = 0;
          for (let i = capas - 1; i >= 0 && A < .999; i--) {      // de adelante hacia atrás
            const cov = clamp((uy - tops[x * capas + i]) * pxu + .5, 0, 1);
            if (cov <= 0) continue;
            if (i === MONTES.length) sombrearLoma(ux, uy, c); else sombrear(MONTES[i], ux, uy, c);
            const k = cov * (1 - A);
            R += c[0] * k; G += c[1] * k; B += c[2] * k; A += k;
          }
          const o = (y * pw + x) * 4;
          if (A > 0) { px[o] = R / A; px[o + 1] = G / A; px[o + 2] = B / A; px[o + 3] = A * 255; }
        }
      }
      if (y < ph) { setTimeout(tramo, 0); return; }
      lienzo.width = pw; lienzo.height = ph;
      lienzo.getContext("2d").putImageData(img, 0, 0);
      lienzo.classList.add("lista");
    })();
  }

  // ---------------------------------------------------------------------------
  // TORRE DE ESPINAR EN LÍNEAS (caja de 100 x 262)
  // ---------------------------------------------------------------------------
  let friso = "";
  for (let x = 14; x <= 86; x += 8) friso += `<circle cx="${x}" cy="52.5" r="2.2"/>`;
  const torreLineas = `
  <svg viewBox="-8 -8 116 243" preserveAspectRatio="none" aria-hidden="true">
    <g id="torre" role="button" tabindex="0" aria-label="Torre de Espinar" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">
      <rect x="-8" y="-8" width="116" height="243" fill="transparent" stroke="none"/>
      <path d="M-6,226 H106 V233 H-6 Z" vector-effect="non-scaling-stroke"/>
      <path d="M14,199 H86 A14,14 0 0 1 100,213 V226 H0 V213 A14,14 0 0 1 14,199 Z" vector-effect="non-scaling-stroke"/>
      <path d="M42,226 V211 A8,8 0 0 1 58,211 V226 M50,203 V226" vector-effect="non-scaling-stroke"/>
      <path d="M-3,194 H103 V199 H-3 Z" vector-effect="non-scaling-stroke"/>
      <path d="M14,118 V194 M86,118 V194 M14,123 H86 M14,131 H86" vector-effect="non-scaling-stroke"/>
      <path d="M14,150 H30 M70,150 H86 M14,172 H24 M76,172 H86 M14,186 H86" stroke-opacity=".5" vector-effect="non-scaling-stroke"/>
      <path d="M43,144 H57 V158 C57,164 50,168 50,168 C50,168 43,164 43,158 Z M44,144 L46,139 L48,142 L50,137 L52,142 L54,139 L56,144 M38,150 C34,146 34,141 38,139 M62,150 C66,146 66,141 62,139 M41,171 C45,175 55,175 59,171" vector-effect="non-scaling-stroke"/>
      <path d="M9,110 H91 V114.5 H9 Z M11,114.5 H89 V118.5 H11" vector-effect="non-scaling-stroke"/>
      <path d="M14,58 V110 M86,58 V110" vector-effect="non-scaling-stroke"/>
      <path d="M24,108 V74 A10,10 0 0 1 44,74 V108 M56,108 V74 A10,10 0 0 1 76,74 V108" vector-effect="non-scaling-stroke"/>
      <path d="M20.5,62 V106 M46.8,62 V106 M53.2,62 V106 M79.5,62 V106" stroke-opacity=".6" vector-effect="non-scaling-stroke"/>
      <g class="campana"><path d="M34,76 V79 M27.5,94 C27.5,85 29.5,79 34,79 C38.5,79 40.5,85 40.5,94 L42,96 H26 Z" vector-effect="non-scaling-stroke"/></g>
      <g class="campana"><path d="M66,76 V79 M59.5,94 C59.5,85 61.5,79 66,79 C70.5,79 72.5,85 72.5,94 L74,96 H58 Z" vector-effect="non-scaling-stroke"/></g>
      <path d="M7,44 H93 V48.5 H7 Z M10,48.5 V57.5 H90 V48.5" vector-effect="non-scaling-stroke"/>
      <g stroke-opacity=".6">${friso}</g>
      <path d="M10,44 V33 H22 V44 M78,44 V33 H90 V44 M9,33 H23 M77,33 H91" vector-effect="non-scaling-stroke"/>
      <circle cx="16" cy="26.5" r="4"/><circle cx="84" cy="26.5" r="4"/>
      <path d="M16,22.5 V17 M84,22.5 V17" vector-effect="non-scaling-stroke"/>
      <path d="M28,44 C28,28 36,21 50,21 C64,21 72,28 72,44 M50,21 C43,26 40,34 39,44 M50,21 C57,26 60,34 61,44" vector-effect="non-scaling-stroke"/>
      <path d="M45.5,21 V13 H54.5 V21 M44.5,13 H55.5 M50,13 V-1 M45.5,3.2 H54.5" vector-effect="non-scaling-stroke"/>
    </g>
  </svg>`;

  // ---------------------------------------------------------------------------
  // CÓNDOR, ICHU, CARRETERA Y TAXI
  // ---------------------------------------------------------------------------
  const f = n => n.toFixed(1);
  function azar(semilla) {
    return function () {
      semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0;
      let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const condor = `
    <g class="condor-x"><g class="condor-y"><g transform="translate(0,30) scale(.9)" fill="#051315" opacity=".8">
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
    ${matas(96, 154, 8, 8, 5, .6)}
    ${matas(196, 150, 9, 9, 7, 1.1)}
    ${matas(300, 145, 8, 9, 9, .3)}
    ${matas(392, 143, 9, 11, 13, .9)}

    <!-- Taxi (mirando a la derecha: capó adelante, maletera atrás) -->
    <g id="carro" role="button" tabindex="0" aria-label="Taxi">
      <ellipse cx="0" cy="7.6" rx="23" ry="2.2" fill="#000" opacity=".38"/>
      <polygon id="haz" points="22.6,-3 64,-11 64,7" fill="url(#gHaz)" opacity=".16"/>
      <circle class="humo" cx="-24" cy="2" r="2.2" fill="#d6d3cb"/>
      <circle class="humo" cx="-25" cy="0.5" r="1.8" fill="#d6d3cb" style="animation-delay:.12s"/>
      <circle class="humo" cx="-23" cy="-0.5" r="1.5" fill="#d6d3cb" style="animation-delay:.24s"/>
      <path d="M-22.4,3.4 V-2.2 Q-22.2,-5.4 -19,-5.7 L-15.4,-6.1 L-11.6,-11.7 Q-10.8,-12.7 -9.4,-12.7 H3.4 Q4.7,-12.7 5.6,-11.8 L11.2,-6.3 L19.2,-5.1 Q22.6,-4.5 22.8,-1.2 V3.4 Z" fill="url(#gTaxi)"/>
      <path d="M-21.6,-4.6 Q-20,-5.4 -15.4,-5.8 L11.6,-5.9 L19,-4.8" fill="none" stroke="#fff6c8" stroke-width=".6" opacity=".7"/>
      <path d="M-14,-6.5 L-10.7,-11.5 H-3.4 V-6.5 Z" fill="url(#gVidrio)"/>
      <path d="M-1.9,-6.5 V-11.5 H3.3 L8.6,-6.5 Z" fill="url(#gVidrio)"/>
      <path d="M-9.6,-10.6 L-12.2,-7.2 M1.2,-10.8 L3.6,-7.4" stroke="#fff" stroke-width=".55" opacity=".45"/>
      <rect x="-20.6" y="-1.6" width="41.4" height="2.4" fill="url(#pDamero)" opacity=".95"/>
      <path d="M-2.6,-6 V2.6" stroke="#8a6a08" stroke-width=".5" opacity=".6"/>
      <rect x="-1.4" y="-4.6" width="2.6" height=".8" rx=".4" fill="#8a6a08" opacity=".7"/>
      <path d="M9.6,-6.6 L11.4,-7.4 L11.8,-6.2 Z" fill="#14201f"/>
      <rect x="-6.2" y="-15.9" width="8.6" height="3.4" rx="1" fill="#fffbe8" stroke="#14201f" stroke-width=".45"/>
      <text x="-1.9" y="-13.3" text-anchor="middle" font-size="2.5" font-weight="800" font-family="Arial, sans-serif" fill="#14201f">TAXI</text>
      <path id="faro" d="M21.2,-3.9 H22.7 V-1.8 H21 Z" fill="#fffbe0"/>
      <rect x="-22.9" y="-3.6" width="1.5" height="2.2" rx=".4" fill="#e23b3b"/>
      <rect x="19.8" y="1.6" width="3.4" height="1.9" rx=".7" fill="#3a3f40"/>
      <rect x="-23" y="1.6" width="3.2" height="1.9" rx=".7" fill="#3a3f40"/>
      <circle cx="-13" cy="3.4" r="5.1" fill="#0b1416"/>
      <circle cx="13.6" cy="3.4" r="5.1" fill="#0b1416"/>
      <g class="rueda" data-x="-13"><circle r="4.2" fill="#121a1c"/><circle r="2.6" fill="url(#gLlanta)"/><path d="M0,-2.5 V2.5 M-2.4,-.8 L2.4,.8 M-2.4,.8 L2.4,-.8" stroke="#4d585c" stroke-width=".45"/><circle r=".8" fill="#2a3234"/></g>
      <g class="rueda" data-x="13.6"><circle r="4.2" fill="#121a1c"/><circle r="2.6" fill="url(#gLlanta)"/><path d="M0,-2.5 V2.5 M-2.4,-.8 L2.4,.8 M-2.4,.8 L2.4,-.8" stroke="#4d585c" stroke-width=".45"/><circle r=".8" fill="#2a3234"/></g>
    </g>
  </svg>`;

  // ---------------------------------------------------------------------------
  // ARMADO DE LA ESCENA
  // ---------------------------------------------------------------------------
  // Pocas nubes: cada una son 3 manchas difusas que se deforman a ritmos distintos
  const nubes = [
    { top: 12, dur: 150, delay: -40, esc: 1 },
    { top: 34, dur: 190, delay: -120, esc: .8 },
    { top: 22, dur: 170, delay: -85, esc: .65 }
  ].map((n, k) => `
    <div class="nube-grupo" style="top:${n.top}%;animation-duration:${n.dur}s;animation-delay:${n.delay}s">
      <div style="transform:scale(${n.esc});transform-origin:left top;position:relative;width:170px;height:46px">
        <span style="left:0;top:12px;width:90px;height:30px;animation-duration:${11 + k * 3}s"></span>
        <span style="left:42px;top:2px;width:80px;height:36px;animation-duration:${15 + k * 2}s;animation-delay:-${3 + k}s"></span>
        <span style="left:88px;top:14px;width:76px;height:26px;animation-duration:${13 + k * 4}s;animation-delay:-${6 + k}s"></span>
      </div>
    </div>`).join("");

  // Estrellas: puntos pequeños y dos destellos, titilando a ritmos distintos
  const estrellas = [
    [8, 9, 3.1], [27, 5, 4.2], [44, 14, 2.6], [61, 7, 3.7], [72, 20, 4.8], [88, 4, 3.3], [35, 27, 5.2], [93, 26, 2.9], [17, 31, 4.4]
  ].map(([x, y, d], i) => `<span class="estrella${i === 1 || i === 5 ? " destello" : ""}" style="left:${x}%;top:${y}%;animation-duration:${d}s;animation-delay:-${(i * .7).toFixed(1)}s"></span>`).join("");

  cont.innerHTML = `${estrellas}${nubes}<div class="sol" style="right:10%;bottom:58px"></div>`;
  cont.appendChild(lienzo);
  cont.insertAdjacentHTML("beforeend", capaVia);

  const torreCaja = document.createElement("div");
  torreCaja.className = "torre-lineas";
  torreCaja.innerHTML = torreLineas;
  hero.appendChild(torreCaja);

  // Se pinta después de mostrar el texto, para no demorar la carga
  setTimeout(pintar, 60);
  let tRedim = null;
  window.addEventListener("resize", () => { clearTimeout(tRedim); tRedim = setTimeout(pintar, 250); });

  // Pista para descubrir la interacción (solo la primera visita)
  let pista = null;
  try {
    if (!localStorage.getItem("sh_pista_escena")) {
      pista = document.createElement("div");
      pista.className = "pista-escena";
      pista.textContent = "Toca el taxi o la torre";
      hero.appendChild(pista);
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
  function ctxAudio() { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); return audio; }
  function tono(frec, ini, dur, vol, tipo) {
    const a = ctxAudio(), o = a.createOscillator(), g = a.createGain();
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
  const torre = torreCaja.querySelector("#torre");
  let repicando = false;
  function tocarTorre(e) {
    e.preventDefault(); ocultarPista();
    if (repicando) return;
    repicando = true;
    torreCaja.classList.add("repicar");
    campanas();
    if (navigator.vibrate) navigator.vibrate([12, 60, 12]);
    setTimeout(() => { torreCaja.classList.remove("repicar"); repicando = false; }, 2100);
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
