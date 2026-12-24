// Carita animada del estado del conductor (solo apariencia).
// Lee el estado que ya calcula el portal (etiqueta #badgeNivelDeuda):
//   verde  → sin deuda o saldo a favor (contenta)
//   amarillo → saldo pendiente / cerca del límite (pensativa o preocupada)
//   rojo   → unidad bloqueada (triste)
// Dentro de cada estado cambia de expresión al azar: parpadea, mira, guiña, suspira.
(function () {
  const cont = document.getElementById("caritaEstado");
  const badge = document.getElementById("badgeNivelDeuda");
  const frase = document.getElementById("fraseCarita");
  if (!cont || !badge) return;
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const estilo = document.createElement("style");
  estilo.textContent = `
    #iconoEstado { display: none !important; }
    #caritaEstado svg { width: 62px; height: 62px; display: block; cursor: pointer; filter: drop-shadow(0 6px 10px rgba(8,32,34,.22)); -webkit-tap-highlight-color: transparent; }
    #caritaEstado .respira { transform-origin: 32px 34px; animation: respira 3.6s ease-in-out infinite; }
    @keyframes respira { 0%,100% { transform: scale(1); } 50% { transform: scale(1.035); } }
    #caritaEstado .rebota { animation: rebota .5s cubic-bezier(.2,.8,.2,1); }
    @keyframes rebota { 0% { transform: scale(1); } 35% { transform: scale(1.14) rotate(-4deg); } 70% { transform: scale(.96) rotate(2deg); } 100% { transform: scale(1); } }
    #caritaEstado stop { transition: stop-color .8s ease; }
    @media (prefers-reduced-motion: reduce) { #caritaEstado .respira, #caritaEstado .rebota { animation: none; } }
  `;
  document.head.appendChild(estilo);

  cont.innerHTML = `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="gCara" cx=".36" cy=".3" r=".78">
        <stop id="cara0" offset="0" style="stop-color:#6ee7b7"/><stop id="cara1" offset=".65" style="stop-color:#10b981"/><stop id="cara2" offset="1" style="stop-color:#047857"/>
      </radialGradient>
    </defs>
    <g class="respira"><g id="caraTodo">
      <circle cx="32" cy="32" r="28.5" fill="url(#gCara)"/>
      <circle cx="32" cy="32" r="28.5" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.4"/>
      <ellipse cx="22" cy="15" rx="9" ry="4.2" fill="#fff" opacity=".22" transform="rotate(-24 22 15)"/>
      <circle id="ruborI" cx="16.5" cy="39" r="4.4" fill="#ff8fa3" opacity="0"/>
      <circle id="ruborD" cx="47.5" cy="39" r="4.4" fill="#ff8fa3" opacity="0"/>
      <path id="cejaI" d="M17.5,19.5 Q23,17.2 28.5,19.5" fill="none" stroke="#10221f" stroke-width="2.1" stroke-linecap="round"/>
      <path id="cejaD" d="M35.5,19.5 Q41,17.2 46.5,19.5" fill="none" stroke="#10221f" stroke-width="2.1" stroke-linecap="round"/>
      <g id="ojoI"><ellipse rx="3.3" ry="4.1" fill="#10221f"/><circle cx="1.1" cy="-1.5" r="1.15" fill="#fff" opacity=".9"/></g>
      <g id="ojoD"><ellipse rx="3.3" ry="4.1" fill="#10221f"/><circle cx="1.1" cy="-1.5" r="1.15" fill="#fff" opacity=".9"/></g>
      <path id="cerradoI" d="M19.4,28.5 Q23,24.2 26.6,28.5" fill="none" stroke="#10221f" stroke-width="2.2" stroke-linecap="round" opacity="0"/>
      <path id="cerradoD" d="M37.4,28.5 Q41,24.2 44.6,28.5" fill="none" stroke="#10221f" stroke-width="2.2" stroke-linecap="round" opacity="0"/>
      <path id="boca" fill="#10221f" stroke="#10221f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      <path id="lagrima" d="M44.5,33 q-2.8,4.2 0,6.6 q2.8,-2.4 0,-6.6 Z" fill="#7dd3fc" opacity="0"/>
      <path id="sudor" d="M51.5,14 q-2.5,3.8 0,5.9 q2.5,-2.1 0,-5.9 Z" fill="#e0f2fe" opacity="0"/>
    </g></g>
  </svg>`;

  const $ = id => cont.querySelector("#" + id);
  const el = {
    todo: $("caraTodo"), ojoI: $("ojoI"), ojoD: $("ojoD"), cerI: $("cerradoI"), cerD: $("cerradoD"),
    cejaI: $("cejaI"), cejaD: $("cejaD"), boca: $("boca"), rubI: $("ruborI"), rubD: $("ruborD"),
    lag: $("lagrima"), sud: $("sudor"), stops: [$("cara0"), $("cara1"), $("cara2")]
  };

  // ---------- Expresiones ----------
  const BASE = { ryI: 1, ryD: 1, dx: 0, dy: 0, cer: 0, rotI: 0, rotD: 0, cejaY: 0, c: 6, w: 9, ab: 0, rub: 0, lag: 0, sud: 0, tilt: 0 };
  const EXPRESIONES = {
    verde: [
      { c: 7, w: 10, rub: .35 },
      { c: 9, w: 11, ab: .6, rub: .5, cejaY: -1.5 },
      { ryI: .1, c: 7, w: 10, rub: .45, tilt: -6 },
      { cer: 1, c: 7, w: 9, rub: .5, cejaY: -1 },
      { dx: 2, dy: -.6, c: 6, w: 9, rub: .3, tilt: 6 }
    ],
    amarillo: [
      { c: 1, w: 8 },
      { dx: -2.2, dy: -1.6, c: 0, w: 7, cejaY: -1.2, tilt: -4 },
      { c: 3, w: 9, sud: 1, rotI: -8, rotD: 8 },
      { c: -1, w: 7, dy: 1 }
    ],
    alerta: [
      { c: -3, w: 8, rotI: -12, rotD: 12, sud: 1 },
      { c: 2, w: 10, sud: 1, rotI: -10, rotD: 10, dx: 1.6 },
      { c: -1.5, w: 7, dx: -2, rotI: -8, rotD: 8, tilt: -4 }
    ],
    rojo: [
      { c: -7, w: 9, rotI: -16, rotD: 16, dy: 1.2 },
      { c: -6, w: 8, rotI: -16, rotD: 16, lag: 1, dy: 1 },
      { c: -5, w: 8, dy: 2.2, rotI: -12, rotD: 12, tilt: -7, ryI: .75, ryD: .75 },
      { c: -4, w: 6, ryI: .45, ryD: .45, rotI: -14, rotD: 14 }
    ]
  };
  const COLORES = {
    verde: ["#6ee7b7", "#10b981", "#047857"],
    amarillo: ["#fde68a", "#f59e0b", "#b45309"],
    alerta: ["#fde68a", "#f59e0b", "#b45309"],
    rojo: ["#fda4af", "#e11d48", "#9f1239"]
  };
  const FRASES = {
    verde: ["¡Vas excelente! Sigue así.", "Cuenta al día. ¡Buen viaje!", "Todo en orden con la empresa."],
    amarillo: ["Tienes un saldo pendiente: abónalo a tiempo.", "Un abono a tiempo te mantiene habilitado.", "Vas bien, solo no dejes crecer tu saldo."],
    alerta: ["Estás cerca del límite. Abona pronto.", "Cuidado: un poco más y se bloquea tu unidad."],
    rojo: ["Tu unidad está bloqueada. Abona para reactivarla.", "Regulariza tu saldo y vuelve a operar.", "Reporta tu abono y gerencia te habilita."]
  };
  const COLOR_FRASE = { verde: "#047857", amarillo: "#b45309", alerta: "#b45309", rojo: "#be123c" };

  // ---------- Dibujo ----------
  let actual = { ...BASE, ...EXPRESIONES.verde[0] };
  let parpadeo = 1;
  function dibujar(p) {
    const ojo = (g, x, ry) => g.setAttribute("transform", `translate(${(x + p.dx).toFixed(2)},${(27 + p.dy).toFixed(2)}) scale(1,${Math.max(.06, ry * parpadeo).toFixed(3)})`);
    ojo(el.ojoI, 23, p.ryI); ojo(el.ojoD, 41, p.ryD);
    el.ojoI.setAttribute("opacity", (1 - p.cer).toFixed(2)); el.ojoD.setAttribute("opacity", (1 - p.cer).toFixed(2));
    el.cerI.setAttribute("opacity", p.cer.toFixed(2)); el.cerD.setAttribute("opacity", p.cer.toFixed(2));
    el.cejaI.setAttribute("transform", `translate(0,${p.cejaY.toFixed(2)}) rotate(${p.rotI.toFixed(1)} 23 18.6)`);
    el.cejaD.setAttribute("transform", `translate(0,${p.cejaY.toFixed(2)}) rotate(${p.rotD.toFixed(1)} 41 18.6)`);
    const y = 43, x1 = 32 - p.w, x2 = 32 + p.w, c2 = p.c * (1 - p.ab);
    el.boca.setAttribute("d", `M${x1.toFixed(2)},${y} C${(x1 + p.w * .5).toFixed(2)},${(y + p.c).toFixed(2)} ${(x2 - p.w * .5).toFixed(2)},${(y + p.c).toFixed(2)} ${x2.toFixed(2)},${y} C${(x2 - p.w * .5).toFixed(2)},${(y + c2).toFixed(2)} ${(x1 + p.w * .5).toFixed(2)},${(y + c2).toFixed(2)} ${x1.toFixed(2)},${y} Z`);
    el.rubI.setAttribute("opacity", (p.rub * .7).toFixed(2)); el.rubD.setAttribute("opacity", (p.rub * .7).toFixed(2));
    el.lag.setAttribute("opacity", p.lag.toFixed(2));
    el.lag.setAttribute("transform", `translate(0,${(p.lag * 2).toFixed(2)})`);
    el.sud.setAttribute("opacity", (p.sud * .9).toFixed(2));
    el.todo.setAttribute("transform", `rotate(${p.tilt.toFixed(2)} 32 32)`);
  }

  // Transición suave entre expresiones
  let animId = 0;
  function irA(objetivo, dur = 520) {
    const desde = { ...actual }, meta = { ...BASE, ...objetivo }, ini = performance.now(), id = ++animId;
    if (reducido) { actual = meta; dibujar(actual); return; }
    (function paso(t) {
      if (id !== animId) return;
      const k = Math.min(1, (t - ini) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      for (const key in meta) actual[key] = desde[key] + (meta[key] - desde[key]) * e;
      dibujar(actual);
      if (k < 1) requestAnimationFrame(paso);
    })(ini);
  }

  // Parpadeo natural
  function parpadear() {
    if (!reducido && actual.cer < .5) {
      const ini = performance.now();
      (function paso(t) {
        const k = Math.min(1, (t - ini) / 160);
        parpadeo = k < .5 ? 1 - k * 2 : (k - .5) * 2;
        dibujar(actual);
        if (k < 1) requestAnimationFrame(paso); else { parpadeo = 1; dibujar(actual); }
      })(ini);
    }
    setTimeout(parpadear, 2400 + Math.random() * 3200);
  }

  // ---------- Estado ----------
  let animo = null, indice = 0, indiceFrase = 0, temporizador = null;
  function animoDesdeEtiqueta() {
    const t = badge.textContent.trim().toUpperCase();
    if (/TOPE|VENCIDA/.test(t)) return "rojo";
    if (/CERCA/.test(t)) return "alerta";
    if (/PENDIENTE/.test(t)) return "amarillo";
    return "verde";
  }
  function ponerFrase() {
    if (!frase) return;
    const lista = FRASES[animo];
    frase.style.opacity = 0;
    setTimeout(() => {
      frase.textContent = lista[indiceFrase % lista.length];
      frase.style.color = COLOR_FRASE[animo];
      frase.style.opacity = 1;
    }, 300);
  }
  function siguienteExpresion() {
    const lista = EXPRESIONES[animo];
    let n = indice;
    if (lista.length > 1) while (n === indice) n = Math.floor(Math.random() * lista.length);
    indice = n;
    irA(lista[indice]);
    if (Math.random() < .45) { indiceFrase++; ponerFrase(); }
  }
  function programar() {
    clearTimeout(temporizador);
    if (reducido) return;
    temporizador = setTimeout(() => { siguienteExpresion(); programar(); }, 3200 + Math.random() * 2600);
  }
  function actualizarAnimo() {
    const nuevo = animoDesdeEtiqueta();
    if (nuevo === animo) return;
    animo = nuevo;
    indice = 0; indiceFrase = Math.floor(Math.random() * FRASES[animo].length);
    COLORES[animo].forEach((c, i) => el.stops[i].style.stopColor = c);
    irA(EXPRESIONES[animo][0], 700);
    ponerFrase();
    programar();
  }

  // Al tocar la carita: rebota y cambia de gesto
  const svg = cont.querySelector("svg");
  svg.addEventListener("pointerdown", () => {
    svg.classList.remove("rebota"); void svg.getBoundingClientRect(); svg.classList.add("rebota");
    if (navigator.vibrate) navigator.vibrate(10);
    siguienteExpresion(); programar();
  });

  dibujar(actual);
  actualizarAnimo();
  new MutationObserver(actualizarAnimo).observe(badge, { childList: true, characterData: true, subtree: true });
  setTimeout(parpadear, 1800);
})();
