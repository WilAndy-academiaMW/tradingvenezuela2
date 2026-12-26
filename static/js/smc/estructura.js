// =============================================================================
// BOS / CHoCH - ESTRUCTURA RECIENTE (RECTÁNGULOS + TEXTO CENTRADO)
// =============================================================================

window.estructuraActiva = false;
window.estructuraPrimitiveInstance = null;

// --- Primitiva ---
class EstructuraPrimitive {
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
        return [new EstructuraPaneView(this._data, this._series, this._timeScale)];
    }
}

class EstructuraPaneView {
    constructor(data, series, timeScale) {
        this._data = data;
        this._series = series;
        this._timeScale = timeScale;
    }
    renderer() {
        return new EstructuraRenderer(this._data, this._series, this._timeScale);
    }
    zOrder() {
        return 'top';
    }
}

class EstructuraRenderer {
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
                if (!item.timeStart || !item.timeEnd) return;

                const y = series.priceToCoordinate(item.precio);
                if (y === null) return;

                const xStart = timeScale.timeToCoordinate(item.timeStart);
                const xEnd = timeScale.timeToCoordinate(item.timeEnd);

                if (xStart === null || xEnd === null) return;

                const bitmapY = y * scope.verticalPixelRatio;
                const bXStart = xStart * scope.horizontalPixelRatio;
                const bXEnd = xEnd * scope.horizontalPixelRatio;
                const ancho = bXEnd - bXStart;

                if (ancho <= 0) return;

                // 👇 ALTURA DEL RECTÁNGULO (zona de liquidez) 👇
                // Calculamos una altura visual proporcional (píxeles) para que parezca una caja
                const altoBox = 18 * scope.verticalPixelRatio;
                const boxTop = bitmapY - (altoBox / 2);

                // Convertir color HEX a RGBA para el fondo semitransparente
                const hexToRgba = (hex, alpha) => {
                    const clean = hex.replace('#', '');
                    const r = parseInt(clean.substring(0, 2), 16);
                    const g = parseInt(clean.substring(2, 4), 16);
                    const b = parseInt(clean.substring(4, 6), 16);
                    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
                };

                const bgColor = hexToRgba(item.color, 0.16);
                const borderColor = item.color;

                // 1. Dibujar el FONDO del rectángulo
                ctx.fillStyle = bgColor;
                ctx.fillRect(bXStart, boxTop, ancho, altoBox);

                // 2. Dibujar el BORDE del rectángulo (segmentado si es Futuro_CHoCH)
                ctx.beginPath();
                if (item.tipo === 'Futuro_CHoCH') {
                    ctx.setLineDash([6 * scope.horizontalPixelRatio, 4 * scope.horizontalPixelRatio]);
                } else {
                    ctx.setLineDash([]);
                }
                ctx.strokeStyle = borderColor;
                ctx.lineWidth = 1.5 * scope.horizontalPixelRatio;
                ctx.strokeRect(bXStart, boxTop, ancho, altoBox);
                ctx.setLineDash([]);

                // 3. Dibujar el TEXTO CENTRADO en el medio del rectángulo
                const texto = item.label;
                if (texto) {
                    ctx.font = `bold ${9 * scope.verticalPixelRatio}px "Courier New", monospace`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';

                    const centroX = bXStart + (ancho / 2);
                    const centroY = bitmapY;

                    // Pequeño fondo detrás del texto para que sea legible sobre las velas
                    const medidas = ctx.measureText(texto);
                    const paddingX = 4 * scope.horizontalPixelRatio;
                    const paddingY = 3 * scope.verticalPixelRatio;
                    const anchoTexto = medidas.width + (paddingX * 2);
                    const altoTexto = (9 * scope.verticalPixelRatio) + (paddingY * 2);

                    ctx.fillStyle = 'rgba(11, 14, 17, 0.85)';
                    ctx.fillRect(
                        centroX - (anchoTexto / 2),
                        centroY - (altoTexto / 2),
                        anchoTexto,
                        altoTexto
                    );

                    // Borde sutil del texto
                    ctx.strokeStyle = borderColor;
                    ctx.lineWidth = 1 * scope.horizontalPixelRatio;
                    ctx.strokeRect(
                        centroX - (anchoTexto / 2),
                        centroY - (altoTexto / 2),
                        anchoTexto,
                        altoTexto
                    );

                    // Texto
                    ctx.fillStyle = borderColor;
                    ctx.fillText(texto, centroX, centroY);
                }
            });
        });
    }
}

