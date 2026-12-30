export type NivelRama = { rama: string; maestria: number; especializacion: string; nivelSpec: number };

export type Perfil = {
  servidor: "europe" | "americas" | "asia";
  premium: boolean;
  capital: number;
  focoDisponible: number;
  usarFoco: boolean;
  tarifaEstacion: number;
  lugarCrafteo: "ciudad-bono" | "ciudad-normal" | "ho";
  ciudadNormal: string;
  tieneHO: boolean;
  mapaHO: string;
  poderHO: number;
  tarifaHO: number;
  /** Edad máxima de precios en horas; 0 = sin filtro. Defecto 24. */
  edadMaxHoras: number;
  /** Valorar el equipo por la calidad esperada al craftear (defecto sí);
   *  en falso, cálculo conservador a calidad Normal. */
  calidadEsperada: boolean;
  niveles: NivelRama[];
};

export const PERFIL_POR_DEFECTO: Perfil = {
  servidor: "europe",
  premium: true,
  capital: 1000000,
  focoDisponible: 10000,
  usarFoco: true,
  tarifaEstacion: 500,
  lugarCrafteo: "ciudad-bono",
  ciudadNormal: "Lymhurst",
  tieneHO: false,
  mapaHO: "",
  poderHO: 1,
  tarifaHO: 500,
  edadMaxHoras: 24,
  calidadEsperada: true,
  niveles: [],
};

export function normalizarPerfil(input: unknown): Perfil {
  const p = (input ?? {}) as Partial<Perfil>;
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    servidor: ["europe", "americas", "asia"].includes(p.servidor as string) ? (p.servidor as Perfil["servidor"]) : "europe",
    premium: p.premium !== false,
    capital: num(p.capital, PERFIL_POR_DEFECTO.capital, 0, 1e12),
    focoDisponible: num(p.focoDisponible, 10000, 0, 30000),
    usarFoco: p.usarFoco !== false,
    tarifaEstacion: num(p.tarifaEstacion, 500, 0, 100000),
    lugarCrafteo: ["ciudad-bono", "ciudad-normal", "ho"].includes(p.lugarCrafteo as string)
      ? (p.lugarCrafteo as Perfil["lugarCrafteo"])
      : "ciudad-bono",
    ciudadNormal: String(p.ciudadNormal ?? "Lymhurst").slice(0, 40),
    tieneHO: p.tieneHO === true,
    mapaHO: String(p.mapaHO ?? "").slice(0, 60),
    poderHO: num(p.poderHO, 1, 1, 9),
    tarifaHO: num(p.tarifaHO, 500, 0, 100000),
    edadMaxHoras: num(p.edadMaxHoras, 24, 0, 24 * 30),
    calidadEsperada: p.calidadEsperada !== false,
    niveles: Array.isArray(p.niveles)
      ? p.niveles.slice(0, 60).map((n) => ({
          rama: String((n as NivelRama)?.rama ?? "").slice(0, 60),
          maestria: num((n as NivelRama)?.maestria, 0, 0, 100),
          especializacion: String((n as NivelRama)?.especializacion ?? "").slice(0, 60),
          nivelSpec: num((n as NivelRama)?.nivelSpec, 0, 0, 100),
        }))
      : [],
  };
}
