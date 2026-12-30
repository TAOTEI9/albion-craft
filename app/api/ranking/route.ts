import { NextResponse } from "next/server";
import {
  ajustarVentaAHistorico,
  aplicarVolumen,
  calcularCraft,
  categoriaDesdeTexto,
  parsearBonoDiarioHtml,
  CIUDADES_MERCADO,
  ITEMS,
  type BonoDiario,
  type ModoVenta,
  type PrecioCiudad,
  type PreciosPorId,
  type ResultadoCraft,
} from "@/lib/crafting";
import { normalizarPerfil, type Perfil } from "@/lib/profile";

// Ranking de crafteo/refinado con precios reales de Albion Online Data
// Project (AODP). No hay API oficial de mercado: cada precio se sube cuando
// un jugador con el cliente de AODP abre ese mercado, así que cada fila
// lleva la antigüedad de sus precios. Sin datos inventados: si AODP no
// responde, error claro; si el bono diario no se puede leer, se calcula sin
// él y se avisa en la respuesta.
//
// POST { perfil, filtros? } — el perfil viaja en el cuerpo y NO se persiste
// aquí (eso lo hace /api/profile). Filtros también por query string.
// Interfaz completa en lib/crafting.README.md.

export const maxDuration = 60;

const HOSTS: Record<Perfil["servidor"], string> = {
  europe: "https://europe.albion-online-data.com",
  americas: "https://west.albion-online-data.com",
  asia: "https://east.albion-online-data.com",
};

// Caché de servidor de 10 min, menor que el refresco del cliente (15 min):
// así cada refresco automático lee precios nuevos de AODP en vez de
// servir la copia anterior justo cuando toca actualizar.
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { ts: number; datos: unknown }>();

