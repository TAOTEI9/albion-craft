// Rutas mapa a mapa por el mundo abierto de Albion, a pie/montura.
//
// Datos: lib/data/world.json.gz.b64, generado por scripts/build-world-data.mjs
// desde ao-bin-dumps (cluster/world.json). Incluye zonas azules, amarillas,
// rojas y negras de Outlands, pasajes, ciudades reales, Caerleon, Brecilien,
// portales de reino y descansos. NO incluye viaje rápido entre ciudades
// (travelpoints) ni Caminos de Avalon fijos: los Caminos son aleatorios y
// los aporta el usuario como portales registrados con caducidad.
//
// Interfaz documentada en lib/routes.README.md. En el cliente conviene
// llamar a /api/routes para no meter el JSON del mundo en el bundle.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
const datosMundo = JSON.parse(gunzipSync(Buffer.from(readFileSync(join(process.cwd(), "lib", "data", "world.json.gz.b64"), "utf-8"), "base64")).toString("utf-8"));

export type ColorZona = "azul" | "amarilla" | "roja" | "negra";
export type TipoZona =
  | "zona"
  | "outlands"
  | "pasaje"
  | "ciudad-real"
  | "caerleon"
  | "brecilien"
  | "portal-reino"
  | "descanso"
  | "ciudad-inicial";
export type Continente = "real" | "outlands" | "nieblas";

export type Zona = {
  id: string;
  nombre: string;
  color: ColorZona;
  /** Tier de la zona; null en ciudades/portales/descansos (no aplica). */
  tier: number | null;
  tipo: TipoZona;
  continente: Continente;
  bioma: string | null;
  /** Calidad Q1-Q6 de Outlands, si el dato existe. */
  calidad?: string;
  /** Tiene territorio (solo zonas negras de Outlands). */
  territorio: boolean;
};

export type TipoConexion = "salida" | "pasaje" | "portal-reino";
export type ConexionFija = {
  a: string;
  b: string;
  tipo: TipoConexion;
  /** false = solo se puede ir de a hacia b (p. ej. The Underway -> roja). */
  bidireccional: boolean;
};

type DatosMundo = {
  fuente: string;
  generadoEn: string;
  nota: string;
  zonas: Zona[];
  conexiones: ConexionFija[];
};

const DATOS = datosMundo as unknown as DatosMundo;

export const ZONAS: Zona[] = DATOS.zonas;
export const CONEXIONES: ConexionFija[] = DATOS.conexiones;
export const DATOS_MUNDO = {
  fuente: DATOS.fuente,
  generadoEn: DATOS.generadoEn,
  nota: DATOS.nota,
  totalZonas: DATOS.zonas.length,
  totalConexiones: DATOS.conexiones.length,
};

export type ModoRuta = "rapida" | "segura" | "amarillo";
export type VelocidadMontura = "lenta" | "normal" | "rapida";

/**
 * Ritmos orientativos para la estimación de tiempo. No son estadísticas
 * de ninguna montura concreta: el tiempo real depende de la montura, la
 * carga, el camino dentro de cada zona y los enemigos. La UI debe
 * etiquetarlo como estimación y dejar ajustar minutosPorZona.
 */
export const VELOCIDADES: Record<
  VelocidadMontura,
  { etiqueta: string; minutosPorZona: number }
> = {
  lenta: { etiqueta: "Lenta / muy cargado (estimación: 3 min por zona)", minutosPorZona: 3 },
  normal: { etiqueta: "Normal (estimación: 2 min por zona)", minutosPorZona: 2 },
  rapida: { etiqueta: "Rápida / ligera (estimación: 1,25 min por zona)", minutosPorZona: 1.25 },
};

/** Portal de Caminos de Avalon registrado por el usuario. */
export type PortalCaminos = {
  /** Nombre o id de una zona extrema. El portal se usa en ambos sentidos. */
  desde: string;
  hasta: string;
  /** Cuándo caduca: ISO 8601, epoch en ms o Date. */
  caduca: string | number | Date;
  /** Cargas que le quedan; si es 0 el portal se excluye. Opcional. */
  cargas?: number;
};

