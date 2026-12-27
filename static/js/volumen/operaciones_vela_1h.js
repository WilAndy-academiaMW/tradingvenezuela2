// ============================================================================
// FOOTPRINT + VOLUMEN DELTA — HORA CARACAS (1H) / FECHA (1D)
// Ventanitas ancladas al CUERPO de la vela (open/close), no a las mechas
// ============================================================================

(function () {
    const API_BASE = window.API_BASE || 'https://api.tradingvenezuela.com';
    const ESCALA_DELTA_ID = 'delta_panel';
    const ZONA_HORARIA = 'America/Caracas';
    const cacheOps = new Map(); // simbolo -> { ts, ops }

    window.footprint1HActivo = window.footprint1HActivo || false;
    window.deltaPanelActivo = window.deltaPanelActivo || false;
    window.deltaPanelSeries = window.deltaPanelSeries || null;

    let layerEl = null;
    let canvasEl = null;
    let ctx = null;
    let rafId = null;
    let hooked = false;
    let opsActuales = [];
    let simboloCargado = '';

    function getTF() {
        return String(window.temporalidadActual || '').toUpperCase();
    }

    function esTemporalidadSoportada() {
        const tf = getTF();
        return tf === '1H' || tf === '1D';
    }

    function esModoHora() {
        return getTF() === '1H';
    }

    function normalizarSym(sym) {
        return String(sym || '').trim().toUpperCase();
    }

    function mostrarAlerta(texto) {
        const msg = texto || 'Esta función solo está disponible en 1H y 1D.';
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, 'warning');
        else alert(msg);
    }

    function fmtNum(n) {
        const v = Number(n) || 0;
        if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
        if (v >= 10_000) return `${(v / 1_000).toFixed(1)}k`;
        return String(Math.round(v));
    }

    function timeToFechaHoraCaracas(time) {
        let ms;

        if (typeof time === 'number') {
            ms = time * 1000;
        } else if (typeof time === 'string') {
            const limpia = time.trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(limpia)) {
                return { fecha: limpia, hora: null };
            }
            const iso = limpia.includes('T') ? limpia : limpia.replace(' ', 'T') + 'Z';
            ms = Date.parse(iso);
        } else if (time && typeof time === 'object' && time.year) {
            return {
                fecha: `${String(time.year).padStart(4, '0')}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`,
                hora: null
            };
        }

        if (!Number.isFinite(ms)) return { fecha: '', hora: null };

        const d = new Date(ms);
        const partes = new Intl.DateTimeFormat('en-CA', {
            timeZone: ZONA_HORARIA,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            hour12: false
        }).formatToParts(d);

        const get = (t) => partes.find(p => p.type === t)?.value || '';
        const horaStr = get('hour');
        const horaNum = Number(horaStr);

        return {
            fecha: `${get('year')}-${get('month')}-${get('day')}`,
            hora: Number.isFinite(horaNum) ? (horaNum === 24 ? 0 : horaNum) : null
        };
    }

    function claveDeTiempo(time, modoHora) {
        const { fecha, hora } = timeToFechaHoraCaracas(time);
        if (!fecha) return '';
        if (modoHora && hora !== null && hora !== undefined) {
            return `${fecha}T${String(hora).padStart(2, '0')}`;
        }
        return fecha;
    }

    function claveDeOperacion(op, modoHora) {
        const fecha = String(op.fecha || '').trim().slice(0, 10);
        if (!fecha) return '';
        if (!modoHora) return fecha;

        const horaRaw = String(op.hora_inicio || '00:00:00').trim();
        const hora = Number(horaRaw.slice(0, 2)) || 0;
        return `${fecha}T${String(hora).padStart(2, '0')}`;
    }

    async function cargarOpsSimbolo(simbolo) {
        const sym = normalizarSym(simbolo);
        if (!sym) return [];

        const cached = cacheOps.get(sym);
        if (cached && (Date.now() - cached.ts) < 15000) {
            return cached.ops;
        }

        const url = `${API_BASE}/api/delta-3d/${encodeURIComponent(sym)}?_=${Date.now()}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return [];

        const data = await res.json();
        const raw = Array.isArray(data?.operaciones) ? data.operaciones : [];

        const ops = raw
            .map(op => ({
                fecha: String(op.fecha || '').trim().slice(0, 10),
                hora_inicio: String(op.hora_inicio || '00:00:00').trim(),
                precio: Number(op.precio) || 0,
                volumen: Number(op.volumen) || 0,
                tendencia: String(op.tendencia || '').trim().toLowerCase()
            }))
            .filter(op => op.fecha && op.volumen > 0);

        cacheOps.set(sym, { ts: Date.now(), ops });
        return ops;
    }

    function asegurarCanvas() {
        const chartEl = document.getElementById('chart');
        if (!chartEl) return null;

        layerEl = document.getElementById('drawing-layer');
        if (!layerEl) {
            layerEl = document.createElement('div');
            layerEl.id = 'drawing-layer';
            Object.assign(layerEl.style, {
                position: 'absolute',
                inset: '0',
                pointerEvents: 'none',
                zIndex: '50',
                overflow: 'hidden'
            });
            if (getComputedStyle(chartEl).position === 'static') {
                chartEl.style.position = 'relative';
            }
            chartEl.appendChild(layerEl);
        }

        if (!canvasEl) {
            canvasEl = document.createElement('canvas');
            canvasEl.id = 'footprint-1h-canvas';
            Object.assign(canvasEl.style, {
                position: 'absolute',
                inset: '0',
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                zIndex: '60'
            });
            layerEl.appendChild(canvasEl);
            ctx = canvasEl.getContext('2d');
        }

        const dpr = window.devicePixelRatio || 1;
        const w = chartEl.clientWidth;
        const h = chartEl.clientHeight;
        if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
            canvasEl.width = Math.round(w * dpr);
            canvasEl.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { w, h };
    }

    function limpiarCanvas() {
        if (!ctx || !canvasEl) return;
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }

    function agruparClusters(ops, modoHora) {
        const porClave = new Map();

        for (const op of ops) {
            if (!(op.precio > 0) || !op.fecha) continue;

            const clave = claveDeOperacion(op, modoHora);
            if (!clave) continue;

            let mapaPrecio = porClave.get(clave);
            if (!mapaPrecio) {
                mapaPrecio = new Map();
                porClave.set(clave, mapaPrecio);
            }

            const keyPrecio = op.precio.toFixed(4);
            let cell = mapaPrecio.get(keyPrecio);
            if (!cell) {
                cell = { precio: op.precio, ask: 0, bis: 0, total: 0 };
                mapaPrecio.set(keyPrecio, cell);
            }

            if (op.tendencia === 'bis') cell.bis += op.volumen;
            else cell.ask += op.volumen;
            cell.total += op.volumen;
        }

        return porClave;
    }

    function construirTop3ConSuma(valores) {
        const limpios = valores
            .map(v => Number(v) || 0)
            .filter(v => v > 0)
            .sort((a, b) => b - a);

        if (!limpios.length) return [];

        const top1 = limpios[0];
        const top2 = limpios[1] || 0;
        const resto = limpios.slice(2).reduce((acc, v) => acc + v, 0);

        const filas = [{ etiqueta: '1', valor: top1, esSuma: false }];
        if (top2 > 0) filas.push({ etiqueta: '2', valor: top2, esSuma: false });
        if (resto > 0) filas.push({ etiqueta: 'Σ', valor: resto, esSuma: true });
        return filas;
    }

    function dibujarBloqueResumen(context, left, top, width, rowH, filas, lado) {
        const esBis = lado === 'bis';
        const maxVal = Math.max(...filas.map(f => f.valor), 1);

        filas.forEach((fila, idx) => {
            const y = top + idx * rowH;
            const intens = fila.esSuma
                ? 0.82
                : Math.min(0.78, Math.max(0.28, (fila.valor / maxVal) * 0.72));

            context.fillStyle = esBis
                ? `rgba(16, 185, 129, ${intens.toFixed(2)})`
                : `rgba(239, 68, 68, ${intens.toFixed(2)})`;
            context.fillRect(left, y, width, rowH - 1);

            if (idx === 0) {
                context.strokeStyle = '#fbbf24';
                context.lineWidth = 1.2;
                context.strokeRect(left + 0.5, y + 0.5, width - 1, Math.max(1, rowH - 2));
            }

            if (width >= 38) {
                context.font = fila.esSuma
                    ? '700 9px ui-monospace, Menlo, monospace'
                    : '600 9px ui-monospace, Menlo, monospace';
                context.fillStyle = '#f8fafc';
                context.textBaseline = 'middle';

                context.textAlign = 'left';
                context.fillText(fila.etiqueta, left + 3, y + rowH / 2);

                context.textAlign = 'right';
                context.fillText(fmtNum(fila.valor), left + width - 3, y + rowH / 2);
            }
        });
    }

    function dibujarFootprint() {
        if (!window.footprint1HActivo || !esTemporalidadSoportada() || !window.chart || !window.candlestickSeries) {
            limpiarCanvas();
            return;
        }

        const dims = asegurarCanvas();
        if (!dims || !Array.isArray(window.seriesData) || !window.seriesData.length) {
            limpiarCanvas();
            return;
        }

        limpiarCanvas();

        const modoHora = esModoHora();
        const timeScale = window.chart.timeScale();
        const range = timeScale.getVisibleLogicalRange();
        if (!range) return;

        const clusters = agruparClusters(opsActuales, modoHora);

        const iStart = Math.max(0, Math.floor(range.from) - 1);
        const iEnd = Math.min(window.seriesData.length - 1, Math.ceil(range.to) + 1);

        let barWidth = 54;
        if (iEnd > iStart) {
            const x0 = timeScale.timeToCoordinate(window.seriesData[iStart].time);
            const x1 = timeScale.timeToCoordinate(window.seriesData[iEnd].time);
            if (x0 !== null && x1 !== null) {
                barWidth = Math.abs(x1 - x0) / Math.max(1, iEnd - iStart);
            }
        }

        const offset = typeof window.getChartLayerOffset === 'function'
            ? window.getChartLayerOffset()
            : { x: 0, y: 0 };

        const rowH = 13;
        const gap = 4;

        for (let i = iStart; i <= iEnd; i++) {
            const vela = window.seriesData[i];
            if (!vela) continue;

            const clave = claveDeTiempo(vela.time, modoHora);
            if (!clave) continue;

            const mapaPrecio = clusters.get(clave);
            if (!mapaPrecio || mapaPrecio.size === 0) continue;

            const xCenter = timeScale.timeToCoordinate(vela.time);
            if (xCenter === null || xCenter === undefined) continue;

            // 👇 AHORA USAMOS EL CUERPO DE LA VELA (open / close), NO LAS MECHAS
            const yOpen = window.candlestickSeries.priceToCoordinate(vela.open);
            const yClose = window.candlestickSeries.priceToCoordinate(vela.close);
            if (yOpen === null || yClose === null) continue;

            const yCuerpoTop = Math.min(yOpen, yClose);   // techo del cuerpo
            const yCuerpoBottom = Math.max(yOpen, yClose); // piso del cuerpo

            const celdas = Array.from(mapaPrecio.values());
            const filasBis = construirTop3ConSuma(celdas.map(c => c.bis));
            const filasAsk = construirTop3ConSuma(celdas.map(c => c.ask));

            const clusterW = Math.min(Math.max(barWidth * 0.86, 26), 110);
            const left = xCenter + offset.x - clusterW / 2;

            // BIS: se ancla al techo del cuerpo y sube
            if (filasBis.length) {
                const topBis = yCuerpoTop + offset.y - gap - (filasBis.length * rowH);
                dibujarBloqueResumen(ctx, left, topBis, clusterW, rowH, filasBis, 'bis');
            }

            // ASK: se ancla al piso del cuerpo y baja
            if (filasAsk.length) {
                const topAsk = yCuerpoBottom + offset.y + gap;
                dibujarBloqueResumen(ctx, left, topAsk, clusterW, rowH, filasAsk, 'ask');
            }
        }
    }

    function configurarEscalasDelta(activo) {
        if (!window.chart) return;

        const bottomRight = activo
            ? (window.volumenActivo ? 0.46 : 0.26)
            : (window.volumenActivo ? 0.40 : 0.08);

        window.chart.priceScale('right').applyOptions({
            scaleMargins: {
                top: window.volumenActivo ? 0.04 : 0.08,
                bottom: bottomRight
            }
        });

        window.chart.priceScale(ESCALA_DELTA_ID).applyOptions({
            scaleMargins: { top: 0.82, bottom: 0.02 },
            mode: 0,
            borderVisible: true,
            entireTextOnly: false
        });
    }

    function calcularSerieDelta(velas, ops, modoHora) {
        if (!Array.isArray(velas) || !velas.length) return [];

        const deltaPorClave = new Map();
        for (const op of ops) {
            const clave = claveDeOperacion(op, modoHora);
            if (!clave) continue;
            const signo = op.tendencia === 'bis' ? 1 : -1;
            deltaPorClave.set(clave, (deltaPorClave.get(clave) || 0) + signo * op.volumen);
        }

        return velas
            .filter(v => v && v.time !== undefined)
            .map(v => {
                const clave = claveDeTiempo(v.time, modoHora);
                const delta = deltaPorClave.get(clave) || 0;
                return {
                    time: v.time,
                    value: delta,
                    color: delta >= 0 ? 'rgba(0, 230, 118, 0.82)' : 'rgba(255, 82, 82, 0.82)'
                };
            });
    }

    function destruirSerieDelta() {
        if (window.deltaPanelSeries && window.chart) {
            try { window.chart.removeSeries(window.deltaPanelSeries); } catch (_) {}
            window.deltaPanelSeries = null;
        }
        configurarEscalasDelta(false);
    }

    function actualizarBotones() {
        const btnFootprint = document.getElementById('btn-ops-vela-1h');
        if (btnFootprint) btnFootprint.classList.toggle('active', Boolean(window.footprint1HActivo));

        const btnDelta = document.getElementById('btn-delta-1h');
        if (btnDelta) btnDelta.classList.toggle('active', Boolean(window.deltaPanelActivo));
    }

    function programarRedibujo() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(dibujarFootprint);
    }

    async function sincronizarYRedibujar() {
        if (!esTemporalidadSoportada()) {
            window.footprint1HActivo = false;
            window.deltaPanelActivo = false;
            limpiarCanvas();
            destruirSerieDelta();
            actualizarBotones();
            return;
        }

        const sym = normalizarSym(window.monedaActual);
        if (sym !== simboloCargado || !opsActuales.length) {
            simboloCargado = sym;
            opsActuales = await cargarOpsSimbolo(sym);
        }

        const modoHora = esModoHora();

        if (window.footprint1HActivo) programarRedibujo();
        else limpiarCanvas();

        if (window.deltaPanelActivo && Array.isArray(window.seriesData) && window.seriesData.length) {
            if (!window.deltaPanelSeries) {
                window.deltaPanelSeries = window.chart.addHistogramSeries({
                    priceScaleId: ESCALA_DELTA_ID,
                    priceFormat: { type: 'volume' },
                    base: 0,
                    lastValueVisible: true,
                    priceLineVisible: true
                });
            }
            configurarEscalasDelta(true);
            window.deltaPanelSeries.setData(calcularSerieDelta(window.seriesData, opsActuales, modoHora));
        }
    }

    window.toggleOpsVela1H = async function () {
        if (window.footprint1HActivo) {
            window.footprint1HActivo = false;
            limpiarCanvas();
            actualizarBotones();
            return;
        }
        if (!esTemporalidadSoportada()) {
            mostrarAlerta('El Footprint / operaciones por vela solo está disponible en 1H y 1D.');
            return;
        }
        window.footprint1HActivo = true;
        actualizarBotones();
        await sincronizarYRedibujar();
    };

    window.toggleVolumenDelta = async function () {
        if (!window.chart) return;
        if (window.deltaPanelActivo || window.deltaPanelSeries) {
            window.deltaPanelActivo = false;
            destruirSerieDelta();
            actualizarBotones();
            return;
        }
        if (!esTemporalidadSoportada()) {
            mostrarAlerta('El Volumen Delta solo está disponible en 1H y 1D.');
            return;
        }
        window.deltaPanelActivo = true;
        actualizarBotones();
        await sincronizarYRedibujar();
    };

    window.refrescarFootprint1H = sincronizarYRedibujar;
    window.refrescarVolumenDeltaPanel = sincronizarYRedibujar;

    const timer = setInterval(() => {
        if (hooked || !window.chart || !window.candlestickSeries) return;
        hooked = true;
        clearInterval(timer);

        window.chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
            if (window.footprint1HActivo && esTemporalidadSoportada()) programarRedibujo();
            else limpiarCanvas();
        });

        const oldSetData = window.candlestickSeries.setData;
        window.candlestickSeries.setData = function (data) {
            const res = oldSetData.call(this, data);
            setTimeout(() => {
                if (!esTemporalidadSoportada()) {
                    window.footprint1HActivo = false;
                    window.deltaPanelActivo = false;
                    limpiarCanvas();
                    destruirSerieDelta();
                    actualizarBotones();
                } else if (window.footprint1HActivo || window.deltaPanelActivo) {
                    sincronizarYRedibujar();
                }
            }, 130);
            return res;
        };
    }, 150);
})();