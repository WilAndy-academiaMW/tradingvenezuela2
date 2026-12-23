




// ============================================================================
// DELTA FLOW BVC — Vista 2 Lados (ASK izquierda | BIS derecha)
// ============================================================================

const BVC_API_BASE = 'https://api.tradingvenezuela.com';
const LIMITE_TOP = 7;

let bvcInterval = null;
let bvcSimboloActual = 'BNC';
let bvcMostrarTodas = false;
let bvcBloquesAsk = [];
let bvcBloquesBis = [];
let bvcUltimoPrecioRef = 0;

// 🔹 Diccionario con nombres CORTOS para que quepan en la fila
const CASAS_BOLSA = {
  "5": "AGRONET VALORES CASA DE BOLSA C.A.",
  "6": "MERCANTIL MERINVEST, CASA DE BOLSA, C.A.",
  "10": "CAJA CARACAS CASA DE BOLSA, C.A.",
  "17": "FIVENCA CASA DE BOLSA, C.A.",
  "20": "PER CAPITAL CASA DE BOLSA, C.A.",
  "32": "MERCOSUR",
  "33": "CASA 33",
  "40": "SOLFIN CASA DE BOLSA, C.A.",
  "49": "INTERBONO CASA DE BOLSA, C.A.",
  "52": "CASA 52",
  "58": "RATIO CASA DE BOLSA, C.A.",
  "64": "RENDIVALORES CASA DE BOLSA. C.A.",
  "71": "KOI INVEST CASA DE BOLSA, C.A.",
  "72": "CASA 72",
  "76": "GRUPO ITALCAPITAL CASA DE BOLSA, C.A.",
  "77": "BNCI CASA DE BOLSA, C.A.",
  "83": "INVERCAPITAL CASA DE BOLSA, S.A."
};

function normalizarSimboloBVC(sym) {
  return String(sym || '').trim().toUpperCase().replace(/^\/+|\/+$/g, '');
}

function fmtPrecioVE(v) {
  if (!Number.isFinite(v) || v <= 0) return '0,00';
  return new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v);
}

function fmtQtyVE(v) {
  return new Intl.NumberFormat('es-VE', { maximumFractionDigits: 0 }).format(Math.round(v || 0));
}

