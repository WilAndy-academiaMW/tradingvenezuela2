// Ajusta API_BASE si sirves desde el mismo dominio o desde api.tradingvenezuela.com
const API_BASE = window.location.port === "5000"
    ? ""
    : "https://api.tradingvenezuela.com";

let simboloActual = "ABC.A";
let ultimoCsvData = null;
let datosResumenActual = null; // Guarda precio_ult, capitali_bs, capitali_us, var_rel, timestamp

// ==========================================
// UMBRALES DEL SEMÁFORO FUNDAMENTAL (AJUSTABLES)
// ==========================================
const RANGOS = {
    per: { baratoMax: 10, justoMax: 20 },             // <10x Verde | 10-20x Azul | >20x Rojo
    pVc: { baratoMax: 1.0, justoMax: 2.0 },           // <1.0x Verde | 1.0-2.0x Azul | >2.0x Rojo
    roe: { altoMin: 15, normalMin: 8 },               // >=15% Verde | 8-15% Azul | <8% Rojo
    roa: { altoMin: 5, normalMin: 1.5 },              // >=5% Verde | 1.5-5% Azul | <1.5% Rojo
    endeudamiento: { bajoMax: 50, normalMax: 75 },    // <=50% Verde | 50-75% Azul | >75% Rojo
    pasivoPatrimonio: { bajoMax: 1.0, normalMax: 2.5 } // <=1.0x Verde | 1.0-2.5x Azul | >2.5x Rojo
};

function fmtNum(val, decimales = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
        return "N/A";
    }
    return Number(val).toLocaleString("es-VE", {
        minimumFractionDigits: decimales,
        maximumFractionDigits: decimales,
    });
}

function fmtBs(val, decimales = 2) {
    const f = fmtNum(val, decimales);
    return f === "N/A" ? "N/A" : `Bs. ${f}`;
}

function fmtUsd(val, decimales = 2) {
    const f = fmtNum(val, decimales);
    return f === "N/A" ? "N/A" : `$${f}`;
}

function fmtMult(val, decimales = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
        return "N/A";
    }
    return `${fmtNum(val, decimales)}x`;
}

function fmtPct(val, decimales = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
        return "N/A";
    }
    return `${fmtNum(val, decimales)}%`;
}

function toNumOrNull(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(String(v).replace(",", "."));
    return Number.isNaN(n) ? null : n;
}

function aUsd(montoBs, tasa) {
    if (
        montoBs === null || montoBs === undefined || Number.isNaN(Number(montoBs)) ||
        tasa === null || tasa === undefined || Number.isNaN(Number(tasa)) || Number(tasa) <= 0
    ) {
        return null;
    }
    return Number(montoBs) / Number(tasa);
}

// Evaluadores de color: "barato" (verde), "justo" (azul), "caro" (rojo), "na" (gris)
function evaluarPER(per, bpa) {
    if (bpa !== null && bpa <= 0) return { estado: "caro", tag: "PÉRDIDA" };
    if (per === null || Number.isNaN(per)) return { estado: "na", tag: "SIN DATO" };
    if (per < RANGOS.per.baratoMax) return { estado: "barato", tag: "BARATO" };
    if (per <= RANGOS.per.justoMax) return { estado: "justo", tag: "VALORADO" };
    return { estado: "caro", tag: "CARO" };
}

function evaluarPVC(pVc) {
    if (pVc === null || Number.isNaN(pVc)) return { estado: "na", tag: "SIN DATO" };
    if (pVc < RANGOS.pVc.baratoMax) return { estado: "barato", tag: "DESCUENTO" };
    if (pVc <= RANGOS.pVc.justoMax) return { estado: "justo", tag: "VALORADO" };
    return { estado: "caro", tag: "CARO / PRIMA" };
}

function evaluarBPA(bpa) {
    if (bpa === null || Number.isNaN(bpa)) return { estado: "na", tag: "SIN DATO" };
    if (bpa > 0) return { estado: "justo", tag: "GANANCIA" };
    if (bpa === 0) return { estado: "na", tag: "CERO" };
    return { estado: "caro", tag: "PÉRDIDA" };
}