async function fetchJsonCacheado(url: string): Promise<{ datos: unknown; leidoEn: number }> {
  const guardado = cache.get(url);
  if (guardado && Date.now() - guardado.ts < CACHE_MS) return { datos: guardado.datos, leidoEn: guardado.ts };
  const res = await fetch(url, {
    headers: { "user-agent": "albion-craft ranking (precios AODP)" },
    next: { revalidate: 600 },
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
  if (cache.size > 400) cache.clear();
  const ts = Date.now();
  cache.set(url, { ts, datos });
  return { datos, leidoEn: ts };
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
// Filtros
// ---------------------------------------------------------------------------

type Orden = "potencialDiario" | "beneficioUnidad" | "roi" | "plataPorFoco" | "volumenDiario";

type Filtros = {
  tiers: number[];
  enchantMax: number;
  edadMaxHoras: number | null;
  modoVenta: ModoVenta;
  orden: Orden;
  limite: number;
  categorias: string[] | null;
  incluirRefinados: boolean;
  soloRentables: boolean;
  hoBioma?: string;
  hoCalidad?: number;
  bonoDiarioManual?: BonoDiario[];
  sinBonoDiario: boolean;
};

function normalizarFiltros(body: Record<string, unknown>, query: URLSearchParams): Filtros {
  const f = (body.filtros ?? {}) as Record<string, unknown>;
  const leer = (clave: string) => query.get(clave) ?? f[clave];

  const tiersRaw = leer("tiers");
  const tiers = (Array.isArray(tiersRaw) ? tiersRaw : String(tiersRaw ?? "4,5,6,7,8").split(","))
    .map(Number)
    .filter((t) => t >= 4 && t <= 8);

  const numero = (v: unknown, def: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const edadRaw = leer("edadMaxHoras");
  const ordenRaw = String(leer("orden") ?? "potencialDiario");
  const ordenes: Record<string, Orden> = {
    potencialDiario: "potencialDiario",
    potencial: "potencialDiario",
    beneficioUnidad: "beneficioUnidad",
    beneficio: "beneficioUnidad",
    roi: "roi",
    plataPorFoco: "plataPorFoco",
    plataFoco: "plataPorFoco",
    volumenDiario: "volumenDiario",
    volumen: "volumenDiario",
  };
  const categoriasRaw = leer("categorias");
  const categorias = categoriasRaw
    ? (Array.isArray(categoriasRaw) ? categoriasRaw : String(categoriasRaw).split(","))
        .map((c) => categoriaDesdeTexto(String(c)) ?? String(c).trim().toLowerCase())
        .filter(Boolean)
    : null;

  let bonoDiarioManual: BonoDiario[] | undefined;
  if (Array.isArray(f.bonoDiarioManual)) {
    bonoDiarioManual = f.bonoDiarioManual
      .map((b): BonoDiario | null => {
        const entrada = b as { categoria?: string; nombre?: string; valor?: number };
        const categoria = categoriaDesdeTexto(entrada.categoria ?? entrada.nombre ?? "");
        const valor = Number(entrada.valor);
        return categoria && (valor === 10 || valor === 20)
          ? ({ categoria, valor, nombreOriginal: entrada.nombre ?? entrada.categoria } )
          : null;
      })
      .filter((b): b is BonoDiario => b !== null);
  }

  return {
    tiers: tiers.length ? tiers : [4, 5, 6, 7, 8],
    enchantMax: numero(leer("enchantMax"), 2, 0, 4),
    edadMaxHoras: edadRaw === null || edadRaw === undefined ? 72 : Number(edadRaw) > 0 ? Number(edadRaw) : null,
    modoVenta: leer("modoVenta") === "instantanea" ? "instantanea" : "orden",
    orden: ordenes[ordenRaw] ?? "potencialDiario",
    limite: numero(leer("limite"), 60, 1, 100),
    categorias: categorias?.length ? categorias : null,
    incluirRefinados: leer("incluirRefinados") !== false && leer("incluirRefinados") !== "false",
    soloRentables: leer("soloRentables") === true || leer("soloRentables") === "true",
    hoBioma: typeof f.hoBioma === "string" ? f.hoBioma : undefined,
    hoCalidad: f.hoCalidad ? numero(f.hoCalidad, 0, 1, 6) : undefined,
    bonoDiarioManual,
    sinBonoDiario: f.sinBonoDiario === true,
  };
}

// ---------------------------------------------------------------------------
// Bono diario (albionfreemarket.com/daily-bonus, HTML renderizado en servidor)
// ---------------------------------------------------------------------------

const SERVIDOR_AFM: Record<Perfil["servidor"], string> = {
  europe: "Europe",
  americas: "Americas",
  asia: "Asia",
};

async function obtenerBonoDiario(
  servidor: Perfil["servidor"],
  filtros: Filtros,
): Promise<{ bonos: BonoDiario[]; fuente: string; aviso: string | null }> {
  if (filtros.bonoDiarioManual) {
    return { bonos: filtros.bonoDiarioManual, fuente: "manual", aviso: null };
  }
  if (filtros.sinBonoDiario) return { bonos: [], fuente: "ninguna", aviso: null };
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

type PrecioAodp = {
  item_id: string;
  city: string;
  sell_price_min: number;
  sell_price_min_date: string;
  buy_price_max: number;
  buy_price_max_date: string;
};

async function obtenerPrecios(
  host: string,
  ids: string[],
): Promise<{ precios: PreciosPorId; lotesOk: number; lotesTotal: number; errores: string[]; preciosLeidosEn: number }> {
  const precios: PreciosPorId = new Map();
  let preciosLeidosEn = Date.now();
  const grupos = lotes(ids, 200);
  const errores: string[] = [];
  let lotesOk = 0;
  await enParalelo(grupos, 6, async (grupo) => {
    const url =
      `${host}/api/v2/stats/prices/${grupo.join(",")}.json` +
      `?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=1`;
    try {
      const { datos, leidoEn } = (await fetchJsonCacheado(url)) as { datos: PrecioAodp[]; leidoEn: number };
      if (leidoEn < preciosLeidosEn) preciosLeidosEn = leidoEn;
      if (!Array.isArray(datos)) throw new Error("formato inesperado");
      lotesOk++;
      for (const p of datos) {
        if (!precios.has(p.item_id)) precios.set(p.item_id, []);
        precios.get(p.item_id)!.push({
          ciudad: p.city,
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
  return { precios, lotesOk, lotesTotal: grupos.length, errores, preciosLeidosEn };
}

type HistorialAodp = {
  location: string;
  item_id: string;
  data: { item_count: number; avg_price: number; timestamp: string }[];
};

type HistorialItem = {
  volumenCiudadVenta: number | null; // ventas/día en la ciudad de venta (0 = sin ventas)
  precioMedio: number | null; // precio medio real de venta 7d, todos los mercados
  // Ventas/día (media 7 días) por mercado, en el orden de CIUDADES_MERCADO;
  // null si el historial falló y no se puede saber.
  volumenPorMercado: { ciudad: string; volumenDiario: number }[] | null;
  volumenTotalMercados: number | null; // suma de los 8 mercados
};

/**
 * Historial AODP (time-scale=24) de los mejores candidatos en los 8
 * mercados: volumen diario medio de los últimos 7 días en la ciudad de
 * venta elegida y precio medio real de venta (para capar órdenes troll).
 */
async function obtenerHistorial(
  host: string,
  candidatos: ResultadoCraft[],
): Promise<{ historial: Map<string, HistorialItem>; aviso: string | null }> {
  const ciudadVenta = new Map(candidatos.map((c) => [c.id, c.venta.ciudad]));
  const acumulado = new Map<
    string,
    { volumenCiudad: number; ventas: number; importe: number; porMercado: Map<string, number> }
  >();
  const grupos = lotes(candidatos.map((c) => c.id), 40);
  let errores = 0;
  await enParalelo(grupos, 4, async (grupo) => {
    const url =
      `${host}/api/v2/stats/history/${grupo.join(",")}.json` +
      `?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=1&time-scale=24`;
    try {
      const { datos } = (await fetchJsonCacheado(url)) as { datos: HistorialAodp[]; leidoEn: number };
      if (!Array.isArray(datos)) throw new Error("formato inesperado");
      for (const serie of datos) {
        const ultimos = (serie.data ?? []).slice(-7);
        if (ultimos.length === 0) continue;
        if (!acumulado.has(serie.item_id)) {
          acumulado.set(serie.item_id, { volumenCiudad: 0, ventas: 0, importe: 0, porMercado: new Map() });
        }
        const a = acumulado.get(serie.item_id)!;
        const ventas = ultimos.reduce((sum, d) => sum + (d.item_count || 0), 0);
        a.ventas += ventas;
        a.importe += ultimos.reduce((sum, d) => sum + (d.item_count || 0) * (d.avg_price || 0), 0);
        a.porMercado.set(serie.location, ventas / ultimos.length);
        if (serie.location === ciudadVenta.get(serie.item_id)) {
          a.volumenCiudad = ventas / ultimos.length;
        }
      }
    } catch {
      errores++;
    }
  });
  const historial = new Map<string, HistorialItem>();
  for (const candidato of candidatos) {
    const a = acumulado.get(candidato.id);
    historial.set(candidato.id, {
      // Sin serie en la ciudad de venta = no se vende ahí (volumen 0),
      // salvo que el historial haya fallado y no se pueda saber.
      volumenCiudadVenta: a ? Math.round(a.volumenCiudad * 10) / 10 : errores > 0 ? null : 0,
      precioMedio: a && a.ventas > 0 ? Math.round(a.importe / a.ventas) : null,
      // Sin serie en un mercado = 0 ventas registradas ahí (Black Market
      // incluido solo si AODP devuelve serie; si no, sale a 0).
      volumenPorMercado:
        a || errores === 0
          ? CIUDADES_MERCADO.map((ciudad) => ({
              ciudad,
              volumenDiario: Math.round((a?.porMercado.get(ciudad) ?? 0) * 10) / 10,
            }))
          : null,
      volumenTotalMercados:
        a || errores === 0
          ? Math.round(CIUDADES_MERCADO.reduce((sum, c) => sum + (a?.porMercado.get(c) ?? 0), 0) * 10) / 10
          : null,
    });
  }
  return {
    historial,
    aviso:
      errores > 0
        ? `Historial de volumen incompleto (${errores}/${grupos.length} peticiones fallaron): algunos potenciales no están limitados por volumen.`
        : null,
  };
}

// ---------------------------------------------------------------------------
// POST /api/ranking
// ---------------------------------------------------------------------------

function comparar(orden: Orden) {
  return (a: ResultadoCraft, b: ResultadoCraft) => {
    const valor = (r: ResultadoCraft) =>
      orden === "plataPorFoco" ? (r.plataPorFoco ?? -Infinity) : (r[orden] ?? -Infinity);
    return valor(b) - valor(a);
  };
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Cuerpo JSON no válido." }, { status: 400 });
  }
  const perfil = normalizarPerfil(body.perfil ?? body);
  const filtros = normalizarFiltros(body, new URL(req.url).searchParams);
  const host = HOSTS[perfil.servidor];
  const avisos: string[] = [];

  const candidatos = ITEMS.filter(
    (item) =>
      filtros.tiers.includes(item.tier) &&
      item.enchant <= filtros.enchantMax &&
      (filtros.incluirRefinados || !item.refinado) &&
      (!filtros.categorias || filtros.categorias.includes(item.categoria)),
  );
  const idsPrecios = new Set<string>();
  for (const item of candidatos) {
    idsPrecios.add(item.id);
    for (const material of item.receta) idsPrecios.add(material.id);
  }

  const [bono, preciosResultado] = await Promise.all([
    obtenerBonoDiario(perfil.servidor, filtros),
    obtenerPrecios(host, [...idsPrecios]),
  ]);
  if (bono.aviso) avisos.push(bono.aviso);
  if (preciosResultado.lotesOk === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: `Albion Online Data Project no respondió (${preciosResultado.errores[0] ?? "sin detalle"}). Inténtalo de nuevo en unos minutos.`,
      },
      { status: 502 },
    );
  }
  if (preciosResultado.errores.length > 0) {
    avisos.push(
      `Precios incompletos: fallaron ${preciosResultado.errores.length}/${preciosResultado.lotesTotal} lotes de AODP.`,
    );
  }

  const ahora = new Date();
  const resultados: ResultadoCraft[] = [];
  const descartados = new Map<string, number>();
  for (const item of candidatos) {
    const calculo = calcularCraft(item, preciosResultado.precios, perfil, {
      modoVenta: filtros.modoVenta,
      bonoDiario: bono.bonos,
      edadMaxHoras: filtros.edadMaxHoras,
      ahora,
      hoBioma: filtros.hoBioma,
      hoCalidad: filtros.hoCalidad,
    });
    if (calculo.ok) {
      if (!filtros.soloRentables || calculo.resultado.beneficioUnidad > 0) {
        resultados.push(calculo.resultado);
      }
    } else {
      const clave = calculo.motivo.startsWith("sin precio de compra")
        ? "sin precio de compra de algún material"
        : "sin precio de venta";
      descartados.set(clave, (descartados.get(clave) ?? 0) + 1);
    }
  }

  // Historial solo para los mejores candidatos (es pesado). El pool une el
  // top por el orden pedido con el top por plata/foco y beneficio, para que
  // los precios troll que luego se capan no dejen fuera a los buenos.
  const pool = new Map<string, ResultadoCraft>();
  for (const orden of [filtros.orden, "plataPorFoco", "beneficioUnidad"] as Orden[]) {
    for (const r of [...resultados].sort(comparar(orden)).slice(0, 250)) pool.set(r.id, r);
  }
  const mejores = [...pool.values()];
  const { historial, aviso: avisoHistorial } = await obtenerHistorial(host, mejores);
  if (avisoHistorial) avisos.push(avisoHistorial);
  const conVolumen = mejores.map((r) => {
    const h = historial.get(r.id);
    const ajustado = ajustarVentaAHistorico(r, h?.precioMedio ?? null, perfil);
    const conVol = aplicarVolumen(ajustado, h?.volumenCiudadVenta ?? null, perfil);
    if (h?.volumenCiudadVenta === 0) {
      conVol.avisos = [
        ...conVol.avisos,
        `Sin ventas registradas en 7 días en ${r.venta.ciudad}: potencial diario a cero en esa ciudad.`,
      ];
    }
    return conVol;
  });
  conVolumen.sort(comparar(filtros.orden));

  return NextResponse.json({
    ok: true,
    servidor: perfil.servidor,
    generadoEn: ahora.toISOString(),
    preciosLeidosEn: new Date(preciosResultado.preciosLeidosEn).toISOString(),
    refrescoClienteSegundos: 900,
    filtrosAplicados: {
      tiers: filtros.tiers,
      enchantMax: filtros.enchantMax,
      edadMaxHoras: filtros.edadMaxHoras,
      modoVenta: filtros.modoVenta,
      orden: filtros.orden,
      limite: filtros.limite,
      categorias: filtros.categorias,
      incluirRefinados: filtros.incluirRefinados,
      soloRentables: filtros.soloRentables,
      lugarCrafteo: perfil.lugarCrafteo,
      usarFoco: perfil.usarFoco,
    },
    bonoDiario: { fuente: bono.fuente, bonos: bono.bonos },
    avisos,
    estadisticas: {
      candidatos: candidatos.length,
      conPrecios: resultados.length,
      descartados: Object.fromEntries(descartados),
      idsConsultados: idsPrecios.size,
      lotesAodp: preciosResultado.lotesTotal,
    },
    // El desglose por mercado solo viaja en el top mostrado, para no
    // inflar la respuesta con los cientos de candidatos del pool.
    resultados: conVolumen.slice(0, filtros.limite).map((r) => ({
      ...r,
      volumenPorMercado: historial.get(r.id)?.volumenPorMercado ?? null,
      volumenTotalMercados: historial.get(r.id)?.volumenTotalMercados ?? null,
    })),
  });
}
