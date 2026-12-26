// ==========================================
// 1. VARIABLES GLOBALES UNIFICADAS
// ==========================================
window.monedaActual = 'ABC.A';
window.temporalidadActual = '1M';
window.candlestickSeries = null;
window.chart = null;
window.seriesData = [];
window.mainData = [];
window.lineasFibo = [];
window.snLines = [];
window.rectLines = [];
window.trendLines = [];
window.reglasGuardadas = [];
window.panelCVDActivo = window.panelCVDActivo || false;

// Variables para el Scroll Infinito
window.velasCargadas = 0;
window.cargandoVelas = false;
window.maxVelasPorBloque = 500;

// 👇 NUEVAS: Tipo de gráfico
window.tipoGraficoActual = window.tipoGraficoActual || 'candles';
window.lineSeriesChart = null;
window.barSeriesChart = null;

const chartElement = document.getElementById('chart');

// ==========================================
// 2. MENÚS DESPLEGABLES (NAV)
// ==========================================
document.querySelectorAll('.dropdown-content').forEach(menu => {
    menu.style.display = 'none';
});

document.addEventListener('click', function(event) {
    const trigger = event.target.closest('.dropdown-trigger');

    if (trigger) {
        const parent = trigger.closest('.dropdown');
        const menu = parent.querySelector('.dropdown-content');

        document.querySelectorAll('.dropdown-content').forEach(m => {
            if (m !== menu) m.style.display = 'none';
        });

        if (menu.style.display === 'block') {
            menu.style.display = 'none';
        } else {
            menu.style.display = 'block';
        }
    } else {
        document.querySelectorAll('.dropdown-content').forEach(m => {
            m.style.display = 'none';
        });
    }
});

// ==========================================
// 3. INICIALIZACIÓN DEL GRÁFICO
// ==========================================
window.chart = LightweightCharts.createChart(chartElement, {
    width: chartElement.clientWidth,
    height: chartElement.clientHeight,
    layout: {
        background: { color: '#0b0e11' },
        textColor: '#d1d4dc',
        fontSize: 12,
    },
    grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.05)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.05)' }
    },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },

    timeScale: {
        visible: true,
        timeVisible: true,
        borderColor: '#485c7b',
        barSpacing: 10,
        rightOffset: 150,
        minBarSpacing: 0.1,
        fixLeftEdge: false,
        fixRightEdge: false,
        shiftVisibleRangeOnNewBar: true,
    },

    rightPriceScale: {
        borderColor: '#485c7b',
        visible: true,
        autoScale: true,
        mode: LightweightCharts.PriceScaleMode.Normal,
        scaleMargins: {
            top: 0.1,
            bottom: 0.1,
        },
    },
    handleScroll: true,
    handleScale: true,
});

// Auto-resizer
const resizeObserver = new ResizeObserver(entries => {
    if (entries.length === 0 || !entries[0].contentRect) return;
    const { width, height } = entries[0].contentRect;
    window.chart.applyOptions({ width: width, height: height });

    requestAnimationFrame(() => {
        window.trendLines?.forEach(l => l?.actualizar?.());
        window.horizontalLines?.forEach(l => l?.actualizar?.());
        window.rectangles?.forEach(r => r?.actualizar?.());
        window.riesgosGuardados?.forEach(r => r?.actualizar?.());
    });
});
resizeObserver.observe(chartElement);

// ==========================================
// 4. CONFIGURACIÓN DE LA SERIE DE VELAS
// ==========================================
window.candlestickSeries = window.chart.addCandlestickSeries({
    upColor: '#26a69a',
    downColor: '#ef5350',
    borderVisible: false,
    wickUpColor: '#26a69a',
    wickDownColor: '#ef5350',
    priceScaleId: 'right',
});
window.lineSeries = window.candlestickSeries;

// ==========================================
// 4.1 FUNCIÓN AUXILIAR: Asegurar serie del tipo activo
// ==========================================
function asegurarSerieTipo(tipo) {
    if (tipo === 'line' && !window.lineSeriesChart) {
        window.lineSeriesChart = window.chart.addLineSeries({
            color: '#3b82f6',
            lineWidth: 2,
            priceScaleId: 'right',
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 4,
            lastValueVisible: true,
            priceLineVisible: true,
            visible: false,
        });
    }
    if (tipo === 'bars' && !window.barSeriesChart) {
        window.barSeriesChart = window.chart.addBarSeries({
            upColor: '#26a69a',
            downColor: '#ef5350',
            thinBars: false,
            priceScaleId: 'right',
            visible: false,
        });
    }
}

