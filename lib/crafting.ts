// Motor de cálculo de crafteo/refinado de Albion Online.
//
// Funciones puras y testeables: reciben el objeto (lib/data/items-*.json),
// precios de mercado ya descargados y el perfil, y devuelven el desglose.
// No hace red ni persiste nada; eso vive en app/api/ranking/route.ts.
//
// OJO: importa los datos de objetos (3,6 MB), así que este módulo es SOLO para
// servidor. Desde el cliente, importar solo tipos (`import type`).

// Datos de objetos comprimidos (gzip en base64, texto) para poder subirlos
// a GitHub con la herramienta de snapshot; se leen del disco en el servidor.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import zonesData from "./data/zones.json";
import type { NivelRama, Perfil } from "./profile";
import { nombreMaterialEs } from "./nombresMaterial";
import { costeAjustesCuota } from "./ajustesCuota";

// ---------------------------------------------------------------------------
// Datos del juego
// ---------------------------------------------------------------------------

export type MaterialReceta = {
  id: string;
  cantidad: number;
  retornable: boolean;
  artefacto?: boolean;
};

export type ItemCraft = {
  id: string; // id estilo AODP: T4_MAIN_SWORD@1, T4_METALBAR_LEVEL1@1
  baseId: string;
  nombre: string;
  nombreEs: string;
  tier: number;
  enchant: number;
  categoria: string; // craftingcategory del juego: sword, plate_armor, ore…
  subcategoria: string;
  linea: string; // MAIN_SWORD, 2H_BOW, METALBAR…
  ciudadBono: string | null;
  refinado: boolean;
  receta: MaterialReceta[];
  cantidadCraft: number; // unidades que produce un crafteo (comida 10, pociones 5…)
  plataReceta: number; // plata que cobra la receta por crafteo, si la hay
  focoBase: number; // foco base POR UNIDAD producida (sin eficiencia), del archivo del juego
  fame: number; // fame de crafteo por unidad, sin premium
  itemValue: number; // por unidad
};

export type ZonaHO = {
  id: string;
  nombre: string;
  bioma: string; // Forest | Highland | Steppe | Mountain | Swamp
  tier: number;
  calidad: number; // Q1..Q6
  territorio: boolean | null;
};

function cargarItems(): ItemCraft[] {
  const b64 = readFileSync(join(process.cwd(), "lib", "data", "items.gz.b64"), "utf-8");
  return (JSON.parse(gunzipSync(Buffer.from(b64, "base64")).toString("utf-8")) as { items: ItemCraft[] }).items;
}
export const ITEMS: ItemCraft[] = cargarItems();
export const ZONAS: ZonaHO[] = (zonesData as { zonas: ZonaHO[] }).zonas;
export const ITEM_POR_ID = new Map(ITEMS.map((i) => [i.id, i]));

export const CIUDADES_MERCADO = [
  "Bridgewatch",
  "Fort Sterling",
  "Lymhurst",
  "Martlock",
  "Thetford",
  "Caerleon",
  "Brecilien",
  "Black Market",
] as const;

// En el Black Market no se puede comprar (solo hay órdenes de compra del NPC).
const CIUDADES_COMPRA = CIUDADES_MERCADO.filter((c) => c !== "Black Market");

// Ciudades sin PvP full loot: las cinco reales y Brecilien. Fuera
// Caerleon (rodeada de zonas rojas), el Black Market y los HO.
export const CIUDADES_SEGURAS = [
  "Bridgewatch",
  "Fort Sterling",
  "Lymhurst",
  "Martlock",
  "Thetford",
  "Brecilien",
] as const;
export const esCiudadSegura = (ciudad: string) =>
  (CIUDADES_SEGURAS as readonly string[]).includes(ciudad);

// ---------------------------------------------------------------------------
// Tipos de entrada/salida
// ---------------------------------------------------------------------------

export type PrecioCiudad = {
  ciudad: string;
  calidad?: number; // 1 Normal … 5 Obra maestra (sin dato = 1)
  ventaMin: number; // sell_price_min de AODP (0 = sin dato)
  ventaFecha: string | null;
  compraMax: number; // buy_price_max de AODP (0 = sin dato)
  compraFecha: string | null;
};

export type PreciosPorId = Map<string, PrecioCiudad[]>;

export type BonoDiario = {
  categoria: string; // código de categoría del juego (sword, fiber…)
  valor: number; // 10 o 20
  nombreOriginal?: string;
};

export type ModoVenta = "orden" | "instantanea";

/** Precio y probabilidad de una calidad dentro de una vía de venta. */
export type CalidadVenta = {
  calidad: number; // 1..5
  nombre: string;
  probabilidad: number; // escenario principal (con/sin foco según perfil)
  probabilidadConFoco: number;
  probabilidadSinFoco: number;
  precio: number; // precio usado (esperado si falta el de esa calidad)
  precioOriginal: number | null; // precio AODP de esa calidad en ese mercado
  fechaPrecio: string | null;
  edadHoras: number | null;
  ingresoNeto: number; // neto si sale esta calidad
  estimado: boolean; // sin precio propio fresco: se usa el de la calidad inferior
  precioAjustado?: boolean; // capado contra el historial de su calidad
  precioMercadoFino?: boolean; // original >1,2× la media local de su calidad
  precioReferenciaHistorica?: number | null;
};

/** Una vía de venta concreta: orden en una ciudad o instantánea en BM. */
export type OpcionVenta = {
  modo: ModoVenta;
  ciudad: string;
  precio: number; // precio usado (puede ir capado, ver precioOriginal)
  precioOriginal?: number; // precio AODP sin capar, si difiere del usado
  precioAjustado?: boolean; // capado por anti-atípicos o contra el historial
  precioMercadoFino?: boolean; // original >1,2× la media local 7d: precio capado a 1,2×
  precioViejo?: boolean; // supera la edad máxima del perfil; solo usable en el reparto manual
  fechaPrecio: string | null;
  edadHoras: number | null;
  impuesto: number; // 0.04 premium / 0.08 sin premium
  setup: number; // 0.025 en orden de venta, 0 en instantánea
  ingresoNeto: number;
  esBlackMarket: boolean;
  // Calidad esperada al craftear (solo equipo con el interruptor activo):
  // `precio` e `ingresoNeto` ya son el valor esperado Σ probabilidad ×
  // precio/neto de cada calidad en este mercado.
  calidadEsperada?: {
    puntos: number; // puntos de calidad del escenario principal
    puntosConFoco: number;
    puntosSinFoco: number;
    ingresoNetoConFoco: number;
    ingresoNetoSinFoco: number;
    precioNormal: number; // precio de calidad Normal en este mercado
    calidades: CalidadVenta[];
  } | null;
};

export type OpcionesCalculo = {
  modoVenta?: ModoVenta;
  bonoDiario?: BonoDiario[];
  /** Descarta precios más viejos que esto. null/0 = sin filtro. Defecto 24. */
  edadMaxHoras?: number | null;
  ahora?: Date;
  /** Fallback manual de HO si el mapa no está en zones.json. */
  hoBioma?: string;
  hoCalidad?: number;
  /** Solo coste de craftear, sin exigir precio de venta (versión base al encantar). */
  soloCoste?: boolean;
  /** Compra, crafteo y venta solo en ciudades seguras: sin Caerleon,
   *  sin Black Market y sin HO (se recalcula en ciudad segura). */
  soloZonaSegura?: boolean;
};

export type MaterialCalculado = {
  id: string;
  nombreEs?: string | null; // solo en materiales de encantar (runas/almas/reliquias)
  cantidadPorUnidad: number;
  retornable: boolean;
  artefacto: boolean;
  precioUnitario: number;
  ciudadCompra: string;
  fechaPrecio: string | null;
  edadHoras: number | null;
  costeBruto: number; // por unidad producida, antes de retorno
  costeNeto: number; // tras retorno del escenario principal (con/sin foco)
  // Precio de compra en cada ciudad con precio registrado (también si
  // supera la edad máxima, marcado precioViejo): el plan lo usa para
  // comparar el ahorro de comprar fuera frente a comprar todo en la
  // ciudad de crafteo, contando el tiempo de viaje. No afecta al ranking.
  preciosPorCiudad: { ciudad: string; precio: number; edadHoras: number | null; precioViejo: boolean }[];
};

export type ResultadoCraft = {
  id: string;
  baseId: string;
  nombre: string;
  nombreEs: string;
  tier: number;
  enchant: number;
  categoria: string;
  subcategoria: string;
  refinado: boolean;
  cantidadCraft: number; // unidades que produce un crafteo (comida 10, pociones 5…)
  ciudadBono: string | null;
  lugarCrafteo: Perfil["lugarCrafteo"];
  ciudadCrafteo: string;
  esEspecialidad: boolean;
  bonus: { base: number; especialidad: number; foco: number; diario: number; total: number };
  retorno: number; // 0..1, escenario principal
  retornoSinFoco: number;
  retornoConFoco: number;
  materiales: MaterialCalculado[];
  costeMateriales: number; // neto, escenario principal, por unidad
  costeMaterialesBruto: number;
  tarifaEstacion: number; // plata por unidad
  plataReceta: number;
  costeUnidad: number;
  venta: OpcionVenta & {
    // La otra vía comparada (ciudad si ganó BM, BM si ganó la ciudad),
    // para mostrar la comparativa en el detalle. null si no había precio.
    alternativa: OpcionVenta | null;
    precioReferenciaHistorica?: number | null; // precio medio real de venta 7d (AODP)
    precioAjustado?: boolean; // true si el precio se capó por estabilidad/anti-troll
    avisoMercadoFino?: boolean; // alguna vía comparada superó 1,2× su media local (aviso en fila)
    precioSinValidar?: boolean; // sin ventas registradas 7d: precio no contrastado
    volumenSinComprobar?: boolean; // historial falló: NO es «sin ventas»
  };
  // Vías de venta dentro de la edad máxima del perfil. Son las únicas
  // que pueden ganar como venta principal/alternativa y alimentar el
  // ranking; un precio viejo no debe desplazar a uno fresco.
  mercadosVenta: OpcionVenta[];
  // Todas las vías con algún precio registrado, también si supera la
  // edad máxima (marcadas precioViejo). Solo las usa el reparto manual
  // del plan, asumiendo el usuario el riesgo; si nunca hubo precio en
  // un mercado, no aparece y la interfaz lo bloquea.
  mercadosVentaReparto: OpcionVenta[];
  beneficioUnidad: number; // escenario principal (con foco si hay foco; si no, sin foco)
  beneficioConFoco: number;
  beneficioSinFoco: number;
  costeUnidadConFoco: number;
  costeUnidadSinFoco: number;
  /** true si el cálculo se hizo solo en ciudades seguras. */
  zonaSegura: boolean;
  roi: number; // beneficio / costeUnidad
  focoBaseUnidad: number;
  fce: number;
  focoReal: number; // foco por unidad tras eficiencia
  plataPorFoco: number | null; // (beneficio con foco − sin foco) / foco real
  fame: number;
  fameEfectiva: number; // con +50% si premium
  volumenDiario: number | null; // ventas/día en la ciudad de venta (AODP)
  unidadesPotenciales: number;
  /** Reparto del potencial: el foco solo limita estas unidades; el
   *  resto se craftea sin foco si sigue siendo rentable. */
  unidadesConFoco: number;
  unidadesSinFoco: number;
  potencialDiario: number;
  /** Ajustes de cuota estimados al vender las unidades potenciales en
   *  la ciudad de venta (orden; instantánea en Black Market = 0). El
   *  coste ya va restado de beneficioUnidad y potencialDiario. */
  ajustesCuotaEst: number;
  costeAjustesCuota: number;
  factorLimitante: "volumen" | "capital" | "foco" | "sin-limite";
  avisos: string[];
};

