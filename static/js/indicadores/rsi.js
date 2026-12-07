// ==========================================
// RSI - ESCALA IZQUIERDA (0-100) + ZONA MEDIA (LWC v4)
// ==========================================
window.rsiActivo = false;
window.rsiSeries = null;
window.rsiMaSeries = null;

function configurarEscalasRSI(activo) {
    if (!window.chart) return;

    if (activo) {
        window.chart.applyOptions({
            rightPriceScale: {
                visible: true,
                borderColor: '#485c7b',
                autoScale: true,
                scaleMargins: { top: 0.08, bottom: 0.25 },
            },
            leftPriceScale: {
                visible: true,
                borderColor: '#485c7b',
                autoScale: true,
                scaleMargins: { top: 0.45, bottom: 0.15 },
            },
        });
    } else {
        window.chart.applyOptions({
            rightPriceScale: {
                visible: true,
                borderColor: '#485c7b',
                autoScale: true,
                scaleMargins: { top: 0.1, bottom: 0.1 },
            },
            leftPriceScale: {
                visible: false,
            },
        });
    }
}

const rangoCeroCien = () => ({
    priceRange: { minValue: 0, maxValue: 100 },
});

window.toggleRSI = function(periodo = 14, periodoMA = 14) {
    if (window.rsiActivo) {
        window.desactivarRSI();
        return;
    }

    if (!Array.isArray(window.seriesData) || window.seriesData.length === 0) {
        console.warn('⚠️ No hay datos para calcular el RSI');
        return;
    }

    const { rsi, ma } = calcularRSI(window.seriesData, periodo, periodoMA);

    if (!rsi.length) {
        console.warn('⚠️ No hay suficientes datos para el RSI');
        return;
    }

    // Limpiar instancia previa si existía
    window.desactivarRSI();

    // Activar escalas: precio a la derecha, RSI (0-100) a la izquierda
    configurarEscalasRSI(true);

    // Serie principal del RSI
    window.rsiSeries = window.chart.addLineSeries({
        color: '#a855f7',
        lineWidth: 2,
        priceScaleId: 'left',
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
        autoscaleInfoProvider: rangoCeroCien,
    });

    // Media móvil del RSI
    window.rsiMaSeries = window.chart.addLineSeries({
        color: '#ffd700',
        lineWidth: 1,
        priceScaleId: 'left',
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: rangoCeroCien,
    });

    // Niveles 70 / 50 / 30
    window.rsiSeries.createPriceLine({
        price: 70,
        color: '#f80d09',
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: '70',
    });

    window.rsiSeries.createPriceLine({
        price: 50,
        color: 'rgba(255, 255, 255, 0.25)',
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: false,
        title: '50',
    });

    window.rsiSeries.createPriceLine({
        price: 30,
        color: '#15ff00',
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: '30',
    });

    try {
        window.rsiSeries.setData(rsi);
        if (ma.length > 0) {
            window.rsiMaSeries.setData(ma);
        }
    } catch (err) {
        console.error('❌ Error al asignar datos al RSI:', err);
        window.desactivarRSI();
        return;
    }

    window.rsiActivo = true;
    console.log('✅ RSI activado con escala izquierda 0-100 en zona media.');
};

function calcularRSI(data, periodo = 14, periodoMA = 14) {
    const p = Math.max(1, parseInt(periodo, 10) || 14);
    const pMA = Math.max(1, parseInt(periodoMA, 10) || 14);

    const mapa = new Map();
    for (const d of data) {
        if (!d || d.time === undefined || d.time === null) continue;
        const close = Number(d.close);
        if (!Number.isFinite(close) || close <= 0) continue;
        mapa.set(d.time, { time: d.time, close });
    }

    const validData = Array.from(mapa.values()).sort((a, b) => {
        const t1 = typeof a.time === 'string'
            ? new Date(a.time + 'T00:00:00Z').getTime()
            : Number(a.time) * 1000;
        const t2 = typeof b.time === 'string'
            ? new Date(b.time + 'T00:00:00Z').getTime()
            : Number(b.time) * 1000;
        return t1 - t2;
    });

    if (validData.length <= p) return { rsi: [], ma: [] };

    const rsi = [];
    let avgGain = 0;
    let avgLoss = 0;

    for (let i = 1; i <= p; i++) {
        const diff = validData[i].close - validData[i - 1].close;
        if (diff > 0) avgGain += diff;
        else if (diff < 0) avgLoss += Math.abs(diff);
    }
    avgGain /= p;
    avgLoss /= p;

    const calcVal = (g, l) => {
        if (!Number.isFinite(g) || !Number.isFinite(l)) return 50;
        if (l === 0 && g === 0) return 50;
        if (l === 0) return 100;
        const rs = g / l;
        const val = 100 - (100 / (1 + rs));
        return Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 50;
    };

    rsi.push({ time: validData[p].time, value: calcVal(avgGain, avgLoss) });

    for (let i = p + 1; i < validData.length; i++) {
        const diff = validData[i].close - validData[i - 1].close;
        const gain = diff > 0 ? diff : 0;
        const loss = diff < 0 ? Math.abs(diff) : 0;

        avgGain = (avgGain * (p - 1) + gain) / p;
        avgLoss = (avgLoss * (p - 1) + loss) / p;

        rsi.push({ time: validData[i].time, value: calcVal(avgGain, avgLoss) });
    }

    const ma = [];
    if (rsi.length >= pMA) {
        let suma = 0;
        for (let i = 0; i < rsi.length; i++) {
            suma += rsi[i].value;
            if (i >= pMA) {
                suma -= rsi[i - pMA].value;
            }
            if (i >= pMA - 1) {
                const promedio = suma / pMA;
                if (Number.isFinite(promedio)) {
                    ma.push({ time: rsi[i].time, value: promedio });
                }
            }
        }
    }

    return { rsi, ma };
}

window.desactivarRSI = function() {
    if (window.rsiSeries && window.chart) {
        try { window.chart.removeSeries(window.rsiSeries); } catch (_) {}
        window.rsiSeries = null;
    }
    if (window.rsiMaSeries && window.chart) {
        try { window.chart.removeSeries(window.rsiMaSeries); } catch (_) {}
        window.rsiMaSeries = null;
    }

    window.rsiActivo = false;
    configurarEscalasRSI(false);
    console.log('🧹 RSI removido del gráfico.');
};