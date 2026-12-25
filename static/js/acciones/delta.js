// ============================================================================
// DELTA FLOW BVC — Vista 2 Lados (ASK izquierda | BIS derecha)
// ============================================================================

const BVC_API_BASE = 'https://api.tradingvenezuela.com';
const LIMITE_TOP = 7;

let bvcInterval = null;
let bvcSimboloActual = 'BNC';
let bvcMostrarTodas = false;
let bvcSoloUltimoDia = true;

let bvcBloquesAll = [];
let bvcBloquesAsk = [];
let bvcBloquesBis = [];
let bvcUltimoPrecioRef = 0;
let bvcFechaUltimoDia = '';

const CASAS_BOLSA = {
  "2": "VALORES VENCRED CASA DE BOLSA, S.A.",
  "3": "GRUPO BURSATIL VENEZOLANO CASA DE BOLSA, C.A",
  "4":"ACTIVALORES CASA DE BOLSA S.A.",
  "5": "AGRONET",
  "6": "MERCANTIL MERINVEST",
  "7":"PLATINUM CASA DE BOLSA, C.A.",
  "8":"ARAGUANEY CASA DE BOLSA, C.A.",
  "9":"ACCIONA CASA DE BOLSA, S.A.",
  "10":"CAJA CARACAS",
  "11":"FIDUCIA CASA DE BOLSA, C.A",
  "12":"INTERBURSA CASA DE BOLSA, C.A.",
  "14":"FINANCORP VALORES CASA DE BOLSA, C.A.",
  "15":"KAIZEN CASA DE BOLSA C.A.",
  "17":"FIVENCA",
  "20":"PER CAPITAL",
  "24":"INCORP CASA DE BOLSA, C.A.",
  "29":"MULTIPLICAS CASA DE BOLSA, C.A",
  "32": "MERCOSUR CASA DE BOLSA, S.A.",
  "33": "INTERGLOBAL CASA DE BOLSA, C.A.",
  "40": "MAXIMIZA CASA DE BOLSA, C.A.",
  "48": "SOLFIN CASA DE BOLSA, C.A.",
  "49": "INTERBONO CASA DE BOLSA, C.A.",
  "52": "STATERA CASA DE BOLSA, C.A.",
  "58": "RATIO CASA DE BOLSA, C.A.",
  "64": "RENDIVALORES CASA DE BOLSA, C.A.",
  "65": "CUADRA CASA DE BOLSA, S.A.",
  "71": "KOI INVEST",
  "72": "CASA 72",
  "76": "ITALCAPITAL",
  "77": "BNCI",
  "83": "INVERCAPITAL"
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

function obtenerFechaHoyVE() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function timestampBloque(b) {
  const fecha = String(b.fecha || '0000-00-00').trim();
  const horaRaw = String(b.hora_inicio || b.hora_fin || '00:00:00').trim();
  const partesHora = horaRaw.split(':').map(n => String(Number(n) || 0).padStart(2, '0'));
  const horaNorm = [
    partesHora[0] || '00',
    partesHora[1] || '00',
    partesHora[2] || '00'
  ].join(':');

  const dt = Date.parse(`${fecha}T${horaNorm}`);
  if (Number.isFinite(dt)) return dt;

  const soloNum = Number(`${fecha.replace(/\D/g, '')}${horaNorm.replace(/\D/g, '')}`);
  return Number.isFinite(soloNum) ? soloNum : 0;
}

function compararBloquesPorHorarioDesc(a, b) {
  const diffTs = timestampBloque(b) - timestampBloque(a);
  if (diffTs !== 0) return diffTs;
  const diffRank = (Number(b.rank_dia) || 0) - (Number(a.rank_dia) || 0);
  if (diffRank !== 0) return diffRank;
  return (Number(b.volumen) || 0) - (Number(a.volumen) || 0);
}

function formatearFechaHoraBloque(fecha, hora) {
  const f = String(fecha || '').trim();
  const h = String(hora || '--:--:--').trim();
  const hoyVE = obtenerFechaHoyVE();
  const esHoy = Boolean(f) && f === hoyVE;

  if (!f) return { texto: h, esHoy: false, titulo: h };
  return {
    texto: `${f} · ${h}${esHoy ? ' (HOY)' : ''}`,
    esHoy,
    titulo: `Fecha: ${f} | Hora: ${h}`
  };
}

function limpiarNombreCorredor(raw) {
  let s = String(raw || '').trim();
  if (!s) return '-';
  if (CASAS_BOLSA[s]) return CASAS_BOLSA[s];

  s = s
    .replace(/\bCASA DE BOLSA\b.*$/i, '')
    .replace(/\bVALORES\b.*$/i, '')
    .replace(/,?\s*\b(S\.?A\.?|C\.?A\.?)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [k, v] of Object.entries(CASAS_BOLSA)) {
    if (s === k || s.toUpperCase().includes(v)) return v;
  }
  return s || '-';
}

function resumirCorredores(str) {
  if (!str) return '-';
  const partes = String(str)
    .split('/')
    .map(c => c.trim())
    .filter(Boolean);

  if (partes.length === 0) return '-';
  if (partes.length > 2) return 'Varias entidades';

  return partes.map(limpiarNombreCorredor).join(' / ');
}

function asegurarContenedorGrid(cont) {
  const parent = cont.parentElement;
  if (!parent) return;

  parent.style.minWidth = '0';
  parent.style.maxWidth = '100%';
  parent.style.overflow = 'hidden';

  if (parent.classList.contains('quad-section-grid')) {
    parent.style.display = 'grid';
    parent.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    parent.style.gap = '12px';
  }
}

function renderListaBloques(containerId, bloques, tipo, maxVolGlobal) {
  const cont = document.getElementById(containerId);
  if (!cont) return;

  asegurarContenedorGrid(cont);

  cont.innerHTML = '';
  cont.style.width = '100%';
  cont.style.minWidth = '0';
  cont.style.maxWidth = '100%';
  cont.style.boxSizing = 'border-box';
  cont.style.overflow = 'hidden';

  if (!bloques.length) {
    cont.innerHTML = `<div style="color:#475569;text-align:center;padding:10px;font-size:11px;">Sin bloques</div>`;
    return;
  }

  const esAsk = tipo === 'ask';
  const baseMax = Math.max(Number(maxVolGlobal) || 0, 1);

  for (const b of bloques) {
    const pct = Math.max(3, Math.min(100, (b.volumen / baseMax) * 100));
    const montoTotal = b.precio * b.volumen;
    const fh = formatearFechaHoraBloque(b.fecha, b.hora_inicio);

    const row = document.createElement('div');
    row.style.cssText = `
      position: relative;
      width: 100%;
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      border-radius: 5px;
      overflow: hidden;
      background: rgba(17, 24, 39, 0.65);
      border: 1px solid rgba(30, 41, 59, 0.7);
      padding: 6px 8px;
    `;

    const bar = document.createElement('div');
    bar.style.cssText = `
      position: absolute;
      top: 0;
      bottom: 0;
      ${esAsk ? 'left: 0;' : 'right: 0;'}
      width: ${pct.toFixed(1)}%;
      max-width: 100%;
      background: ${esAsk ? 'rgba(198, 40, 40, 0.30)' : 'rgba(0, 176, 107, 0.30)'};
      border-${esAsk ? 'left' : 'right'}: 2px solid ${esAsk ? '#ff5252' : '#00e676'};
      pointer-events: none;
      z-index: 1;
    `;

    const content = document.createElement('div');
    content.style.cssText = `
      position: relative;
      z-index: 2;
      width: 100%;
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      overflow: hidden;
    `;

    const compTxt = resumirCorredores(b.corredor_comprador);
    const vendTxt = resumirCorredores(b.corredor_vendedor);
    const textoEntidades = `C: ${compTxt} | V: ${vendTxt}`;

    const leftDiv = document.createElement('div');
    leftDiv.style.cssText = `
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

    const rightDiv = document.createElement('div');
    rightDiv.style.cssText = `
      min-width: 0;
      max-width: 100%;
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
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #cbd5e1;
      font-size: 10px;
    `;
    entidadesSpan.textContent = textoEntidades;
    entidadesSpan.title = `C: ${b.corredor_comprador} | V: ${b.corredor_vendedor}`;

    const horaSpan = document.createElement('span');
    horaSpan.style.cssText = `
      display: block;
      width: 100%;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: ${fh.esHoy ? '#38bdf8' : '#64748b'};
      font-weight: ${fh.esHoy ? 'bold' : 'normal'};
      font-size: 10px;
    `;
    horaSpan.textContent = fh.texto;
    horaSpan.title = fh.titulo;

    rightDiv.appendChild(entidadesSpan);
    rightDiv.appendChild(horaSpan);

    content.appendChild(leftDiv);
    content.appendChild(rightDiv);

    row.appendChild(bar);
    row.appendChild(content);
    cont.appendChild(row);
  }
}

function aplicarLimite(lista) {
  return bvcMostrarTodas ? lista : lista.slice(0, LIMITE_TOP);
}

function actualizarRectanguloPrecioCierre(ref) {
  const textoPrecio = `Bs ${fmtPrecioVE(ref)}`;
  const lineaZeroTxt = document.getElementById('bvc-linea-cero-precio');
  const precioActualTxt = document.getElementById('precio-actual-bvc');

  if (lineaZeroTxt) lineaZeroTxt.textContent = textoPrecio;
  if (precioActualTxt) precioActualTxt.textContent = textoPrecio;

  const lineaZero = document.getElementById('bvc-linea-cero');
  if (!lineaZero) return;

  lineaZero.style.width = '100%';
  lineaZero.style.boxSizing = 'border-box';
  lineaZero.style.overflow = 'hidden';

  let badge = document.getElementById('bvc-cierre-rectangulo');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'bvc-cierre-rectangulo';
    badge.style.cssText = `
      background: #334155;
      color: #f8fafc;
      border: 1px solid #64748b;
      border-radius: 6px;
      padding: 3px 14px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.5px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
      white-space: nowrap;
    `;
    lineaZero.style.display = 'grid';
    lineaZero.style.gridTemplateColumns = 'minmax(0, 1fr) auto minmax(0, 1fr)';
    lineaZero.style.alignItems = 'center';
    lineaZero.style.gap = '8px';

    if (lineaZeroTxt) lineaZeroTxt.style.display = 'none';

    const rightSpacer = document.createElement('span');
    rightSpacer.style.cssText = `
      text-align: right;
      color: #94a3b8;
      font-size: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `;
    rightSpacer.textContent = 'CIERRE';

    lineaZero.appendChild(badge);
    lineaZero.appendChild(rightSpacer);
  }

  badge.textContent = textoPrecio;
}

function renderizarTodo() {
  const ref = Number(bvcUltimoPrecioRef) || 0;

  const askFiltrados = (bvcSoloUltimoDia && bvcFechaUltimoDia
    ? bvcBloquesAsk.filter(b => b.fecha === bvcFechaUltimoDia)
    : bvcBloquesAsk).slice().sort(compararBloquesPorHorarioDesc);

  const bisFiltrados = (bvcSoloUltimoDia && bvcFechaUltimoDia
    ? bvcBloquesBis.filter(b => b.fecha === bvcFechaUltimoDia)
    : bvcBloquesBis).slice().sort(compararBloquesPorHorarioDesc);

  const usaCuadrantes = Boolean(
    document.getElementById('bvc-q-sup-ask') || document.getElementById('bvc-q-inf-ask')
  );

  let hayMas = false;

  if (usaCuadrantes) {
    const askSup = aplicarLimite(askFiltrados.filter(b => b.precio >= ref));
    const askInf = aplicarLimite(askFiltrados.filter(b => b.precio < ref));
    const bisSup = aplicarLimite(bisFiltrados.filter(b => b.precio >= ref));
    const bisInf = aplicarLimite(bisFiltrados.filter(b => b.precio < ref));

    const visibles = [...askSup, ...askInf, ...bisSup, ...bisInf];
    const maxVolGlobal = visibles.length ? Math.max(...visibles.map(b => b.volumen), 1) : 1;

    renderListaBloques('bvc-q-sup-ask', askSup, 'ask', maxVolGlobal);
    renderListaBloques('bvc-q-inf-ask', askInf, 'ask', maxVolGlobal);
    renderListaBloques('bvc-q-sup-bid', bisSup, 'bis', maxVolGlobal);
    renderListaBloques('bvc-q-inf-bid', bisInf, 'bis', maxVolGlobal);

    hayMas =
      askFiltrados.filter(b => b.precio >= ref).length > LIMITE_TOP ||
      askFiltrados.filter(b => b.precio < ref).length > LIMITE_TOP ||
      bisFiltrados.filter(b => b.precio >= ref).length > LIMITE_TOP ||
      bisFiltrados.filter(b => b.precio < ref).length > LIMITE_TOP;
  } else {
    // Lista única por lado: orden estricto por horario descendente en AMBOS lados
    const askVisibles = aplicarLimite(askFiltrados);
    const bisVisibles = aplicarLimite(bisFiltrados);

    const visibles = [...askVisibles, ...bisVisibles];
    const maxVolGlobal = visibles.length ? Math.max(...visibles.map(b => b.volumen), 1) : 1;

    renderListaBloques('bvc-lista-ask', askVisibles, 'ask', maxVolGlobal);
    renderListaBloques('bvc-lista-bis', bisVisibles, 'bis', maxVolGlobal);

    hayMas = askFiltrados.length > LIMITE_TOP || bisFiltrados.length > LIMITE_TOP;
  }

  actualizarRectanguloPrecioCierre(ref);

  const btnLim = document.getElementById('btn-toggle-bvc-limite');
  if (btnLim) {
    btnLim.style.display = hayMas ? 'inline-block' : 'none';
    btnLim.textContent = bvcMostrarTodas ? `Top ${LIMITE_TOP}` : 'Ver más';
  }

  const btnDia = document.getElementById('btn-toggle-bvc-dia');
  if (btnDia) {
    btnDia.textContent = bvcSoloUltimoDia
      ? `Día: ${bvcFechaUltimoDia || 'Último'}`
      : 'Ver todas las fechas';
    btnDia.style.borderColor = bvcSoloUltimoDia ? '#38bdf8' : '#263248';
  }

  actualizarDominancia(bisFiltrados, askFiltrados);
}

function actualizarDominancia(bloquesBis, bloquesAsk) {
  const volBis = bloquesBis.reduce((s, b) => s + b.volumen, 0);
  const volAsk = bloquesAsk.reduce((s, b) => s + b.volumen, 0);
  const total = volBis + volAsk;

  const pctBis = total > 0 ? (volBis / total) * 100 : 50;
  const pctAsk = total > 0 ? (volAsk / total) * 100 : 50;

  const bar = document.getElementById('bvc-dom-bar') || document.getElementById('bvc-dom-grad-bar');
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

    bvcBloquesAll = bloques;

    if (bloques.length === 0) {
      bvcBloquesAsk = [];
      bvcBloquesBis = [];
      bvcFechaUltimoDia = '';
      actualizarHeader(sym, [], null);
      renderizarTodo();
      return;
    }

    const fechasOrdenadas = bloques
      .map(b => b.fecha)
      .filter(Boolean)
      .sort();
    bvcFechaUltimoDia = fechasOrdenadas[fechasOrdenadas.length - 1] || '';

    const bloquesOrdenados = bloques.slice().sort(compararBloquesPorHorarioDesc);
    const ultimo = bloquesOrdenados[0];
    bvcUltimoPrecioRef = Number(data.precio_referencia ?? data.ultimo_precio ?? ultimo.precio) || ultimo.precio;
    actualizarHeader(sym, opsRaw, { ...ultimo, precio: bvcUltimoPrecioRef });

    bvcBloquesAsk = bloques
      .filter(b => b.tendencia === 'ask' || b.tendencia === 'open')
      .sort(compararBloquesPorHorarioDesc);

    bvcBloquesBis = bloques
      .filter(b => b.tendencia === 'bis')
      .sort(compararBloquesPorHorarioDesc);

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
  const btnLimite = document.getElementById('btn-toggle-bvc-limite');
  if (btnLimite) {
    btnLimite.addEventListener('click', () => {
      bvcMostrarTodas = !bvcMostrarTodas;
      renderizarTodo();
    });
  }

  const btnDia = document.getElementById('btn-toggle-bvc-dia');
  if (btnDia) {
    btnDia.addEventListener('click', () => {
      bvcSoloUltimoDia = !bvcSoloUltimoDia;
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