function fmtMontoBs(v) {
  if (!Number.isFinite(v) || v <= 0) return 'Bs 0,00';
  if (v >= 1_000_000) {
    return `Bs ${(v / 1_000_000).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`;
  }
  return `Bs ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
}

// 🔹 Limpia nombres largos y resume:
// - Si el campo trae más de 2 corredores (separados por /) -> "Varias entidades"
// - Si trae 1 o 2, traduce y recorta el sufijo "CASA DE BOLSA..."
function limpiarNombreCorredor(raw) {
  let s = String(raw || '').trim();
  if (!s) return '-';
  // Si viene con código numérico exacto en el diccionario
  if (CASAS_BOLSA[s]) return CASAS_BOLSA[s];
  // Quitar sufijos largos comunes
  s = s.replace(/\s+CASA DE BOLSA.*$/i, '')
       .replace(/\s*,?\s*S\.?A\.?.*$/i, '')
       .replace(/\s*,?\s*C\.?A\.?.*$/i, '')
       .trim();
  // Buscar coincidencia parcial en el diccionario
  for (const [k, v] of Object.entries(CASAS_BOLSA)) {
    if (s.toUpperCase().includes(k)) return v;
  }
  return s;
}

function resumirCorredores(str) {
  if (!str) return '-';
  // A veces el backend ya mandó los códigos con "/" (ej. "32/40"), otras veces nombres completos
  const partes = String(str)
    .split('/')
    .map(c => c.trim())
    .filter(Boolean);

  if (partes.length === 0) return '-';
  if (partes.length > 2) return 'Varias entidades';

  return partes.map(limpiarNombreCorredor).join(' / ');
}

function renderListaBloques(containerId, bloques, tipo) {
  const cont = document.getElementById(containerId);
  if (!cont) return;

  cont.innerHTML = '';
  cont.style.width = '100%';
  cont.style.boxSizing = 'border-box';
  cont.style.overflow = 'hidden';

  if (!bloques.length) {
    cont.innerHTML = `<div style="color:#475569;text-align:center;padding:14px;font-size:11px;">Sin bloques</div>`;
    return;
  }

  const esAsk = tipo === 'ask';
  const maxVol = Math.max(...bloques.map(b => b.volumen), 1);

  for (const b of bloques) {
    const pct = Math.max(4, Math.min(100, (b.volumen / maxVol) * 100));
    const montoTotal = b.precio * b.volumen;

    const row = document.createElement('div');
    row.style.cssText = `
      position: relative;
      width: 100%;
      box-sizing: border-box;
      border-radius: 5px;
      overflow: hidden;
      background: rgba(17, 24, 39, 0.55);
      padding: 6px 8px;
    `;

    const bar = document.createElement('div');
    bar.style.cssText = `
      position: absolute;
      top: 0; bottom: 0;
      ${esAsk ? 'left: 0;' : 'right: 0;'}
      width: ${pct.toFixed(1)}%;
      background: ${esAsk ? 'rgba(198, 40, 40, 0.30)' : 'rgba(0, 176, 107, 0.30)'};
      border-${esAsk ? 'left' : 'right'}: 2px solid ${esAsk ? '#ff5252' : '#00e676'};
      pointer-events: none;
    `;

    const content = document.createElement('div');
    content.style.cssText = `
      position: relative;
      z-index: 2;
      width: 100%;
      box-sizing: border-box;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      overflow: hidden;
    `;

    const compTxt = resumirCorredores(b.corredor_comprador);
    const vendTxt = resumirCorredores(b.corredor_vendedor);
    const textoEntidades = `C: ${compTxt} | V: ${vendTxt}`;

    // Columna izquierda (precio + volumen/monto)
    const leftDiv = document.createElement('div');
    leftDiv.style.cssText = `
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 1px;
      white-space: nowrap;
      font-size: 11px;
    `;
    leftDiv.innerHTML = `
      <span style="color:#ffd700;font-weight:bold;">Bs ${fmtPrecioVE(b.precio)}</span>
      <span style="color:${esAsk ? '#ff5252' : '#00e676'};font-size:10px;font-weight:bold;">
        Vol: ${fmtQtyVE(b.volumen)} · ${fmtMontoBs(montoTotal)}
      </span>
    `;

    // Columna derecha (entidades + hora) — con min-width:0 para que flexbox la encoja
    const rightDiv = document.createElement('div');
    rightDiv.style.cssText = `
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
      align-items: ${esAsk ? 'flex-end' : 'flex-start'};
      text-align: ${esAsk ? 'right' : 'left'};
      overflow: hidden;
    `;

    const entidadesSpan = document.createElement('span');
    entidadesSpan.style.cssText = `
      display: block;
      width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #94a3b8;
      font-size: 10px;
    `;
    entidadesSpan.textContent = textoEntidades;
    entidadesSpan.title = `C: ${b.corredor_comprador} | V: ${b.corredor_vendedor}`;

    const horaSpan = document.createElement('span');
    horaSpan.style.cssText = `
      display: block;
      width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #64748b;
      font-size: 10px;
    `;
    horaSpan.textContent = b.hora_inicio || '--:--:--';

    rightDiv.appendChild(entidadesSpan);
    rightDiv.appendChild(horaSpan);

    content.appendChild(leftDiv);
    content.appendChild(rightDiv);

    row.appendChild(bar);
    row.appendChild(content);
    cont.appendChild(row);
  }
}

function renderizarTodo() {
  const askVisibles = bvcMostrarTodas ? bvcBloquesAsk : bvcBloquesAsk.slice(0, LIMITE_TOP);
  const bisVisibles = bvcMostrarTodas ? bvcBloquesBis : bvcBloquesBis.slice(0, LIMITE_TOP);

  renderListaBloques('bvc-lista-ask', askVisibles, 'ask');
  renderListaBloques('bvc-lista-bis', bisVisibles, 'bis');

  const btn = document.getElementById('btn-toggle-bvc-limite');
  if (btn) {
    const hayMas = bvcBloquesAsk.length > LIMITE_TOP || bvcBloquesBis.length > LIMITE_TOP;
    btn.style.display = hayMas ? 'inline-block' : 'none';
    btn.textContent = bvcMostrarTodas ? `Ver top ${LIMITE_TOP} / lado` : 'Ver todas';
  }

  actualizarDominancia(bvcBloquesBis, bvcBloquesAsk);
}

function actualizarDominancia(bloquesBis, bloquesAsk) {
  const volBis = bloquesBis.reduce((s, b) => s + b.volumen, 0);
  const volAsk = bloquesAsk.reduce((s, b) => s + b.volumen, 0);
  const total = volBis + volAsk;

  const pctBis = total > 0 ? (volBis / total) * 100 : 50;
  const pctAsk = total > 0 ? (volAsk / total) * 100 : 50;

  const bar = document.getElementById('bvc-dom-bar');
  const pctTxt = document.getElementById('bvc-dom-pct-txt');

  if (bar) bar.style.width = `${pctBis.toFixed(2)}%`;
  if (pctTxt) pctTxt.textContent = `${pctBis.toFixed(1)}% / ${pctAsk.toFixed(1)}%`;
}

function actualizarHeader(simbolo, ops, ultimoBloque) {
  const header = document.getElementById('titulo-delta-bvc');
  if (header) {
    header.textContent = `⚡ DELTA FLOW BVC · ${simbolo}` + (ops.length ? `  |  ${ops.length} bloques` : '');
  }
  const elRef = document.getElementById('bvc-ref-precio');
  const elHora = document.getElementById('bvc-hora-ref');
  const elFecha = document.getElementById('bvc-fecha-ref');

  if (ultimoBloque) {
    if (elRef) elRef.textContent = `Bs ${fmtPrecioVE(ultimoBloque.precio)}`;
    if (elHora) elHora.textContent = ultimoBloque.hora_inicio || '';
    if (elFecha) elFecha.textContent = `📅 ${ultimoBloque.fecha || '----/--/--'}`;
  }
}

async function cargarDeltaCuadrantesBVC(simbolo) {
  const sym = normalizarSimboloBVC(simbolo) || bvcSimboloActual;
  bvcSimboloActual = sym;

  try {
    const r = await fetch(`${BVC_API_BASE}/api/delta-3d/${encodeURIComponent(sym)}?_=${Date.now()}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();

    const opsRaw = Array.isArray(data.operaciones) ? data.operaciones : [];

    const bloques = opsRaw
      .map(op => ({
        precio: Number(op.precio) || 0,
        volumen: Number(op.volumen) || 0,
        corredor_comprador: String(op.corredor_comprador || '').trim(),
        corredor_vendedor: String(op.corredor_vendedor || '').trim(),
        tendencia: String(op.tendencia || '').trim().toLowerCase(),
        hora_inicio: String(op.hora_inicio || '--:--:--').trim(),
        hora_fin: String(op.hora_fin || '--:--:--').trim(),
        fecha: String(op.fecha || '').trim(),
        rank_dia: Number(op.rank_dia) || 0,
        operaciones: String(op.operaciones || '').trim(),
        plazo: String(op.plazo || '').trim()
      }))
      .filter(b => b.precio > 0 && b.volumen > 0);

    if (bloques.length === 0) {
      bvcBloquesAsk = [];
      bvcBloquesBis = [];
      actualizarHeader(sym, [], null);
      renderizarTodo();
      return;
    }

    const ultimo = bloques[bloques.length - 1];
    actualizarHeader(sym, opsRaw, ultimo);

    bvcBloquesAsk = bloques
      .filter(b => b.tendencia === 'ask' || b.tendencia === 'open')
      .sort((a, b) => b.volumen - a.volumen);

    bvcBloquesBis = bloques
      .filter(b => b.tendencia === 'bis')
      .sort((a, b) => b.volumen - a.volumen);

    bvcUltimoPrecioRef = ultimo.precio;
    renderizarTodo();

  } catch (err) {
    console.error('❌ [Delta BVC]:', err);
    bvcBloquesAsk = [];
    bvcBloquesBis = [];
    renderizarTodo();
  }
}

