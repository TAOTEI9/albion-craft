import { NextResponse } from "next/server";
import {
  ajustarVentaAHistorico,
  aplicarVolumen,
  calcularCraft,
  compararEncantar,
  idsParaEncantar,
  categoriaDesdeTexto,
  edadHoras,
  itemTieneCalidad,
  normalizarTexto,
  ITEMS,
  ITEM_POR_ID,
  type ItemCraft,
} from "@/lib/crafting";
import { HOSTS, mercadosVentaParaCliente, obtenerBonoDiario, obtenerHistorial, obtenerPrecios } from "@/lib/mercado";
import { normalizarPerfil } from "@/lib/profile";

// Buscador de objetos: todos los crafteables de la base de datos (T4–T8 y
// variantes .0–.4), no solo el top del ranking.
//
// GET  /api/buscar?q=espada+ancha&tier=6 — autocompletado por nombre en
//      español o inglés, tolerante a acentos; entiende «t6.2», «6.2» o «@2»
//      dentro del texto como tier/encantamiento.
// POST /api/buscar { perfil, id } — cálculo completo de ese objeto con el
//      perfil de sesión (que viaja en el cuerpo y no se persiste), misma
//      lógica que el ranking. Si no hay precios frescos se reintenta sin
//      filtro de antigüedad avisando; si ni así, se devuelve el motivo y
//      los precios crudos por ciudad que haya.

export const maxDuration = 60;

// ---------------------------------------------------------------------------
// Índice de búsqueda (en memoria del servidor, se construye una vez)
// ---------------------------------------------------------------------------

type EntradaIndice = {
  item: ItemCraft;
  nombreEs: string;
  nombreEn: string;
  texto: string; // todo lo buscable junto, normalizado
};

const INDICE: EntradaIndice[] = ITEMS.map((item) => {
  const nombreEs = normalizarTexto(item.nombreEs);
  const nombreEn = normalizarTexto(item.nombre);
  const texto = [
    nombreEs,
    nombreEn,
    normalizarTexto(item.linea.replace(/_/g, " ")),
    normalizarTexto(item.subcategoria.replace(/_/g, " ")),
    normalizarTexto(item.categoria.replace(/_/g, " ")),
    normalizarTexto(item.id.replace(/_/g, " ")),
  ].join(" · ");
  return { item, nombreEs, nombreEn, texto };
});

/** Extrae tier/encantamiento del texto: «t6.2», «6.2», «t6», «@2», «.2». */
function extraerTierEnchant(q: string): { resto: string; tier: number | null; enchant: number | null } {
  let tier: number | null = null;
  let enchant: number | null = null;
  let resto = ` ${q.toLowerCase()} `;
  const conPunto = resto.match(/\bt?([4-8])\.([0-4])\b/);
  if (conPunto) {
    tier = Number(conPunto[1]);
    enchant = Number(conPunto[2]);
    resto = resto.replace(conPunto[0], " ");
  } else {
    const soloTier = resto.match(/\bt([4-8])\b/);
    if (soloTier) {
      tier = Number(soloTier[1]);
      resto = resto.replace(soloTier[0], " ");
    }
    const soloEnchant = resto.match(/@([0-4])\b/) ?? resto.match(/(?:^|\s)\.([0-4])(?:\s|$)/);
    if (soloEnchant) {
      enchant = Number(soloEnchant[1]);
      resto = resto.replace(soloEnchant[0], " ");
    }
  }
  return { resto: normalizarTexto(resto), tier, enchant };
}

