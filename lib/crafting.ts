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
  focoBase: number; // foco base por crafteo (sin eficiencia), del archivo del juego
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

// ---------------------------------------------------------------------------
// Tipos de entrada/salida
// ---------------------------------------------------------------------------

export type PrecioCiudad = {
  ciudad: string;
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

/** Una vía de venta concreta: orden en una ciudad o instantánea en BM. */
export type OpcionVenta = {
  modo: ModoVenta;
  ciudad: string;
  precio: number;
  fechaPrecio: string | null;
  edadHoras: number | null;
  impuesto: number; // 0.04 premium / 0.08 sin premium
  setup: number; // 0.025 en orden de venta, 0 en instantánea
  ingresoNeto: number;
  esBlackMarket: boolean;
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
};

export type MaterialCalculado = {
  id: string;
  cantidadPorUnidad: number;
  retornable: boolean;
  artefacto: boolean;
  precioUnitario: number;
  ciudadCompra: string;
  fechaPrecio: string | null;
  edadHoras: number | null;
  costeBruto: number; // por unidad producida, antes de retorno
  costeNeto: number; // tras retorno del escenario principal (con/sin foco)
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
    precioAjustado?: boolean; // true si el precio se capó a la referencia histórica
    precioSinValidar?: boolean; // sin ventas registradas 7d: precio no contrastado
  };
  beneficioUnidad: number; // escenario principal (según perfil.usarFoco)
  beneficioConFoco: number;
  beneficioSinFoco: number;
  roi: number; // beneficio / costeUnidad
  focoBaseUnidad: number;
  fce: number;
  focoReal: number; // foco por unidad tras eficiencia
  plataPorFoco: number | null; // (beneficio con foco − sin foco) / foco real
  fame: number;
  fameEfectiva: number; // con +50% si premium
  volumenDiario: number | null; // ventas/día en la ciudad de venta (AODP)
  unidadesPotenciales: number;
  potencialDiario: number;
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
): BonusProduccion {
  const diario = bonoDiario.find((b) => b.categoria === item.categoria)?.valor ?? 0;
  const foco = conFoco ? 59 : 0;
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
      esEspecialidad = Boolean(ciudadBioma && item.ciudadBono === ciudadBioma);
      if (esEspecialidad && zona.calidad) {
        especialidad = HO_CALIDAD[zona.calidad - 1] + HO_ESPECIALISTA[poder - 1];
      }
    }
  } else {
    base = 18; // bonus de ciudad real
    if (perfil.lugarCrafteo === "ciudad-bono") {
      ciudadCrafteo = item.ciudadBono ?? perfil.ciudadNormal;
      esEspecialidad = Boolean(item.ciudadBono);
    } else {
      ciudadCrafteo = perfil.ciudadNormal;
      esEspecialidad =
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

// ¿La especialización escrita por el jugador apunta a este objeto concreto?
function esSpecPropia(item: ItemCraft, especializacion: string): boolean {
  const spec = normalizarTexto(especializacion);
  if (!spec) return false;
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

/** Foco real por unidad: base × 0,5^(FCE/10000). */
export function focoRealUnidad(item: ItemCraft, fce: number): number {
  const baseUnidad = item.focoBase / Math.max(1, item.cantidadCraft);
  return baseUnidad * 0.5 ** (fce / 10000);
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

type Candidato = { ciudad: string; precio: number; fecha: string | null; edad: number | null };

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[mitad] : (ordenados[mitad - 1] + ordenados[mitad]) / 2;
}

/**
 * Elige el mejor precio entre ciudades descartando precios viejos y
 * atípicos extremos (órdenes troll de 1 plata o de 999M): con ≥3 ciudades,
 * fuera lo que esté por debajo del 20% de la mediana (compra) o por encima
 * del triple de la mediana (venta).
 */
function mejorPrecio(
  precios: PrecioCiudad[] | undefined,
  tipo: "compra" | "ventaOrden" | "ventaInstantanea",
  edadMaxHoras: number | null,
  ahora: Date,
): Candidato | null {
  if (!precios) return null;
  const candidatos: Candidato[] = [];
  for (const p of precios) {
    if (tipo === "compra" && !(CIUDADES_COMPRA as readonly string[]).includes(p.ciudad)) continue;
    // El Black Market no tiene órdenes de venta (solo compra el NPC):
    // fuera de la vía «orden» y único mercado de la vía «instantánea».
    if (tipo === "ventaOrden" && p.ciudad === "Black Market") continue;
    if (tipo === "ventaInstantanea" && p.ciudad !== "Black Market") continue;
    const precio = tipo === "ventaInstantanea" ? p.compraMax : p.ventaMin;
    const fecha = tipo === "ventaInstantanea" ? p.compraFecha : p.ventaFecha;
    if (!precio || precio <= 0) continue;
    const edad = edadHoras(fecha, ahora);
    if (edadMaxHoras != null && edadMaxHoras > 0 && (edad == null || edad > edadMaxHoras)) continue;
    candidatos.push({ ciudad: p.ciudad, precio, fecha, edad });
  }
  if (candidatos.length === 0) return null;
  let filtrados = candidatos;
  if (candidatos.length >= 3) {
    const med = mediana(candidatos.map((c) => c.precio));
    filtrados =
      tipo === "compra"
        ? candidatos.filter((c) => c.precio >= 0.2 * med)
        : candidatos.filter((c) => c.precio <= 3 * med);
    if (filtrados.length === 0) filtrados = candidatos;
  }
  return tipo === "compra"
    ? filtrados.reduce((a, b) => (b.precio < a.precio ? b : a))
    : filtrados.reduce((a, b) => (b.precio > a.precio ? b : a));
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
  const avisos: string[] = [];

  const zona = perfil.lugarCrafteo === "ho" ? resolverZonaHO(perfil, opciones) : null;
  if (zona?.aviso) avisos.push(zona.aviso);
  const zonaVacia: ZonaResuelta = { zona: null, bioma: null, calidad: null, aviso: null };
  const bonusCon = bonusProduccion(item, perfil, true, bonoDiario, zona ?? zonaVacia);
  const bonusSin = bonusProduccion(item, perfil, false, bonoDiario, zona ?? zonaVacia);
  const principal = perfil.usarFoco ? bonusCon : bonusSin;

  // Materiales al precio más barato entre ciudades (con antigüedad).
  const materiales: MaterialCalculado[] = [];
  for (const material of item.receta) {
    const mejor = mejorPrecio(precios.get(material.id), "compra", edadMax, ahora);
    if (!mejor) {
      return { ok: false, motivo: `sin precio de compra para ${material.id}` };
    }
    const cantidadPorUnidad = material.cantidad / Math.max(1, item.cantidadCraft);
    const costeBruto = mejor.precio * cantidadPorUnidad;
    materiales.push({
      id: material.id,
      cantidadPorUnidad,
      retornable: material.retornable,
      artefacto: Boolean(material.artefacto),
      precioUnitario: mejor.precio,
      ciudadCompra: mejor.ciudad,
      fechaPrecio: mejor.fecha,
      edadHoras: mejor.edad,
      costeBruto,
      costeNeto: material.retornable ? costeBruto * (1 - principal.retorno) : costeBruto,
    });
  }

  // Venta: se comparan las dos vías reales y gana la de mayor ingreso
  // neto — orden de venta en la mejor ciudad (impuesto + 2,5% de orden)
  // frente a venta instantánea en el Black Market (solo impuesto, a la
  // orden de compra más alta del NPC; ahí no hay órdenes de venta, por
  // eso antes quedaba fuera en modo orden). Con modoVenta «instantanea»
  // explícito solo se mira el Black Market.
  const impuesto = perfil.premium ? 0.04 : 0.08;
  const opcionDe = (c: Candidato | null, modo: ModoVenta): OpcionVenta | null =>
    c
      ? {
          modo,
          ciudad: c.ciudad,
          precio: c.precio,
          fechaPrecio: c.fecha,
          edadHoras: c.edad,
          impuesto,
          setup: modo === "orden" ? 0.025 : 0,
          ingresoNeto: c.precio * (1 - impuesto - (modo === "orden" ? 0.025 : 0)),
          esBlackMarket: c.ciudad === "Black Market",
        }
      : null;
  const opcionCiudad =
    modoVenta === "instantanea"
      ? null
      : opcionDe(mejorPrecio(precios.get(item.id), "ventaOrden", edadMax, ahora), "orden");
  const opcionBM = opcionDe(
    mejorPrecio(precios.get(item.id), "ventaInstantanea", edadMax, ahora),
    "instantanea",
  );
  const opcionesVenta = [opcionCiudad, opcionBM].filter((o): o is OpcionVenta => o !== null);
  if (opcionesVenta.length === 0) {
    return { ok: false, motivo: `sin precio de venta (${modoVenta}) para ${item.id}` };
  }
  opcionesVenta.sort((a, b) => b.ingresoNeto - a.ingresoNeto);
  const venta = opcionesVenta[0];
  const alternativa = opcionesVenta[1] ?? null;
  const ingresoNeto = venta.ingresoNeto;
  if (venta.esBlackMarket) {
    avisos.push(
      "La mejor venta es en el Black Market: hay que transportar el objeto a Caerleon cruzando zonas rojas (riesgo full loot) para venderlo al instante.",
    );
  }

  const tarifa = perfil.lugarCrafteo === "ho" ? perfil.tarifaHO : perfil.tarifaEstacion;
  const tarifaEstacion = item.itemValue * 0.1125 * (tarifa / 100);
  const plataReceta = item.plataReceta / Math.max(1, item.cantidadCraft);

  const escenario = (retorno: number) => {
    const costeMateriales = materiales.reduce(
      (s, m) => s + (m.retornable ? m.costeBruto * (1 - retorno) : m.costeBruto),
      0,
    );
    const costeUnidad = costeMateriales + tarifaEstacion + plataReceta;
    return { costeMateriales, costeUnidad, beneficio: ingresoNeto - costeUnidad };
  };
  const conFoco = escenario(bonusCon.retorno);
  const sinFoco = escenario(bonusSin.retorno);
  const escPrincipal = perfil.usarFoco ? conFoco : sinFoco;

  const { fce } = fceParaItem(item, perfil.niveles);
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
    lugarCrafteo: perfil.lugarCrafteo,
    ciudadCrafteo: principal.ciudadCrafteo,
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
    beneficioUnidad: escPrincipal.beneficio,
    beneficioConFoco: conFoco.beneficio,
    beneficioSinFoco: sinFoco.beneficio,
    roi: escPrincipal.costeUnidad > 0 ? escPrincipal.beneficio / escPrincipal.costeUnidad : 0,
    focoBaseUnidad: item.focoBase / Math.max(1, item.cantidadCraft),
    fce,
    focoReal,
    plataPorFoco: focoReal > 0 ? (conFoco.beneficio - sinFoco.beneficio) / focoReal : null,
    fame: item.fame,
    fameEfectiva: item.fame * (perfil.premium ? 1.5 : 1),
    volumenDiario: null,
    unidadesPotenciales: 0,
    potencialDiario: 0,
    factorLimitante: "sin-limite",
    avisos,
  };
  return { ok: true, resultado: aplicarVolumen(resultado, null, perfil) };
}

/**
 * Potencial diario: unidades que caben por volumen de ventas, capital y
 * foco (el menor manda), por el beneficio por unidad. Sin volumen conocido
 * (null) solo limitan capital y foco. El capital se supone inmovilizado un
 * día por unidad (comprar materiales → vender), sin rotación intradía.
 */
export function aplicarVolumen(
  resultado: ResultadoCraft,
  volumenDiario: number | null,
  perfil: Perfil,
): ResultadoCraft {
  const limites: { factor: ResultadoCraft["factorLimitante"]; unidades: number }[] = [];
  if (volumenDiario != null && Number.isFinite(volumenDiario)) {
    limites.push({ factor: "volumen", unidades: volumenDiario });
  }
  if (resultado.costeUnidad > 0) {
    limites.push({ factor: "capital", unidades: perfil.capital / resultado.costeUnidad });
  }
  if (perfil.usarFoco && resultado.focoReal > 0) {
    limites.push({ factor: "foco", unidades: perfil.focoDisponible / resultado.focoReal });
  }
  const limitante = limites.reduce<{ factor: ResultadoCraft["factorLimitante"]; unidades: number }>(
    (min, l) => (l.unidades < min.unidades ? l : min),
    { factor: "sin-limite", unidades: Number.POSITIVE_INFINITY },
  );
  const unidades = Number.isFinite(limitante.unidades) ? Math.floor(limitante.unidades) : 0;
  return {
    ...resultado,
    volumenDiario,
    unidadesPotenciales: unidades,
    potencialDiario: unidades * resultado.beneficioUnidad,
    factorLimitante: limitante.factor,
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

/**
 * Anti-troll de precio de venta: una única orden absurda en una ciudad
 * sin competencia (p. ej. 14M por unas botas T7.2) no es un precio real,
 * y lo mismo vale para una orden de compra disparada en el Black Market.
 * Si el precio de una vía supera 2,5× el precio medio al que el objeto
 * se ha vendido de verdad en los últimos 7 días (historial AODP, todas
 * las calidades y mercados, BM incluido), esa vía se recalcula con el
 * precio medio. Tras capar, si la vía alternativa pasa a dar más ingreso
 * neto, se cambia a ella.
 */
export function ajustarVentaAHistorico(
  resultado: ResultadoCraft,
  precioMedioHistorico: number | null,
  perfil: Perfil,
): ResultadoCraft {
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
        "Sin ventas registradas en 7 días en ningún mercado: precio de venta sin validar, beneficio teórico.",
      ],
    };
  }
  const capar = (opcion: OpcionVenta): { opcion: OpcionVenta; capada: boolean } =>
    opcion.precio > 2.5 * precioMedioHistorico
      ? {
          opcion: {
            ...opcion,
            precio: precioMedioHistorico,
            ingresoNeto: precioMedioHistorico * (1 - opcion.impuesto - opcion.setup),
          },
          capada: true,
        }
      : { opcion, capada: false };
  const principal = capar(resultado.venta);
  const alternativa = resultado.venta.alternativa ? capar(resultado.venta.alternativa) : null;
  let elegida = principal.opcion;
  let otra = alternativa?.opcion ?? null;
  let elegidaCapada = principal.capada;
  const avisos = [...resultado.avisos];
  if (otra && otra.ingresoNeto > elegida.ingresoNeto) {
    // Al capar la vía ganadora, la otra pasa a ser la mejor: se cambia.
    [elegida, otra] = [otra, elegida];
    elegidaCapada = alternativa?.capada ?? false;
    avisos.push(
      `El precio de ${otra.esBlackMarket ? "Black Market" : otra.ciudad} estaba muy por encima del precio medio real de los últimos 7 días: se vende en ${elegida.esBlackMarket ? "Black Market (venta instantánea)" : elegida.ciudad}.`,
    );
    if (elegida.esBlackMarket) {
      avisos.push(
        "La mejor venta es en el Black Market: hay que transportar el objeto a Caerleon cruzando zonas rojas (riesgo full loot) para venderlo al instante.",
      );
    }
  } else if (principal.capada) {
    avisos.push(
      "Precio de venta muy por encima del precio medio real de los últimos 7 días: ingreso calculado con ese precio medio.",
    );
  }
  const delta = elegida.ingresoNeto - resultado.venta.ingresoNeto;
  const ajustado: ResultadoCraft = {
    ...resultado,
    venta: {
      ...elegida,
      alternativa: otra,
      precioReferenciaHistorica: precioMedioHistorico,
      precioAjustado: elegidaCapada || undefined,
    },
    beneficioUnidad: resultado.beneficioUnidad + delta,
    beneficioConFoco: resultado.beneficioConFoco + delta,
    beneficioSinFoco: resultado.beneficioSinFoco + delta,
    roi:
      resultado.costeUnidad > 0
        ? (resultado.beneficioUnidad + delta) / resultado.costeUnidad
        : resultado.roi,
    avisos,
  };
  return aplicarVolumen(ajustado, resultado.volumenDiario, perfil);
}