export type OpcionesRuta = {
  origen: string;
  destino: string;
  modo?: ModoRuta;
  /** Preset de ritmo o directamente minutos por zona. Por defecto "normal". */
  velocidad?: VelocidadMontura | number;
  /** Minutos por zona; tiene prioridad sobre velocidad. */
  minutosPorZona?: number;
  portales?: PortalCaminos[];
  /** Momento de referencia para caducidades (pruebas). Por defecto, ahora. */
  ahora?: string | number | Date;
};

export type PasoRuta = {
  orden: number;
  zona: Zona;
  /** Cómo se llega a esta zona desde la anterior; null en el origen. */
  llegadaPor: {
    tipo: TipoConexion | "caminos";
    desde: string;
    portal?: { desde: string; hasta: string; caduca: string; cargas?: number };
  } | null;
};

export type ResumenRuta = {
  /** Zonas del recorrido, origen y destino incluidos. */
  zonas: number;
  /** Conexiones cruzadas (zonas - 1). */
  pasos: number;
  conteoPorColor: Record<ColorZona, number>;
  zonasRojasONegras: number;
  portalesCaminos: number;
  minutosPorZona: number;
  /** Estimación gruesa: pasos × minutosPorZona. */
  minutosEstimados: number;
  estimacionEtiqueta: string;
};

export type Ruta = {
  pasos: PasoRuta[];
  resumen: ResumenRuta;
  avisos: string[];
};

export type PortalExcluido = {
  portal: { desde: string; hasta: string; caduca: string; cargas?: number };
  motivo: string;
};

export type ResultadoRuta =
  | {
      ok: true;
      origen: Zona;
      destino: Zona;
      modo: ModoRuta;
      /** Ruta elegida (con Caminos solo si ahorra según el modo). */
      ruta: Ruta;
      /** Solo si se pasaron portales válidos y la ruta con Caminos ahorra. */
      rutaConCaminos: Ruta | null;
      /** Ruta sin Caminos cuando hay comparación; null si no existe o no aplica. */
      rutaSinCaminos: Ruta | null;
      /** Ahorro de la ruta con Caminos frente a sin Caminos, si ahorra. */
      ahorro: {
        pasos: number;
        minutosEstimados: number;
        zonasRojasONegras: number;
      } | null;
      portalesExcluidos: PortalExcluido[];
      avisos: string[];
    }
  | {
      ok: false;
      codigo:
        | "zona-no-encontrada"
        | "modo-amarillo-imposible"
        | "sin-ruta"
        | "parametros-invalidos";
      error: string;
      sugerencias?: Zona[];
      portalesExcluidos?: PortalExcluido[];
      avisos: string[];
    };

// ---------------------------------------------------------------- zonas

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const ZONA_POR_ID = new Map(ZONAS.map((z) => [z.id, z]));
const ZONA_POR_NOMBRE = new Map(ZONAS.map((z) => [normalizar(z.nombre), z]));

/** Zona por id exacto o por nombre exacto (sin distinguir mayúsculas/acentos). */
export function obtenerZona(nombreOId: string): Zona | null {
  if (typeof nombreOId !== "string") return null;
  return ZONA_POR_ID.get(nombreOId) ?? ZONA_POR_NOMBRE.get(normalizar(nombreOId)) ?? null;
}

const PRIORIDAD_TIPO: Record<TipoZona, number> = {
  "ciudad-real": 0,
  caerleon: 1,
  brecilien: 2,
  "portal-reino": 3,
  descanso: 4,
  "ciudad-inicial": 5,
  zona: 6,
  outlands: 6,
  pasaje: 7,
};

/**
 * Autocompletado de mapas. Sin texto devuelve los destinos principales
 * (ciudades, Caerleon, Brecilien, portales, descansos) para arrancar la UI.
 */