export type CalculoCraft =
  | { ok: true; resultado: ResultadoCraft }
  | { ok: false; motivo: string };

// ---------------------------------------------------------------------------
// Texto tolerante (sin acentos, ES/EN)
// ---------------------------------------------------------------------------

export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Alias de rama (ES/EN, singular/plural) -> código de categoría del juego.
const ALIAS_CATEGORIA: Record<string, string[]> = {
  sword: ["espada", "espadas", "sword", "swords"],
  axe: ["hacha", "hachas", "axe", "axes"],
  mace: ["maza", "mazas", "mace", "maces"],
  hammer: ["martillo", "martillos", "hammer", "hammers"],
  crossbow: ["ballesta", "ballestas", "crossbow", "crossbows"],
  bow: ["arco", "arcos", "bow", "bows"],
  spear: ["lanza", "lanzas", "spear", "spears"],
  dagger: ["daga", "dagas", "dagger", "daggers"],
  quarterstaff: ["baston de guerra", "bastones de guerra", "quarterstaff", "quarterstaffs", "quarterstaves"],
  knuckles: ["guantes de guerra", "war gloves", "nudillos", "knuckles", "guantes"],
  shapeshifterstaff: ["cambiaformas", "shapeshifter", "shapeshifter staff", "shapeshifter staffs", "baston cambiaformas"],
  firestaff: ["baston de fuego", "fire staff", "fire staffs", "firestaff", "fuego"],
  froststaff: ["baston de escarcha", "frost staff", "frost staffs", "froststaff", "escarcha", "hielo"],
  arcanestaff: ["baston arcano", "arcane staff", "arcane staffs", "arcanestaff", "arcano"],
  holystaff: ["baston sagrado", "holy staff", "holy staffs", "holystaff", "sagrado"],
  naturestaff: ["baston de naturaleza", "nature staff", "nature staffs", "naturestaff", "naturaleza"],
  cursestaff: ["baston maldito", "cursed staff", "cursed staffs", "cursestaff", "maldito"],
  plate_helmet: ["casco de placas", "cascos de placas", "plate helmet", "plate helmets"],
  plate_armor: ["armadura de placas", "pechera de placas", "plate armor", "plate chest", "placas pecho"],
  plate_shoes: ["botas de placas", "plate shoes", "plate boots"],
  leather_helmet: ["capucha de cuero", "casco de cuero", "leather helmet", "leather hood", "leather helmets"],
  leather_armor: ["armadura de cuero", "chaqueta de cuero", "leather armor", "leather jacket", "leather chest"],
  leather_shoes: ["botas de cuero", "zapatos de cuero", "leather shoes", "leather boots"],
  cloth_helmet: ["capucha de tela", "casco de tela", "cloth helmet", "cloth cowl", "cloth helmets"],
  cloth_armor: ["tunica de tela", "armadura de tela", "cloth armor", "cloth robe", "cloth chest"],
  cloth_shoes: ["sandalias de tela", "zapatos de tela", "cloth shoes", "cloth sandals"],
  offhand: ["mano secundaria", "off hand", "offhand", "off hands", "offhands", "secundaria"],
  cape: ["capa", "capas", "cape", "capes"],
  bag: ["bolsa", "bolsas", "bag", "bags", "mochila", "mochilas"],
  potion: ["pocion", "pociones", "potion", "potions", "alquimia"],
  food: ["comida", "food", "cocina", "cooked food", "alimentos"],
  tools: ["herramienta", "herramientas", "tool", "tools", "gathering tools"],
  gatherergear: ["equipo de recoleccion", "gathering gear", "recoleccion", "gatherer"],
  ore: ["mineral", "minerales", "ore", "lingote", "lingotes", "metal bar", "metal bars", "refinado de mineral", "fundicion"],
  wood: ["madera", "wood", "tablon", "tablones", "plank", "planks", "refinado de madera", "aserradero"],
  hide: ["piel", "pieles", "hide", "curtido", "refinado de piel", "teneria"],
  fiber: ["fibra", "fiber", "refinado de fibra"],
  rock: ["piedra", "rock", "bloque", "bloques", "stone block", "stone blocks", "refinado de piedra", "canteria"],
};

// Nombres del bono diario tal como los publica albionfreemarket.com.
const ALIAS_BONO_DIARIO: Record<string, string> = {
  "leather jacket": "leather_armor",
  "leather hood": "leather_helmet",
  "cloth cowl": "cloth_helmet",
  "cloth robe": "cloth_armor",
  "cloth sandals": "cloth_shoes",
  "plate helmet": "plate_helmet",
  "plate armor": "plate_armor",
  "plate chest": "plate_armor",
  "plate boots": "plate_shoes",
  "off hand": "offhand",
  "off hands": "offhand",
  "gathering gear": "gatherergear",
  "war gloves": "knuckles",
  "shapeshifter staff": "shapeshifterstaff",
  "cloth refining": "fiber",
  "fiber refining": "fiber",
  "metal bar refining": "ore",
  "ore refining": "ore",
  "plank refining": "wood",
  "wood refining": "wood",
  "leather refining": "hide",
  "hide refining": "hide",
  "stone block refining": "rock",
  "rock refining": "rock",
  "cooked food": "food",
};

