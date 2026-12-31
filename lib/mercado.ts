// Acceso a datos de mercado compartido por /api/ranking y /api/buscar:
// precios e historial de volumen de Albion Online Data Project (AODP) y
// bono diario de albionfreemarket.com. Solo servidor. Sin datos inventados:
// si AODP no responde se devuelve el error; si el bono diario no se puede
// leer, se calcula sin él y se avisa.

import {
  parsearBonoDiarioHtml,
  CIUDADES_MERCADO,
  type BonoDiario,
  type PrecioCiudad,
  type PreciosPorId,
  type ResultadoCraft,
} from "@/lib/crafting";
import type { Perfil } from "@/lib/profile";

export const HOSTS: Record<Perfil["servidor"], string> = {
  europe: "https://europe.albion-online-data.com",
  americas: "https://west.albion-online-data.com",
  asia: "https://east.albion-online-data.com",
};

// Caché de servidor de 10 min, menor que el refresco del cliente (15 min):
// así cada refresco automático lee precios nuevos de AODP en vez de
// servir la copia anterior justo cuando toca actualizar.
const CACHE_MS = 10 * 60 * 1000;
// El historial es de días completos: no cambia dentro del día, así que se
// cachea 3 h y, si AODP limita peticiones, se sirve la copia vieja de
// hasta 24 h antes que tratar el fallo como «sin ventas».
const CACHE_HISTORIAL_MS = 3 * 60 * 60 * 1000;
const CACHE_VIEJA_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { ts: number; datos: unknown }>();

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJsonCacheado(
  url: string,
  opciones: { cacheMs?: number; reintentos?: number } = {},
): Promise<{ datos: unknown; leidoEn: number; cacheVieja?: boolean }> {
  const cacheMs = opciones.cacheMs ?? CACHE_MS;
  const guardado = cache.get(url);
  if (guardado && Date.now() - guardado.ts < cacheMs) return { datos: guardado.datos, leidoEn: guardado.ts };
  const reintentos = opciones.reintentos ?? 2;
  let ultimoError: unknown = null;
  for (let intento = 0; intento <= reintentos; intento++) {
    if (intento > 0) await esperar(800 * 2 ** (intento - 1) + Math.random() * 400);
    try {
      const res = await fetch(url, {
        headers: { "user-agent": "albion-craft ranking (precios AODP)" },
        next: { revalidate: Math.round(cacheMs / 1000) },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const texto = await res.text();
      let datos: unknown;
      try {
        datos = JSON.parse(texto);
      } catch {
        // AODP responde texto plano cuando limita peticiones ("Throttled…").
        throw new Error(`respuesta no JSON: ${texto.slice(0, 120)}`);
      }
      if (cache.size > 2000) {
        // Podar las entradas más viejas, no tirar toda la caché (la copia
        // vieja del historial es el respaldo cuando AODP limita).
        for (const clave of [...cache.keys()].slice(0, 500)) cache.delete(clave);
      }
      const ts = Date.now();
      cache.set(url, { ts, datos });
      return { datos, leidoEn: ts };
    } catch (e) {
      ultimoError = e;
      const mensaje = e instanceof Error ? e.message : "";
      const reintentable =
        /HTTP (429|5\d\d)/.test(mensaje) ||
        mensaje.startsWith("respuesta no JSON") ||
        e instanceof TypeError ||
        (e instanceof Error && e.name === "TimeoutError");
      if (!reintentable) break;
    }
  }
  // Último recurso: la copia cacheada aunque esté vieja. Un historial de
  // ayer es mucho mejor que marcar el objeto como «sin ventas».
  if (guardado && Date.now() - guardado.ts < CACHE_VIEJA_MS) {
    return { datos: guardado.datos, leidoEn: guardado.ts, cacheVieja: true };
  }
  throw ultimoError instanceof Error ? ultimoError : new Error("error desconocido");
}

async function enParalelo<T, R>(items: T[], concurrencia: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = new Array(items.length);
  let indice = 0;
  const trabajadores = Array.from({ length: Math.min(concurrencia, items.length) }, async () => {
    while (indice < items.length) {
      const i = indice++;
      resultados[i] = await fn(items[i]);
    }
  });
  await Promise.all(trabajadores);
  return resultados;
}

function lotes<T>(items: T[], tamano: number): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < items.length; i += tamano) salida.push(items.slice(i, i + tamano));
  return salida;
}


