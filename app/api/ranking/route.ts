import { NextResponse } from "next/server";
import {
  ajustarVentaAHistorico,
  aplicarVolumen,
  calcularCraft,
  categoriaDesdeTexto,
  itemDesbloqueado,
  itemTieneCalidad,
  ITEMS,
  type BonoDiario,
  type ModoVenta,
  type ResultadoCraft,
} from "@/lib/crafting";
import { HOSTS, mercadosVentaParaCliente, obtenerBonoDiario, obtenerHistorial, obtenerPrecios } from "@/lib/mercado";
import { normalizarPerfil } from "@/lib/profile";

// Ranking de crafteo/refinado con precios reales de Albion Online Data
// Project (AODP). No hay API oficial de mercado: cada precio se sube cuando
// un jugador con el cliente de AODP abre ese mercado, así que cada fila
// lleva la antigüedad de sus precios. Sin datos inventados: si AODP no
// responde, error claro; si el bono diario no se puede leer, se calcula sin
// él y se avisa en la respuesta.
//
// POST { perfil, filtros? } — el perfil viaja en el cuerpo y NO se persiste
// en ningún sitio. Filtros también por query string.
// Interfaz completa en lib/crafting.README.md.

export const maxDuration = 60;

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
  soloDesbloqueados: boolean;
  soloZonaSegura: boolean;
  hoBioma?: string;
  hoCalidad?: number;
  bonoDiarioManual?: BonoDiario[];
  sinBonoDiario: boolean;
};

