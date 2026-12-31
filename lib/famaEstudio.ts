// Fama necesaria por nivel en los nodos de crafteo del Destiny Board.
//
// La tabla base es la de una rama de armas (p. ej. Sword Crafter):
// 14.424 de fama para el nivel 1 y 12.879.472 de 0 a 100. Las demás
// ramas de equipo usan la misma curva escalada según el tamaño del nodo:
// armadura de pecho, bolsas, herramientas y equipo de recolección a la
// mitad; cascos, botas, capas y mano secundaria a la cuarta parte
// (redondeando cada nivel, como hace el juego: Cape Tailor suma
// 3.219.897). Cocina y alquimia (Chef/Alchemist) tienen su propia curva:
// 406 para el nivel 1 y 458.628 de 0 a 100.
//
// Valores contrastados con los datos del Destiny Board del juego
// (achievements.xml vía ao-bin-dumps) en diciembre de 2026.
const FAMA_ARMAS = [
  14424, 14934, 15464, 16014, 16582, 17170, 17780, 18410, 19064, 19740,
  20440, 21166, 21918, 22694, 23500, 24334, 25198, 26092, 27018, 27976,
  28970, 29996, 31062, 32164, 33304, 34486, 35710, 36978, 38290, 39648,
  41056, 42512, 44020, 45582, 47200, 48876, 50610, 52406, 54266, 56190,
  58184, 60250, 62388, 64602, 66894, 69268, 71726, 74270, 76906, 79634,
  82460, 85386, 88416, 91554, 94804, 98168, 101650, 105258, 108992, 112860,
  116866, 121012, 125306, 129752, 134356, 139124, 144062, 149174, 154466, 159948,
  165624, 171500, 177586, 183888, 190414, 197170, 204166, 211412, 218914, 226682,
  234726, 243054, 251680, 260610, 269858, 279434, 289350, 299618, 310250, 321258,
  332658, 344462, 356686, 369342, 382448, 396020, 410072, 424624, 439692, 455294,
];

const FAMA_CHEF = [
  406, 430, 456, 482, 510, 538, 566, 596, 628, 660,
  694, 728, 762, 800, 836, 876, 916, 956, 1000, 1042,
  1088, 1134, 1182, 1232, 1284, 1336, 1390, 1446, 1502, 1562,
  1622, 1686, 1750, 1816, 1884, 1956, 2028, 2102, 2180, 2258,
  2340, 2424, 2510, 2598, 2688, 2782, 2878, 2978, 3080, 3184,
  3292, 3404, 3516, 3634, 3754, 3878, 4006, 4136, 4270, 4408,
  4550, 4696, 4846, 5000, 5158, 5320, 5488, 5658, 5834, 6016,
  6202, 6392, 6588, 6790, 6996, 7208, 7426, 7650, 7880, 8114,
  8356, 8606, 8860, 9122, 9392, 9668, 9950, 10240, 10540, 10846,
  11160, 11482, 11812, 12152, 12500, 12858, 13224, 13600, 13986, 14382,
];

// Escala de cada categoría respecto a la rama de armas. Las categorías
// que no aparecen son ramas de armas (escala 1).
const ESCALA: Record<string, number> = {
  plate_armor: 0.5, leather_armor: 0.5, cloth_armor: 0.5,
  bag: 0.5, tools: 0.5, gatherergear: 0.5,
  plate_helmet: 0.25, leather_helmet: 0.25, cloth_helmet: 0.25,
  plate_shoes: 0.25, leather_shoes: 0.25, cloth_shoes: 0.25,
  cape: 0.25, offhand: 0.25,
};

const nivelValido = (n: number) => Math.min(100, Math.max(0, Math.round(Number(n) || 0)));

/**
 * Fama que falta para pasar de `nivelActual` a `nivelObjetivo` en la
 * maestría de la rama. Si el objetivo no supera el nivel actual, 0.
 * No descuenta la fama parcial ya ganada dentro del nivel en curso:
 * el jugador solo dice su nivel, así que se asume que acaba de subir.
 */
export function famaEntreNiveles(categoria: string, nivelActual: number, nivelObjetivo: number): number {
  const desde = nivelValido(nivelActual);
  const hasta = nivelValido(nivelObjetivo);
  if (hasta <= desde) return 0;
  if (categoria === "food" || categoria === "potion") {
    return FAMA_CHEF.slice(desde, hasta).reduce((s, f) => s + f, 0);
  }
  const escala = ESCALA[categoria] ?? 1;
  return FAMA_ARMAS.slice(desde, hasta).reduce((s, f) => s + Math.round(f * escala), 0);
}