function buscarItems(q: string, limite: number) {
  const { resto, tier, enchant } = extraerTierEnchant(q);
  const tokens = resto.split(" ").filter((t) => t.length >= 2);
  if (tokens.length === 0 && tier === null && enchant === null) return [];
  const categoria = resto ? categoriaDesdeTexto(resto) : null;

  const puntuados: { entrada: EntradaIndice; puntos: number }[] = [];
  for (const entrada of INDICE) {
    const { item } = entrada;
    if (tier !== null && item.tier !== tier) continue;
    if (enchant !== null && item.enchant !== enchant) continue;
    if (tokens.length > 0 && !tokens.every((t) => entrada.texto.includes(t))) continue;

    let puntos = 0;
    if (resto) {
      if (entrada.nombreEs === resto || entrada.nombreEn === resto) puntos += 100;
      else if (entrada.nombreEs.startsWith(resto) || entrada.nombreEn.startsWith(resto)) puntos += 60;
      else if (entrada.nombreEs.includes(resto) || entrada.nombreEn.includes(resto)) puntos += 40;
      for (const t of tokens) {
        if (entrada.nombreEs.split(" ").some((p) => p.startsWith(t))) puntos += 8;
        if (entrada.nombreEn.split(" ").some((p) => p.startsWith(t))) puntos += 6;
      }
      if (categoria && item.categoria === categoria) puntos += 15;
    }
    // Sin encantamiento indicado, la variante .0 primero: es la que se
    // suele buscar; las .1–.4 quedan justo detrás con su etiqueta.
    if (enchant === null) puntos -= item.enchant * 2;
    puntuados.push({ entrada, puntos });
  }
  puntuados.sort(
    (a, b) =>
      b.puntos - a.puntos ||
      a.entrada.item.tier - b.entrada.item.tier ||
      a.entrada.item.enchant - b.entrada.item.enchant ||
      a.entrada.nombreEs.localeCompare(b.entrada.nombreEs),
  );
  return puntuados.slice(0, limite).map(({ entrada }) => ({
    id: entrada.item.id,
    nombre: entrada.item.nombre,
    nombreEs: entrada.item.nombreEs,
    tier: entrada.item.tier,
    enchant: entrada.item.enchant,
    categoria: entrada.item.categoria,
    refinado: entrada.item.refinado,
  }));
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const q = (params.get("q") ?? "").slice(0, 80);
  const limiteRaw = Number(params.get("limite"));
  const limite = Number.isFinite(limiteRaw) ? Math.min(30, Math.max(1, limiteRaw)) : 12;
  return NextResponse.json({ ok: true, totalItems: ITEMS.length, resultados: buscarItems(q, limite) });
}

