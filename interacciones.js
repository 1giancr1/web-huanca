// Microinteracciones elegantes para los portales (solo apariencia).
// - Onda suave al tocar botones y una vibración corta en Android
// - Selector de pestañas con una píldora que se desliza
// - Las tarjetas entran de forma escalonada al cambiar de pestaña
// - Las listas de resultados aparecen una tras otra
(function () {
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const estilo = document.createElement("style");
  estilo.textContent = `
    .onda { position: absolute; border-radius: 50%; pointer-events: none; transform: scale(0); opacity: .35;
      background: currentColor; animation: onda .6s cubic-bezier(.2,.7,.2,1) forwards; }
    @keyframes onda { to { transform: scale(1); opacity: 0; } }
    @keyframes entrarSuave { from { opacity: 0; transform: translateY(12px) scale(.985); } to { opacity: 1; transform: none; } }
    .entra { animation: entrarSuave .55s cubic-bezier(.2,.7,.2,1) both; }
    .segmentado { position: relative; background: #fff; padding: 6px; border-radius: 1.35rem; border: 1px solid #e3e9e8;
      box-shadow: 0 8px 24px -18px rgba(8,32,34,.45); gap: 4px !important; }
    .segmentado > button { position: relative; z-index: 1; background: transparent !important; border-color: transparent !important; box-shadow: none !important; transform: none !important; }
    .segmentado > button.tab-on { color: #fff !important; }
    .segmentado > button.tab-off:hover { color: #082022 !important; }
    .pildora { position: absolute; top: 0; left: 0; z-index: 0; border-radius: 1rem; pointer-events: none;
      background: linear-gradient(135deg, #082022, #145250); box-shadow: 0 10px 20px -10px rgba(8,32,34,.7);
      transition: transform .5s cubic-bezier(.2,.8,.2,1), width .5s cubic-bezier(.2,.8,.2,1), opacity .3s; opacity: 0; }
    @media (prefers-reduced-motion: reduce) { .onda, .entra { animation: none !important; } .pildora { transition: none; } }
  `;
  document.head.appendChild(estilo);

  // ---------- Onda al tocar y vibración ----------
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button, a[href]");
    if (!b || b.closest("svg") || b.disabled) return;
    if (navigator.vibrate) navigator.vibrate(8);
    if (reducido) return;
    const cs = getComputedStyle(b);
    if (cs.display === "inline") return;
    if (cs.position === "static") b.style.position = "relative";
    if (cs.overflow === "visible") b.style.overflow = "hidden";
    const r = b.getBoundingClientRect();
    const tam = Math.max(r.width, r.height) * 2.2;
    const o = document.createElement("span");
    o.className = "onda";
    o.style.width = o.style.height = tam + "px";
    o.style.left = (e.clientX - r.left - tam / 2) + "px";
    o.style.top = (e.clientY - r.top - tam / 2) + "px";
    b.appendChild(o);
    setTimeout(() => o.remove(), 650);
  }, { passive: true });

  // ---------- Pestañas con píldora deslizante ----------
  function prepararPestanas(selectorBoton) {
    const primero = document.querySelector(selectorBoton);
    if (!primero) return;
    const nav = primero.parentElement;
    nav.classList.add("segmentado");
    const pildora = document.createElement("span");
    pildora.className = "pildora";
    nav.prepend(pildora);
    function mover() {
      const activo = nav.querySelector(selectorBoton + ".tab-on");
      if (!activo || !activo.offsetWidth) { pildora.style.opacity = 0; return; }
      pildora.style.opacity = 1;
      pildora.style.width = activo.offsetWidth + "px";
      pildora.style.height = activo.offsetHeight + "px";
      pildora.style.transform = `translate(${activo.offsetLeft}px, ${activo.offsetTop}px)`;
    }
    const obs = new MutationObserver(mover);
    nav.querySelectorAll(selectorBoton).forEach(b => obs.observe(b, { attributes: true, attributeFilter: ["class"] }));
    window.addEventListener("resize", mover);
    // El contenedor puede estar oculto al inicio (portal del conductor antes de ingresar)
    new ResizeObserver(mover).observe(nav);
    mover();
  }
  prepararPestanas(".pasajeroTabBtn");
  prepararPestanas(".choferTabBtn");

  // ---------- Entrada escalonada al mostrar una pestaña ----------
  function escalonar(contenedor) {
    if (reducido) return;
    const hijos = [...contenedor.children].filter(h => !h.classList.contains("hidden") && h.offsetParent !== null);
    hijos.forEach((h, i) => {
      h.classList.remove("entra");
      void h.offsetWidth;
      h.style.animationDelay = (i * 55) + "ms";
      h.classList.add("entra");
    });
  }
  document.querySelectorAll(".pasajeroTabPanel, .choferTabPanel").forEach(panel => {
    let oculto = panel.classList.contains("hidden");
    new MutationObserver(() => {
      const ahora = panel.classList.contains("hidden");
      if (oculto && !ahora) {
        escalonar(panel);
        const form = panel.querySelector("#formFacturaBody:not(.hidden), #formRetornoBody:not(.hidden)");
        if (form) escalonar(form);
      }
      oculto = ahora;
    }).observe(panel, { attributes: true, attributeFilter: ["class"] });
  });

  // ---------- Montos que "cuentan" hasta su nuevo valor (ej. S/ 0.00 → S/ 45.00) ----------
  document.querySelectorAll("[data-contar]").forEach(el => {
    const num = t => { const m = String(t).replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
    let mostrado = num(el.textContent);   // valor que se ve en pantalla
    let escrito = null;                    // último texto que puso esta animación
    let real = el.textContent;             // último texto que puso el portal
    let corrida = 0;
    new MutationObserver(() => {
      if (el.textContent === escrito) return;          // es nuestro propio cambio
      real = el.textContent;
      const destino = num(real);
      if (destino === null || mostrado === null || destino === mostrado || reducido) { mostrado = destino; return; }
      const desde = mostrado, ini = performance.now(), dur = 700, id = ++corrida;
      (function paso(t) {
        if (id !== corrida) return;                    // llegó un valor más nuevo
        const k = Math.min(1, (t - ini) / dur), e = 1 - Math.pow(1 - k, 3);
        mostrado = desde + (destino - desde) * e;
        escrito = k < 1 ? real.replace(/-?[\d,]+(\.\d+)?/, mostrado.toFixed(2)) : real;
        el.textContent = escrito;
        if (k < 1) requestAnimationFrame(paso); else mostrado = destino;
      })(ini);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });

  // ---------- Listas: los elementos aparecen uno tras otro ----------
  // "siempre": cada vez que cambian (búsquedas). "inicio": solo la primera vez que se llenan.
  document.querySelectorAll("[data-animar-lista]").forEach(lista => {
    const modo = lista.dataset.animarLista;
    let llenada = false;
    new MutationObserver(() => {
      if (modo === "inicio" && llenada) return;
      if (lista.children.length > 1 || modo === "siempre") { escalonar(lista); llenada = true; }
    }).observe(lista, { childList: true });
  });
})();
