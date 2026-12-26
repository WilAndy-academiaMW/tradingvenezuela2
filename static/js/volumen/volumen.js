// =============================================================================
// INDICADOR: VOLUMEN EN VENTANA PROPIA (SOLO 1H + PICOS CONTROLADOS)
// =============================================================================

window.volumenSeries = window.volumenSeries || null;
window.volumenActivo = window.volumenActivo || false;

const ESCALA_VOLUMEN_ID = 'volumen_panel';

function esTemporalidad1H() {
    return String(window.temporalidadActual || '').toUpperCase() === '1H';
}

function mostrarAlertaSolo1H() {
    const mensaje = 'Este indicador de volumen solo está disponible en la temporalidad 1H.';
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensaje, 'warning');
    } else {
        alert(mensaje);
    }
}

function configurarEscalasPanelVolumen(activo) {
    if (!window.chart) return;

    window.chart.priceScale('right').applyOptions({
        scaleMargins: activo
            ? { top: 0.04, bottom: 0.40 }
            : { top: 0.08, bottom: 0.08 }
    });

    window.chart.priceScale(ESCALA_VOLUMEN_ID).applyOptions({
        scaleMargins: {
            top: 0.60,
            bottom: 0.16
        },
        mode: 0,
        borderVisible: true,
        entireTextOnly: false
    });
}

function calcularVolumenPanel(datos) {
    if (!Array.isArray(datos) || datos.length === 0) return [];

    const bases = datos.map(vela => {
        if (!vela || vela.close === undefined || vela.open === undefined) return 0;
        const open = Number(vela.open);
        const close = Number(vela.close);
        let vol = Number(vela.volume);
        if (!Number.isFinite(vol) || vol <= 0) {
            vol = (Math.abs(close - open) * 10) + 1;
        }
        return vol;
    }).filter(v => v > 0);

    if (bases.length === 0) return [];

    const promedio = bases.reduce((acc, v) => acc + v, 0) / bases.length;
    const topeSuave = promedio * 3.2;

    const volData = [];

    for (let i = 0; i < datos.length; i++) {
        const vela = datos[i];
        if (!vela || vela.close === undefined || vela.open === undefined || vela.time === undefined) {
            continue;
        }

        const open = Number(vela.open);
        const close = Number(vela.close);
        const esAlcista = close >= open;

        let volBruto = Number(vela.volume);
        if (!Number.isFinite(volBruto) || volBruto <= 0) {
            volBruto = (Math.abs(close - open) * 10) + 1;
        }

        const volLimitado = Math.min(volBruto, topeSuave);
        const volEscala = Math.pow(volLimitado, 0.72);
        const esPicoFuerte = volBruto >= promedio * 1.8;

        volData.push({
            time: vela.time,
            value: volEscala,
            color: esAlcista
                ? (esPicoFuerte ? '#00e676' : 'rgba(38, 166, 154, 0.65)')
                : (esPicoFuerte ? '#ff5252' : 'rgba(239, 83, 80, 0.65)')
        });
    }

    return volData;
}

function destruirSerieVolumen() {
    if (window.volumenSeries && window.chart) {
        try {
            window.chart.removeSeries(window.volumenSeries);
        } catch (_) {}
        window.volumenSeries = null;
    }
    configurarEscalasPanelVolumen(false);
}

window.refrescarVolumenPanel = function() {
    if (!window.volumenActivo) return;

    if (!esTemporalidad1H()) {
        destruirSerieVolumen();
        return;
    }

    if (!Array.isArray(window.seriesData) || window.seriesData.length === 0) return;

    if (!window.volumenSeries) {
        window.volumenSeries = window.chart.addHistogramSeries({
            priceFormat: { type: 'volume' },
            priceScaleId: ESCALA_VOLUMEN_ID,
            lastValueVisible: false,
            priceLineVisible: false
        });
    }

    configurarEscalasPanelVolumen(true);
    window.volumenSeries.setData(calcularVolumenPanel(window.seriesData));
};

window.toggleVolumen = function() {
    if (!window.chart) {
        console.warn("⚠️ window.chart no está disponible.");
        return;
    }

    if (window.volumenSeries || window.volumenActivo) {
        destruirSerieVolumen();
        window.volumenActivo = false;
        console.log("❌ Volumen eliminado");
        return;
    }

    if (!esTemporalidad1H()) {
        mostrarAlertaSolo1H();
        return;
    }

    if (!Array.isArray(window.seriesData) || window.seriesData.length === 0) {
        console.warn("⚠️ No hay datos de velas 1H cargadas para Volumen.");
        return;
    }

    window.volumenActivo = true;
    window.refrescarVolumenPanel();
    console.log("✅ Volumen 1H (endpoint /api/grafica) dibujado");
};

const esperarGraficoVolumen = setInterval(() => {
    if (window.candlestickSeries && typeof window.candlestickSeries.setData === 'function' && !window.__volumenHooked) {
        window.__volumenHooked = true;
        clearInterval(esperarGraficoVolumen);

        const oldSetDataVol = window.candlestickSeries.setData;
        window.candlestickSeries.setData = function(data) {
            const res = oldSetDataVol.call(this, data);

            if (window.volumenActivo) {
                setTimeout(() => {
                    window.refrescarVolumenPanel();
                }, 150);
            }
            return res;
        };

        console.log("✅ [Volumen] Enganchado al gráfico.");
    }
}, 100);