"use client";

export const dynamic = "force-dynamic";

import { useCallback, useEffect, useRef, useState } from "react";
import { PERFIL_POR_DEFECTO, type NivelRama, type Perfil } from "@/lib/profile";
import {
  borrarPerfilGuardado,
  guardarPerfilEnDispositivo,
  leerPerfilGuardado,
  noGuardarPerfil,
} from "@/lib/perfilGuardado";
import AdSlot from "@/components/AdSlot";
import { guardarFavoritos, leerFavoritos, type Favorito } from "@/lib/favoritos";
import { optimizarRuta, type AccionRuta } from "@/lib/rutaPlanDia";
import { nombreMaterialEs as nombreMaterial } from "@/lib/nombresMaterial";
import { famaEntreNiveles } from "@/lib/famaEstudio";
import { costeAjustesCuota } from "@/lib/ajustesCuota";

const fmt = (n: number) => Math.round(n).toLocaleString("es-ES");
// La edad viene calculada por el servidor al leer precios; sumamos el
// tiempo pasado desde esa lectura para que «hace X» avance solo sin
// esperar al refresco de 15 min (la cuenta atrás ya repinta cada segundo).
let edadBaseMs = Date.now();
const edadTxt = (h: number | null) => {
  if (h === null) return "sin dato";
  const total = h + Math.max(0, Date.now() - edadBaseMs) / 3600000;
  return total < 1 ? "hace <1 h" : total < 48 ? `hace ${Math.round(total)} h` : `hace ${Math.round(total / 24)} días`;
};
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
// Sin especialidad de ciudad (cebos): mismo retorno en cualquier ciudad,
// así que se craftea donde se compra o se vende, sin viaje extra.
const notaSinBonoCiudad = (r: { ciudadBono?: string | null; lugarCrafteo?: string }) =>
  r.ciudadBono || r.lugarCrafteo === "ho"
    ? ""
    : " · mismo retorno en cualquier ciudad: craftea donde compres/vendas";

type InfoFavorito = { id: string; nombreEs: string; tier: number; enchant: number };

// Color por tier (T4 verde → T8 dorado) y encantamiento (.1-.4 cada vez
// más brillante), como en el juego, para reconocerlo de un vistazo.
function EtiquetaTier({ tier, enchant }: { tier: number; enchant: number }) {
  return <span className={`tier tier-t${tier} enc-${enchant}`}>T{tier}{enchant ? `.${enchant}` : ""}</span>;
}

function BotonFavorito({ activo, onClick }: { activo: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`estrella${activo ? " activa" : ""}`}
      aria-label={activo ? "Quitar de favoritos" : "Añadir a favoritos"}
      title={activo ? "Quitar de favoritos" : "Añadir a favoritos"}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}>
      {activo ? "★" : "☆"}
    </button>
  );
}

function IconoObjeto({ id, nombre, tam = 52 }: { id: string; nombre: string; tam?: number }) {
  const [fallo, setFallo] = useState(false);
  const m = id.match(/^T(\d)_/); const e = id.match(/@(\d)$/);
  const clase = `icono-objeto${m ? ` icono-t${m[1]}` : ""}${e ? ` icono-enc-${e[1]}` : ""}`;
  if (fallo) return <span className={`icono-fallback ${clase}`} style={{ width: tam, height: tam }} aria-hidden>{(nombre || "?").slice(0, 1)}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={clase} src={`https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=96`}
      alt="" width={tam} height={tam} loading="lazy" decoding="async" onError={() => setFallo(true)} />
  );
}

type Resultado = {
  id: string; nombre: string; nombreEs: string; tier: number; enchant: number; categoria: string;
  ciudadBono?: string | null; lugarCrafteo?: string;
  ciudadCrafteo: string; esEspecialidad: boolean; retorno: number;
  retornoConFoco?: number; retornoSinFoco?: number; zonaSegura?: boolean;
  bonus: { base: number; especialidad: number; foco: number; diario: number; total: number };
  materiales: { id: string; nombreEs?: string | null; cantidadPorUnidad: number; retornable?: boolean; artefacto?: boolean; precioUnitario?: number; ciudadCompra: string; costeBruto?: number; costeNeto: number; edadHoras: number | null; preciosPorCiudad?: { ciudad: string; precio: number; edadHoras: number | null; precioViejo: boolean }[] }[];
  costeMateriales?: number; costeUnidad: number; tarifaEstacion: number; plataReceta?: number; cantidadCraft?: number;
  venta: {
    ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean; precioMercadoFino?: boolean; avisoMercadoFino?: boolean; precioSinValidar?: boolean; volumenSinComprobar?: boolean;
    edadHoras: number | null; impuesto?: number; setup?: number;
    ingresoNeto: number; modo?: string; esBlackMarket?: boolean;
    calidadEsperada?: {
      puntos: number; precioNormal: number;
      calidades: { calidad: number; nombre: string; probabilidad: number; precio: number; precioOriginal: number | null; edadHoras: number | null; ingresoNeto: number; estimado: boolean; precioAjustado?: boolean; precioMercadoFino?: boolean }[];
    } | null;
    alternativa?: { ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean; precioMercadoFino?: boolean; edadHoras: number | null; impuesto?: number; setup?: number; ingresoNeto: number; modo?: string; esBlackMarket?: boolean } | null;
  };
  beneficioUnidad: number; roi: number; focoReal: number; focoBaseUnidad?: number; fce?: number; plataPorFoco: number | null;
  beneficioConFoco?: number; beneficioSinFoco?: number;
  costeUnidadConFoco?: number; costeUnidadSinFoco?: number;
  volumenDiario: number | null; unidadesPotenciales: number; potencialDiario: number; factorLimitante: string;
  ajustesCuotaEst?: number; costeAjustesCuota?: number;
  unidadesConFoco?: number; unidadesSinFoco?: number;
  volumenPorMercado?: { ciudad: string; volumenDiario: number }[] | null;
  mercadosVenta?: {
    ciudad: string; precio: number; precioOriginal?: number; precioAjustado?: boolean;
    precioMercadoFino?: boolean; precioViejo?: boolean; edadHoras: number | null; impuesto?: number; setup?: number;
    ingresoNeto: number; modo?: string; esBlackMarket?: boolean; conCalidadEsperada?: boolean;
    sinPrecioApp?: boolean; // la app no tenía precio: opción creada con el precio manual
  }[];
  volumenTotalMercados?: number | null;
  avisos: string[];
  encantar?: ComparativaEncantar | null;
};

type ViaEncantar = {
  tipo: "directa" | "encantar-anterior" | "encantar-desde-cero";
  etiqueta: string; costeUnidad: number; beneficioUnidad: number;
  materiales: Resultado["materiales"];
  tarifaEstacion: number; plataReceta: number; focoReal: number; retorno: number; retornoConFoco?: number; retornoSinFoco?: number; ciudadCrafteo: string;
};
type ComparativaEncantar = {
  cantidadPorPaso: number; vias: ViaEncantar[];
  mejorTipo: ViaEncantar["tipo"]; diferencia: number; aviso: string | null;
};


/**
 * Aviso de liquidez bien visible: un beneficio por unidad alto no sirve
 * si nadie compra el objeto (p. ej. poción de veneno T4.2: 0 ventas en
 * 7 días; la T4.1, 2,3/día). Va al principio del detalle y del plan,
 * no enterrado entre los avisos del final.
 */
