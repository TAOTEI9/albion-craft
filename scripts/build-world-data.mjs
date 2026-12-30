#!/usr/bin/env node
// Genera lib/data/world.json.gz.b64 (grafo compacto de zonas del mundo abierto)
// a partir de los datos públicos de juego de ao-bin-dumps.
//
//   node scripts/build-world-data.mjs [ruta-de-salida]
//
// Fuente: cluster/world.json del repo ao-data/ao-bin-dumps (rama master).
// Ojo: la ruta real es cluster/world.json, no world/clusters.
// Se puede apuntar a un espejo con AO_BIN_DUMPS_WORLD_URL.
//
// Qué se incluye: zonas del mundo abierto transitables a pie/montura
// (azules, amarillas, rojas, negras de Outlands, pasajes subterráneos,
// ciudades reales, Caerleon, Brecilien, portales de reino, descansos de
// Outlands y ciudades iniciales tipo "Cross"). Se excluyen interiores
// (bancos, mercados, salas, guaridas), mazmorras, islas, arenas,
// expediciones y los Caminos de Avalon (son aleatorios: los registra
// el usuario como portales, ver lib/routes.ts).
//
// Las conexiones salen de las <exits> de cada cluster y se guardan con
// sentido: { a, b, tipo, bidireccional }. Casi todas son bidireccionales,
// pero hay salidas de sentido único (The Underway -> zonas rojas de
// Caerleon) y no queremos inventar la vuelta.
//
// El portal de reino ciudad real <-> ciudad portal no es una exit directa
// en los datos (pasa por la Sala de Conquistadores), así que se sintetiza
// a partir de <portalexits> de cada ciudad portal y se contrasta con el
// travelpoint de coste 0 de la ciudad. El viaje rápido entre ciudades
// (travelpoints) NO se incluye: esto es rutas a montura, no teletransporte.

import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const URL_FUENTE =
  process.env.AO_BIN_DUMPS_WORLD_URL ??
  "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.json";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const salida = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(raiz, "lib", "data", "world.json.gz.b64");

const comoArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

const BIOMAS = {
  FR: "bosque",
  ST: "estepa",
  HL: "tierras-altas",
  SW: "pantano",
  MN: "montaña",
  MI: "nieblas",
};

// Tipos de cluster que son mundo abierto transitable, con su clasificación.
// color: azul = segura, amarilla, roja, negra (full loot en roja/negra).
const CLASIFICACION = new Map([
  ["SAFEAREA", { color: "azul", tipo: "zona" }],
  ["STARTINGCITY", { color: "azul", tipo: "ciudad-inicial" }],
  ["OPENPVP_YELLOW", { color: "amarilla", tipo: "zona" }],
  ["OPENPVP_RED", { color: "roja", tipo: "zona" }],
  ["PASSAGE_YELLOW", { color: "amarilla", tipo: "pasaje" }],
  ["PASSAGE_RED", { color: "roja", tipo: "pasaje" }],
  ["PASSAGE_BLACK", { color: "negra", tipo: "pasaje" }],
  ["PLAYERCITY_SAFEAREA_01", { color: "azul", tipo: "ciudad-real" }],
  ["PLAYERCITY_SAFEAREA_02", { color: "azul", tipo: "ciudad-real" }],
  ["PLAYERCITY_BLACK_ROYAL", { color: "azul", tipo: "caerleon" }],
  ["PLAYERCITY_BLACK", { color: "azul", tipo: "brecilien" }],
  ["PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE", { color: "azul", tipo: "portal-reino" }],
  ["PLAYERCITY_BLACK_REST", { color: "azul", tipo: "descanso" }],
]);
const esNegraOutlands = (tipoCluster) => /^OPENPVP_BLACK_\d$/.test(tipoCluster);

// El tier del nombre de fichero (…_T5_…) es real en zonas y pasajes, pero
// en ciudades es un artefacto (T1 en las reales, T7 en Caerleon): ahí va null.
const TIPOS_SIN_TIER = new Set([
  "ciudad-real",
  "caerleon",
  "brecilien",
  "portal-reino",
  "descanso",
  "ciudad-inicial",
]);

