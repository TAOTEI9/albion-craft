import { NextResponse } from "next/server";

// Precios reales de Albion Online Data Project (AODP). Albion no tiene API
// oficial de mercado en tiempo real: cada precio se sube cuando un jugador
// con el cliente de AODP abre ese mercado, así que mostramos su antigüedad.
const HOSTS: Record<string, string> = {
  europe: "https://europe.albion-online-data.com",
  americas: "https://west.albion-online-data.com",
  asia: "https://east.albion-online-data.com",
};

const CIUDADES = ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien", "Black Market"];

const OBJETOS: Record<string, string> = {
  T4_METALBAR: "Lingote de acero T4", T5_METALBAR: "Lingote de titanio T5",
  T6_METALBAR: "Lingote de runita T6", T7_METALBAR: "Lingote de meteorito T7", T8_METALBAR: "Lingote de adamantio T8",
  T4_PLANKS: "Tablones de cedro T4", T5_PLANKS: "Tablones de roble T5",
  T6_PLANKS: "Tablones de arce T6", T7_PLANKS: "Tablones de tejo T7", T8_PLANKS: "Tablones de secuoya T8",
  T4_LEATHER: "Cuero curtido T4", T5_LEATHER: "Cuero reforzado T5",
  T6_LEATHER: "Cuero de piel gruesa T6", T7_LEATHER: "Cuero de piel dura T7", T8_LEATHER: "Cuero de piel fortalecida T8",
  T4_CLOTH: "Tela fina T4", T5_CLOTH: "Tela ornamentada T5",
  T6_CLOTH: "Tela opulenta T6", T7_CLOTH: "Tela extravagante T7", T8_CLOTH: "Tela opalescente T8",
  T4_STONEBLOCK: "Bloque de travertino T4", T5_STONEBLOCK: "Bloque de granito T5",
  T6_STONEBLOCK: "Bloque de pizarra T6", T7_STONEBLOCK: "Bloque de basalto T7", T8_STONEBLOCK: "Bloque de mármol T8",
  T4_ORE: "Mineral de hierro T4", T4_WOOD: "Madera de cedro T4", T4_HIDE: "Piel gruesa T4",
  T4_FIBER: "Fibra de lino T4", T4_ROCK: "Travertino T4",
  T4_BAG: "Bolsa T4", T5_BAG: "Bolsa T5", T6_BAG: "Bolsa T6",
  T4_CAPE: "Capa T4", T5_CAPE: "Capa T5", T6_CAPE: "Capa T6",
};

type Precio = {
  item_id: string; city: string;
  sell_price_min: number; sell_price_min_date: string;
  buy_price_max: number; buy_price_max_date: string;
};

export async function GET(req: Request) {
  const servidor = new URL(req.url).searchParams.get("servidor") ?? "europe";
  const host = HOSTS[servidor] ?? HOSTS.europe;
  const ids = Object.keys(OBJETOS).join(",");
  const url = `${host}/api/v2/stats/prices/${ids}.json?locations=${encodeURIComponent(CIUDADES.join(","))}&qualities=1`;
  try {
    const res = await fetch(url, { next: { revalidate: 900 } });
    if (!res.ok) throw new Error(`AODP ${res.status}`);
    const precios = (await res.json()) as Precio[];
    const porObjeto = new Map<string, Precio[]>();
    for (const p of precios) {
      if (!porObjeto.has(p.item_id)) porObjeto.set(p.item_id, []);
      porObjeto.get(p.item_id)!.push(p);
    }
    const filas = [...porObjeto.entries()].map(([id, lista]) => {
      const ventas = lista.filter((p) => p.sell_price_min > 0).sort((a, b) => a.sell_price_min - b.sell_price_min);
      const compras = lista.filter((p) => p.buy_price_max > 0).sort((a, b) => b.buy_price_max - a.buy_price_max);
      const mejorVenta = ventas[0] ?? null;
      const mejorCompra = compras[0] ?? null;
      return {
        id, nombre: OBJETOS[id] ?? id,
        compraBarata: mejorVenta ? { ciudad: mejorVenta.city, precio: mejorVenta.sell_price_min, fecha: mejorVenta.sell_price_min_date } : null,
        ventaCara: mejorCompra ? { ciudad: mejorCompra.city, precio: mejorCompra.buy_price_max, fecha: mejorCompra.buy_price_max_date } : null,
      };
    });
    return NextResponse.json({ servidor, actualizado: new Date().toISOString(), filas });
  } catch (e) {
    return NextResponse.json({ error: `No se pudo leer AODP: ${(e as Error).message}` }, { status: 502 });
  }
}
