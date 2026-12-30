import { NextResponse } from "next/server";
import {
  buscarZonas,
  calcularRuta,
  DATOS_MUNDO,
  type ModoRuta,
  type PortalCaminos,
  type ResultadoRuta,
  type VelocidadMontura,
} from "@/lib/routes";

// Rutas mapa a mapa (ver lib/routes.README.md):
//   GET  /api/routes?buscar=dark            -> autocompletado de mapas
//   GET  /api/routes?origen=Bridgewatch&destino=Caerleon&modo=segura&velocidad=normal
//   POST /api/routes  { origen, destino, modo, velocidad, minutosPorZona,
//                       portales: [{ desde, hasta, caduca, cargas }] }
// La sesión la exige el middleware, como en el resto de la API.

const MODOS: ModoRuta[] = ["rapida", "segura", "amarillo"];
const VELOCIDADES: VelocidadMontura[] = ["lenta", "normal", "rapida"];

function respuesta(resultado: ResultadoRuta) {
  if (resultado.ok) return NextResponse.json(resultado);
  const estado =
    resultado.codigo === "zona-no-encontrada"
      ? 404
      : resultado.codigo === "parametros-invalidos"
        ? 400
        : 422; // sin-ruta / modo-amarillo-imposible: petición válida, ruta imposible
  return NextResponse.json(resultado, { status: estado });
}

function parsearModo(valor: unknown): ModoRuta | null {
  if (valor === undefined || valor === null || valor === "") return "segura";
  return MODOS.includes(valor as ModoRuta) ? (valor as ModoRuta) : null;
}

function parsearVelocidad(
  valor: unknown,
): VelocidadMontura | number | undefined | null {
  if (valor === undefined || valor === null || valor === "") return undefined;
  if (typeof valor === "number") return valor;
  if (VELOCIDADES.includes(valor as VelocidadMontura)) return valor as VelocidadMontura;
  const numero = Number(String(valor).replace(",", "."));
  return Number.isFinite(numero) ? numero : null;
}

const errorParametros = (error: string) =>
  NextResponse.json(
    { ok: false, codigo: "parametros-invalidos", error, avisos: [] },
    { status: 400 },
  );

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;

  if (params.has("buscar")) {
    const limite = Number(params.get("limite") ?? 10);
    const resultados = buscarZonas(
      params.get("buscar") ?? "",
      Number.isFinite(limite) ? limite : 10,
    );
    return NextResponse.json(
      { ok: true, resultados, datos: DATOS_MUNDO },
      { headers: { "Cache-Control": "public, max-age=3600" } },
    );
  }

  const origen = params.get("origen");
  const destino = params.get("destino");
  if (!origen || !destino)
    return errorParametros(
      "Faltan origen y destino (o usa ?buscar= para autocompletar mapas).",
    );
  const modo = parsearModo(params.get("modo"));
  if (!modo) return errorParametros("Modo no válido: usa rapida, segura o amarillo.");
  const velocidad = parsearVelocidad(params.get("velocidad"));
  if (velocidad === null)
    return errorParametros(
      "Velocidad no válida: usa lenta, normal, rapida o minutos por zona (p. ej. 1.5).",
    );
  const minutosParam = params.get("minutosPorZona");
  const minutosPorZona =
    minutosParam === null ? undefined : Number(minutosParam.replace(",", "."));

  return respuesta(
    calcularRuta({ origen, destino, modo, velocidad, minutosPorZona }),
  );
}

export async function POST(req: Request) {
  const cuerpo = (await req.json().catch(() => null)) as {
    origen?: unknown;
    destino?: unknown;
    modo?: unknown;
    velocidad?: unknown;
    minutosPorZona?: unknown;
    portales?: unknown;
  } | null;
  if (!cuerpo || typeof cuerpo.origen !== "string" || typeof cuerpo.destino !== "string")
    return errorParametros("El cuerpo debe ser JSON con origen y destino (nombres de mapa).");

  const modo = parsearModo(cuerpo.modo);
  if (!modo) return errorParametros("Modo no válido: usa rapida, segura o amarillo.");
  const velocidad = parsearVelocidad(cuerpo.velocidad);
  if (velocidad === null)
    return errorParametros(
      "Velocidad no válida: usa lenta, normal, rapida o minutos por zona (p. ej. 1.5).",
    );
  if (cuerpo.portales !== undefined && !Array.isArray(cuerpo.portales))
    return errorParametros("portales debe ser una lista de { desde, hasta, caduca, cargas }.");
  if (Array.isArray(cuerpo.portales) && cuerpo.portales.length > 200)
    return errorParametros("Demasiados portales registrados (máximo 200 por petición).");

  const portales: PortalCaminos[] = (cuerpo.portales ?? []).map((p) => {
    const portal = (p ?? {}) as Record<string, unknown>;
    return {
      desde: String(portal.desde ?? ""),
      hasta: String(portal.hasta ?? ""),
      caduca: portal.caduca as string,
      ...(portal.cargas !== undefined ? { cargas: Number(portal.cargas) } : {}),
    };
  });

  return respuesta(
    calcularRuta({
      origen: cuerpo.origen,
      destino: cuerpo.destino,
      modo,
      velocidad,
      minutosPorZona:
        cuerpo.minutosPorZona === undefined ? undefined : Number(cuerpo.minutosPorZona),
      portales,
    }),
  );
}
