// =============================================================================
// ORDER BLOCKS (OB) — SOLO NO MITIGADOS (INVALIDACIÓN POR MECHA)
// =============================================================================

window.obActivo = false;
window.obPrimitiveInstance = null;

const OB_CONFIG = {
    impulseFactor: 1.5,       // cuerpo de la vela de impulso >= 1.5x cuerpo promedio
    minBodyPct: 0.45,         // cuerpo mínimo de la vela OB respecto a su rango
    lookback: 200,            // últimas N velas a analizar
    maxOBs: 2,                // máximo de OB por dirección
    extendToLast: true,       // extender hasta la última vela si sigue activo
    colores: {
        alcista: { bg: 'rgba(34, 197, 94, 0.14)',  border: '#22c55e', text: '#22c55e' },
        bajista: { bg: 'rgba(239, 68, 68, 0.14)',  border: '#ef4444', text: '#ef4444' }
    }
};

// --- Primitiva ---
class OrderBlockPrimitive {
    constructor() {
        this._data = [];
        this._chart = null;
        this._series = null;
        this._timeScale = null;
        this._requestUpdate = null;
    }
    attached(param) {
        this._chart = param.chart;
        this._series = param.series;
        this._timeScale = param.chart.timeScale();
        this._requestUpdate = param.requestUpdate;
    }
    detached() {
        this._chart = null;
        this._series = null;
        this._timeScale = null;
    }
    updateData(data) {
        this._data = data;
        if (this._requestUpdate) this._requestUpdate();
    }
    paneViews() {
        return [new OrderBlockPaneView(this._data, this._series, this._timeScale)];
    }
}

class OrderBlockPaneView {
    constructor(data, series, timeScale) {
        this._data = data;
        this._series = series;
        this._timeScale = timeScale;
    }
    renderer() {
        return new OrderBlockRenderer(this._data, this._series, this._timeScale);
    }
    zOrder() {
        return 'bottom';
    }
}

