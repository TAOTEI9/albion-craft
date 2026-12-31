import { NextResponse } from "next/server";
import { calcularCraft, categoriaDesdeTexto, parsearBonoDiarioHtml, CIUDADES_MERCADO, ITEMS, type PrecioCiudad, type PreciosPorId } from "@/lib/crafting";
import { normalizarPerfil, type Perfil } from "@/lib/profile";
import { famaEntreNiveles } from "@/lib/famaEstudio";

// Estudiar una rama: compara por objeto tres vías (comprar y estudiar,
// craftear y estudiar, craftear y vender) en plata por 1.000 de fama.
// Fama de estudio = fama de crafteo x 2,75 x bono diario x 1,59 con foco
// x 1,5 Premium. La calidad no afecta: se compra la más barata.
export const maxDuration = 60;
const HOSTS: Record<Perfil["servidor"], string> = {
  europe: "https://europe.albion-online-data.com",
  americas: "https://west.albion-online-data.com",
  asia: "https://east.albion-online-data.com",
};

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

  const ids = new Set<string>();
  for (const i of items) { ids.add(i.id); for (const m of i.receta) ids.add(m.id); }
  const precios: PreciosPorId = new Map();
  const lista = [...ids];
  try {
    for (let k = 0; k < lista.length; k += 200) {
      const lote = lista.slice(k, k + 200).join(",");
      const url = `${HOSTS[perfil.servidor]}/api/v2/stats/prices/${lote}.json?locations=${encodeURIComponent(CIUDADES_MERCADO.join(","))}&qualities=1`;
      const res = await fetch(url, { next: { revalidate: 600 }, signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`AODP ${res.status}`);
      type P = { item_id: string; city: string; sell_price_min: number; sell_price_min_date: string; buy_price_max: number; buy_price_max_date: string };
      for (const p of (await res.json()) as P[]) {
        if (!precios.has(p.item_id)) precios.set(p.item_id, []);
        precios.get(p.item_id)!.push({ ciudad: p.city, ventaMin: p.sell_price_min || 0, ventaFecha: p.sell_price_min_date ?? null, compraMax: p.buy_price_max || 0, compraFecha: p.buy_price_max_date ?? null } satisfies PrecioCiudad);
      }
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: `No se pudo leer AODP: ${(e as Error).message}` }, { status: 502 });
  }

  let bonoDiario = 0; const avisos: string[] = [];
  try {
    // 10 min: el cambio de bono (10:00 UTC) se refleja en el siguiente refresco de 15 min.
    const r = await fetch("https://albionfreemarket.com/daily-bonus", { next: { revalidate: 600 }, signal: AbortSignal.timeout(15000) });
    if (r.ok) bonoDiario = parsearBonoDiarioHtml(await r.text(), perfil.servidor).find((b) => b.categoria === categoria)?.valor ?? 0;
  } catch { avisos.push("No se pudo leer el bono diario; se calcula sin él."); }

  const factorEstudio = 2.75 * (1 + bonoDiario / 100) * (conFocoEstudio ? 1.59 : 1) * (perfil.premium ? 1.5 : 1);
  const filas = [];
  for (const item of items) {
    const calc = calcularCraft(item, precios, perfil, { modoVenta: "orden", edadMaxHoras: perfil.edadMaxHoras > 0 ? perfil.edadMaxHoras : null, bonoDiario: bonoDiario ? [{ categoria, valor: bonoDiario }] : [] });
    const compra = (precios.get(item.id) ?? []).filter((p) => p.ventaMin > 0 && p.ciudad !== "Black Market").sort((a, b) => a.ventaMin - b.ventaMin)[0];
    const famaEstudio = item.fame * factorEstudio;
    const vias = [];
    if (compra) vias.push({ via: "comprar-estudiar", costeUnidad: compra.ventaMin, famaUnidad: famaEstudio, ciudad: compra.ciudad, focoUnidad: conFocoEstudio && calc.ok ? calc.resultado.focoReal : 0 });
    if (calc.ok) {
      const r = calc.resultado;
      vias.push({ via: "craftear-estudiar", costeUnidad: r.costeUnidad, famaUnidad: r.fameEfectiva + famaEstudio, ciudad: r.ciudadCrafteo, focoUnidad: (perfil.usarFoco ? r.focoReal : 0) + (conFocoEstudio ? r.focoReal : 0) });
      vias.push({ via: "craftear-vender", costeUnidad: -r.beneficioUnidad, famaUnidad: r.fameEfectiva, ciudad: r.venta.ciudad, focoUnidad: perfil.usarFoco ? r.focoReal : 0 });
    }
    for (const v of vias) {
      if (v.famaUnidad <= 0) continue;
      const objetos = Math.ceil(famaObjetivo / v.famaUnidad);
      filas.push({
        id: item.id, nombre: item.nombreEs || item.nombre, tier: item.tier, enchant: item.enchant, ...v,
        plataPorMilFama: (v.costeUnidad / v.famaUnidad) * 1000,
        objetosNecesarios: objetos, costeTotal: objetos * v.costeUnidad,
        focoTotal: objetos * v.focoUnidad, diasFoco: v.focoUnidad > 0 ? (objetos * v.focoUnidad) / 10000 : 0,
      });
    }
  }
  filas.sort((a, b) => a.plataPorMilFama - b.plataPorMilFama);
  return NextResponse.json({ ok: true, categoria, bonoDiario, conFocoEstudio, nivelActual, nivelObjetivo, famaObjetivo, avisos, resultados: filas.slice(0, 40) });
}
