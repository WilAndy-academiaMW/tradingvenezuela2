// ============================================================================
// app.js - Orquestador principal para la app de BVC (con delegación de eventos)
// ============================================================================

document.addEventListener("DOMContentLoaded", () => {

    const BVC_LOGO_BASE_URL = "https://www.bolsadecaracas.com/ticker_assets/img/logos";
    const TICKER_URL = "https://www.bolsadecaracas.com/ticker-create/?code=5509cc6b2cc75dfbf0b0c09990d95f87&format=json";
    const RESUMEN_URL = "https://api.tradingvenezuela.com/api/resumen";

    // Overrides puntuales solo si algún símbolo usa otro nombre o extensión en BVC
    const LOGO_OVERRIDES = {
        // "ABC.A": "ABC.png",
    };

    let simboloActivo = "ABC.A";
    let tickerCache = new Map();

    console.log("🟢 [app.js] orquestador iniciado");

    function buildLogoCandidates(symbol) {
        if (LOGO_OVERRIDES[symbol]) {
            return [`${BVC_LOGO_BASE_URL}/${LOGO_OVERRIDES[symbol]}`];
        }
        return [
            `${BVC_LOGO_BASE_URL}/${symbol}.png`,
            `${BVC_LOGO_BASE_URL}/${symbol}.jpg`,
            `${BVC_LOGO_BASE_URL}/${symbol}.svg`,
        ];
    }

    function aplicarLogosBotones() {
        document.querySelectorAll(".asset-btn").forEach(btn => {
            const symbol = (btn.dataset.symbol || "").trim();
            const exactLogo = (btn.dataset.logo || "").trim();
            if (!symbol && !exactLogo) return;

            let img = btn.querySelector("img");
            if (!img) {
                img = document.createElement("img");
                btn.prepend(img);
            }

            const candidates = exactLogo
                ? [`${BVC_LOGO_BASE_URL}/${exactLogo}`]
                : [
                    `${BVC_LOGO_BASE_URL}/${symbol}.png`,
                    `${BVC_LOGO_BASE_URL}/${symbol}.jpg`,
                    `${BVC_LOGO_BASE_URL}/${symbol}.svg`,
                ];

            let idx = 0;
            img.referrerPolicy = "no-referrer";
            img.loading = "lazy";
            img.alt = symbol || exactLogo;
            img.style.display = "";

            const tryNext = () => {
                if (idx >= candidates.length) {
                    img.style.display = "none";
                    return;
                }
                img.src = candidates[idx++];
            };

            img.onerror = tryNext;
            tryNext();
        });
    }

    async function cargarTickerBVC() {
        try {
            const res = await fetch(TICKER_URL, { cache: "no-store" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const lista = Array.isArray(data) ? data : [];

            const map = new Map();
            lista.forEach(entry => {
                const raw = entry?.DATA || entry;
                const sym = (raw?.COD_SIMB || entry?.COD_SIMB || entry?.CODE || "").trim();
                if (!sym) return;
                map.set(sym, {
                    simbolo: sym,
                    precio: raw?.PRECIO ?? entry?.PRECIO ?? null,
                    varAbs: raw?.VAR_ABS ?? null,
                    varRel: raw?.VAR_REL ?? entry?.VARIACION ?? null,
                    volumen: raw?.VOLUMEN ?? entry?.VOLUMEN ?? null,
                    montoEfectivo: raw?.MONTO_EFECTIVO ?? null,
                    hora: raw?.HORA ?? null,
                    icono: entry?.ICONO || null,
                    color: entry?.COLOR || null,
                });
            });

            tickerCache = map;
            console.log(`📡 [app.js] ticker cargado: ${map.size} símbolos`);
            return map;
        } catch (e) {
            console.warn("⚠️ [app.js] No se pudo cargar ticker BVC:", e);
            return tickerCache;
        }
    }

    async function cargarResumenSimbolo(symbol) {
        console.log(`📊 [app.js] cargarResumenSimbolo("${symbol}")`);
        try {
            const url = `${RESUMEN_URL}?simbolo=${encodeURIComponent(symbol)}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const mercado = json.mercado || [];

            const item = mercado.find(m => m.simbolo === symbol);
            if (!item) {
                console.warn(`⚠️ [app.js] No hay datos de resumen para ${symbol}`);
                return;
            }

            const titleEl = document.getElementById("chart-title");
            if (titleEl) titleEl.textContent = `📈 ${item.simbolo}`;

            const subtitleEl = document.getElementById("chart-subtitle");
            if (subtitleEl) {
                subtitleEl.textContent = `Actualizado: ${item.timestamp || "--"}`;
            }

            const infoSimbolo = document.getElementById("info-simbolo");
            if (infoSimbolo) infoSimbolo.textContent = item.simbolo || "--";

            const infoPrecio = document.getElementById("info-precio");
            if (infoPrecio) {
                infoPrecio.textContent = `$${Number(item.precio_ult).toFixed(2)}`;
            }

            const varRel = Number(item.var_rel) || 0;
            const flecha = varRel > 0 ? "▲" : varRel < 0 ? "▼" : "▬";
            const colorVar = varRel > 0 ? "#00ff88" : varRel < 0 ? "#ff6b6b" : "#9ca3af";

            const infoVar = document.getElementById("info-var");
            if (infoVar) {
                infoVar.textContent = `${flecha} ${varRel >= 0 ? "+" : ""}${varRel.toFixed(2)}%`;
                infoVar.style.color = colorVar;
            }

            const infoCap = document.getElementById("info-capitali");
            if (infoCap) {
                infoCap.innerHTML = `
                    <div style="color:#93c5fd;">Bs ${formatCompact(item.capitali_bs)}</div>
                    <div style="color:#60a5fa; font-size:11px;">$${formatCompact(item.capitali_us)}</div>
                `;
            }
        } catch (e) {
            console.error("❌ [app.js] Error cargando resumen:", e);
        }
    }

    function formatCompact(v) {
        const num = Number(v) || 0;
        const abs = Math.abs(num);
        if (abs >= 1e12) return `${(num / 1e12).toFixed(2)}T`;
        if (abs >= 1e9)  return `${(num / 1e9).toFixed(2)}B`;
        if (abs >= 1e6)  return `${(num / 1e6).toFixed(2)}M`;
        if (abs >= 1e3)  return `${(num / 1e3).toFixed(2)}K`;
        return num.toFixed(2);
    }

    function notificarModulos(symbol) {
        console.log(`🔔 [app.js] notificarModulos("${symbol}")`);
        const funciones = [
            "actualizarVelaDelta",
            "actualizarDeltaOperaciones",
            "actualizarFlujoIntradia",
            "actualizarDominanciaBVC",
            "actualizarVelasInteligentes",
            "actualizarDeltaBook",
            "actualizarLibroProfundidad",
            "actualizarMapaOrdenes",
            "actualizarMapaCalor",
            "actualizarDelta",
            "actualizarRadar",
            "actualizarTerminal",
            "actualizarHistogramas",
            "actualizarResumenTarjetas",
            "actualizarLibroOrdenes",
            "actualizarVolumen",
            "cargarDeltaBVC",
        ];

        funciones.forEach(fn => {
            if (typeof window[fn] === "function") {
                try {
                    window[fn](symbol);
                } catch (e) {
                    console.error(`❌ [app.js] Error en ${fn}(${symbol}):`, e);
                }
            }
        });
    }

    // ========================================================================
    // DELEGACIÓN DE EVENTOS: un solo listener en document para todos los
    // .asset-btn, presentes y futuros (renderizados dinámicamente).
    // ========================================================================
    document.addEventListener("click", function (e) {
        const btn = e.target.closest(".asset-btn");
        if (!btn) return;

        const symbol = btn.dataset.symbol;
        console.log(`🖱️ [app.js] CLICK delegado en .asset-btn → symbol="${symbol}"`);
        if (!symbol) {
            console.warn("⚠️ [app.js] Botón sin data-symbol, ignorado");
            return;
        }

        document.querySelectorAll(".asset-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");

        simboloActivo = symbol;
        console.log(`🔘 [app.js] Cambiando a: ${symbol}`);

        cargarResumenSimbolo(symbol);
        notificarModulos(symbol);
    });

    // Carga inicial
    const botonActivoInicial =
        document.querySelector(".asset-btn.active") ||
        document.querySelector(".asset-btn");
    const symbolInicial = botonActivoInicial ? botonActivoInicial.dataset.symbol : "ABC.A";

    console.log(`🚀 [app.js] symbolInicial = "${symbolInicial}"`);

    if (botonActivoInicial) botonActivoInicial.classList.add("active");
    simboloActivo = symbolInicial;

    aplicarLogosBotones();
    cargarTickerBVC();
    cargarResumenSimbolo(symbolInicial);
    notificarModulos(symbolInicial);
});