function AvisoLiquidez({ r }: { r: Resultado }) {
  const total = r.volumenTotalMercados ?? null;
  if (r.venta.volumenSinComprobar) {
    return <div className="aviso">⚠️ <strong>Volumen sin comprobar</strong> (historial no disponible).</div>;
  }
  if (r.venta.precioSinValidar || total === 0) {
    return (
      <div className="aviso aviso-grave">
        ⛔ <strong>Sin ventas (7 días).</strong> No recomendado.
      </div>
    );
  }
  if (total !== null && total >= 5 && total < 50) {
    return (
      <div className="aviso">
        ⚠️ <strong>Volumen bajo/sin registro en casi todos los mercados:</strong>{" "}
        {fmt(total)}/día registrados entre mercados con datos; no hagas más de {fmt(Math.floor(total))}.
      </div>
    );
  }
  if (total !== null && total < 5) {
    return (
      <div className="aviso aviso-grave">
        ⚠️ <strong>Casi no se compra:</strong> {total.toLocaleString("es-ES", { maximumFractionDigits: 1 })}/día. Teórico.
      </div>
    );
  }
  if (r.volumenDiario === 0) {
    return (
      <div className="aviso">
        ⚠️ Sin ventas: {etiquetaVenta(r.venta)}{total !== null && <> · {fmt(total)}/día en otros</>}.
      </div>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Precios manuales (solo sesión, no se guardan ni en servidor ni en el
// dispositivo): si el precio de la app ha variado en el juego, el jugador
// pone el suyo y todo se recalcula con él. Se mantienen mientras no
// cambie de objeto; al cambiar, se descartan.
// ---------------------------------------------------------------------------

type PreciosManuales = {
  venta: Record<string, number>; // ciudad -> precio de venta manual
  materiales: Record<string, number>; // id material -> precio manual
};
const SIN_MANUALES: PreciosManuales = { venta: {}, materiales: {} };
const hayManuales = (m: PreciosManuales) =>
  Object.keys(m.venta).length > 0 || Object.keys(m.materiales).length > 0;

function aplicarPreciosManuales(r: Resultado, manual: PreciosManuales): Resultado {
  if (!hayManuales(manual)) return r;
  const factorNeto = (precio: number, ingresoNeto: number, impuesto?: number, setup?: number) =>
    precio > 0 ? ingresoNeto / precio : 1 - (impuesto ?? 0) - (setup ?? 0);
  // Con precio manual de material, ese precio vale también en ciudades
  // donde la app no tenía precio registrado (p. ej. comprar todo en la
  // ciudad base): se rellena la lista de ciudades con el manual.
  const preciosManualPorCiudad = (p: number) =>
    (r.zonaSegura
      ? ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"]
      : ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"])
      .map((ciudad) => ({ ciudad, precio: p, edadHoras: null, precioViejo: false }));
  const materiales = r.materiales.map((m) => {
    const p = manual.materiales[m.id];
    if (p === undefined) return m;
    const costeBruto = m.cantidadPorUnidad * p;
    return {
      ...m, precioUnitario: p, costeBruto, edadHoras: null,
      costeNeto: m.retornable !== false ? costeBruto * (1 - r.retorno) : costeBruto,
      preciosPorCiudad: preciosManualPorCiudad(p),
    };
  });
  const deltaMateriales = materiales.reduce((s, m, i) => s + m.costeNeto - r.materiales[i].costeNeto, 0);
  const costeUnidad = r.costeUnidad + deltaMateriales;
  const precioVentaManual = manual.venta[r.venta.ciudad];
  const venta = precioVentaManual === undefined ? r.venta : {
    ...r.venta, precio: precioVentaManual, edadHoras: null,
    precioOriginal: undefined, precioAjustado: false, precioMercadoFino: false,
    avisoMercadoFino: false, calidadEsperada: null,
    ingresoNeto: precioVentaManual * factorNeto(r.venta.precio, r.venta.ingresoNeto, r.venta.impuesto, r.venta.setup),
  };
  const mercadosVenta = (() => {
    const base = r.mercadosVenta ?? [{
      ciudad: r.venta.ciudad, precio: r.venta.precio, edadHoras: r.venta.edadHoras,
      impuesto: r.venta.impuesto, setup: r.venta.setup, ingresoNeto: r.venta.ingresoNeto,
      modo: r.venta.modo, esBlackMarket: r.venta.esBlackMarket,
      conCalidadEsperada: Boolean(r.venta.calidadEsperada),
    }];
    const conManual = base.map((m) => {
      const p = manual.venta[m.ciudad];
      if (p === undefined) return m;
      return {
        ...m, precio: p, edadHoras: null, precioOriginal: undefined,
        precioAjustado: false, precioMercadoFino: false, precioViejo: false,
        conCalidadEsperada: false,
        ingresoNeto: p * factorNeto(m.precio, m.ingresoNeto, m.impuesto, m.setup),
      };
    });
    // Ciudad sin precio en la app pero con precio manual: se crea la
    // opción de venta para poder asignarle cantidad en el reparto.
    // Orden en ciudades (impuesto + 2,5% de orden), instantánea en
    // Black Market (solo impuesto), como el resto de vías.
    for (const [ciudad, p] of Object.entries(manual.venta)) {
      if (conManual.some((m) => m.ciudad === ciudad)) continue;
      const esBlackMarket = ciudad === "Black Market";
      const impuesto = base.find((m) => m.impuesto !== undefined)?.impuesto ?? r.venta.impuesto ?? 0.04;
      const setup = esBlackMarket ? 0 : 0.025;
      conManual.push({
        ciudad, precio: p, edadHoras: null, impuesto, setup,
        ingresoNeto: p * (1 - impuesto - setup),
        modo: esBlackMarket ? "instantanea" : "orden",
        esBlackMarket, conCalidadEsperada: false, sinPrecioApp: true,
      });
    }
    return conManual;
  })();
  // Ajustes de cuota estimados con el precio (manual o de la app) para
  // las unidades potenciales: ya van restados del beneficio.
  const ajustesNuevos = costeAjustesCuota(venta.precio, r.unidadesPotenciales,
    r.volumenDiario, venta.modo === "orden");
  const deltaAjusteUnidad = r.unidadesPotenciales > 0
    ? (ajustesNuevos.coste - (r.costeAjustesCuota ?? 0)) / r.unidadesPotenciales : 0;
  const beneficioUnidad = venta.ingresoNeto - costeUnidad
    - (r.unidadesPotenciales > 0 ? ajustesNuevos.coste / r.unidadesPotenciales : 0);
  // Beneficio con/sin foco con los precios manuales: el material manual
  // afecta distinto según el retorno de cada escenario.
  const deltaVenta = venta.ingresoNeto - r.venta.ingresoNeto;
  const deltaMaterialesEscenario = (retorno: number) =>
    r.materiales.reduce((sum, m) => {
      const p = manual.materiales[m.id];
      if (p === undefined) return sum;
      const brutoAntes = m.costeBruto ?? m.cantidadPorUnidad * (m.precioUnitario ?? 0);
      const brutoDespues = m.cantidadPorUnidad * p;
      return sum + (brutoDespues - brutoAntes) * (m.retornable !== false ? 1 - retorno : 1);
    }, 0);
  const beneficioConFoco = r.beneficioConFoco !== undefined
    ? r.beneficioConFoco + deltaVenta - deltaMaterialesEscenario(r.retornoConFoco ?? r.retorno) - deltaAjusteUnidad
    : undefined;
  const beneficioSinFoco = r.beneficioSinFoco !== undefined
    ? r.beneficioSinFoco + deltaVenta - deltaMaterialesEscenario(r.retornoSinFoco ?? r.retorno) - deltaAjusteUnidad
    : undefined;
  const encantar = r.encantar ? (() => {
    const vias = r.encantar!.vias.map((v) => {
      const mats = v.materiales.map((m) => {
        const p = manual.materiales[m.id];
        if (p === undefined) return m;
        const costeBruto = m.cantidadPorUnidad * p;
        return {
          ...m, precioUnitario: p, costeBruto, edadHoras: null,
          costeNeto: m.retornable !== false ? costeBruto * (1 - v.retorno) : costeBruto,
          preciosPorCiudad: preciosManualPorCiudad(p),
        };
      });
      const delta = mats.reduce((s, m, i) => s + m.costeNeto - v.materiales[i].costeNeto, 0);
      const coste = v.costeUnidad + delta;
      return { ...v, materiales: mats, costeUnidad: coste, beneficioUnidad: venta.ingresoNeto - coste - (r.unidadesPotenciales > 0 ? ajustesNuevos.coste / r.unidadesPotenciales : 0) };
    });
    const mejor = vias.reduce((a, b) => (b.costeUnidad < a.costeUnidad ? b : a));
    const mejorEncantar = vias.filter((v) => v.tipo !== "directa")
      .reduce<ViaEncantar | null>((a, b) => (!a || b.costeUnidad < a.costeUnidad ? b : a), null);
    return {
      ...r.encantar!, vias, mejorTipo: mejor.tipo,
      diferencia: mejorEncantar ? vias[0].costeUnidad - mejorEncantar.costeUnidad : 0,
    };
  })() : r.encantar;
  return {
    ...r, materiales, venta, mercadosVenta, encantar, costeUnidad,
    costeMateriales: r.costeMateriales !== undefined ? r.costeMateriales + deltaMateriales : undefined,
    beneficioUnidad,
    ajustesCuotaEst: ajustesNuevos.ajustes,
    costeAjustesCuota: ajustesNuevos.coste,
    beneficioConFoco,
    beneficioSinFoco,
    costeUnidadConFoco: r.costeUnidadConFoco !== undefined && beneficioConFoco !== undefined
      ? r.costeUnidadConFoco + deltaMaterialesEscenario(r.retornoConFoco ?? r.retorno) : r.costeUnidadConFoco,
    costeUnidadSinFoco: r.costeUnidadSinFoco !== undefined && beneficioSinFoco !== undefined
      ? r.costeUnidadSinFoco + deltaMaterialesEscenario(r.retornoSinFoco ?? r.retorno) : r.costeUnidadSinFoco,
    roi: costeUnidad > 0 ? beneficioUnidad / costeUnidad : 0,
    potencialDiario: beneficioConFoco !== undefined && beneficioSinFoco !== undefined
      ? (r.unidadesConFoco ?? 0) * beneficioConFoco + (r.unidadesSinFoco ?? 0) * beneficioSinFoco
      : beneficioUnidad * r.unidadesPotenciales,
    plataPorFoco: r.plataPorFoco !== null && r.focoReal > 0
      ? r.plataPorFoco + (beneficioUnidad - r.beneficioUnidad) / r.focoReal
      : r.plataPorFoco,
  };
}

// Editor de un precio: vacío = precio de la app (se ve como placeholder);
// al teclear pasa a manual, con marca y botón para volver al de la app.
// precioApp null = la app no tiene precio ahí: solo vale el manual.
function EditorPrecio({ precioApp, manual, etiqueta, alCambiar }: {
  precioApp: number | null; manual: number | undefined; etiqueta: string;
  alCambiar: (precio: number | null) => void;
}) {
  return (
    <span className="editor-precio">
      <input type="number" min={1} inputMode="numeric" aria-label={etiqueta}
        title={precioApp === null
          ? `${etiqueta}: la app no tiene precio aquí, pon el tuyo`
          : `${etiqueta}: vacío usa el precio de la app (${fmt(precioApp)})`}
        placeholder={precioApp === null ? "sin precio" : fmt(precioApp)} value={manual ?? ""}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const v = Math.floor(Number(e.target.value));
          alCambiar(Number.isFinite(v) && v > 0 ? v : null);
        }} />
      {manual !== undefined && (
        <>
          <span className="marca-manual">manual</span>
          <button type="button" className="volver-app" title="Volver al precio de la app"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); alCambiar(null); }}>↩ app</button>
        </>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Plan de crafteo + lista de compra (solo sesión, no se guarda nada)
// ---------------------------------------------------------------------------

type LineaCompra = {
  id: string; nombre: string; ciudad: string; precio: number; edadHoras: number | null;
  bruta: number; retornoEsperado: number; compra: number; subtotal: number;
  retornable: boolean; artefacto: boolean;
  // Impacto en precio al comprar mucho: AODP no da profundidad de
  // órdenes, así que se estima el precio medio según qué fracción del
  // volumen diario del mercado te llevas de golpe.
  precioMedio: number; recargoPct: number; volumenDiario: number | null;
  sugerenciaReparto: string | null;
};

// Recargo medio estimado sobre el precio marcado al comprar `cantidad`
// en un mercado que vende `volumenDiario`/día: hasta el 10% del volumen
// no se nota; llevarte un día entero de ventas encarece ~18% de media
// (las primeras salen al precio marcado, las últimas mucho más caras),
// y cantidades de varios días tienden a ~35-45%. Es una estimación
// prudente, no un dato: la profundidad real de órdenes no se publica.
function recargoPorCantidad(cantidad: number, volumenDiario: number | null): number {
  if (!volumenDiario || volumenDiario <= 0 || cantidad <= 0) return 0;
  const ratio = cantidad / volumenDiario;
  if (ratio <= 0.1) return 0;
  return Math.min(0.45, 0.45 * ((ratio - 0.1) / (ratio + 1.4)));
}

type VolumenesMaterial = Record<string, Record<string, number>>;
const cacheVolumenes = new Map<string, VolumenesMaterial>();
function useVolumenesMateriales(ids: string[], servidor: Perfil["servidor"]): VolumenesMaterial {
  const clave = `${servidor}:${[...new Set(ids)].sort().join(",")}`;
  const [volumenes, setVolumenes] = useState<VolumenesMaterial>(() => cacheVolumenes.get(clave) ?? {});
  useEffect(() => {
    if (!ids.length) return;
    const guardado = cacheVolumenes.get(clave);
    if (guardado) { setVolumenes(guardado); return; }
    let vivo = true;
    fetch("/api/volumen", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servidor, ids: [...new Set(ids)] }),
    }).then((r) => r.json()).then((d) => {
      if (vivo && d?.ok && d.volumenes) { cacheVolumenes.set(clave, d.volumenes); setVolumenes(d.volumenes); }
    }).catch(() => { /* sin volumen, sin recargo estimado */ });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  return volumenes;
}

const CIUDADES_COMPRA = ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"];

function calcularPlan(r: Resultado, unidadesPedidas: number, ciudadBase: string | null = null,
  impacto?: { volumenes?: VolumenesMaterial; factores?: Map<string, number>; unidadesConFoco?: number }) {
  const porCrafteo = Math.max(1, r.cantidadCraft ?? 1);
  const crafteos = Math.max(0, Math.ceil(unidadesPedidas / porCrafteo));
  const unidades = crafteos * porCrafteo;
  // Plan mixto: las primeras unidades con foco (retorno alto) y el resto
  // sin foco si sigue ganando plata. La compra neta usa el retorno medio
  // ponderado de ambos tramos.
  const unidadesConFoco = Math.max(0, Math.min(unidades,
    Math.floor((impacto?.unidadesConFoco ?? 0) / porCrafteo) * porCrafteo));
  const unidadesSinFoco = unidades - unidadesConFoco;
  const retornoMedio = unidades > 0
    ? (unidadesConFoco * (r.retornoConFoco ?? r.retorno) +
       unidadesSinFoco * (r.retornoSinFoco ?? r.retorno)) / unidades
    : r.retorno;
  const lineas: LineaCompra[] = r.materiales.map((m) => {
    // Con ciudadBase, todo se compra ahí a su precio (el llamador ya ha
    // comprobado que hay precio registrado para cada material).
    const enBase = ciudadBase ? m.preciosPorCiudad?.find((p) => p.ciudad === ciudadBase) : undefined;
    const precio = enBase?.precio ?? m.precioUnitario ?? (m.cantidadPorUnidad > 0 ? (m.costeBruto ?? 0) / m.cantidadPorUnidad : 0);
    const bruta = m.cantidadPorUnidad * unidades;
    const retornable = m.retornable !== false;
    const retornoEsperado = retornable ? bruta * retornoMedio : 0;
    // Compra neta esperada: lo que hay que comprar contando con reutilizar
    // lo que devuelve el retorno según el perfil (lugar, especialidad, foco,
    // bono diario ya van en r.retorno). Artefactos y no retornables, enteros.
    // Mínimo práctico: los materiales de un crafteo, porque para la primera
    // tanda hay que tenerlos en el inventario antes de que retorne nada.
    const minimoPrimerCrafteo = Math.min(bruta, m.cantidadPorUnidad * porCrafteo);
    const compra = Math.max(0, Math.ceil(Math.max(bruta - retornoEsperado, minimoPrimerCrafteo) - 1e-9));
    const ciudad = enBase ? ciudadBase! : m.ciudadCompra;
    const volumenDiario = impacto?.volumenes?.[m.id]?.[ciudad] ?? null;
    // En el Plan del día el factor viene calculado sobre la cantidad
    // total del material entre todos los objetos; aquí, sobre esta compra.
    const recargoPct = impacto?.factores?.get(`${m.id}|${ciudad}`)
      ?? recargoPorCantidad(compra, volumenDiario);
    const precioMedio = precio * (1 + recargoPct);
    let sugerenciaReparto: string | null = null;
    if (recargoPct >= 0.05) {
      const otra = (m.preciosPorCiudad ?? [])
        .filter((x) => x.ciudad !== ciudad && x.precio <= precioMedio)
        .sort((a, b) => a.precio - b.precio)[0];
      sugerenciaReparto = otra
        ? `reparte con ${otra.ciudad} (${fmt(otra.precio)}) u órdenes de compra`
        : "pon órdenes de compra o compra en varios días";
    }
    return {
      id: m.id, nombre: nombreMaterial(m.id, m.nombreEs), ciudad, precio,
      edadHoras: enBase ? enBase.edadHoras : m.edadHoras, bruta, retornoEsperado, compra,
      subtotal: compra * precioMedio, retornable, artefacto: Boolean(m.artefacto),
      precioMedio, recargoPct, volumenDiario, sugerenciaReparto,
    };
  });
  const costeCompra = lineas.reduce((s, l) => s + l.subtotal, 0);
  const tarifaTotal = r.tarifaEstacion * unidades;
  const recetaTotal = (r.plataReceta ?? 0) * unidades;
  const inversion = costeCompra + tarifaTotal + recetaTotal;
  const ingresos = r.venta.ingresoNeto * unidades;
  const ajustesVenta = costeAjustesCuota(r.venta.precio, unidades,
    r.volumenDiario, r.venta.modo === "orden");
  const beneficio = ingresos - inversion - ajustesVenta.coste;
  return {
    porCrafteo, crafteos, unidades, lineas, costeCompra, tarifaTotal, recetaTotal,
    inversion, ingresos, beneficio,
    ajustesCuotaEst: ajustesVenta.ajustes, costeAjustesCuota: ajustesVenta.coste,
    beneficioUnidad: unidades > 0 ? beneficio / unidades : 0,
    roi: inversion > 0 ? beneficio / inversion : 0,
    unidadesConFoco, unidadesSinFoco, retornoMedio,
    focoTotal: r.focoReal * unidadesConFoco,
    diasVenta: r.volumenDiario && r.volumenDiario > 0 ? unidades / r.volumenDiario : null,
  };
}

function PlanCrafteo({ r: rOriginal, perfil, manual, alCambiarManual }: {
  r: Resultado; perfil: Perfil; manual: PreciosManuales;
  alCambiarManual: (m: PreciosManuales) => void;
}) {
  const ponerPrecioVenta = (ciudad: string, precio: number | null) => {
    const venta = { ...manual.venta };
    if (precio === null) delete venta[ciudad]; else venta[ciudad] = precio;
    alCambiarManual({ ...manual, venta });
  };
  const ponerPrecioMaterial = (id: string, precio: number | null) => {
    const materiales = { ...manual.materiales };
    if (precio === null) delete materiales[id]; else materiales[id] = precio;
    alCambiarManual({ ...manual, materiales });
  };
  // Vía de producción: craftear encantado directo o craftear la versión
  // anterior/.0 y encantar con runas/almas/reliquias. Por defecto la
  // más barata según la comparativa; el usuario puede cambiarla.
  const [viaTipo, setViaTipo] = useState<ViaEncantar["tipo"]>(rOriginal.encantar?.mejorTipo ?? "directa");
  const [viaTocada, setViaTocada] = useState(false);
  useEffect(() => { setViaTipo(rOriginal.encantar?.mejorTipo ?? "directa"); setViaTocada(false); }, [rOriginal.id]);
  useEffect(() => {
    if (!viaTocada && rOriginal.encantar) setViaTipo(rOriginal.encantar.mejorTipo);
  }, [rOriginal.encantar, viaTocada]);
  const via = rOriginal.encantar?.vias.find((v) => v.tipo === viaTipo) ?? null;
  const r: Resultado = via && via.tipo !== "directa"
    ? { ...rOriginal, materiales: via.materiales, costeUnidad: via.costeUnidad,
        tarifaEstacion: via.tarifaEstacion, plataReceta: via.plataReceta,
        focoReal: via.focoReal, retorno: via.retorno,
        retornoConFoco: via.retornoConFoco ?? rOriginal.retornoConFoco,
        retornoSinFoco: via.retornoSinFoco ?? rOriginal.retornoSinFoco,
        ciudadCrafteo: via.ciudadCrafteo }
    : rOriginal;
  const [modo, setModo] = useState<"cantidad" | "auto">("cantidad");
  // Cantidad inicial recomendada: nunca por encima del volumen diario
  // registrado entre mercados con datos (si solo hay 20/día, no 100).
  const [cantidad, setCantidad] = useState(() => {
    const lote = Math.max(1, rOriginal.cantidadCraft ?? 1);
    const topes = [rOriginal.volumenDiario, rOriginal.volumenTotalMercados]
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    if (!topes.length) return lote;
    const tope = Math.floor(Math.min(...topes));
    return tope <= 0 ? 0 : Math.min(100, Math.max(lote, Math.floor(tope / lote) * lote));
  });
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>({});
  const [copiado, setCopiado] = useState("");
  useEffect(() => { if (!copiado.startsWith("✓")) return; const t = setTimeout(() => setCopiado(""), 2500); return () => clearTimeout(t); }, [copiado]);
  // Reparto entre mercados (solo sesión): null = todo en la
  // mejor opción actual; al teclear cantidades pasa a manual.
  const [repartoManual, setRepartoManual] = useState<Record<string, number> | null>(null);
  // Comprar todo en la ciudad base en vez de en la más barata de cada
  // material (solo sesión).
  const [compraEnBase, setCompraEnBase] = useState(false);
  useEffect(() => { setRepartoManual(null); setCompraEnBase(false); }, [r.id]);
  const volumenesMaterial = useVolumenesMateriales(
    [...r.materiales.map((m) => m.id),
     ...(rOriginal.encantar?.vias.flatMap((v) => v.materiales.map((m) => m.id)) ?? [])],
    perfil.servidor);

  // Modo «con mi capital y foco»: máximo viable y qué limita. El foco
  // solo limita las unidades con foco: si sin foco sigue habiendo
  // ganancia, el plan sigue hasta capital/volumen (con 0 de foco y 2M
  // ya no dice «casi nada»). Solo si sin foco se pierde plata manda el foco.
  const lotePlan = Math.max(1, r.cantidadCraft ?? 1);
  const beneficioSinFoco = r.beneficioSinFoco ?? (perfil.usarFoco && r.focoReal > 0 ? -Infinity : r.beneficioUnidad);
  const maxConFoco = perfil.usarFoco && r.focoReal > 0 && (r.beneficioConFoco ?? r.beneficioUnidad) > 0
    ? Math.floor(perfil.focoDisponible / r.focoReal / lotePlan) * lotePlan
    : 0;
  const conFocoPara = (u: number) => Math.min(Math.ceil(u / lotePlan) * lotePlan, maxConFoco);
  const planPara = (u: number, ciudadBase: string | null = null) =>
    calcularPlan(r, u, ciudadBase, { volumenes: volumenesMaterial, unidadesConFoco: conFocoPara(u) });
  const topesVolumenPlan = [r.volumenDiario, r.volumenTotalMercados]
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  const volumenRegistradoPlan = topesVolumenPlan.length ? Math.min(...topesVolumenPlan) : null;
  // Sin registro en ningún mercado: recomendación prudente de un lote,
  // no 100 a ciegas. Con registro, tope = ese volumen total.
  const limiteVolumen = volumenRegistradoPlan !== null
    ? Math.floor(volumenRegistradoPlan / lotePlan) * lotePlan
    : lotePlan;
  let unidadesAuto = 0;
  let factorAuto = "capital";
  {
    const costeMin = Math.min(r.costeUnidadConFoco ?? r.costeUnidad, r.costeUnidadSinFoco ?? r.costeUnidad);
    let hi = Math.floor(Math.min(
      limiteVolumen,
      beneficioSinFoco > 0 || !perfil.usarFoco || r.focoReal <= 0
        ? (costeMin > 0 ? perfil.capital / costeMin : 0)
        : maxConFoco,
    ) / lotePlan);
    let lo = 0;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (planPara(mid * lotePlan).inversion <= perfil.capital) lo = mid;
      else hi = mid - 1;
    }
    unidadesAuto = lo * lotePlan;
    if (unidadesAuto >= limiteVolumen) factorAuto = volumenRegistradoPlan !== null
      ? `volumen registrado (${fmt(Math.floor(volumenRegistradoPlan))}/día entre mercados con datos)`
      : "volumen sin registro (un lote prudente)";
    else if (beneficioSinFoco <= 0 && perfil.usarFoco && r.focoReal > 0 && unidadesAuto >= maxConFoco) factorAuto = "foco (sin foco pierde plata)";
    else factorAuto = "capital";
  }
  const limitante = { factor: factorAuto, unidades: unidadesAuto };
  const unidadesPlan = modo === "auto" ? unidadesAuto : Math.max(0, Math.floor(cantidad) || 0);
  const planOptimo = planPara(unidadesPlan);

  // --- Ciudad base para comprar todo en un sitio ---------------------------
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
  const planBase = sinPrecioEnBase.length === 0 ? planPara(unidadesPlan, ciudadBase) : null;
  const plan = compraEnBase && planBase ? planBase : planOptimo;
  const lineasPrecioViejo = plan.lineas.filter((l) => esPrecioViejo(l.edadHoras));

  const hayCompraFueraDeBase = planOptimo.lineas.some((l) => l.ciudad !== ciudadBase);
  const retornoTxt = plan.unidadesConFoco > 0 && plan.unidadesSinFoco > 0
    ? `${fmt(plan.unidadesConFoco)} con foco (${((r.retornoConFoco ?? r.retorno) * 100).toFixed(1)}%) + ${fmt(plan.unidadesSinFoco)} sin foco (${((r.retornoSinFoco ?? r.retorno) * 100).toFixed(1)}%)`
    : plan.unidadesConFoco > 0
      ? `con foco, retorno ${((r.retornoConFoco ?? r.retorno) * 100).toFixed(1)}%`
      : `sin foco, retorno ${((r.retornoSinFoco ?? r.retorno) * 100).toFixed(1)}%`;

  // --- Reparto entre mercados -------------------------------------
  // Todas las ciudades + Black Market con su precio (orden en ciudades,
  // instantáneo en BM, ya capado contra su media local), volumen/día y
  // campo de cantidad. Por defecto todo en la mejor opción; el usuario
  // reparte como quiera y el cálculo usa ese reparto.
  const MERCADOS_REPARTO = r.zonaSegura
    ? ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"]
    : ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien", "Black Market"];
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
    const ajustesFila = opcion
      ? costeAjustesCuota(opcion.precio, cantidad, volumen, opcion.modo === "orden" && ciudad !== "Black Market")
      : { ajustes: 0, coste: 0 };
    return {
      ciudad, opcion, volumen, cantidad,
      ajustesCuotaEst: ajustesFila.ajustes, costeAjustesCuota: ajustesFila.coste,
      ingresos: opcion ? opcion.ingresoNeto * cantidad : 0,
      dias: cantidad > 0 && volumen !== null && volumen > 0 ? cantidad / volumen : null,
    };
  });
  const sumaReparto = filasReparto.reduce((sum, f) => sum + f.cantidad, 0);
  const ingresosReparto = filasReparto.reduce((sum, f) => sum + f.ingresos, 0);
  const costeAjustesReparto = filasReparto.reduce((sum, f) => sum + f.costeAjustesCuota, 0);
  const ajustesReparto = filasReparto.reduce((sum, f) => sum + f.ajustesCuotaEst, 0);
  const beneficioReparto = ingresosReparto - plan.inversion - costeAjustesReparto;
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
      ...(via && via.tipo !== "directa" ? [`Vía: ${via.etiqueta} (encantar, sin retorno)`] : []),
      `Craftear: ${r.ciudadCrafteo} (${retornoTxt}${notaSinBonoCiudad(r)}) · mejor venta: ${etiquetaVenta(r.venta)} a ${fmt(r.venta.precio)}${manual.venta[r.venta.ciudad] !== undefined ? " (manual)" : ""}${r.venta.calidadEsperada ? " (esperado según calidad al craftear, estimación)" : ""}`,
      `Reparto (${fmt(sumaReparto)} de ${fmt(plan.unidades)} ud):`,
      ...filasReparto.filter((f) => f.cantidad > 0).map((f) =>
        `  ${fmt(f.cantidad)}× en ${etiquetaVenta({ ciudad: f.ciudad })} a ${f.opcion ? fmt(f.opcion.precio) : "sin precio"}${manual.venta[f.ciudad] !== undefined ? " (manual)" : ` (${edadTxt(f.opcion?.edadHoras ?? null)}${f.opcion?.precioViejo ? ", ⚠️ precio viejo: confírmalo en el juego" : ""}${f.opcion?.precioMercadoFino ? ", ⚠️ mercado fino, precio capado" : ""})`} = ${fmt(f.ingresos)} netos${f.costeAjustesCuota > 0 ? ` − ajustes de cuota est. ${fmt(f.costeAjustesCuota)} (~${f.ajustesCuotaEst.toFixed(1)} ajustes)` : ""}${f.dias !== null ? ` · ~${f.dias.toFixed(1)} días según volumen ${fmt(f.volumen ?? 0)}/día` : " · sin volumen registrado"}`),
      "",
      `Compra neta (${retornoTxt} en ${r.ciudadCrafteo}${r.esEspecialidad ? " (especialidad)" : ""}${r.bonus.diario > 0 ? ` y bono diario +${r.bonus.diario}%` : ""}:`,
    ];
    for (const [ciudad, ls] of porCiudad) {
      lineasTxt.push(`— ${ciudad}:`);
      for (const l of ls) lineasTxt.push(
        `  [ ] A COMPRAR ${fmt(l.compra)}× ${l.nombre} a ${fmt(l.precio)}${manual.materiales[l.id] !== undefined ? " (manual)" : ` (${edadTxt(l.edadHoras)}${esPrecioViejo(l.edadHoras) ? ", ⚠️ precio viejo: confírmalo en el juego, la orden puede ya no estar" : ""})`} = ${fmt(l.subtotal)}` +
        (l.retornable
          ? ` (necesita ${fmt(l.bruta)} en total, retorno esperado ${fmt(l.retornoEsperado)})`
          : ` (sin retorno${l.artefacto ? ", artefacto" : ""})`),
      );
    }
    if (compraEnBase && planBase) {
      lineasTxt.push("", `Todo en ${ciudadBase} (${fmt(planBase.costeCompra - planOptimo.costeCompra)} más, sin viajes).`);
    }
    lineasTxt.push(
      "",
      `Compra total: ${fmt(plan.costeCompra)} · tarifa estación: ${fmt(plan.tarifaTotal)}${plan.recetaTotal > 0 ? ` · plata de receta: ${fmt(plan.recetaTotal)}` : ""} · inversión: ${fmt(plan.inversion)}`,
      plan.unidadesConFoco > 0 ? `Foco total: ${fmt(plan.focoTotal)} (${fmt(plan.unidadesConFoco)} ud con foco, ${fmt(plan.unidadesSinFoco)} sin foco)` : "Sin foco",
      `Ingresos tras impuestos (reparto): ${fmt(ingresosReparto)}${costeAjustesReparto > 0 ? ` · ajustes de cuota est.: −${fmt(costeAjustesReparto)} (~${ajustesReparto.toFixed(1)} ajustes, ya restados)` : ""} · beneficio: ${fmt(beneficioReparto)} (${fmt(plan.unidades > 0 ? beneficioReparto / plan.unidades : 0)}/ud crafteada, ROI ${(plan.inversion > 0 ? (beneficioReparto / plan.inversion) * 100 : 0).toFixed(0)}%)`,
      "Retorno probabilístico; artefactos sin retorno.",
      ...(cantidadReparto("Black Market") > 0
        ? ["⚠️ Black Market: zonas rojas, full loot."]
        : []),
    );
    return lineasTxt.join("\n");
  };

  const copiar = async () => {
    const texto = textoLista();
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado("✓ Copiado");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = texto; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
      setCopiado("✓ Copiado");
    }
  };
  return (
    <div className="plan">
      <div className="row">
        <strong>Plan</strong>
        <span className="muted pequeno">no se guarda</span>
      </div>
      <AvisoLiquidez r={r} />
      {rOriginal.encantar && rOriginal.encantar.vias.length > 1 && (
        <div className="plan-modos" role="group" aria-label="Vía de producción">
          {rOriginal.encantar.vias.map((v) => (
            <button key={v.tipo} className={viaTipo === v.tipo ? "" : "secundario"}
              onClick={() => { setViaTipo(v.tipo); setViaTocada(true); }}>
              {v.etiqueta}{v.tipo === rOriginal.encantar!.mejorTipo ? " ★" : ""}
            </button>
          ))}
        </div>
      )}
      <div className="plan-modos" role="group" aria-label="Modo del plan">
        <button className={modo === "cantidad" ? "" : "secundario"} onClick={() => setModo("cantidad")}>Cantidad</button>
        <button className={modo === "auto" ? "" : "secundario"} onClick={() => setModo("auto")}>Capital y foco</button>
      </div>
      {modo === "cantidad" ? (
        <>
          <label>Unidades</label>
          <input type="number" min={1} value={cantidad}
            onChange={(e) => setCantidad(Math.max(0, Math.floor(Number(e.target.value)) || 0))} />
        </>
      ) : (
        <p className="muted">Máximo: <strong>{fmt(unidadesAuto)} ud</strong> · limita {limitante.factor}{unidadesAuto > 0 && <> · {fmt(Math.min(unidadesAuto, maxConFoco))} con foco + {fmt(Math.max(0, unidadesAuto - maxConFoco))} sin foco</>}</p>
      )}
      {plan.unidades === 0 ? (
        <p className="muted">No sale ni 1 ud. Sube capital/foco.</p>
      ) : (
        <>
          <p className="muted">
            <strong>{fmt(plan.unidades)} ud</strong>{plan.porCrafteo > 1 && <> ({fmt(plan.crafteos)}×{plan.porCrafteo})</>} · craftear: <strong>{r.ciudadCrafteo}</strong> ({retornoTxt}{notaSinBonoCiudad(r)}) · vender: <strong>{etiquetaVenta(r.venta)}</strong> a {fmt(r.venta.precio)}{manual.venta[r.venta.ciudad] !== undefined ? <> <span className="marca-manual">manual</span></> : <> ({edadTxt(r.venta.edadHoras)})</>}
          </p>
          <div className="cifras">
            <span className={`principal ${beneficioReparto >= 0 ? "cifra-pos" : "cifra-neg"}`}><small>Beneficio</small><strong className={beneficioReparto >= 0 ? "pos" : "neg"}>{beneficioReparto >= 0 ? "+" : ""}{fmt(beneficioReparto)}</strong></span>
            <span><small>Inversión</small><strong className="dorado">{fmt(plan.inversion)}</strong></span>
            {plan.unidadesConFoco > 0 && <span><small>Foco</small><strong className="dorado">{fmt(plan.focoTotal)}</strong></span>}
            <span><small>Ingresos</small><strong>{fmt(ingresosReparto)}</strong></span>
            <span><small>ROI</small><strong className={beneficioReparto >= 0 ? "pos" : "neg"}>{(plan.inversion > 0 ? (beneficioReparto / plan.inversion) * 100 : 0).toFixed(0)}%</strong></span>
          </div>
          <h3>Reparto</h3>
          <div className="plan-modos">
            <button className="secundario" onClick={() => setRepartoManual(null)}>Todo en la mejor</button>
            <button className="secundario" onClick={repartirSegunVolumen}>Según volumen</button>
            {sumaReparto !== plan.unidades && sumaReparto > 0 && (
              <button className="secundario" onClick={ajustarRepartoAlTotal}>Ajustar ({fmt(plan.unidades)} ud)</button>
            )}
          </div>
          {filasReparto.map((f) => (
            <div className="reparto-fila" key={f.ciudad}>
              <span className="reparto-info">
                <strong>{etiquetaVenta({ ciudad: f.ciudad })}</strong>
                {f.ciudad === r.venta.ciudad && <> · mejor</>}<br />
                {f.opcion ? (
                  <span className="muted">
                    <EditorPrecio precioApp={f.opcion.sinPrecioApp ? null : f.opcion.precio} manual={manual.venta[f.ciudad]}
                      etiqueta={`Precio de venta manual en ${f.ciudad}`}
                      alCambiar={(p) => ponerPrecioVenta(f.ciudad, p)} />
                    {manual.venta[f.ciudad] === undefined && <> ({edadTxt(f.opcion.edadHoras)})</>}
                    {f.opcion.sinPrecioApp && <> · sin precio en la app</>} · neto {fmt(f.opcion.ingresoNeto)}/ud · {f.volumen !== null ? fmt(f.volumen) : "?"}/día
                    {f.opcion.precioViejo && <> · <span className="alerta-inline">⚠️ precio viejo</span></>}
                    {(f.opcion.precioMercadoFino || f.opcion.precioAjustado) && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}
                    {f.cantidad > 0 && <> · {fmt(f.ingresos)}{f.costeAjustesCuota > 0 && <> − ajustes cuota est. {fmt(f.costeAjustesCuota)} (~{f.ajustesCuotaEst.toFixed(1)})</>}{f.dias !== null ? <> · ~{f.dias.toFixed(1)} días</> : <> · sin volumen</>}</>}
                    {f.volumen !== null && f.cantidad > f.volumen && f.cantidad > 0 && <> · <span className="alerta-inline">⚠️ &gt; volumen/día</span></>}
                  </span>
                ) : (
                  <span className="muted">
                    <EditorPrecio precioApp={null} manual={manual.venta[f.ciudad]}
                      etiqueta={`Precio de venta manual en ${f.ciudad}`}
                      alCambiar={(p) => ponerPrecioVenta(f.ciudad, p)} />
                    {" "}sin precio en la app{f.volumen !== null && <> · {fmt(f.volumen)}/día</>}
                  </span>
                )}
              </span>
              <input className="reparto-cantidad" type="number" min={0} inputMode="numeric"
                aria-label={`Unidades a vender en ${f.ciudad}`}
                value={f.cantidad} disabled={!f.opcion}
                onChange={(e) => ponerCantidadReparto(f.ciudad, Number(e.target.value))} />
            </div>
          ))}
          <p className="muted">Reparto <strong>{fmt(sumaReparto)}/{fmt(plan.unidades)}</strong> · ingresos <strong className="pos">{fmt(ingresosReparto)}</strong>{costeAjustesReparto > 0 && <> · ajustes de cuota est. <strong className="neg">−{fmt(costeAjustesReparto)}</strong> (~{ajustesReparto.toFixed(1)} ajustes, ya restados del beneficio)</>}{diasReparto !== null && <> · ~{diasReparto.toFixed(1)} días</>}{repartoManual && <> · vs mejor <strong className={beneficioReparto - plan.beneficio >= 0 ? "pos" : "neg"}>{beneficioReparto - plan.beneficio >= 0 ? "+" : ""}{fmt(beneficioReparto - plan.beneficio)}</strong></>}</p>
          {filasReparto.some((f) => f.cantidad > 0 && f.opcion?.precioViejo) && (
            <div className="aviso">⚠️ Precio viejo: {filasReparto.filter((f) => f.cantidad > 0 && f.opcion?.precioViejo).map((f) => etiquetaVenta({ ciudad: f.ciudad })).join(", ")}. Confírmalo.</div>
          )}
          {sumaReparto !== plan.unidades && (
            <div className="aviso">⚠️ Reparto {fmt(sumaReparto)} ≠ plan {fmt(plan.unidades)} ud. Pulsa «Ajustar».</div>
          )}
          {filasReparto.some((f) => f.cantidad > 0 && !f.opcion) && (
            <div className="aviso">⚠️ Cantidad sin precio: {filasReparto.filter((f) => f.cantidad > 0 && !f.opcion).map((f) => etiquetaVenta({ ciudad: f.ciudad })).join(", ")}. Pon precio manual o quita la cantidad.</div>
          )}
          {hayCompraFueraDeBase && planBase && (
            <div className="plan-modos">
              {compraEnBase ? (
                <button className="secundario" onClick={() => setCompraEnBase(false)}>Comprar en la más barata</button>
              ) : (
                <button className="secundario" onClick={() => setCompraEnBase(true)}>
                  Comprar todo en {ciudadBase} (+{fmt(planBase.costeCompra - planOptimo.costeCompra)}, sin viajes)
                </button>
              )}
            </div>
          )}
          <h3>Compra por ciudad</h3>
          {[...porCiudad.entries()].map(([ciudad, ls]) => (
            <div key={ciudad}>
              <div className="row"><strong>{ciudad}</strong>
                <span className="dorado"><strong>subtotal {fmt(ls.reduce((s, l) => s + l.subtotal, 0))}</strong></span></div>
              {ls.map((l) => (
                <div className="compra" key={l.id}>
                  <input type="checkbox" checked={Boolean(marcadas[l.id])}
                    onChange={(e) => setMarcadas({ ...marcadas, [l.id]: e.target.checked })} />
                  <IconoObjeto id={l.id} nombre={l.nombre} tam={34} />
                  <span className={marcadas[l.id] ? "comprado" : ""}>
                    <span className="material-cantidad">{fmt(l.compra)}×</span> <strong className="material-nombre">{l.nombre}</strong>
                    <span className="material-ciudad">📍 {ciudad}</span>
                    <br /><span className="muted">a <EditorPrecio precioApp={l.precio > 0 ? l.precio : null} manual={manual.materiales[l.id]}
                      etiqueta={`Precio manual de ${l.nombre}`}
                      alCambiar={(p) => ponerPrecioMaterial(l.id, p)} />
                      {manual.materiales[l.id] === undefined && <> ({edadTxt(l.edadHoras)}{esPrecioViejo(l.edadHoras) && <> · <span className="alerta-inline">⚠️ precio viejo</span></>})</>} = <strong className="dorado">{fmt(l.subtotal)}</strong></span>
                    {l.recargoPct >= 0.01 && <> · <span className="alerta-inline">⚠️ cantidad grande: precio medio est. {fmt(l.precioMedio)} (+{(l.recargoPct * 100).toFixed(0)}%)</span></>}
                    <br /><span className="muted">
                      {l.retornable
                        ? <>bruta {fmt(l.bruta)} − retorno {fmt(l.retornoEsperado)} ({(plan.retornoMedio * 100).toFixed(1)}% medio) → comprar {fmt(l.compra)}</>
                        : <>sin retorno{l.artefacto ? " (artefacto)" : ""}: a comprar {fmt(l.compra)}</>}
                      {l.recargoPct >= 0.05 && l.volumenDiario !== null && <> · es {fmt(l.compra / Math.max(1, l.volumenDiario) * 100)}% de las ventas/día ahí{l.sugerenciaReparto && <>: {l.sugerenciaReparto}</>}</>}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          ))}
          <p className="muted pequeno">Ya descuenta el retorno ({retornoTxt}). Puede sobrar/faltar 1 ud.{plan.lineas.some((l) => l.recargoPct >= 0.01) && <> Precio medio estimado según cantidad frente a ventas/día: al comprar mucho, el precio sube.</>}</p>
          <p className="muted pequeno">Compra {fmt(plan.costeCompra)} + tarifa {fmt(plan.tarifaTotal)}{plan.recetaTotal > 0 && <> + receta {fmt(plan.recetaTotal)}</>} = inversión {fmt(plan.inversion)} · beneficio {fmt(plan.unidades > 0 ? beneficioReparto / plan.unidades : 0)}/ud</p>
          {lineasPrecioViejo.length > 0 && (
            <div className="aviso">⚠️ Precio viejo: {lineasPrecioViejo.map((l) => `${l.nombre} (${l.ciudad})`).join(", ")}. Confírmalo.</div>
          )}
          {diasReparto !== null && diasReparto > 1 && (
            <div className="aviso">⚠️ Venta lenta: ~{diasReparto.toFixed(1)} días.</div>
          )}
          {sinVolumenReparto.length > 0 && (
            <div className="aviso">⚠️ Sin ventas: {sinVolumenReparto.map((f) => etiquetaVenta({ ciudad: f.ciudad })).join(", ")}.</div>
          )}
          {modo === "cantidad" && plan.inversion > perfil.capital && (
            <div className="aviso">⚠️ Inversión ({fmt(plan.inversion)}) &gt; tu capital ({fmt(perfil.capital)}).</div>
          )}
          {volumenRegistradoPlan !== null && plan.unidades > Math.floor(volumenRegistradoPlan) && (
            <div className="aviso">⚠️ Volumen bajo/sin registro: {fmt(Math.floor(volumenRegistradoPlan))}/día registrados entre mercados con datos; no hagas más de {fmt(Math.floor(volumenRegistradoPlan))}.</div>
          )}
          {volumenRegistradoPlan === null && plan.unidades > lotePlan && (
            <div className="aviso">⚠️ Volumen sin registro en los mercados: no hagas más de {fmt(lotePlan)} hasta comprobar ventas en el juego.</div>
          )}
          {plan.unidadesSinFoco > 0 && perfil.usarFoco && beneficioSinFoco <= 0 && (
            <div className="aviso">⚠️ Sin foco pierde plata: solo {fmt(plan.unidadesConFoco)} ud con foco salen a cuenta.</div>
          )}
          {cantidadReparto("Black Market") > 0 && <div className="aviso">⚠️ Black Market: zonas rojas, full loot.</div>}
          {beneficioReparto < 0 && <div className="aviso">⚠️ Pierde plata.</div>}
          <div className="row">
            <button className="secundario" onClick={copiar}>{copiado.startsWith("✓") ? "✓ Copiado" : "Copiar lista"}</button>
            {copiado && !copiado.startsWith("✓") && <span className="muted">{copiado}</span>}
          </div>
        </>
      )}
    </div>
  );
}


function DetalleResultado({ r: rBase, perfil, esFavorito, alAlternarFavorito }: {
  r: Resultado; perfil: Perfil; esFavorito?: boolean; alAlternarFavorito?: () => void;
}) {
  // Precios manuales de este objeto: se mantienen al refrescar precios,
  // se descartan al cambiar de objeto y no se guardan en ningún sitio.
  const [manual, setManual] = useState<PreciosManuales>(SIN_MANUALES);
  useEffect(() => { setManual(SIN_MANUALES); }, [rBase.id]);
  const r = aplicarPreciosManuales(rBase, manual);
  const [planAbierto, setPlanAbierto] = useState(false);
  // Comparativa de encantar: viene en el buscador; desde el top se pide
  // al abrir el detalle (solo equipo .1-.3; a .4 no se puede encantar).
  const [encantarFetch, setEncantarFetch] = useState<ComparativaEncantar | null>(null);
  const encantarCrudo = rBase.encantar ?? encantarFetch;
  const encantar = encantarCrudo
    ? aplicarPreciosManuales({ ...rBase, encantar: encantarCrudo }, manual).encantar
    : null;
  const esEquipoEncantable = r.enchant >= 1 && r.enchant <= 3 && r.categoria !== "food" && r.categoria !== "potion";
  useEffect(() => {
    setEncantarFetch(null);
    if (!esEquipoEncantable || r.encantar) return;
    let vivo = true;
    fetch("/api/buscar", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ perfil, id: r.id }),
    }).then((res) => res.json()).then((datos) => {
      if (vivo && datos?.resultado?.encantar) setEncantarFetch(datos.resultado.encantar);
    }).catch(() => { /* sin comparativa, el detalle sigue igual */ });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id, esEquipoEncantable]);
  return (
    <div className="muted">
      <AvisoLiquidez r={r} />
      {alAlternarFavorito && (
        <div className="row">
          <span className="muted pequeno">{esFavorito ? "★ En favoritos" : "☆ Vigilar en favoritos"}</span>
          <BotonFavorito activo={Boolean(esFavorito)} onClick={alAlternarFavorito} />
        </div>
      )}
      <div className="cifras">
        <span className={`principal ${r.beneficioUnidad >= 0 ? "cifra-pos" : "cifra-neg"}`}><small>Beneficio/ud</small><strong className={r.beneficioUnidad >= 0 ? "pos" : "neg"}>{r.beneficioUnidad >= 0 ? "+" : ""}{fmt(r.beneficioUnidad)}</strong></span>
        <span><small>Coste/ud</small><strong>{fmt(r.costeUnidad)}</strong></span>
        <span><small>Potencial/día</small><strong className={r.potencialDiario >= 0 ? "pos" : "neg"}>{fmt(r.potencialDiario)}</strong></span>
        {perfil.usarFoco && <span><small>Foco/ud</small><strong className="dorado">{fmt(r.focoReal)}</strong></span>}
        {r.volumenDiario !== null && <span><small>Vende/día</small><strong className="dorado">{fmt(r.volumenDiario)}</strong></span>}
        <span><small>ROI</small><strong className={r.roi >= 0 ? "pos" : "neg"}>{(r.roi * 100).toFixed(0)}%</strong></span>
      </div>
      <p className="muted">
        Craftear: <strong>{r.ciudadCrafteo}</strong>{r.esEspecialidad ? " (especialidad)" : ""} · retorno {(r.retorno * 100).toFixed(1)}%{notaSinBonoCiudad(r)}<br />
        Vender: <strong>{etiquetaVenta(r.venta)}</strong> a <EditorPrecio precioApp={rBase.venta.precio}
          manual={manual.venta[r.venta.ciudad]} etiqueta={`Precio de venta manual en ${r.venta.ciudad}`}
          alCambiar={(p) => {
            const venta = { ...manual.venta };
            if (p === null) delete venta[r.venta.ciudad]; else venta[r.venta.ciudad] = p;
            setManual({ ...manual, venta });
          }} />
        {manual.venta[r.venta.ciudad] === undefined && <> ({edadTxt(r.venta.edadHoras)})</>} · neto {fmt(r.venta.ingresoNeto)}/ud{r.venta.impuesto !== undefined && <> (impuesto {(r.venta.impuesto * 100).toFixed(0)}%{perfil.premium ? " Premium" : " sin Premium"}{r.venta.setup ? ` + orden ${(r.venta.setup * 100).toFixed(1)}%` : ""})</>}
        {(r.venta.precioMercadoFino || r.venta.avisoMercadoFino) && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}
        {r.volumenDiario !== null && <> · {fmt(r.volumenDiario)}/día ahí{r.volumenTotalMercados != null && r.volumenTotalMercados !== r.volumenDiario && <> · {fmt(r.volumenTotalMercados)}/día total</>}</>}
        <br />Potencial {fmt(r.unidadesPotenciales)} ud/día
        {(r.unidadesConFoco ?? 0) > 0 && (r.unidadesSinFoco ?? 0) > 0
          ? <> ({fmt(r.unidadesConFoco!)} con foco + {fmt(r.unidadesSinFoco!)} sin foco; limita {r.factorLimitante})</>
          : <> (limita {r.factorLimitante})</>}
        {perfil.usarFoco && r.beneficioSinFoco !== undefined && r.focoReal > 0 && (
          <> · sin foco: <strong className={r.beneficioSinFoco >= 0 ? "pos" : "neg"}>{r.beneficioSinFoco >= 0 ? "+" : ""}{fmt(r.beneficioSinFoco)}/ud</strong></>
        )}
        {perfil.usarFoco && r.plataPorFoco !== null && <> · {r.plataPorFoco.toFixed(1)} plata/foco</>}
        {(r.costeAjustesCuota ?? 0) > 0 && <><br />Ajustes de cuota est.: ~{(r.ajustesCuotaEst ?? 0).toFixed(1)} ajustes al vender {fmt(r.unidadesPotenciales)} ud ahí, −{fmt(r.costeAjustesCuota ?? 0)} (ya restado del beneficio)</>}
      </p>
      {r.venta.esBlackMarket && <div className="aviso">⚠️ Black Market: zonas rojas, full loot.</div>}
      {r.avisos.length > 0 && <div className="aviso">⚠️ {r.avisos.join(" ")}</div>}
      <details className="secundario">
        <summary>Más detalle</summary>
        <p className="muted pequeno">
          Bono {r.bonus.total} (base {r.bonus.base} + especialidad {r.bonus.especialidad} + foco {r.bonus.foco} + diario {r.bonus.diario})
          {r.costeMateriales !== undefined && <> · materiales {fmt(r.costeMateriales)}/ud + tarifa {fmt(r.tarifaEstacion)}/ud</>}
          {r.venta.impuesto !== undefined && <> · impuesto {(r.venta.impuesto * 100).toFixed(0)}%{r.venta.setup ? ` + orden ${(r.venta.setup * 100).toFixed(1)}%` : ""}</>}
          {r.venta.precioOriginal ? <> · orden a {fmt(r.venta.precioOriginal)}</> : null}
          {perfil.usarFoco && r.focoBaseUnidad !== undefined && r.focoBaseUnidad > r.focoReal + 0.5 && <> · foco base {fmt(r.focoBaseUnidad)}/ud</>}
        </p>
        {r.venta.calidadEsperada && (
          <p className="muted pequeno">Calidad esperada: {fmt(r.venta.calidadEsperada.puntos)} puntos · esperado {fmt(r.venta.precio)} vs Normal {fmt(r.venta.calidadEsperada.precioNormal)}.{" "}
            {r.venta.calidadEsperada.calidades.map((c) => (
              <span className="material" key={c.calidad}>{c.nombre} {(c.probabilidad * 100).toFixed(c.probabilidad < 0.01 ? 2 : 1)}% a {fmt(c.precio)}{c.precioOriginal === null && <> (estimado)</>}{(c.precioMercadoFino || c.precioAjustado) && <> ⚠️ capado</>}</span>
            ))}</p>
        )}
        {r.venta.alternativa && (
          <p className="muted pequeno">Alternativa: {etiquetaVenta(r.venta.alternativa)} a {fmt(r.venta.alternativa.precio)} ({edadTxt(r.venta.alternativa.edadHoras)}), neto {fmt(r.venta.alternativa.ingresoNeto)}/ud{r.venta.alternativa.precioMercadoFino && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}.</p>
        )}
        {r.volumenPorMercado && (
          <p className="muted pequeno">Ventas/día:{" "}
            {[...r.volumenPorMercado].sort((a, b) => b.volumenDiario - a.volumenDiario).map((m) => (
              <span className="material" key={m.ciudad}>{m.ciudad === r.venta.ciudad ? <strong>{m.ciudad} {fmt(m.volumenDiario)}</strong> : <>{m.ciudad} {fmt(m.volumenDiario)}</>}</span>
            ))}</p>
        )}
      </details>

      {r.enchant === 4 && r.categoria !== "food" && r.categoria !== "potion" && (
        <p className="muted pequeno">✨ .4 no se encanta.</p>
      )}
      {encantar && encantar.vias.length > 0 && (
        <div className="encantar">
          <h3>✨ Encantar vs directo</h3>
          {encantar.vias.map((v) => (
            <p className="muted" key={v.tipo}>
              {v.tipo === encantar.mejorTipo ? <strong>★ {v.etiqueta}</strong> : v.etiqueta}
              {" · coste "}<strong>{fmt(v.costeUnidad)}/ud</strong>
              {" · beneficio "}<strong className={v.beneficioUnidad >= 0 ? "pos" : "neg"}>{v.beneficioUnidad >= 0 ? "+" : ""}{fmt(v.beneficioUnidad)}/ud</strong>
              {v.tipo !== "directa" && (
                <> · {v.materiales.filter((m) => /_(RUNE|SOUL|RELIC)$/.test(m.id)).map((m) => (
                  <span className="material" key={m.id}>{fmt(m.cantidadPorUnidad)}× {nombreMaterial(m.id, m.nombreEs)} a {fmt(m.precioUnitario ?? 0)} en {m.ciudadCompra} ({edadTxt(m.edadHoras)}{esPrecioViejo(m.edadHoras) && <> <span className="alerta-inline">⚠️ viejo</span></>})</span>
                ))}</>
              )}
            </p>
          ))}
          {encantar.vias.length > 1 && (
            <p className="muted">
              {encantar.diferencia > 0
                ? <>Encantar: <strong className="pos">{fmt(encantar.diferencia)}/ud más barato</strong>.</>
                : <>Directo: <strong className="pos">{fmt(-encantar.diferencia)}/ud más barato</strong>.</>}
              {" "}El plan usa ★.
            </p>
          )}
          {encantar.aviso && <div className="aviso">⚠️ {encantar.aviso}</div>}
        </div>
      )}
      {hayManuales(manual) && (
        <p className="muted pequeno">
          Precios <span className="marca-manual">manual</span> en uso.{" "}
          <button type="button" className="volver-app" onClick={() => setManual(SIN_MANUALES)}>
            Volver a los precios de la app
          </button>
        </p>
      )}
      <button className="secundario" onClick={() => setPlanAbierto(!planAbierto)}>
        {planAbierto ? "Cerrar plan" : "Plan y lista de compra"}
      </button>
      {planAbierto && <PlanCrafteo r={encantar ? { ...r, encantar } : r} perfil={perfil}
        manual={manual} alCambiarManual={setManual} />}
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
  const [tab, setTab] = useState<"craftear" | "plan-dia" | "estudiar" | "rutas" | "perfil">("craftear");
  const [perfil, setPerfil] = useState<Perfil>(PERFIL_POR_DEFECTO);
  // Guardar el perfil en este dispositivo (localStorage), sin cuenta.
  const [guardarPerfil, setGuardarPerfil] = useState(true);
  const perfilCargadoRef = useRef(false);
  const [aviso, setAviso] = useState("");
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [info, setInfo] = useState("Cargando ranking con precios reales…");
  const [orden, setOrden] = useState("potencialDiario");
  const [soloZonaSegura, setSoloZonaSegura] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [ultima, setUltima] = useState<Date | null>(null);
  const [cuentaAtras, setCuentaAtras] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [itemBuscadoId, setItemBuscadoId] = useState<string | null>(null);
  const [calculoBuscado, setCalculoBuscado] = useState<CalculoBuscado | null>(null);
  const [estadoBuscado, setEstadoBuscado] = useState("");
  // Favoritos guardados en este dispositivo, con aviso por umbral de
  // beneficio/ud. Se recalculan con el perfil al abrir y en cada refresco.
  const [favoritos, setFavoritos] = useState<Favorito[]>([]);
  const [favCalculos, setFavCalculos] = useState<Record<string, CalculoBuscado | null>>({});
  const [favCargando, setFavCargando] = useState(false);
  const [permisoNotif, setPermisoNotif] = useState<string>("default");
  const favoritosRef = useRef<Favorito[]>([]);
  const favoritosCargadosRef = useRef(false);
  const avisadosRef = useRef<Set<string>>(new Set());
  const itemBuscadoRef = useRef<string | null>(null);
  const busquedaSeq = useRef(0);
  const enCurso = useRef(false);
  const versionRef = useRef<string | null>(null);
  const limiteRef = useRef<number>(0);
  const perfilRef = useRef(perfil); perfilRef.current = perfil;
  const ordenRef = useRef(orden); ordenRef.current = orden;
  const zonaSeguraRef = useRef(soloZonaSegura); zonaSeguraRef.current = soloZonaSegura;
  // 15 min por defecto; ?refrescoSegundos=20 solo para probar el mecanismo.
  const intervaloMs = useRef(15 * 60 * 1000);
  useEffect(() => {
    const seg = Number(new URLSearchParams(location.search).get("refrescoSegundos"));
    if (seg >= 10 && seg <= 3600) intervaloMs.current = seg * 1000;
  }, []);

  const calcularBuscado = useCallback(async (id: string, p: Perfil) => {
    setEstadoBuscado("Calculando…");
    try {
      const r = await fetch("/api/buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, id }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      edadBaseMs = Date.now();
      setCalculoBuscado(d);
      setEstadoBuscado(d.preciosLeidosEn ? `Precios ${new Date(d.preciosLeidosEn).toLocaleTimeString("es-ES")}.` : "");
    } catch (e) {
      setEstadoBuscado(`Error: ${(e as Error).message}`);
    }
  }, []);

  const recalcularFavoritos = useCallback(async (p: Perfil, favs: Favorito[]) => {
    if (favs.length === 0) { setFavCalculos({}); return; }
    setFavCargando(true);
    const entradas = await Promise.all(favs.map(async (f) => {
      try {
        const r = await fetch("/api/buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, id: f.id }) });
        const d = await r.json();
        return [f.id, r.ok && d.ok ? (d as CalculoBuscado) : null] as const;
      } catch { return [f.id, null] as const; }
    }));
    const calculos = Object.fromEntries(entradas);
    setFavCalculos(calculos);
    setFavCargando(false);
    // Aviso: beneficio/ud por encima del umbral. Notificación del
    // navegador solo si dio permiso, una vez por visita y favorito
    // hasta que vuelva a bajar del umbral.
    for (const f of favs) {
      const res = calculos[f.id]?.resultado;
      const supera = f.umbral !== null && res !== undefined && res.beneficioUnidad > f.umbral;
      if (supera && !avisadosRef.current.has(f.id)) {
        avisadosRef.current.add(f.id);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(`★ ${f.nombreEs} T${f.tier}${f.enchant ? `.${f.enchant}` : ""}: +${fmt(res.beneficioUnidad)} plata/ud`, {
              body: `Supera tu aviso de ${fmt(f.umbral!)} plata/ud. Vender: ${etiquetaVenta(res.venta)}.`,
            });
          } catch { /* el aviso visual de la web sigue ahí */ }
        }
      } else if (!supera) {
        avisadosRef.current.delete(f.id);
      }
    }
  }, []);

  const cargarRanking = useCallback(async (p: Perfil, ord: string, segura = zonaSeguraRef.current) => {
    if (enCurso.current) return; // sin solapar peticiones
    enCurso.current = true;
    setCargando(true);
    try {
      const r = await fetch("/api/ranking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, filtros: { orden: ord, limite: 40, soloZonaSegura: segura } }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      // Despliegue nuevo con la pestaña abierta: recargar para no seguir
      // viendo el bundle anterior (p. ej. ciudad de crafteo ya corregida).
      if (d.version && versionRef.current && d.version !== versionRef.current) {
        location.reload();
        return;
      }
      if (d.version) versionRef.current = d.version;
      edadBaseMs = Date.now();
      setResultados(d.resultados);
      if (itemBuscadoRef.current) calcularBuscado(itemBuscadoRef.current, p);
      recalcularFavoritos(p, favoritosRef.current);
      const leidos = d.preciosLeidosEn ? new Date(d.preciosLeidosEn) : new Date(d.generadoEn);
      setUltima(leidos);
      limiteRef.current = Date.now() + intervaloMs.current;
      const bonos = (d.bonoDiario?.bonos ?? []).map((b: { nombreOriginal?: string; categoria: string; valor: number }) => `+${b.valor}% ${b.nombreOriginal ?? b.categoria}`).join(" · ");
      setInfo(`${bonos ? `Bono hoy: ${bonos}. ` : ""}${d.avisos?.length ? d.avisos.join(" ") : ""}`);
    } catch (e) {
      setInfo(`Error: ${(e as Error).message}`);
      limiteRef.current = Date.now() + 60 * 1000; // reintento en 1 min
    }
    enCurso.current = false;
    setCargando(false);
  }, [calcularBuscado, recalcularFavoritos]);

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

  // Sin cuenta: si el jugador dejó su perfil guardado en este dispositivo
  // se carga solo al entrar; si no, valores por defecto (Europe, Premium).
  useEffect(() => {
    const favs = leerFavoritos();
    setFavoritos(favs);
    favoritosRef.current = favs;
    favoritosCargadosRef.current = true;
    if (typeof Notification !== "undefined") setPermisoNotif(Notification.permission);
    const guardado = leerPerfilGuardado();
    setGuardarPerfil(guardado.guardar);
    const inicial = guardado.perfil ?? PERFIL_POR_DEFECTO;
    if (guardado.perfil) setPerfil(guardado.perfil);
    perfilCargadoRef.current = true;
    cargarRanking(inicial, "potencialDiario");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cada cambio del perfil se guarda en el dispositivo (si el interruptor
  // está encendido), para no rellenar las specs en la próxima visita. La
  // primera pasada se salta: aún no se ha leído lo guardado y pisaría el
  // perfil del jugador con los valores por defecto.
  const primeraPasadaRef = useRef(true);
  useEffect(() => {
    if (primeraPasadaRef.current) { primeraPasadaRef.current = false; return; }
    if (!perfilCargadoRef.current) return;
    if (guardarPerfil) guardarPerfilEnDispositivo(perfil);
    else noGuardarPerfil();
  }, [perfil, guardarPerfil]);

  const borrarGuardado = () => {
    borrarPerfilGuardado();
    // Apagar el interruptor para que el efecto de guardado no lo vuelva a
    // escribir con los valores de esta visita.
    setGuardarPerfil(false);
    setAviso("Guardado borrado.");
  };

  useEffect(() => {
    favoritosRef.current = favoritos;
    if (favoritosCargadosRef.current) guardarFavoritos(favoritos);
  }, [favoritos]);

  const esFavorito = (id: string) => favoritos.some((f) => f.id === id);
  const alternarFavorito = (info: InfoFavorito, beneficioActual?: number) => {
    if (esFavorito(info.id)) {
      setFavoritos(favoritos.filter((f) => f.id !== info.id));
      avisadosRef.current.delete(info.id);
    } else {
      // Umbral inicial: el beneficio de ahora, para avisar si sube de ahí.
      const nuevo: Favorito = { ...info, umbral: beneficioActual !== undefined ? Math.floor(beneficioActual) : null };
      const favs = [...favoritos, nuevo];
      setFavoritos(favs);
      recalcularFavoritos(perfilRef.current, favs);
    }
  };
  const cambiarUmbral = (id: string, texto: string) => {
    const n = texto.trim() === "" ? null : Number(texto);
    setFavoritos(favoritos.map((f) => f.id === id ? { ...f, umbral: n !== null && Number.isFinite(n) ? n : null } : f));
    avisadosRef.current.delete(id);
  };
  const pedirNotificaciones = async () => {
    if (typeof Notification === "undefined") { setPermisoNotif("unsupported"); return; }
    try { setPermisoNotif(await Notification.requestPermission()); } catch { /* sin permiso */ }
  };
  const favoritosEnAviso = favoritos.filter((f) => {
    const res = favCalculos[f.id]?.resultado;
    return f.umbral !== null && res !== undefined && res.beneficioUnidad > f.umbral;
  });

  // Atajos: «/» va al buscador, Esc lo limpia. Botón volver arriba
  // cuando se ha bajado bastante en listas largas.
  const [verArriba, setVerArriba] = useState(false);
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const destino = e.target as HTMLElement | null;
      const escribiendo = destino && (destino.tagName === "INPUT" || destino.tagName === "TEXTAREA" || destino.tagName === "SELECT");
      if (e.key === "/" && !escribiendo) {
        e.preventDefault();
        setTab("craftear");
        requestAnimationFrame(() => document.getElementById("buscador-item")?.focus());
      } else if (e.key === "Escape" && destino?.id === "buscador-item") {
        limpiarBuscado();
        (destino as HTMLInputElement).blur();
      }
    };
    const alScroll = () => setVerArriba(window.scrollY > 700);
    document.addEventListener("keydown", alTecla);
    window.addEventListener("scroll", alScroll, { passive: true });
    return () => { document.removeEventListener("keydown", alTecla); window.removeEventListener("scroll", alScroll); };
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
        <h1>Qué craftear</h1>
        <p>Beneficio, volumen, dónde comprar y vender.</p>
        <div className="hero-estado" role="status">
          <span className={cargando ? "punto cargando" : "punto"} aria-hidden />
          {ultima
            ? <>Precios {ultima.toLocaleTimeString("es-ES")}{cuentaAtras !== null && <> · refresco en {Math.floor(cuentaAtras / 60)}:{String(cuentaAtras % 60).padStart(2, "0")}</>}</>
            : "Leyendo precios…"}
        </div>
      </header>
      <div className="chips">
        <span className="chip">{perfil.servidor}</span>
        <span className="chip">{perfil.premium ? "Premium" : "Sin Premium"}</span>
        <span className="chip">{perfil.usarFoco ? `Con foco (${fmt(perfil.focoDisponible)})` : "Sin foco"}</span>
        <span className="chip">{perfil.lugarCrafteo === "ho" ? `HO: ${perfil.mapaHO || "sin mapa"}` : perfil.lugarCrafteo === "ciudad-normal" ? perfil.ciudadNormal : "Ciudad con bono"}</span>
        <span className="chip">Capital {fmt(perfil.capital)}</span>
        <span className="chip">{perfil.calidadEsperada ? "Calidad esperada" : "Solo calidad Normal"}</span>
        {soloZonaSegura && <span className="chip">Solo zona segura</span>}
      </div>
      {aviso && <div className="aviso">{aviso}</div>}

      {tab === "craftear" && (
        <section className="panel-tab" key="craftear">
          <h2>Qué craftear</h2>
          {info && <p className="muted">{info}</p>}
          <p className="muted pequeno">Neto con materiales, retorno e impuestos. Precios AODP: mira su edad.</p>

          {favoritosEnAviso.length > 0 && (
            <div className="aviso aviso-favorito" role="alert">
              🔔 <strong>Favoritos:</strong>{" "}
              {favoritosEnAviso.map((f) => {
                const res = favCalculos[f.id]!.resultado!;
                return `${f.nombreEs} T${f.tier}${f.enchant ? `.${f.enchant}` : ""} a +${fmt(res.beneficioUnidad)} plata/ud (tu aviso: ${fmt(f.umbral!)})`;
              }).join(" · ")}
            </div>
          )}

          <div className="card favoritos">
            <div className="row">
              <strong>★ Favoritos</strong>
              {favoritos.length > 0 && permisoNotif === "default" && (
                <button className="secundario pequeno-btn" onClick={pedirNotificaciones}>Notificaciones</button>
              )}
            </div>
            {favoritos.length === 0 ? (
              <div className="favoritos-vacio">
                <span className="favoritos-vacio-estrella" aria-hidden>☆</span>
                <p className="muted pequeno">Sin favoritos. Pulsa ☆ en el top y lo vigilas aquí, con aviso si sube.</p>
              </div>
            ) : (
              <>
                <p className="muted pequeno">Se recalculan cada 15 min con la web abierta.{permisoNotif === "denied" && " Notificaciones bloqueadas: aviso solo en la web."}</p>
                {favoritos.map((f) => {
                  const calc = favCalculos[f.id];
                  const res = calc?.resultado;
                  const enAviso = f.umbral !== null && res !== undefined && res.beneficioUnidad > f.umbral;
                  return (
                    <div className={`favorito-fila${enAviso ? " en-aviso" : ""}`} key={f.id}>
                      <IconoObjeto id={f.id} nombre={f.nombreEs} tam={40} />
                      <span className="objeto-info favorito-info">
                        <strong>{f.nombreEs}</strong> <EtiquetaTier tier={f.tier} enchant={f.enchant} />
                        {enAviso && <> <span className="alerta-roja">🔔 supera tu aviso</span></>}<br />
                        {res ? (
                          <span className="muted">
                            <span className={res.beneficioUnidad >= 0 ? "pos beneficio" : "neg beneficio"}>{res.beneficioUnidad >= 0 ? "+" : ""}{fmt(res.beneficioUnidad)} plata/ud</span>
                            {" · "}<span className={`potencial ${res.potencialDiario >= 0 ? "pos" : "neg"}`}>{fmt(res.potencialDiario)}/día</span>
                            {res.volumenDiario !== null && <> · {fmt(res.volumenDiario)}/día</>}
                            {" · vender: "}{etiquetaVenta(res.venta)}
                            {(res.volumenTotalMercados ?? 99) < 5 && <> · <span className="alerta-roja">⚠️ casi no se compra</span></>}
                          </span>
                        ) : <span className="muted">{favCargando ? "Calculando…" : calc === null ? "Sin cálculo." : "Calculando…"}</span>}
                      </span>
                      <span className="favorito-umbral">
                        <label htmlFor={`umbral-${f.id}`}>Avisar si &gt;</label>
                        <input id={`umbral-${f.id}`} type="number" inputMode="numeric" placeholder="—"
                          value={f.umbral ?? ""} onChange={(e) => cambiarUmbral(f.id, e.target.value)} />
                      </span>
                      <BotonFavorito activo onClick={() => alternarFavorito(f)} />
                    </div>
                  );
                })}
              </>
            )}
          </div>

          <div className="card buscador">
            <label htmlFor="buscador-item">Buscar objeto (T1–T8)</label>
            <input id="buscador-item" type="search" value={busqueda} placeholder="espada ancha t6.2…  (pulsa /)"
              onChange={(e) => alEscribirBusqueda(e.target.value)} autoComplete="off" />
            {buscando && <p className="muted">Buscando…</p>}
            {!buscando && busqueda.trim().length >= 2 && sugerencias.length === 0 && !itemBuscadoId && (
              <p className="muted">Sin resultados.</p>
            )}
            {sugerencias.length > 0 && (
              <div className="sugerencias">
                {sugerencias.map((s) => (
                  <div key={s.id} className="sugerencia-fila">
                    <button className="sugerencia" onClick={() => elegirSugerencia(s)}>
                      <IconoObjeto id={s.id} nombre={s.nombreEs} tam={36} />
                      <span className="objeto-info"><strong>{s.nombreEs}</strong> <EtiquetaTier tier={s.tier} enchant={s.enchant} /><br />
                      <span className="muted">{s.nombre} · {s.categoria}</span></span>
                    </button>
                    <BotonFavorito activo={esFavorito(s.id)} onClick={() => alternarFavorito(s)} />
                  </div>
                ))}
              </div>
            )}
            {itemBuscadoId && (
              <>
                <div className="row">
                  <span className="muted">{estadoBuscado}</span>
                  <button className="secundario" onClick={limpiarBuscado}>Limpiar</button>
                </div>
                {calculoBuscado && (
                  <div className="objeto">
                    <div className="objeto-titulo">
                      <IconoObjeto id={calculoBuscado.item.id} nombre={calculoBuscado.item.nombreEs} />
                      <span className="objeto-info">
                        <strong>{calculoBuscado.item.nombreEs}</strong> <EtiquetaTier tier={calculoBuscado.item.tier} enchant={calculoBuscado.item.enchant} /><br />
                        {calculoBuscado.calculable && calculoBuscado.resultado ? (
                          <span className={calculoBuscado.resultado.beneficioUnidad >= 0 ? "pos beneficio" : "neg beneficio"}>
                            {calculoBuscado.resultado.beneficioUnidad >= 0 ? "+" : ""}{fmt(calculoBuscado.resultado.beneficioUnidad)} plata/ud
                            {calculoBuscado.resultado.venta.volumenSinComprobar
                              ? " · ⚠️ volumen sin comprobar"
                              : calculoBuscado.resultado.venta.precioSinValidar || (calculoBuscado.resultado.volumenTotalMercados ?? 99) < 5
                              ? " · ⚠️ casi no se compra"
                              : calculoBuscado.rentable ? " · rentable" : " · no rentable"}
                            {perfil.usarFoco && <> · foco {fmt(calculoBuscado.resultado.focoReal)}/ud{calculoBuscado.resultado.plataPorFoco !== null && <> · {calculoBuscado.resultado.plataPorFoco.toFixed(1)} plata/foco</>}</>}
                            {(calculoBuscado.resultado.venta.avisoMercadoFino ?? calculoBuscado.resultado.venta.precioMercadoFino) && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}
                          </span>
                        ) : <span className="neg beneficio">Sin cálculo: {calculoBuscado.motivo}</span>}
                      </span>
                    </div>
                    {(calculoBuscado.avisos ?? []).map((a, i) => <div className="aviso" key={i}>{a}</div>)}
                    {calculoBuscado.calculable && calculoBuscado.resultado && (
                      <DetalleResultado r={calculoBuscado.resultado} perfil={perfil}
                        esFavorito={esFavorito(calculoBuscado.item.id)}
                        alAlternarFavorito={() => alternarFavorito(calculoBuscado.item, calculoBuscado.resultado!.beneficioUnidad)} />
                    )}
                    {!calculoBuscado.calculable && calculoBuscado.preciosCrudos && (
                      <div className="muted">
                        {calculoBuscado.preciosCrudos.map((pc) => (
                          <div key={pc.id}>
                            <strong>{pc.esElObjeto ? "Objeto" : "Material"}: {nombreMaterial(pc.id, pc.nombreEs)}</strong><br />
                            {pc.porCiudad.filter((c) => c.ventaMin > 0 || c.compraMax > 0).length === 0
                              ? "Sin precios."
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
          <label>
            <input type="checkbox" checked={soloZonaSegura}
              onChange={(e) => { setSoloZonaSegura(e.target.checked); cargarRanking(perfil, orden, e.target.checked); }} />
            {" "}Solo zona segura
          </label>
          <p className="muted pequeno">Compra, crafteo y venta sin Caerleon, Black Market ni HO.</p>
          <label>Ordenar por</label>
          <select value={orden} onChange={(e) => { setOrden(e.target.value); cargarRanking(perfil, e.target.value); }}>
            <option value="potencialDiario">Potencial diario</option>
            <option value="beneficioUnidad">Beneficio/ud</option>
            <option value="roi">ROI</option>
            <option value="plataPorFoco">Plata/foco</option>
            <option value="volumenDiario">Ventas/día</option>
          </select>
          <button className="secundario" disabled={cargando} onClick={() => cargarRanking(perfil, orden)}>{cargando ? "Actualizando…" : "Actualizar"}</button>
          {cargando && resultados.length === 0 && (
            <div aria-label="Leyendo precios" aria-busy="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <div className="card esqueleto" key={i} aria-hidden>
                  <span className="esq esq-icono" /><span className="esq-lineas"><span className="esq esq-l1" /><span className="esq esq-l2" /></span>
                </div>
              ))}
            </div>
          )}
          {!cargando && resultados.length === 0 && (
            <div className="card vacio">
              <p>Sin resultados{perfil.edadMaxHoras > 0 ? ` con precios de hasta ${perfil.edadMaxHoras} h` : ""}.</p>
              {perfil.edadMaxHoras > 0 && perfil.edadMaxHoras < 72 && (
                <>
                  <p className="muted pequeno">Suele pasar cuando la fuente lleva horas sin precios nuevos de materiales. Puedes ampliar la edad, pero revisa la antigüedad de cada precio antes de craftear.</p>
                  <button className="secundario" onClick={() => { const p = { ...perfil, edadMaxHoras: 72 }; setPerfil(p); cargarRanking(p, orden); }}>
                    Ver top con precios de hasta 72 h
                  </button>
                </>
              )}
              {soloZonaSegura && <p className="muted pequeno">También está activo «Solo zona segura».</p>}
            </div>
          )}
          {resultados.map((r, i) => (
            <details className="card objeto" key={r.id}>
              <summary>
                <span className="rango">{i + 1}</span>
                <IconoObjeto id={r.id} nombre={r.nombreEs || r.nombre} />
                <BotonFavorito activo={esFavorito(r.id)} onClick={() => alternarFavorito({ id: r.id, nombreEs: r.nombreEs || r.nombre, tier: r.tier, enchant: r.enchant }, r.beneficioUnidad)} />
                <span className="objeto-info">
                  <strong>{r.nombreEs || r.nombre}</strong> <EtiquetaTier tier={r.tier} enchant={r.enchant} /><br />
                  <span className={r.beneficioUnidad >= 0 ? "pos beneficio" : "neg beneficio"}>{r.beneficioUnidad >= 0 ? "+" : ""}{fmt(r.beneficioUnidad)} plata/ud</span>
                  <span className="muted"> · </span><span className={`potencial ${r.potencialDiario >= 0 ? "pos" : "neg"}`}>{fmt(r.potencialDiario)}/día</span><span className="muted"> · vender: {etiquetaVenta(r.venta)}{r.volumenDiario !== null && <> · {fmt(r.volumenDiario)}/día</>}{perfil.usarFoco && <> · foco {fmt(r.focoReal)}/ud</>}{(r.venta.avisoMercadoFino ?? r.venta.precioMercadoFino) && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}{r.venta.volumenSinComprobar && <> · <span className="alerta-inline">⚠️ volumen sin comprobar</span></>}{!r.venta.volumenSinComprobar && (r.volumenTotalMercados ?? 99) < 5 && <> · <span className="alerta-roja">⚠️ casi no se compra</span></>}{r.volumenDiario === 0 && (r.volumenTotalMercados ?? 0) >= 5 && <> · <span className="alerta-inline">⚠️ sin ventas ahí</span></>}</span>
                </span>
              </summary>
              <DetalleResultado r={r} perfil={perfil} esFavorito={esFavorito(r.id)}
                alAlternarFavorito={() => alternarFavorito({ id: r.id, nombreEs: r.nombreEs || r.nombre, tier: r.tier, enchant: r.enchant }, r.beneficioUnidad)} />
            </details>
          ))}
          <AdSlot />
        </section>
      )}

      {tab === "plan-dia" && <div className="panel-tab" key="plan-dia"><PlanDia perfil={perfil} soloZonaSegura={soloZonaSegura} setSoloZonaSegura={setSoloZonaSegura} /></div>}
      {tab === "estudiar" && <div className="panel-tab" key="estudiar"><Estudiar perfil={perfil} /></div>}
      {tab === "rutas" && <div className="panel-tab" key="rutas"><Rutas perfil={perfil} /></div>}
      {tab === "perfil" && <div className="panel-tab" key="perfil"><PerfilTab perfil={perfil} setPerfil={setPerfil} setAviso={setAviso} alGuardar={(p) => cargarRanking(p, orden)}
        guardarPerfil={guardarPerfil} setGuardarPerfil={setGuardarPerfil} borrarGuardado={borrarGuardado} /></div>}

      {verArriba && (
        <button type="button" className="volver-arriba" aria-label="Volver arriba" title="Volver arriba"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>↑</button>
      )}
      <nav className="tabs">
        {([["craftear", "Qué craftear"], ["plan-dia", "Plan del día"], ["estudiar", "Estudiar"], ["rutas", "Rutas"], ["perfil", "Mi perfil"]] as const).map(([id, nombre]) => (
          <button key={id} className={tab === id ? "activa" : ""} onClick={() => setTab(id)}>{nombre}</button>
        ))}
      </nav>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Plan del día: combina 3-5 objetos del top según specs, capital y foco,
// sin saturar el volumen diario de cada mercado, y da la ruta de compra
// por ciudades. Solo sesión, no se guarda nada.
// ---------------------------------------------------------------------------

type ItemPlanDia = {
  r: Resultado;
  unidades: number;
  unidadesConFoco: number;
  unidadesSinFoco: number;
  inversion: number;
  foco: number;
  beneficio: number;
  ingresos: number;
  reparto: { ciudad: string; unidades: number; precio: number; ingresoNeto: number; volumen: number; ajustesCuotaEst: number; costeAjustesCuota: number }[];
  costeAjustesCuota: number;
  lineas: LineaCompra[];
};

type ParadaCompra = {
  ciudad: string;
  visita: number; // 1ª, 2ª… vez que la ruta pasa por esta ciudad
  lineas: (LineaCompra & { para: string })[];
  subtotal: number;
  minutosDesdeAnterior: number | null;
  rojas: number;
  crafteos: { nombre: string; unidades: number; origen: string; retorno: number; nota: string }[];
  ventas: { nombre: string; unidades: number; precio: number; blackMarket: boolean }[];
};

function etiquetaParada(p: ParadaCompra): string {
  const partes: string[] = [];
  if (p.lineas.length) partes.push("Comprar");
  if (p.crafteos.length) partes.push("craftear");
  if (p.ventas.length) partes.push("vender");
  if (!partes.length) return "Parada";
  const texto = partes.join(" + ");
  return partes.length === 1 && partes[0] === "Comprar"
    ? "Solo comprar"
    : texto.charAt(0).toUpperCase() + texto.slice(1);
}

function PlanDia({ perfil, soloZonaSegura, setSoloZonaSegura }: { perfil: Perfil; soloZonaSegura: boolean; setSoloZonaSegura: (v: boolean) => void }) {
  const [plata, setPlata] = useState(perfil.capital);
  const [conFoco, setConFoco] = useState(perfil.usarFoco);
  const [foco, setFoco] = useState(perfil.focoDisponible);
  const [estado, setEstado] = useState("");
  const [items, setItems] = useState<ItemPlanDia[]>([]);
  const [paradas, setParadas] = useState<ParadaCompra[]>([]);
  const [base, setBase] = useState("");
  const [copiado, setCopiado] = useState("");
  useEffect(() => { if (!copiado.startsWith("✓")) return; const t = setTimeout(() => setCopiado(""), 2500); return () => clearTimeout(t); }, [copiado]);
  const [generando, setGenerando] = useState(false);

  const generar = async () => {
    const capital = Math.max(0, Math.floor(plata) || 0);
    const focoDisp = conFoco ? Math.max(0, Math.floor(foco) || 0) : 0;
    if (capital <= 0) { setEstado("Pon la plata."); return; }
    setGenerando(true);
    setEstado("Leyendo el top…");
    try {
      const perfilPlan: Perfil = { ...perfil, capital, usarFoco: conFoco, focoDisponible: focoDisp };
      const resp = await fetch("/api/ranking", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfil: perfilPlan, filtros: { orden: "potencialDiario", limite: 100, soloRentables: true, soloDesbloqueados: true, soloZonaSegura } }),
      });
      const d = await resp.json();
      if (!resp.ok || !d.ok) throw new Error(d.error ?? resp.status);
      const candidatos = (d.resultados as Resultado[])
        .filter((r) => r.beneficioUnidad > 0 && !r.venta.precioSinValidar && (r.volumenTotalMercados ?? 0) >= 5)
        .map((r) => {
          const costeCon = r.costeUnidadConFoco ?? r.costeUnidad;
          const costeSin = r.costeUnidadSinFoco ?? r.costeUnidad;
          const beneficioCon = r.beneficioConFoco ?? r.beneficioUnidad;
          const beneficioSin = r.beneficioSinFoco ?? (conFoco && r.focoReal > 0 ? -Infinity : r.beneficioUnidad);
          // Mercados donde vender hoy sin saturar: precio fresco, rentable
          // ahí y con volumen diario registrado; tope = ese volumen.
          const mercados = (r.mercadosVenta ?? [])
            .filter((m) => !m.precioViejo && m.ingresoNeto > Math.min(costeCon, costeSin))
            .map((m) => ({
              ciudad: m.ciudad, precio: m.precio, ingresoNeto: m.ingresoNeto,
              volumen: r.volumenPorMercado?.find((v) => v.ciudad === m.ciudad)?.volumenDiario
                ?? (m.ciudad === r.venta.ciudad ? r.volumenDiario ?? 0 : 0),
            }))
            .filter((m) => m.volumen >= 1)
            .sort((a, b) => b.ingresoNeto - a.ingresoNeto);
          const lote = Math.max(1, r.cantidadCraft ?? 1);
          // Tope duro: nunca recomendar más que el volumen diario
          // registrado entre mercados con datos (ni que la suma de los
          // mercados utilizables). Si solo se registran 20/día en total,
          // el plan no propone 100 aunque sobre capital y foco.
          const volumenRegistrado = r.volumenTotalMercados ?? mercados.reduce((sum, m) => sum + m.volumen, 0);
          const maxUnidades = Math.floor(Math.min(
            mercados.reduce((sum, m) => sum + Math.floor(m.volumen), 0),
            volumenRegistrado,
          ) / lote) * lote;
          const costeRef = beneficioSin > 0 ? costeSin : costeCon;
          const lotesPosibles = Math.max(1, Math.floor(Math.min(maxUnidades, capital / Math.max(1, costeRef)) / lote));
          return {
            r, mercados, maxUnidades, volumenRegistrado, lote,
            costeCon, costeSin, beneficioCon, beneficioSin,
            paso: lote * Math.max(1, Math.floor(lotesPosibles / 40)),
            unidades: 0, unidadesConFoco: 0, costeAcumulado: 0, score: 0,
          };
        })
        .filter((c) => c.maxUnidades >= c.lote && (c.beneficioSin > 0 || (conFoco && focoDisp > 0 && c.beneficioCon > 0)));
      if (!candidatos.length) {
        setItems([]); setParadas([]);
        setEstado(soloZonaSegura
          ? "Sin plan rentable en zona segura con lo desbloqueado. Revisa Mi perfil."
          : "Sin plan rentable con lo desbloqueado. Revisa Mi perfil.");
        return;
      }

      // Asignación voraz por lotes mixta con/sin foco: el foco solo
      // limita las unidades con foco de cada objeto; agotado el foco, si
      // sin foco sigue ganando plata se sigue hasta capital/volumen.
      // Tope por objeto (45% del capital y del foco) para diversificar
      // en 3-5 objetos; máximo 5 objetos distintos.
      let capitalLibre = capital;
      let focoLibre = focoDisp;
      for (;;) {
        const elegidosAhora = candidatos.filter((c) => c.unidades > 0).length;
        let mejor: {
          c: (typeof candidatos)[number]; paso: number; conPaso: number;
          costePaso: number; focoPaso: number; score: number;
        } | null = null;
        for (const c of candidatos) {
          if (c.unidades === 0 && elegidosAhora >= 5) continue;
          let paso = Math.min(c.paso, c.maxUnidades - c.unidades);
          if (candidatos.length >= 3) {
            const costeMin = Math.min(c.costeCon, c.costeSin);
            paso = Math.min(paso, Math.floor((capital * 0.45 - c.costeAcumulado) / Math.max(1, costeMin)));
          }
          paso = Math.floor(paso / c.lote) * c.lote;
          if (paso < c.lote) continue;
          const maxConObjeto = conFoco && focoDisp > 0 && c.r.focoReal > 0 && c.beneficioCon > 0
            ? (candidatos.length >= 3
                ? Math.floor(focoDisp * 0.45 / c.r.focoReal / c.lote) * c.lote
                : Number.POSITIVE_INFINITY)
            : 0;
          const conDisponible = Math.max(0, Math.min(
            maxConObjeto - c.unidadesConFoco,
            c.r.focoReal > 0 ? Math.floor(focoLibre / c.r.focoReal / c.lote) * c.lote : 0,
          ));
          let conPaso = Math.min(paso, conDisponible);
          if (paso - conPaso > 0 && c.beneficioSin <= 0) {
            paso = conPaso;
            if (paso < c.lote) continue;
          }
          let costePaso = conPaso * c.costeCon + (paso - conPaso) * c.costeSin;
          if (costePaso > capitalLibre) {
            paso = Math.floor(paso * (capitalLibre / costePaso) / c.lote) * c.lote;
            if (paso < c.lote) continue;
            conPaso = Math.min(paso, conDisponible);
            if (paso - conPaso > 0 && c.beneficioSin <= 0) {
              paso = conPaso;
              if (paso < c.lote) continue;
            }
            costePaso = conPaso * c.costeCon + (paso - conPaso) * c.costeSin;
            if (costePaso > capitalLibre) continue;
          }
          const beneficioPaso = conPaso * c.beneficioCon + (paso - conPaso) * c.beneficioSin;
          if (beneficioPaso <= 0) continue;
          const focoPaso = conPaso * c.r.focoReal;
          const recurso = costePaso / capital + (focoDisp > 0 ? focoPaso / focoDisp : 0);
          const score = recurso > 0 ? beneficioPaso / recurso : 0;
          if (!mejor || score > mejor.score) mejor = { c, paso, conPaso, costePaso, focoPaso, score };
        }
        if (!mejor) break;
        mejor.c.unidades += mejor.paso;
        mejor.c.unidadesConFoco += mejor.conPaso;
        mejor.c.costeAcumulado += mejor.costePaso;
        mejor.c.score = mejor.score;
        capitalLibre -= mejor.costePaso;
        focoLibre -= mejor.focoPaso;
      }

      // Cifras finales con la lista neta real (calcularPlan); si la compra
      // neta se pasa de capital/foco, se recortan lotes del menos eficiente.
      const elegidos = candidatos.filter((c) => c.unidades > 0);
      // Volumen diario de los materiales para el impacto en precio al
      // comprar cantidades grandes (p. ej. miles de lombrices).
      let volumenes: VolumenesMaterial = {};
      try {
        const idsMat = [...new Set(elegidos.flatMap((c) => c.r.materiales.map((m) => m.id)))];
        const rv = await fetch("/api/volumen", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ servidor: perfil.servidor, ids: idsMat }),
        });
        const dv = await rv.json();
        if (dv?.ok && dv.volumenes) volumenes = dv.volumenes;
      } catch { /* sin volumen, sin recargo estimado */ }
      const construir = (): ItemPlanDia[] => {
        // Factor de recargo por material+ciudad sobre la cantidad TOTAL
        // del plan: comprar 5.000 lombrices entre dos objetos impacta
        // igual que en una sola compra.
        const totales = new Map<string, number>();
        for (const c of elegidos.filter((x) => x.unidades > 0)) {
          for (const l of calcularPlan(c.r, c.unidades, null, { unidadesConFoco: c.unidadesConFoco }).lineas) {
            totales.set(`${l.id}|${l.ciudad}`, (totales.get(`${l.id}|${l.ciudad}`) ?? 0) + l.compra);
          }
        }
        const factores = new Map<string, number>();
        for (const [clave, cantidad] of totales) {
          const [id, ciudad] = clave.split("|");
          factores.set(clave, recargoPorCantidad(cantidad, volumenes[id]?.[ciudad] ?? null));
        }
        return elegidos.filter((c) => c.unidades > 0).map((c) => {
        const plan = calcularPlan(c.r, c.unidades, null, { volumenes, factores, unidadesConFoco: c.unidadesConFoco });
        let quedan = plan.unidades;
        const reparto: ItemPlanDia["reparto"] = [];
        for (const m of c.mercados) {
          if (quedan <= 0) break;
          const u = Math.min(quedan, Math.floor(m.volumen));
          if (u > 0) {
            const aj = costeAjustesCuota(m.precio, u, m.volumen, m.ciudad !== "Black Market");
            reparto.push({ ciudad: m.ciudad, unidades: u, precio: m.precio, ingresoNeto: m.ingresoNeto, volumen: m.volumen, ajustesCuotaEst: aj.ajustes, costeAjustesCuota: aj.coste });
            quedan -= u;
          }
        }
        // Sin desbordar: si quedan unidades por encima del volumen
        // registrado no se fuerzan en un mercado; el recorte de abajo
        // las quita del plan.
        const ingresos = reparto.reduce((s, x) => s + x.unidades * x.ingresoNeto, 0);
        const costeAjustes = reparto.reduce((s, x) => s + x.costeAjustesCuota, 0);
        return {
          r: c.r, unidades: plan.unidades, unidadesConFoco: plan.unidadesConFoco,
          unidadesSinFoco: plan.unidadesSinFoco, inversion: plan.inversion,
          foco: plan.focoTotal, ingresos, costeAjustesCuota: costeAjustes,
          beneficio: ingresos - plan.inversion - costeAjustes, reparto, lineas: plan.lineas,
        };
        });
      };
      let finales = construir();
      let guard = 0;
      while (guard++ < 500 && finales.length &&
        (finales.reduce((s, i) => s + i.inversion, 0) > capital ||
          (conFoco && finales.reduce((s, i) => s + i.foco, 0) > focoDisp))) {
        const peor = [...elegidos].filter((c) => c.unidades > 0).sort((a, b) => a.score - b.score)[0];
        if (!peor) break;
        peor.unidades = Math.max(0, peor.unidades - peor.lote);
        peor.unidadesConFoco = Math.min(peor.unidadesConFoco, peor.unidades);
        finales = construir();
      }
      finales = finales.filter((i) => i.beneficio > 0);
      if (!finales.length) {
        setItems([]); setParadas([]);
        setEstado("Sin plan rentable con eso.");
        return;
      }

      // Ruta con el mínimo de vueltas y restricciones duras por objeto:
      // comprar materiales → craftear → vender. Una venta nunca va antes
      // de craftear ese objeto, aunque la ciudad de venta ya se visitara
      // para comprar; si eso obliga a volver, sale como segunda visita.
      const conteoCrafteo = new Map<string, number>();
      for (const i of finales) conteoCrafteo.set(i.r.ciudadCrafteo, (conteoCrafteo.get(i.r.ciudadCrafteo) ?? 0) + 1);
      const ciudadBase = [...conteoCrafteo.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const ciudadVenta = (c: string) => (c === "Black Market" ? "Caerleon" : c);
      type PayloadAccion =
        | { tipo: "comprar"; item: number; linea: LineaCompra & { para: string } }
        | { tipo: "craftear"; item: number; crafteo: ParadaCompra["crafteos"][number] }
        | { tipo: "vender"; item: number; venta: ParadaCompra["ventas"][number] };
      const acciones: AccionRuta[] = [];
      const payloads: PayloadAccion[] = [];
      const comprasPorItem: number[][] = [];
      finales.forEach((i, item) => {
        const nombre = `${i.r.nombreEs || i.r.nombre} T${i.r.tier}${i.r.enchant ? `.${i.r.enchant}` : ""}`;
        const compras: number[] = [];
        for (const l of i.lineas) {
          compras.push(acciones.length);
          acciones.push({ ciudad: l.ciudad, deps: [] });
          payloads.push({ tipo: "comprar", item, linea: { ...l, para: nombre } });
        }
        comprasPorItem.push(compras);
        const sinBono = !i.r.ciudadBono && i.r.lugarCrafteo !== "ho";
        const idxCrafteo = acciones.length;
        acciones.push({ ciudad: i.r.ciudadCrafteo, deps: compras });
        payloads.push({
          tipo: "craftear", item,
          crafteo: {
            nombre, unidades: i.unidades, origen: "",
            retorno: i.unidades > 0
              ? (i.unidadesConFoco * (i.r.retornoConFoco ?? i.r.retorno) +
                 i.unidadesSinFoco * (i.r.retornoSinFoco ?? i.r.retorno)) / i.unidades
              : i.r.retorno,
            nota: sinBono ? "sin bono de ciudad: mismo retorno en cualquier ciudad, craftea donde compres/vendas" : "",
          },
        });
        for (const x of i.reparto) {
          acciones.push({ ciudad: ciudadVenta(x.ciudad), deps: [idxCrafteo] });
          payloads.push({
            tipo: "vender", item,
            venta: { nombre, unidades: x.unidades, precio: x.precio, blackMarket: x.ciudad === "Black Market" },
          });
        }
      });
      const tiempo = async (desde: string, hasta: string) => {
        if (desde === hasta) return { minutos: 0, rojas: 0 };
        try {
          const r = await fetch(`/api/routes?origen=${encodeURIComponent(desde)}&destino=${encodeURIComponent(hasta)}&modo=segura&velocidad=normal`);
          const datos = await r.json();
          return datos?.ok && datos.ruta?.resumen
            ? { minutos: datos.ruta.resumen.minutosEstimados as number, rojas: datos.ruta.resumen.zonasRojasONegras as number }
            : null;
        } catch { return null; }
      };
      // Matriz de tiempos entre base y ciudades de la ruta, en paralelo.
      const nodos = [...new Set([ciudadBase, ...acciones.map((a) => a.ciudad)])];
      const matriz = new Map<string, { minutos: number; rojas: number } | null>();
      await Promise.all(nodos.flatMap((a) => nodos.filter((b) => b !== a).map(async (b) => {
        matriz.set(`${a}>${b}`, await tiempo(a, b));
      })));
      const costeTramo = (a: string, b: string) =>
        a === b ? 0 : matriz.get(`${a}>${b}`)?.minutos ?? 60; // sin ruta fija (Brecilien/HO): coste alto estimado
      const visitas = optimizarRuta(acciones, ciudadBase, costeTramo);
      const visitaDeAccion = new Map<number, number>();
      visitas.forEach((v, idx) => v.acciones.forEach((a) => visitaDeAccion.set(a, idx)));
      const ordenadas: ParadaCompra[] = [];
      const conteoVisitas = new Map<string, number>();
      let anterior = ciudadBase;
      visitas.forEach((visita, idxVisita) => {
        const lineasMap = new Map<string, LineaCompra & { para: string }>();
        const crafteos: ParadaCompra["crafteos"] = [];
        const ventas: ParadaCompra["ventas"] = [];
        for (const idxAccion of visita.acciones) {
          const payload = payloads[idxAccion];
          if (payload.tipo === "comprar") {
            const previa = lineasMap.get(payload.linea.id);
            if (previa) {
              previa.compra += payload.linea.compra; previa.bruta += payload.linea.bruta;
              previa.retornoEsperado += payload.linea.retornoEsperado; previa.subtotal += payload.linea.subtotal;
            } else {
              lineasMap.set(payload.linea.id, { ...payload.linea });
            }
          } else if (payload.tipo === "craftear") {
            const compras = comprasPorItem[payload.item];
            const aqui = compras.some((c) => visitaDeAccion.get(c) === idxVisita);
            const antes = compras.some((c) => (visitaDeAccion.get(c) ?? 0) < idxVisita);
            const origen = aqui && antes
              ? "con lo comprado aquí y antes"
              : antes ? "con lo comprado antes" : "con lo comprado aquí";
            crafteos.push({ ...payload.crafteo, origen });
          } else {
            ventas.push(payload.venta);
          }
        }
        const lineas = [...lineasMap.values()];
        const tramo = anterior === visita.ciudad ? { minutos: 0, rojas: 0 } : matriz.get(`${anterior}>${visita.ciudad}`) ?? null;
        const numVisita = (conteoVisitas.get(visita.ciudad) ?? 0) + 1;
        conteoVisitas.set(visita.ciudad, numVisita);
        ordenadas.push({
          ciudad: visita.ciudad, visita: numVisita, lineas,
          subtotal: lineas.reduce((s, l) => s + l.subtotal, 0),
          minutosDesdeAnterior: tramo ? tramo.minutos : null,
          rojas: tramo?.rojas ?? 0,
          crafteos, ventas,
        });
        anterior = visita.ciudad;
      });

      setBase(ciudadBase);
      setItems(finales);
      setParadas(ordenadas);
      setCopiado("");
      setEstado(`Precios ${new Date(d.preciosLeidosEn ?? d.generadoEn).toLocaleTimeString("es-ES")}. Según ventas/día.`);
    } catch (e) {
      setEstado(`Error: ${(e as Error).message}`);
    }
    setGenerando(false);
  };

  const inversionTotal = items.reduce((s, i) => s + i.inversion, 0);
  const beneficioTotal = items.reduce((s, i) => s + i.beneficio, 0);
  const focoTotal = items.reduce((s, i) => s + i.foco, 0);
  const minutosRuta = paradas.every((p) => p.minutosDesdeAnterior !== null)
    ? paradas.reduce((s, p) => s + (p.minutosDesdeAnterior ?? 0), 0) : null;

  const copiar = async () => {
    const txt: string[] = [
      `Plan del día: invertir ${fmt(inversionTotal)} · beneficio +${fmt(beneficioTotal)}${focoTotal > 0 ? ` · foco ${fmt(focoTotal)}` : ""}${soloZonaSegura ? " · solo zona segura" : ""}`,
      "",
      ...items.map((i) =>
        `${fmt(i.unidades)}× ${i.r.nombreEs || i.r.nombre} T${i.r.tier}${i.r.enchant ? `.${i.r.enchant}` : ""} (${fmt(i.unidadesConFoco)} con foco + ${fmt(i.unidadesSinFoco)} sin foco) · craftear: ${i.r.ciudadCrafteo} · vender ${i.reparto.map((x) => `${fmt(x.unidades)} en ${etiquetaVenta({ ciudad: x.ciudad })} a ${fmt(x.precio)}`).join(", ")} · inversión ${fmt(i.inversion)}${i.costeAjustesCuota > 0 ? ` · ajustes de cuota est. −${fmt(i.costeAjustesCuota)}` : ""} · beneficio +${fmt(i.beneficio)}`),
      "",
      `Ruta (empieza en ${base}):`,
    ];
    paradas.forEach((p, idx) => {
      txt.push(`${idx + 1}. ${p.ciudad}${p.visita > 1 ? ` (${p.visita}ª visita)` : ""} — ${etiquetaParada(p)}${p.minutosDesdeAnterior !== null ? ` (~${fmt(p.minutosDesdeAnterior)} min${p.rojas ? `, ${p.rojas} zonas rojas` : ""})` : " (sin ruta fija)"}`);
      for (const l of p.lineas) {
        txt.push(`   🛒 COMPRAR ${fmt(l.compra)}× ${l.nombre} a ${fmt(l.precio)} (${edadTxt(l.edadHoras)}${esPrecioViejo(l.edadHoras) ? ", ⚠️ precio viejo" : ""}) = ${fmt(l.subtotal)}${l.recargoPct >= 0.01 ? ` (⚠️ cantidad grande: precio medio est. ${fmt(l.precioMedio)}, +${(l.recargoPct * 100).toFixed(0)}%${l.sugerenciaReparto ? `; ${l.sugerenciaReparto}` : ""})` : ""}`);
      }
      for (const c of p.crafteos) txt.push(`   🔨 CRAFTEAR ${fmt(c.unidades)}× ${c.nombre} (${c.origen}; retorno ${(c.retorno * 100).toFixed(1)}%${c.nota ? `; ${c.nota}` : ""})`);
      for (const v of p.ventas) txt.push(`   💰 VENDER ${fmt(v.unidades)}× ${v.nombre} a ${fmt(v.precio)}${v.blackMarket ? " (Black Market)" : ""}`);
    });
    txt.push("", "Neto tras retorno. Confirma precios en el juego.");
    try { await navigator.clipboard.writeText(txt.join("\n")); setCopiado("✓ Copiado"); }
    catch { setCopiado("No se pudo copiar."); }
  };

  return (
    <section>
      <h2>Plan del día</h2>
      <p className="muted pequeno">3-5 objetos que ya tienes desbloqueados, con tus specs y plata{conFoco ? " y tu foco" : ""}.</p>
      {perfil.niveles.length === 0 && <div className="aviso">⚠️ Sin specs: nivel 0, solo T1-T3. Rellénalas en Mi perfil.</div>}
      <label>Plata</label>
      <input type="number" min={0} value={plata} onChange={(e) => setPlata(Number(e.target.value))} />
      <label><input type="checkbox" checked={conFoco} onChange={(e) => setConFoco(e.target.checked)} /> Usar foco</label>
      <label>
        <input type="checkbox" checked={soloZonaSegura} onChange={(e) => setSoloZonaSegura(e.target.checked)} />
        {" "}Solo zona segura
      </label>
      {soloZonaSegura && <p className="muted pequeno">Sin Caerleon, Black Market ni HO.</p>}
      {conFoco && (<>
        <label>Foco disponible</label>
        <input type="number" min={0} value={foco} onChange={(e) => setFoco(Number(e.target.value))} />
      </>)}
      <button disabled={generando} onClick={generar}>{generando ? "Generando…" : "Generar plan"}</button>
      {estado && <p className="muted">{estado}</p>}
      {items.length > 0 && (
        <>
          <div className="cifras">
            <span className="principal cifra-pos"><small>Beneficio</small><strong className="pos">+{fmt(beneficioTotal)}</strong></span>
            <span><small>Inversión</small><strong className="dorado">{fmt(inversionTotal)}</strong></span>
            {focoTotal > 0 && <span><small>Foco</small><strong className="dorado">{fmt(focoTotal)}</strong></span>}
            <span><small>Ruta</small><strong className="dorado">{minutosRuta !== null ? `~${fmt(minutosRuta)} min` : `${paradas.length} ciudades`}</strong></span>
          </div>
          {inversionTotal < plata * 0.9 && (
            <p className="muted pequeno">Sobran {fmt(plata - inversionTotal)} sin usar: {conFoco && focoTotal > foco * 0.9 && items.every((i) => (i.r.beneficioSinFoco ?? 1) <= 0) ? "limita el foco (sin foco pierde plata)" : "limitan las ventas/día registradas o el tope por objeto"}.</p>
          )}
          {items.map((i) => (
            <div className="card objeto" key={i.r.id}>
              <div className="objeto-titulo">
                <IconoObjeto id={i.r.id} nombre={i.r.nombreEs || i.r.nombre} tam={44} />
                <span className="objeto-info">
                  <strong>{fmt(i.unidades)}× {i.r.nombreEs || i.r.nombre}</strong> <EtiquetaTier tier={i.r.tier} enchant={i.r.enchant} /><br />
                  <span className="pos beneficio">+{fmt(i.beneficio)}</span>
                  <span className="muted"> · inversión {fmt(i.inversion)}{i.foco > 0 && <> · foco {fmt(i.foco)}</>} · {fmt(i.unidadesConFoco)} con foco + {fmt(i.unidadesSinFoco)} sin foco</span>
                </span>
              </div>
              <p className="muted">
                Craftear: <strong>{i.r.ciudadCrafteo}</strong> (retorno {i.unidadesConFoco > 0 && i.unidadesSinFoco > 0
                  ? `${((i.r.retornoConFoco ?? i.r.retorno) * 100).toFixed(1)}% con foco / ${((i.r.retornoSinFoco ?? i.r.retorno) * 100).toFixed(1)}% sin foco`
                  : `${(((i.unidadesConFoco > 0 ? i.r.retornoConFoco : i.r.retornoSinFoco) ?? i.r.retorno) * 100).toFixed(1)}%`}{notaSinBonoCiudad(i.r)}) · vender{" "}
                {i.reparto.map((x, j) => (
                  <span key={x.ciudad}>{j > 0 && ", "}<strong>{fmt(x.unidades)} en {etiquetaVenta({ ciudad: x.ciudad })}</strong> a {fmt(x.precio)} <span className="pequeno">({fmt(x.volumen)}/día)</span></span>
                ))}
                {(i.r.venta.avisoMercadoFino ?? i.r.venta.precioMercadoFino) && <> · <span className="alerta-inline">⚠️ mercado fino</span></>}
                {i.costeAjustesCuota > 0 && <><br />Ajustes de cuota est.: −{fmt(i.costeAjustesCuota)} (ya restado del beneficio)</>}
              </p>
              {(i.r.volumenTotalMercados ?? 99) < 50 && (
                <div className="aviso">⚠️ Volumen bajo/sin registro: {fmt(i.r.volumenTotalMercados ?? 0)}/día registrados entre mercados con datos; no hagas más de {fmt(Math.floor(i.r.volumenTotalMercados ?? 0))}.</div>
              )}
              {i.reparto.some((x) => x.ciudad === "Black Market") && <div className="aviso">⚠️ Black Market: zonas rojas, full loot.</div>}
            </div>
          ))}
          <h3>Ruta</h3>
          <p className="ruta-resumen">{(paradas[0]?.ciudad === base ? paradas.map((p) => p.ciudad) : [base, ...paradas.map((p) => p.ciudad)]).join(" → ")}</p>
          <div className="ruta-paradas">
          {paradas.map((p, idx) => (
            <div className="ruta-tramo" key={`${p.ciudad}-${idx}`}>
              {idx > 0 || p.ciudad !== base ? (
                <div className="ruta-flecha" aria-hidden="true">
                  <span>↓</span>
                  <small>{p.minutosDesdeAnterior !== null ? `~${fmt(p.minutosDesdeAnterior)} min${p.rojas ? ` · ${p.rojas} rojas` : ""}` : "sin ruta fija"}</small>
                </div>
              ) : null}
              <div className="card ruta-parada">
                <div className="ruta-cabecera">
                  <span className="ruta-numero">{idx + 1}</span>
                  <strong className="ruta-ciudad">{p.ciudad}</strong>
                  {p.visita > 1 && <span className="ruta-tag">{p.visita}ª visita</span>}
                  <span className="ruta-etiquetas">
                    {p.lineas.length > 0 && <span className="ruta-tag comprar">{p.crafteos.length || p.ventas.length ? "Comprar" : "Solo comprar"}</span>}
                    {p.crafteos.length > 0 && <span className="ruta-tag craftear">Craftear</span>}
                    {p.ventas.length > 0 && <span className="ruta-tag vender">Vender</span>}
                  </span>
                  {p.subtotal > 0 && <strong className="dorado ruta-subtotal">{fmt(p.subtotal)}</strong>}
                </div>
                {p.lineas.length > 0 && (
                  <div className="ruta-bloque comprar">
                    <strong>🛒 Comprar aquí</strong>
                    {p.lineas.map((l) => (
                      <div className="material-fila" key={l.id}>
                        <IconoObjeto id={l.id} nombre={l.nombre} tam={32} />
                        <span className="material-cantidad">{fmt(l.compra)}×</span>
                        <span className="material-nombre">{l.nombre}</span>
                        <span className="material-ciudad">📍 {p.ciudad}</span>
                        <span className="material-precio">{fmt(l.subtotal)} plata<small>a {fmt(l.precio)} · {edadTxt(l.edadHoras)}</small></span>
                        {esPrecioViejo(l.edadHoras) && <> · <span className="alerta-inline">⚠️ precio viejo</span></>}
                        {l.recargoPct >= 0.01 && <> · <span className="alerta-inline">⚠️ cantidad grande: precio medio est. {fmt(l.precioMedio)} (+{(l.recargoPct * 100).toFixed(0)}%)</span>{l.sugerenciaReparto && <span className="pequeno"> · {l.sugerenciaReparto}</span>}</>}
                      </div>
                    ))}
                  </div>
                )}
                {p.crafteos.length > 0 && (
                  <div className="ruta-bloque craftear">
                    <strong>🔨 Craftear aquí</strong>
                    {p.crafteos.map((c) => (
                      <div key={c.nombre}>{fmt(c.unidades)}× {c.nombre} <span className="muted">({c.origen} · retorno {(c.retorno * 100).toFixed(1)}%{c.nota ? ` · ${c.nota}` : ""})</span></div>
                    ))}
                  </div>
                )}
                {p.ventas.length > 0 && (
                  <div className="ruta-bloque vender">
                    <strong>💰 Vender aquí</strong>
                    {p.ventas.map((v) => (
                      <div key={`${v.nombre}-${v.blackMarket}`}>{fmt(v.unidades)}× {v.nombre} <span className="muted">a {fmt(v.precio)}{v.blackMarket ? " · Black Market" : ""}</span></div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          </div>
          {paradas.some((p) => p.lineas.some((l) => l.recargoPct >= 0.01)) && <p className="muted pequeno">⚠️ Cantidad grande: precio medio estimado; al comprar mucho, sube.</p>}
          <div className="row">
            <button className="secundario" onClick={copiar}>{copiado.startsWith("✓") ? "✓ Copiado" : "Copiar plan"}</button>
            {copiado && !copiado.startsWith("✓") && <span className="muted">{copiado}</span>}
          </div>
        </>
      )}
    </section>
  );
}

type FilaEstudio = { id: string; nombre: string; tier: number; enchant: number; via: string; costeUnidad: number; famaUnidad: number; ciudad: string; plataPorMilFama: number; objetosNecesarios: number; costeTotal: number; focoTotal: number; diasFoco: number; inversionTotal?: number; volumenDiario?: number | null; diasMercado?: number | null };
const VIA: Record<string, string> = { "comprar-estudiar": "Comprar+estudiar", "craftear-estudiar": "Craftear+estudiar" };

function Estudiar({ perfil }: { perfil: Perfil }) {
  // Nivel inicial desde el perfil: la maestría de la rama si está
  // rellenada; si no, la especialización más alta de esa rama.
  const nivelDelPerfil = (rama: string) => {
    const entradas = perfil.niveles.filter((n) => n.rama === rama);
    const maestria = Math.max(0, ...entradas.map((n) => n.maestria || 0));
    if (maestria > 0) return maestria;
    return Math.max(0, ...entradas.map((n) => n.nivelSpec || 0));
  };
  const ramaInicial = perfil.niveles.find((n) => n.rama && !["ore", "wood", "hide", "fiber", "rock"].includes(n.rama))?.rama ?? "sword";
  const [categorias, setCategorias] = useState<{ codigo: string; nombre: string }[]>([]);
  const [categoria, setCategoria] = useState(ramaInicial);
  const [nivelActual, setNivelActual] = useState(() => nivelDelPerfil(ramaInicial));
  const [nivelObjetivo, setNivelObjetivo] = useState(100);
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
  const famaNecesaria = famaEntreNiveles(categoria, nivelActual, nivelObjetivo);
  const cambiarCategoria = (rama: string) => {
    setCategoria(rama);
    setNivelActual(nivelDelPerfil(rama));
    setNivelObjetivo(100);
    setFilas([]);
    setEstado("");
  };
  const cambiarNivelActual = (n: number) => {
    setNivelActual(n);
    if (nivelObjetivo <= n) setNivelObjetivo(Math.min(100, n + 1));
  };
  const cambiarNivelObjetivo = (n: number) => {
    setNivelObjetivo(n);
    if (n <= nivelActual) setNivelActual(Math.max(0, n - 1));
  };
  const calcular = async () => {
    setEstado("Calculando…");
    try {
      const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil, categoria, nivelActual, nivelObjetivo, conFocoEstudio: conFoco }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setFilas(d.resultados);
      setEstado(`Nivel ${d.nivelActual} → ${d.nivelObjetivo}: ${fmt(d.famaObjetivo)} de fama. ${d.bonoDiario ? `Bono diario +${d.bonoDiario}%. ` : ""}Orden: mejor → peor, menor coste primero. Solo estudiar. ${(d.avisos ?? []).join(" ")}`);
    } catch (e) { setEstado(`Error: ${(e as Error).message}`); }
  };
  return (
    <section>
      <h2>Estudiar rama</h2>
      <p className="muted pequeno">Solo estudiar: comprar+estudiar o craftear+estudiar. Menor coste por fama = mejor. Compra calidad barata.</p>
      <label>Rama</label>
      <select value={categoria} onChange={(e) => cambiarCategoria(e.target.value)}>
        {(categorias.length ? categorias : [{ codigo: categoria, nombre: categoria }]).map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
      </select>
      <label>Tu nivel actual</label>
      <NivelSelect valor={nivelActual} alCambiar={cambiarNivelActual} />
      <label>Nivel objetivo</label>
      <NivelSelect valor={nivelObjetivo} alCambiar={cambiarNivelObjetivo} />
      <p className="muted">Fama necesaria: <strong className="dorado cifra-grande">{fmt(famaNecesaria)}</strong></p>
      <label><input type="checkbox" checked={conFoco} onChange={(e) => setConFoco(e.target.checked)} /> Estudiar con foco</label>
      <button onClick={calcular} disabled={famaNecesaria <= 0}>Calcular</button>
      {estado && <p className="muted">{estado}</p>}
      {filas.map((f, i) => (
        <div className="card objeto" key={i}>
          <div className="row"><span className="objeto-titulo"><span className="ruta-numero">{i + 1}</span><IconoObjeto id={f.id} nombre={f.nombre} tam={40} /><strong>{f.nombre} T{f.tier}{f.enchant ? `.${f.enchant}` : ""}</strong></span><span className={`cifra-grande ${f.plataPorMilFama <= 0 ? "pos" : "dorado"}`}>{fmt(f.plataPorMilFama)} /1.000 fama</span></div>
          <div className="muted">{VIA[f.via]} en {f.ciudad} · {fmt(f.objetosNecesarios)} objetos · total <strong className="dorado">{fmt(f.costeTotal)}</strong>{f.inversionTotal !== undefined && <> · inversión {fmt(f.inversionTotal)}</>}{f.focoTotal > 0 && <> · foco {fmt(f.focoTotal)} (~{fmt(Math.ceil(f.diasFoco))} días)</>}{f.diasMercado ? <> · ~{fmt(f.diasMercado)} días de mercado</> : null}<br /><span className="pequeno">{fmt(f.famaUnidad)} fama/ud · {fmt(f.costeUnidad)}/ud</span></div>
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
      <h2>Rutas</h2>
      <p className="muted pequeno">⚠️ Caerleon: mínimo 3 rojas.</p>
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
      <label>Montura</label>
      <select value={velocidad} onChange={(e) => setVelocidad(e.target.value)}>
        <option value="lenta">Lenta</option><option value="normal">Normal</option><option value="rapida">Rápida</option>
      </select>
      <button onClick={() => calcular()}>Calcular</button>{" "}
      <button className="secundario" onClick={() => { setOrigen(destino); setDestino(origen); }}>⇄</button>{" "}
      {perfil.tieneHO && perfil.mapaHO && <button className="secundario" onClick={() => { setDestino(perfil.mapaHO); calcular(origen, perfil.mapaHO); }}>Ir a mi HO ({perfil.mapaHO})</button>}

      {resp && !resp.ok && <div className="aviso">{resp.error}</div>}
      {resp?.ok && resp.ruta && (
        <div className="card">
          <div className="row"><strong className="cifra-grande dorado">{resp.ruta.resumen.zonas} zonas</strong><span className="cifra-grande">~{fmt(resp.ruta.resumen.minutosEstimados)} min <span className="muted pequeno">({resp.ruta.resumen.estimacionEtiqueta})</span></span></div>
          <div className="muted">{Object.entries(resp.ruta.resumen.conteoPorColor).filter(([, n]) => n > 0).map(([c, n]) => `${emoji[c] ?? ""} ${n} ${c}`).join(" · ")}
          {resp.ahorro && <> · Caminos: − {resp.ahorro.pasos} zonas (~{fmt(resp.ahorro.minutosEstimados)} min)</>}</div>
          <ol>{resp.ruta.pasos.map((p) => <li key={p.orden}>{emoji[p.zona.color] ?? ""} {p.zona.nombre}{p.zona.tier ? ` T${p.zona.tier}` : ""}{p.llegadaPor?.tipo === "caminos" ? " (Caminos)" : p.llegadaPor?.tipo === "portal-reino" ? " (reino)" : ""}</li>)}</ol>
          {[...(resp.avisos ?? []), ...resp.ruta.avisos].map((a, i) => <div className="aviso" key={i}>{a}</div>)}
        </div>
      )}

      <h2>Portales de Caminos</h2>
      <p className="muted pequeno">Solo esta visita.</p>
      <label>Desde</label><input value={pDesde} onChange={(e) => setPDesde(e.target.value)} placeholder="Ej.: Bridgewatch" />
      <label>Hasta</label><input value={pHasta} onChange={(e) => setPHasta(e.target.value)} placeholder="Ej.: Darkbough Snag" />
      <label>Minutos restantes</label><input type="number" value={pMinutos} onChange={(e) => setPMinutos(Number(e.target.value))} />
      <label>Cargas</label><input type="number" value={pCargas} onChange={(e) => setPCargas(Number(e.target.value))} />
      <button onClick={() => { if (pDesde && pHasta) guardarPortales([...vigentes, { desde: pDesde, hasta: pHasta, caduca: Date.now() + pMinutos * 60000, cargas: pCargas }]); }}>Añadir</button>
      {vigentes.map((p, i) => {
        const min = Math.round((p.caduca - Date.now()) / 60000);
        return (
          <div className="card" key={i}>
            <div className="row"><strong>{p.desde} → {p.hasta}</strong><span className={min < 60 ? "neg" : ""}>{min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`}</span></div>
            <div className="muted">{p.cargas} cargas · full loot{min < 60 ? " · caduca <1 h" : ""}</div>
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

function PerfilTab({ perfil, setPerfil, setAviso, alGuardar, guardarPerfil, setGuardarPerfil, borrarGuardado }: {
  perfil: Perfil; setPerfil: (p: Perfil) => void; setAviso: (s: string) => void; alGuardar: (p: Perfil) => void;
  guardarPerfil: boolean; setGuardarPerfil: (g: boolean) => void; borrarGuardado: () => void;
}) {
  const [ramas, setRamas] = useState<RamaInfo[]>([]);
  useEffect(() => {
    fetch("/api/ramas").then((r) => r.json()).then((d) => setRamas(d.ramas ?? [])).catch(() => {});
  }, []);
  const set = (cambios: Partial<Perfil>) => setPerfil({ ...perfil, ...cambios });
  const aplicar = () => {
    setAviso(guardarPerfil
      ? "Aplicado y guardado aquí."
      : "Aplicado, sin guardar.");
    alGuardar(perfil);
  };
  return (
    <section>
      <h2>Mi perfil</h2>
      <div className="card">
        <label><input type="checkbox" checked={guardarPerfil} onChange={(e) => setGuardarPerfil(e.target.checked)} /> Guardar perfil aquí</label>
        <p className="muted pequeno">Solo en este navegador. Sin cuenta.</p>
        <button className="secundario" onClick={borrarGuardado}>Borrar guardado</button>
      </div>
      <label>Servidor</label>
      <select value={perfil.servidor} onChange={(e) => set({ servidor: e.target.value as Perfil["servidor"] })}>
        <option value="europe">Europe</option><option value="americas">Americas</option><option value="asia">Asia</option>
      </select>
      <label><input type="checkbox" checked={perfil.premium} onChange={(e) => set({ premium: e.target.checked })} /> Tengo Premium</label>
      <label>Plata para invertir</label>
      <input type="number" value={perfil.capital} onChange={(e) => set({ capital: Number(e.target.value) })} />
      <label><input type="checkbox" checked={perfil.usarFoco} onChange={(e) => set({ usarFoco: e.target.checked })} /> Calcular con foco</label>
      <label>Foco disponible</label>
      <input type="number" value={perfil.focoDisponible} onChange={(e) => set({ focoDisponible: Number(e.target.value) })} />
      <label>Tarifa ciudad /100 nutrición</label>
      <input type="number" value={perfil.tarifaEstacion} onChange={(e) => set({ tarifaEstacion: Number(e.target.value) })} />
      <label>Edad máxima precios</label>
      <select value={perfil.edadMaxHoras} onChange={(e) => set({ edadMaxHoras: Number(e.target.value) })}>
        <option value={6}>6 h</option>
        <option value={12}>12 h</option>
        <option value={24}>24 h (recomendado)</option>
        <option value={48}>48 h</option>
        <option value={72}>72 h</option>
        <option value={168}>1 semana</option>
        <option value={0}>Sin filtro</option>
      </select>
      <label><input type="checkbox" checked={perfil.calidadEsperada} onChange={(e) => set({ calidadEsperada: e.target.checked })} /> Calidad esperada</label>
      <p className="muted pequeno">Off = todo Normal.</p>
      <label>Dónde crafteas</label>
      <select value={perfil.lugarCrafteo} onChange={(e) => set({ lugarCrafteo: e.target.value as Perfil["lugarCrafteo"] })}>
        <option value="ciudad-bono">Ciudad con bono</option>
        <option value="ciudad-normal">Ciudad concreta</option>
        <option value="ho">Mi HO</option>
      </select>
      {perfil.lugarCrafteo === "ciudad-normal" && (<>
        <label>Ciudad</label>
        <select value={perfil.ciudadNormal} onChange={(e) => set({ ciudadNormal: e.target.value })}>
          {["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"].map((c) => <option key={c}>{c}</option>)}
        </select></>)}
      <label><input type="checkbox" checked={perfil.tieneHO} onChange={(e) => set({ tieneHO: e.target.checked })} /> Tengo HO</label>
      {perfil.tieneHO && (<>
        <label>Mapa del HO</label>
        <input value={perfil.mapaHO} onChange={(e) => set({ mapaHO: e.target.value })} placeholder="Ej.: Darkbough Snag" />
        <label>Poder HO (1–9)</label>
        <input type="number" min={1} max={9} value={perfil.poderHO} onChange={(e) => set({ poderHO: Number(e.target.value) })} />
        <label>Tarifa HO</label>
        <input type="number" value={perfil.tarifaHO} onChange={(e) => set({ tarifaHO: Number(e.target.value) })} />
      </>)}

      <h2>Specs</h2>
      <p className="muted pequeno">Menos foco, más calidad.</p>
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
            <button className="secundario quitar-rama" onClick={() => guardar(grupos.filter((_, j) => j !== i))}>Quitar</button>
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
            <span>Maestría</span>
            <span className="spec-nivel"><NivelSelect valor={g.maestria} alCambiar={(v) => cambiar({ maestria: v })} /></span>
          </div>
          <label>Nivel por especialización{conNivel ? ` (${conNivel} con nivel)` : ""}</label>
          {!g.rama && <p className="muted">Elige la rama.</p>}
          {g.rama && !ramaInfo && <p className="muted">Cargando…</p>}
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
      <button className="secundario" onClick={() => guardar([...grupos, { rama: "", maestria: 0, specs: {} }])}>+ Rama</button>
        </>);
      })()}
      <br />
      <button onClick={aplicar}>Aplicar</button>

    </section>
  );
}
