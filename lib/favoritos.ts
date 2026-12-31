// Favoritos y avisos de precio guardados SOLO en el dispositivo
// (localStorage), sin cuenta ni servidor, igual que el perfil. El aviso
// se comprueba al abrir la web y en cada refresco con la web abierta;
// sin la web abierta no hay aviso en segundo plano.

export const CLAVE_FAVORITOS = "albion-craft:favoritos";

export type Favorito = {
  id: string;
  nombreEs: string;
  tier: number;
  enchant: number;
  /** Avisar cuando el beneficio/ud supere esto; null = sin aviso. */
  umbral: number | null;
};

export function leerFavoritos(): Favorito[] {
  try {
    const bruto = window.localStorage.getItem(CLAVE_FAVORITOS);
    if (!bruto) return [];
    const datos = JSON.parse(bruto) as { favoritos?: unknown };
    if (!Array.isArray(datos.favoritos)) return [];
    return datos.favoritos
      .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null)
      .filter((f) => typeof f.id === "string" && f.id.length > 0)
      .map((f) => ({
        id: f.id as string,
        nombreEs: typeof f.nombreEs === "string" ? f.nombreEs : (f.id as string),
        tier: Number(f.tier) || 0,
        enchant: Number(f.enchant) || 0,
        umbral: typeof f.umbral === "number" && Number.isFinite(f.umbral) ? f.umbral : null,
      }));
  } catch {
    return [];
  }
}

export function guardarFavoritos(favoritos: Favorito[]) {
  try {
    window.localStorage.setItem(
      CLAVE_FAVORITOS,
      JSON.stringify({ favoritos, version: 1 }),
    );
  } catch {
    // Si el navegador bloquea localStorage, valen solo para esta visita.
  }
}
