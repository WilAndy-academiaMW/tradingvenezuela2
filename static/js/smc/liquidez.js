// ==========================================
// MAPA DE LIQUIDEZ — HISTOGRAMA HORIZONTAL CONTINUO (v2.1)
// Escala de color por INTENSIDAD: Rojo (fuerte) → Naranja (medio) → Verde (débil)
// ==========================================

window.liquidezActiva = false;
window.liquidezCanvas = null;
window.liquidezData = null;
window.liquidezUnsubscribe = null;

const LIQ_CONFIG = {
    lookback: 500,
    minIntensidadPct: 0.08,
    binsY: 48,
    anchoMax: 180,
    margenDerecho: 8
};

// Paleta por intensidad
const LIQ_COLORES = {
    fuerte:   { fill: 'rgba(239, 68, 68, 0.85)',  border: '#ef4444', text: '#ef4444' }, // Rojo
    medio:    { fill: 'rgba(249, 115, 22, 0.75)', border: '#f97316', text: '#f97316' }, // Naranja
    debil:    { fill: 'rgba(34, 197, 94, 0.55)',  border: '#22c55e', text: '#22c55e' }  // Verde
};

window.toggleLiquidez = function() {
    window.liquidezActiva = !window.liquidezActiva;

    if (window.liquidezActiva) {
        if (!window.seriesData || window.seriesData.length === 0) {
            console.warn("⚠️ No hay datos de velas cargados.");
            window.liquidezActiva = false;
            return;
        }
        dibujarLiquidez(window.seriesData);
        engancharRedibujadoLiquidez();
    } else {
        limpiarLiquidez();
    }
};

// ------------------------------
// 1. CÁLCULO
// ------------------------------
function calcularLiquidezDOM(datos) {
    const validDatos = datos.filter(d => d.close !== undefined);
    if (validDatos.length === 0) return null;

    const startIndex = Math.max(0, validDatos.length - LIQ_CONFIG.lookback);
    const velasAnalisis = validDatos.slice(startIndex);
    const precioActual = velasAnalisis[velasAnalisis.length - 1].close;
    if (!precioActual || isNaN(precioActual)) return null;

    const apalancamientos = [
        { disp: 0.01, peso: 4 },
        { disp: 0.02, peso: 3 },
        { disp: 0.04, peso: 2 },
        { disp: 0.10, peso: 1 }
    ];

    const nivelesMap = new Map();

    velasAnalisis.forEach((vela, index) => {
        const pesoVolumen = vela.volume || 1;
        const decaimiento = 1 - (index / velasAnalisis.length);
        const pesoTotal = pesoVolumen * decaimiento;

        apalancamientos.forEach(ap => {
            const precioShort = vela.high * (1 + ap.disp);
            const precioLong = vela.low * (1 - ap.disp);

            const addLevel = (p, esShort) => {
                if (esShort && precioActual >= p) return;
                if (!esShort && precioActual <= p) return;

                const key = Math.round(p * 100) / 100;
                if (!nivelesMap.has(key)) {
                    nivelesMap.set(key, { precio: key, esShort, intensidad: 0 });
                }
                nivelesMap.get(key).intensidad += pesoTotal * ap.peso;
            };

            addLevel(precioShort, true);
            addLevel(precioLong, false);
        });
    });

    let niveles = Array.from(nivelesMap.values());
    if (niveles.length === 0) return null;

    const maxIntensidad = Math.max(...niveles.map(n => n.intensidad), 1);
    niveles = niveles
        .map(n => ({
            precio: n.precio,
            esShort: n.esShort,
            intensidadRelativa: n.intensidad / maxIntensidad
        }))
        .filter(n => n.intensidadRelativa >= LIQ_CONFIG.minIntensidadPct);

    return { niveles, maxIntensidad, precioActual };
}

// ------------------------------
// 2. CAPA CANVAS
// ------------------------------
function asegurarCapaLiquidez() {
    let layer = document.getElementById('drawing-layer');
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'drawing-layer';
        layer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;z-index:50;';
        const chartContainer = document.getElementById('chart-container') || document.body;
        chartContainer.appendChild(layer);
    }

    let canvas = document.getElementById('liquidez-canvas');
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'liquidez-canvas';
        canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:90;';
        layer.appendChild(canvas);
    }
    window.liquidezCanvas = canvas;
    return canvas;
}

function redimensionarCanvasLiquidez() {
    const canvas = window.liquidezCanvas;
    if (!canvas) return;
    const chartEl = document.getElementById('chart');
    if (!chartEl) return;

    const dpr = window.devicePixelRatio || 1;
    const w = chartEl.clientWidth;
    const h = chartEl.clientHeight;

    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
    }
}

// ------------------------------
// 3. DIBUJO
// ------------------------------
function dibujarLiquidez(datos) {
    limpiarLiquidez(false);
    const canvas = asegurarCapaLiquidez();
    if (!canvas) return;

    const liqData = calcularLiquidezDOM(datos);
    if (!liqData || liqData.niveles.length === 0) return;

    window.liquidezData = liqData;
    redimensionarCanvasLiquidez();
    pintarLiquidez();
}

function getEstiloPorIntensidad(intensidadRelativa) {
    if (intensidadRelativa >= 0.65) return LIQ_COLORES.fuerte;
    if (intensidadRelativa >= 0.35) return LIQ_COLORES.medio;
    return LIQ_COLORES.debil;
}

