import { NextResponse } from "next/server";
import { ITEMS } from "@/lib/crafting";

// Ramas y especializaciones para los desplegables de «Mi perfil»: así el
// jugador elige de una lista en vez de teclear nombres (que daba errores).
// El valor de rama es el código de categoría del juego, que el motor ya
// entiende, y el de especialización es la línea del objeto (MAIN_SWORD…),
// que el emparejamiento de FCE reconoce tal cual. En refinado la spec es
// por tier, así que se ofrecen T4–T8.
const NOMBRE_RAMA: Record<string, string> = {
  sword: "Espadas", axe: "Hachas", mace: "Mazas", hammer: "Martillos",
  crossbow: "Ballestas", bow: "Arcos", spear: "Lanzas", dagger: "Dagas",
  quarterstaff: "Bastones de guerra", knuckles: "Guantes de guerra",
  shapeshifterstaff: "Bastones cambiaformas", firestaff: "Bastones de fuego",
  froststaff: "Bastones de escarcha", arcanestaff: "Bastones arcanos",
  holystaff: "Bastones sagrados", naturestaff: "Bastones de naturaleza",
  cursestaff: "Bastones malditos",
  plate_helmet: "Cascos de placas", plate_armor: "Armaduras de placas",
  plate_shoes: "Botas de placas",
  leather_helmet: "Capuchas de cuero", leather_armor: "Chaquetas de cuero",
  leather_shoes: "Zapatos de cuero",
  cloth_helmet: "Capuchas de tela", cloth_armor: "Túnicas de tela",
  cloth_shoes: "Sandalias de tela",
  offhand: "Mano secundaria", cape: "Capas", bag: "Bolsas",
  potion: "Pociones (alquimia)", food: "Comida (cocina)",
  tools: "Herramientas", gatherergear: "Equipo de recolección",
  ore: "Refinado de mineral", wood: "Refinado de madera",
  hide: "Refinado de piel", fiber: "Refinado de fibra",
  rock: "Refinado de piedra",
};
const REFINADO = new Set(["ore", "wood", "hide", "fiber", "rock"]);

// Nombre corto de la línea a partir del objeto T4.0: «Espada ancha del
// iniciado» -> «Espada ancha». Si no hay sufijo de tier, se deja tal cual.
function nombreLinea(nombreEs: string, nombreEn: string): string {
  const n = (nombreEs || nombreEn).replace(/\s+del iniciado$/i, "").trim();
  return n || nombreEn;
}

export async function GET() {
  const porRama = new Map<string, Map<string, string>>();
  for (const i of ITEMS) {
    if (!porRama.has(i.categoria)) porRama.set(i.categoria, new Map());
    const lineas = porRama.get(i.categoria)!;
    if (i.tier === 4 && i.enchant === 0 && !lineas.has(i.linea)) {
      lineas.set(i.linea, nombreLinea(i.nombreEs, i.nombre));
    }
  }
  const ramas = [...porRama.entries()]
    .map(([codigo, lineas]) => ({
      codigo,
      nombre: NOMBRE_RAMA[codigo] ?? codigo,
      especializaciones: REFINADO.has(codigo)
        ? [4, 5, 6, 7, 8].map((t) => ({ valor: `T${t}`, nombre: `Tier ${t}` }))
        : [...lineas.entries()]
            .map(([valor, nombre]) => ({ valor, nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return NextResponse.json({ ok: true, ramas });
}