export function buscarZonas(busqueda: string, limite = 10): Zona[] {
  const max = Math.min(50, Math.max(1, Math.floor(limite) || 10));
  const q = normalizar(busqueda ?? "");
  if (!q) {
    return [...ZONAS]
      .filter((z) => PRIORIDAD_TIPO[z.tipo] <= 5)
      .sort(
        (a, b) =>
          PRIORIDAD_TIPO[a.tipo] - PRIORIDAD_TIPO[b.tipo] ||
          a.nombre.localeCompare(b.nombre, "es"),
      )
      .slice(0, max);
  }
  const puntuadas: { zona: Zona; puntos: number }[] = [];
  for (const zona of ZONAS) {
    const nombre = normalizar(zona.nombre);
    let puntos: number | null = null;
    if (nombre === q) puntos = 0;
    else if (nombre.startsWith(q)) puntos = 1;
    else if (nombre.split(/[\s'-]+/).some((palabra) => palabra.startsWith(q))) puntos = 2;
    else if (nombre.includes(q)) puntos = 3;
    if (puntos !== null) puntuadas.push({ zona, puntos });
  }
  return puntuadas
    .sort(
      (a, b) =>
        a.puntos - b.puntos ||
        PRIORIDAD_TIPO[a.zona.tipo] - PRIORIDAD_TIPO[b.zona.tipo] ||
        a.zona.nombre.localeCompare(b.zona.nombre, "es"),
    )
    .slice(0, max)
    .map((p) => p.zona);
}

// ---------------------------------------------------------------- grafo

type Arista = {
  desdeId: string;
  hastaId: string;
  tipo: TipoConexion | "caminos";
  portal?: { desde: string; hasta: string; caducaMs: number; cargas?: number };
};

const ADYACENCIA_FIJA = new Map<string, Arista[]>(ZONAS.map((z) => [z.id, []]));
for (const conexion of CONEXIONES) {
  ADYACENCIA_FIJA.get(conexion.a)?.push({
    desdeId: conexion.a,
    hastaId: conexion.b,
    tipo: conexion.tipo,
  });
  if (conexion.bidireccional)
    ADYACENCIA_FIJA.get(conexion.b)?.push({
      desdeId: conexion.b,
      hastaId: conexion.a,
      tipo: conexion.tipo,
    });
}

const esPeligrosa = (zona: Zona) => zona.color === "roja" || zona.color === "negra";

/**
 * Coste lexicográfico de entrar en una zona según el modo:
 * - rapida: menos pasos; a igualdad, menos zonas peligrosas.
 * - segura: menos zonas rojas/negras (un portal de Caminos cuenta como
 *   peligrosa, es full loot); a igualdad, menos pasos.
 * - amarillo: solo azul/amarilla (se filtra antes); menos pasos.
 * El color del origen no cuenta: ya estás ahí.
 */
function costeEntrada(modo: ModoRuta, destino: Zona, arista: Arista): number[] {
  const peligrosas = (esPeligrosa(destino) ? 1 : 0) + (arista.tipo === "caminos" ? 1 : 0);
  const amarillas = destino.color === "amarilla" ? 1 : 0;
  if (modo === "segura") return [peligrosas, 1, amarillas];
  if (modo === "amarillo") return [1, amarillas];
  return [1, peligrosas, amarillas];
}

const compararCoste = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};
const sumarCoste = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] ?? 0));