function pintarLiquidez() {
    const canvas = window.liquidezCanvas;
    const liqData = window.liquidezData;
    if (!canvas || !liqData || !window.candlestickSeries) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const rightEdge = w - LIQ_CONFIG.margenDerecho;
    const leftEdge = rightEdge - LIQ_CONFIG.anchoMax;

    const niveles = liqData.niveles;
    const precioActual = liqData.precioActual;

    const yPrecioActual = window.candlestickSeries.priceToCoordinate(precioActual);
    if (yPrecioActual === null) return;

    const priceTop = window.candlestickSeries.coordinateToPrice(0);
    const priceBottom = window.candlestickSeries.coordinateToPrice(h);
    if (priceTop === null || priceBottom === null) return;

    const precioMax = Math.max(priceTop, priceBottom);
    const precioMin = Math.min(priceTop, priceBottom);
    if (precioMax <= precioMin) return;

    const binHeight = (precioMax - precioMin) / LIQ_CONFIG.binsY;

    const bins = Array.from({ length: LIQ_CONFIG.binsY }, () => ({
        intensidad: 0,
        short: 0,
        long: 0
    }));

    niveles.forEach(n => {
        if (n.precio < precioMin || n.precio > precioMax) return;
        const idx = Math.floor((n.precio - precioMin) / binHeight);
        if (idx < 0 || idx >= LIQ_CONFIG.binsY) return;

        bins[idx].intensidad += n.intensidadRelativa;
        if (n.esShort) bins[idx].short += n.intensidadRelativa;
        else bins[idx].long += n.intensidadRelativa;
    });

    const maxBin = Math.max(...bins.map(b => b.intensidad), 0.001);
    const altoBinPx = h / LIQ_CONFIG.binsY;

    // Fondo sutil
    ctx.fillStyle = 'rgba(11, 14, 17, 0.35)';
    ctx.fillRect(leftEdge, 0, LIQ_CONFIG.anchoMax, h);

    // Línea precio actual
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(leftEdge, yPrecioActual);
    ctx.lineTo(rightEdge, yPrecioActual);
    ctx.stroke();
    ctx.setLineDash([]);

    bins.forEach((bin, i) => {
        if (bin.intensidad <= 0) return;

        const y = h - (i + 1) * altoBinPx;
        const ratio = Math.min(1, bin.intensidad / maxBin);
        const ancho = ratio * LIQ_CONFIG.anchoMax;

        const estilo = getEstiloPorIntensidad(ratio);

        ctx.fillStyle = estilo.fill;
        ctx.fillRect(rightEdge - ancho, y + 1, ancho, altoBinPx - 2);

        // Borde izquierdo para marcar la zona
        ctx.fillStyle = estilo.border;
        ctx.fillRect(rightEdge - ancho, y + 1, 2, altoBinPx - 2);

        if (ratio > 0.75) {
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(rightEdge - ancho, y + 1, ancho, 1);
        }
    });

    // Etiquetas de los 3 niveles más fuertes
    const topNiveles = [...niveles]
        .sort((a, b) => b.intensidadRelativa - a.intensidadRelativa)
        .slice(0, 3);

    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textBaseline = 'middle';

    topNiveles.forEach(n => {
        if (n.precio < precioMin || n.precio > precioMax) return;
        const y = window.candlestickSeries.priceToCoordinate(n.precio);
        if (y === null) return;

        const estilo = getEstiloPorIntensidad(n.intensidadRelativa);
        const texto = n.precio.toFixed(2);
        const padding = 4;
        const anchoTexto = ctx.measureText(texto).width + padding * 2;

        ctx.fillStyle = 'rgba(11,14,17,0.85)';
        ctx.fillRect(rightEdge + 4, y - 8, anchoTexto, 16);

        ctx.strokeStyle = estilo.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(rightEdge + 4, y - 8, anchoTexto, 16);

        ctx.fillStyle = estilo.text;
        ctx.fillText(texto, rightEdge + 6, y);
    });

    // Leyenda
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(209,212,220,0.65)';
    ctx.fillText('LIQUIDEZ', leftEdge + 4, 14);
}

// ------------------------------
// 4. REDIBUJADO
// ------------------------------
function engancharRedibujadoLiquidez() {
    if (window.liquidezUnsubscribe) return;

    const handler = () => {
        if (!window.liquidezActiva) return;
        requestAnimationFrame(() => {
            redimensionarCanvasLiquidez();
            pintarLiquidez();
        });
    };

    window.chart.timeScale().subscribeVisibleLogicalRangeChange(handler);
    window.addEventListener('resize', handler);

    window.liquidezUnsubscribe = () => {
        window.chart.timeScale().unsubscribeVisibleLogicalRangeChange(handler);
        window.removeEventListener('resize', handler);
    };
}

// ------------------------------
// 5. LIMPIEZA
// ------------------------------
window.limpiarLiquidez = function(removeCanvas = true) {
    if (removeCanvas) {
        const canvas = document.getElementById('liquidez-canvas');
        if (canvas) canvas.remove();
        window.liquidezCanvas = null;
        window.liquidezData = null;
    }
    if (window.liquidezUnsubscribe) {
        window.liquidezUnsubscribe();
        window.liquidezUnsubscribe = null;
    }
};