// ==========================================
// 4.1b PUNTOS WHITESPACE FUTUROS
// ==========================================
function aSegundosUTC(t) {
    if (typeof t === 'number') return t;
    const s = String(t).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return Math.floor(new Date(s + 'T00:00:00Z').getTime() / 1000);
    }
    const iso = s.includes('T') ? s : s.replace(' ', 'T') + 'Z';
    return Math.floor(new Date(iso).getTime() / 1000);
}

function crearWhitespaceFuturo(velas, tf, cantidad = 120) {
    if (!velas || !velas.length) return [];

    const ultimo = velas[velas.length - 1];
    const penultimo = velas.length > 1 ? velas[velas.length - 2] : null;

    const pasoPorTF = {
        '1m': 60, '5m': 300, '15m': 900, '30m': 1800,
        '1H': 3600, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800, '1M': 2592000
    };

    const tUlt = aSegundosUTC(ultimo.time);
    const pasoCalculado = penultimo ? (tUlt - aSegundosUTC(penultimo.time)) : 0;
    const paso = pasoCalculado > 0 ? pasoCalculado : (pasoPorTF[tf] || 86400);

    const esFechaString = typeof ultimo.time === 'string';
    const futuros = [];

    for (let i = 1; i <= cantidad; i++) {
        const seg = tUlt + (paso * i);
        futuros.push({
            time: esFechaString ? new Date(seg * 1000).toISOString().split('T')[0] : seg
        });
    }

    return futuros;
}

// ==========================================
// 4.2 FUNCIÓN AUXILIAR: Renderizar datos según tipo
// ==========================================
function renderizarSegunTipo(datos) {
    if (!datos || !datos.length) return;

    asegurarSerieTipo(window.tipoGraficoActual);

    if (window.candlestickSeries) window.candlestickSeries.applyOptions({ visible: false });
    if (window.lineSeriesChart)   window.lineSeriesChart.applyOptions({ visible: false });
    if (window.barSeriesChart)    window.barSeriesChart.applyOptions({ visible: false });

    const futuros = crearWhitespaceFuturo(datos, window.temporalidadActual, 120);

    if (window.tipoGraficoActual === 'candles') {
        window.candlestickSeries.applyOptions({ visible: true });
        window.candlestickSeries.setData([...datos, ...futuros]);
    }
    else if (window.tipoGraficoActual === 'line') {
        window.lineSeriesChart.applyOptions({ visible: true });
        window.lineSeriesChart.setData([
            ...datos.map(v => ({ time: v.time, value: v.close })),
            ...futuros
        ]);
    }
    else if (window.tipoGraficoActual === 'bars') {
        window.barSeriesChart.applyOptions({ visible: true });
        window.barSeriesChart.setData([
            ...datos.map(v => ({
                time: v.time,
                open: v.open,
                high: v.high,
                low: v.low,
                close: v.close,
            })),
            ...futuros
        ]);
    }

    if (window.chart) {
        window.chart.priceScale('right').applyOptions({ autoScale: true });
    }
}

// ==========================================
// 4.3 FUNCIÓN: Cambiar tipo de gráfico
// ==========================================
function cambiarTipoGrafico(tipo, elemento) {
    if (window.tipoGraficoActual === tipo) return;
    window.tipoGraficoActual = tipo;

    const label = document.getElementById('chart-type-label');
    if (label) {
        label.innerText = tipo === 'candles' ? 'VELAS' : (tipo === 'line' ? 'LÍNEAS' : 'BARRAS');
    }

    document.querySelectorAll('.chart-type-item').forEach(el => el.classList.remove('active'));
    if (elemento) elemento.classList.add('active');

    renderizarSegunTipo(window.seriesData);

    requestAnimationFrame(() => {
        window.trendLines?.forEach(l => l?.actualizar?.());
        window.horizontalLines?.forEach(l => l?.actualizar?.());
        window.rectangles?.forEach(r => r?.actualizar?.());
        window.riesgosGuardados?.forEach(r => r?.actualizar?.());
    });

    console.log(`📊 Tipo de gráfico cambiado a: ${tipo}`);
}
window.cambiarTipoGrafico = cambiarTipoGrafico;