/** Convierte texto libre ("Espadas", "Leather Jacket", "cloth refining") a código de categoría. */
export function categoriaDesdeTexto(texto: string): string | null {
  const t = normalizarTexto(texto ?? "");
  if (!t) return null;
  if (ALIAS_BONO_DIARIO[t]) return ALIAS_BONO_DIARIO[t];
  if (ALIAS_CATEGORIA[t]) return t;
  // Coincidencia por alias contenido, el más largo primero (para que
  // "armadura de cuero" gane a "cuero"/"piel" y "cloth refining" a "cloth").
  const candidatos: { categoria: string; alias: string }[] = [];
  for (const [categoria, alias] of Object.entries(ALIAS_CATEGORIA)) {
    for (const a of alias) candidatos.push({ categoria, alias: a });
  }
  candidatos.sort((a, b) => b.alias.length - a.alias.length);
  const tokens = ` ${t} `;
  for (const { categoria, alias } of candidatos) {
    if (tokens.includes(` ${alias} `)) return categoria;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Hideout (HO) en Outlands
// ---------------------------------------------------------------------------

// Bonus general por nivel de poder del HO (1..9), sin base de ciudad.
const HO_GENERAL = [0, 6, 11, 15, 18, 20, 22, 24, 26];
// Solo especialidades del bioma: bonus por calidad de zona Q1..Q6…
const HO_CALIDAD = [1, 6, 11, 16, 21, 26];
// …más bonus de especialista por nivel de poder (1..9).
const HO_ESPECIALISTA = [0, 3.75, 7.5, 11.25, 15, 18.75, 22.5, 26.25, 30];
// Refinado en HO: bonus fijo (antes de foco y bono diario).
const HO_REFINADO = 15;

export const BIOMA_A_CIUDAD: Record<string, string> = {
  Forest: "Lymhurst",
  Highland: "Martlock",
  Steppe: "Bridgewatch",
  Mountain: "Fort Sterling",
  Swamp: "Thetford",
};

export type ZonaResuelta = {
  zona: ZonaHO | null;
  bioma: string | null;
  calidad: number | null;
  aviso: string | null;
};

/**
 * Resuelve el mapa del HO contra zones.json (nombre tolerante). Si no está,
 * usa el fallback manual hoBioma/hoCalidad de las opciones; si tampoco hay,
 * devuelve aviso y el cálculo sigue solo con el bonus general (sin
 * especialidad), nunca inventando bioma ni calidad.
 */
export function resolverZonaHO(perfil: Perfil, opciones: OpcionesCalculo = {}): ZonaResuelta {
  const buscado = normalizarTexto(perfil.mapaHO ?? "");
  if (buscado) {
    const zona =
      ZONAS.find((z) => normalizarTexto(z.nombre) === buscado) ??
      ZONAS.find((z) => normalizarTexto(z.nombre).includes(buscado) || buscado.includes(normalizarTexto(z.nombre)));
    if (zona) return { zona, bioma: zona.bioma, calidad: zona.calidad, aviso: null };
  }
  const biomaManual = Object.keys(BIOMA_A_CIUDAD).find(
    (b) => normalizarTexto(b) === normalizarTexto(opciones.hoBioma ?? ""),
  );
  if (biomaManual && opciones.hoCalidad && opciones.hoCalidad >= 1 && opciones.hoCalidad <= 6) {
    return {
      zona: null,
      bioma: biomaManual,
      calidad: Math.round(opciones.hoCalidad),
      aviso: "Zona HO no encontrada en zones.json; usando bioma/calidad manuales.",
    };
  }
  return {
    zona: null,
    bioma: null,
    calidad: null,
    aviso: perfil.mapaHO
      ? `Mapa HO «${perfil.mapaHO}» no encontrado en zones.json y sin fallback manual: sin bonus de especialidad HO.`
      : "Sin mapa HO: sin bonus de especialidad HO.",
  };
}

// ---------------------------------------------------------------------------
// Bonus de producción y retorno
// ---------------------------------------------------------------------------

export type BonusProduccion = {
  base: number;
  especialidad: number;
  foco: number;
  diario: number;
  total: number;
  retorno: number;
  ciudadCrafteo: string;
  esEspecialidad: boolean;
};

export function bonusProduccion(
  item: ItemCraft,
  perfil: Perfil,
  conFoco: boolean,
  bonoDiario: BonoDiario[] = [],
  zona: ZonaResuelta = { zona: null, bioma: null, calidad: null, aviso: null },
  soloZonaSegura = false,
): BonusProduccion {
  // Los cebos no traen craftingcategory en el archivo del juego y no hay
  // modificador "bait" en craftingmodifiers: no tienen ciudad de bono
  // (Caerleon da +15 a la comida, pero el cebo no cuenta como food para
  // el bono local) ni bono diario. Solo el +18 base de cualquier ciudad.
  const esCebo = item.subcategoria === "bait" || item.linea === "FISHINGBAIT";
  const diario = esCebo ? 0 : bonoDiario.find((b) => b.categoria === item.categoria)?.valor ?? 0;
  // Sin coste de foco en el archivo (cebos) no hay retorno de foco gratis:
  // se calcula sin foco aunque el perfil lo tenga activado.
  const foco = conFoco && item.focoBase > 0 ? 59 : 0;
  let base = 0;
  let especialidad = 0;
  let ciudadCrafteo = "";
  let esEspecialidad = false;

  if (perfil.lugarCrafteo === "ho") {
    ciudadCrafteo = zona.zona?.nombre ?? (perfil.mapaHO || "HO");
    if (item.refinado) {
      base = HO_REFINADO;
    } else {
      const poder = Math.min(9, Math.max(1, Math.round(perfil.poderHO || 1)));
      base = HO_GENERAL[poder - 1];
      // Especialidad del bioma = las categorías cuya ciudad de bono es la
      // ciudad del bioma (Forest→Lymhurst: espadas, arcos, arcano…).
      const ciudadBioma = zona.bioma ? BIOMA_A_CIUDAD[zona.bioma] : null;
      esEspecialidad = !esCebo && Boolean(ciudadBioma && item.ciudadBono === ciudadBioma);
      if (esEspecialidad && zona.calidad) {
        especialidad = HO_CALIDAD[zona.calidad - 1] + HO_ESPECIALISTA[poder - 1];
      }
    }
  } else {
    base = 18; // bonus de ciudad real
    if (perfil.lugarCrafteo === "ciudad-bono") {
      // Solo zona segura: si la ciudad de bono es Caerleon (comida), se
      // craftea en la ciudad normal segura del perfil sin especialidad,
      // en vez de mandar a zona roja o excluir el objeto.
      const bonoSeguro = item.ciudadBono && (!soloZonaSegura || esCiudadSegura(item.ciudadBono));
      ciudadCrafteo = esCebo || !bonoSeguro ? perfil.ciudadNormal : item.ciudadBono!;
      esEspecialidad = !esCebo && Boolean(bonoSeguro);
    } else {
      ciudadCrafteo = soloZonaSegura && !esCiudadSegura(perfil.ciudadNormal)
        ? "Lymhurst"
        : perfil.ciudadNormal;
      esEspecialidad =
        !esCebo &&
        Boolean(item.ciudadBono) &&
        normalizarTexto(perfil.ciudadNormal) === normalizarTexto(item.ciudadBono ?? "");
    }
    if (esEspecialidad) especialidad = item.refinado ? 40 : 15;
  }

  const total = base + especialidad + foco + diario;
  return {
    base,
    especialidad,
    foco,
    diario,
    total,
    retorno: total / (100 + total),
    ciudadCrafteo,
    esEspecialidad,
  };
}

// ---------------------------------------------------------------------------
// Focus Cost Efficiency (FCE)
// ---------------------------------------------------------------------------

export type FceCalculado = {
  fce: number;
  maestria: number; // puntos por maestría de la rama
  specPropia: number; // puntos por especialización del propio objeto
  hermanas: number; // puntos por especializaciones hermanas de la rama
};

function tokensDe(texto: string): string[] {
  return normalizarTexto(texto).split(" ").filter(Boolean);
}

// Familias de cocina/alquimia: en el Destiny Board la spec es por familia
// (Pie Chef cubre pastel normal y de pescado), y el desplegable guarda la
// subcategoría del juego (pies, soups…). También se acepta el nombre en
// español por si viene escrito a mano.
const FAMILIAS_SPEC: Record<string, string[]> = {
  soups: ["soups"], sopas: ["soups"], sopa: ["soups"],
  salads: ["salads"], ensaladas: ["salads"], ensalada: ["salads"],
  pies: ["pies"], pasteles: ["pies"], pastel: ["pies"],
  omelettes: ["omelettes"], tortillas: ["omelettes"], tortilla: ["omelettes"],
  stews: ["stews"], guisos: ["stews"], guiso: ["stews"],
  sandwiches: ["sandwiches"], bocadillos: ["sandwiches"], bocadillo: ["sandwiches"],
  roasts: ["roasts"], asados: ["roasts"], asado: ["roasts"],
  ingredientes: ["bread", "butter", "other"],
  alcohol: ["alcohol"], alcoholes: ["alcohol"],
  bait: ["bait"], cebos: ["bait"], cebo: ["bait"],
  heal: ["heal"], energy: ["energy"], poison: ["poison"], berserk: ["berserk"],
  lava: ["lava"], tornado: ["tornado"], gather: ["gather"], lifeward: ["lifeward"],
  acid: ["acid"], cleanse: ["cleanse"], calming: ["calming"],
  gigantify: ["gigantify"], slowfield: ["slowfield"], resistance: ["resistance"],
  invisibility: ["invisibility"],
};

// ¿La especialización escrita por el jugador apunta a este objeto concreto?
function esSpecPropia(item: ItemCraft, especializacion: string): boolean {
  const spec = normalizarTexto(especializacion);
  if (!spec) return false;
  if ((item.categoria === "food" || item.categoria === "potion") && FAMILIAS_SPEC[spec]) {
    return FAMILIAS_SPEC[spec].includes(item.subcategoria);
  }
  if (item.refinado) {
    // La spec de refinado es por tier: "T6", "lingotes t6", nombre del material…
    const tierEnTexto = spec.match(/\bt\s?([4-8])\b/)?.[1];
    if (tierEnTexto) return Number(tierEnTexto) === item.tier;
  }
  const identificadores = [
    item.nombre,
    item.nombreEs,
    item.linea.replace(/_/g, " "),
    item.subcategoria.replace(/_/g, " "),
    item.baseId.replace(/^T\d_/, "").replace(/_/g, " "),
  ].map(normalizarTexto);
  if (identificadores.some((id) => id === spec || id.includes(spec))) return true;
  // Todos los tokens de la spec aparecen en algún identificador
  // ("espada ancha" ⊂ "espada ancha del iniciado").
  const tokensSpec = tokensDe(spec).filter((t) => t.length > 2);
  return (
    tokensSpec.length > 0 &&
    identificadores.some((id) => {
      const tokensId = new Set(tokensDe(id));
      return tokensSpec.every((t) => tokensId.has(t));
    })
  );
}

/**
 * Desbloqueo por maestría de rama (Destiny Board): T4 al nivel 1, T5 al
 * 10, T6 al 30, T7 al 60 y T8 al 100. T1-T3 no piden maestría (comida y
 * pociones bajas van con Sous Chef / nodos iniciales). La especialización
 * no desbloquea tiers, pero si el jugador rellenó la spec propia de ese
 * objeto y no la maestría, se acepta como señal de que lo tiene abierto
 * (en refinado, la spec es por tier: tenerla implica ese tier abierto).
 */
export const REQUISITO_MAESTRIA_TIER: Record<number, number> = {
  4: 1, 5: 10, 6: 30, 7: 60, 8: 100,
};

export function itemDesbloqueado(item: ItemCraft, niveles: NivelRama[]): boolean {
  const requisito = REQUISITO_MAESTRIA_TIER[item.tier] ?? 0;
  if (requisito <= 0) return true;
  let maestria = 0;
  let specPropia = 0;
  for (const nivel of niveles ?? []) {
    if (categoriaDesdeTexto(nivel.rama) === item.categoria) {
      maestria = Math.max(maestria, nivel.maestria || 0);
    }
    if (nivel.especializacion && nivel.nivelSpec && esSpecPropia(item, nivel.especializacion)) {
      specPropia = Math.max(specPropia, nivel.nivelSpec);
      // Refinado: la spec guardada es el tier («T6»); tenerla con nivel
      // significa que ese tier de refinado está desbloqueado.
      if (item.refinado) return true;
    }
  }
  return maestria >= requisito || specPropia >= requisito;
}

/**
 * FCE del objeto según los niveles del perfil:
 * maestría +30/nivel, spec propia +280/nivel (capas 370, bolsas 340),
 * specs hermanas de la misma rama +30/nivel aprox.
 * El emparejamiento rama/objeto es tolerante (sin acentos, parcial, ES/EN).
 */
export function fceParaItem(item: ItemCraft, niveles: NivelRama[]): FceCalculado {
  const factorSpec = item.categoria === "cape" ? 370 : item.categoria === "bag" ? 340 : 280;
  let maestria = 0;
  let specPropia = 0;
  let hermanas = 0;
  for (const nivel of niveles ?? []) {
    const ramaCoincide = categoriaDesdeTexto(nivel.rama) === item.categoria;
    if (ramaCoincide) maestria = Math.max(maestria, 30 * (nivel.maestria || 0));
    if (!nivel.especializacion || !nivel.nivelSpec) continue;
    if (esSpecPropia(item, nivel.especializacion)) {
      specPropia = Math.max(specPropia, factorSpec * nivel.nivelSpec);
    } else if (ramaCoincide) {
      hermanas += 30 * nivel.nivelSpec;
    }
  }
  return { fce: maestria + specPropia + hermanas, maestria, specPropia, hermanas };
}

/**
 * Foco real por unidad: base × 0,5^(FCE/10000).
 * OJO: en el archivo del juego, focoBase es POR UNIDAD producida, no por
 * crafteo: un crafteo de 10 pociones Tornado T4 cuesta 56×10=560 de foco
 * base, y uno de 5 Major Healing .1 cuesta 968×5=4.840 (la UI del juego
 * cobra ~3.461 con especialización, verificado en guías actuales).
 * Dividir entre cantidadCraft infravaloraba el foco de comida/pociones
 * por el tamaño del lote (×5–×10).
 */
export function focoRealUnidad(item: ItemCraft, fce: number): number {
  return item.focoBase * 0.5 ** (fce / 10000);
}

// ---------------------------------------------------------------------------
// Calidad esperada al craftear
// ---------------------------------------------------------------------------
//
// Mecánica (guía actual de albionfreemarket.com, sept. 2026, y nodos de la
// wiki): una tirada base da Normal 68,9% · Bueno 25% · Sobresaliente 5% ·
// Excelente 1% · Obra maestra 0,1%. Los puntos de calidad añaden tiradas
// extra y el objeto se queda con el mejor resultado: cada 100 puntos, una
// tirada garantizada más, y el resto es la probabilidad de otra.
// Puntos: maestría +0,75/nivel; especialización propia +0,75 compartidos
// +6 específicos por nivel; especializaciones hermanas +0,75/nivel aprox.
// (las de artefacto dan +0,38 compartidos: se aproxima a 0,75 porque el
// perfil no distingue qué hermanas son de artefacto); craftear con foco
// +50. La ciudad/HO y el bono diario NO dan puntos de calidad: solo
// retorno. La comida de calidad de crafteo tampoco entra (el perfil no
// la recoge). Es una estimación: el resultado de cada crafteo es azar.

export const NOMBRES_CALIDAD = ["Normal", "Bueno", "Sobresaliente", "Excelente", "Obra maestra"];

/** ¿El objeto sale con calidad al craftearlo? Equipo sí; refinados,
 *  comida y pociones no tienen calidades. */
export function itemTieneCalidad(item: ItemCraft): boolean {
  return !item.refinado && item.categoria !== "food" && item.categoria !== "potion";
}

export type PuntosCalidad = {
  total: number;
  maestria: number;
  especializacion: number;
  hermanas: number;
  foco: number;
};

export function puntosCalidad(item: ItemCraft, niveles: NivelRama[], conFoco: boolean): PuntosCalidad {
  let maestria = 0;
  let especializacion = 0;
  let hermanas = 0;
  for (const nivel of niveles ?? []) {
    const ramaCoincide = categoriaDesdeTexto(nivel.rama) === item.categoria;
    if (ramaCoincide) maestria = Math.max(maestria, 0.75 * (nivel.maestria || 0));
    if (!nivel.especializacion || !nivel.nivelSpec) continue;
    if (esSpecPropia(item, nivel.especializacion)) {
      especializacion = Math.max(especializacion, 6.75 * nivel.nivelSpec);
    } else if (ramaCoincide) {
      hermanas += 0.75 * nivel.nivelSpec;
    }
  }
  const foco = conFoco && item.focoBase > 0 ? 50 : 0;
  return { total: maestria + especializacion + hermanas + foco, maestria, especializacion, hermanas, foco };
}

/** Probabilidad de cada calidad (1..5) con esos puntos: mejor de
 *  1 + floor(puntos/100) tiradas, más otra con probabilidad resto/100. */
export function probabilidadesCalidad(puntos: number): number[] {
  const base = [0.689, 0.25, 0.05, 0.01, 0.001];
  const acumulada: number[] = [];
  base.reduce((sum, p, i) => (acumulada[i] = sum + p), 0);
  const tiradas = 1 + Math.floor(Math.max(0, puntos) / 100);
  const resto = (Math.max(0, puntos) % 100) / 100;
  const cdf: number[] = [];
  for (let k = 0; k < 5; k++) {
    cdf[k] = (1 - resto) * acumulada[k] ** tiradas + resto * acumulada[k] ** (tiradas + 1);
  }
  return cdf.map((v, k) => Math.max(0, v - (k > 0 ? cdf[k - 1] : 0)));
}

// ---------------------------------------------------------------------------
// Precios
// ---------------------------------------------------------------------------

export function edadHoras(fecha: string | null, ahora: Date): number | null {
  if (!fecha || fecha.startsWith("0001")) return null;
  const iso = /Z$|[+-]\d\d:?\d\d$/.test(fecha) ? fecha : `${fecha}Z`; // AODP da UTC sin zona
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (ahora.getTime() - t) / 3_600_000);
}

type Candidato = {
  ciudad: string;
  precio: number; // precio usado (capado si era atípico de venta)
  precioOriginal: number; // precio AODP tal cual
  capado: boolean;
  fecha: string | null;
  edad: number | null;
};

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[mitad] : (ordenados[mitad - 1] + ordenados[mitad]) / 2;
}

