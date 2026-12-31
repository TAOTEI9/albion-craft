"use client";

export const dynamic = "force-dynamic";

import { useCallback, useEffect, useRef, useState } from "react";
import { PERFIL_POR_DEFECTO, type NivelRama, type Perfil } from "@/lib/profile";
import AdSlot from "@/components/AdSlot";

const fmt = (n: number) => Math.round(n).toLocaleString("es-ES");
const edadTxt = (h: number | null) => h === null ? "sin dato" : h < 1 ? "hace <1 h" : h < 48 ? `hace ${Math.round(h)} h` : `hace ${Math.round(h / 24)} días`;
// Un precio de material con más de 6 h puede ser una orden ya vendida que
// AODP aún no ha actualizado (pasó con la pluma de águila en Martlock:
// 12.987 de hace 21 h frente a 14.993 reales en el juego). El cálculo ya
// prefiere precios frescos (≤6 h, luego ≤12 h) aunque sean algo más caros;
// si aun así el usado pasa de 6 h, se avisa en la lista de compra para
// confirmarlo en el juego antes de comprar.
const PRECIO_VIEJO_HORAS = 6;
const esPrecioViejo = (h: number | null) => h !== null && h > PRECIO_VIEJO_HORAS;
// Etiqueta de la vía de venta: el Black Market se vende al instante a la
// orden de compra del NPC, sin tarifa de orden.
const etiquetaVenta = (v: { ciudad: string; esBlackMarket?: boolean }) =>
  v.esBlackMarket || v.ciudad === "Black Market" ? "Black Market (venta instantánea)" : v.ciudad;

function IconoObjeto({ id, nombre, tam = 52 }: { id: string; nombre: string; tam?: number }) {
  const [fallo, setFallo] = useState(false);
  if (fallo) return <span className="icono-fallback" style={{ width: tam, height: tam }} aria-hidden>{(nombre || "?").slice(0, 1)}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="icono-objeto" src={`https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=96`}
      alt="" width={tam} height={tam} loading="lazy" decoding="async" onError={() => setFallo(true)} />
  );
}

// Ingredientes de granja y artefactos no están en la base de crafteables:
// nombre legible a partir del id para la lista de compra y el detalle.
const INGREDIENTES: Record<string, string> = {
  TURNIP: "Nabo", MEAT: "Carne", WHEAT: "Trigo", MILK: "Leche", EGG: "Huevo",
  POTATO: "Patata", CABBAGE: "Col", CORN: "Maíz", PUMPKIN: "Calabaza",
  BEET: "Remolacha", CARROT: "Zanahoria", BEAN: "Judía", CHICKEN: "Pollo",
  GOAT: "Cabra", GOOSE: "Ganso", SHEEP: "Oveja", PIG: "Cerdo", COW: "Vaca",
  FISH: "Pescado", HERB: "Hierba", MUSHROOM: "Seta", FLOUR: "Harina",
  BUTTER: "Mantequilla", CHEESE: "Queso",
};
const EXTRACTOS_Y_SALSAS: Record<string, string> = {
  T1_ALCHEMY_EXTRACT_LEVEL1: "Extracto arcano básico",
  T1_ALCHEMY_EXTRACT_LEVEL2: "Extracto arcano refinado",
  T1_ALCHEMY_EXTRACT_LEVEL3: "Extracto arcano puro",
  T1_FISHSAUCE_LEVEL1: "Salsa de pescado básica",
  T1_FISHSAUCE_LEVEL2: "Salsa de pescado extravagante",
  T1_FISHSAUCE_LEVEL3: "Salsa de pescado especial",
};
function nombreMaterial(id: string, nombreEs?: string | null): string {
  if (nombreEs) return nombreEs;
  if (EXTRACTOS_Y_SALSAS[id]) return EXTRACTOS_Y_SALSAS[id];
  const base = id.replace(/^T\d+_/, "").replace(/@\d+$/, "").replace(/_LEVEL\d+$/, "");
  if (INGREDIENTES[base]) return INGREDIENTES[base];
  if (base.startsWith("ARTEFACT_")) return `Artefacto (${base.slice(9).replace(/_/g, " ").toLowerCase()})`;
  return base.replace(/_/g, " ").toLowerCase();
}

type Resultado = {
  id: string; nombre: string; nombreEs: string; tier: number; enchant: number; categoria: string;
  ciudadCrafteo: string; esEspecialidad: boolean; retorno: number;
  bonus: { base: number; especialidad: number; foco: number; diario: number; total: number };
  materiales: { id: string; nombreEs?: string | null; cantidadPorUnidad: number; retornable?: boolean; artefacto?: boolean; precioUnitario?: number; ciudadCompra: string; costeBruto?: number; costeNeto: number; edadHoras: number | null; preciosPorCiudad?: { ciudad: string; precio: number; edadHoras: number | null; precioViejo: boolean }[] }[];
  costeMateriales?: number; costeUnidad: number; tarifaEstacion: number; plataReceta?: number; cantidadCraft?: number;
  venta: {
    ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean; precioMercadoFino?: boolean; avisoMercadoFino?: boolean; precioSinValidar?: boolean;
    edadHoras: number | null; impuesto?: number; setup?: number;
    ingresoNeto: number; modo?: string; esBlackMarket?: boolean;
    calidadEsperada?: {
      puntos: number; precioNormal: number;
      calidades: { calidad: number; nombre: string; probabilidad: number; precio: number; precioOriginal: number | null; edadHoras: number | null; ingresoNeto: number; estimado: boolean; precioAjustado?: boolean; precioMercadoFino?: boolean }[];
    } | null;
    alternativa?: { ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean; precioMercadoFino?: boolean; edadHoras: number | null; impuesto?: number; setup?: number; ingresoNeto: number; modo?: string; esBlackMarket?: boolean } | null;
  };
  beneficioUnidad: number; roi: number; focoReal: number; focoBaseUnidad?: number; fce?: number; plataPorFoco: number | null;
  volumenDiario: number | null; unidadesPotenciales: number; potencialDiario: number; factorLimitante: string;
  volumenPorMercado?: { ciudad: string; volumenDiario: number }[] | null;
  mercadosVenta?: {
    ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean;
    precioMercadoFino?: boolean; precioViejo?: boolean; edadHoras: number | null; impuesto?: number; setup?: number;
    ingresoNeto: number; modo?: string; esBlackMarket?: boolean; conCalidadEsperada?: boolean;
  }[];
  volumenTotalMercados?: number | null;
  avisos: string[];
};


/**
 * Aviso de liquidez bien visible: un beneficio por unidad alto no sirve
 * si nadie compra el objeto (p. ej. poción de veneno T4.2: 0 ventas en
 * 7 días; la T4.1, 2,3/día). Va al principio del detalle y del plan,
 * no enterrado entre los avisos del final.
 */