// ==========================================
// FUNCIÓN AUXILIAR PARA FORMATEAR DATOS (BLINDADA)
// ==========================================
function parsearTimestampVela(ts, esIntradia) {
    if (!ts) return null;
    if (typeof ts === 'number') return ts;

    const s = String(ts).trim();
    if (!esIntradia && /^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return s;
    }

    const iso = s.includes('T') ? s : s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z');
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) {
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return null;
        return Math.floor(d.getTime() / 1000);
    }
    return Math.floor(ms / 1000);
}

function formatearDatos(filas, tf) {
    const esIntradia = String(tf).toUpperCase() === '1H' || !['1d', '1w', '1M'].includes(tf);

    const leer = (row, ...nombres) => {
        for (const n of nombres) {
            if (row[n] !== undefined && row[n] !== null && row[n] !== '') {
                const val = parseFloat(row[n]);
                return isNaN(val) ? null : val;
            }
        }
        return null;
    };

    const formattedData = filas.map(row => {
        const tsRaw = row.timestamp ?? row.Fecha;
        const finalTime = parsearTimestampVela(tsRaw, esIntradia);
        if (!finalTime) return null;

        const open = leer(row, 'apertura', 'Apert.', 'Apertura');
        const high = leer(row, 'maximo', 'Max.', 'Max');
        const low = leer(row, 'minimo', 'Min.', 'Min');
        const close = leer(row, 'cierre', 'Cierre', 'precio');
        const volume = leer(row, 'volumen', 'VOLUMEN');

        if (open === null || high === null || low === null || close === null) return null;
        if (high < low) return null;
        if (close === 0 || open === 0) return null;

        return {
            time:   finalTime,
            open:   open,
            high:   high,
            low:    low,
            close:  close,
            volume: volume !== null ? volume : 0,
        };
    }).filter(item => item !== null);

    formattedData.sort((a, b) => aSegundosUTC(a.time) - aSegundosUTC(b.time));

    const dataUnica = [];
    const fechasVistas = new Set();

    formattedData.forEach(vela => {
        if (!fechasVistas.has(vela.time)) {
            dataUnica.push(vela);
            fechasVistas.add(vela.time);
        }
    });

    return dataUnica;
}

