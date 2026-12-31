import { NextResponse } from "next/server";
import {
  ajustarVentaAHistorico,
  calcularCraft,
  categoriaDesdeTexto,
  itemTieneCalidad,
  ITEMS,
  type ResultadoCraft,
} from "@/lib/crafting";
import { HOSTS, obtenerBonoDiario, obtenerHistorial, obtenerPrecios } from "@/lib/mercado";
import { normalizarPerfil } from "@/lib/profile";
import { famaEntreNiveles } from "@/lib/famaEstudio";

// Estudiar una rama: compara por objeto tres vías (comprar y estudiar,
// craftear y estudiar, craftear y vender) en plata por 1.000 de fama,
// de mejor a peor (menor coste primero; negativo = ganas plata).
// Fama de estudio = fama de crafteo x 2,75 x bono diario x 1,59 con foco
// x 1,5 Premium. La calidad no afecta: se compra la más barata.
//
// Anti-troll igual que el ranking: la vía craftear+vender usa el precio
// de venta capado a 1,2× la media local de 7 días (ajustarVentaAHistorico)
// y se descarta si no hay ventas registradas que validen el precio o si
// la ciudad de venta tiene volumen cero. Sin esto, una orden troll de
// millones hacía parecer que estudiar «ganaba» miles de millones.
export const maxDuration = 60;