function AvisoLiquidez({ r }: { r: Resultado }) {
  const total = r.volumenTotalMercados ?? null;
  if (r.venta.precioSinValidar || total === 0) {
    return (
      <div className="aviso aviso-grave">
        ⛔ <strong>Sin ventas registradas en 7 días en ningún mercado:</strong> nadie lo está
        comprando, así que el beneficio es solo teórico y el precio de venta no está validado.
        No recomendado craftearlo para vender.
      </div>
    );
  }
  if (total !== null && total < 5) {
    return (
      <div className="aviso aviso-grave">
        ⚠️ <strong>Casi no se compra:</strong> solo {total.toLocaleString("es-ES", { maximumFractionDigits: 1 })} ventas/día entre todos los
        mercados (media 7 días). El beneficio por unidad engaña: colocar una tanda grande
        tardaría semanas y el precio puede caer. Beneficio teórico a esa escala.
      </div>
    );
  }
  if (r.volumenDiario === 0) {
    return (
      <div className="aviso">
        ⚠️ Sin ventas registradas en 7 días en {etiquetaVenta(r.venta)}, la ciudad de venta
        elegida por precio{total !== null && <> (sí se vende en otros mercados: {fmt(total)}/día en total)</>}:
        ahí puede no colocarse; mira el reparto de venta del plan.
      </div>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Plan de crafteo + lista de compra (solo sesión, no se guarda nada)
// ---------------------------------------------------------------------------

type LineaCompra = {
  id: string; nombre: string; ciudad: string; precio: number; edadHoras: number | null;
  bruta: number; retornoEsperado: number; compra: number; subtotal: number;
  retornable: boolean; artefacto: boolean;
};

// Umbral «no compensa el viaje»: si el ahorro de comprar en otra ciudad
// es menor del 5% de lo que costaría en la ciudad base, o rinde menos de
// 5.000 plata por minuto de viaje (ida y vuelta), se recomienda comprar
// en la base. Son valores orientativos y se muestran en la interfaz.
const AHORRO_MIN_PCT = 0.05;
const PLATA_POR_MINUTO_MIN = 5000;
const CIUDADES_COMPRA = ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"];

function calcularPlan(r: Resultado, unidadesPedidas: number, ciudadBase: string | null = null) {
  const porCrafteo = Math.max(1, r.cantidadCraft ?? 1);
  const crafteos = Math.max(0, Math.ceil(unidadesPedidas / porCrafteo));
  const unidades = crafteos * porCrafteo;
  const lineas: LineaCompra[] = r.materiales.map((m) => {
    // Con ciudadBase, todo se compra ahí a su precio (el llamador ya ha
    // comprobado que hay precio registrado para cada material).
    const enBase = ciudadBase ? m.preciosPorCiudad?.find((p) => p.ciudad === ciudadBase) : undefined;
    const precio = enBase?.precio ?? m.precioUnitario ?? (m.cantidadPorUnidad > 0 ? (m.costeBruto ?? 0) / m.cantidadPorUnidad : 0);
    const bruta = m.cantidadPorUnidad * unidades;
    const retornable = m.retornable !== false;
    const retornoEsperado = retornable ? bruta * r.retorno : 0;
    // Compra neta esperada: lo que hay que comprar contando con reutilizar
    // lo que devuelve el retorno según el perfil (lugar, especialidad, foco,
    // bono diario ya van en r.retorno). Artefactos y no retornables, enteros.
    // Mínimo práctico: los materiales de un crafteo, porque para la primera
    // tanda hay que tenerlos en el inventario antes de que retorne nada.
    const minimoPrimerCrafteo = Math.min(bruta, m.cantidadPorUnidad * porCrafteo);
    const compra = Math.max(0, Math.ceil(Math.max(bruta - retornoEsperado, minimoPrimerCrafteo) - 1e-9));
    return {
      id: m.id, nombre: nombreMaterial(m.id, m.nombreEs), ciudad: enBase ? ciudadBase! : m.ciudadCompra, precio,
      edadHoras: enBase ? enBase.edadHoras : m.edadHoras, bruta, retornoEsperado, compra,
      subtotal: compra * precio, retornable, artefacto: Boolean(m.artefacto),
    };
  });
  const costeCompra = lineas.reduce((s, l) => s + l.subtotal, 0);
  const tarifaTotal = r.tarifaEstacion * unidades;
  const recetaTotal = (r.plataReceta ?? 0) * unidades;
  const inversion = costeCompra + tarifaTotal + recetaTotal;
  const ingresos = r.venta.ingresoNeto * unidades;
  const beneficio = ingresos - inversion;
  return {
    porCrafteo, crafteos, unidades, lineas, costeCompra, tarifaTotal, recetaTotal,
    inversion, ingresos, beneficio,
    beneficioUnidad: unidades > 0 ? beneficio / unidades : 0,
    roi: inversion > 0 ? beneficio / inversion : 0,
    focoTotal: r.focoReal * unidades,
    diasVenta: r.volumenDiario && r.volumenDiario > 0 ? unidades / r.volumenDiario : null,
  };
}

function PlanCrafteo({ r, perfil }: { r: Resultado; perfil: Perfil }) {
  const [modo, setModo] = useState<"cantidad" | "auto">("cantidad");
  const [cantidad, setCantidad] = useState(100);
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>({});
  const [copiado, setCopiado] = useState("");
  // Reparto de venta entre mercados (solo sesión): null = todo en la
  // mejor opción actual; al teclear cantidades pasa a manual.
  const [repartoManual, setRepartoManual] = useState<Record<string, number> | null>(null);
  // Comprar todo en la ciudad base en vez de en la más barata de cada
  // material (solo sesión). viajes: tiempo estimado base→ciudad según
  // el grafo de rutas (modo segura, montura normal), null = sin ruta.
  const [compraEnBase, setCompraEnBase] = useState(false);
  const [viajes, setViajes] = useState<Record<string, { minutos: number; zonas: number; rojas: number } | null>>({});
  useEffect(() => { setRepartoManual(null); setCompraEnBase(false); }, [r.id]);

  // Modo «con mi capital y foco»: máximo viable y qué limita.
  const limites: { factor: string; unidades: number }[] = [];
  if (r.costeUnidad > 0) {
    let u = Math.floor(perfil.capital / r.costeUnidad);
    while (u > 0 && calcularPlan(r, u).inversion > perfil.capital) u--;
    while (calcularPlan(r, u + 1).inversion <= perfil.capital) u++;
    limites.push({ factor: "capital", unidades: u });
  }
  if (perfil.usarFoco && r.focoReal > 0) {
    limites.push({ factor: "foco", unidades: Math.floor(perfil.focoDisponible / r.focoReal) });
  }
  if (r.volumenDiario !== null) {
    limites.push({ factor: "volumen de venta en un día", unidades: Math.floor(r.volumenDiario) });
  }
  const limitante = limites.length
    ? limites.reduce((min, l) => (l.unidades < min.unidades ? l : min))
    : null;
  const unidadesAuto = limitante ? Math.max(0, limitante.unidades) : 0;
  const unidadesPlan = modo === "auto" ? unidadesAuto : Math.max(0, Math.floor(cantidad) || 0);
  const planOptimo = calcularPlan(r, unidadesPlan);

  // --- Viajes de compra ----------------------------------------------------
  // Ciudad base: la de crafteo si es ciudad con mercado y tiene precio
  // de todos los materiales; si no (p. ej. pociones en Brecilien sin
  // precio del ingrediente raro ahí), la ciudad única más barata para
  // comprar todo; si ninguna lo tiene todo, la de crafteo o donde más
  // se compra en el plan óptimo.
  const costeUnaCiudad = CIUDADES_COMPRA.map((ciudad) => {
    let total = 0;
    for (const l of planOptimo.lineas) {
      const p = r.materiales.find((m) => m.id === l.id)?.preciosPorCiudad?.find((x) => x.ciudad === ciudad);
      if (!p) return { ciudad, total: null as number | null };
      total += l.compra * p.precio;
    }
    return { ciudad, total: total as number | null };
  }).filter((c) => c.total !== null).sort((a, b) => (a.total ?? 0) - (b.total ?? 0));
  const ciudadBase = CIUDADES_COMPRA.includes(r.ciudadCrafteo)
      && costeUnaCiudad.some((c) => c.ciudad === r.ciudadCrafteo)
    ? r.ciudadCrafteo
    : costeUnaCiudad[0]?.ciudad
      ?? (CIUDADES_COMPRA.includes(r.ciudadCrafteo)
        ? r.ciudadCrafteo
        : [...planOptimo.lineas.reduce((mapa, l) => mapa.set(l.ciudad, (mapa.get(l.ciudad) ?? 0) + l.subtotal), new Map<string, number>())]
            .sort((a, b) => b[1] - a[1])[0]?.[0] ?? r.ciudadCrafteo);
  const sinPrecioEnBase = r.materiales.filter(
    (m) => !m.preciosPorCiudad?.some((p) => p.ciudad === ciudadBase));
  const planBase = sinPrecioEnBase.length === 0 ? calcularPlan(r, unidadesPlan, ciudadBase) : null;
  const plan = compraEnBase && planBase ? planBase : planOptimo;
  const lineasPrecioViejo = plan.lineas.filter((l) => esPrecioViejo(l.edadHoras));

  // Por cada ciudad externa del plan óptimo: ahorro frente a comprar eso
  // mismo en la base y tiempo de viaje ida y vuelta.
  const ciudadesExternas = [...new Set(planOptimo.lineas.map((l) => l.ciudad).filter((c) => c !== ciudadBase))];
  const claveViajes = `${ciudadBase}|${ciudadesExternas.join(",")}`;
  useEffect(() => {
    let cancelado = false;
    for (const ciudad of ciudadesExternas) {
      if (viajes[`${ciudadBase}->${ciudad}`] !== undefined) continue;
      fetch(`/api/routes?origen=${encodeURIComponent(ciudadBase)}&destino=${encodeURIComponent(ciudad)}&modo=segura&velocidad=normal`)
        .then((res) => res.json())
        .then((datos) => {
          if (cancelado) return;
          const valor = datos?.ok && datos.ruta?.resumen
            ? { minutos: datos.ruta.resumen.minutosEstimados as number, zonas: datos.ruta.resumen.zonas as number, rojas: datos.ruta.resumen.zonasRojasONegras as number }
            : null;
          setViajes((prev) => ({ ...prev, [`${ciudadBase}->${ciudad}`]: valor }));
        })
        .catch(() => { if (!cancelado) setViajes((prev) => ({ ...prev, [`${ciudadBase}->${ciudad}`]: null })); });
    }
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveViajes]);

  const desvios = ciudadesExternas.map((ciudad) => {
    const lineas = planOptimo.lineas.filter((l) => l.ciudad === ciudad);
    let costeBase: number | null = 0;
    for (const l of lineas) {
      const p = r.materiales.find((m) => m.id === l.id)?.preciosPorCiudad?.find((x) => x.ciudad === ciudadBase);
      if (!p) { costeBase = null; break; }
      costeBase += l.compra * p.precio;
    }
    const costeFuera = lineas.reduce((s, l) => s + l.subtotal, 0);
    const ahorro = costeBase !== null ? costeBase - costeFuera : null;
    const viaje = viajes[`${ciudadBase}->${ciudad}`];
    const minutosIdaVuelta = viaje ? viaje.minutos * 2 : null;
    const plataPorMinuto = ahorro !== null && minutosIdaVuelta ? ahorro / minutosIdaVuelta : null;
    const noCompensa = ahorro !== null && (
      ahorro <= 0
      || (costeBase !== null && costeBase > 0 && ahorro < AHORRO_MIN_PCT * costeBase)
      || (plataPorMinuto !== null && plataPorMinuto < PLATA_POR_MINUTO_MIN)
    );
    return { ciudad, lineas, costeFuera, costeBase, ahorro, viaje, minutosIdaVuelta, plataPorMinuto, noCompensa };
  });
  const ahorroTotalDesvios = desvios.every((d) => d.ahorro !== null)
    ? desvios.reduce((s, d) => s + (d.ahorro ?? 0), 0) : null;
  const minutosTotalViajes = desvios.every((d) => d.minutosIdaVuelta !== null)
    ? desvios.reduce((s, d) => s + (d.minutosIdaVuelta ?? 0), 0) : null;

  // --- Reparto de venta entre mercados -------------------------------------
  // Todas las ciudades + Black Market con su precio (orden en ciudades,
  // instantáneo en BM, ya capado contra su media local), volumen/día y
  // campo de cantidad. Por defecto todo en la mejor opción; el usuario
  // reparte como quiera y el cálculo usa ese reparto.
  const MERCADOS_REPARTO = ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien", "Black Market"];
  const cantidadReparto = (ciudad: string) =>
    repartoManual ? (repartoManual[ciudad] ?? 0) : ciudad === r.venta.ciudad ? plan.unidades : 0;
  const filasReparto = MERCADOS_REPARTO.map((ciudad) => {
    const opcion = r.mercadosVenta?.find((m) => m.ciudad === ciudad)
      ?? (ciudad === r.venta.ciudad
        ? { ...r.venta, conCalidadEsperada: Boolean(r.venta.calidadEsperada) }
        : null);
    const volumen = r.volumenPorMercado?.find((m) => m.ciudad === ciudad)?.volumenDiario
      ?? (ciudad === r.venta.ciudad ? r.volumenDiario : null);
    const cantidad = cantidadReparto(ciudad);
    return {
      ciudad, opcion, volumen, cantidad,
      ingresos: opcion ? opcion.ingresoNeto * cantidad : 0,
      dias: cantidad > 0 && volumen !== null && volumen > 0 ? cantidad / volumen : null,
    };
  });
  const sumaReparto = filasReparto.reduce((sum, f) => sum + f.cantidad, 0);
  const ingresosReparto = filasReparto.reduce((sum, f) => sum + f.ingresos, 0);
  const beneficioReparto = ingresosReparto - plan.inversion;
  const diasReparto = filasReparto.reduce<number | null>(
    (max, f) => (f.dias !== null ? Math.max(max ?? 0, f.dias) : max), null);
  const sinVolumenReparto = filasReparto.filter((f) => f.cantidad > 0 && (f.volumen === null || f.volumen === 0));
  const ponerCantidadReparto = (ciudad: string, valor: number) => {
    const base: Record<string, number> = {};
    for (const f of filasReparto) base[f.ciudad] = f.cantidad;
    base[ciudad] = Math.max(0, Math.floor(valor) || 0);
    setRepartoManual(base);
  };
  // Reparte las unidades del plan en proporción al volumen de cada
  // mercado con precio (redondeo por resto mayor para que sume exacto).
  const repartirProporcional = (pesos: { ciudad: string; peso: number }[]) => {
    const totalPeso = pesos.reduce((sum, p) => sum + p.peso, 0);
    if (totalPeso <= 0 || plan.unidades <= 0) { setRepartoManual(null); return; }
    const exactas = pesos.map((p) => ({ ciudad: p.ciudad, exacta: (plan.unidades * p.peso) / totalPeso }));
    const reparto: Record<string, number> = {};
    let asignadas = 0;
    for (const e of exactas) { reparto[e.ciudad] = Math.floor(e.exacta); asignadas += reparto[e.ciudad]; }
    exactas.sort((a, b) => (b.exacta % 1) - (a.exacta % 1));
    for (let i = 0; asignadas < plan.unidades && exactas.length > 0; i = (i + 1) % exactas.length) {
      reparto[exactas[i].ciudad]++; asignadas++;
    }
    setRepartoManual(reparto);
  };
  const repartirSegunVolumen = () =>
    repartirProporcional(filasReparto
      // Automático solo entre precios frescos; usar uno viejo es
      // decisión manual del usuario, no de este botón.
      .filter((f) => f.opcion && !f.opcion.precioViejo && f.volumen !== null && f.volumen > 0)
      .map((f) => ({ ciudad: f.ciudad, peso: f.volumen as number })));
  const ajustarRepartoAlTotal = () =>
    repartirProporcional(filasReparto.filter((f) => f.cantidad > 0).map((f) => ({ ciudad: f.ciudad, peso: f.cantidad })));

  const porCiudad = new Map<string, LineaCompra[]>();
  for (const l of plan.lineas) {
    if (!porCiudad.has(l.ciudad)) porCiudad.set(l.ciudad, []);
    porCiudad.get(l.ciudad)!.push(l);
  }

  const textoLista = () => {
    const lineasTxt: string[] = [
      `Plan de crafteo: ${fmt(plan.unidades)}× ${r.nombreEs || r.nombre} T${r.tier}${r.enchant ? `.${r.enchant}` : ""}`,
      `Craftear en ${r.ciudadCrafteo} (retorno ${(r.retorno * 100).toFixed(1)}%) · mejor venta: ${etiquetaVenta(r.venta)} a ${fmt(r.venta.precio)}${r.venta.calidadEsperada ? " (precio esperado según calidad al craftear, estimación)" : ""}`,
      `Reparto de venta (${fmt(sumaReparto)} de ${fmt(plan.unidades)} ud):`,
      ...filasReparto.filter((f) => f.cantidad > 0).map((f) =>
        `  ${fmt(f.cantidad)}× en ${etiquetaVenta({ ciudad: f.ciudad })} a ${f.opcion ? fmt(f.opcion.precio) : "sin precio"} (${edadTxt(f.opcion?.edadHoras ?? null)}${f.opcion?.precioViejo ? ", ⚠️ precio viejo: confírmalo en el juego" : ""}${f.opcion?.precioMercadoFino ? ", ⚠️ mercado fino, precio capado" : ""}) = ${fmt(f.ingresos)} netos${f.dias !== null ? ` · ~${f.dias.toFixed(1)} días según volumen ${fmt(f.volumen ?? 0)}/día` : " · sin volumen registrado"}`),
      "",
      `Lista de compra: cantidades A COMPRAR ya descontando el retorno esperado del ${(r.retorno * 100).toFixed(1)}% en ${r.ciudadCrafteo}${r.esEspecialidad ? " (especialidad)" : ""}${perfil.usarFoco ? " con foco" : " sin foco"}${r.bonus.diario > 0 ? ` y bono diario +${r.bonus.diario}%` : ""}:`,
    ];
    for (const [ciudad, ls] of porCiudad) {
      lineasTxt.push(`— ${ciudad}:`);
      for (const l of ls) lineasTxt.push(
        `  [ ] A COMPRAR ${fmt(l.compra)}× ${l.nombre} a ${fmt(l.precio)} (${edadTxt(l.edadHoras)}${esPrecioViejo(l.edadHoras) ? ", ⚠️ precio viejo: confírmalo en el juego, la orden puede ya no estar" : ""}) = ${fmt(l.subtotal)}` +
        (l.retornable
          ? ` (necesita ${fmt(l.bruta)} en total, retorno esperado ${fmt(l.retornoEsperado)})`
          : ` (sin retorno${l.artefacto ? ", artefacto" : ""})`),
      );
    }
    if (desvios.length > 0 && !compraEnBase) {
      lineasTxt.push(
        "",
        `Viajes de compra (base: ${ciudadBase}): ${desvios.map((d) => `${d.ciudad}${d.minutosIdaVuelta !== null ? ` ~${fmt(d.minutosIdaVuelta)} min ida y vuelta` : " sin ruta a montura"}${d.ahorro !== null ? `, ahorras ${fmt(d.ahorro)}${d.noCompensa ? " (no compensa el viaje)" : ""}` : ""}`).join(" · ")}${ahorroTotalDesvios !== null ? ` · ahorro total frente a comprar todo en ${ciudadBase}: ${fmt(ahorroTotalDesvios)}` : ""}${minutosTotalViajes !== null ? ` · tiempo total estimado ~${fmt(minutosTotalViajes)} min` : ""}.`,
      );
    }
    if (compraEnBase && planBase) {
      lineasTxt.push("", `Compra simplificada: todo en ${ciudadBase} (${fmt(planBase.costeCompra - planOptimo.costeCompra)} más que comprando en la ciudad más barata de cada material, sin viajes).`);
    }
    lineasTxt.push(
      "",
      `Compra total: ${fmt(plan.costeCompra)} · tarifa estación: ${fmt(plan.tarifaTotal)}${plan.recetaTotal > 0 ? ` · plata de receta: ${fmt(plan.recetaTotal)}` : ""} · inversión: ${fmt(plan.inversion)}`,
      perfil.usarFoco ? `Foco total: ${fmt(plan.focoTotal)}` : "Sin foco",
      `Ingresos tras impuestos (reparto): ${fmt(ingresosReparto)} · beneficio: ${fmt(beneficioReparto)} (${fmt(plan.unidades > 0 ? beneficioReparto / plan.unidades : 0)}/ud crafteada, ROI ${(plan.inversion > 0 ? (beneficioReparto / plan.inversion) * 100 : 0).toFixed(0)}%)`,
      "El retorno es probabilístico: compra neta esperada reutilizando lo devuelto; artefactos sin retorno.",
      ...(cantidadReparto("Black Market") > 0
        ? ["Ojo: vender en Black Market exige transportar a Caerleon por zonas rojas (riesgo full loot)."]
        : []),
    );
    return lineasTxt.join("\n");
  };

  const copiar = async () => {
    const texto = textoLista();
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado("Lista copiada.");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = texto; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
      setCopiado("Lista copiada.");
    }
  };
  return (
    <div className="plan">
      <div className="row">
        <strong>Plan de crafteo</strong>
        <span className="muted">solo esta visita, no se guarda</span>
      </div>
      <AvisoLiquidez r={r} />
      <div className="plan-modos" role="group" aria-label="Modo del plan">
        <button className={modo === "cantidad" ? "" : "secundario"} onClick={() => setModo("cantidad")}>Cantidad</button>
        <button className={modo === "auto" ? "" : "secundario"} onClick={() => setModo("auto")}>Con mi capital y foco</button>
      </div>
      {modo === "cantidad" ? (
        <>
          <label>Unidades a craftear</label>
          <input type="number" min={1} value={cantidad}
            onChange={(e) => setCantidad(Math.max(0, Math.floor(Number(e.target.value)) || 0))} />
        </>
      ) : (
        <p className="muted">
          Máximo viable: <strong>{fmt(unidadesAuto)} ud</strong>
          {limitante && <> (limita: {limitante.factor})</>} con capital {fmt(perfil.capital)}
          {perfil.usarFoco && <>, foco {fmt(perfil.focoDisponible)}</>}
          {r.volumenDiario !== null && <> y volumen {fmt(r.volumenDiario)}/día en {etiquetaVenta(r.venta)}</>}.
        </p>
      )}
      {plan.unidades === 0 ? (
        <p className="muted">Con esos límites no sale ni una unidad. Sube el capital/foco en «Mi perfil» o usa el modo Cantidad.</p>
      ) : (
        <>
          <p className="muted">
            {plan.porCrafteo > 1 && <>{fmt(plan.crafteos)} crafteos de {plan.porCrafteo} = </>}
            <strong>{fmt(plan.unidades)} ud</strong> en {r.ciudadCrafteo} (retorno {(r.retorno * 100).toFixed(1)}%
            {r.bonus.diario > 0 && <>, incluye bono diario +{r.bonus.diario}%</>}) ·
            vender en {etiquetaVenta(r.venta)} a {fmt(r.venta.precio)}{r.venta.calidadEsperada && <> esperado según calidad</>} ({edadTxt(r.venta.edadHoras)}),
            neto {fmt(r.venta.ingresoNeto)}/ud tras impuesto {(r.venta.impuesto ?? 0) * 100}%
            {r.venta.setup ? ` + orden ${((r.venta.setup ?? 0) * 100).toFixed(1)}%` : ""}.
          </p>
          <h3>Reparto de venta</h3>
          <p className="muted">Pon cuántas quieres vender en cada mercado y el cálculo usa ese reparto. Precio de orden en ciudades y venta instantánea en Black Market, ya capado contra la media local si es mercado fino. Los mercados con precio viejo también se pueden usar aquí, con aviso y su antigüedad; solo se bloquea un mercado si nunca se registró precio. Por defecto, todo en la mejor opción ({etiquetaVenta(r.venta)}).</p>
          <div className="plan-modos">
            <button className="secundario" onClick={() => setRepartoManual(null)}>Todo en la mejor opción</button>
            <button className="secundario" onClick={repartirSegunVolumen}>Repartir según volumen</button>
            {sumaReparto !== plan.unidades && sumaReparto > 0 && (
              <button className="secundario" onClick={ajustarRepartoAlTotal}>Ajustar al total ({fmt(plan.unidades)} ud)</button>
            )}
          </div>
          {filasReparto.map((f) => (
            <div className="reparto-fila" key={f.ciudad}>
              <span className="reparto-info">
                <strong>{etiquetaVenta({ ciudad: f.ciudad })}</strong>
                {f.ciudad === r.venta.ciudad && <> · mejor precio</>}<br />
                {f.opcion ? (
                  <span className="muted">
                    {fmt(f.opcion.precio)}{f.opcion.conCalidadEsperada ? " esperado" : ""} ({edadTxt(f.opcion.edadHoras)})
                    {f.opcion.precioViejo && <> · ⚠️ precio viejo, confírmalo en el juego</>}
                    {f.opcion.precioMercadoFino
                      ? <> · ⚠️ mercado fino, precio capado{f.opcion.precioOriginal ? <> (orden a {fmt(f.opcion.precioOriginal)})</> : null}</>
                      : f.opcion.precioAjustado && <> · precio capado por estabilidad</>}
                    {" "}· neto {fmt(f.opcion.ingresoNeto)}/ud tras impuesto {((f.opcion.impuesto ?? 0) * 100).toFixed(0)}%{f.opcion.setup ? ` + orden ${(f.opcion.setup * 100).toFixed(1)}%` : ""}
                    {" "}· vende {f.volumen !== null ? fmt(f.volumen) : "?"}/día
                    {f.cantidad > 0 && <> · ingresos {fmt(f.ingresos)}{f.dias !== null ? <> · ~{f.dias.toFixed(1)} días</> : <> · sin volumen registrado</>}</>}
                    {f.volumen !== null && f.cantidad > f.volumen && f.cantidad > 0 && <> · ⚠️ supera el volumen de un día</>}
                  </span>
                ) : <span className="muted">sin precio registrado en este mercado</span>}
              </span>
              <input className="reparto-cantidad" type="number" min={0} inputMode="numeric"
                aria-label={`Unidades a vender en ${f.ciudad}`}
                value={f.cantidad} disabled={!f.opcion}
                onChange={(e) => ponerCantidadReparto(f.ciudad, Number(e.target.value))} />
            </div>
          ))}
          <p className="muted">
            Repartidas <strong>{fmt(sumaReparto)}</strong> de {fmt(plan.unidades)} ud ·
            ingresos netos del reparto <strong>{fmt(ingresosReparto)}</strong> ·
            beneficio <strong className={beneficioReparto >= 0 ? "pos" : "neg"}>{beneficioReparto >= 0 ? "+" : ""}{fmt(beneficioReparto)}</strong>
            {" "}({fmt(plan.unidades > 0 ? beneficioReparto / plan.unidades : 0)}/ud crafteada)
            {repartoManual && <> · frente a todo en {etiquetaVenta(r.venta)}: {beneficioReparto - plan.beneficio >= 0 ? "+" : ""}{fmt(beneficioReparto - plan.beneficio)}</>}
            {diasReparto !== null && <> · mercado más lento ~{diasReparto.toFixed(1)} días</>}.
          </p>
          {filasReparto.some((f) => f.cantidad > 0 && f.opcion?.precioViejo) && (
            <div className="aviso">⚠️ Parte del reparto usa precio viejo en {filasReparto.filter((f) => f.cantidad > 0 && f.opcion?.precioViejo).map((f) => `${etiquetaVenta({ ciudad: f.ciudad })} (${edadTxt(f.opcion?.edadHoras ?? null)})`).join(", ")}: supera la antigüedad máxima de tu perfil y la orden puede ya no estar. Confírmalo en el juego; el beneficio de esa parte puede cambiar.</div>
          )}
          {sumaReparto !== plan.unidades && (
            <div className="aviso">⚠️ El reparto suma {fmt(sumaReparto)} ud y el plan craftea {fmt(plan.unidades)}: {sumaReparto < plan.unidades
              ? <>quedan {fmt(plan.unidades - sumaReparto)} ud sin vender en el cálculo (su coste sí cuenta).</>
              : <>sobran {fmt(sumaReparto - plan.unidades)} ud que no crafteas.</>} Ajusta las cantidades o pulsa «Ajustar al total».</div>
          )}
          <h3>Viajes de compra</h3>
          {desvios.length === 0 ? (
            <p className="muted">Todo se compra en {ciudadBase}, la ciudad base: sin viajes.</p>
          ) : (
            <>
              <p className="muted">
                Ciudad base: <strong>{ciudadBase}</strong>{ciudadBase !== r.ciudadCrafteo && <> (crafteas en {r.ciudadCrafteo}; es la ciudad única más barata para comprar todo)</>}.
                Comprando fuera ahorras{ahorroTotalDesvios !== null ? <> <strong>{fmt(ahorroTotalDesvios)}</strong> frente a comprarlo todo en {ciudadBase}</> : <> una cantidad no calculable (falta precio en {ciudadBase} de algún material)</>}
                {minutosTotalViajes !== null && <>, con ~<strong>{fmt(minutosTotalViajes)} min</strong> de viaje en total (ida y vuelta a cada ciudad, montura normal, ruta segura; encadenando ciudades puede ser menos)</>}.
                {" "}Marcamos «no compensa» si el ahorro es menor del {(AHORRO_MIN_PCT * 100).toFixed(0)}% o rinde menos de {fmt(PLATA_POR_MINUTO_MIN)} plata/min de viaje.
              </p>
              {desvios.map((d) => (
                <div className="reparto-fila" key={d.ciudad}>
                  <span className="reparto-info">
                    <strong>{d.ciudad}</strong> · {d.lineas.map((l) => l.nombre).join(", ")}: {fmt(d.costeFuera)}
                    {d.costeBase !== null
                      ? <> frente a {fmt(d.costeBase)} en {ciudadBase} · ahorras <strong>{fmt(d.ahorro ?? 0)}</strong>{d.costeBase > 0 && <> ({(((d.ahorro ?? 0) / d.costeBase) * 100).toFixed(1)}%)</>}</>
                      : <> · sin precio en {ciudadBase} para comparar</>}
                    <br />
                    <span className="muted">
                      {d.viaje === undefined
                        ? "calculando tiempo de viaje…"
                        : d.viaje === null
                          ? "sin ruta fija a montura desde la base (p. ej. Brecilien: travel planner)"
                          : `~${fmt(d.minutosIdaVuelta ?? 0)} min ida y vuelta (${d.viaje.zonas} zonas${d.viaje.rojas > 0 ? `, ${d.viaje.rojas} rojas/negras` : ""})${d.plataPorMinuto !== null ? ` · ${fmt(d.plataPorMinuto)} plata/min` : ""}`}
                      {d.noCompensa && <> · ⚠️ <strong>no compensa el viaje: cómpralo en {ciudadBase} por +{fmt(d.ahorro ?? 0)}</strong></>}
                    </span>
                  </span>
                </div>
              ))}
              <div className="plan-modos">
                {planBase ? (
                  compraEnBase ? (
                    <button className="secundario" onClick={() => setCompraEnBase(false)}>Volver a comprar en la ciudad más barata</button>
                  ) : (
                    <button className="secundario" onClick={() => setCompraEnBase(true)}>
                      Comprar todo en {ciudadBase} (+{fmt(planBase.costeCompra - planOptimo.costeCompra)}, sin viajes)
                    </button>
                  )
                ) : (
                  <span className="muted">No se puede comprar todo en {ciudadBase}: sin precio registrado ahí de {sinPrecioEnBase.map((m) => nombreMaterial(m.id, m.nombreEs)).join(", ")}.</span>
                )}
              </div>
              {compraEnBase && planBase && (
                <div className="aviso">Compra simplificada activa: la lista, la inversión ({fmt(plan.inversion)}) y el beneficio ya usan precios de {ciudadBase} para todo. Pagas {fmt(planBase.costeCompra - planOptimo.costeCompra)} más que en la compra óptima y te ahorras los viajes.</div>
              )}
            </>
          )}
          <h3>Lista de compra por ciudad</h3>
          {[...porCiudad.entries()].map(([ciudad, ls]) => (
            <div key={ciudad}>
              <div className="row"><strong>{ciudad}</strong>
                <span className="muted">subtotal {fmt(ls.reduce((s, l) => s + l.subtotal, 0))}</span></div>
              {ls.map((l) => (
                <label className="compra" key={l.id}>
                  <input type="checkbox" checked={Boolean(marcadas[l.id])}
                    onChange={(e) => setMarcadas({ ...marcadas, [l.id]: e.target.checked })} />
                  <IconoObjeto id={l.id} nombre={l.nombre} tam={26} />
                  <span className={marcadas[l.id] ? "comprado" : ""}>
                    <strong>A COMPRAR {fmt(l.compra)}× {l.nombre}</strong> a {fmt(l.precio)} ({edadTxt(l.edadHoras)}{esPrecioViejo(l.edadHoras) && <> · ⚠️ precio viejo</>}) = {fmt(l.subtotal)}
                    <br /><span className="muted">
                      {l.retornable
                        ? <>bruta necesaria {fmt(l.bruta)} − retorno esperado {fmt(l.retornoEsperado)} ({(r.retorno * 100).toFixed(1)}%) = a comprar {fmt(l.compra)}</>
                        : <>sin retorno{l.artefacto ? " (artefacto)" : ""}: a comprar {fmt(l.compra)}</>}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          ))}
          <p className="muted">Las cantidades «A COMPRAR» ya descuentan el retorno esperado de tu perfil en {r.ciudadCrafteo} ({(r.retorno * 100).toFixed(1)}%{r.esEspecialidad ? ", especialidad" : ""}{perfil.usarFoco ? ", con foco" : ", sin foco"}{r.bonus.diario > 0 ? `, bono diario +${r.bonus.diario}%` : ""}): compras para {fmt(plan.unidades)} ud reutilizando lo devuelto, no para craftear de más. El retorno es probabilístico, así que puede sobrar o faltar alguna unidad; los artefactos no retornan nunca.</p>
          <div className="plan-resumen">
            <span>Compra <strong>{fmt(plan.costeCompra)}</strong></span>
            <span>Tarifa estación <strong>{fmt(plan.tarifaTotal)}</strong></span>
            {plan.recetaTotal > 0 && <span>Plata receta <strong>{fmt(plan.recetaTotal)}</strong></span>}
            <span>Inversión <strong>{fmt(plan.inversion)}</strong></span>
            {perfil.usarFoco && <span>Foco <strong>{fmt(plan.focoTotal)}</strong></span>}
            <span>Ingresos (reparto) <strong>{fmt(ingresosReparto)}</strong></span>
            <span>Beneficio <strong className={beneficioReparto >= 0 ? "pos" : "neg"}>{beneficioReparto >= 0 ? "+" : ""}{fmt(beneficioReparto)}</strong> ({fmt(plan.unidades > 0 ? beneficioReparto / plan.unidades : 0)}/ud crafteada)</span>
            <span>ROI <strong>{(plan.inversion > 0 ? (beneficioReparto / plan.inversion) * 100 : 0).toFixed(0)}%</strong></span>
          </div>
          {lineasPrecioViejo.length > 0 && (
            <div className="aviso">⚠️ Precio viejo en {lineasPrecioViejo.map((l) => `${l.nombre} en ${l.ciudad} (${edadTxt(l.edadHoras)})`).join(", ")}: la orden puede haberse vendido ya y el precio real ser otro. Confírmalo en el juego antes de comprar; la inversión y el beneficio pueden cambiar.</div>
          )}
          {diasReparto !== null && diasReparto > 1 && (
            <div className="aviso">⚠️ Con este reparto, el mercado más lento tardaría ~{diasReparto.toFixed(1)} días en absorber su parte (volumen medio 7 días). Reparte más hacia mercados con más volumen si quieres vender antes.</div>
          )}
          {sinVolumenReparto.length > 0 && (
            <div className="aviso">⚠️ Sin ventas registradas en 7 días en {sinVolumenReparto.map((f) => etiquetaVenta({ ciudad: f.ciudad })).join(", ")}: no hay estimación de días de venta ahí y puede que no se coloque.</div>
          )}
          {modo === "cantidad" && plan.inversion > perfil.capital && (
            <div className="aviso">⚠️ La inversión ({fmt(plan.inversion)}) supera tu capital del perfil ({fmt(perfil.capital)}).</div>
          )}
          {modo === "cantidad" && perfil.usarFoco && plan.focoTotal > perfil.focoDisponible && (
            <div className="aviso">⚠️ Necesitas {fmt(plan.focoTotal)} de foco y en el perfil tienes {fmt(perfil.focoDisponible)}.</div>
          )}
          {cantidadReparto("Black Market") > 0 && <div className="aviso">⚠️ Parte de la venta es en Black Market (instantánea): hay que transportar a Caerleon cruzando zonas rojas, riesgo full loot no descontado.</div>}
          {beneficioReparto < 0 && <div className="aviso">⚠️ Con estos precios y este reparto el plan pierde plata.</div>}
          <div className="row">
            <button className="secundario" onClick={copiar}>Copiar lista</button>
            {copiado && <span className="muted">{copiado}</span>}
          </div>
        </>
      )}
    </div>
  );
}


function DetalleResultado({ r, perfil }: { r: Resultado; perfil: Perfil }) {
  const [planAbierto, setPlanAbierto] = useState(false);
  return (
    <div className="muted">
      <AvisoLiquidez r={r} />
      Craftear en {r.ciudadCrafteo}{r.esEspecialidad ? " (especialidad)" : ""} · retorno {(r.retorno * 100).toFixed(1)}% (bono {r.bonus.total}: base {r.bonus.base} + especialidad {r.bonus.especialidad} + foco {r.bonus.foco} + diario {r.bonus.diario})<br />
      Coste/ud {fmt(r.costeUnidad)}{r.costeMateriales !== undefined && <> (materiales {fmt(r.costeMateriales)} + tarifa estación {fmt(r.tarifaEstacion)})</>} · ROI {(r.roi * 100).toFixed(0)}%<br />
      Vender en {etiquetaVenta(r.venta)} a {fmt(r.venta.precio)}{r.venta.calidadEsperada && <> esperado según calidad</>}{r.venta.precioMercadoFino ? <> · ⚠️ precio muy por encima de la media, mercado fino (capado contra la media local de 7 días y el resto de ciudades{r.venta.precioOriginal ? <>, orden a {fmt(r.venta.precioOriginal)}</> : null})</> : r.venta.precioAjustado && <> · precio capado por estabilidad{r.venta.precioOriginal ? <> (orden a {fmt(r.venta.precioOriginal)})</> : null}</>} ({edadTxt(r.venta.edadHoras)}), neto {fmt(r.venta.ingresoNeto)}
      {r.venta.impuesto !== undefined && <> tras impuesto {(r.venta.impuesto * 100).toFixed(0)}%{r.venta.setup ? ` + orden ${(r.venta.setup * 100).toFixed(1)}%` : ""}</>}
      {r.volumenDiario !== null && <> · vende {fmt(r.volumenDiario)}/día en {etiquetaVenta(r.venta)}{r.volumenTotalMercados != null && r.volumenTotalMercados !== r.volumenDiario && <> · {fmt(r.volumenTotalMercados)}/día entre todos los mercados</>} · media 7 días, todas las calidades</>}<br />
      {r.venta.calidadEsperada && (
        <>Calidad esperada al craftear (estimación, {fmt(r.venta.calidadEsperada.puntos)} puntos de calidad): precio esperado {fmt(r.venta.precio)} frente a {fmt(r.venta.calidadEsperada.precioNormal)} en Normal.{" "}
          {r.venta.calidadEsperada.calidades.map((c) => (
            <span className="material" key={c.calidad}>
              {c.nombre} {(c.probabilidad * 100).toFixed(c.probabilidad < 0.01 ? 2 : 1)}% a {fmt(c.precio)}
              {c.precioOriginal !== null ? <> ({edadTxt(c.edadHoras)})</> : <> (sin precio fresco: valorado como la calidad inferior)</>}
              {c.precioMercadoFino ? <> · ⚠️ precio muy por encima de la media, mercado fino (precio capado)</> : c.precioAjustado && <> · precio capado por estabilidad</>}
            </span>
          ))}
          <br /></>
      )}
      {r.venta.alternativa && (
        <>Comparativa de venta: <strong>{etiquetaVenta(r.venta)}</strong> neto {fmt(r.venta.ingresoNeto)}/ud
        {" "}frente a {etiquetaVenta(r.venta.alternativa)} a {fmt(r.venta.alternativa.precio)} ({edadTxt(r.venta.alternativa.edadHoras)}),
        neto {fmt(r.venta.alternativa.ingresoNeto)}/ud{r.venta.alternativa.setup ? " tras impuesto y orden" : " tras solo impuesto"}{r.venta.alternativa.precioMercadoFino && <> · ⚠️ precio muy por encima de la media, mercado fino (precio capado)</>}.
        Gana {etiquetaVenta(r.venta)}.<br /></>
      )}
      {r.venta.esBlackMarket && <span className="aviso">⚠️ Vender en Black Market exige transportar a Caerleon cruzando zonas rojas (riesgo full loot); ese riesgo no está descontado del beneficio.<br /></span>}
      Potencial {fmt(r.potencialDiario)} plata/día con {fmt(r.unidadesPotenciales)} ud/día (limita: {r.factorLimitante})<br />
      {r.volumenPorMercado && (
        <>
          Ventas/día por mercado (media 7 días):{" "}
          {[...r.volumenPorMercado].sort((a, b) => b.volumenDiario - a.volumenDiario).map((m) => (
            <span className="material" key={m.ciudad}>
              {m.ciudad === r.venta.ciudad ? <strong>{m.ciudad} {fmt(m.volumenDiario)}</strong> : <>{m.ciudad} {fmt(m.volumenDiario)}</>}
            </span>
          ))}
          {r.volumenTotalMercados != null && <><br />Total entre todos los mercados: <strong>{fmt(r.volumenTotalMercados)}/día</strong> (el potencial se calcula con {etiquetaVenta(r.venta)})</>}
          <br />
        </>
      )}
      {perfil.usarFoco && <>Foco/ud <strong>{fmt(r.focoReal)}</strong>{r.focoBaseUnidad !== undefined && r.focoBaseUnidad > r.focoReal + 0.5 && <> (base {fmt(r.focoBaseUnidad)}, tu maestría/especialización lo baja)</>}{r.plataPorFoco !== null && <> · <strong>{r.plataPorFoco.toFixed(1)} plata por foco</strong></>}{r.focoReal > 0 && <> · con tu foco ({fmt(perfil.focoDisponible)}) crafteas {fmt(Math.floor(perfil.focoDisponible / r.focoReal))} ud</>}<br />
      <span>La especialización baja el foco que gastas y, con la calidad esperada activada, sube la probabilidad de calidades mejores y el precio esperado; el retorno no cambia.</span><br /></>}
      Materiales: {r.materiales.map((m) => (
        <span className="material" key={m.id}><IconoObjeto id={m.id} nombre={m.nombreEs || m.id} tam={22} /> {m.cantidadPorUnidad}× {nombreMaterial(m.id, m.nombreEs)} en {m.ciudadCompra}
          {m.precioUnitario !== undefined && <> a {fmt(m.precioUnitario)}</>} ({edadTxt(m.edadHoras)}{esPrecioViejo(m.edadHoras) && <> · ⚠️ precio viejo, confírmalo en el juego</>}) · neto {fmt(m.costeNeto)}{m.retornable === false ? " · sin retorno" : ""}</span>
      ))}
      {r.avisos.length > 0 && <><br />⚠️ {r.avisos.join(" ")}</>}
      <br />
      <button className="secundario" onClick={() => setPlanAbierto(!planAbierto)}>
        {planAbierto ? "Cerrar plan" : "Plan de crafteo y lista de compra"}
      </button>
      {planAbierto && <PlanCrafteo r={r} perfil={perfil} />}
    </div>
  );
}

type Sugerencia = { id: string; nombre: string; nombreEs: string; tier: number; enchant: number; categoria: string; refinado: boolean };
type CalculoBuscado = {
  calculable: boolean; rentable?: boolean; motivo?: string; avisos?: string[];
  item: { id: string; nombre: string; nombreEs: string; tier: number; enchant: number; categoria: string };
  resultado?: Resultado;
  preciosCrudos?: { id: string; nombreEs: string | null; esElObjeto: boolean; porCiudad: { ciudad: string; ventaMin: number; ventaEdadHoras: number | null; compraMax: number }[] }[];
  preciosLeidosEn?: string;
};

export default function Home() {
  const [tab, setTab] = useState<"craftear" | "estudiar" | "rutas" | "perfil">("craftear");
  const [perfil, setPerfil] = useState<Perfil>(PERFIL_POR_DEFECTO);
  const [aviso, setAviso] = useState("");
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [info, setInfo] = useState("Cargando ranking con precios reales…");
  const [orden, setOrden] = useState("potencialDiario");
  const [cargando, setCargando] = useState(false);
  const [ultima, setUltima] = useState<Date | null>(null);
  const [cuentaAtras, setCuentaAtras] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [itemBuscadoId, setItemBuscadoId] = useState<string | null>(null);
  const [calculoBuscado, setCalculoBuscado] = useState<CalculoBuscado | null>(null);
  const [estadoBuscado, setEstadoBuscado] = useState("");
  const itemBuscadoRef = useRef<string | null>(null);
  const busquedaSeq = useRef(0);
  const enCurso = useRef(false);
  const limiteRef = useRef<number>(0);
  const perfilRef = useRef(perfil); perfilRef.current = perfil;
  const ordenRef = useRef(orden); ordenRef.current = orden;
  // 15 min por defecto; ?refrescoSegundos=20 solo para probar el mecanismo.
  const intervaloMs = useRef(15 * 60 * 1000);
  useEffect(() => {
    const seg = Number(new URLSearchParams(location.search).get("refrescoSegundos"));
    if (seg >= 10 && seg <= 3600) intervaloMs.current = seg * 1000;
  }, []);

  const calcularBuscado = useCallback(async (id: string, p: Perfil) => {
    setEstadoBuscado("Calculando con precios reales…");
    try {
      const r = await fetch("/api/buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, id }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setCalculoBuscado(d);
      setEstadoBuscado(d.preciosLeidosEn ? `Precios leídos a las ${new Date(d.preciosLeidosEn).toLocaleTimeString("es-ES")}.` : "");
    } catch (e) {
      setEstadoBuscado(`Error: ${(e as Error).message}`);
    }
  }, []);

  const cargarRanking = useCallback(async (p: Perfil, ord: string) => {
    if (enCurso.current) return; // sin solapar peticiones
    enCurso.current = true;
    setCargando(true);
    try {
      const r = await fetch("/api/ranking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, filtros: { orden: ord, limite: 40 } }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setResultados(d.resultados);
      if (itemBuscadoRef.current) calcularBuscado(itemBuscadoRef.current, p);
      const leidos = d.preciosLeidosEn ? new Date(d.preciosLeidosEn) : new Date(d.generadoEn);
      setUltima(leidos);
      limiteRef.current = Date.now() + intervaloMs.current;
      const bonos = (d.bonoDiario?.bonos ?? []).map((b: { nombreOriginal?: string; categoria: string; valor: number }) => `+${b.valor}% ${b.nombreOriginal ?? b.categoria}`).join(" · ");
      setInfo(`Precios AODP (${p.servidor}) leídos ${new Date(d.generadoEn).toLocaleTimeString("es-ES")}, refresco cada 15 min. ${d.estadisticas.candidatos} candidatos.${bonos ? ` Bono diario hoy: ${bonos}.` : ""}${d.avisos?.length ? " " + d.avisos.join(" ") : ""}`);
    } catch (e) {
      setInfo(`Error: ${(e as Error).message}`);
      limiteRef.current = Date.now() + 60 * 1000; // reintento en 1 min
    }
    enCurso.current = false;
    setCargando(false);
  }, [calcularBuscado]);

  const alEscribirBusqueda = (texto: string) => {
    setBusqueda(texto);
    const seq = ++busquedaSeq.current;
    if (texto.trim().length < 2) { setSugerencias([]); return; }
    setBuscando(true);
    setTimeout(async () => {
      if (seq !== busquedaSeq.current) return; // tecleo más nuevo manda
      try {
        const r = await fetch(`/api/buscar?q=${encodeURIComponent(texto)}&limite=12`);
        const d = await r.json();
        if (seq === busquedaSeq.current) setSugerencias(d.resultados ?? []);
      } catch { if (seq === busquedaSeq.current) setSugerencias([]); }
      if (seq === busquedaSeq.current) setBuscando(false);
    }, 250);
  };

  const elegirSugerencia = (s: Sugerencia) => {
    setSugerencias([]);
    setBusqueda(`${s.nombreEs} T${s.tier}${s.enchant ? `.${s.enchant}` : ""}`);
    setItemBuscadoId(s.id);
    itemBuscadoRef.current = s.id;
    setCalculoBuscado(null);
    calcularBuscado(s.id, perfilRef.current);
  };

  const limpiarBuscado = () => {
    setBusqueda(""); setSugerencias([]); setItemBuscadoId(null);
    itemBuscadoRef.current = null; setCalculoBuscado(null); setEstadoBuscado("");
  };

  // Sin cuenta y sin perfil guardado: cada visita arranca con los valores
  // por defecto (Europe, Premium) y el jugador ajusta sus datos en
  // «Mi perfil»; viven solo en la memoria de esta página.
  useEffect(() => {
    cargarRanking(PERFIL_POR_DEFECTO, "potencialDiario");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresco automático cada 15 min con la página abierta: cuenta atrás
  // visible, no se reinicia al tocar el perfil y, si la pestaña estuvo
  // oculta y ya tocaba, refresca al volver.
  useEffect(() => {
    const tick = () => {
      if (!limiteRef.current) return;
      const resta = Math.max(0, Math.round((limiteRef.current - Date.now()) / 1000));
      setCuentaAtras(resta);
      if (resta === 0 && document.visibilityState === "visible") {
        cargarRanking(perfilRef.current, ordenRef.current);
      }
    };
    const t = setInterval(tick, 1000);
    const alVolver = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", alVolver); };
  }, [cargarRanking]);

  return (
    <main>
      <header className="hero">
        <div className="hero-marca"><span className="hero-logo" aria-hidden>◆</span> Albion Craft</div>
        <h1>Qué craftear, con números</h1>
        <p>Beneficio neto y volumen de ventas de cada objeto, con materiales, retorno, bonos de ciudad y HO, foco e impuestos. Sin cuenta y sin guardar tus datos.</p>
        <div className="hero-estado" role="status">
          <span className={cargando ? "punto cargando" : "punto"} aria-hidden />
          {ultima
            ? <>Precios leídos a las {ultima.toLocaleTimeString("es-ES")}{cuentaAtras !== null && <> · próximo refresco en {Math.floor(cuentaAtras / 60)}:{String(cuentaAtras % 60).padStart(2, "0")}</>}</>
            : "Leyendo precios de los mercados…"}
        </div>
      </header>
      <div className="chips">
        <span className="chip">{perfil.servidor}</span>
        <span className="chip">{perfil.premium ? "Premium" : "Sin Premium"}</span>
        <span className="chip">{perfil.usarFoco ? `Con foco (${fmt(perfil.focoDisponible)})` : "Sin foco"}</span>
        <span className="chip">{perfil.lugarCrafteo === "ho" ? `HO: ${perfil.mapaHO || "sin mapa"}` : perfil.lugarCrafteo === "ciudad-normal" ? perfil.ciudadNormal : "Ciudad con bono"}</span>
        <span className="chip">Capital {fmt(perfil.capital)}</span>
        <span className="chip">{perfil.calidadEsperada ? "Calidad esperada" : "Solo calidad Normal"}</span>
      </div>
      {aviso && <div className="aviso">{aviso}</div>}

      {tab === "craftear" && (
        <section>
          <h2>Qué craftear</h2>
          <p className="muted">{info}</p>
          <p className="muted">Beneficio neto con materiales, retorno, bono de ciudad/HO, foco, tarifa de estación e impuestos, comparando orden de venta en ciudades frente a venta instantánea en el Black Market y quedándose con la mejor. El equipo se valora por la calidad esperada al craftear según tu maestría/especialización (estimación; se puede apagar en «Mi perfil» para calcular solo a calidad Normal). No descuenta transporte entre ciudades ni el riesgo full loot de llevarlo a Caerleon para el Black Market. Cada precio lleva su antigüedad: Albion no tiene API oficial en tiempo real.</p>

          <div className="card buscador">
            <label htmlFor="buscador-item">Buscar un objeto concreto (todos los crafteables, T4–T8)</label>
            <input id="buscador-item" type="search" value={busqueda} placeholder="Ej.: espada ancha, espada ancha t6.2, broadsword…"
              onChange={(e) => alEscribirBusqueda(e.target.value)} autoComplete="off" />
            {buscando && <p className="muted">Buscando…</p>}
            {!buscando && busqueda.trim().length >= 2 && sugerencias.length === 0 && !itemBuscadoId && (
              <p className="muted">Sin objetos con ese nombre. Prueba en español o inglés, o añade tier/encantamiento («t6.2»).</p>
            )}
            {sugerencias.length > 0 && (
              <div className="sugerencias">
                {sugerencias.map((s) => (
                  <button key={s.id} className="sugerencia" onClick={() => elegirSugerencia(s)}>
                    <IconoObjeto id={s.id} nombre={s.nombreEs} tam={36} />
                    <span className="objeto-info"><strong>{s.nombreEs}</strong> <span className="tier">T{s.tier}{s.enchant ? `.${s.enchant}` : ""}</span><br />
                    <span className="muted">{s.nombre} · {s.categoria}</span></span>
                  </button>
                ))}
              </div>
            )}
            {itemBuscadoId && (
              <>
                <div className="row">
                  <span className="muted">{estadoBuscado}</span>
                  <button className="secundario" onClick={limpiarBuscado}>Limpiar búsqueda</button>
                </div>
                {calculoBuscado && (
                  <div className="objeto">
                    <div className="objeto-titulo">
                      <IconoObjeto id={calculoBuscado.item.id} nombre={calculoBuscado.item.nombreEs} />
                      <span className="objeto-info">
                        <strong>{calculoBuscado.item.nombreEs}</strong> <span className="tier">T{calculoBuscado.item.tier}{calculoBuscado.item.enchant ? `.${calculoBuscado.item.enchant}` : ""}</span><br />
                        {calculoBuscado.calculable && calculoBuscado.resultado ? (
                          <span className={calculoBuscado.resultado.beneficioUnidad >= 0 ? "pos beneficio" : "neg beneficio"}>
                            {calculoBuscado.resultado.beneficioUnidad >= 0 ? "+" : ""}{fmt(calculoBuscado.resultado.beneficioUnidad)} plata/ud
                            {calculoBuscado.resultado.venta.precioSinValidar || (calculoBuscado.resultado.volumenTotalMercados ?? 99) < 5
                              ? " · beneficio teórico: casi no se compra (mira el aviso)"
                              : calculoBuscado.rentable ? " · rentable" : " · no rentable con estos precios"}
                            {perfil.usarFoco && <> · foco {fmt(calculoBuscado.resultado.focoReal)}/ud{calculoBuscado.resultado.plataPorFoco !== null && <> · {calculoBuscado.resultado.plataPorFoco.toFixed(1)} plata/foco</>}</>}
                            {(calculoBuscado.resultado.venta.avisoMercadoFino ?? calculoBuscado.resultado.venta.precioMercadoFino) && <> · ⚠️ precio muy por encima de la media, mercado fino</>}
                          </span>
                        ) : <span className="neg beneficio">Sin cálculo posible: {calculoBuscado.motivo}</span>}
                      </span>
                    </div>
                    {(calculoBuscado.avisos ?? []).map((a, i) => <div className="aviso" key={i}>{a}</div>)}
                    {calculoBuscado.calculable && calculoBuscado.resultado && (
                      <DetalleResultado r={calculoBuscado.resultado} perfil={perfil} />
                    )}
                    {!calculoBuscado.calculable && calculoBuscado.preciosCrudos && (
                      <div className="muted">
                        {calculoBuscado.preciosCrudos.map((pc) => (
                          <div key={pc.id}>
                            <strong>{pc.esElObjeto ? "Objeto" : "Material"}: {nombreMaterial(pc.id, pc.nombreEs)}</strong><br />
                            {pc.porCiudad.filter((c) => c.ventaMin > 0 || c.compraMax > 0).length === 0
                              ? "Sin precios registrados en ningún mercado."
                              : pc.porCiudad.filter((c) => c.ventaMin > 0 || c.compraMax > 0).map((c) => (
                                  <span className="material" key={c.ciudad}>{c.ciudad}: venta {c.ventaMin ? fmt(c.ventaMin) : "—"} ({edadTxt(c.ventaEdadHoras)})</span>
                                ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <label>Ordenar por</label>
          <select value={orden} onChange={(e) => { setOrden(e.target.value); cargarRanking(perfil, e.target.value); }}>
            <option value="potencialDiario">Potencial diario</option>
            <option value="beneficioUnidad">Beneficio por unidad</option>
            <option value="roi">ROI</option>
            <option value="plataPorFoco">Plata por foco</option>
            <option value="volumenDiario">Volumen diario (media 7 días)</option>
          </select>
          <button className="secundario" disabled={cargando} onClick={() => cargarRanking(perfil, orden)}>{cargando ? "Actualizando…" : "Actualizar precios"}</button>
          {cargando && resultados.length === 0 && <div className="card vacio">Leyendo precios de los 8 mercados…</div>}
          {!cargando && resultados.length === 0 && <div className="card vacio">Sin resultados con estos datos. Revisa «Mi perfil» o pulsa «Actualizar precios».</div>}
          {resultados.map((r, i) => (
            <details className="card objeto" key={r.id}>
              <summary>
                <span className="rango">{i + 1}</span>
                <IconoObjeto id={r.id} nombre={r.nombreEs || r.nombre} />
                <span className="objeto-info">
                  <strong>{r.nombreEs || r.nombre}</strong> <span className="tier">T{r.tier}{r.enchant ? `.${r.enchant}` : ""}</span><br />
                  <span className={r.beneficioUnidad >= 0 ? "pos beneficio" : "neg beneficio"}>{r.beneficioUnidad >= 0 ? "+" : ""}{fmt(r.beneficioUnidad)} plata/ud</span>
                  <span className="muted"> · potencial {fmt(r.potencialDiario)}/día ({r.factorLimitante}){perfil.usarFoco && <> · foco {fmt(r.focoReal)}/ud{r.plataPorFoco !== null && <> · {r.plataPorFoco.toFixed(1)} plata/foco</>}</>}{r.volumenDiario !== null && <> · vende {fmt(r.volumenDiario)}/día en {etiquetaVenta(r.venta)}{r.volumenTotalMercados != null && r.volumenTotalMercados !== r.volumenDiario && <> · {fmt(r.volumenTotalMercados)}/día en total</>} · media 7 días</>}{(r.venta.avisoMercadoFino ?? r.venta.precioMercadoFino) && <> · ⚠️ precio muy por encima de la media, mercado fino</>}{(r.volumenTotalMercados ?? 99) < 5 && <> · ⚠️ casi no se compra ({(r.volumenTotalMercados ?? 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })}/día en total)</>}{r.volumenDiario === 0 && (r.volumenTotalMercados ?? 0) >= 5 && <> · ⚠️ sin ventas en la ciudad de venta</>}</span>
                </span>
              </summary>
              <DetalleResultado r={r} perfil={perfil} />
            </details>
          ))}
          <AdSlot />
        </section>
      )}

      {tab === "estudiar" && <Estudiar perfil={perfil} />}
      {tab === "rutas" && <Rutas perfil={perfil} />}
      {tab === "perfil" && <PerfilTab perfil={perfil} setPerfil={setPerfil} setAviso={setAviso} alGuardar={(p) => cargarRanking(p, orden)} />}

      <nav className="tabs">
        {([["craftear", "Qué craftear"], ["estudiar", "Estudiar"], ["rutas", "Rutas"], ["perfil", "Mi perfil"]] as const).map(([id, nombre]) => (
          <button key={id} className={tab === id ? "activa" : ""} onClick={() => setTab(id)}>{nombre}</button>
        ))}
      </nav>
    </main>
  );
}

type FilaEstudio = { id: string; nombre: string; tier: number; enchant: number; via: string; costeUnidad: number; famaUnidad: number; ciudad: string; plataPorMilFama: number; objetosNecesarios: number; costeTotal: number; focoTotal: number; diasFoco: number };
const VIA: Record<string, string> = { "comprar-estudiar": "Comprar y estudiar", "craftear-estudiar": "Craftear y estudiar", "craftear-vender": "Craftear y vender" };

function Estudiar({ perfil }: { perfil: Perfil }) {
  const [categorias, setCategorias] = useState<{ codigo: string; nombre: string }[]>([]);
  const [categoria, setCategoria] = useState("sword");
  const [famaObjetivo, setFamaObjetivo] = useState(1000000);
  const [conFoco, setConFoco] = useState(false);
  const [filas, setFilas] = useState<FilaEstudio[]>([]);
  const [estado, setEstado] = useState("");
  useEffect(() => {
    Promise.all([
      fetch("/api/study").then((r) => r.json()).catch(() => ({})),
      fetch("/api/ramas").then((r) => r.json()).catch(() => ({})),
    ]).then(([estudio, ramas]) => {
      const nombres = new Map<string, string>((ramas.ramas ?? []).map((r: RamaInfo) => [r.codigo, r.nombre]));
      setCategorias((estudio.categorias ?? []).map((c: { categoria: string }) => ({ codigo: c.categoria, nombre: nombres.get(c.categoria) ?? c.categoria })));
    });
  }, []);
  const calcular = async () => {
    setEstado("Calculando con precios reales…");
    try {
      const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil, categoria, famaObjetivo, conFocoEstudio: conFoco }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setFilas(d.resultados);
      setEstado(`Rama ${d.categoria}${d.bonoDiario ? ` · bono diario +${d.bonoDiario}% aplicado` : ""}. Ordenado por plata por 1.000 de fama (menos = mejor; negativo = ganas plata). ${(d.avisos ?? []).join(" ")}`);
    } catch (e) { setEstado(`Error: ${(e as Error).message}`); }
  };
  return (
    <section>
      <h2>Estudiar una rama</h2>
      <p className="muted">Compara comprar y estudiar, craftear y estudiar, y craftear y vender, con precios reales y tu lugar de crafteo. Fama de estudio = fama de crafteo × 2,75 × bono diario × 1,59 con foco × 1,5 Premium. La calidad no afecta: compra la más barata.</p>
      <label>Rama</label>
      <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
        {(categorias.length ? categorias : [{ codigo: categoria, nombre: categoria }]).map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
      </select>
      <label>Fama que te falta</label>
      <input type="number" value={famaObjetivo} onChange={(e) => setFamaObjetivo(Number(e.target.value))} />
      <label><input type="checkbox" checked={conFoco} onChange={(e) => setConFoco(e.target.checked)} /> Estudiar con foco</label>
      <button onClick={calcular}>Calcular</button>
      {estado && <p className="muted">{estado}</p>}
      {filas.map((f, i) => (
        <div className="card objeto" key={i}>
          <div className="row"><span className="objeto-titulo"><IconoObjeto id={f.id} nombre={f.nombre} tam={40} /><strong>{f.nombre} T{f.tier}{f.enchant ? `.${f.enchant}` : ""}</strong></span><span className={f.plataPorMilFama <= 0 ? "pos" : ""}>{fmt(f.plataPorMilFama)} /1.000 fama</span></div>
          <div className="muted">{VIA[f.via]} en {f.ciudad} · {fmt(f.famaUnidad)} fama/ud · coste {fmt(f.costeUnidad)}/ud<br />
          Necesitas {fmt(f.objetosNecesarios)} objetos · coste total {fmt(f.costeTotal)} plata{f.focoTotal > 0 && <> · foco {fmt(f.focoTotal)} ({f.diasFoco.toFixed(1)} días)</>}</div>
        </div>
      ))}
    </section>
  );
}

type Portal = { desde: string; hasta: string; caduca: number; cargas: number };
type Zona = { nombre: string; color: string; tier: number | null };
type RutaResp = {
  ok: boolean; error?: string; avisos?: string[];
  ruta?: { pasos: { orden: number; zona: Zona; llegadaPor: { tipo: string } | null }[]; resumen: { zonas: number; conteoPorColor: Record<string, number>; minutosEstimados: number; estimacionEtiqueta: string }; avisos: string[] };
  ahorro?: { pasos: number; minutosEstimados: number } | null;
};

function Rutas({ perfil }: { perfil: Perfil }) {
  const [origen, setOrigen] = useState("Bridgewatch");
  const [destino, setDestino] = useState("Caerleon");
  const [modo, setModo] = useState("segura");
  const [velocidad, setVelocidad] = useState("normal");
  const [sugerencias, setSugerencias] = useState<Zona[]>([]);
  const [campo, setCampo] = useState<"origen" | "destino">("origen");
  const [resp, setResp] = useState<RutaResp | null>(null);
  const [portales, setPortales] = useState<Portal[]>([]);
  const [pDesde, setPDesde] = useState(""); const [pHasta, setPHasta] = useState("");
  const [pMinutos, setPMinutos] = useState(720); const [pCargas, setPCargas] = useState(7);
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const vigentes = portales.filter((p) => p.caduca > Date.now());
  const guardarPortales = (l: Portal[]) => setPortales(l);

  const buscar = async (texto: string, cual: "origen" | "destino") => {
    setCampo(cual);
    if (texto.length < 2) { setSugerencias([]); return; }
    const r = await fetch(`/api/routes?buscar=${encodeURIComponent(texto)}&limite=8`);
    const d = await r.json();
    setSugerencias(d.resultados ?? []);
  };
  const calcular = async (o = origen, d = destino) => {
    const r = await fetch("/api/routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origen: o, destino: d, modo, velocidad, portales: vigentes.map((p) => ({ desde: p.desde, hasta: p.hasta, caduca: new Date(p.caduca).toISOString(), cargas: p.cargas })) }) });
    setResp(await r.json());
  };
  const emoji: Record<string, string> = { azul: "🔵", amarilla: "🟡", roja: "🔴", negra: "⚫" };

  return (
    <section>
      <h2>Rutas mapa a mapa</h2>
      <p className="muted">Cualquier mapa a cualquier mapa, incluidos portales de reino a Tierras Lejanas. A Caerleon no hay ruta segura: mínimo 3 zonas rojas. Los portales de Caminos son aleatorios y el juego no los publica: registra los que explores y entran en el cálculo con su cuenta atrás.</p>
      <label>Origen</label>
      <input value={origen} onChange={(e) => { setOrigen(e.target.value); buscar(e.target.value, "origen"); }} />
      <label>Destino</label>
      <input value={destino} onChange={(e) => { setDestino(e.target.value); buscar(e.target.value, "destino"); }} />
      {sugerencias.length > 0 && <div className="card">{sugerencias.map((z) => (
        <button key={z.nombre} className="secundario" onClick={() => { if (campo === "origen") setOrigen(z.nombre); else setDestino(z.nombre); setSugerencias([]); }}>
          {emoji[z.color] ?? ""} {z.nombre}{z.tier ? ` T${z.tier}` : ""}
        </button>))}</div>}
      <label>Modo</label>
      <select value={modo} onChange={(e) => setModo(e.target.value)}>
        <option value="segura">Más segura</option><option value="rapida">Más rápida</option><option value="amarillo">Solo azul/amarilla</option>
      </select>
      <label>Velocidad de montura (estimación)</label>
      <select value={velocidad} onChange={(e) => setVelocidad(e.target.value)}>
        <option value="lenta">Lenta</option><option value="normal">Normal</option><option value="rapida">Rápida</option>
      </select>
      <button onClick={() => calcular()}>Calcular ruta</button>{" "}
      <button className="secundario" onClick={() => { setOrigen(destino); setDestino(origen); }}>⇄ Intercambiar</button>{" "}
      {perfil.tieneHO && perfil.mapaHO && <button className="secundario" onClick={() => { setDestino(perfil.mapaHO); calcular(origen, perfil.mapaHO); }}>Ir a mi HO ({perfil.mapaHO})</button>}

      {resp && !resp.ok && <div className="aviso">{resp.error}</div>}
      {resp?.ok && resp.ruta && (
        <div className="card">
          <div className="row"><strong>{resp.ruta.resumen.zonas} zonas</strong><span>~{fmt(resp.ruta.resumen.minutosEstimados)} min ({resp.ruta.resumen.estimacionEtiqueta})</span></div>
          <div className="muted">{Object.entries(resp.ruta.resumen.conteoPorColor).filter(([, n]) => n > 0).map(([c, n]) => `${emoji[c] ?? ""} ${n} ${c}`).join(" · ")}
          {resp.ahorro && <> · Por Caminos ahorras {resp.ahorro.pasos} zonas (~{fmt(resp.ahorro.minutosEstimados)} min)</>}</div>
          <ol>{resp.ruta.pasos.map((p) => <li key={p.orden}>{emoji[p.zona.color] ?? ""} {p.zona.nombre}{p.zona.tier ? ` T${p.zona.tier}` : ""}{p.llegadaPor?.tipo === "caminos" ? " (portal de Caminos)" : p.llegadaPor?.tipo === "portal-reino" ? " (portal de reino)" : ""}</li>)}</ol>
          {[...(resp.avisos ?? []), ...resp.ruta.avisos].map((a, i) => <div className="aviso" key={i}>{a}</div>)}
        </div>
      )}

      <h2>Portales de Caminos explorados</h2>
      <p className="muted">Valen solo para esta visita, con cuenta atrás; al caducar salen solos de las rutas y al recargar se pierden.</p>
      <label>Desde</label><input value={pDesde} onChange={(e) => setPDesde(e.target.value)} placeholder="Ej.: Bridgewatch" />
      <label>Hasta</label><input value={pHasta} onChange={(e) => setPHasta(e.target.value)} placeholder="Ej.: Darkbough Snag" />
      <label>Minutos que le quedan</label><input type="number" value={pMinutos} onChange={(e) => setPMinutos(Number(e.target.value))} />
      <label>Cargas</label><input type="number" value={pCargas} onChange={(e) => setPCargas(Number(e.target.value))} />
      <button onClick={() => { if (pDesde && pHasta) guardarPortales([...vigentes, { desde: pDesde, hasta: pHasta, caduca: Date.now() + pMinutos * 60000, cargas: pCargas }]); }}>Registrar portal</button>
      {vigentes.map((p, i) => {
        const min = Math.round((p.caduca - Date.now()) / 60000);
        return (
          <div className="card" key={i}>
            <div className="row"><strong>{p.desde} → {p.hasta}</strong><span className={min < 60 ? "neg" : ""}>{min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`}</span></div>
            <div className="muted">{p.cargas} cargas · full loot{min < 60 ? " · caduca en menos de 1 h" : ""}</div>
            <button className="secundario" onClick={() => guardarPortales(vigentes.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        );
      })}
    </section>
  );
}

type RamaInfo = { codigo: string; nombre: string; especializaciones: { valor: string; nombre: string }[] };

// Desplegable de nivel 0–100: elegir de la lista en vez de teclear.
function NivelSelect({ valor, alCambiar, desactivado }: { valor: number; alCambiar: (n: number) => void; desactivado?: boolean }) {
  return (
    <select value={valor} disabled={desactivado} onChange={(e) => alCambiar(Number(e.target.value))}>
      {Array.from({ length: 101 }, (_, n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

// Una rama con todas sus especializaciones y el nivel de cada una, para
// rellenarlas de una vez en el mismo apartado sin abrir un bloque por
// especialización. Por debajo sigue siendo la lista plana de siempre
// (una entrada por especialización con nivel), que es lo que lee el motor.
type GrupoRama = { rama: string; maestria: number; specs: Record<string, number> };

function agruparNiveles(niveles: NivelRama[]): GrupoRama[] {
  const grupos: GrupoRama[] = [];
  for (const n of niveles) {
    let g = n.rama ? grupos.find((x) => x.rama === n.rama) : undefined;
    if (!g) { g = { rama: n.rama, maestria: 0, specs: {} }; grupos.push(g); }
    g.maestria = Math.max(g.maestria, n.maestria || 0);
    if (n.especializacion) g.specs[n.especializacion] = Math.max(g.specs[n.especializacion] ?? 0, n.nivelSpec || 0);
  }
  return grupos;
}

function aplanarGrupos(grupos: GrupoRama[]): NivelRama[] {
  return grupos.flatMap((g) => {
    const conNivel = Object.entries(g.specs).filter(([, v]) => v > 0);
    if (!conNivel.length) return [{ rama: g.rama, maestria: g.maestria, especializacion: "", nivelSpec: 0 }];
    return conNivel.map(([especializacion, nivelSpec]) => ({ rama: g.rama, maestria: g.maestria, especializacion, nivelSpec }));
  });
}

function PerfilTab({ perfil, setPerfil, setAviso, alGuardar }: {
  perfil: Perfil; setPerfil: (p: Perfil) => void; setAviso: (s: string) => void; alGuardar: (p: Perfil) => void;
}) {
  const [ramas, setRamas] = useState<RamaInfo[]>([]);
  useEffect(() => {
    fetch("/api/ramas").then((r) => r.json()).then((d) => setRamas(d.ramas ?? [])).catch(() => {});
  }, []);
  const set = (cambios: Partial<Perfil>) => setPerfil({ ...perfil, ...cambios });
  const aplicar = () => {
    setAviso("Datos aplicados para esta visita. No se guardan: al recargar o volver a entrar, rellénalos de nuevo.");
    alGuardar(perfil);
  };
  return (
    <section>
      <h2>Mi perfil</h2>
      <p className="muted">No se guarda en ningún sitio: ni cuenta, ni servidor, ni dispositivo. Pon tu nivel de la rama que vayas a consultar y, si tienes HO, dónde está; al recargar o volver a entrar, se rellena de nuevo.</p>
      <label>Servidor</label>
      <select value={perfil.servidor} onChange={(e) => set({ servidor: e.target.value as Perfil["servidor"] })}>
        <option value="europe">Europe</option><option value="americas">Americas</option><option value="asia">Asia</option>
      </select>
      <label><input type="checkbox" checked={perfil.premium} onChange={(e) => set({ premium: e.target.checked })} /> Tengo Premium</label>
      <label>Plata disponible para invertir</label>
      <input type="number" value={perfil.capital} onChange={(e) => set({ capital: Number(e.target.value) })} />
      <label><input type="checkbox" checked={perfil.usarFoco} onChange={(e) => set({ usarFoco: e.target.checked })} /> Calcular con foco</label>
      <label>Foco disponible</label>
      <input type="number" value={perfil.focoDisponible} onChange={(e) => set({ focoDisponible: Number(e.target.value) })} />
      <label>Tarifa de estación en ciudad (por 100 de nutrición)</label>
      <input type="number" value={perfil.tarifaEstacion} onChange={(e) => set({ tarifaEstacion: Number(e.target.value) })} />
      <label>Antigüedad máxima de los precios</label>
      <select value={perfil.edadMaxHoras} onChange={(e) => set({ edadMaxHoras: Number(e.target.value) })}>
        <option value={6}>Últimas 6 horas</option>
        <option value={12}>Últimas 12 horas</option>
        <option value={24}>Últimas 24 horas (recomendado)</option>
        <option value={48}>Últimas 48 horas</option>
        <option value={72}>Últimas 72 horas</option>
        <option value={168}>Última semana</option>
        <option value={0}>Sin filtro (precios de cualquier edad)</option>
      </select>
      <p className="muted">Por defecto solo entran precios de menos de 24 h, para que un precio viejo no encabece el top. Si un mercado lleva días sin datos, amplíalo aquí.</p>
      <label><input type="checkbox" checked={perfil.calidadEsperada} onChange={(e) => set({ calidadEsperada: e.target.checked })} /> Valorar el equipo por la calidad esperada al craftear</label>
      <p className="muted">Al craftear equipo sale Normal, Bueno, Sobresaliente, Excelente u Obra maestra según tu maestría, especialización y foco; cada calidad se vende a su precio. Activado, el beneficio usa el precio esperado (estimación: en un lote pequeño manda la suerte). Desactivado, cálculo conservador como si todo saliera Normal. Comida, pociones y refinados no tienen calidades.</p>
      <label>Dónde crafteas</label>
      <select value={perfil.lugarCrafteo} onChange={(e) => set({ lugarCrafteo: e.target.value as Perfil["lugarCrafteo"] })}>
        <option value="ciudad-bono">Ciudad con bono (recomendado)</option>
        <option value="ciudad-normal">Una ciudad concreta</option>
        <option value="ho">Mi HO</option>
      </select>
      {perfil.lugarCrafteo === "ciudad-normal" && (<>
        <label>Ciudad</label>
        <select value={perfil.ciudadNormal} onChange={(e) => set({ ciudadNormal: e.target.value })}>
          {["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"].map((c) => <option key={c}>{c}</option>)}
        </select></>)}
      <label><input type="checkbox" checked={perfil.tieneHO} onChange={(e) => set({ tieneHO: e.target.checked })} /> Tengo HO</label>
      {perfil.tieneHO && (<>
        <label>Mapa del HO (la app deduce bioma y calidad)</label>
        <input value={perfil.mapaHO} onChange={(e) => set({ mapaHO: e.target.value })} placeholder="Ej.: Darkbough Snag" />
        <label>Nivel de poder del HO (1–9)</label>
        <input type="number" min={1} max={9} value={perfil.poderHO} onChange={(e) => set({ poderHO: Number(e.target.value) })} />
        <label>Tarifa de estación del HO</label>
        <input type="number" value={perfil.tarifaHO} onChange={(e) => set({ tarifaHO: Number(e.target.value) })} />
      </>)}

      <h2>Maestría y especialización</h2>
      <p className="muted">Elige una rama y pon, en el mismo apartado, tu maestría y el nivel de cada especialización de esa rama (pasteles, sopas, guisos…), sin abrir un bloque por cada una. Bajan el foco que gastas por unidad (maestría +30 de eficiencia por nivel, especialización propia +280, las demás de la rama +30) y suben los puntos de calidad, así que con la calidad esperada activada también sube el precio esperado del equipo. El retorno no cambia. Al aplicar, míralo en «foco/ud», «plata/foco» y el desglose de calidades de cada objeto.</p>
      {(() => {
        const grupos = agruparNiveles(perfil.niveles);
        const guardar = (gs: GrupoRama[]) => set({ niveles: aplanarGrupos(gs) });
        return (<>
      {grupos.map((g, i) => {
        const ramaInfo = ramas.find((r) => r.codigo === g.rama);
        const cambiar = (cambios: Partial<GrupoRama>) => {
          const gs = [...grupos]; gs[i] = { ...g, ...cambios }; guardar(gs);
        };
        const filas = [...(ramaInfo?.especializaciones ?? [])];
        for (const valor of Object.keys(g.specs)) {
          if (!filas.some((f) => f.valor === valor)) filas.push({ valor, nombre: valor });
        }
        const conNivel = filas.filter((f) => (g.specs[f.valor] ?? 0) > 0).length;
        return (
        <div className="card" key={i}>
          <div className="row">
            <strong>{ramaInfo?.nombre ?? (g.rama || "Rama nueva")}</strong>
            <button className="secundario quitar-rama" onClick={() => guardar(grupos.filter((_, j) => j !== i))}>Quitar rama</button>
          </div>
          <label>Rama</label>
          <select value={g.rama} onChange={(e) => cambiar({ rama: e.target.value, specs: {} })}>
            <option value="">Elige una rama…</option>
            {ramas.map((r) => (
              <option key={r.codigo} value={r.codigo}
                disabled={r.codigo !== g.rama && grupos.some((x, j) => j !== i && x.rama === r.codigo)}>
                {r.nombre}
              </option>
            ))}
            {g.rama && !ramaInfo && <option value={g.rama}>{g.rama}</option>}
          </select>
          <div className="spec-fila">
            <span>Maestría de la rama</span>
            <span className="spec-nivel"><NivelSelect valor={g.maestria} alCambiar={(v) => cambiar({ maestria: v })} /></span>
          </div>
          <label>Especializaciones de la rama: tu nivel en cada una{conNivel ? ` (${conNivel} con nivel)` : ""}</label>
          {!g.rama && <p className="muted">Elige primero la rama y aquí saldrán todas sus especializaciones para poner el nivel de cada una.</p>}
          {g.rama && !ramaInfo && <p className="muted">Cargando especializaciones…</p>}
          {filas.map((s) => (
            <div className="spec-fila" key={s.valor}>
              <span className={(g.specs[s.valor] ?? 0) > 0 ? "spec-con-nivel" : undefined}>{s.nombre}</span>
              <span className="spec-nivel">
                <NivelSelect valor={g.specs[s.valor] ?? 0}
                  alCambiar={(v) => cambiar({ specs: { ...g.specs, [s.valor]: v } })} />
              </span>
            </div>
          ))}
        </div>
        );
      })}
      <button className="secundario" onClick={() => guardar([...grupos, { rama: "", maestria: 0, specs: {} }])}>Añadir otra rama</button>
        </>);
      })()}
      <br />
      <button onClick={aplicar}>Aplicar y recalcular</button>

    </section>
  );
}