function clasificar(cluster) {
  if (esNegraOutlands(cluster["@type"])) return { color: "negra", tipo: "outlands" };
  return CLASIFICACION.get(cluster["@type"]) ?? null;
}

function continenteDe(cluster, clasificacion) {
  if (clasificacion.tipo === "brecilien" || /_MIS(\.|_)/.test(cluster["@file"])) return "nieblas";
  if (
    clasificacion.color === "negra" ||
    clasificacion.tipo === "portal-reino" ||
    clasificacion.tipo === "descanso" ||
    /_OUT_Q\d/.test(cluster["@file"])
  )
    return "outlands";
  return "real";
}

function zonaDesdeCluster(cluster) {
  const clasificacion = clasificar(cluster);
  const partes = cluster["@file"].replace(/\.cluster\.xml$/, "").split("_");
  const tierCrudo = Number(partes.find((p) => /^T\d$/.test(p))?.slice(1));
  const calidadCruda = partes.find((p) => /^Q\d$/.test(p));
  const zona = {
    id: cluster["@id"],
    nombre: cluster["@displayname"],
    color: clasificacion.color,
    tier: TIPOS_SIN_TIER.has(clasificacion.tipo) || !Number.isFinite(tierCrudo) ? null : tierCrudo,
    tipo: clasificacion.tipo,
    continente: continenteDe(cluster, clasificacion),
    bioma: BIOMAS[partes[2]] ?? null,
    territorio: comoArray(cluster.territories?.territory).length > 0,
  };
  // Calidad Q1-Q6: solo aparece en el fichero de zonas de Outlands.
  if (calidadCruda) zona.calidad = calidadCruda;
  return zona;
}

async function descargar() {
  const res = await fetch(URL_FUENTE, {
    headers: { "user-agent": "albion-craft/build-world-data" },
  });
  if (!res.ok) throw new Error(`Descarga de ${URL_FUENTE} falló: HTTP ${res.status}`);
  return res.json();
}