// ==========================================
// 5. CARGA INICIAL DE LA GRÁFICA
// ==========================================
async function cargarGrafica() {
    const tf = window.temporalidadActual;
    const es1H = String(tf).toUpperCase() === '1H';
    const simboloArchivo = window.monedaActual.replace('/', '_').replace('.', '_');
    const esEUR = (window.monedaVisual === 'EUR');
    const divisaEndpoint = esEUR ? 'euro' : 'ves';
    const API_BASE = window.API_BASE || 'https://api.tradingvenezuela.com';

    window.cargandoVelas = true;
    window.seriesData = [];
    window.velasCargadas = 0;

    if (window.candlestickSeries) window.candlestickSeries.setData([]);
    if (window.lineSeriesChart)   window.lineSeriesChart.setData([]);
    if (window.barSeriesChart)    window.barSeriesChart.setData([]);

    try {
        let url;
        if (es1H) {
            const monedaParam = esEUR ? 'eur' : 'ves';
            url = `${API_BASE}/api/grafica/${encodeURIComponent(window.monedaActual)}?moneda=${monedaParam}&_=${Date.now()}`;
            console.log(`⚡ [1H] Cargando velas de 1 hora (${monedaParam.toUpperCase()}) para ${window.monedaActual}...`);
        } else {
            let temporalidadEndpoint;
            if (tf === '1w')       temporalidadEndpoint = '1week';
            else if (tf === '1M')  temporalidadEndpoint = '1month';
            else                   temporalidadEndpoint = '1day';

            const LIMITE_TOTAL = 500;
            url = `${API_BASE}/api/acciones/${temporalidadEndpoint}/${divisaEndpoint}/${simboloArchivo}?limit=${LIMITE_TOTAL}&offset=0`;
            console.log(`⚡ [Streaming] Cargando ${LIMITE_TOTAL} velas de ${window.monedaActual} (${tf})...`);
        }

        const response = await fetch(url);
        const rawText = await response.text();
        const cleanText = rawText
            .replace(/\bNaN\b/g, 'null')
            .replace(/\b-?Infinity\b/g, 'null');
        const data = JSON.parse(cleanText);
        const filas = Array.isArray(data?.velas)
            ? data.velas
            : (Array.isArray(data?.datos) ? data.datos : []);

        if (!filas.length) {
            console.log("📭 Sin datos para mostrar.");
            window.cargandoVelas = false;
            return;
        }

        const velas = formatearDatos(filas, tf);
        window.seriesData = velas;
        window.velasCargadas = velas.length;

        renderizarSegunTipo(velas);

        if (velas.length > 0) {
            const total = velas.length;
            const velasAMostrar = Math.min(100, total);
            window.chart.timeScale().setVisibleLogicalRange({
                from: total - velasAMostrar,
                to: total + 15
            });

            const ultimoDato = velas[velas.length - 1];
            const precioDisplay = document.getElementById('price-display');
            if (precioDisplay) {
                const simboloPrecio = esEUR ? '€' : 'Bs';
                const decimales = esEUR ? 4 : 3;
                precioDisplay.innerText = `${simboloPrecio} ${ultimoDato.close.toFixed(decimales)}`;
                precioDisplay.className = `text-xl font-mono font-bold ${ultimoDato.close >= ultimoDato.open ? 'text-green-400' : 'text-red-400'}`;
            }
        }

        if (window.chart) {
            window.chart.priceScale('right').applyOptions({ autoScale: true });
        }

        console.log(`✅ Carga completada (${tf}). Total: ${window.velasCargadas} velas.`);
        window.cargandoVelas = false;

    } catch (error) {
        console.error("❌ Error en carga:", error);
        window.cargandoVelas = false;
    }
}
window.cargarGrafica = cargarGrafica;

// ==========================================
// 6. SCROLL INFINITO
// ==========================================
window.chart.timeScale().subscribeVisibleLogicalRangeChange(logicalRange => {
    if (String(window.temporalidadActual).toUpperCase() === '1H') return;
    if (window.cargandoVelas || !logicalRange || logicalRange.from > 10) return;

    if (logicalRange.from <= 0) {
        window.cargandoVelas = true;
        console.log("⏳ Llegaste al principio. Cargando 500 velas más antiguas...");

        const tf = window.temporalidadActual;
        const simboloArchivo = window.monedaActual.replace('/', '_').replace('.', '_');
        let temporalidadEndpoint = (tf === '1w') ? '1week' : (tf === '1M') ? '1month' : '1day';
        const divisaEndpoint = (window.monedaVisual === 'EUR') ? 'euro' : 'ves';
        const API_BASE = window.API_BASE || 'https://api.tradingvenezuela.com';

        const url = `${API_BASE}/api/acciones/${temporalidadEndpoint}/${divisaEndpoint}/${simboloArchivo}?limit=${window.maxVelasPorBloque}&offset=${window.velasCargadas}`;

        fetch(url)
            .then(response => response.json())
            .then(data => {
                const filas = data.datos || [];
                if (!filas.length) {
                    console.log("📭 No hay más velas antiguas.");
                    window.cargandoVelas = false;
                    return;
                }

                const nuevasVelas = formatearDatos(filas, tf);
                if (nuevasVelas.length === 0) {
                    window.cargandoVelas = false;
                    return;
                }

                const dataCombinada = [...nuevasVelas, ...window.seriesData];
                const dataUnica = [];
                const fechasVistas = new Set();

                dataCombinada.sort((a, b) => aSegundosUTC(a.time) - aSegundosUTC(b.time));

                dataCombinada.forEach(vela => {
                    if (!fechasVistas.has(vela.time)) {
                        dataUnica.push(vela);
                        fechasVistas.add(vela.time);
                    }
                });

                window.seriesData = dataUnica;
                window.velasCargadas = dataUnica.length;

                renderizarSegunTipo(dataUnica);

                console.log(`✅ Se añadieron velas antiguas. Total: ${dataUnica.length}`);
                window.cargandoVelas = false;
            })
            .catch(err => {
                console.error("❌ Error cargando velas antiguas:", err);
                window.cargandoVelas = false;
            });
    }
});

