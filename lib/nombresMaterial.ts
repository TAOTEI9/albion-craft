// Nombres en español de materiales que no están en la base de
// crafteables (ingredientes, hierbas, recursos brutos, tokens…).
// Sin esto salían en inglés o como código: worm, bread, comfrey,
// questitem token avalon, alchemy rare eagle…
const NOMBRES: Record<string, string> = {
  // Ingredientes y granja
  TURNIP: "Nabo", MEAT: "Carne", WHEAT: "Trigo", MILK: "Leche", EGG: "Huevo",
  POTATO: "Patata", CABBAGE: "Col", CORN: "Maíz", PUMPKIN: "Calabaza",
  BEET: "Remolacha", CARROT: "Zanahoria", BEAN: "Judía", CHICKEN: "Pollo",
  GOAT: "Cabra", GOOSE: "Ganso", SHEEP: "Oveja", PIG: "Cerdo", COW: "Vaca",
  FISH: "Pescado", HERB: "Hierba", MUSHROOM: "Seta", FLOUR: "Harina",
  BUTTER: "Mantequilla", CHEESE: "Queso", BREAD: "Pan",
  // Hierbas de alquimia
  AGARIC: "Agárico", BURDOCK: "Bardana", COMFREY: "Consuelda",
  TEASEL: "Cardo", FOXGLOVE: "Digital", MULLEIN: "Gordolobo", YARROW: "Milenrama",
  // Pesca y cocina especial
  WORM: "Lombriz", SEAWEED: "Algas", FISHCHOPS: "Trozos de pescado",
  QUESTITEM_TOKEN_AVALON: "Energía avaloniana",
  SKILLBOOK_STANDARD: "Libro de conocimiento",
  FARM_DRAKE_BABY: "Cría de draco",
  // Recursos brutos y refinados bajos
  FIBER: "Fibra", HIDE: "Cuero bruto", ORE: "Mineral", ROCK: "Piedra",
  WOOD: "Troncos", CLOTH: "Tela", LEATHER: "Cuero", METALBAR: "Lingote",
  PLANKS: "Tablas", STONEBLOCK: "Bloque de piedra",
  // Extractos y salsas (el nivel va en el id)
  ALCHEMY_EXTRACT_LEVEL1: "Extracto arcano básico",
  ALCHEMY_EXTRACT_LEVEL2: "Extracto arcano refinado",
  ALCHEMY_EXTRACT_LEVEL3: "Extracto arcano puro",
  FISHSAUCE_LEVEL1: "Salsa de pescado básica",
  FISHSAUCE_LEVEL2: "Salsa de pescado extravagante",
  FISHSAUCE_LEVEL3: "Salsa de pescado especial",
  // Ingredientes raros de alquimia
  ALCHEMY_RARE_DIREBEAR: "Pata de oso terrible",
  ALCHEMY_RARE_DRAGONAREA: "Escama de dragón",
  ALCHEMY_RARE_EAGLE: "Pluma rara de águila",
  ALCHEMY_RARE_ELEMENTAL: "Corazón elemental",
  ALCHEMY_RARE_ENT: "Raíz de ent",
  ALCHEMY_RARE_IMP: "Cuerno de diablillo",
  ALCHEMY_RARE_PANTHER: "Garra de pantera",
  ALCHEMY_RARE_WEREWOLF: "Colmillo de hombre lobo",
  // Peces raros
  FISH_FRESHWATER_AVALON_RARE: "Pez raro de Avalon",
  FISH_FRESHWATER_DRAGON_AREA_RARE: "Pez raro de zona de dragones",
  FISH_FRESHWATER_FOREST_RARE: "Pez raro de bosque",
  FISH_FRESHWATER_HIGHLANDS_RARE: "Pez raro de tierras altas",
  FISH_FRESHWATER_MOUNTAIN_RARE: "Pez raro de montaña",
  FISH_FRESHWATER_STEPPE_RARE: "Pez raro de estepa",
  FISH_FRESHWATER_SWAMP_RARE: "Pez raro de pantano",
  FISH_SALTWATER_ALL_RARE: "Pez raro de agua salada",
};

const FACCIONES: Record<string, string> = {
  AVALON: "avaloniano", CRYSTAL: "de cristal", HELL: "infernal",
  KEEPER: "de guardián", MORGANA: "de Morgana", UNDEAD: "de no muerto",
  FEY: "feérico", DRAGON: "de dragón",
};

/** Nombre legible en español de un material a partir de su id. */
export function nombreMaterialEs(id: string, nombreEs?: string | null): string {
  if (nombreEs) return nombreEs;
  const sinTier = id.replace(/^T\d+_/, "").replace(/@\d+$/, "");
  if (NOMBRES[sinTier]) return NOMBRES[sinTier];
  const base = sinTier.replace(/_LEVEL\d+$/, "");
  if (NOMBRES[base]) return NOMBRES[base];
  if (base.startsWith("ARTEFACT_")) {
    const resto = base.slice(9).split("_");
    const faccion = FACCIONES[resto[resto.length - 1]];
    const pieza = (faccion ? resto.slice(0, -1) : resto).join(" ").toLowerCase();
    return `Artefacto ${pieza}${faccion ? ` ${faccion}` : ""}`;
  }
  return base.replace(/_/g, " ").toLowerCase();
}