function construir(datos) {
  const clusters = comoArray(datos?.world?.clusters?.cluster);
  if (clusters.length === 0) throw new Error("world.json sin clusters: ¿cambió el formato?");

  const zonas = new Map();
  for (const cluster of clusters) {
    if (cluster["@enabled"] !== "true") continue;
    if (!clasificar(cluster)) continue;
    // Zonas de prueba que vienen activadas en los datos (1900-DynamicTest).
    if (/test|debug/i.test(cluster["@displayname"]) || /test|debug/i.test(cluster["@id"])) continue;
    if (zonas.has(cluster["@id"])) throw new Error(`Id de cluster duplicado: ${cluster["@id"]}`);
    zonas.set(cluster["@id"], zonaDesdeCluster(cluster));
  }

  // Los nombres deben ser únicos: son la clave que usa el usuario al buscar.
  const porNombre = new Map();
  for (const zona of zonas.values()) {
    if (porNombre.has(zona.nombre))
      throw new Error(`Nombre de zona duplicado: ${zona.nombre} (${porNombre.get(zona.nombre)}, ${zona.id})`);
    porNombre.set(zona.nombre, zona.id);
  }

  // Conexiones dirigidas según las exits; luego se funden en pares.
  const dirigidas = new Map(); // "a>b" -> tipo
  const anadirDirigida = (a, b, tipo) => {
    if (a === b || !zonas.has(a) || !zonas.has(b)) return;
    dirigidas.set(`${a}>${b}`, tipo);
  };
  for (const cluster of clusters) {
    if (!zonas.has(cluster["@id"])) continue;
    for (const exit of comoArray(cluster.exits?.exit)) {
      if (exit["@targettype"] !== "Cluster") continue;
      const destinoId = String(exit["@targetid"] ?? "").split("@")[1];
      const esPasaje =
        zonas.get(cluster["@id"])?.tipo === "pasaje" || zonas.get(destinoId)?.tipo === "pasaje";
      anadirDirigida(cluster["@id"], destinoId, esPasaje ? "pasaje" : "salida");
    }
  }

  // Portal de reino: ciudad real <-> su ciudad portal en Outlands.
  const ciudadesReales = [...zonas.values()].filter((z) => z.tipo === "ciudad-real");
  const portales = clusters.filter(
    (c) => c["@type"] === "PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE" && zonas.has(c["@id"]),
  );
  for (const portal of portales) {
    const kind = comoArray(portal.portalexits?.portalexit)[0]?.["@kind"];
    const ciudad = ciudadesReales.find((z) => z.nombre.replace(/\s+/g, "") === kind);
    if (!ciudad)
      throw new Error(`Portal ${portal["@displayname"]} sin ciudad real para kind=${kind}`);
    // Contraste: la ciudad tiene un travelpoint de coste 0 a su portal.
    const clusterCiudad = clusters.find((c) => c["@id"] === ciudad.id);
    const conexionesViaje = comoArray(clusterCiudad?.travelpoints?.travelpoint).flatMap((tp) =>
      comoArray(tp.connections?.connection),
    );
    const confirma = conexionesViaje.some(
      (cn) => String(cn["@to"]).split("@")[1] === portal["@id"] && cn["@costmodifier"] === "0",
    );
    if (!confirma)
      throw new Error(`Sin travelpoint de coste 0 de ${ciudad.nombre} a ${portal["@displayname"]}`);
    anadirDirigida(ciudad.id, portal["@id"], "portal-reino");
    anadirDirigida(portal["@id"], ciudad.id, "portal-reino");
  }

  const conexiones = [];
  const paresVistos = new Set();
  for (const [clave, tipo] of dirigidas) {
    const [a, b] = clave.split(">");
    const par = [a, b].sort().join("|");
    if (paresVistos.has(par)) continue;
    paresVistos.add(par);
    conexiones.push({ a, b, tipo, bidireccional: dirigidas.has(`${b}>${a}`) });
  }

  // Validaciones mínimas: si el juego cambia el mapa, que salte aquí y no
  // en producción con rutas inventadas.
  const cuenta = (tipo) => [...zonas.values()].filter((z) => z.tipo === tipo).length;
  const esperados = { "ciudad-real": 5, caerleon: 1, brecilien: 1, "portal-reino": 5 };
  for (const [tipo, n] of Object.entries(esperados))
    if (cuenta(tipo) !== n) throw new Error(`Se esperaban ${n} zonas de tipo ${tipo}, hay ${cuenta(tipo)}`);

  const listaZonas = [...zonas.values()].sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
  conexiones.sort((x, y) => `${x.a}|${x.b}`.localeCompare(`${y.a}|${y.b}`));
  return { zonas: listaZonas, conexiones };
}

const datos = await descargar();
const { zonas, conexiones } = construir(datos);
const salidaDatos = {
  fuente: URL_FUENTE,
  generadoEn: new Date().toISOString(),
  nota:
    "Zonas del mundo abierto y conexiones fijas a montura. Sin viaje rápido entre ciudades " +
    "ni Caminos de Avalon (aleatorios, los registra el usuario). Brecilien queda aislada: " +
    "se llega por las Nieblas o con el planificador de viajes.",
  zonas,
  conexiones,
};

await mkdir(path.dirname(salida), { recursive: true });
const temporal = `${salida}.tmp`;
await writeFile(temporal, gzipSync(JSON.stringify(salidaDatos), { level: 9 }).toString("base64").replace(/(.{100})/g, "$1\n"));
await rename(temporal, salida);

const porColor = {};
for (const z of zonas) porColor[z.color] = (porColor[z.color] ?? 0) + 1;
const sentidoUnico = conexiones.filter((c) => !c.bidireccional).length;
console.log(
  `world.json: ${zonas.length} zonas (${Object.entries(porColor)
    .map(([c, n]) => `${c} ${n}`)
    .join(", ")}), ${conexiones.length} conexiones (${sentidoUnico} de sentido único) -> ${salida}`,
);