/**
 * Elige el mejor precio entre ciudades descartando precios viejos y
 * atípicos extremos (órdenes troll de 1 plata o de 999M): con ≥3 ciudades,
 * en compra fuera lo que esté por debajo del 20% de la mediana. En venta
 * NO se excluye la ciudad cara: se capa su precio al triple de la mediana
 * y se marca capado. Excluirla castigaba precios altos legítimos de
 * mercados con demanda real (guiso de cabra T4 en Lymhurst a 2.499, con
 * 1.150 ventas/día, quedaba fuera por superar 3× la mediana de 786 y la
 * app vendía en Caerleon a 1.499 con 33 ventas/día). El cap provisional
 * lo revisa después ajustarVentaAHistorico contra el precio medio real
 * de ese mercado: si el precio original es estable lo restaura, y si
 * supera 1,2× la media local (orden troll o mercado fino) lo capa a
 * ese 1,2×.
 */
function candidatosPrecio(
  precios: PrecioCiudad[] | undefined,
  tipo: "compra" | "ventaOrden" | "ventaInstantanea",
  edadMaxHoras: number | null,
  ahora: Date,
  calidad = 1,
  soloZonaSegura = false,
): Candidato[] {
  if (!precios) return [];
  const candidatos: Candidato[] = [];
  for (const p of precios) {
    if ((p.calidad ?? 1) !== calidad) continue;
    if (tipo === "compra" && !(CIUDADES_COMPRA as readonly string[]).includes(p.ciudad)) continue;
    // El Black Market no tiene órdenes de venta (solo compra el NPC):
    // fuera de la vía «orden» y único mercado de la vía «instantánea».
    if (tipo === "ventaOrden" && p.ciudad === "Black Market") continue;
    if (tipo === "ventaInstantanea" && p.ciudad !== "Black Market") continue;
    if (soloZonaSegura && !esCiudadSegura(p.ciudad)) continue;
    const precio = tipo === "ventaInstantanea" ? p.compraMax : p.ventaMin;
    const fecha = tipo === "ventaInstantanea" ? p.compraFecha : p.ventaFecha;
    if (!precio || precio <= 0) continue;
    const edad = edadHoras(fecha, ahora);
    if (edadMaxHoras != null && edadMaxHoras > 0 && (edad == null || edad > edadMaxHoras)) continue;
    candidatos.push({ ciudad: p.ciudad, precio, precioOriginal: precio, capado: false, fecha, edad });
  }
  if (candidatos.length >= 3) {
    const med = mediana(candidatos.map((c) => c.precio));
    if (tipo === "compra") {
      const filtrados = candidatos.filter((c) => c.precio >= 0.2 * med);
      return filtrados.length ? filtrados : candidatos;
    }
    // Venta: capar al triple de la mediana en vez de excluir la ciudad.
    const tope = 3 * med;
    return candidatos.map((c) =>
      c.precio > tope ? { ...c, precio: tope, capado: true } : c,
    );
  }
  return candidatos;
}

function mejorPrecio(
  precios: PrecioCiudad[] | undefined,
  tipo: "compra" | "ventaOrden" | "ventaInstantanea",
  edadMaxHoras: number | null,
  ahora: Date,
  calidad = 1,
  soloZonaSegura = false,
): Candidato | null {
  const filtrados = candidatosPrecio(precios, tipo, edadMaxHoras, ahora, calidad, soloZonaSegura);
  if (filtrados.length === 0) return null;
  if (tipo !== "compra") {
    return filtrados.reduce((a, b) => (b.precio > a.precio ? b : a));
  }
  // Materiales: el precio «del momento» no existe en AODP (depende de que
  // un jugador abra ese mercado con el cliente), así que se prefiere el
  // precio fresco aunque sea algo más caro: primero ≤6 h, luego ≤12 h, y
  // solo si no hay alternativa fresca se usa uno viejo (la interfaz avisa
  // si el usado pasa de 6 h). Caso real: pluma de águila en Martlock a
  // 12.987 de hace 21 h ya no existía en el juego (14.993 reales).
  // Tope de sobreprecio del 50% para no pagar el doble por frescura.
  const masBarato = (cs: Candidato[]) => cs.reduce((a, b) => (b.precio < a.precio ? b : a));
  const barato = masBarato(filtrados);
  for (const limiteHoras of [6, 12]) {
    const frescos = filtrados.filter((c) => c.edad !== null && c.edad <= limiteHoras);
    if (frescos.length === 0) continue;
    const fresco = masBarato(frescos);
    if (fresco.precio <= barato.precio * 1.5) return fresco;
  }
  return barato;
}

// ---------------------------------------------------------------------------
// Cálculo completo de un objeto
// ---------------------------------------------------------------------------