class OrderBlockRenderer {
    constructor(data, series, timeScale) {
        this._data = data;
        this._series = series;
        this._timeScale = timeScale;
    }
    draw(target) {
        target.useBitmapCoordinateSpace(scope => {
            const ctx = scope.context;
            const series = this._series;
            const timeScale = this._timeScale;

            if (!this._data || this._data.length === 0) return;

            this._data.forEach(item => {
                if (item.mitigado) return;
                if (!item.timeStart || !item.timeEnd) return;

                const xStart = timeScale.timeToCoordinate(item.timeStart);
                const xEnd = timeScale.timeToCoordinate(item.timeEnd);
                if (xStart === null || xEnd === null) return;

                const ySup = series.priceToCoordinate(item.precioSup);
                const yInf = series.priceToCoordinate(item.precioInf);
                if (ySup === null || yInf === null) return;

                const hRatio = scope.horizontalPixelRatio;
                const vRatio = scope.verticalPixelRatio;

                const bXStart = xStart * hRatio;
                const bXEnd = xEnd * hRatio;
                const ancho = bXEnd - bXStart;
                if (ancho <= 0) return;

                const top = Math.min(ySup, yInf) * vRatio;
                const bottom = Math.max(ySup, yInf) * vRatio;
                const alto = bottom - top;
                if (alto <= 0) return;

                const estilo = item.esAlcista ? OB_CONFIG.colores.alcista : OB_CONFIG.colores.bajista;

                // Fondo
                ctx.fillStyle = estilo.bg;
                ctx.fillRect(bXStart, top, ancho, alto);

                // Borde
                ctx.strokeStyle = estilo.border;
                ctx.lineWidth = 1.5 * hRatio;
                ctx.setLineDash([]);
                ctx.strokeRect(bXStart, top, ancho, alto);

                // Línea guía en precio de origen
                const yOrigen = series.priceToCoordinate(item.precioOrigen);
                if (yOrigen !== null) {
                    const by = yOrigen * vRatio;
                    ctx.beginPath();
                    ctx.setLineDash([2 * hRatio, 2 * hRatio]);
                    ctx.moveTo(bXStart, by);
                    ctx.lineTo(bXEnd, by);
                    ctx.strokeStyle = estilo.border;
                    ctx.lineWidth = 1 * hRatio;
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                // Texto centrado
                const texto = item.label;
                if (texto) {
                    ctx.font = `bold ${9 * vRatio}px "Courier New", monospace`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';

                    const centroX = bXStart + ancho / 2;
                    const centroY = top + alto / 2;

                    const medidas = ctx.measureText(texto);
                    const padX = 4 * hRatio;
                    const padY = 3 * vRatio;
                    const anchoTexto = medidas.width + padX * 2;
                    const altoTexto = 9 * vRatio + padY * 2;

                    ctx.fillStyle = 'rgba(11, 14, 17, 0.85)';
                    ctx.fillRect(centroX - anchoTexto / 2, centroY - altoTexto / 2, anchoTexto, altoTexto);

                    ctx.strokeStyle = estilo.border;
                    ctx.lineWidth = 1 * hRatio;
                    ctx.strokeRect(centroX - anchoTexto / 2, centroY - altoTexto / 2, anchoTexto, altoTexto);

                    ctx.fillStyle = estilo.text;
                    ctx.fillText(texto, centroX, centroY);
                }
            });
        });
    }
}

// --- Detección estricta ---
function calcularOrderBlocks(velas) {
    const validas = velas.filter(v =>
        v && v.open !== undefined && v.high !== undefined && v.low !== undefined && v.close !== undefined
    );
    if (validas.length < 15) return [];

    const startIdx = Math.max(0, validas.length - OB_CONFIG.lookback);
    const data = validas.slice(startIdx);

    const cuerpo = (v) => Math.abs(v.close - v.open);
    const rango = (v) => Math.max(v.high - v.low, 1e-9);
    const esVerde = (v) => v.close >= v.open;
    const esRoja = (v) => v.close < v.open;

    const avgBody = data.reduce((acc, v) => acc + cuerpo(v), 0) / data.length;

    const resultados = [];
    const ultimaVela = data[data.length - 1];

    for (let i = 1; i < data.length - 1; i++) {
        const vela = data[i];
        const velaPrev = data[i - 1];
        const velaNext = data[i + 1];

        // =========================================
        // OB ALCISTA: vela roja previa + impulso verde que rompe su high
        // =========================================
        if (esRoja(velaPrev) && esVerde(vela) && esVerde(velaNext)) {
            const bodyPct = cuerpo(vela) / rango(vela);
            const esImpulso = cuerpo(vela) >= avgBody * OB_CONFIG.impulseFactor
                && vela.close > velaPrev.high;

            if (esImpulso && bodyPct >= OB_CONFIG.minBodyPct) {
                const obSup = Math.max(velaPrev.open, velaPrev.close);
                const obInf = velaPrev.low;
                const origen = velaPrev.open;

                // 👇 INVALIDACIÓN ESTRICTA POR MECHA:
                // Si CUALQUIER vela posterior toca o rompe el low del OB -> mitigado
                let mitigado = false;
                for (let j = i + 1; j < data.length; j++) {
                    if (data[j].low <= obInf) {
                        mitigado = true;
                        break;
                    }
                }

                if (!mitigado) {
                    resultados.push({
                        tipo: 'OB',
                        esAlcista: true,
                        precioSup: obSup,
                        precioInf: obInf,
                        precioOrigen: origen,
                        timeStart: velaPrev.time,
                        timeEnd: OB_CONFIG.extendToLast ? ultimaVela.time : vela.time,
                        label: 'OB Alcista',
                        mitigado: false
                    });
                }
            }
        }

        // =========================================
        // OB BAJISTA: vela verde previa + impulso rojo que rompe su low
        // =========================================
        if (esVerde(velaPrev) && esRoja(vela) && esRoja(velaNext)) {
            const bodyPct = cuerpo(vela) / rango(vela);
            const esImpulso = cuerpo(vela) >= avgBody * OB_CONFIG.impulseFactor
                && vela.close < velaPrev.low;

            if (esImpulso && bodyPct >= OB_CONFIG.minBodyPct) {
                const obSup = velaPrev.high;
                const obInf = Math.min(velaPrev.open, velaPrev.close);
                const origen = velaPrev.open;

                // 👇 INVALIDACIÓN ESTRICTA POR MECHA:
                // Si CUALQUIER vela posterior toca o rompe el high del OB -> mitigado
                let mitigado = false;
                for (let j = i + 1; j < data.length; j++) {
                    if (data[j].high >= obSup) {
                        mitigado = true;
                        break;
                    }
                }

                if (!mitigado) {
                    resultados.push({
                        tipo: 'OB',
                        esAlcista: false,
                        precioSup: obSup,
                        precioInf: obInf,
                        precioOrigen: origen,
                        timeStart: velaPrev.time,
                        timeEnd: OB_CONFIG.extendToLast ? ultimaVela.time : vela.time,
                        label: 'OB Bajista',
                        mitigado: false
                    });
                }
            }
        }
    }

    // Ordenar por tiempo de inicio descendente (más recientes primero)
    resultados.sort((a, b) => {
        const tA = typeof a.timeStart === 'number' ? a.timeStart * 1000 : new Date(a.timeStart).getTime();
        const tB = typeof b.timeStart === 'number' ? b.timeStart * 1000 : new Date(b.timeStart).getTime();
        return tB - tA;
    });

    // Tomar los más recientes por dirección y luego devolver orden cronológico
    const alcistas = resultados.filter(r => r.esAlcista).slice(0, OB_CONFIG.maxOBs);
    const bajistas = resultados.filter(r => !r.esAlcista).slice(0, OB_CONFIG.maxOBs);

    return [...alcistas, ...bajistas];
}

// --- Toggle ---
window.toggleOrderBlocks = function() {
    if (window.obActivo) {
        window.obActivo = false;
        if (window.obPrimitiveInstance) {
            window.obPrimitiveInstance.updateData([]);
        }
        actualizarBotonOB(false);
        console.log("🧹 Order Blocks desactivados.");
        return;
    }

    const velas = window.seriesData;
    if (!velas || velas.length === 0) {
        console.warn("⚠️ No hay velas cargadas.");
        return;
    }

    const eventos = calcularOrderBlocks(velas);
    if (eventos.length === 0) {
        console.warn("⚠️ No se detectaron Order Blocks activos.");
        return;
    }

    if (!window.obPrimitiveInstance) {
        window.obPrimitiveInstance = new OrderBlockPrimitive();
        window.candlestickSeries.attachPrimitive(window.obPrimitiveInstance);
    }

    window.obActivo = true;
    window.obPrimitiveInstance.updateData(eventos);
    actualizarBotonOB(true);

    console.log(`✅ ${eventos.length} Order Blocks activos dibujados.`);
};

function actualizarBotonOB(activo) {
    const boton = document.querySelector('.dropdown-item[onclick="toggleOrderBlocks()"]');
    if (!boton) return;
    if (activo) {
        boton.classList.add('active');
        boton.style.backgroundColor = '#3b82f6';
    } else {
        boton.classList.remove('active');
        boton.style.backgroundColor = '';
    }
}

window.limpiarOrderBlocks = function() {
    window.obActivo = false;
    if (window.obPrimitiveInstance) window.obPrimitiveInstance.updateData([]);
    actualizarBotonOB(false);
};

// --- Recalcular al actualizar datos ---
const esperarGraficoOB = setInterval(() => {
    if (window.candlestickSeries) {
        clearInterval(esperarGraficoOB);

        const oldSetDataOB = window.candlestickSeries.setData;
        window.candlestickSeries.setData = function(data) {
            oldSetDataOB.call(this, data);

            if (window.obActivo) {
                setTimeout(() => {
                    window.obActivo = false;
                    window.toggleOrderBlocks();
                }, 200);
            }
        };

        console.log("✅ [OrderBlocks] Enganchado al gráfico.");
    }
}, 100);