function detectarSimboloInicialBVC() {
  const activo = document.querySelector('.asset-btn.active') || document.querySelector('.asset-btn');
  const dataSym = activo ? (activo.dataset.symbol || activo.getAttribute('data-symbol')) : '';
  const selectSym = document.querySelector('#selector-simbolo, [name="simbolo"]')?.value || '';
  const hashSym = decodeURIComponent((window.location.hash || '').replace(/^#/, ''));
  return normalizarSimboloBVC(dataSym || selectSym || hashSym || 'BNC');
}

window.cargarDeltaCuadrantesBVC = cargarDeltaCuadrantesBVC;
window.cargarDeltaBVC = cargarDeltaCuadrantesBVC;
window.actualizarDeltaFlowBVC = cargarDeltaCuadrantesBVC;
window.setSimboloDeltaBVC = (sym) => cargarDeltaCuadrantesBVC(sym);

document.addEventListener('DOMContentLoaded', () => {
  const btnToggle = document.getElementById('btn-toggle-bvc-limite');
  if (btnToggle) {
    btnToggle.addEventListener('click', () => {
      bvcMostrarTodas = !bvcMostrarTodas;
      renderizarTodo();
    });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.asset-btn[data-symbol]');
    if (!btn) return;
    const sym = normalizarSimboloBVC(btn.dataset.symbol || btn.getAttribute('data-symbol'));
    if (sym) cargarDeltaCuadrantesBVC(sym);
  });

  window.addEventListener('hashchange', () => {
    const sym = normalizarSimboloBVC((window.location.hash || '').replace(/^#/, ''));
    if (sym) cargarDeltaCuadrantesBVC(sym);
  });

  const inicial = detectarSimboloInicialBVC() || 'BNC';
  cargarDeltaCuadrantesBVC(inicial);

  if (bvcInterval) clearInterval(bvcInterval);
  bvcInterval = setInterval(() => cargarDeltaCuadrantesBVC(bvcSimboloActual), 15000);
});