export async function GET() {
  const conteo = new Map<string, number>();
  for (const i of ITEMS) if (!i.refinado) conteo.set(i.categoria, (conteo.get(i.categoria) ?? 0) + 1);
  return NextResponse.json({ ok: true, categorias: [...conteo.entries()].map(([categoria, objetos]) => ({ categoria, objetos })).sort((a, b) => a.categoria.localeCompare(b.categoria)) });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Cuerpo no JSON" }, { status: 400 }); }
  const perfil = normalizarPerfil(body.perfil);
  const categoria = categoriaDesdeTexto(String(body.categoria ?? "")) ?? String(body.categoria ?? "");
  // El jugador dice su nivel actual y el objetivo; la fama que falta se
  // calcula con la tabla del Destiny Board de esa rama. Se acepta el
  // famaObjetivo antiguo por compatibilidad si no vienen niveles.
  const nivelActual = Math.min(100, Math.max(0, Math.round(Number(body.nivelActual) || 0)));
  const nivelObjetivo = Math.min(100, Math.max(0, Math.round(Number(body.nivelObjetivo) || 0)));
  const conNiveles = body.nivelActual !== undefined || body.nivelObjetivo !== undefined;
  const famaObjetivo = conNiveles
    ? famaEntreNiveles(categoria, nivelActual, nivelObjetivo)
    : Math.max(1, Number(body.famaObjetivo) || 1000000);
  if (conNiveles && famaObjetivo <= 0) {
    return NextResponse.json({ ok: false, error: "El nivel objetivo tiene que ser mayor que tu nivel actual." }, { status: 422 });
  }
  const conFocoEstudio = body.conFocoEstudio === true;
  const items = ITEMS.filter((i) => i.categoria === categoria && !i.refinado && i.enchant <= 2);
  if (!items.length) return NextResponse.json({ ok: false, error: `Sin objetos para la rama «${categoria}». El refinado no se estudia como el equipo.` }, { status: 422 });

  const host = HOSTS[perfil.servidor];
  const ids = new Set<string>();
  for (const i of items) { ids.add(i.id); for (const m of i.receta) ids.add(m.id); }
  const [bono, preciosResultado] = await Promise.all([
    obtenerBonoDiario(perfil.servidor),
    obtenerPrecios(
      host,
      [...ids],
      perfil.calidadEsperada ? items.filter(itemTieneCalidad).map((i) => i.id) : [],
    ),
  ]);
  if (preciosResultado.lotesOk === 0) {
    return NextResponse.json(
      { ok: false, error: `No se pudo leer AODP: ${preciosResultado.errores[0] ?? "sin detalle"}` },
      { status: 502 },
    );
  }
  const precios = preciosResultado.precios;
  const avisos: string[] = [];
  if (bono.aviso) avisos.push(bono.aviso);
  if (preciosResultado.errores.length > 0) {
    avisos.push(`Precios incompletos: fallaron ${preciosResultado.errores.length}/${preciosResultado.lotesTotal} lotes de AODP.`);
  }
  const bonoDiario = bono.bonos.find((b) => b.categoria === categoria)?.valor ?? 0;
  const edadMaxHoras = perfil.edadMaxHoras > 0 ? perfil.edadMaxHoras : null;
  const ahora = Date.now();
  const edadHoras = (fecha: string | null) => {
    if (!fecha) return null;
    const t = Date.parse(fecha.endsWith("Z") ? fecha : `${fecha}Z`);
    return Number.isFinite(t) ? (ahora - t) / 3_600_000 : null;
  };

  // Cálculo de crafteo por objeto (sin capar aún) y compra más barata
  // dentro de la edad máxima del perfil, calidad Normal.
  type Previo = {
    item: (typeof items)[number];
    resultado: ResultadoCraft | null;
    compras: { ciudad: string; ventaMin: number }[];
  };
  const previos: Previo[] = [];
  for (const item of items) {
    const calc = calcularCraft(item, precios, perfil, {
      modoVenta: "orden",
      edadMaxHoras,
      bonoDiario: bono.bonos,
    });
    const compras = (precios.get(item.id) ?? [])
      .filter(
        (p) =>
          p.ventaMin > 0 &&
          p.ciudad !== "Black Market" &&
          (p.calidad ?? 1) === 1 &&
          (edadMaxHoras === null || (edadHoras(p.ventaFecha) ?? Infinity) <= edadMaxHoras),
      )
      .sort((a, b) => a.ventaMin - b.ventaMin)
      .map((p) => ({ ciudad: p.ciudad, ventaMin: p.ventaMin }));
    if (calc.ok || compras.length) {
      previos.push({ item, resultado: calc.ok ? calc.resultado : null, compras });
    }
  }

  // Historial de todos los candidatos: sin él no se puede capar el
  // precio de venta ni saber si el objeto se vende de verdad.
  const { historial, aviso: avisoHistorial } = await obtenerHistorial(
    host,
    previos.map((p) => ({
      id: p.item.id,
      venta: { ciudad: p.resultado?.venta.ciudad ?? p.compras[0]?.ciudad ?? "" },
    })),
  );
  if (avisoHistorial) avisos.push(avisoHistorial);

  const factorEstudio = 2.75 * (1 + bonoDiario / 100) * (conFocoEstudio ? 1.59 : 1) * (perfil.premium ? 1.5 : 1);
  const filas = [];
  let descartadasSinValidar = 0;
  for (const { item, resultado, compras } of previos) {
    const h = historial.get(item.id);
    // Precio validado = historial leído con ventas reales en 7 días.
    // Si el historial falló o no hay ventas, el precio de venta/compra
    // no está contrastado: esas vías fuera (craftear+estudiar no vende
    // nada, solo depende del coste de materiales, y se mantiene).
    const precioValidado = (h?.ventasRegistradas ?? 0) > 0 && (h?.precioMedio ?? 0) > 0;
    const volumenEn = (ciudad: string) =>
      h?.volumenPorMercado?.find((m) => m.ciudad === ciudad)?.volumenDiario ?? 0;
    const ajustado = resultado
      ? ajustarVentaAHistorico(resultado, h?.precioMedio ?? null, perfil, h?.precioMedioPorCalidad, h?.precioMedioPorMercado, {
          historialFallo: h?.historialFallo,
        })
      : null;
    const famaEstudio = item.fame * factorEstudio;
    // Liquidez: estudiar hasta el objetivo exige comprar/vender cientos
    // o miles de objetos. Una ciudad con 1 venta en 7 días a precio
    // absurdo «valida» ese precio en la media local, pero no absorbe la
    // cantidad. Se exige que el volumen diario de la ciudad mueva los
    // objetos necesarios en 30 días o menos; si la mejor ciudad no
    // puede, se usa la siguiente que sí pueda.
    const DIAS_MAX_LIQUIDEZ = 30;
    const vias = [];
    const objetosCompra = Math.ceil(famaObjetivo / famaEstudio);
    const compra = precioValidado
      ? compras.find((c) => volumenEn(c.ciudad) * DIAS_MAX_LIQUIDEZ >= objetosCompra)
      : undefined;
    if (compra) {
      vias.push({
        via: "comprar-estudiar",
        costeUnidad: compra.ventaMin,
        famaUnidad: famaEstudio,
        ciudad: compra.ciudad,
        focoUnidad: conFocoEstudio && ajustado ? ajustado.focoReal : 0,
        inversionUnidad: compra.ventaMin,
        volumenDiario: volumenEn(compra.ciudad),
      });
    } else if (compras.length) {
      descartadasSinValidar++;
    }
    if (ajustado) {
      vias.push({
        via: "craftear-estudiar",
        costeUnidad: ajustado.costeUnidad,
        famaUnidad: ajustado.fameEfectiva + famaEstudio,
        ciudad: ajustado.ciudadCrafteo,
        focoUnidad: (perfil.usarFoco ? ajustado.focoReal : 0) + (conFocoEstudio ? ajustado.focoReal : 0),
        inversionUnidad: ajustado.costeUnidad,
        volumenDiario: null as number | null,
      });
      const objetosVenta = Math.ceil(famaObjetivo / ajustado.fameEfectiva);
      const mercadoVenta =
        precioValidado && !ajustado.venta.precioSinValidar && !ajustado.venta.volumenSinComprobar
          ? ajustado.mercadosVenta
              .filter((o) => volumenEn(o.ciudad) * DIAS_MAX_LIQUIDEZ >= objetosVenta)
              .sort((a, b) => b.ingresoNeto - a.ingresoNeto)[0]
          : undefined;
      if (mercadoVenta) {
        vias.push({
          via: "craftear-vender",
          costeUnidad: ajustado.costeUnidad - mercadoVenta.ingresoNeto,
          famaUnidad: ajustado.fameEfectiva,
          ciudad: mercadoVenta.ciudad,
          focoUnidad: perfil.usarFoco ? ajustado.focoReal : 0,
          inversionUnidad: ajustado.costeUnidad,
          volumenDiario: volumenEn(mercadoVenta.ciudad) as number | null,
        });
      } else {
        descartadasSinValidar++;
      }
    }
    for (const v of vias) {
      if (v.famaUnidad <= 0) continue;
      const objetos = Math.ceil(famaObjetivo / v.famaUnidad);
      filas.push({
        id: item.id, nombre: item.nombreEs || item.nombre, tier: item.tier, enchant: item.enchant, ...v,
        plataPorMilFama: (v.costeUnidad / v.famaUnidad) * 1000,
        objetosNecesarios: objetos, costeTotal: objetos * v.costeUnidad,
        focoTotal: objetos * v.focoUnidad, diasFoco: v.focoUnidad > 0 ? (objetos * v.focoUnidad) / 10000 : 0,
        inversionTotal: objetos * v.inversionUnidad,
        volumenDiario: v.volumenDiario,
        diasMercado: v.volumenDiario ? Math.ceil(objetos / v.volumenDiario) : null,
      });
    }
  }
  if (descartadasSinValidar > 0) {
    avisos.push(
      `${descartadasSinValidar} vías fuera por precio sin validar, sin ventas en 7 días o sin volumen para mover tantos objetos en 30 días.`,
    );
  }
  // De mejor a peor: menor coste por fama primero. Negativo = ganas plata.
  filas.sort((a, b) => a.plataPorMilFama - b.plataPorMilFama);
  return NextResponse.json({ ok: true, categoria, bonoDiario, conFocoEstudio, nivelActual, nivelObjetivo, famaObjetivo, avisos, resultados: filas.slice(0, 40) });
}
