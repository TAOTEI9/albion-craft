import { NextResponse } from "next/server";
import { ITEMS } from "@/lib/crafting";

// Ramas y especializaciones para los desplegables de «Mi perfil»: así el
// jugador elige de una lista en vez de teclear nombres (que daba errores).
// El valor de rama es el código de categoría del juego, que el motor ya
// entiende, y el de especialización es la línea del objeto (MAIN_SWORD…),
// que el emparejamiento de FCE reconoce tal cual. En refinado la spec es
// por tier, así que se ofrecen T4–T8.
//
// Cocina y alquimia son especiales: en el Destiny Board la maestría es
// Chef/Alchemist y la especialización es por familia (Pie Chef, Soup
// Chef…, un Brewer por poción), no por objeto concreto: la spec de
// pasteles cubre también el pastel de pescado. Por eso aquí se ofrecen
// las familias con su nombre en español y el valor es la subcategoría
// del juego (pies, soups…), que esSpecPropia reconoce.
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

// Familias de cocina (nodos del Destiny Board) en español.
const FAMILIAS_COMIDA: { valor: string; nombre: string }[] = [
  { valor: "soups", nombre: "Sopas" },
  { valor: "salads", nombre: "Ensaladas" },
  { valor: "pies", nombre: "Pasteles" },
  { valor: "omelettes", nombre: "Tortillas" },
  { valor: "stews", nombre: "Guisos" },
  { valor: "sandwiches", nombre: "Bocadillos" },
  { valor: "roasts", nombre: "Asados" },
  { valor: "ingredientes", nombre: "Ingredientes (pan, manteca)" },
  { valor: "alcohol", nombre: "Alcoholes" },
  { valor: "bait", nombre: "Cebos de pesca" },
];

// Un Brewer por tipo de poción.
const FAMILIAS_POCION: { valor: string; nombre: string }[] = [
  { valor: "heal", nombre: "Pociones de curación" },
  { valor: "energy", nombre: "Pociones de energía" },
  { valor: "poison", nombre: "Pociones de veneno" },
  { valor: "berserk", nombre: "Pociones de berserker" },
  { valor: "lava", nombre: "Pociones de fuego infernal" },
  { valor: "tornado", nombre: "Pociones de tornado" },
  { valor: "gather", nombre: "Pociones de recolección" },
  { valor: "lifeward", nombre: "Pociones Guardavida" },
  { valor: "acid", nombre: "Pociones de ácido" },
  { valor: "cleanse", nombre: "Pociones de limpieza" },
  { valor: "calming", nombre: "Pociones de calma" },
  { valor: "gigantify", nombre: "Pociones de gigantismo" },
  { valor: "slowfield", nombre: "Pociones pegajosas" },
  { valor: "resistance", nombre: "Pociones de resistencia" },
  { valor: "invisibility", nombre: "Pociones de invisibilidad" },
];

// Nombre corto de la línea a partir de su objeto de menor tier:
// «Espada ancha del iniciado» -> «Espada ancha». Si no hay sufijo de
// tier, se deja tal cual. OJO: no todas las líneas empiezan en T4
// (pasteles/sopas en T5, invisibilidad en T8…); quedarse solo con el
// T4.0 dejaba esas especializaciones fuera del desplegable.
function nombreLinea(nombreEs: string, nombreEn: string): string {
  const n = (nombreEs || nombreEn).replace(/\s+del iniciado$/i, "").trim();
  return n || nombreEn;
}

export async function GET() {
  const porRama = new Map<string, Map<string, { tier: number; nombre: string }>>();
  for (const i of ITEMS) {
    if (i.enchant !== 0) continue;
    if (!porRama.has(i.categoria)) porRama.set(i.categoria, new Map());
    const lineas = porRama.get(i.categoria)!;
    const actual = lineas.get(i.linea);
    if (!actual || i.tier < actual.tier) {
      lineas.set(i.linea, { tier: i.tier, nombre: nombreLinea(i.nombreEs, i.nombre) });
    }
  }
  const ramas = [...porRama.entries()]
    .map(([codigo, lineas]) => ({
      codigo,
      nombre: NOMBRE_RAMA[codigo] ?? codigo,
      especializaciones: REFINADO.has(codigo)
        ? [4, 5, 6, 7, 8].map((t) => ({ valor: `T${t}`, nombre: `Tier ${t}` }))
        : codigo === "food"
          ? FAMILIAS_COMIDA
          : codigo === "potion"
            ? FAMILIAS_POCION
            : [...lineas.entries()]
                .map(([valor, v]) => ({ valor, nombre: v.nombre }))
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return NextResponse.json({ ok: true, ramas });
}
