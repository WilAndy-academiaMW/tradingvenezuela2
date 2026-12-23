// ============================================================================
// PROFUNDIDAD / FLUJO INTRADÍA ESPEJO - BVC (Trading Venezuela)
// ============================================================================

let flujoInterval = null;
let simboloFlujo = 'ABC.A';
const API_BASE_FLUJO = 'https://api.tradingvenezuela.com';
const RESUMEN_URL = `${API_BASE_FLUJO}/api/resumen`;

const NIVELES_COMPACTO_POR_LADO = 8;
const NIVELES_EXPANDIDO_POR_LADO = 15;

let mostrarExpandidoFlujo = false;
let ultimoDatasetFlujo = null;
let ultimoPrecioFlujo = 0;

function formatVolEspejo(valor) {
    const v = Number(valor) || 0;
    if (!Number.isFinite(v) || v === 0) return '0.00';
    return v.toFixed(2);
}

function soloHora(ts) {
    if (!ts) return '--';
    const s = String(ts).trim();
    if (s.includes(' ')) return s.split(/\s+/)[1];
    return s;
}

function normalizarSym(s) {
    return String(s || '').toUpperCase().trim().replace(/[._-]/g, '');
}

async function obtenerPrecioResumenBVC(symbol) {
    const objetivo = normalizarSym(symbol);
    try {
        const res = await fetch(`${RESUMEN_URL}?_=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return 0;

        const data = await res.json();
        const lista = Array.isArray(data)
            ? data
            : (Array.isArray(data?.mercado) ? data.mercado : []);

        const item = lista.find(m => normalizarSym(m?.simbolo) === objetivo);
        const p = Number(item?.precio_ult ?? item?.precio ?? item?.ultimo ?? 0);
        return Number.isFinite(p) && p > 0 ? p : 0;
    } catch (err) {
        console.warn('⚠️ [Precio Resumen BVC]:', err);
        return 0;
    }
}

async function fetchFlujoBVC(symbol, top = 30) {
    const url = `${API_BASE_FLUJO}/api/flujo-intradia/${encodeURIComponent(symbol)}?top=${top}&_=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} -> ${txt}`);
    }
    return res.json();
}

function seleccionarNivelesEspejo(nivelesDesc, precioActual, porLado) {
    if (!precioActual || precioActual <= 0) {
        return nivelesDesc.slice(0, porLado * 2);
    }
    const arriba = nivelesDesc.filter(n => n.precio >= precioActual).slice(-porLado);
    const abajo = nivelesDesc.filter(n => n.precio < precioActual).slice(0, porLado);
    const combinados = [...arriba, ...abajo];
    return combinados.length ? combinados : nivelesDesc.slice(0, porLado * 2);
}

function actualizarDominanciaUI(pctCompra, pctVenta) {
    const fill = document.getElementById('dominance-fill-delta');
    const txt = document.getElementById('dominancia-porcentaje-delta');
    const sent = document.getElementById('market-sentiment-delta');

    const c = Math.max(0, Math.min(100, Number(pctCompra) || 0));
    const v = Math.max(0, Math.min(100, Number(pctVenta) || 0));

    if (fill) {
        if (fill.parentElement) {
            fill.parentElement.style.background = '#7f1d1d';
        }
        fill.style.background = '#16a34a';
        fill.style.borderRadius = c >= 99.5 ? '12px' : '12px 0 0 12px';
        fill.style.width = `${c.toFixed(1)}%`;
    }

    if (txt) {
        txt.textContent = `${c.toFixed(1)}% / ${v.toFixed(1)}%`;
    }

    if (sent) {
        const diff = c - v;
        if (diff >= 8) {
            sent.textContent = 'PRESIÓN COMPRADORA';
            sent.style.color = '#00ff88';
        } else if (diff <= -8) {
            sent.textContent = 'PRESIÓN VENDEDORA';
            sent.style.color = '#ff6b6b';
        } else {
            sent.textContent = 'MERCADO EQUILIBRADO';
            sent.style.color = '#ffaa00';
        }
    }
}

function ocultarCabeceraTablaVieja(contenedorLista) {
    const wrapper = contenedorLista?.parentElement;
    if (!wrapper) return;
    const headerViejo = wrapper.firstElementChild;
    if (headerViejo && headerViejo !== contenedorLista) {
        headerViejo.style.display = 'none';
    }
}

function procesarFlujoEspejo(payload, precioReferencia = 0) {
    const nivelesRaw = Array.isArray(payload?.niveles) ? payload.niveles : [];
    if (!nivelesRaw.length) {
        dibujarFlujoVacio(`Sin niveles registrados para ${simboloFlujo}`);
        return;
    }

    const ordenados = nivelesRaw
        .map(n => ({
            precio: Number(n.precio) || 0,
            compra_vol: Number(n.compra_vol) || 0,
            compra_ts: n.compra_ts || '',
            venta_vol: Number(n.venta_vol) || 0,
            venta_ts: n.venta_ts || '',
        }))
        .filter(n => n.precio > 0)
        .sort((a, b) => b.precio - a.precio);

    const precioActual = precioReferencia > 0
        ? precioReferencia
        : (ordenados[0]?.precio || 0);

    const headerPrecio =
        document.getElementById('precio-actual-delta') || document.getElementById('precio-muros');
    if (headerPrecio && precioActual > 0) {
        headerPrecio.textContent = `💰 Bs ${precioActual.toFixed(2)}`;
    }

    const porLado = mostrarExpandidoFlujo ? NIVELES_EXPANDIDO_POR_LADO : NIVELES_COMPACTO_POR_LADO;
    const listaMostrar = seleccionarNivelesEspejo(ordenados, precioActual, porLado);

    const maxVol = Math.max(
        Number(payload.max_vol) || 0,
        ...listaMostrar.map(n => Math.max(n.compra_vol, n.venta_vol)),
        1
    );

    const sumCompra = listaMostrar.reduce((s, n) => s + n.compra_vol, 0);
    const sumVenta = listaMostrar.reduce((s, n) => s + n.venta_vol, 0);
    const total = sumCompra + sumVenta;

    const pctCompra = total > 0 ? (sumCompra / total) * 100 : Number(payload.pct_compra ?? 50);
    const pctVenta = total > 0 ? (sumVenta / total) * 100 : Number(payload.pct_venta ?? 50);

    actualizarDominanciaUI(pctCompra, pctVenta);

    const listaCont =
        document.getElementById('delta-lista-unificada') ||
        document.getElementById('flujo-intradia-panel');
    if (!listaCont) return;

    ocultarCabeceraTablaVieja(listaCont);

    const rangoTexto = payload.rango_fechas
        ? `${payload.simbolo || simboloFlujo} · ${payload.rango_fechas} (${payload.dias_incluidos || 5}d)`
        : `${payload.simbolo || simboloFlujo} · 5d`;

    const filasHtml = listaMostrar.map(n => {
        const wBuy = Math.min(100, (n.compra_vol / maxVol) * 100);
        const wSell = Math.min(100, (n.venta_vol / maxVol) * 100);
        const pStr = n.precio.toFixed(2);
        const hBuy = soloHora(n.compra_ts);
        const hSell = soloHora(n.venta_ts);

        return `
            <div class="bvc-mirror-row">
                <div class="bvc-side-buy">
                    <span class="bvc-vol-buy">${formatVolEspejo(n.compra_vol)}</span>
                    <span class="bvc-hora">${hBuy}</span>
                    <div class="bvc-track-buy">
                        <div class="bvc-bar-buy" style="width:${wBuy.toFixed(1)}%"></div>
                    </div>
                    <span class="bvc-precio-mid">${pStr}</span>
                </div>
                <div class="bvc-divider"></div>
                <div class="bvc-side-sell">
                    <span class="bvc-precio-mid">${pStr}</span>
                    <div class="bvc-track-sell">
                        <div class="bvc-bar-sell" style="width:${wSell.toFixed(1)}%"></div>
                    </div>
                    <span class="bvc-hora">${hSell}</span>
                    <span class="bvc-vol-sell">${formatVolEspejo(n.venta_vol)}</span>
                </div>
            </div>
        `;
    }).join('');

    listaCont.innerHTML = `
        <div class="bvc-mirror-meta">${rangoTexto}</div>
        <div class="bvc-mirror-list">${filasHtml}</div>
    `;
}

function dibujarFlujoVacio(mensaje = 'Sin datos o cargando...') {
    const listaCont =
        document.getElementById('delta-lista-unificada') ||
        document.getElementById('flujo-intradia-panel');
    if (listaCont) {
        ocultarCabeceraTablaVieja(listaCont);
        listaCont.innerHTML = `<div style="color:#64748b;text-align:center;padding:18px;font-size:12px;">${mensaje}</div>`;
    }
}

async function actualizarFlujoIntradia(symbol) {
    if (symbol) simboloFlujo = String(symbol).toUpperCase().trim();

    let payload = null;
    try {
        payload = await fetchFlujoBVC(simboloFlujo, 30);
    } catch (err) {
        console.warn('⚠️ [Flujo Intradía BVC]:', err);
        dibujarFlujoVacio(`Sin datos de flujo para ${simboloFlujo}`);
        return;
    }

    let precioRef = 0;
    try {
        precioRef = await obtenerPrecioResumenBVC(simboloFlujo);
    } catch (err) {
        console.warn('⚠️ [Precio BVC]:', err);
    }

    ultimoDatasetFlujo = payload;
    ultimoPrecioFlujo = precioRef;
    procesarFlujoEspejo(payload, precioRef);
}

window.actualizarFlujoIntradia = actualizarFlujoIntradia;
window.actualizarLibroProfundidad = actualizarFlujoIntradia;
window.actualizarMuros = actualizarFlujoIntradia;

document.addEventListener('DOMContentLoaded', () => {
    const btnToggle =
        document.getElementById('btn-toggle-muros') || document.getElementById('btn-toggle-flujo');
    if (btnToggle) {
        btnToggle.addEventListener('click', () => {
            mostrarExpandidoFlujo = !mostrarExpandidoFlujo;
            if (ultimoDatasetFlujo) {
                procesarFlujoEspejo(ultimoDatasetFlujo, ultimoPrecioFlujo);
            } else {
                actualizarFlujoIntradia(simboloFlujo);
            }
        });
    }

    const activo = document.querySelector('.asset-btn.active') || document.querySelector('.asset-btn');
    const symInicial = activo
        ? (activo.dataset.symbol || activo.getAttribute('data-symbol'))
        : 'ABC.A';
    simboloFlujo = (symInicial || 'ABC.A').toUpperCase();

    setTimeout(() => actualizarFlujoIntradia(simboloFlujo), 250);
    if (flujoInterval) clearInterval(flujoInterval);
    flujoInterval = setInterval(() => actualizarFlujoIntradia(simboloFlujo), 15000);
});