// ==========================================
// 7. GESTIÓN DE CLICS EN EL GRÁFICO
// ==========================================
function obtenerSerieVisible() {
    if (window.tipoGraficoActual === 'line' && window.lineSeriesChart) {
        return window.lineSeriesChart;
    }
    if (window.tipoGraficoActual === 'bars' && window.barSeriesChart) {
        return window.barSeriesChart;
    }
    return window.candlestickSeries;
}
window.obtenerSerieVisible = obtenerSerieVisible;

function obtenerPrecioDesdeClic(param) {
    if (!param || !param.point) return null;

    const serie = obtenerSerieVisible();
    if (!serie) return null;

    let price = serie.coordinateToPrice(param.point.y);

    if (price === null || isNaN(price) || price <= 0) {
        price = window.candlestickSeries.coordinateToPrice(param.point.y);
    }

    if (price === null || isNaN(price)) {
        console.warn('⚠️ No se pudo obtener precio del clic');
        return null;
    }

    return price;
}

function normalizarTiempoClic(param) {
    if (!param || !param.point) return null;

    const tf = window.temporalidadActual;
    const esIntradia = String(tf).toUpperCase() === '1H' || !['1d', '1w', '1M'].includes(tf);
    let time = param.time;

    if ((time === undefined || time === null) && Array.isArray(window.seriesData) && window.seriesData.length > 1) {
        const logical = window.chart.timeScale().coordinateToLogical(param.point.x);
        const lastIdx = window.seriesData.length - 1;
        const prevIdx = Math.max(0, lastIdx - 1);

        const tLast = aSegundosUTC(window.seriesData[lastIdx].time);
        const tPrev = aSegundosUTC(window.seriesData[prevIdx].time);
        const pasoSeg = Math.max(60, (tLast - tPrev) / Math.max(1, lastIdx - prevIdx));

        if (typeof logical === 'number' && !isNaN(logical)) {
            const deltaBarras = logical - lastIdx;
            const segProyectados = Math.round(tLast + deltaBarras * pasoSeg);
            if (!esIntradia) {
                return new Date(segProyectados * 1000).toISOString().split('T')[0];
            }
            return segProyectados;
        }
    }

    if (time === undefined || time === null) return null;

    if (!esIntradia) {
        if (typeof time !== 'string') {
            time = new Date(time * 1000).toISOString().split('T')[0];
        }
    } else if (typeof time === 'string') {
        time = aSegundosUTC(time);
    }

    return time;
}

