// ============================================================================
// DELTA FLOW BVC — Layout Espejo BID (Izq) | Precios Centro | ASK (Der)
// ============================================================================

const BVC_API_BASE = 'https://api.tradingvenezuela.com';
let bvcInterval = null;
let bvcSimboloActual = 'BNC';

console.log("🟢 [delta.js] archivo cargado");

function fmtPrecioVE(v) {
    if (!Number.isFinite(v) || v <= 0) return '0,00';
    return new Intl.NumberFormat('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4
    }).format(v);
}

function fmtMontoCortoVE(v) {
    if (!Number.isFinite(v) || v === 0) return '0';
    const abs = Math.abs(v);
    if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2).replace('.', ',')}B`;
    if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace('.', ',')}M`;
    if (abs >= 1_000) return `${(v / 1_000).toFixed(1).replace('.', ',')}k`;
    return Math.round(v).toString();
}

function fmtQtyVE(v) {
    return new Intl.NumberFormat('es-VE', { maximumFractionDigits: 0 }).format(Math.round(v || 0));
}

function actualizarDominanciaBVC(montoBid, montoAsk, qtyBid, qtyAsk) {
    const total = montoBid + montoAsk;
    const pctBid = total > 0 ? (montoBid / total) * 100 : 50;
    const pctAsk = total > 0 ? (montoAsk / total) * 100 : 50;

    const barBid = document.getElementById('bvc-dom-bid-bar');
    const barAsk = document.getElementById('bvc-dom-ask-bar');
    const txtBid = document.getElementById('bvc-dom-bid-txt');
    const txtAsk = document.getElementById('bvc-dom-ask-txt');
    const txtDelta = document.getElementById('bvc-delta-neto-txt');
    const txtSent = document.getElementById('bvc-sentimiento-txt');

    if (barBid) barBid.style.width = `${pctBid.toFixed(2)}%`;
    if (barAsk) barAsk.style.width = `${pctAsk.toFixed(2)}%`;
    if (txtBid) txtBid.textContent = `BID ${pctBid.toFixed(1)}% (${fmtMontoCortoVE(montoBid)})`;
    if (txtAsk) txtAsk.textContent = `ASK ${pctAsk.toFixed(1)}% (${fmtMontoCortoVE(montoAsk)})`;

    const deltaQty = qtyBid - qtyAsk;
    if (txtDelta) {
        const signo = deltaQty > 0 ? '+' : '';
        txtDelta.textContent = `DELTA TÍTULOS: ${signo}${fmtQtyVE(deltaQty)}`;
        txtDelta.style.color = deltaQty > 0 ? '#00ff88' : (deltaQty < 0 ? '#ff6b6b' : '#ffaa00');
    }

    if (txtSent) {
        if (pctBid >= 58) {
            txtSent.textContent = 'DOMINIO COMPRADOR (BID)';
            txtSent.style.color = '#00ff88';
        } else if (pctAsk >= 58) {
            txtSent.textContent = 'DOMINIO VENDEDOR (ASK)';
            txtSent.style.color = '#ff6b6b';
        } else {
            txtSent.textContent = 'MERCADO EQUILIBRADO';
            txtSent.style.color = '#ffaa00';
        }
    }
}

function renderEstadoBVC(msg) {
    console.warn(`⚠️ [delta.js] renderEstadoBVC: ${msg}`);
    const lista = document.getElementById('bvc-bid-ask-lista');
    if (lista) {
        lista.innerHTML = `<div style="color:#94a3b8;text-align:center;padding:24px;font-size:12px;">${msg}</div>`;
    }
    actualizarDominanciaBVC(0, 0, 0, 0);
}