function evaluarROE(roe) {
    if (roe === null || Number.isNaN(roe)) return { estado: "na", tag: "SIN DATO" };
    if (roe >= RANGOS.roe.altoMin) return { estado: "barato", tag: "ALTA RENT." };
    if (roe >= RANGOS.roe.normalMin) return { estado: "justo", tag: "NORMAL" };
    return { estado: "caro", tag: roe < 0 ? "NEGATIVO" : "BAJA RENT." };
}

function evaluarROA(roa) {
    if (roa === null || Number.isNaN(roa)) return { estado: "na", tag: "SIN DATO" };
    if (roa >= RANGOS.roa.altoMin) return { estado: "barato", tag: "EFICIENTE" };
    if (roa >= RANGOS.roa.normalMin) return { estado: "justo", tag: "NORMAL" };
    return { estado: "caro", tag: roa < 0 ? "NEGATIVO" : "BAJO" };
}

function evaluarEndeudamiento(pct) {
    if (pct === null || Number.isNaN(pct)) return { estado: "na", tag: "SIN DATO" };
    if (pct <= RANGOS.endeudamiento.bajoMax) return { estado: "barato", tag: "BAJA DEUDA" };
    if (pct <= RANGOS.endeudamiento.normalMax) return { estado: "justo", tag: "MODERADO" };
    return { estado: "caro", tag: "ALTO" };
}

function evaluarPasivoPatrimonio(ratio) {
    if (ratio === null || Number.isNaN(ratio)) return { estado: "na", tag: "SIN DATO" };
    if (ratio <= RANGOS.pasivoPatrimonio.bajoMax) return { estado: "barato", tag: "CONSERVADOR" };
    if (ratio <= RANGOS.pasivoPatrimonio.normalMax) return { estado: "justo", tag: "EQUILIBRADO" };
    return { estado: "caro", tag: "APALANCADO" };
}

async function obtenerDatosResumen(simbolo) {
    try {
        const res = await fetch(`${API_BASE}/api/resumen`);
        if (!res.ok) return null;
        const data = await res.json();
        const lista = Array.isArray(data.mercado) ? data.mercado : [];
        const target = simbolo.toUpperCase().trim();

        const item = lista.find((m) => {
            const sym = String(m.simbolo || m.ticker || "").toUpperCase().trim();
            return sym === target || sym.replace(".", "_") === target.replace(".", "_");
        });

        if (!item) return null;

        return {
            precio_ult: toNumOrNull(item.precio_ult ?? item.precio ?? item.cierre ?? item.ultimo),
            capitali_bs: toNumOrNull(item.capitali_bs),
            capitali_us: toNumOrNull(item.capitali_us),
            var_rel: toNumOrNull(item.var_rel),
            timestamp: item.timestamp || null,
        };
    } catch (_) {
        return null;
    }
}

function renderMetricBoxes(containerId, items) {
    const el = document.getElementById(containerId);
    if (!el) return;

    el.innerHTML = items.map((m) => {
        const estado = m.estado || "na";
        const valClase = estado === "na" ? "na" : `val-${estado}`;
        const boxClase = estado === "na" ? "" : `box-${estado}`;
        const badgeHtml = m.tag
            ? `<span class="metric-badge ${valClase}">${m.tag}</span>`
            : "";
        const usdLineHtml = m.subUsd
            ? `<div class="metric-usd" style="color:#38bdf8; font-size:0.85rem; margin-top:4px; font-weight:600;">${m.subUsd}</div>`
            : "";

        return `
            <div class="metric-box ${boxClase}">
                <div class="metric-top">
                    <span class="metric-name">${m.nombre}</span>
                    <div class="metric-val-wrap">
                        <span class="metric-val ${valClase}">${m.display}</span>
                        ${badgeHtml}
                    </div>
                </div>
                ${usdLineHtml}
                <div class="metric-formula">${m.formula}</div>
                <div class="metric-desc">${m.desc}</div>
            </div>
        `;
    }).join("");
}