window.chart.subscribeClick((param) => {
    if (!param || !param.point) return;

    const price = obtenerPrecioDesdeClic(param);
    const time = normalizarTiempoClic(param);

    if (price === null || time === null) return;

    console.log(`🖱️ Clic en time=${time} price=${price.toFixed(3)}`);

    if (window.modoDibujo === 'LINE') {
        window.puntosPendientes = window.puntosPendientes || [];
        window.puntosPendientes.push({ time, price });

        if (window.puntosPendientes.length === 1) {
            window.lineaTemporal = window.crearLineaDiv(
                window.puntosPendientes[0],
                { time, price },
                true,
                '#FFD700'
            );
        } else if (window.puntosPendientes.length === 2) {
            const p1 = window.puntosPendientes[0];
            const p2 = { time, price };
            const nuevaLinea = window.crearLineaDiv(p1, p2, false, '#FFD700');
            window.trendLines.push(nuevaLinea);

            if (typeof guardarLineaBD === 'function') {
                guardarLineaBD(p1, p2, 'trendline', '#FFD700');
            }
            window.desactivarModoDibujo();
            window.puntosPendientes = [];
        }
        return;
    }

    if (window.modoDibujoRectangulo === true) {
        window.puntosRectangulo = window.puntosRectangulo || [];
        window.puntosRectangulo.push({ time, price });

        if (window.puntosRectangulo.length === 1) {
            window.rectanguloTemporal = window.crearRectanguloDiv(
                window.puntosRectangulo[0],
                { time, price },
                true
            );
        } else if (window.puntosRectangulo.length === 2) {
            const nuevoRect = window.crearRectanguloDiv(
                window.puntosRectangulo[0],
                window.puntosRectangulo[1],
                false
            );
            window.rectangles = window.rectangles || [];
            window.rectangles.push(nuevoRect);
            window.desactivarModoRectangulo();
            window.puntosRectangulo = [];
        }
        return;
    }

    if (window.modoDibujoHorizontal === true) {
        if (price !== null) {
            const nuevaLineaH = window.crearLineaHorizontalDiv(price);
            window.horizontalLines = window.horizontalLines || [];
            window.horizontalLines.push(nuevaLineaH);
            window.desactivarModoHorizontal();
        }
        return;
    }

    if (window.modoDibujoFibo === true) {
        window.puntosFibo = window.puntosFibo || [];
        window.puntosFibo.push({ time, price });

        if (window.puntosFibo.length === 2) {
            if (typeof window.crearFibo === 'function') {
                window.crearFibo(window.puntosFibo[0], window.puntosFibo[1]);
            }
            window.puntosFibo = [];
        }
        return;
    }

    if (window.modoDibujoRegla === true) {
        window.puntosRegla = window.puntosRegla || [];
        window.puntosRegla.push({ time, price });

        if (window.puntosRegla.length === 2) {
            if (typeof window.crearRegla === 'function') {
                window.crearRegla(window.puntosRegla[0], window.puntosRegla[1]);
            }
            window.puntosRegla = [];
        }
        return;
    }

    if (window.modoDibujoElliot === true) {
        window.puntosElliot = window.puntosElliot || [];
        window.puntosElliot.push({ time, price });

        if (typeof window.agregarPuntoElliot === 'function') {
            window.agregarPuntoElliot({ time, price });
        }
        return;
    }
});

// ==========================================
// 8. SINCRONIZACIÓN DE ZOOM Y MOVIMIENTO
// ==========================================
window.renderPending = false;
window.chart.timeScale().subscribeVisibleTimeRangeChange(() => {
    if (window.renderPending) return;
    window.renderPending = true;

    requestAnimationFrame(() => {
        if (window.trendLines && Array.isArray(window.trendLines)) {
            window.trendLines.forEach(linea => {
                if (linea && typeof linea.actualizar === 'function') linea.actualizar();
            });
        }
        window.horizontalLines?.forEach(l => l?.actualizar?.());
        window.rectangles?.forEach(r => r?.actualizar?.());
        if (window.riesgosGuardados && Array.isArray(window.riesgosGuardados)) {
            window.riesgosGuardados.forEach(riesgo => {
                if (riesgo && typeof riesgo.actualizar === 'function') riesgo.actualizar();
            });
        }
        window.renderPending = false;
    });
});

// ==========================================
// 9. CAMBIO DE MONEDA Y TEMPORALIDAD
// ==========================================
function cambiarMoneda(simbolo) {
    window.monedaActual = simbolo;
    actualizarMarcaDeAgua();

    const header = document.getElementById('current-symbol');
    if (header) header.innerText = simbolo;

    document.querySelectorAll('.asset-row').forEach(row => {
        row.classList.remove('active-asset');
        if (row.getAttribute('data-symbol') === simbolo) {
            row.classList.add('active-asset');
        }
    });

    if (typeof limpiarTodo === 'function') limpiarTodo();
    cargarGrafica();
}

function cambiarTF(tf, elementoSeleccionado) {
    window.temporalidadActual = tf;
    document.querySelectorAll('.tf-btn').forEach(btn => btn.classList.remove('active'));
    if (elementoSeleccionado) elementoSeleccionado.classList.add('active');

    limpiarTodo();
    actualizarMarcaDeAgua();

    window.velasCargadas = 0;
    window.seriesData = [];

    cargarGrafica();
}

window.cambiarMoneda = cambiarMoneda;
window.cambiarTF = cambiarTF;