// --- FUNCIÓN DE DETECCIÓN (IGUAL QUE ANTES) ---
function calcularEstructuraReciente(velas) {
    const velasReales = velas.filter(v => v && v.high !== undefined && v.low !== undefined);
    if (velasReales.length < 10) return [];

    const swingLength = 3;
    let swingHighs = [];
    let swingLows = [];
    let tendencia = 0;
    let ultimoSwingHigh = null;
    let ultimoSwingLow = null;
    
    let eventos = [];

    for (let i = swingLength; i < velasReales.length - swingLength; i++) {
        const vela = velasReales[i];
        const ventana = velasReales.slice(i - swingLength, i + swingLength + 1);

        const esHigh = ventana.every(v => v.high <= vela.high);
        if (esHigh) {
            ultimoSwingHigh = { precio: vela.high, time: vela.time, indice: i };
        }

        const esLow = ventana.every(v => v.low >= vela.low);
        if (esLow) {
            ultimoSwingLow = { precio: vela.low, time: vela.time, indice: i };
        }

        if (ultimoSwingHigh && vela.close > ultimoSwingHigh.precio) {
            if (tendencia === -1) {
                eventos.push({ tipo: 'CHoCH', precio: ultimoSwingHigh.precio, timeStart: ultimoSwingHigh.time, timeEnd: vela.time });
            } else {
                eventos.push({ tipo: 'BOS', precio: ultimoSwingHigh.precio, timeStart: ultimoSwingHigh.time, timeEnd: vela.time });
            }
            tendencia = 1;
            ultimoSwingHigh = null;
        }

        if (ultimoSwingLow && vela.close < ultimoSwingLow.precio) {
            if (tendencia === 1) {
                eventos.push({ tipo: 'CHoCH', precio: ultimoSwingLow.precio, timeStart: ultimoSwingLow.time, timeEnd: vela.time });
            } else {
                eventos.push({ tipo: 'BOS', precio: ultimoSwingLow.precio, timeStart: ultimoSwingLow.time, timeEnd: vela.time });
            }
            tendencia = -1;
            ultimoSwingLow = null;
        }
    }

    const ultimosCHoCH = eventos.filter(e => e.tipo === 'CHoCH').slice(-2);
    const ultimosBOS = eventos.filter(e => e.tipo === 'BOS').slice(-2);
    const ultimaVela = velasReales[velasReales.length - 1];

    let resultado = [];

    // CHoCH (Naranja el último, Rojo el penúltimo)
    ultimosCHoCH.forEach((e, idx) => {
        let color = idx === 0 ? '#ef4444' : '#f97316';
        let label = idx === 0 ? 'CHoCH Ant' : 'CHoCH';
        resultado.push({ precio: e.precio, color: color, estilo: [], label: label, tipo: 'CHoCH', timeStart: e.timeStart, timeEnd: e.timeEnd });
    });

    // BOS (Azul el último, Verde el penúltimo)
    ultimosBOS.forEach((e, idx) => {
        let color = idx === 0 ? '#22c55e' : '#3b82f6';
        let label = idx === 0 ? 'BOS Ant' : 'BOS';
        resultado.push({ precio: e.precio, color: color, estilo: [], label: label, tipo: 'BOS', timeStart: e.timeStart, timeEnd: e.timeEnd });
    });

    // Futuro CHoCH (Violeta)
    if (tendencia === 1 && ultimoSwingLow) {
        resultado.push({
            precio: ultimoSwingLow.precio,
            color: '#a855f7',
            estilo: [6, 4],
            label: 'Futuro CHoCH',
            tipo: 'Futuro_CHoCH',
            timeStart: ultimoSwingLow.time,
            timeEnd: ultimaVela.time
        });
    } else if (tendencia === -1 && ultimoSwingHigh) {
        resultado.push({
            precio: ultimoSwingHigh.precio,
            color: '#a855f7',
            estilo: [6, 4],
            label: 'Futuro CHoCH',
            tipo: 'Futuro_CHoCH',
            timeStart: ultimoSwingHigh.time,
            timeEnd: ultimaVela.time
        });
    }

    return resultado;
}

// --- FUNCIÓN PRINCIPAL (Toggle) ---
window.toggleEstructura = function() {
    if (window.estructuraActiva) {
        window.estructuraActiva = false;
        if (window.estructuraPrimitiveInstance) {
            window.estructuraPrimitiveInstance.updateData([]);
        }
        actualizarBotonEstructura(false);
        console.log("🧹 Estructura desactivada.");
        return;
    }

    const velas = window.seriesData;
    if (!velas || velas.length === 0) return;

    const eventos = calcularEstructuraReciente(velas);

    if (eventos.length === 0) {
        console.warn("⚠️ No se detectaron estructuras recientes.");
        return;
    }

    if (!window.estructuraPrimitiveInstance) {
        window.estructuraPrimitiveInstance = new EstructuraPrimitive();
        window.candlestickSeries.attachPrimitive(window.estructuraPrimitiveInstance);
    }

    window.estructuraActiva = true;
    window.estructuraPrimitiveInstance.updateData(eventos);
    actualizarBotonEstructura(true);
    
    console.log(`✅ ${eventos.length} niveles de estructura dibujados.`);
};

// Función para actualizar el botón visualmente
function actualizarBotonEstructura(activo) {
    const boton = document.querySelector('.dropdown-item[onclick="toggleEstructura()"]');
    if (!boton) return;

    if (activo) {
        boton.classList.add('active');
        boton.style.backgroundColor = '#3b82f6'; 
    } else {
        boton.classList.remove('active');
        boton.style.backgroundColor = '';
    }
}

// --- Escuchar cambios ---
const esperarGraficoEstructura = setInterval(() => {
    if (window.candlestickSeries) {
        clearInterval(esperarGraficoEstructura);

        const oldSetDataEstructura = window.candlestickSeries.setData;
        window.candlestickSeries.setData = function(data) {
            oldSetDataEstructura.call(this, data);
            
            if (window.estructuraActiva) {
                setTimeout(() => {
                    window.estructuraActiva = false;
                    window.toggleEstructura();
                }, 200);
            }
        };
        
        console.log("✅ [Estructura] Enganchado al gráfico.");
    }
}, 100);

window.toggleEstructura = window.toggleEstructura;