function dijkstra(
  origen: Zona,
  destino: Zona,
  modo: ModoRuta,
  aristasExtra: Arista[],
): { camino: { zona: Zona; arista: Arista | null }[]; coste: number[] } | null {
  const permitida = (zona: Zona) =>
    modo !== "amarillo" || zona.color === "azul" || zona.color === "amarilla";
  if (!permitida(origen) || !permitida(destino)) return null;

  const extraPorOrigen = new Map<string, Arista[]>();
  for (const arista of aristasExtra) {
    const lista = extraPorOrigen.get(arista.desdeId) ?? [];
    lista.push(arista);
    extraPorOrigen.set(arista.desdeId, lista);
  }

  const coste = new Map<string, number[]>([[origen.id, [0, 0, 0]]]);
  const anterior = new Map<string, { desdeId: string; arista: Arista }>();
  const visitadas = new Set<string>();
  // Montón binario mínimo por coste lexicográfico.
  const monton: { id: string; coste: number[] }[] = [{ id: origen.id, coste: [0, 0, 0] }];
  const empujar = (item: { id: string; coste: number[] }) => {
    monton.push(item);
    let i = monton.length - 1;
    while (i > 0) {
      const padre = Math.floor((i - 1) / 2);
      if (compararCoste(monton[i].coste, monton[padre].coste) >= 0) break;
      [monton[i], monton[padre]] = [monton[padre], monton[i]];
      i = padre;
    }
  };
  const sacar = () => {
    const cima = monton[0];
    const ultimo = monton.pop()!;
    if (monton.length > 0) {
      monton[0] = ultimo;
      let i = 0;
      for (;;) {
        const izq = 2 * i + 1;
        const der = izq + 1;
        let menor = i;
        if (izq < monton.length && compararCoste(monton[izq].coste, monton[menor].coste) < 0)
          menor = izq;
        if (der < monton.length && compararCoste(monton[der].coste, monton[menor].coste) < 0)
          menor = der;
        if (menor === i) break;
        [monton[i], monton[menor]] = [monton[menor], monton[i]];
        i = menor;
      }
    }
    return cima;
  };

  while (monton.length > 0) {
    const actual = sacar();
    if (visitadas.has(actual.id)) continue;
    if (compararCoste(actual.coste, coste.get(actual.id) ?? actual.coste) > 0) continue;
    visitadas.add(actual.id);
    if (actual.id === destino.id) break;
    const aristas = [
      ...(ADYACENCIA_FIJA.get(actual.id) ?? []),
      ...(extraPorOrigen.get(actual.id) ?? []),
    ];
    for (const arista of aristas) {
      // En modo amarillo los Caminos no valen: son full loot, no zona amarilla.
      if (modo === "amarillo" && arista.tipo === "caminos") continue;
      const zonaDestino = ZONA_POR_ID.get(arista.hastaId);
      if (!zonaDestino || !permitida(zonaDestino) || visitadas.has(zonaDestino.id)) continue;
      const nuevoCoste = sumarCoste(actual.coste, costeEntrada(modo, zonaDestino, arista));
      const conocido = coste.get(zonaDestino.id);
      if (!conocido || compararCoste(nuevoCoste, conocido) < 0) {
        coste.set(zonaDestino.id, nuevoCoste);
        anterior.set(zonaDestino.id, { desdeId: actual.id, arista });
        empujar({ id: zonaDestino.id, coste: nuevoCoste });
      }
    }
  }

  if (!coste.has(destino.id)) return null;
  const camino: { zona: Zona; arista: Arista | null }[] = [];
  let idActual: string | undefined = destino.id;
  while (idActual) {
    const pasoAnterior = anterior.get(idActual);
    camino.unshift({
      zona: ZONA_POR_ID.get(idActual)!,
      arista: pasoAnterior?.arista ?? null,
    });
    idActual = pasoAnterior?.desdeId;
  }
  return { camino, coste: coste.get(destino.id)! };
}

// ---------------------------------------------------------------- ruta

const NOTA_BRECILIEN =
  "Brecilien no tiene conexión fija a montura con el resto del mundo: se llega " +
  "cruzando las Nieblas (buscando el portal que aparece en las Nieblas) o con el " +
  "planificador de viajes de la ciudad. Si tienes un portal de Caminos registrado " +
  "desde/hacia su zona, añádelo y la ruta lo tendrá en cuenta.";