export function calcularCraft(
  item: ItemCraft,
  precios: PreciosPorId,
  perfil: Perfil,
  opciones: OpcionesCalculo = {},
): CalculoCraft {
  const modoVenta = opciones.modoVenta ?? "orden";
  const edadMax = opciones.edadMaxHoras === undefined ? 24 : opciones.edadMaxHoras;
  const ahora = opciones.ahora ?? new Date();
  const bonoDiario = opciones.bonoDiario ?? [];
  const soloZonaSegura = opciones.soloZonaSegura === true;
  const avisos: string[] = [];
  // Solo zona segura: nada de HO ni de ciudad normal en Caerleon; se
  // recalcula en ciudad segura (con bono si la suya es segura).
  const perfilCalculo: Perfil = soloZonaSegura
    ? {
        ...perfil,
        lugarCrafteo: perfil.lugarCrafteo === "ho" ? "ciudad-bono" : perfil.lugarCrafteo,
        ciudadNormal: esCiudadSegura(perfil.ciudadNormal) ? perfil.ciudadNormal : "Lymhurst",
      }
    : perfil;
  // Sin foco disponible el escenario principal es sin foco: el foco solo
  // limita la parte crafteada con foco, no todo el plan. Si sin foco
  // sigue habiendo ganancia, se recomienda hasta capital/volumen.
  const usarFocoPrincipal = perfil.usarFoco && perfil.focoDisponible > 0;

  const zona = perfilCalculo.lugarCrafteo === "ho" ? resolverZonaHO(perfilCalculo, opciones) : null;
  if (zona?.aviso) avisos.push(zona.aviso);
  const zonaVacia: ZonaResuelta = { zona: null, bioma: null, calidad: null, aviso: null };
  const bonusCon = bonusProduccion(item, perfilCalculo, true, bonoDiario, zona ?? zonaVacia, soloZonaSegura);
  const bonusSin = bonusProduccion(item, perfilCalculo, false, bonoDiario, zona ?? zonaVacia, soloZonaSegura);
  const principal = usarFocoPrincipal ? bonusCon : bonusSin;

  // Materiales al precio más barato entre ciudades (con antigüedad).
  const materiales: MaterialCalculado[] = [];
  for (const material of item.receta) {
    const mejor = mejorPrecio(precios.get(material.id), "compra", edadMax, ahora, 1, soloZonaSegura);
    if (!mejor) {
      return { ok: false, motivo: `sin precio de compra para ${material.id}` };
    }
    const cantidadPorUnidad = material.cantidad / Math.max(1, item.cantidadCraft);
    const costeBruto = mejor.precio * cantidadPorUnidad;
    materiales.push({
      id: material.id,
      nombreEs: nombreMaterialEs(material.id, ITEM_POR_ID.get(material.id)?.nombreEs),
      cantidadPorUnidad,
      retornable: material.retornable,
      artefacto: Boolean(material.artefacto),
      precioUnitario: mejor.precio,
      ciudadCompra: mejor.ciudad,
      fechaPrecio: mejor.fecha,
      edadHoras: mejor.edad,
      costeBruto,
      costeNeto: material.retornable ? costeBruto * (1 - principal.retorno) : costeBruto,
      preciosPorCiudad: candidatosPrecio(precios.get(material.id), "compra", null, ahora, 1, soloZonaSegura).map((c) => ({
        ciudad: c.ciudad,
        precio: c.precio,
        edadHoras: c.edad,
        precioViejo: edadMax != null && edadMax > 0 && (c.edad == null || c.edad > edadMax),
      })),
    });
  }

  // Venta: se comparan las dos vías reales y gana la de mayor ingreso
  // neto — orden de venta en la mejor ciudad (impuesto + 2,5% de orden)
  // frente a venta instantánea en el Black Market (solo impuesto, a la
  // orden de compra más alta del NPC; ahí no hay órdenes de venta, por
  // eso antes quedaba fuera en modo orden). Con modoVenta «instantanea»
  // explícito solo se mira el Black Market.
  //
  // Con calidad esperada (equipo e interruptor activo), cada vía se
  // valora por el precio esperado en ese mercado: Σ probabilidad de
  // cada calidad × su precio ahí. La distribución depende de los
  // puntos de calidad, que suben con foco (+50), así que el ingreso
  // esperado con foco y sin foco se calculan por separado. Sin precio
  // fresco de una calidad se usa el de la inferior (una pieza mejor
  // siempre se puede vender al precio de la peor), nunca se inventa.
  const impuesto = perfilCalculo.premium ? 0.04 : 0.08;
  const conCalidad = perfilCalculo.calidadEsperada && itemTieneCalidad(item);
  const puntosCon = puntosCalidad(item, perfilCalculo.niveles, true);
  const puntosSin = puntosCalidad(item, perfilCalculo.niveles, false);
  const probsCon = probabilidadesCalidad(puntosCon.total);
  const probsSin = probabilidadesCalidad(puntosSin.total);
  const probsPrincipal = usarFocoPrincipal ? probsCon : probsSin;
  const factorNeto = (modo: ModoVenta) => 1 - impuesto - (modo === "orden" ? 0.025 : 0);
  const opcionDe = (c: Candidato | null, modo: ModoVenta): OpcionVenta | null =>
    c
      ? {
          modo,
          ciudad: c.ciudad,
          precio: c.precio,
          precioOriginal: c.capado ? c.precioOriginal : undefined,
          precioAjustado: c.capado || undefined,
          fechaPrecio: c.fecha,
          edadHoras: c.edad,
          impuesto,
          setup: modo === "orden" ? 0.025 : 0,
          ingresoNeto: c.precio * factorNeto(modo),
          esBlackMarket: c.ciudad === "Black Market",
          calidadEsperada: null,
        }
      : null;
  const opcionEsperada = (
    ciudad: string,
    modo: ModoVenta,
    edadLimite: number | null,
  ): OpcionVenta | null => {
    let precioPrevio = 0;
    const calidades: CalidadVenta[] = [1, 2, 3, 4, 5].map((q) => {
      // Candidato ya filtrado por antigüedad y con el cap anti-atípicos
      // (3× mediana entre ciudades de esa calidad) aplicado.
      const cand = candidatosPrecio(
        precios.get(item.id),
        modo === "orden" ? "ventaOrden" : "ventaInstantanea",
        edadLimite,
        ahora,
        q,
        soloZonaSegura,
      ).find((c) => c.ciudad === ciudad);
      const precioBruto = cand?.precioOriginal ?? 0;
      const fresco = cand !== undefined;
      const precio = fresco ? Math.max(cand.precio, precioPrevio) : precioPrevio;
      precioPrevio = precio;
      return {
        calidad: q,
        nombre: NOMBRES_CALIDAD[q - 1],
        probabilidad: probsPrincipal[q - 1],
        probabilidadConFoco: probsCon[q - 1],
        probabilidadSinFoco: probsSin[q - 1],
        precio,
        precioOriginal: fresco ? precioBruto : null,
        fechaPrecio: fresco ? cand.fecha : null,
        edadHoras: fresco ? cand.edad : null,
        ingresoNeto: precio * factorNeto(modo),
        estimado: !fresco || precio !== precioBruto,
        precioAjustado: cand?.capado || undefined,
      };
    });
    if (calidades[0].precioOriginal == null) return null; // sin Normal fresco no hay vía
    const esperado = (probs: number[]) =>
      calidades.reduce((sum, c, i) => sum + probs[i] * c.precio, 0);
    const precioEsperado = esperado(probsPrincipal);
    const algunaCapada = calidades.some((c) => c.precioAjustado);
    return {
      modo,
      ciudad,
      precio: precioEsperado,
      precioOriginal: algunaCapada
        ? calidades.reduce(
            (sum, c, i) => sum + probsPrincipal[i] * (c.precioOriginal ?? c.precio),
            0,
          )
        : undefined,
      precioAjustado: algunaCapada || undefined,
      fechaPrecio: calidades[0].fechaPrecio,
      edadHoras: calidades[0].edadHoras,
      impuesto,
      setup: modo === "orden" ? 0.025 : 0,
      ingresoNeto: precioEsperado * factorNeto(modo),
      esBlackMarket: ciudad === "Black Market",
      calidadEsperada: {
        puntos: usarFocoPrincipal ? puntosCon.total : puntosSin.total,
        puntosConFoco: puntosCon.total,
        puntosSinFoco: puntosSin.total,
        ingresoNetoConFoco: esperado(probsCon) * factorNeto(modo),
        ingresoNetoSinFoco: esperado(probsSin) * factorNeto(modo),
        precioNormal: calidades[0].precio,
        calidades,
      },
    };
  };
  // Se guardan todas las ciudades con precio además del Black Market:
  // tras contrastar con el historial, la ganadora puede quedar capada
  // por debajo de otra y hay que poder cambiar a ella, y el plan de
  // crafteo necesita cada mercado para repartir la venta entre ellos.
  const generarOpcionesVenta = (
    edadLimite: number | null,
    incluirCiudades: boolean,
  ): OpcionVenta[] => {
    let opcionesCiudad: OpcionVenta[] = [];
    let opcionBM: OpcionVenta | null;
    if (conCalidad) {
      // Ciudades con precio en calidad Normal (el anti-atípicos capa,
      // no excluye); entre ellas gana el mayor precio esperado.
      const ciudades = !incluirCiudades
        ? []
        : candidatosPrecio(precios.get(item.id), "ventaOrden", edadLimite, ahora, 1, soloZonaSegura).map((c) => c.ciudad);
      opcionesCiudad = ciudades
        .map((ciudad) => opcionEsperada(ciudad, "orden", edadLimite))
        .filter((o): o is OpcionVenta => o !== null)
        .sort((a, b) => b.ingresoNeto - a.ingresoNeto);
      opcionBM =
        candidatosPrecio(precios.get(item.id), "ventaInstantanea", edadLimite, ahora, 1, soloZonaSegura).length > 0
          ? opcionEsperada("Black Market", "instantanea", edadLimite)
          : null;
    } else {
      opcionesCiudad = !incluirCiudades
        ? []
        : candidatosPrecio(precios.get(item.id), "ventaOrden", edadLimite, ahora, 1, soloZonaSegura)
            .sort((a, b) => b.precio - a.precio)
            .map((c) => opcionDe(c, "orden"))
            .filter((o): o is OpcionVenta => o !== null);
      opcionBM = opcionDe(
        mejorPrecio(precios.get(item.id), "ventaInstantanea", edadLimite, ahora, 1, soloZonaSegura),
        "instantanea",
      );
    }
    return [...opcionesCiudad, opcionBM]
      .filter((o): o is OpcionVenta => o !== null)
      .sort((a, b) => b.ingresoNeto - a.ingresoNeto);
  };
  const opcionesVenta = generarOpcionesVenta(edadMax, modoVenta !== "instantanea");
  // Reparto manual: todos los mercados con algún precio registrado,
  // aunque supere la edad máxima del perfil. Esas opciones van marcadas
  // precioViejo y NO entran en opcionesVenta, así que no pueden ganar
  // como venta principal ni alterar el ranking. Si un mercado ya tiene
  // opción fresca se reutiliza esa misma; solo se añaden los viejos que
  // faltaban. Sin precio nunca registrado, el mercado no aparece.
  const esPrecioViejoVenta = (o: OpcionVenta) =>
    edadMax != null && edadMax > 0 &&
    (o.edadHoras === null || o.edadHoras > edadMax ||
      (o.calidadEsperada?.calidades.some(
        (c) => c.precioOriginal !== null && (c.edadHoras === null || c.edadHoras > edadMax),
      ) ?? false));
  const opcionesRepartoPorCiudad = new Map(opcionesVenta.map((o) => [o.ciudad, o]));
  for (const opcion of generarOpcionesVenta(null, true)) {
    if (!opcionesRepartoPorCiudad.has(opcion.ciudad)) {
      opcionesRepartoPorCiudad.set(opcion.ciudad, {
        ...opcion,
        precioViejo: esPrecioViejoVenta(opcion) || undefined,
      });
    }
  }
  const opcionesVentaReparto = [...opcionesRepartoPorCiudad.values()]
    .sort((a, b) => b.ingresoNeto - a.ingresoNeto);
  if (opcionesVenta.length === 0 && !opciones.soloCoste) {
    return { ok: false, motivo: `sin precio de venta (${modoVenta}) para ${item.id}` };
  }
  opcionesVenta.sort((a, b) => b.ingresoNeto - a.ingresoNeto);
  // soloCoste sin venta: vía ficticia a 0, solo se usa el coste.
  const venta: OpcionVenta = opcionesVenta[0] ?? {
    modo: modoVenta, ciudad: principal.ciudadCrafteo, precio: 0, fechaPrecio: null,
    edadHoras: null, impuesto: 0, setup: 0, ingresoNeto: 0, esBlackMarket: false,
  };
  const alternativa = opcionesVenta[1] ?? null;
  // Sin especialidad de ciudad (cebos y similares) el retorno es el
  // mismo en cualquier ciudad real: no mandes a la ciudad normal del
  // perfil por defecto, que añade un viaje arbitrario. Craftea donde
  // ya estás: si compras algún material en la ciudad de venta, ahí
  // (comprar + craftear + vender en la misma parada); si no, en la
  // ciudad de la compra principal. En HO no se toca: ahí el retorno
  // sí depende del hideout elegido.
  let ciudadCrafteo = principal.ciudadCrafteo;
  if (perfilCalculo.lugarCrafteo !== "ho" && !item.ciudadBono && materiales.length > 0) {
    const compraPorCiudad = new Map<string, number>();
    for (const m of materiales) {
      compraPorCiudad.set(m.ciudadCompra, (compraPorCiudad.get(m.ciudadCompra) ?? 0) + m.costeBruto);
    }
    const ciudadVenta = venta.esBlackMarket ? null : venta.ciudad;
    ciudadCrafteo =
      ciudadVenta && compraPorCiudad.has(ciudadVenta)
        ? ciudadVenta
        : [...compraPorCiudad.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  const ingresoNeto = venta.ingresoNeto;
  // El foco también sube la calidad: el ingreso esperado de cada
  // escenario es el de su mejor vía con su distribución.
  const ingresoConFoco = conCalidad && opcionesVenta.length > 0
    ? Math.max(...opcionesVenta.map((o) => o.calidadEsperada!.ingresoNetoConFoco))
    : ingresoNeto;
  const ingresoSinFoco = conCalidad && opcionesVenta.length > 0
    ? Math.max(...opcionesVenta.map((o) => o.calidadEsperada!.ingresoNetoSinFoco))
    : ingresoNeto;
  if (conCalidad && venta.calidadEsperada?.calidades.some((c) => c.estimado && c.calidad > 1)) {
    avisos.push(
      "Calidad esperada: alguna calidad sin precio fresco, valorada como la inferior.",
    );
  }
  if (venta.esBlackMarket) {
    avisos.push(
      "Black Market: transporte a Caerleon por zonas rojas (full loot).",
    );
  }

  const tarifa = perfilCalculo.lugarCrafteo === "ho" ? perfilCalculo.tarifaHO : perfilCalculo.tarifaEstacion;
  const tarifaEstacion = item.itemValue * 0.1125 * (tarifa / 100);
  const plataReceta = item.plataReceta / Math.max(1, item.cantidadCraft);

  const escenario = (retorno: number, ingreso: number) => {
    const costeMateriales = materiales.reduce(
      (s, m) => s + (m.retornable ? m.costeBruto * (1 - retorno) : m.costeBruto),
      0,
    );
    const costeUnidad = costeMateriales + tarifaEstacion + plataReceta;
    return { costeMateriales, costeUnidad, beneficio: ingreso - costeUnidad };
  };
  const conFoco = escenario(bonusCon.retorno, ingresoConFoco);
  const sinFoco = escenario(bonusSin.retorno, ingresoSinFoco);
  const escPrincipal = usarFocoPrincipal ? conFoco : sinFoco;

  const { fce } = fceParaItem(item, perfilCalculo.niveles);
  const focoReal = focoRealUnidad(item, fce);

  const resultado: ResultadoCraft = {
    id: item.id,
    baseId: item.baseId,
    nombre: item.nombre,
    nombreEs: item.nombreEs,
    tier: item.tier,
    enchant: item.enchant,
    categoria: item.categoria,
    subcategoria: item.subcategoria,
    refinado: item.refinado,
    cantidadCraft: Math.max(1, item.cantidadCraft),
    ciudadBono: item.ciudadBono,
    lugarCrafteo: perfilCalculo.lugarCrafteo,
    ciudadCrafteo,
    esEspecialidad: principal.esEspecialidad,
    bonus: {
      base: principal.base,
      especialidad: principal.especialidad,
      foco: principal.foco,
      diario: principal.diario,
      total: principal.total,
    },
    retorno: principal.retorno,
    retornoSinFoco: bonusSin.retorno,
    retornoConFoco: bonusCon.retorno,
    materiales,
    costeMateriales: escPrincipal.costeMateriales,
    costeMaterialesBruto: materiales.reduce((s, m) => s + m.costeBruto, 0),
    tarifaEstacion,
    plataReceta,
    costeUnidad: escPrincipal.costeUnidad,
    venta: { ...venta, alternativa },
    mercadosVenta: opcionesVenta,
    mercadosVentaReparto: opcionesVentaReparto,
    beneficioUnidad: escPrincipal.beneficio,
    beneficioConFoco: conFoco.beneficio,
    beneficioSinFoco: sinFoco.beneficio,
    costeUnidadConFoco: conFoco.costeUnidad,
    costeUnidadSinFoco: sinFoco.costeUnidad,
    zonaSegura: soloZonaSegura,
    roi: escPrincipal.costeUnidad > 0 ? escPrincipal.beneficio / escPrincipal.costeUnidad : 0,
    focoBaseUnidad: item.focoBase,
    fce,
    focoReal,
    plataPorFoco: focoReal > 0 ? (conFoco.beneficio - sinFoco.beneficio) / focoReal : null,
    fame: item.fame,
    fameEfectiva: item.fame * (perfilCalculo.premium ? 1.5 : 1),
    volumenDiario: null,
    unidadesPotenciales: 0,
    unidadesConFoco: 0,
    unidadesSinFoco: 0,
    potencialDiario: 0,
    ajustesCuotaEst: 0,
    costeAjustesCuota: 0,
    factorLimitante: "sin-limite",
    avisos,
  };
  return { ok: true, resultado: aplicarVolumen(resultado, null, perfil) };
}


// ---------------------------------------------------------------------------
// Encantar con runas/almas/reliquias frente a craftear encantado directo
// ---------------------------------------------------------------------------

// En la Fundición de artefactos: .0→.1 con runas, .1→.2 con almas,
// .2→.3 con reliquias, siempre del tier del objeto y sin retorno (el
// bono de ciudad/foco no devuelve nada al encantar). La cantidad por
// paso es 12× los materiales de la receta sin contar el artefacto
// (arma 1 mano 288, 2 manos 384, pecho/bolsa 192, casco/zapatos/capa/
// mano secundaria 96). A .4 NO se puede encantar: solo se craftea con
// materiales .4. Encantar conserva la calidad, así que el ingreso de
// venta esperado es el mismo que crafteando directo.
const MATERIAL_ENCANTAR = ["RUNE", "SOUL", "RELIC"] as const;
const NOMBRE_ENCANTAR = ["Runas", "Almas", "Reliquias"] as const;

export type ViaEncantar = {
  tipo: "directa" | "encantar-anterior" | "encantar-desde-cero";
  etiqueta: string;
  costeUnidad: number;
  beneficioUnidad: number;
  materiales: MaterialCalculado[]; // para el plan/lista de compra
  tarifaEstacion: number;
  plataReceta: number;
  focoReal: number;
  retorno: number;
  retornoConFoco?: number;
  retornoSinFoco?: number;
  ciudadCrafteo: string;
};

export type ComparativaEncantar = {
  cantidadPorPaso: number;
  vias: ViaEncantar[];
  mejorTipo: ViaEncantar["tipo"];
  /** Coste directa − coste de la mejor vía de encantar (>0: encantar ahorra). */
  diferencia: number;
  aviso: string | null;
};

function varianteEnchant(item: ItemCraft, enchant: number): ItemCraft | null {
  return ITEM_POR_ID.get(enchant === 0 ? item.baseId : `${item.baseId}@${enchant}`) ?? null;
}

export function puedeEncantarse(item: ItemCraft): boolean {
  return item.enchant >= 1 && item.enchant <= 3 && item.cantidadCraft === 1 && itemTieneCalidad(item);
}

/** IDs extra cuyos precios hay que pedir para comparar el encantar. */
export function idsParaEncantar(item: ItemCraft): string[] {
  if (!puedeEncantarse(item)) return [];
  const ids = new Set<string>();
  for (const enchant of [0, item.enchant - 1]) {
    const variante = varianteEnchant(item, enchant);
    if (variante) for (const m of variante.receta) ids.add(m.id);
  }
  for (let paso = 1; paso <= item.enchant; paso++) ids.add(`T${item.tier}_${MATERIAL_ENCANTAR[paso - 1]}`);
  return [...ids];
}

export function compararEncantar(
  item: ItemCraft,
  resultado: ResultadoCraft,
  precios: PreciosPorId,
  perfil: Perfil,
  opciones: OpcionesCalculo = {},
): ComparativaEncantar | null {
  if (!puedeEncantarse(item)) return null;
  const edadMax = opciones.edadMaxHoras === undefined ? 24 : opciones.edadMaxHoras;
  const ahora = opciones.ahora ?? new Date();
  const cantidadPorPaso = 12 * item.receta.filter((m) => !m.artefacto).reduce((s, m) => s + m.cantidad, 0);
  const ingreso = resultado.venta.ingresoNeto;
  const vias: ViaEncantar[] = [{
    tipo: "directa",
    etiqueta: `Craftear .${item.enchant} directo`,
    costeUnidad: resultado.costeUnidad,
    beneficioUnidad: ingreso - resultado.costeUnidad,
    materiales: resultado.materiales,
    tarifaEstacion: resultado.tarifaEstacion,
    plataReceta: resultado.plataReceta,
    focoReal: resultado.focoReal,
    retorno: resultado.retorno,
    retornoConFoco: resultado.retornoConFoco,
    retornoSinFoco: resultado.retornoSinFoco,
    ciudadCrafteo: resultado.ciudadCrafteo,
  }];
  let aviso: string | null = null;

  // Precio de cada material de encantar (ciudad más barata/fresca, como
  // el resto de materiales); sin precio no hay vía que valga.
  const materialPaso = (paso: number): MaterialCalculado | null => {
    const id = `T${item.tier}_${MATERIAL_ENCANTAR[paso - 1]}`;
    const mejor = mejorPrecio(precios.get(id), "compra", edadMax, ahora, 1, opciones.soloZonaSegura === true);
    if (!mejor) { aviso = `Sin precio fresco de ${NOMBRE_ENCANTAR[paso - 1].toLowerCase()} T${item.tier}: no se puede comparar el encantar.`; return null; }
    return {
      id,
      nombreEs: `${NOMBRE_ENCANTAR[paso - 1]} T${item.tier}`,
      cantidadPorUnidad: cantidadPorPaso,
      retornable: false,
      artefacto: false,
      precioUnitario: mejor.precio,
      ciudadCompra: mejor.ciudad,
      fechaPrecio: mejor.fecha,
      edadHoras: mejor.edad,
      costeBruto: cantidadPorPaso * mejor.precio,
      costeNeto: cantidadPorPaso * mejor.precio,
      preciosPorCiudad: (precios.get(id) ?? [])
        .filter((p) => (p.calidad ?? 1) === 1 && p.ventaMin > 0 && (CIUDADES_COMPRA as readonly string[]).includes(p.ciudad)
          && (opciones.soloZonaSegura !== true || esCiudadSegura(p.ciudad)))
        .map((p) => {
          const edad = edadHoras(p.ventaFecha, ahora);
          return { ciudad: p.ciudad, precio: p.ventaMin, edadHoras: edad, precioViejo: edadMax != null && (edad == null || edad > edadMax) };
        }),
    };
  };

  const viaDesde = (enchantBase: number, tipo: ViaEncantar["tipo"]): ViaEncantar | null => {
    const base = varianteEnchant(item, enchantBase);
    if (!base) return null;
    const calculo = calcularCraft(base, precios, perfil, { ...opciones, soloCoste: true });
    if (!calculo.ok) { aviso = `Sin cálculo para la versión .${enchantBase}: ${calculo.motivo}`; return null; }
    const materialesEncantar: MaterialCalculado[] = [];
    for (let paso = enchantBase + 1; paso <= item.enchant; paso++) {
      const m = materialPaso(paso);
      if (!m) return null;
      materialesEncantar.push(m);
    }
    const costeUnidad = calculo.resultado.costeUnidad
      + materialesEncantar.reduce((s, m) => s + m.costeNeto, 0);
    return {
      tipo,
      etiqueta: enchantBase === 0 && item.enchant > 1
        ? `Craftear .0 y encantar hasta .${item.enchant}`
        : `Craftear .${enchantBase} y encantar a .${item.enchant}`,
      costeUnidad,
      beneficioUnidad: ingreso - costeUnidad,
      materiales: [...calculo.resultado.materiales, ...materialesEncantar],
      tarifaEstacion: calculo.resultado.tarifaEstacion,
      plataReceta: calculo.resultado.plataReceta,
      focoReal: calculo.resultado.focoReal,
      retorno: calculo.resultado.retorno,
      retornoConFoco: calculo.resultado.retornoConFoco,
      retornoSinFoco: calculo.resultado.retornoSinFoco,
      ciudadCrafteo: calculo.resultado.ciudadCrafteo,
    };
  };

  const anterior = viaDesde(item.enchant - 1, "encantar-anterior");
  if (anterior) vias.push(anterior);
  if (item.enchant > 1) {
    const desdeCero = viaDesde(0, "encantar-desde-cero");
    if (desdeCero) vias.push(desdeCero);
  }
  const mejor = vias.reduce((a, b) => (b.costeUnidad < a.costeUnidad ? b : a));
  const mejorEncantar = vias.filter((v) => v.tipo !== "directa")
    .reduce<ViaEncantar | null>((a, b) => (!a || b.costeUnidad < a.costeUnidad ? b : a), null);
  return {
    cantidadPorPaso,
    vias,
    mejorTipo: mejor.tipo,
    diferencia: mejorEncantar ? vias[0].costeUnidad - mejorEncantar.costeUnidad : 0,
    aviso,
  };
}

/**
 * Potencial diario mixto con/sin foco: el foco solo limita las unidades
 * crafteadas con foco. Si sin foco sigue habiendo ganancia, el resto se
 * sigue crafteando sin foco hasta agotar capital o volumen de ventas
 * (antes, con 0 de foco y 2M de capital, el potencial salía ~0 aunque
 * el objeto ganara plata sin foco). Solo si sin foco se pierde plata el
 * foco limita el total. Sin volumen conocido (null) limita el capital.
 * El capital se supone inmovilizado un día por unidad, sin rotación.
 */
export function aplicarVolumen(
  resultado: ResultadoCraft,
  volumenDiario: number | null,
  perfil: Perfil,
  volumenTotalDiario?: number | null,
): ResultadoCraft {
  const costeCon = resultado.costeUnidadConFoco ?? resultado.costeUnidad;
  const costeSin = resultado.costeUnidadSinFoco ?? resultado.costeUnidad;
  // Tope duro de volumen: nunca recomendar más que lo registrado. Si
  // entre todos los mercados con datos solo se registran 20/día, el
  // potencial no propone 100 aunque sobre capital y foco. Sin registro
  // en la ciudad de venta pero con total conocido, manda el total.
  const topesVolumen = [volumenDiario, volumenTotalDiario]
    .filter((v): v is number => v != null && Number.isFinite(v));
  const volumenLibre0 = topesVolumen.length
    ? Math.max(0, Math.floor(Math.min(...topesVolumen)))
    : Number.POSITIVE_INFINITY;
  let capitalLibre = Math.max(0, perfil.capital);
  let volumenLibre = volumenLibre0;
  let unidadesConFoco = 0;
  let unidadesSinFoco = 0;

  const conFocoViable =
    perfil.usarFoco && resultado.focoReal > 0 && perfil.focoDisponible > 0;
  if (conFocoViable) {
    unidadesConFoco = Math.max(0, Math.floor(Math.min(
      volumenLibre,
      costeCon > 0 ? capitalLibre / costeCon : Number.POSITIVE_INFINITY,
      perfil.focoDisponible / resultado.focoReal,
    )));
    capitalLibre -= unidadesConFoco * costeCon;
    volumenLibre -= unidadesConFoco;
  }
  // Resto sin foco: si es rentable, hasta capital/volumen. Si no se usa
  // foco (o el objeto no gasta foco, cebos), todo va sin foco aunque el
  // beneficio sea negativo, para que el potencial refleje la pérdida.
  if (resultado.beneficioSinFoco > 0 || !conFocoViable) {
    unidadesSinFoco = Math.max(0, Math.floor(Math.min(
      volumenLibre,
      costeSin > 0 ? capitalLibre / costeSin : Number.POSITIVE_INFINITY,
    )));
    capitalLibre -= unidadesSinFoco * costeSin;
    volumenLibre -= unidadesSinFoco;
  }

  const unidades = unidadesConFoco + unidadesSinFoco;
  let factorLimitante: ResultadoCraft["factorLimitante"] = "sin-limite";
  if (topesVolumen.length > 0 && volumenLibre <= 0) {
    factorLimitante = "volumen";
  } else if (capitalLibre < (resultado.beneficioSinFoco > 0 || !conFocoViable ? costeSin : costeCon)) {
    factorLimitante = "capital";
  } else if (conFocoViable && resultado.beneficioSinFoco <= 0) {
    factorLimitante = "foco";
  }
  // Ajustes de cuota: vender con orden una cantidad grande frente al
  // volumen diario obliga a bajar el precio varias veces, y cada ajuste
  // cuesta 2,5% del valor restante de la orden. Se estima según
  // cantidad/volumen y se resta del beneficio (ver lib/ajustesCuota.ts).
  // El impuesto (4% Premium / 8% sin) y el 2,5% de crear la orden ya van
  // en ingresoNeto; esto es el coste extra de modificarla.
  const { ajustes, coste: costeAjustes } = costeAjustesCuota(
    resultado.venta.precio, unidades, volumenDiario,
    resultado.venta.modo === "orden",
  );
  const costeAjusteUnidad = unidades > 0 ? costeAjustes / unidades : 0;
  const beneficioUnidad = resultado.beneficioUnidad - costeAjusteUnidad;
  return {
    ...resultado,
    volumenDiario,
    unidadesPotenciales: unidades,
    unidadesConFoco,
    unidadesSinFoco,
    beneficioUnidad,
    beneficioConFoco: resultado.beneficioConFoco - costeAjusteUnidad,
    beneficioSinFoco: resultado.beneficioSinFoco - costeAjusteUnidad,
    roi: resultado.costeUnidad > 0 ? beneficioUnidad / resultado.costeUnidad : 0,
    potencialDiario:
      unidadesConFoco * resultado.beneficioConFoco +
      unidadesSinFoco * resultado.beneficioSinFoco -
      costeAjustes,
    ajustesCuotaEst: ajustes,
    costeAjustesCuota: costeAjustes,
    factorLimitante,
  };
}

// ---------------------------------------------------------------------------
// Bono diario: parseo del HTML de albionfreemarket.com/daily-bonus
// ---------------------------------------------------------------------------

/**
 * La página trae las tarjetas del servidor por defecto (data-pvp-server) y
 * listas «Europe today» / «Asia today» con pares nombre / +10%. Se recorre
 * el texto visible hasta el calendario, asignando cada +N% al servidor de
 * su sección y quedándose con los del servidor pedido.
 */
export function parsearBonoDiarioHtml(html: string, servidor: string): BonoDiario[] {
  const servidorDefecto = html.match(/data-pvp-server="([^"]+)"/)?.[1] ?? "americas";
  const texto = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
  const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  let seccion = capitalizar(servidorDefecto);
  let dentro = false;
  const bonos: BonoDiario[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    if (/^Today on /.test(linea)) dentro = true;
    if (!dentro) continue;
    if (linea === "Bonus calendar") break;
    const seccionMatch = linea.match(/^(Europe|Asia|Americas) today$/);
    if (seccionMatch) {
      seccion = seccionMatch[1];
      continue;
    }
    const valorMatch = linea.match(/^\+(10|20)%$/);
    if (!valorMatch || seccion !== servidor) continue;
    const nombre = lineas[i - 1] ?? "";
    const categoria = categoriaDesdeTexto(nombre);
    if (categoria && !bonos.some((b) => b.categoria === categoria)) {
      bonos.push({ categoria, valor: Number(valorMatch[1]), nombreOriginal: nombre });
    }
  }
  return bonos.slice(0, 2);
}

export type PrecioMedioMercado = {
  ciudad: string;
  precioMedio: number | null;
  precioMedioPorCalidad: (number | null)[];
};

/**
 * Anti-troll de precio de venta: una única orden absurda en una ciudad
 * sin competencia (p. ej. 14M por unos zapatos de espectro T4) no es un
 * precio real, y lo mismo vale para una orden de compra disparada en el
 * Black Market. Estabilidad: el precio usado nunca supera 1,2× el
 * precio medio al que el objeto se ha vendido de verdad en los últimos
 * 7 días en ESE mercado (historial AODP; sin ventas en ese mercado, la
 * media global). Antes se dejaba pasar hasta 2,5× y una orden cara en
 * un mercado fino inflaba el beneficio un refresco y se desplomaba al
 * siguiente al desaparecer. Si el original supera 1,2× se capa a ese
 * nivel y se marca precioMercadoFino para avisar en fila y detalle. La
 * referencia por mercado importa: hay mercados legítimamente caros
 * (guiso de cabra en Lymhurst, media real 3.694 frente a 988 global) y
 * caparlos contra la media global los desplomaba; contra su media
 * local el guiso a 2.499 queda por debajo del umbral y no se toca. Con
 * calidad esperada el capado es por calidad, contra el precio medio de
 * esa calidad en ese mercado (con caída a la media del mercado, de la
 * calidad y global).
 *
 * Segundo techo solo para órdenes absurdas: si además de superar
 * 1,2× su media local la orden supera 3× la mediana de las órdenes de
 * las demás ciudades, el precio usado tampoco supera 1,2× esa mediana
 * entre ciudades. Caso real (31-12-2026): poción de gigantismo T7.1 en
 * Fort Sterling con orden troll de 7.501.799 y media local 7d de
 * 59.104 —inflada por un pico de ventas a 88.079 el 23-12—; capar solo
 * contra la media local daba 70.925 cuando en el juego estaba a ~47.000
 * y las demás ciudades pedían 34.680–49.886 (mediana 39.983). Con el
 * segundo techo el precio usado queda en 47.980. No se aplica a un
 * mercado caro legítimo cuya orden no supera su media local (guiso),
 * ni a una orden cara pero del mismo orden que el resto de ciudades.
 *
 * También deshace el cap provisional anti-atípicos (3× mediana entre
 * ciudades) cuando el historial valida el precio original (≤1,2× su
 * media local): la ciudad se mantiene con su precio real. Tras
 * capar/restaurar, si la vía alternativa pasa a dar más ingreso neto,
 * se cambia a ella.
 */
export function ajustarVentaAHistorico(
  resultado: ResultadoCraft,
  precioMedioHistorico: number | null,
  perfil: Perfil,
  precioMedioPorCalidad?: (number | null)[] | null,
  precioMedioPorMercado?: PrecioMedioMercado[] | null,
  opciones: { historialFallo?: boolean } = {},
): ResultadoCraft {
  if ((!precioMedioHistorico || precioMedioHistorico <= 0) && opciones.historialFallo) {
    // La petición de historial falló (AODP limitó peticiones): no se
    // sabe si se vende, así que NO se marca «sin ventas» ni sin validar
    // ni se excluye del ranking. Solo «volumen sin comprobar».
    return {
      ...resultado,
      venta: {
        ...resultado.venta,
        precioReferenciaHistorica: null,
        volumenSinComprobar: true,
      },
      avisos: [...resultado.avisos, "⚠️ Volumen sin comprobar (historial no disponible)."],
    };
  }
  if (!precioMedioHistorico || precioMedioHistorico <= 0) {
    // Sin ventas registradas en 7 días en ningún mercado ni calidad no
    // hay referencia contra la que validar el precio: puede ser una
    // orden troll. Se marca sin validar; el ranking lo deja fuera y el
    // buscador lo muestra con aviso.
    return {
      ...resultado,
      venta: {
        ...resultado.venta,
        precioReferenciaHistorica: precioMedioHistorico ?? null,
        precioSinValidar: true,
      },
      avisos: [
        ...resultado.avisos,
        "Sin ventas en 7 días: beneficio teórico.",
        ...(resultado.venta.precioAjustado
          ? [
              `Precio en ${resultado.venta.ciudad} capado; sin historial que lo valide.`,
            ]
          : []),
      ],
    };
  }
  const referenciaMercado = (ciudad: string) =>
    precioMedioPorMercado?.find((m) => m.ciudad === ciudad) ?? null;
  // Tope de estabilidad: precio usado ≤1,2× la media local 7d.
  const TOPE_ESTABILIDAD = 1.2;
  // Referencia entre ciudades para el segundo techo anti-troll: mediana
  // de las órdenes de venta de las DEMÁS ciudades (sin Black Market,
  // que es venta instantánea al NPC y no una orden comparable). Se usan
  // los precios ya capados provisionalmente a 3× la mediana, para que
  // otra orden troll en otra ciudad no infle la referencia. Con menos
  // de 3 ciudades de referencia no hay mediana fiable y no se aplica.
  const opcionesReferencia = [
    ...new Map(
      [...resultado.mercadosVenta, ...resultado.mercadosVentaReparto]
        .filter((o) => !o.esBlackMarket)
        .map((o) => [o.ciudad, o]),
    ).values(),
  ];
  const medianaOtrasCiudades = (ciudad: string, calidad?: number): number | null => {
    const precios = opcionesReferencia
      .filter((o) => o.ciudad !== ciudad)
      .map((o) =>
        calidad == null
          ? o.precio
          : o.calidadEsperada?.calidades[calidad - 1]?.precioOriginal != null
            ? o.calidadEsperada.calidades[calidad - 1].precio
            : null,
      )
      .filter((p): p is number => p != null && p > 0);
    return precios.length >= 3 ? mediana(precios) : null;
  };
  // Techo aplicable a una orden que ya supera 1,2× su media local: el
  // menor entre 1,2× la media local y —solo si la orden es absurda
  // frente al resto de ciudades (>3× su mediana)— 1,2× esa mediana.
  const techoPrecio = (deseado: number, referenciaLocal: number, ciudad: string, calidad?: number) => {
    let techo = TOPE_ESTABILIDAD * referenciaLocal;
    const med = medianaOtrasCiudades(ciudad, calidad);
    if (med != null && deseado > 3 * med) {
      techo = Math.min(techo, TOPE_ESTABILIDAD * med);
    }
    return techo;
  };
  const capar = (opcion: OpcionVenta): { opcion: OpcionVenta; capada: boolean } => {
    const factor = 1 - opcion.impuesto - opcion.setup;
    const mercado = referenciaMercado(opcion.ciudad);
    if (opcion.calidadEsperada) {
      let capada = false;
      let mercadoFino = false;
      let precioPrevio = 0;
      const calidades = opcion.calidadEsperada.calidades.map((c) => {
        const referencia =
          mercado?.precioMedioPorCalidad[c.calidad - 1] ??
          mercado?.precioMedio ??
          precioMedioPorCalidad?.[c.calidad - 1] ??
          precioMedioHistorico;
        // Precio que se querría usar: el original sin el cap provisional
        // anti-atípicos. Si el historial de este mercado lo valida
        // (≤1,2× su media real de esta calidad), se restaura; si no, se
        // capa a 1,2× la media y se marca mercado fino. Sin precio
        // propio (estimado de la calidad inferior) se sigue a la
        // calidad anterior, ya validada/capada.
        const deseado = c.precioOriginal ?? c.precio;
        let precio: number;
        let ajustado = false;
        let fino = false;
        if (c.precioOriginal == null) {
          // Sin precio propio: vale el de la calidad inferior ya
          // validado/capado, nunca el precio crudo heredado (que puede
          // ser la orden troll de la calidad Normal).
          precio = precioPrevio;
        } else if (deseado > TOPE_ESTABILIDAD * referencia) {
          precio = Math.max(techoPrecio(deseado, referencia, opcion.ciudad, c.calidad), precioPrevio);
          ajustado = precio < deseado;
          fino = true;
        } else {
          precio = Math.max(deseado, precioPrevio);
        }
        if (ajustado) capada = true;
        if (fino) mercadoFino = true;
        precioPrevio = Math.max(precioPrevio, precio);
        return {
          ...c,
          precio,
          ingresoNeto: precio * factor,
          estimado: c.precioOriginal == null || precio !== c.precioOriginal,
          precioAjustado: ajustado || undefined,
          precioMercadoFino: fino || undefined,
          precioReferenciaHistorica: referencia,
        };
      });
      const esperado = (clave: "probabilidad" | "probabilidadConFoco" | "probabilidadSinFoco") =>
        calidades.reduce((sum, c) => sum + c[clave] * c.precio, 0);
      const precioEsperado = esperado("probabilidad");
      const esperadoOriginal = calidades.reduce(
        (sum, c) => sum + c.probabilidad * (c.precioOriginal ?? c.precio),
        0,
      );
      return {
        opcion: {
          ...opcion,
          precio: precioEsperado,
          precioOriginal: capada ? esperadoOriginal : undefined,
          precioAjustado: capada || undefined,
          precioMercadoFino: mercadoFino || undefined,
          ingresoNeto: precioEsperado * factor,
          calidadEsperada: {
            ...opcion.calidadEsperada,
            ingresoNetoConFoco: esperado("probabilidadConFoco") * factor,
            ingresoNetoSinFoco: esperado("probabilidadSinFoco") * factor,
            precioNormal: calidades[0].precio,
            calidades,
          },
        },
        capada,
      };
    }
    const referencia = mercado?.precioMedio ?? precioMedioHistorico;
    const deseado = opcion.precioOriginal ?? opcion.precio;
    if (deseado > TOPE_ESTABILIDAD * referencia) {
      const precio = techoPrecio(deseado, referencia, opcion.ciudad);
      return {
        opcion: {
          ...opcion,
          precio,
          precioOriginal: deseado,
          precioAjustado: true,
          precioMercadoFino: true,
          ingresoNeto: precio * factor,
        },
        capada: true,
      };
    }
    // Precio estable: se restaura el original si venía capado por el
    // anti-atípicos entre ciudades y la ciudad se mantiene.
    return {
      opcion: {
        ...opcion,
        precio: deseado,
        precioOriginal: undefined,
        precioAjustado: undefined,
        precioMercadoFino: undefined,
        ingresoNeto: deseado * factor,
      },
      capada: false,
    };
  };
  // Se capa cada mercado, no solo las dos mejores vías: el reparto de
  // venta del plan usa los precios de todos y deben ir igual de
  // validados contra su media local.
  const capadas = resultado.mercadosVenta
    .map((o) => capar(o))
    .sort((a, b) => b.opcion.ingresoNeto - a.opcion.ingresoNeto);
  const elegida = capadas[0].opcion;
  const otra = capadas[1]?.opcion ?? null;
  const elegidaCapada = capadas[0].capada;
  const avisos = [...resultado.avisos];
  const nombreVia = (o: OpcionVenta) =>
    o.esBlackMarket ? "Black Market (venta instantánea)" : o.ciudad;
  const avisoCapada = (o: OpcionVenta) =>
    `Mercado fino en ${nombreVia(o)}: precio capado a ${Math.round(o.precio).toLocaleString("es-ES")} (1,2× la media de 7 días).`;
  if (elegida.ciudad !== resultado.venta.ciudad) {
    // Al capar la vía ganadora (o restaurar otra), otra pasa a ser la
    // mejor: se cambia, manteniendo la ciudad solo si tras capar
    // sigue ganando.
    const perdedora = capadas.find((c) => c.opcion.ciudad === resultado.venta.ciudad);
    if (perdedora?.capada) avisos.push(avisoCapada(perdedora.opcion));
    avisos.push(
      `Mejor venta tras capar: ${nombreVia(elegida)}.`,
    );
    if (elegidaCapada) avisos.push(avisoCapada(elegida));
    if (elegida.esBlackMarket) {
      avisos.push(
        "Black Market: transporte a Caerleon por zonas rojas (full loot).",
      );
    }
  } else if (elegidaCapada) {
    avisos.push(avisoCapada(elegida));
  }
  // Deltas por escenario: con calidad esperada, capar afecta distinto
  // con foco que sin él (la distribución cambia), y la mejor vía de
  // cada escenario puede ser otra.
  const mejorIngreso = (
    opciones: (OpcionVenta | null)[],
    clave: "ingresoNeto" | "ingresoNetoConFoco" | "ingresoNetoSinFoco",
  ) =>
    Math.max(
      ...opciones
        .filter((o): o is OpcionVenta => o !== null)
        .map((o) =>
          clave === "ingresoNeto" ? o.ingresoNeto : (o.calidadEsperada?.[clave] ?? o.ingresoNeto),
        ),
    );
  const antes = resultado.mercadosVenta;
  const despues = capadas.map((c) => c.opcion);
  const delta = mejorIngreso(despues, "ingresoNeto") - mejorIngreso(antes, "ingresoNeto");
  const deltaCon =
    mejorIngreso(despues, "ingresoNetoConFoco") - mejorIngreso(antes, "ingresoNetoConFoco");
  const deltaSin =
    mejorIngreso(despues, "ingresoNetoSinFoco") - mejorIngreso(antes, "ingresoNetoSinFoco");
  const beneficioConFoco = resultado.beneficioConFoco + deltaCon;
  const beneficioSinFoco = resultado.beneficioSinFoco + deltaSin;
  // El reparto manual también debe usar precios viejos ya contrastados
  // contra su media local. Los mercados frescos se sustituyen por su
  // versión capada de arriba; los viejos se capan aparte y siguen sin
  // poder convertirse en venta principal.
  const frescasCapadasPorCiudad = new Map(despues.map((o) => [o.ciudad, o]));
  const mercadosVentaReparto = resultado.mercadosVentaReparto
    .map((o) => frescasCapadasPorCiudad.get(o.ciudad) ?? capar(o).opcion)
    .sort((a, b) => b.ingresoNeto - a.ingresoNeto);
  const ajustado: ResultadoCraft = {
    ...resultado,
    venta: {
      ...elegida,
      alternativa: otra,
      precioReferenciaHistorica: precioMedioHistorico,
      precioAjustado: elegidaCapada || undefined,
      avisoMercadoFino: elegida.precioMercadoFino || otra?.precioMercadoFino || undefined,
    },
    mercadosVenta: despues,
    mercadosVentaReparto,
    beneficioUnidad: resultado.beneficioUnidad + delta,
    beneficioConFoco,
    beneficioSinFoco,
    plataPorFoco:
      resultado.focoReal > 0 ? (beneficioConFoco - beneficioSinFoco) / resultado.focoReal : null,
    roi:
      resultado.costeUnidad > 0
        ? (resultado.beneficioUnidad + delta) / resultado.costeUnidad
        : resultado.roi,
    avisos,
  };
  return aplicarVolumen(ajustado, resultado.volumenDiario, perfil);
}