// ---------------------------------------------------------------------------
// Bono diario (albionfreemarket.com/daily-bonus, HTML renderizado en servidor)
// ---------------------------------------------------------------------------

const SERVIDOR_AFM: Record<Perfil["servidor"], string> = {
  europe: "Europe",
  americas: "Americas",
  asia: "Asia",
};

export async function obtenerBonoDiario(
  servidor: Perfil["servidor"],
  opciones: { bonoDiarioManual?: BonoDiario[]; sinBonoDiario?: boolean } = {},
): Promise<{ bonos: BonoDiario[]; fuente: string; aviso: string | null }> {
  if (opciones.bonoDiarioManual) {
    return { bonos: opciones.bonoDiarioManual, fuente: "manual", aviso: null };
  }
  if (opciones.sinBonoDiario) return { bonos: [], fuente: "ninguna", aviso: null };
  try {
    const res = await fetch("https://albionfreemarket.com/daily-bonus", {
      headers: { "user-agent": "albion-craft ranking (bono diario)" },
      // 10 min: el cambio de bono (10:00 UTC) se refleja en el siguiente refresco de 15 min.
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const bonos = parsearBonoDiarioHtml(html, SERVIDOR_AFM[servidor]);
    if (bonos.length === 0) {
      return {
        bonos: [],
        fuente: "albionfreemarket.com",
        aviso: "No se pudo leer el bono diario de albionfreemarket.com: calculado sin bono diario.",
      };
    }
    return {
      bonos,
      fuente: "albionfreemarket.com",
      aviso: bonos.length < 2 ? "Solo se leyó un bono diario; puede faltar el segundo." : null,
    };
  } catch (e) {
    return {
      bonos: [],
      fuente: "albionfreemarket.com",
      aviso: `Bono diario no disponible (${e instanceof Error ? e.message : "error"}): calculado sin bono diario.`,
    };
  }
}


// ---------------------------------------------------------------------------
// Precios y volumen AODP
// ---------------------------------------------------------------------------

/**
 * Vías de venta para el cliente (reparto entre mercados del plan): sin
 * el desglose por calidad de cada mercado, que multiplicaría el tamaño
 * de la respuesta del ranking; el precio ya es el esperado si aplica.
 */
export function mercadosVentaParaCliente(resultado: ResultadoCraft) {
  // Para el reparto manual viajan también los mercados con precio viejo
  // (precioViejo), aunque no puedan ganar en el ranking.
  return resultado.mercadosVentaReparto.map((o) => ({
    modo: o.modo,
    ciudad: o.ciudad,
    precio: o.precio,
    precioOriginal: o.precioOriginal,
    precioAjustado: o.precioAjustado,
    precioMercadoFino: o.precioMercadoFino,
    precioViejo: o.precioViejo,
    edadHoras: o.edadHoras,
    impuesto: o.impuesto,
    setup: o.setup,
    ingresoNeto: o.ingresoNeto,
    esBlackMarket: o.esBlackMarket,
    conCalidadEsperada: Boolean(o.calidadEsperada),
  }));
}

type PrecioAodp = {
  item_id: string;
  city: string;
  quality?: number;
  sell_price_min: number;
  sell_price_min_date: string;
  buy_price_max: number;
  buy_price_max_date: string;
};

export async function obtenerPrecios(
  host: string,
  ids: string[],
  idsConCalidad: string[] = [],
): Promise<{ precios: PreciosPorId; lotesOk: number; lotesTotal: number; errores: string[]; preciosLeidosEn: number }> {
  const precios: PreciosPorId = new Map();
  let preciosLeidosEn = Date.now();
  const errores: string[] = [];
  let lotesOk = 0;
  // Calidad Normal para todo (materiales y venta conservadora) y
  // calidades 2–5 solo para los objetos con calidad esperada: pedirlas
  // para miles de materiales multiplicaría la respuesta sin usarlas.
  const peticiones: { grupo: string[]; calidades: string }[] = [
    ...lotes(ids, 200).map((grupo) => ({ grupo, calidades: "1" })),
    ...lotes([...new Set(idsConCalidad)], 200).map((grupo) => ({ grupo, calidades: "2,3,4,5" })),
  ];
  await enParalelo(peticiones, 4, async ({ grupo, calidades }) => {
    const url =
      `${host}/api/v2/stats/prices/${grupo.join(",")}.json` +
      `?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=${calidades}`;
    try {
      const { datos, leidoEn } = (await fetchJsonCacheado(url)) as { datos: PrecioAodp[]; leidoEn: number };
      if (leidoEn < preciosLeidosEn) preciosLeidosEn = leidoEn;
      if (!Array.isArray(datos)) throw new Error("formato inesperado");
      lotesOk++;
      for (const p of datos) {
        if (!precios.has(p.item_id)) precios.set(p.item_id, []);
        precios.get(p.item_id)!.push({
          ciudad: p.city,
          calidad: p.quality ?? 1,
          ventaMin: p.sell_price_min || 0,
          ventaFecha: p.sell_price_min_date ?? null,
          compraMax: p.buy_price_max || 0,
          compraFecha: p.buy_price_max_date ?? null,
        } satisfies PrecioCiudad);
      }
    } catch (e) {
      errores.push(e instanceof Error ? e.message : "error desconocido");
    }
  });
  return { precios, lotesOk, lotesTotal: peticiones.length, errores, preciosLeidosEn };
}

type HistorialAodp = {
  location: string;
  item_id: string;
  quality?: number;
  data: { item_count: number; avg_price: number; timestamp: string }[];
};

export type HistorialItem = {
  volumenCiudadVenta: number | null; // ventas/día en la ciudad de venta (0 = sin ventas)
  precioMedio: number | null; // precio medio real de venta 7d, todos los mercados
  precioMedioPorCalidad: (number | null)[]; // idem por calidad 1..5 (anti-troll por calidad)
  ventasRegistradas: number | null; // ventas 7d todos los mercados/calidades (null = historial falló)
  // Ventas/día (media 7 días) por mercado, en el orden de CIUDADES_MERCADO;
  // null si el historial falló y no se puede saber.
  volumenPorMercado: { ciudad: string; volumenDiario: number }[] | null;
  volumenTotalMercados: number | null; // suma de los 8 mercados
  // Precio medio real de venta 7d en cada mercado (y por calidad): la
  // referencia anti-troll debe ser la del mercado de venta, no la media
  // global, porque hay mercados legítimamente caros (guiso en Lymhurst
  // se vende de verdad a ~3.694 de media frente a 988 global).
  precioMedioPorMercado: {
    ciudad: string;
    precioMedio: number | null;
    precioMedioPorCalidad: (number | null)[];
  }[] | null;
  // true si la petición de historial de ESTE objeto falló (AODP limitó
  // peticiones) y no hay copia cacheada: volumen sin comprobar, NO
  // «sin ventas». No debe excluir del ranking ni marcar no recomendado.
  historialFallo?: boolean;
  // true si el historial servido es la copia cacheada vieja (respaldo).
  historialCacheVieja?: boolean;
};

/**
 * Historial AODP (time-scale=24) de los mejores candidatos en los 8
 * mercados y TODAS las calidades: volumen diario medio de los últimos
 * 7 días completos en la ciudad de venta elegida y precio medio real de
 * venta (para capar órdenes troll). Solo calidad Normal dejaba fuera
 * objetos que se venden en Bueno/Sobresaliente/etc. (p. ej. zapatos de
 * espectro T4: sin historial q1, una orden troll de 14M encabezaba el
 * ranking con volumen 0).
 *
 * La ventana es de calendario y común a todas las series: ayer UTC y
 * los 6 días anteriores. No vale tomar los últimos 7 registros de cada
 * calidad/mercado, porque AODP omite días sin datos y una serie vieja o
 * escasa acabaría promediando fechas mucho más antiguas como si fueran
 * actuales. Un día sin registro dentro de la ventana cuenta como cero.
 */
export async function obtenerHistorial(
  host: string,
  // Solo se usan el id y la ciudad de venta: estudio puede pedir
  // historial de objetos sin cálculo de crafteo (vía comprar+estudiar).
  candidatos: { id: string; venta: { ciudad: string } }[],
  ahora = new Date(),
): Promise<{ historial: Map<string, HistorialItem>; aviso: string | null }> {
  const finVentana = new Date(
    Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() - 1),
  );
  const inicioVentana = new Date(finVentana);
  inicioVentana.setUTCDate(inicioVentana.getUTCDate() - 6);
  const fechaInicio = inicioVentana.toISOString().slice(0, 10);
  const fechaFin = finVentana.toISOString().slice(0, 10);
  const ciudadVenta = new Map(candidatos.map((c) => [c.id, c.venta.ciudad]));
  const acumulado = new Map<
    string,
    {
      ventas: number;
      importe: number;
      porMercado: Map<string, number>;
      porCalidad: { ventas: number; importe: number }[];
      precioPorMercado: Map<
        string,
        { ventas: number; importe: number; porCalidad: { ventas: number; importe: number }[] }
      >;
    }
  >();
  // Grupos más grandes y menos concurrencia: menos peticiones a AODP,
  // que limita por ritmo y devolvía «Throttled» con 4 en paralelo.
  const grupos = lotes(candidatos.map((c) => c.id), 60);
  let errores = 0;
  const idsFallidos = new Set<string>();
  const idsCacheVieja = new Set<string>();
  await enParalelo(grupos, 2, async (grupo) => {
    const url =
      `${host}/api/v2/stats/history/${grupo.join(",")}.json` +
      `?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=1,2,3,4,5&time-scale=24`;
    try {
      const { datos, cacheVieja } = (await fetchJsonCacheado(url, {
        cacheMs: CACHE_HISTORIAL_MS,
        reintentos: 3,
      })) as { datos: HistorialAodp[]; leidoEn: number; cacheVieja?: boolean };
      if (cacheVieja) for (const id of grupo) idsCacheVieja.add(id);
      if (!Array.isArray(datos)) throw new Error("formato inesperado");
      for (const serie of datos) {
        if (!acumulado.has(serie.item_id)) {
          acumulado.set(serie.item_id, {
            ventas: 0,
            importe: 0,
            porMercado: new Map(),
            porCalidad: Array.from({ length: 5 }, () => ({ ventas: 0, importe: 0 })),
            precioPorMercado: new Map(),
          });
        }
        const a = acumulado.get(serie.item_id)!;
        // Alinear por fecha: solo cuentan los 7 días completos de la
        // ventana; los días ausentes aportan cero al dividir entre 7.
        const enVentana = (serie.data ?? []).filter((d) => {
          const fecha = d.timestamp?.slice(0, 10);
          return fecha >= fechaInicio && fecha <= fechaFin;
        });
        const ventas = enVentana.reduce((sum, d) => sum + (d.item_count || 0), 0);
        const importe = enVentana.reduce(
          (sum, d) => sum + (d.item_count || 0) * (d.avg_price || 0),
          0,
        );
        a.ventas += ventas;
        a.importe += importe;
        const calidad = Math.min(5, Math.max(1, serie.quality ?? 1));
        a.porCalidad[calidad - 1].ventas += ventas;
        a.porCalidad[calidad - 1].importe += importe;
        // Una serie por calidad: el volumen del mercado suma todas,
        // siempre sobre la misma ventana de 7 días.
        a.porMercado.set(
          serie.location,
          (a.porMercado.get(serie.location) ?? 0) + ventas / 7,
        );
        if (!a.precioPorMercado.has(serie.location)) {
          a.precioPorMercado.set(serie.location, {
            ventas: 0,
            importe: 0,
            porCalidad: Array.from({ length: 5 }, () => ({ ventas: 0, importe: 0 })),
          });
        }
        const pm = a.precioPorMercado.get(serie.location)!;
        pm.ventas += ventas;
        pm.importe += importe;
        pm.porCalidad[calidad - 1].ventas += ventas;
        pm.porCalidad[calidad - 1].importe += importe;
      }
    } catch {
      errores++;
      for (const id of grupo) idsFallidos.add(id);
    }
  });
  const historial = new Map<string, HistorialItem>();
  for (const candidato of candidatos) {
    const a = acumulado.get(candidato.id);
    // Fallo solo si la petición de ESTE objeto falló y no hay datos
    // (ni frescos ni de la copia cacheada vieja). Antes el contador
    // global de errores contaminaba a objetos de grupos correctos.
    const fallo = !a && idsFallidos.has(candidato.id);
    historial.set(candidato.id, {
      historialFallo: fallo,
      historialCacheVieja: idsCacheVieja.has(candidato.id),
      // Sin serie en la ciudad de venta = no se vende ahí (volumen 0),
      // salvo que el historial haya fallado y no se pueda saber.
      volumenCiudadVenta: a
        ? Math.round((a.porMercado.get(ciudadVenta.get(candidato.id) ?? "") ?? 0) * 10) / 10
        : fallo
          ? null
          : 0,
      precioMedio: a && a.ventas > 0 ? Math.round(a.importe / a.ventas) : null,
      precioMedioPorCalidad: [0, 1, 2, 3, 4].map((i) =>
        a && a.porCalidad[i].ventas > 0
          ? Math.round(a.porCalidad[i].importe / a.porCalidad[i].ventas)
          : null,
      ),
      ventasRegistradas: a ? a.ventas : fallo ? null : 0,
      // Sin serie en un mercado = 0 ventas registradas ahí (Black Market
      // incluido solo si AODP devuelve serie; si no, sale a 0).
      volumenPorMercado:
        a || !fallo
          ? CIUDADES_MERCADO.map((ciudad) => ({
              ciudad,
              volumenDiario: Math.round((a?.porMercado.get(ciudad) ?? 0) * 10) / 10,
            }))
          : null,
      volumenTotalMercados:
        a || !fallo
          ? Math.round(CIUDADES_MERCADO.reduce((sum, c) => sum + (a?.porMercado.get(c) ?? 0), 0) * 10) / 10
          : null,
      precioMedioPorMercado:
        a || !fallo
          ? CIUDADES_MERCADO.map((ciudad) => {
              const pm = a?.precioPorMercado.get(ciudad);
              return {
                ciudad,
                precioMedio: pm && pm.ventas > 0 ? Math.round(pm.importe / pm.ventas) : null,
                precioMedioPorCalidad: [0, 1, 2, 3, 4].map((i) =>
                  pm && pm.porCalidad[i].ventas > 0
                    ? Math.round(pm.porCalidad[i].importe / pm.porCalidad[i].ventas)
                    : null,
                ),
              };
            })
          : null,
    });
  }
  return {
    historial,
    aviso:
      errores > 0
        ? `⚠️ Volumen sin comprobar en algunos objetos (historial no disponible, ${errores}/${grupos.length} peticiones fallaron): su potencial no está limitado por volumen.`
        : null,
  };
}


/**
 * Volumen diario medio (7 días completos, todas las calidades) por
 * mercado para una lista corta de materiales: lo usa el modelo de
 * impacto en precio al comprar cantidades grandes en los planes.
 * AODP no da profundidad de órdenes, solo ventas realizadas.
 */
export async function obtenerVolumenPorMercado(
  host: string,
  ids: string[],
  ahora = new Date(),
): Promise<Record<string, Record<string, number>>> {
  const finVentana = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() - 1));
  const inicioVentana = new Date(finVentana);
  inicioVentana.setUTCDate(inicioVentana.getUTCDate() - 6);
  const fechaInicio = inicioVentana.toISOString().slice(0, 10);
  const fechaFin = finVentana.toISOString().slice(0, 10);
  const salida: Record<string, Record<string, number>> = {};
  for (const id of ids) salida[id] = {};
  await enParalelo(lotes([...new Set(ids)], 60), 2, async (grupo) => {
    const url =
      `${host}/api/v2/stats/history/${grupo.join(",")}.json` +
      `?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=1,2,3,4,5&time-scale=24`;
    let datos: HistorialAodp[];
    try {
      ({ datos } = (await fetchJsonCacheado(url, {
        cacheMs: CACHE_HISTORIAL_MS,
        reintentos: 3,
      })) as { datos: HistorialAodp[]; leidoEn: number });
    } catch {
      return; // sin volumen: el impacto en precio simplemente no se estima
    }
    if (!Array.isArray(datos)) return;
    for (const serie of datos) {
      const ventas = (serie.data ?? [])
        .filter((d) => { const f = d.timestamp?.slice(0, 10); return f >= fechaInicio && f <= fechaFin; })
        .reduce((s, d) => s + (d.item_count || 0), 0);
      if (!salida[serie.item_id]) salida[serie.item_id] = {};
      salida[serie.item_id][serie.location] = Math.round(((salida[serie.item_id][serie.location] ?? 0) + ventas / 7) * 10) / 10;
    }
  });
  return salida;
}