function formatearDuracion(minutos: number): string {
  if (minutos < 1) return "menos de 1 min";
  if (minutos < 60) return `${Math.round(minutos)} min`;
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function construirRuta(
  resultado: NonNullable<ReturnType<typeof dijkstra>>,
  minutosPorZona: number,
  ahoraMs: number,
): Ruta {
  const pasos: PasoRuta[] = resultado.camino.map((paso, i) => ({
    orden: i,
    zona: paso.zona,
    llegadaPor: paso.arista
      ? {
          tipo: paso.arista.tipo,
          desde: ZONA_POR_ID.get(paso.arista.desdeId)?.nombre ?? paso.arista.desdeId,
          ...(paso.arista.portal
            ? {
                portal: {
                  desde: paso.arista.portal.desde,
                  hasta: paso.arista.portal.hasta,
                  caduca: new Date(paso.arista.portal.caducaMs).toISOString(),
                  ...(paso.arista.portal.cargas !== undefined
                    ? { cargas: paso.arista.portal.cargas }
                    : {}),
                },
              }
            : {}),
        }
      : null,
  }));

  const conteoPorColor: Record<ColorZona, number> = {
    azul: 0,
    amarilla: 0,
    roja: 0,
    negra: 0,
  };
  for (const paso of pasos) conteoPorColor[paso.zona.color]++;
  const portalesCaminos = pasos.filter((p) => p.llegadaPor?.tipo === "caminos").length;
  const totalPasos = Math.max(0, pasos.length - 1);
  const minutosEstimados = Math.round(totalPasos * minutosPorZona * 10) / 10;

  const avisos: string[] = [];
  const peligrosas = conteoPorColor.roja + conteoPorColor.negra;
  if (peligrosas > 0)
    avisos.push(
      `Full loot: la ruta cruza ${peligrosas} zona${peligrosas === 1 ? "" : "s"} ` +
        `roja${conteoPorColor.roja === 1 ? "" : "s"}/negra${conteoPorColor.negra === 1 ? "" : "s"} ` +
        `(${conteoPorColor.roja} roja${conteoPorColor.roja === 1 ? "" : "s"}, ` +
        `${conteoPorColor.negra} negra${conteoPorColor.negra === 1 ? "" : "s"}): ` +
        "si te matan ahí pierdes todo el equipo y la carga.",
    );
  if (portalesCaminos > 0)
    avisos.push(
      "Los Caminos de Avalon también son full loot: dentro del portal puedes perder " +
        "todo el equipo y la carga, igual que en zona negra.",
    );
  if (conteoPorColor.amarilla > 0 && peligrosas === 0 && portalesCaminos === 0)
    avisos.push(
      "Zonas amarillas: te pueden tumbar y robarte parte de la carga, pero no pierdes el equipo.",
    );
  const portalesReino = pasos.filter((p) => p.llegadaPor?.tipo === "portal-reino");
  for (const paso of portalesReino)
    avisos.push(
      `La ruta usa el portal de reino (${paso.llegadaPor!.desde} → ${paso.zona.nombre}): ` +
        "sales a Outlands, zona negra full loot en cuanto dejas la ciudad portal.",
    );
  const pasajes = pasos.filter((p) => p.zona.tipo === "pasaje");
  if (pasajes.length > 0)
    avisos.push(
      `La ruta pasa por pasaje${pasajes.length === 1 ? "" : "s"} subterráneo${pasajes.length === 1 ? "" : "s"}: ` +
        pasajes.map((p) => p.zona.nombre).join(", ") +
        ".",
    );
  // Caducidad de los portales usados frente al viaje estimado.
  for (const paso of pasos) {
    if (paso.llegadaPor?.tipo !== "caminos" || !paso.llegadaPor.portal) continue;
    const caducaMs = new Date(paso.llegadaPor.portal.caduca).getTime();
    const llegadaAlPortalMs = ahoraMs + Math.max(0, paso.orden - 1) * minutosPorZona * 60000;
    const finViajeMs = ahoraMs + minutosEstimados * 60000;
    const nombrePortal = `${paso.llegadaPor.portal.desde} ↔ ${paso.llegadaPor.portal.hasta}`;
    if (caducaMs <= llegadaAlPortalMs)
      avisos.push(
        `Ojo: el portal ${nombrePortal} caduca en ${formatearDuracion((caducaMs - ahoraMs) / 60000)} ` +
          "y, según la estimación, puede haber caducado antes de que llegues a él.",
      );
    else if (caducaMs <= finViajeMs)
      avisos.push(
        `El portal ${nombrePortal} caduca en ${formatearDuracion((caducaMs - ahoraMs) / 60000)}, ` +
          "durante el viaje estimado: lo cruzarías a tiempo según la estimación, pero no cuentes con él para volver.",
      );
  }

  return {
    pasos,
    resumen: {
      zonas: pasos.length,
      pasos: totalPasos,
      conteoPorColor,
      zonasRojasONegras: peligrosas,
      portalesCaminos,
      minutosPorZona,
      minutosEstimados,
      estimacionEtiqueta:
        `Estimación: ${totalPasos} pasos × ${String(minutosPorZona).replace(".", ",")} min/zona ` +
        `≈ ${formatearDuracion(minutosEstimados)}. El tiempo real depende de la montura, ` +
        "la carga y el camino dentro de cada zona.",
    },
    avisos,
  };
}

function resolverMinutosPorZona(opciones: OpcionesRuta): number | null {
  let minutos: number;
  if (opciones.minutosPorZona !== undefined) minutos = Number(opciones.minutosPorZona);
  else if (typeof opciones.velocidad === "number") minutos = opciones.velocidad;
  else if (opciones.velocidad && opciones.velocidad in VELOCIDADES)
    minutos = VELOCIDADES[opciones.velocidad].minutosPorZona;
  else if (opciones.velocidad === undefined) minutos = VELOCIDADES.normal.minutosPorZona;
  else return null;
  if (!Number.isFinite(minutos) || minutos < 0.1 || minutos > 15) return null;
  return minutos;
}

const aMs = (valor: string | number | Date | undefined): number =>
  valor === undefined ? Date.now() : new Date(valor).getTime();

export function calcularRuta(opciones: OpcionesRuta): ResultadoRuta {
  const modo: ModoRuta = opciones.modo ?? "segura";
  if (!["rapida", "segura", "amarillo"].includes(modo))
    return {
      ok: false,
      codigo: "parametros-invalidos",
      error: `Modo no válido: ${String(opciones.modo)}. Usa rapida, segura o amarillo.`,
      avisos: [],
    };
  const minutosPorZona = resolverMinutosPorZona(opciones);
  if (minutosPorZona === null)
    return {
      ok: false,
      codigo: "parametros-invalidos",
      error:
        "Velocidad no válida: usa lenta, normal, rapida o minutos por zona entre 0,1 y 15.",
      avisos: [],
    };
  const ahoraMs = aMs(opciones.ahora);
  if (!Number.isFinite(ahoraMs))
    return {
      ok: false,
      codigo: "parametros-invalidos",
      error: "Fecha de referencia (ahora) no válida.",
      avisos: [],
    };

  const origen = obtenerZona(opciones.origen);
  const destino = obtenerZona(opciones.destino);
  if (!origen || !destino) {
    const falta = !origen ? opciones.origen : opciones.destino;
    return {
      ok: false,
      codigo: "zona-no-encontrada",
      error: `No conozco el mapa «${falta}». Elige uno de las sugerencias o revisa el nombre.`,
      sugerencias: buscarZonas(String(falta ?? ""), 5),
      avisos: [],
    };
  }

  // Portales de Caminos del usuario: validar y convertir en aristas extra.
  const portalesExcluidos: PortalExcluido[] = [];
  const aristasCaminos: Arista[] = [];
  const avisosGenerales: string[] = [];
  for (const portal of opciones.portales ?? []) {
    const caducaMs = aMs(portal.caduca);
    const resumenPortal = {
      desde: String(portal.desde),
      hasta: String(portal.hasta),
      caduca: Number.isFinite(caducaMs)
        ? new Date(caducaMs).toISOString()
        : String(portal.caduca),
      ...(portal.cargas !== undefined ? { cargas: portal.cargas } : {}),
    };
    const excluir = (motivo: string) => portalesExcluidos.push({ portal: resumenPortal, motivo });
    const zonaDesde = obtenerZona(portal.desde);
    const zonaHasta = obtenerZona(portal.hasta);
    if (!zonaDesde || !zonaHasta) {
      excluir(`Mapa no conocido: «${!zonaDesde ? portal.desde : portal.hasta}».`);
      continue;
    }
    if (zonaDesde.id === zonaHasta.id) {
      excluir("El portal empieza y termina en la misma zona.");
      continue;
    }
    if (!Number.isFinite(caducaMs)) {
      excluir("Fecha de caducidad no válida.");
      continue;
    }
    if (caducaMs <= ahoraMs) {
      excluir(
        `Caducó hace ${formatearDuracion((ahoraMs - caducaMs) / 60000)}: no se usa.`,
      );
      continue;
    }
    if (portal.cargas !== undefined && (!Number.isFinite(portal.cargas) || portal.cargas <= 0)) {
      excluir("Sin cargas: no se puede cruzar.");
      continue;
    }
    const info = {
      desde: zonaDesde.nombre,
      hasta: zonaHasta.nombre,
      caducaMs,
      ...(portal.cargas !== undefined ? { cargas: portal.cargas } : {}),
    };
    aristasCaminos.push(
      { desdeId: zonaDesde.id, hastaId: zonaHasta.id, tipo: "caminos", portal: info },
      { desdeId: zonaHasta.id, hastaId: zonaDesde.id, tipo: "caminos", portal: info },
    );
    if (caducaMs - ahoraMs < 60 * 60000)
      avisosGenerales.push(
        `El portal ${zonaDesde.nombre} ↔ ${zonaHasta.nombre} caduca en ` +
          `${formatearDuracion((caducaMs - ahoraMs) / 60000)} (menos de 1 h).`,
      );
  }
  if (portalesExcluidos.length > 0)
    avisosGenerales.push(
      `${portalesExcluidos.length} portal${portalesExcluidos.length === 1 ? "" : "es"} ` +
        "registrado" +
        `${portalesExcluidos.length === 1 ? "" : "s"} no se ha${portalesExcluidos.length === 1 ? "" : "n"} usado (ver portalesExcluidos).`,
    );

  const sinCaminos = dijkstra(origen, destino, modo, []);
  const conCaminos =
    aristasCaminos.length > 0 && modo !== "amarillo"
      ? dijkstra(origen, destino, modo, aristasCaminos)
      : null;
  if (aristasCaminos.length > 0 && modo === "amarillo")
    avisosGenerales.push(
      "En modo amarillo no se usan portales de Caminos: los Caminos son full loot, no zona amarilla.",
    );

  const rutaSin = sinCaminos ? construirRuta(sinCaminos, minutosPorZona, ahoraMs) : null;
  const rutaCon = conCaminos ? construirRuta(conCaminos, minutosPorZona, ahoraMs) : null;
  const ahorra =
    rutaCon !== null &&
    (rutaSin === null || compararCoste(conCaminos!.coste, sinCaminos!.coste) < 0);

  if (rutaCon && ahorra) {
    if (!rutaSin)
      avisosGenerales.push(
        "Sin el portal de Caminos no hay ruta fija entre estos mapas: la única ruta es por Caminos.",
      );
    return {
      ok: true,
      origen,
      destino,
      modo,
      ruta: rutaCon,
      rutaConCaminos: rutaCon,
      rutaSinCaminos: rutaSin,
      ahorro: rutaSin
        ? {
            pasos: rutaSin.resumen.pasos - rutaCon.resumen.pasos,
            minutosEstimados:
              Math.round(
                (rutaSin.resumen.minutosEstimados - rutaCon.resumen.minutosEstimados) * 10,
              ) / 10,
            zonasRojasONegras:
              rutaSin.resumen.zonasRojasONegras - rutaCon.resumen.zonasRojasONegras,
          }
        : null,
      portalesExcluidos,
      avisos: avisosGenerales,
    };
  }

  if (rutaSin) {
    if (rutaCon)
      avisosGenerales.push(
        "Con los portales registrados no ahorras en este modo: se devuelve la ruta fija sin Caminos.",
      );
    return {
      ok: true,
      origen,
      destino,
      modo,
      ruta: rutaSin,
      rutaConCaminos: null,
      rutaSinCaminos: aristasCaminos.length > 0 ? rutaSin : null,
      ahorro: null,
      portalesExcluidos,
      avisos: avisosGenerales,
    };
  }

  // Sin ruta: error claro, distinguiendo el modo amarillo y Brecilien.
  const tocaNieblas = origen.continente === "nieblas" || destino.continente === "nieblas";
  const avisos = [...avisosGenerales];
  if (tocaNieblas) avisos.push(NOTA_BRECILIEN);
  if (modo === "amarillo") {
    const extremoPeligroso = esPeligrosa(origen) ? origen : esPeligrosa(destino) ? destino : null;
    const hayRutaFija = dijkstra(origen, destino, "rapida", []) !== null;
    return {
      ok: false,
      codigo: "modo-amarillo-imposible",
      error: extremoPeligroso
        ? `Modo amarillo imposible: ${extremoPeligroso.nombre} es zona ${extremoPeligroso.color} ` +
          "(full loot), así que ninguna ruta solo azul/amarilla puede llegar ahí."
        : hayRutaFija
          ? `No hay ruta solo por zonas azules/amarillas de ${origen.nombre} a ${destino.nombre}: ` +
            "toda ruta fija cruza al menos una zona roja o negra. Prueba el modo segura."
          : `No hay conexión fija de ${origen.nombre} a ${destino.nombre}, ` +
            "así que tampoco la hay solo por zonas azules/amarillas.",
      portalesExcluidos,
      avisos,
    };
  }
  return {
    ok: false,
    codigo: "sin-ruta",
    error:
      `No hay ruta fija a montura de ${origen.nombre} a ${destino.nombre}` +
      (aristasCaminos.length > 0 ? ", ni siquiera con los portales registrados." : "."),
    portalesExcluidos,
    avisos,
  };
}
