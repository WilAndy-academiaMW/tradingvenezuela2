// =============================================================================
// INDICADOR: VPVR (SOLO 1H)
// =============================================================================

window.vpvrActivo = window.vpvrActivo || false;
window.vpvrLines = window.vpvrLines || [];
window.vpvrInterval = window.vpvrInterval || null;

function esTemporalidad1HVPVR() {
    return String(window.temporalidadActual || '').toUpperCase() === '1H';
}

function mostrarAlertaVPVRSolo1H() {
    const mensaje = 'Este indicador VPVR solo está disponible en la temporalidad 1H.';
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensaje, 'warning');
    } else {
        alert(mensaje);
    }
}

window.toggleVPVR = function() {
    if (window.vpvrActivo) {
        window.vpvrActivo = false;
        window.limpiarVPVR();
        console.log('❌ VPVR desactivado');
        return;
    }

    if (!esTemporalidad1HVPVR()) {
        mostrarAlertaVPVRSolo1H();
        return;
    }

    if (!Array.isArray(window.seriesData) || window.seriesData.length === 0) {
        console.warn('⚠️ No hay datos de velas 1H cargados para calcular el VPVR.');
        return;
    }

    window.vpvrActivo = true;
    dibujarVPVR(window.seriesData);
    console.log('✅ VPVR 1H activado');
};

function calcularVPVR(datos, numFranjas = 50) {
    const validDatos = datos.filter(d => d && d.close !== undefined && Number.isFinite(Number(d.close)));
    if (validDatos.length === 0) return null;

    const precios = validDatos.map(d => Number(d.close));
    const min = Math.min(...precios);
    const max = Math.max(...precios);
    const rango = max - min;

    if (rango === 0) return null;

    const histograma = new Array(numFranjas).fill(0);
    const usaVolumen = validDatos.some(d => Number(d.volume) > 0);

    validDatos.forEach(d => {
        const close = Number(d.close);
        const rawIdx = Math.floor(((close - min) / rango) * (numFranjas - 1));
        const indice = Math.max(0, Math.min(numFranjas - 1, rawIdx));
        const valorAInsertar = usaVolumen ? Number(d.volume) : 1;
        histograma[indice] += valorAInsertar;
    });

    const maxVol = Math.max(...histograma);
    return { histograma, min, max, rango, maxVol, numFranjas };
}

function dibujarVPVR(datos) {
    window.limpiarVPVR();

    if (!esTemporalidad1HVPVR()) {
        window.vpvrActivo = false;
        return;
    }

    let layer = document.getElementById('drawing-layer');
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'drawing-layer';
        layer.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; overflow: hidden; z-index: 50;';
        const chartContainer = document.querySelector('.chart-container') || document.getElementById('chart') || document.body;
        chartContainer.appendChild(layer);
    }

    const vpvrData = calcularVPVR(datos);
    if (!vpvrData || vpvrData.maxVol === 0) return;

    const container = document.createElement('div');
    container.id = 'vpvr-container';
    container.style.cssText = 'position: absolute; left: 0; top: 0; height: 100%; width: 180px; pointer-events: none; z-index: 90;';

    const tamanoFranja = vpvrData.rango / vpvrData.numFranjas;

    vpvrData.histograma.forEach((vol, i) => {
        if (vol === 0) return;

        const div = document.createElement('div');
        const anchoRelativo = (vol / vpvrData.maxVol) * 100;

        const esPOC = (vol === vpvrData.maxVol);
        const colorBg = esPOC ? 'rgba(255, 193, 7, 0.6)' : 'rgba(33, 150, 243, 0.3)';
        const colorBorder = esPOC ? '#FFC107' : 'rgba(33, 150, 243, 0.8)';

        div.style.cssText = `
            position: absolute;
            left: 0;
            width: ${anchoRelativo}%;
            background: ${colorBg};
            border-top: 1px solid rgba(0,0,0,0.3);
            border-right: 2px solid ${colorBorder};
            transition: top 0.1s, height 0.1s;
        `;

        container.appendChild(div);

        const precioCentro = vpvrData.min + (i * tamanoFranja) + (tamanoFranja / 2);

        const update = () => {
            if (!window.candlestickSeries || typeof window.candlestickSeries.priceToCoordinate !== 'function') return;

            const yTop = window.candlestickSeries.priceToCoordinate(precioCentro + tamanoFranja / 2);
            const yBottom = window.candlestickSeries.priceToCoordinate(precioCentro - tamanoFranja / 2);

            if (yTop !== null && yBottom !== null) {
                div.style.top = Math.min(yTop, yBottom) + 'px';
                div.style.height = Math.abs(yBottom - yTop) + 'px';
                div.style.display = 'block';
            } else {
                div.style.display = 'none';
            }
        };

        update();
        window.vpvrLines.push({ update });
    });

    layer.appendChild(container);

    if (!window.vpvrInterval) {
        window.vpvrInterval = setInterval(() => {
            if (!window.vpvrActivo) {
                window.limpiarVPVR();
                return;
            }
            if (!esTemporalidad1HVPVR()) {
                window.limpiarVPVR();
                return;
            }
            window.vpvrLines.forEach(l => l.update());
        }, 50);
    }
}

window.refrescarVPVRPanel = function() {
    if (!window.vpvrActivo) return;
    if (!esTemporalidad1HVPVR()) {
        window.limpiarVPVR();
        return;
    }
    if (Array.isArray(window.seriesData) && window.seriesData.length > 0) {
        dibujarVPVR(window.seriesData);
    }
};

window.limpiarVPVR = function() {
    const container = document.getElementById('vpvr-container');
    if (container) container.remove();
    window.vpvrLines = [];
    if (window.vpvrInterval) {
        clearInterval(window.vpvrInterval);
        window.vpvrInterval = null;
    }
};

const esperarGraficoVPVR = setInterval(() => {
    if (window.candlestickSeries && typeof window.candlestickSeries.setData === 'function' && !window.__vpvrHooked) {
        window.__vpvrHooked = true;
        clearInterval(esperarGraficoVPVR);

        const oldSetDataVPVR = window.candlestickSeries.setData;
        window.candlestickSeries.setData = function(data) {
            const res = oldSetDataVPVR.call(this, data);
            if (window.vpvrActivo) {
                setTimeout(() => {
                    window.refrescarVPVRPanel();
                }, 150);
            }
            return res;
        };
    }
}, 100);