function calcularYRenderizar() {
    if (!ultimoCsvData) return;

    const {
        empresa,
        utilidad = 0,
        patrimonio = 0,
        acciones = 0,
        activoTotal = 0,
        pasivoTotal = 0,
        tasa: tasaRaw = null,
    } = ultimoCsvData;

    const tasaBalance = toNumOrNull(tasaRaw);
    const tieneTasaBalance = tasaBalance !== null && tasaBalance > 0;

    const precio = datosResumenActual?.precio_ult ?? null;
    const varRel = datosResumenActual?.var_rel ?? null;

    // Capitalización en Bs. y USD
    // Si tenemos precio y acciones del CSV, calculamos la Cap. real en Bs; si no, usamos capitali_bs del resumen
    let marketCapBs = null;
    if (precio !== null && acciones > 0) {
        marketCapBs = precio * acciones;
    } else if (datosResumenActual?.capitali_bs !== null && datosResumenActual?.capitali_bs !== undefined) {
        marketCapBs = datosResumenActual.capitali_bs;
    }

    const capUsResumen = datosResumenActual?.capitali_us ?? null;
    // Deducir tasa actual si /api/resumen trae capitali_us y tenemos marketCapBs
    const tasaHoy = (marketCapBs !== null && capUsResumen !== null && capUsResumen > 0)
        ? marketCapBs / capUsResumen
        : (tieneTasaBalance ? tasaBalance : null);

    const precioUsd = (
     capUsResumen !== null &&
     capUsResumen > 0 &&
     acciones !== null &&
     acciones > 0
)
    ? capUsResumen / acciones
    : null;

    const marketCapUsd = capUsResumen !== null
        ? capUsResumen
        : (tieneTasaBalance ? aUsd(marketCapBs, tasaBalance) : null);

    // Conversiones del balance a USD usando la tasa del CSV (fecha de cierre del EEFF)
    const utilidadUsd = tieneTasaBalance ? aUsd(utilidad, tasaBalance) : null;
    const patrimonioUsd = tieneTasaBalance ? aUsd(patrimonio, tasaBalance) : null;
    const activoUsd = tieneTasaBalance ? aUsd(activoTotal, tasaBalance) : null;
    const pasivoUsd = tieneTasaBalance ? aUsd(pasivoTotal, tasaBalance) : null;

    // Cálculos fundamentales en Bs.
    const bpa = acciones > 0 ? utilidad / acciones : null;
    const vpa = acciones > 0 ? patrimonio / acciones : null;
    const perBs = (precio !== null && bpa !== null && bpa > 0) ? precio / bpa : null;
    const pVcBs = (precio !== null && vpa !== null && vpa > 0) ? precio / vpa : null;

    // Cálculos fundamentales en USD (comparando mercado en USD vs balance en USD)
    const bpaUsd = (tieneTasaBalance && bpa !== null) ? bpa / tasaBalance : null;
    const vpaUsd = (tieneTasaBalance && vpa !== null) ? vpa / tasaBalance : null;
    const perUsd = (precioUsd !== null && bpaUsd !== null && bpaUsd > 0) ? precioUsd / bpaUsd : null;
    const pVcUsd = (precioUsd !== null && vpaUsd !== null && vpaUsd > 0) ? precioUsd / vpaUsd : null;

    // Ratios porcentuales (invariantes a moneda si numerador y denominador son del mismo balance)
    const roe = patrimonio > 0 ? (utilidad / patrimonio) * 100 : null;
    const roa = activoTotal > 0 ? (utilidad / activoTotal) * 100 : null;
    const endeudamientoPct = activoTotal > 0 ? (pasivoTotal / activoTotal) * 100 : null;
    const deudaPatrimonio = patrimonio > 0 ? pasivoTotal / patrimonio : null;

    // Evaluaciones semáforo (prioriza múltiplo en USD si existe, si no en Bs.)
    const evBpa = evaluarBPA(bpa);
    const evPer = evaluarPER(perUsd ?? perBs, bpa);
    const evPvc = evaluarPVC(pVcUsd ?? pVcBs);
    const evRoe = evaluarROE(roe);
    const evRoa = evaluarROA(roa);
    const evEnd = evaluarEndeudamiento(endeudamientoPct);
    const evPp = evaluarPasivoPatrimonio(deudaPatrimonio);

    // Cabecera y 4 tarjetas base
    document.getElementById("fund-titulo").textContent = empresa || simboloActual;
    document.getElementById("box-simbolo-acciones").textContent = empresa || simboloActual;
    document.getElementById("sub-acciones").textContent =
        `Acciones: ${fmtNum(acciones, 0)}${varRel !== null ? ` | Var: ${fmtPct(varRel, 2)}` : ""}`;

    document.getElementById("box-precio").textContent = precio !== null ? fmtBs(precio, 2) : "Sin precio";
    document.getElementById("sub-precio-usd").textContent =
        precioUsd !== null
            ? `USD: ${fmtUsd(precioUsd, 4)}`
            : (datosResumenActual?.timestamp ? `Hora: ${datosResumenActual.timestamp}` : "USD: Sin tasa");

    document.getElementById("box-market-cap").textContent =
        marketCapBs !== null ? fmtBs(marketCapBs, 2) : "N/A";
    const subCapEl = document.querySelector("#box-market-cap")?.parentElement?.querySelector(".fund-card-sub");
    if (subCapEl) {
        subCapEl.textContent = marketCapUsd !== null
            ? `Cap. USD: ${fmtUsd(marketCapUsd, 2)}`
            : "Fuente: /api/resumen";
    }

    document.getElementById("box-patrimonio").textContent = fmtBs(patrimonio, 0);
    document.getElementById("sub-act-pas").innerHTML =
        `Act: ${fmtNum(activoTotal, 0)} | Pas: ${fmtNum(pasivoTotal, 0)}` +
        (patrimonioUsd !== null
            ? `<br><span style="color:#38bdf8;font-weight:600;">Patrimonio USD: ${fmtUsd(patrimonioUsd, 2)}</span>`
            : "");

    // 1. Valoración y por acción
    renderMetricBoxes("grid-valoracion", [
        {
            nombre: "Capitalización (Market Cap)",
            display: marketCapBs !== null ? fmtBs(marketCapBs, 2) : "N/A",
            subUsd: marketCapUsd !== null ? `En USD: ${fmtUsd(marketCapUsd, 2)}` : null,
            estado: marketCapBs !== null ? "justo" : "na",
            tag: marketCapBs !== null ? "MERCADO" : "SIN DATO",
            formula: "Precio × Acciones (Bs.) | Cap. en USD",
            desc: "Valor total que el mercado asigna a la empresa en bolsa.",
        },
        {
            nombre: "Utilidad Neta / BPA",
            display: bpa !== null ? fmtBs(bpa, 4) : "N/A",
            subUsd: (utilidadUsd !== null || bpaUsd !== null)
                ? `En USD: Utilidad ${fmtUsd(utilidadUsd, 2)} | BPA ${fmtUsd(bpaUsd, 4)}`
                : null,
            estado: evBpa.estado,
            tag: evBpa.tag,
            formula: "Utilidad Neta ÷ Acciones",
            desc: "Ganancia o pérdida neta por acción. En USD usa la tasa BCV del balance.",
        },
        {
            nombre: "VPA / Patrimonio",
            display: vpa !== null ? fmtBs(vpa, 4) : "N/A",
            subUsd: (patrimonioUsd !== null || vpaUsd !== null)
                ? `En USD: Patrimonio ${fmtUsd(patrimonioUsd, 2)} | VPA ${fmtUsd(vpaUsd, 4)}`
                : null,
            estado: vpa !== null ? (vpa > 0 ? "justo" : "caro") : "na",
            tag: vpa !== null ? "LIBROS" : "SIN DATO",
            formula: "Patrimonio ÷ Acciones",
            desc: "Valor contable neto por acción según el balance.",
        },
        {
            nombre: "PER (P/E)",
            display: perBs !== null ? fmtMult(perBs, 2) : (bpa !== null && bpa <= 0 ? "N/A (Pérdida)" : "N/A"),
            subUsd: perUsd !== null ? `En USD: ${fmtMult(perUsd, 2)} (Precio USD ÷ BPA USD)` : null,
            estado: evPer.estado,
            tag: evPer.tag,
            formula: "Precio ÷ BPA  (<10x Barato | 10-20x Justo | >20x Caro)",
            desc: "Años de utilidad actual necesarios para recuperar el precio. No aplica en pérdida.",
        },
        {
            nombre: "P/VC (Precio / Libro)",
            display: pVcBs !== null ? fmtMult(pVcBs, 2) : "N/A",
            subUsd: pVcUsd !== null ? `En USD: ${fmtMult(pVcUsd, 2)} (Cap. USD ÷ Patrimonio USD)` : null,
            estado: evPvc.estado,
            tag: evPvc.tag,
            formula: "Precio ÷ VPA  (<1x Barato | 1-2x Justo | >2x Caro)",
            desc: "Compara el precio de mercado contra el valor en libros (<1x descuento, >1x prima).",
        },
    ]);

    // 2. Rentabilidad y márgenes
    renderMetricBoxes("grid-rentabilidad", [
        {
            nombre: "ROE",
            display: fmtPct(roe, 2),
            subUsd: (utilidadUsd !== null && patrimonioUsd !== null)
                ? `Base USD: ${fmtUsd(utilidadUsd, 2)} ÷ ${fmtUsd(patrimonioUsd, 2)}`
                : null,
            estado: evRoe.estado,
            tag: evRoe.tag,
            formula: "(Utilidad ÷ Patrimonio) × 100  (≥15% Alto | 8-15% Normal | <8% Bajo)",
            desc: "Rentabilidad generada sobre el capital propio de los accionistas.",
        },
        {
            nombre: "ROA",
            display: fmtPct(roa, 2),
            subUsd: (utilidadUsd !== null && activoUsd !== null)
                ? `Base USD: ${fmtUsd(utilidadUsd, 2)} ÷ ${fmtUsd(activoUsd, 2)}`
                : null,
            estado: evRoa.estado,
            tag: evRoa.tag,
            formula: "(Utilidad ÷ Activo Total) × 100  (≥5% Alto | 1.5-5% Normal | <1.5% Bajo)",
            desc: "Eficiencia de la empresa usando todos sus activos para generar ganancia.",
        },
    ]);

    // 3. Liquidez y solvencia
    renderMetricBoxes("grid-liquidez", [
        {
            nombre: "Capital de Trabajo Neto",
            display: "Requiere Corriente",
            estado: "na",
            tag: "PENDIENTE",
            formula: "Activo Corriente − Pasivo Corriente",
            desc: "El CSV trae Activo Total y Pasivo Total, sin desglose corriente/no corriente.",
        },
        {
            nombre: "Liquidez Corriente y Ácida",
            display: "Requiere Act/Pas Corr.",
            estado: "na",
            tag: "PENDIENTE",
            formula: "Act.Corr÷Pas.Corr | (Act.Corr−Inv)÷Pas.Corr",
            desc: "Mide capacidad de pago a corto plazo (y sin inventarios en la prueba ácida).",
        },
        {
            nombre: "Rotación Inv. y Cobros",
            display: "Requiere Inv/CxC/Ventas",
            estado: "na",
            tag: "PENDIENTE",
            formula: "Días Inventario / Días Cobro",
            desc: "Evalúa velocidad de rotación de inventarios y cobranza a clientes.",
        },
    ]);

    // 4. Endeudamiento y apalancamiento
    renderMetricBoxes("grid-deuda", [
        {
            nombre: "Endeudamiento Total",
            display: fmtPct(endeudamientoPct, 2),
            subUsd: (pasivoUsd !== null && activoUsd !== null)
                ? `Base USD: Pasivo ${fmtUsd(pasivoUsd, 2)} | Activo ${fmtUsd(activoUsd, 2)}`
                : null,
            estado: evEnd.estado,
            tag: evEnd.tag,
            formula: "(Pasivo Total ÷ Activo Total) × 100  (≤50% Bajo | 50-75% Mod. | >75% Alto)",
            desc: "Porcentaje de los activos respaldado por pasivos totales (en banca suele ser alto por depósitos).",
        },
        {
            nombre: "Pasivo / Patrimonio",
            display: fmtMult(deudaPatrimonio, 2),
            subUsd: (pasivoUsd !== null && patrimonioUsd !== null)
                ? `Base USD: ${fmtUsd(pasivoUsd, 2)} ÷ ${fmtUsd(patrimonioUsd, 2)}`
                : null,
            estado: evPp.estado,
            tag: evPp.tag,
            formula: "Pasivo Total ÷ Patrimonio  (≤1x Bajo | 1-2.5x Mod. | >2.5x Alto)",
            desc: "Relación entre obligaciones totales y patrimonio neto.",
        },
        {
            nombre: "Deuda Neta/EBITDA y Cob. Int.",
            display: "Requiere Deuda Fin./EBITDA",
            estado: "na",
            tag: "PENDIENTE",
            formula: "(Deuda−Caja)÷EBITDA | EBIT÷Intereses",
            desc: "Requiere separar deuda financiera, caja y gastos por intereses.",
        },
    ]);

    // 5. Flujo de caja y dividendos
    renderMetricBoxes("grid-caja-dividendos", [
        {
            nombre: "Flujo Operativo (CFO)",
            display: "Requiere Estado Flujo",
            estado: "na",
            tag: "PENDIENTE",
            formula: "Efectivo generado por operación",
            desc: "Mide el efectivo real ingresado por la actividad diaria del negocio.",
        },
        {
            nombre: "CAPEX y Flujo Libre (FCF)",
            display: "Requiere CFO y CAPEX",
            estado: "na",
            tag: "PENDIENTE",
            formula: "FCF = CFO − CAPEX",
            desc: "Efectivo disponible tras mantener/renovar activos fijos y planta.",
        },
        {
            nombre: "Dividend Yield y Payout",
            display: "Requiere Dividendos",
            estado: "na",
            tag: "PENDIENTE",
            formula: "Div.Anual÷Precio | Div.÷Utilidad",
            desc: "Retorno directo por dividendo y porcentaje de utilidad repartido.",
        },
    ]);

    // 6. Claves VEN-NIF / BVC
    renderMetricBoxes("grid-vennif", [
        {
            nombre: "REME / REPAMON e Inflación",
            display: "Revisar Notas EEFF",
            estado: "na",
            tag: "VEN-NIF",
            formula: "Resultado por Exposición a la Inflación",
            desc: "En hiperinflación (VEN-NIF / NIC 29), separa el efecto monetario de la operación.",
        },
        {
            nombre: "Moneda Extranjera y Auditoría",
            display: "Revisar Notas / Tipo Acción",
            estado: "na",
            tag: "VEN-NIF",
            formula: "Activos USD − Pasivos USD",
            desc: "Verifica exposición cambiaria, si el reporte es auditado o trimestral y clase de acción.",
        },
    ]);
}