// ---------------------------------------------------------------------------
// Cálculo de un objeto concreto
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Cuerpo JSON no válido." }, { status: 400 });
  }
  const perfil = normalizarPerfil(body.perfil ?? body);
  const id = String(body.id ?? "");
  const item = ITEM_POR_ID.get(id);
  if (!item) {
    return NextResponse.json({ ok: false, error: `Objeto «${id}» no está en la base de datos crafteable.` }, { status: 404 });
  }
  const host = HOSTS[perfil.servidor];
  const avisos: string[] = [];

  const idsPrecios = [...new Set([item.id, ...item.receta.map((m) => m.id), ...idsParaEncantar(item)])];
  const [bono, preciosResultado] = await Promise.all([
    obtenerBonoDiario(perfil.servidor),
    obtenerPrecios(host, idsPrecios, perfil.calidadEsperada && itemTieneCalidad(item) ? [item.id] : []),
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

  const ahora = new Date();
  const opciones = { modoVenta: "orden" as const, bonoDiario: bono.bonos, ahora };
  let edadUsada: number | null = perfil.edadMaxHoras > 0 ? perfil.edadMaxHoras : null;
  let calculo = calcularCraft(item, preciosResultado.precios, perfil, { ...opciones, edadMaxHoras: edadUsada });
  if (!calculo.ok) {
    // Objeto poco vendido: mejor el cálculo con precios viejos, avisando
    // de su antigüedad, que ningún cálculo.
    const sinFiltro = calcularCraft(item, preciosResultado.precios, perfil, { ...opciones, edadMaxHoras: null });
    if (sinFiltro.ok) {
      calculo = sinFiltro;
      edadUsada = null;
      avisos.push(`Sin precios frescos (menos de ${perfil.edadMaxHoras} h) para este objeto o sus materiales: cálculo con los últimos precios registrados, mira la antigüedad de cada uno.`);
    }
  }

  const base = {
    ok: true,
    servidor: perfil.servidor,
    generadoEn: ahora.toISOString(),
    preciosLeidosEn: new Date(preciosResultado.preciosLeidosEn).toISOString(),
    bonoDiario: { fuente: bono.fuente, bonos: bono.bonos },
    item: {
      id: item.id,
      nombre: item.nombre,
      nombreEs: item.nombreEs,
      tier: item.tier,
      enchant: item.enchant,
      categoria: item.categoria,
      refinado: item.refinado,
      ciudadBono: item.ciudadBono,
    },
  };

  if (!calculo.ok) {
    // Ni con precios viejos: motivo claro y precios crudos por ciudad.
    const preciosCrudos = idsPrecios.map((precioId) => ({
      id: precioId,
      nombreEs: ITEM_POR_ID.get(precioId)?.nombreEs ?? null,
      esElObjeto: precioId === item.id,
      porCiudad: (preciosResultado.precios.get(precioId) ?? [])
        .filter((p) => (p.calidad ?? 1) === 1)
        .map((p) => ({
        ciudad: p.ciudad,
        ventaMin: p.ventaMin,
        ventaEdadHoras: edadHoras(p.ventaFecha, ahora),
        compraMax: p.compraMax,
          compraEdadHoras: edadHoras(p.compraFecha, ahora),
        })),
    }));
    return NextResponse.json({
      ...base,
      calculable: false,
      motivo: calculo.motivo,
      avisos,
      preciosCrudos,
    });
  }

  const { historial, aviso: avisoHistorial } = await obtenerHistorial(host, [calculo.resultado]);
  if (avisoHistorial) avisos.push(avisoHistorial);
  const h = historial.get(item.id);
  const ajustado = ajustarVentaAHistorico(calculo.resultado, h?.precioMedio ?? null, perfil, h?.precioMedioPorCalidad, h?.precioMedioPorMercado, { historialFallo: h?.historialFallo });
  const volumenFinal =
    h?.volumenPorMercado?.find((m) => m.ciudad === ajustado.venta.ciudad)?.volumenDiario ??
    h?.volumenCiudadVenta ??
    null;
  const conVolumen = aplicarVolumen(ajustado, volumenFinal, perfil, h?.volumenTotalMercados ?? null);
  if (volumenFinal === 0) {
    conVolumen.avisos = [
      ...conVolumen.avisos,
      `Sin ventas registradas en 7 días en ${conVolumen.venta.ciudad}: potencial diario a cero en esa ciudad.`,
    ];
  }

  return NextResponse.json({
    ...base,
    calculable: true,
    rentable: conVolumen.beneficioUnidad > 0,
    avisos,
    resultado: {
      ...conVolumen,
      mercadosVenta: mercadosVentaParaCliente(conVolumen),
      mercadosVentaReparto: undefined,
      materiales: conVolumen.materiales.map((m) => ({
        ...m,
        nombreEs: m.nombreEs ?? ITEM_POR_ID.get(m.id)?.nombreEs ?? null,
      })),
      encantar: (() => {
        const comp = compararEncantar(item, conVolumen, preciosResultado.precios, perfil, { ...opciones, edadMaxHoras: edadUsada });
        if (!comp) return null;
        return {
          ...comp,
          vias: comp.vias.map((v) => ({
            ...v,
            materiales: v.materiales.map((m) => ({ ...m, nombreEs: m.nombreEs ?? ITEM_POR_ID.get(m.id)?.nombreEs ?? null })),
          })),
        };
      })(),
      volumenPorMercado: h?.volumenPorMercado ?? null,
      volumenTotalMercados: h?.volumenTotalMercados ?? null,
    },
  });
}
