// ============================================================================
// vela.js - Cierre + Velas (fuerza delta, color BID/ASK) + Volumen (precio)
// ============================================================================

(function () {
    let intervaloDelta = null;
    let velasActuales = [];
    let simboloActual = 'BNC';
    let indiceHover = null;
    let rafId = null;
    let anchoCanvas = 0;
    let altoCanvas = 0;

    // ============ CONFIGURACIÓN ============
    const API_BASE = 'https://api.tradingvenezuela.com';
    const SIMBOLO_DEFAULT = 'BNC';
    const REFRESH_MS = 180000;
    const ALTO_VELA_MIN = 3;
    const ALTO_VELA_MAX = 26;
    // =======================================

    function fmtPrecio(val) {
        return Number(val || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function fmtNum(val) {
        return Number(val || 0).toLocaleString('es-VE', {
            maximumFractionDigits: 0
        });
    }

    // Color de la vela: verde si bid > ask, rojo si ask > bid
    function ganaBid(v) {
        const bid = Number(v.bid);
        const ask = Number(v.ask);
        if (!Number.isNaN(bid) && !Number.isNaN(ask) && bid !== ask) {
            return bid > ask;
        }
        return String(v.tipo || '').toUpperCase() === 'COMPRA';
    }

    // Color del volumen: verde si el precio subió, rojo si bajó
    function subioPrecio(v, idx, velas) {
        const ap = Number(v.apertura);
        const ci = Number(v.cierre);
        if (!Number.isNaN(ap) && !Number.isNaN(ci) && ci !== ap) {
            return ci > ap;
        }
        if (idx > 0 && Array.isArray(velas) && velas[idx - 1]) {
            const ciPrev = Number(velas[idx - 1].cierre);
            if (!Number.isNaN(ci) && !Number.isNaN(ciPrev) && ci !== ciPrev) {
                return ci > ciPrev;
            }
        }
        return true;
    }

    function fuerzaDelta(v) {
        const dBid = Number(v.delta_bid);
        const dAsk = Number(v.delta_ask);
        if (!Number.isNaN(dBid) && !Number.isNaN(dAsk)) {
            return Math.abs(dBid - dAsk);
        }
        if (!Number.isNaN(dBid)) return Math.abs(dBid);
        if (!Number.isNaN(dAsk)) return Math.abs(dAsk);
        return 0;
    }

    function asegurarContenedorHUD(canvas) {
        let hud = document.getElementById('velaOrderFlowHUD');
        if (!hud) {
            hud = document.createElement('div');
            hud.id = 'velaOrderFlowHUD';
            hud.style.cssText = [
                'background:#0b0e12',
                'border:1px solid rgba(255,255,255,0.08)',
                'border-radius:8px',
                'padding:8px 10px',
                'margin-bottom:6px',
                'color:#e5e7eb',
                'font-family:system-ui,-apple-system,sans-serif',
                'font-size:11px',
                'flex-shrink:0'
            ].join(';');
            canvas.parentNode.insertBefore(hud, canvas);
        }
        return hud;
    }

    function renderHUD(velas, idx) {
        const canvas = document.getElementById('velaDeltaChart');
        if (!canvas || !velas.length) return;

        const hud = asegurarContenedorHUD(canvas);
        const i = (idx !== null && idx >= 0 && idx < velas.length) ? idx : velas.length - 1;
        const v = velas[i];
        const fDelta = fuerzaDelta(v);
        const colorDelta = ganaBid(v) ? '#10b981' : '#ef4444';

        hud.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                <strong style="color:#f9fafb;font-size:12px;"> <span style="color:#10b981;">${v.timestamp || ''}</span></strong>
                <span style="color:#9ca3af;font-size:10px;">${velas.length} velas</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:4px;">
                <div><span style="color:#9ca3af;">A:</span> <span style="color:#10b981;">${fmtPrecio(v.apertura)}</span></div>
                <div><span style="color:#9ca3af;">Max:</span> <span style="color:#10b981;">${fmtPrecio(v.maximo)}</span></div>
                <div><span style="color:#9ca3af;">Min:</span> <span style="color:#10b981;">${fmtPrecio(v.minimo)}</span></div>
                <div><span style="color:#9ca3af;">C:</span> <span style="color:#10b981;">${fmtPrecio(v.cierre)}</span></div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;">
                <div><span style="color:#ef4444;">Ask:</span> <span style="color:#ef4444;">${fmtNum(v.ask)}</span></div>
                <div><span style="color:#10b981;">Bid:</span> <span style="color:#10b981;">${fmtNum(v.bid)}</span></div>
                <div><span style="color:#38bdf8;">Fuerza Δ:</span> <span style="color:${colorDelta};">${fmtNum(fDelta)}</span></div>
                <div><span style="color:#9ca3af;">Vol:</span> <span style="color:#e5e7eb;">${fmtNum(v.volumen)}</span></div>
            </div>
        `;
    }

    function ajustarTamanoCanvas() {
        const canvas = document.getElementById('velaDeltaChart');
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        anchoCanvas = Math.max(200, canvas.clientWidth || 300);
        altoCanvas = Math.max(120, canvas.clientHeight || 260);

        canvas.width = Math.round(anchoCanvas * dpr);
        canvas.height = Math.round(altoCanvas * dpr);

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function dibujarGrafico() {
        rafId = null;
        const canvas = document.getElementById('velaDeltaChart');
        if (!canvas) return;

        if (!anchoCanvas || !altoCanvas) {
            ajustarTamanoCanvas();
        }

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#06080b';
        ctx.fillRect(0, 0, anchoCanvas, altoCanvas);

        if (!velasActuales.length) {
            ctx.fillStyle = '#9ca3af';
            ctx.font = '12px sans-serif';
            ctx.fillText('Sin datos de velas', 16, 28);
            return;
        }

        const margenIzq = 10;
        const margenDer = 56;
        const margenSup = 10;
        const margenInf = 20;

        const areaAncho = Math.max(60, anchoCanvas - margenIzq - margenDer);
        const areaAlto = Math.max(80, altoCanvas - margenSup - margenInf);

        const altoVolPanel = areaAlto * 0.22;
        const divisorY = margenSup + areaAlto - altoVolPanel;
        const precioSupY = margenSup + 14;
        const precioInfY = divisorY - 14;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(margenIzq, divisorY);
        ctx.lineTo(anchoCanvas - margenDer, divisorY);
        ctx.stroke();

        ctx.font = '600 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ef4444';
        ctx.fillText('ASK', anchoCanvas - margenDer + 6, margenSup + 10);

        ctx.fillStyle = '#10b981';
        ctx.fillText('BID', anchoCanvas - margenDer + 6, divisorY - 6);

        ctx.fillStyle = '#9ca3af';
        ctx.fillText('VOL', anchoCanvas - margenDer + 6, divisorY + 14);

        const cierres = velasActuales
            .map(v => Number(v.cierre))
            .filter(n => !Number.isNaN(n));

        let minC = Math.min(...cierres);
        let maxC = Math.max(...cierres);
        if (minC === maxC) {
            minC -= 1;
            maxC += 1;
        }
        const padC = (maxC - minC) * 0.14;
        minC -= padC;
        maxC += padC;

        const maxFuerza = Math.max(...velasActuales.map(v => fuerzaDelta(v)), 1);
        const maxVol = Math.max(...velasActuales.map(v => Math.abs(Number(v.volumen) || 0)), 1);

        const xDeIndice = (i) => {
            if (velasActuales.length === 1) return margenIzq + areaAncho / 2;
            return margenIzq + (i / (velasActuales.length - 1)) * areaAncho;
        };

        const yDeCierre = (c) => {
            const ratio = (Number(c) - minC) / (maxC - minC);
            return precioInfY - ratio * (precioInfY - precioSupY);
        };

        const ultimoCierre = Number(velasActuales[velasActuales.length - 1].cierre) || 0;
        const yUltimo = yDeCierre(ultimoCierre);
        ctx.fillStyle = '#eab308';
        ctx.font = '600 10px sans-serif';
        ctx.fillText(
            fmtPrecio(ultimoCierre),
            anchoCanvas - margenDer + 6,
            Math.max(precioSupY + 16, Math.min(precioInfY, yUltimo + 3))
        );

        // 1. Línea continua del precio de cierre
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        velasActuales.forEach((v, i) => {
            const x = xDeIndice(i);
            const y = yDeCierre(v.cierre);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();

        // 2. Velas (tamaño por fuerza delta, color por BID vs ASK) y volumen (color por precio)
        const pasoX = areaAncho / Math.max(velasActuales.length, 1);
        const anchoBarra = Math.max(4, Math.min(12, pasoX * 0.6));

        velasActuales.forEach((v, i) => {
            const x = xDeIndice(i);
            const yCierre = yDeCierre(v.cierre);

            const esBid = ganaBid(v);
            const colorVela = esBid ? '#10b981' : '#ef4444';

            const ratioFuerza = Math.sqrt(fuerzaDelta(v) / maxFuerza);
            const altoVela = ALTO_VELA_MIN + ratioFuerza * (ALTO_VELA_MAX - ALTO_VELA_MIN);

            ctx.fillStyle = colorVela;
            ctx.fillRect(x - anchoBarra / 2, yCierre - altoVela / 2, anchoBarra, altoVela);

            const subio = subioPrecio(v, i, velasActuales);
            const colorVol = subio ? 'rgba(16, 185, 129, 0.36)' : 'rgba(239, 68, 68, 0.36)';

            const vol = Math.max(0, Number(v.volumen) || 0);
            const altoBarraVol = (vol / maxVol) * Math.max(4, altoVolPanel - 12);
            ctx.fillStyle = colorVol;
            ctx.fillRect(x - anchoBarra / 2, margenSup + areaAlto - altoBarraVol, anchoBarra, altoBarraVol);
        });

        const idxHora = Math.floor(velasActuales.length * 0.35);
        const tsHora = String(velasActuales[idxHora]?.timestamp || '');
        const horaTexto = tsHora.includes(' ') ? tsHora.split(' ')[1].slice(0, 5) : tsHora;
        if (horaTexto) {
            ctx.fillStyle = '#9ca3af';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(horaTexto, xDeIndice(idxHora), altoCanvas - 5);
        }

        if (indiceHover !== null && indiceHover >= 0 && indiceHover < velasActuales.length) {
            const xHover = xDeIndice(indiceHover);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(xHover, margenSup);
            ctx.lineTo(xHover, margenSup + areaAlto);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }

    function solicitarDibujo() {
        if (!rafId) {
            rafId = requestAnimationFrame(dibujarGrafico);
        }
    }

    function inicializar() {
        const canvas = document.getElementById('velaDeltaChart');
        if (!canvas) {
            console.warn('No se encontró el canvas #velaDeltaChart');
            return;
        }

        ajustarTamanoCanvas();

        const actualizarIndiceDesdeEvento = (e) => {
            if (!velasActuales.length) return;
            const rect = canvas.getBoundingClientRect();
            const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
            const relX = clientX - rect.left;
            const margenIzq = 10;
            const margenDer = 56;
            const areaAncho = Math.max(60, rect.width - margenIzq - margenDer);
            const ratio = Math.max(0, Math.min(1, (relX - margenIzq) / areaAncho));
            const nuevoIdx = Math.round(ratio * (velasActuales.length - 1));
            if (nuevoIdx !== indiceHover) {
                indiceHover = nuevoIdx;
                renderHUD(velasActuales, indiceHover);
                solicitarDibujo();
            }
        };

        canvas.addEventListener('mousemove', actualizarIndiceDesdeEvento);
        canvas.addEventListener('touchmove', actualizarIndiceDesdeEvento, { passive: true });
        canvas.addEventListener('mouseleave', () => {
            if (indiceHover !== null) {
                indiceHover = null;
                renderHUD(velasActuales, null);
                solicitarDibujo();
            }
        });

        let timerResize = null;
        window.addEventListener('resize', () => {
            clearTimeout(timerResize);
            timerResize = setTimeout(() => {
                ajustarTamanoCanvas();
                if (velasActuales.length) solicitarDibujo();
            }, 150);
        });

        window.actualizarVelaDelta = async function (symbol) {
            try {
                simboloActual = (symbol || SIMBOLO_DEFAULT).toUpperCase().trim();
                const url = `${API_BASE}/api/grafica/${encodeURIComponent(simboloActual)}?_=${Date.now()}`;
                const response = await fetch(url);
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status} - ${response.statusText}`);
                }

                const json = await response.json();
                velasActuales = Array.isArray(json.velas) ? json.velas : [];
                indiceHover = null;

                ajustarTamanoCanvas();
                renderHUD(velasActuales, null);
                solicitarDibujo();

                if (intervaloDelta) clearInterval(intervaloDelta);
                intervaloDelta = setInterval(() => window.actualizarVelaDelta(simboloActual), REFRESH_MS);
            } catch (error) {
                console.error('Error cargando /api/grafica:', error);
            }
        };

        window.actualizarVelaDelta(SIMBOLO_DEFAULT);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', inicializar);
    } else {
        inicializar();
    }
})();