async function cargarSimbolo(simbolo) {
    simboloActual = simbolo.toUpperCase().trim();
    document.getElementById("fund-titulo").textContent = simboloActual;

    const banner = document.getElementById("fund-status");
    banner.className = "fund-status-banner";
    banner.textContent = `Consultando /api/fundamental/${simboloActual} y /api/resumen...`;

    document.querySelectorAll(".asset-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.symbol === simboloActual);
    });

    try {
        const [resFund, resData] = await Promise.all([
            fetch(`${API_BASE}/api/fundamental/${encodeURIComponent(simboloActual)}`),
            obtenerDatosResumen(simboloActual),
        ]);

        datosResumenActual = resData;

        if (!resFund.ok) {
            const errData = await resFund.json().catch(() => ({}));
            ultimoCsvData = null;
            banner.className = "fund-status-banner warn";
            banner.textContent = errData.error || `Sin registro en fundamental.csv para ${simboloActual}.`;
            return;
        }

        ultimoCsvData = await resFund.json();
        const precioFinal = datosResumenActual?.precio_ult ?? null;
        const tasaCsv = toNumOrNull(ultimoCsvData.tasa);

        if (precioFinal !== null) {
            banner.className = "fund-status-banner";
            banner.textContent =
                `${simboloActual} · precio_ult: ${fmtBs(precioFinal, 2)}` +
                (tasaCsv !== null && tasaCsv > 0 ? ` · tasa balance: ${fmtNum(tasaCsv, 4)}` : " · sin tasa");
        } else {
            banner.className = "fund-status-banner warn";
            banner.textContent = `Datos cargados para ${simboloActual}, pero sin precio_ult en /api/resumen.`;
        }

        calcularYRenderizar();
    } catch (err) {
        banner.className = "fund-status-banner error";
        banner.textContent = `Error al conectar con el API: ${err.message}`;
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".asset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            cargarSimbolo(btn.dataset.symbol);
        });
    });

    const inicial = document.querySelector(".asset-btn.active")?.dataset.symbol || "ABC.A";
    cargarSimbolo(inicial);
});