function normalizarFiltros(body: Record<string, unknown>, query: URLSearchParams, edadPerfil: number): Filtros {
  const f = (body.filtros ?? {}) as Record<string, unknown>;
  const leer = (clave: string) => query.get(clave) ?? f[clave];

  const tiersRaw = leer("tiers");
  const tiers = (Array.isArray(tiersRaw) ? tiersRaw : String(tiersRaw ?? "1,2,3,4,5,6,7,8").split(","))
    .map(Number)
    .filter((t) => t >= 1 && t <= 8);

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
    tiers: tiers.length ? tiers : [1, 2, 3, 4, 5, 6, 7, 8],
    enchantMax: numero(leer("enchantMax"), 2, 0, 4),
    edadMaxHoras: edadRaw === null || edadRaw === undefined ? (edadPerfil > 0 ? edadPerfil : null) : Number(edadRaw) > 0 ? Number(edadRaw) : null,
    modoVenta: leer("modoVenta") === "instantanea" ? "instantanea" : "orden",
    orden: ordenes[ordenRaw] ?? "potencialDiario",
    limite: numero(leer("limite"), 60, 1, 100),
    categorias: categorias?.length ? categorias : null,
    incluirRefinados: leer("incluirRefinados") !== false && leer("incluirRefinados") !== "false",
    soloRentables: leer("soloRentables") === true || leer("soloRentables") === "true",
    soloDesbloqueados: leer("soloDesbloqueados") === true || leer("soloDesbloqueados") === "true",
    soloZonaSegura: leer("soloZonaSegura") === true || leer("soloZonaSegura") === "true",
    hoBioma: typeof f.hoBioma === "string" ? f.hoBioma : undefined,
    hoCalidad: f.hoCalidad ? numero(f.hoCalidad, 0, 1, 6) : undefined,
    bonoDiarioManual,
    sinBonoDiario: f.sinBonoDiario === true,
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
  const filtros = normalizarFiltros(body, new URL(req.url).searchParams, perfil.edadMaxHoras);
  const host = HOSTS[perfil.servidor];
  const avisos: string[] = [];

  // soloDesbloqueados (Plan del día): fuera lo que el jugador no puede
  // craftear por maestría de rama. El top general no lo usa.
  const candidatos = ITEMS.filter(
    (item) =>
      (!filtros.soloDesbloqueados || itemDesbloqueado(item, perfil.niveles)) &&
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
    obtenerPrecios(
      host,
      [...idsPrecios],
      perfil.calidadEsperada ? candidatos.filter(itemTieneCalidad).map((i) => i.id) : [],
    ),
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
      soloZonaSegura: filtros.soloZonaSegura,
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
  // top por el orden pedido con el top por plata/foco, beneficio y ROI,
  // para que los precios troll que luego se capan no dejen fuera a los
  // buenos. El ROI importa: sin foco, el potencial previo al historial es
  // capital×ROI y objetos de beneficio bajo pero volumen enorme (cebos
  // T1/T3) quedaban fuera del pool y no salían en el top aunque su
  // potencial real, limitado por volumen, era de los primeros.
  const pool = new Map<string, ResultadoCraft>();
  for (const orden of [filtros.orden, "plataPorFoco", "beneficioUnidad", "roi"] as Orden[]) {
    for (const r of [...resultados].sort(comparar(orden)).slice(0, 300)) pool.set(r.id, r);
  }
  // Consumibles y refinados siempre al pool: son los de volumen enorme y
  // beneficio/ud bajo (cebos, comida, pociones), justo los que el
  // potencial previo al historial subestima. Son ~370 como máximo.
  for (const r of resultados) {
    if (r.categoria === "food" || r.categoria === "potion" || r.refinado) pool.set(r.id, r);
  }
  const mejores = [...pool.values()];
  const { historial, aviso: avisoHistorial } = await obtenerHistorial(host, mejores);
  if (avisoHistorial) avisos.push(avisoHistorial);
  let sinValidar = 0;
  const conVolumen = mejores
    .map((r) => {
      const h = historial.get(r.id);
      const ajustado = ajustarVentaAHistorico(r, h?.precioMedio ?? null, perfil, h?.precioMedioPorCalidad, h?.precioMedioPorMercado, { historialFallo: h?.historialFallo });
      // Volumen de la ciudad de venta FINAL (el ajuste anti-troll puede
      // cambiar ciudad ↔ Black Market), desde el desglose por mercado.
      const volumenFinal =
        h?.volumenPorMercado?.find((m) => m.ciudad === ajustado.venta.ciudad)?.volumenDiario ??
        h?.volumenCiudadVenta ??
        null;
      const conVol = aplicarVolumen(ajustado, volumenFinal, perfil, h?.volumenTotalMercados ?? null);
      if (volumenFinal === 0 && (h?.ventasRegistradas ?? 0) > 0) {
        conVol.avisos = [
          ...conVol.avisos,
          `Sin ventas registradas en 7 días en ${ajustado.venta.ciudad}: potencial diario a cero en esa ciudad.`,
        ];
      }
      return conVol;
    })
    .filter((r) => {
      // Precio sin validar con historial leído = sin ventas en 7 días en
      // ningún mercado: fuera del ranking, que una orden troll no lo
      // encabece. Si el historial falló (ventasRegistradas null) no se
      // excluye a ciegas.
      const h = historial.get(r.id);
      if (h?.ventasRegistradas === 0) {
        sinValidar++;
        return false;
      }
      return true;
    });
  if (sinValidar > 0) {
    avisos.push(
      `${sinValidar} objetos fuera del ranking por precio sin validar (sin ventas registradas en 7 días en ningún mercado).`,
    );
  }
  // Filtro de cordura del top: fuera lo que se vende poco Y da poco en
  // total. Se queda si el beneficio por unidad o el potencial diario es
  // alto (p. ej. 5 ventas/día a 2M de beneficio sí renta). Umbrales:
  // volumen registrado <50/día, potencial <250.000/día y beneficio
  // <50.000/ud. Volumen desconocido (historial falló) no se castiga:
  // desconocido no es cero.
  const antesCordura = conVolumen.length;
  const conCordura = conVolumen.filter((r) => {
    const volumen = historial.get(r.id)?.volumenTotalMercados ?? r.volumenDiario;
    if (volumen === null || volumen === undefined) return true;
    return !(
      volumen < 50 &&
      r.potencialDiario < 250_000 &&
      r.beneficioUnidad < 50_000
    );
  });
  if (antesCordura > conCordura.length) {
    avisos.push(
      `${antesCordura - conCordura.length} objetos fuera del top por volumen y beneficio bajos (<50 ventas/día y <250.000 de potencial/día).`,
    );
  }
  conCordura.sort(comparar(filtros.orden));

  return NextResponse.json({
    ok: true,
    // Versión desplegada: si cambia entre refrescos, el cliente recarga
    // para no seguir con el bundle anterior tras un despliegue.
    version: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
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
      soloDesbloqueados: filtros.soloDesbloqueados,
      soloZonaSegura: filtros.soloZonaSegura,
      lugarCrafteo: perfil.lugarCrafteo,
      usarFoco: perfil.usarFoco,
      calidadEsperada: perfil.calidadEsperada,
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
    resultados: conCordura.slice(0, filtros.limite).map((r) => ({
      ...r,
      mercadosVenta: mercadosVentaParaCliente(r),
      mercadosVentaReparto: undefined,
      volumenPorMercado: historial.get(r.id)?.volumenPorMercado ?? null,
      volumenTotalMercados: historial.get(r.id)?.volumenTotalMercados ?? null,
    })),
  });
}