async function cargarDeltaBVC(simbolo) {
    console.log(`⚡ [delta.js] cargarDeltaBVC("${simbolo}") — bvcSimboloActual antes = "${bvcSimboloActual}"`);
    if (simbolo) bvcSimboloActual = String(simbolo).trim().toUpperCase();
    console.log(`⚡ [delta.js] cargarDeltaBVC — bvcSimboloActual después = "${bvcSimboloActual}"`);

    const titulo = document.getElementById('titulo-delta-bvc');
    console.log(`⚡ [delta.js] #titulo-delta-bvc existe? ${!!titulo}`);
    if (titulo) titulo.textContent = `⚡ DELTA FLOW BVC · ${bvcSimboloActual} · BID / ASK`;

    try {
        const [rDelta, rSim] = await Promise.allSettled([
            fetch(`${BVC_API_BASE}/api/delta-3d/${encodeURIComponent(bvcSimboloActual)}?_=${Date.now()}`).then(r => {
                console.log(`⚡ [delta.js] delta-3d HTTP ${r.status} para ${bvcSimboloActual}`);
                return r.ok ? r.json() : null;
            }),
            fetch(`${BVC_API_BASE}/api/simbolo/${encodeURIComponent(bvcSimboloActual)}?_=${Date.now()}`).then(r => {
                console.log(`⚡ [delta.js] simbolo HTTP ${r.status} para ${bvcSimboloActual}`);
                return r.ok ? r.json() : null;
            })
        ]);

        const dataDelta = rDelta.status === 'fulfilled' ? rDelta.value : null;
        const dataSim = rSim.status === 'fulfilled' ? rSim.value : null;

        console.log(`⚡ [delta.js] dataDelta =`, dataDelta);
        console.log(`⚡ [delta.js] dataSim =`, dataSim);

        const ops = Array.isArray(dataDelta?.operaciones) ? dataDelta.operaciones : [];
        console.log(`⚡ [delta.js] operaciones recibidas: ${ops.length}`);

        if (ops.length === 0) {
            renderEstadoBVC(`Sin operaciones 3D para ${bvcSimboloActual}`);
            return;
        }

        const precioUlt = Number(dataSim?.precios_ohlc?.precio_ult) || Number(ops[0].precio) || 0;
        const elPrecio = document.getElementById('precio-actual-bvc');
        if (elPrecio && precioUlt > 0) elPrecio.textContent = `Bs ${fmtPrecioVE(precioUlt)}`;

        const cron = [...ops].sort((a, b) => {
            const ka = `${a.fecha || ''} ${a.hora || ''} ${String(a.numero_operacion || '').padStart(14, '0')}`;
            const kb = `${b.fecha || ''} ${b.hora || ''} ${String(b.numero_operacion || '').padStart(14, '0')}`;
            return ka.localeCompare(kb);
        });

        let ref = precioUlt > 0 ? precioUlt : Number(cron[0].precio) || 0;
        const bids = [];
        const asks = [];

        let montoBidTotal = 0;
        let montoAskTotal = 0;
        let qtyBidTotal = 0;
        let qtyAskTotal = 0;

        for (const op of cron) {
            const precio = Number(op.precio) || 0;
            const qty = Number(op.titulos_negociados) || 0;
            const monto = Number(op.monto_bs) || (precio * qty);
            if (precio <= 0 || qty <= 0) continue;

            const fila = {
                precio,
                qty,
                monto,
                hora: String(op.hora || '--:--:--').slice(0, 8),
                fecha: String(op.fecha || ''),
                numOp: String(op.numero_operacion || '')
            };

            if (precio < ref) {
                bids.push(fila);
                montoBidTotal += monto;
                qtyBidTotal += qty;
            } else if (precio > ref) {
                asks.push(fila);
                montoAskTotal += monto;
                qtyAskTotal += qty;
            } else {
                if (montoBidTotal <= montoAskTotal) {
                    bids.push(fila);
                    montoBidTotal += monto;
                    qtyBidTotal += qty;
                } else {
                    asks.push(fila);
                    montoAskTotal += monto;
                    qtyAskTotal += qty;
                }
            }

            if (Math.abs(precio - ref) / Math.max(ref, 1) <= 0.15) {
                ref = precio;
            }
        }

        bids.sort((a, b) => b.monto - a.monto);
        asks.sort((a, b) => b.monto - a.monto);

        console.log(`⚡ [delta.js] bids=${bids.length} asks=${asks.length}`);

        const maxFilas = Math.max(bids.length, asks.length);
        const maxMontoBid = Math.max(...bids.map(x => x.monto), 1);
        const maxMontoAsk = Math.max(...asks.map(x => x.monto), 1);

        actualizarDominanciaBVC(montoBidTotal, montoAskTotal, qtyBidTotal, qtyAskTotal);

        const lista = document.getElementById('bvc-bid-ask-lista');
        console.log(`⚡ [delta.js] #bvc-bid-ask-lista existe? ${!!lista}`);
        if (!lista) {
            console.error("❌ [delta.js] No existe #bvc-bid-ask-lista en el DOM");
            return;
        }
        lista.innerHTML = '';

        for (let i = 0; i < maxFilas; i++) {
            const b = bids[i] || null;
            const a = asks[i] || null;

            const pctBid = b ? Math.min(100, (b.monto / maxMontoBid) * 100) : 0;
            const pctAsk = a ? Math.min(100, (a.monto / maxMontoAsk) * 100) : 0;

            const row = document.createElement('div');
            row.style.cssText = `
                display: grid;
                grid-template-columns: 1fr 180px 1fr;
                gap: 10px;
                align-items: center;
                padding: 6px 8px;
                border-radius: 6px;
                background: rgba(15, 23, 42, 0.85);
                border: 1px solid rgba(255,255,255,0.05);
                font-size: 11px;
            `;

            const colBid = b ? `
                <div style="display: grid; grid-template-columns: 68px 66px 76px 1fr; gap: 6px; align-items: center;">
                    <span style="color:#94a3b8;">${b.hora}</span>
                    <span style="color:#e2e8f0;text-align:right;">${fmtQtyVE(b.qty)}</span>
                    <span style="color:#eab308;text-align:right;font-weight:bold;">${fmtMontoCortoVE(b.monto)}</span>
                    <div style="height:10px;background:rgba(0,255,136,0.12);border-radius:4px;overflow:hidden;display:flex;justify-content:flex-end;">
                        <div style="width:${pctBid.toFixed(1)}%;height:100%;background:#00ff88;"></div>
                    </div>
                </div>
            ` : `<div style="color:#334155;text-align:center;">—</div>`;

            const colCentro = `
                <div style="display: grid; grid-template-columns: 1fr 1fr; text-align: center; font-weight: bold; border-left: 1px solid rgba(255,255,255,0.14); border-right: 1px solid rgba(255,255,255,0.14); padding: 2px 0;">
                    <span style="color:${b ? '#00ff88' : '#475569'};">${b ? fmtPrecioVE(b.precio) : '—'}</span>
                    <span style="color:${a ? '#ff6b6b' : '#475569'};">${a ? fmtPrecioVE(a.precio) : '—'}</span>
                </div>
            `;

            const colAsk = a ? `
                <div style="display: grid; grid-template-columns: 1fr 76px 66px 68px; gap: 6px; align-items: center;">
                    <div style="height:10px;background:rgba(255,107,107,0.12);border-radius:4px;overflow:hidden;">
                        <div style="width:${pctAsk.toFixed(1)}%;height:100%;background:#ff6b6b;"></div>
                    </div>
                    <span style="color:#eab308;font-weight:bold;">${fmtMontoCortoVE(a.monto)}</span>
                    <span style="color:#e2e8f0;">${fmtQtyVE(a.qty)}</span>
                    <span style="color:#94a3b8;text-align:right;">${a.hora}</span>
                </div>
            ` : `<div style="color:#334155;text-align:center;">—</div>`;

            row.innerHTML = colBid + colCentro + colAsk;
            lista.appendChild(row);
        }
        console.log(`✅ [delta.js] Render completo para ${bvcSimboloActual} (${maxFilas} filas)`);
    } catch (err) {
        console.error('❌ [delta.js] Error en cargarDeltaBVC:', err);
        renderEstadoBVC(`Error cargando ${bvcSimboloActual}`);
    }
}

window.cargarDeltaBVC = cargarDeltaBVC;
console.log("🟢 [delta.js] window.cargarDeltaBVC exportada:", typeof window.cargarDeltaBVC);

document.addEventListener('DOMContentLoaded', () => {
    console.log("🟢 [delta.js] DOMContentLoaded — buscando botón activo");
    const activo = document.querySelector('.asset-btn.active') || document.querySelector('.asset-btn');
    const sym = activo ? (activo.dataset.symbol || activo.getAttribute('data-symbol')) : 'BNC';
    console.log(`🟢 [delta.js] botón activo inicial: ${!!activo}, symbol = "${sym}"`);
    cargarDeltaBVC(sym || 'BNC');

    if (bvcInterval) clearInterval(bvcInterval);
    bvcInterval = setInterval(() => {
        console.log(`⏱️ [delta.js] tick intervalo — refrescando "${bvcSimboloActual}"`);
        cargarDeltaBVC(bvcSimboloActual);
    }, 15000);
    console.log("🟢 [delta.js] intervalo de 15s configurado");
});