// ==========================================
// 9.1 DRAWING LAYER — DENTRO DE #chart (MISMO ORIGEN)
// ==========================================
function asegurarDrawingLayer() {
    let layer = document.getElementById('drawing-layer');
    if (!layer) {
        const chartEl = document.getElementById('chart');
        if (!chartEl) return null;

        layer = document.createElement('div');
        layer.id = 'drawing-layer';
        Object.assign(layer.style, {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: '50',
            overflow: 'hidden'
        });

        const chartPos = getComputedStyle(chartEl).position;
        if (chartPos === 'static') {
            chartEl.style.position = 'relative';
        }
        chartEl.appendChild(layer);
    }
    return layer;
}

document.addEventListener('DOMContentLoaded', function() {
    asegurarDrawingLayer();
    actualizarMarcaDeAgua();
});

// ==========================================
// 9.2 CONVERSIÓN UNIFICADA PANE → LAYER
// ==========================================
window.getChartLayerOffset = function() {
    const chartEl = document.getElementById('chart');
    const layerEl = document.getElementById('drawing-layer');
    if (!chartEl || !layerEl) return { x: 0, y: 0 };

    const cr = chartEl.getBoundingClientRect();
    const lr = layerEl.getBoundingClientRect();

    return {
        x: cr.left - lr.left,
        y: cr.top  - lr.top
    };
};

window.timeToLayerX = function(time) {
    const x = window.chart.timeScale().timeToCoordinate(time);
    if (x === null || x === undefined) return null;
    return x + window.getChartLayerOffset().x;
};

window.priceToLayerY = function(price) {
    const serie = (typeof obtenerSerieVisible === 'function')
        ? obtenerSerieVisible()
        : window.candlestickSeries;
    if (!serie) return null;

    const y = serie.priceToCoordinate(price);
    if (y === null || y === undefined) return null;
    return y + window.getChartLayerOffset().y;
};

window.timeToCoordinate = function(time) {
    return window.timeToLayerX(time);
};
window.priceToCoordinate = function(price) {
    return window.priceToLayerY(price);
};

// ==========================================
// 9.3 LIMPIAR TODO
// ==========================================
function limpiarTodo() {
    if (window.limpiarFibo) window.limpiarFibo();
    if (typeof window.limpiarLineasTendencia === 'function') {
        window.limpiarLineasTendencia();
    }
    if (typeof window.limpiarRectangulos === 'function') {
        window.limpiarRectangulos();
    }
    if (window.horizontalLines && Array.isArray(window.horizontalLines)) {
        window.horizontalLines.forEach(l => l && l.destruir && l.destruir());
        window.horizontalLines = [];
    }
    if (window.riesgosGuardados && Array.isArray(window.riesgosGuardados)) {
        window.riesgosGuardados.forEach(r => r && r.destruir && r.destruir());
        window.riesgosGuardados = [];
    }
}
window.limpiarTodo = limpiarTodo;

// ==========================================
// 10. MARCA DE AGUA
// ==========================================
function actualizarMarcaDeAgua() {
    const chartContainer = document.querySelector('.chart-container') || document.getElementById('chart');
    if (!chartContainer) return;

    let watermark = document.getElementById('chart-watermark');
    if (!watermark) {
        watermark = document.createElement('div');
        watermark.id = 'chart-watermark';
        Object.assign(watermark.style, {
            position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
            pointerEvents: 'none', zIndex: '5', opacity: '0.07', fontFamily: 'sans-serif',
            userSelect: 'none', textAlign: 'center'
        });
        chartContainer.appendChild(watermark);
    }

    watermark.innerHTML = `
        <h1 style="font-size: 80px; font-weight: bold; color: #ffffff; margin: 0; line-height: 1;">${window.monedaActual}</h1>
        <p style="font-size: 32px; font-weight: 600; color: #ffffff; margin: 10px 0 0 0;">${window.temporalidadActual.toUpperCase()}</p>
    `;
}
window.actualizarMarcaDeAgua = actualizarMarcaDeAgua;

// ==========================================
// 11. ARRANQUE INICIAL
// ==========================================
actualizarMarcaDeAgua();
const headerInicial = document.getElementById('current-symbol');
if (headerInicial) headerInicial.innerText = window.monedaActual;
cargarGrafica();