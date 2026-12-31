#!/usr/bin/env node
// Genera lib/data/items.json y lib/data/zones.json desde los datos públicos
// del juego (ao-data/ao-bin-dumps, volcados de los archivos del cliente).
//
// Uso:  node scripts/build-game-data.mjs [--sin-territorio]
//
// Fuentes (rama master):
//   items.json               recetas, categorías, foco base, item value
//   formatted/items.json     nombres EN/ES
//   craftingmodifiers.json   especialidad de cada ciudad (crafteo +15 / refinado +40)
//   formatted/world.json     nombre de cada clúster por id
//   cluster/*.cluster.xml    zonas Outlands: bioma, tier y calidad van en el
//                            nombre de archivo (…_OUT_Qn) y el territorio se
//                            comprueba en el XML. La lista de archivos se saca
//                            con un clone shallow sin blobs (la API de GitHub
//                            tiene límite de peticiones sin token); si git no
//                            está, se intenta la API y, en último caso, se
//                            conserva el zones.json que ya hubiera.
//
// Solo se incluyen objetos crafteables/refinables T4-T8 con categoría de
// crafteo (armas, armaduras, off-hands, capas, bolsas, herramientas, equipo
// de recolección, comida, pociones y refinados), más los consumibles
// T1-T3 (comida y pociones) y los cebos de pesca T1/T3/T5, que no traen
// craftingcategory en el archivo: se cocinan en el Cook y su spec es de
// cocina, pero sin categoría no reciben el +15 de comida de Caerleon ni
// bono diario (no hay modificador "bait" en craftingmodifiers); solo el
// +18 base de cualquier ciudad. Se venden por miles al día: dejarlos
// fuera escondía, p. ej.,
// el cebo extravagante T3. Se expanden encantamientos
// .1-.4 como variantes con id estilo AODP (T4_MAIN_SWORD@1,
// T4_METALBAR_LEVEL1@1). Se excluye la carnicería (meat_*): es otro sistema
// (butcher, sin retorno de materiales).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR_DATOS = join(RAIZ, "lib", "data");
const BASE = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master";
const SIN_TERRITORIO = process.argv.includes("--sin-territorio");

// Ciudades con mercado donde tiene sentido craftear (las Rest de Outlands
// también tienen especialidades en craftingmodifiers, pero no mercado).
const CIUDADES = ["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"];

// Fame de crafteo por unidad de material refinado según tier (se duplica por
// nivel de encantamiento). Es la fame que da el material al formar parte de
// una receta y también la que da refinarlo.
const FAME_REFINADO = { 2: 1.5, 3: 7.5, 4: 22.5, 5: 90, 6: 270, 7: 645, 8: 1395 };
const REFINADOS = ["METALBAR", "PLANKS", "LEATHER", "CLOTH", "STONEBLOCK"];

async function descargarJson(ruta) {
  const res = await fetch(`${BASE}/${ruta}`, { headers: { "user-agent": "albion-craft build-game-data" } });
  if (!res.ok) throw new Error(`Descarga fallida ${ruta}: HTTP ${res.status}`);
  return res.json();
}

const comoArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const numero = (v, def = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

// Id estilo AODP de un material: T4_METALBAR_LEVEL1 -> T4_METALBAR_LEVEL1@1.
// Excepción: extractos arcanos y salsas de pescado llevan el nivel en el
// propio nombre y en AODP NO llevan sufijo @n (T1_ALCHEMY_EXTRACT_LEVEL2,
// T1_FISHSAUCE_LEVEL1); con @n no hay precios en ningún mercado.
function idMaterial(uniqueName) {
  if (/_(ALCHEMY_EXTRACT|FISHSAUCE)_LEVEL\d$/.test(uniqueName)) return uniqueName;
  const m = uniqueName.match(/_LEVEL(\d)$/);
  return m ? `${uniqueName}@${m[1]}` : uniqueName;
}

function elegirReceta(craftingrequirements) {
  const recetas = comoArray(craftingrequirements).filter((r) => r && r.craftresource);
  if (recetas.length === 0) return null;
  // Muchas recetas tienen alternativa con tokens de facción/favor: se queda
  // la receta "de verdad" (materiales normales o artefacto).
  const sinTokens = recetas.filter(
    (r) => !comoArray(r.craftresource).some((m) => /TOKEN/.test(m["@uniquename"] ?? "")),
  );
  return sinTokens[0] ?? recetas[0];
}

async function main() {
  console.log("Descargando datos de ao-bin-dumps…");
  const [itemsRaw, formatted, modifiers, world] = await Promise.all([
    descargarJson("items.json"),
    descargarJson("formatted/items.json"),
    descargarJson("craftingmodifiers.json"),
    descargarJson("formatted/world.json"),
  ]);

  // --- Nombres -------------------------------------------------------------
  const nombres = new Map();
  for (const f of formatted) {
    if (!f.UniqueName || !f.LocalizedNames) continue;
    nombres.set(f.UniqueName, {
      en: f.LocalizedNames["EN-US"] ?? f.UniqueName,
      es: f.LocalizedNames["ES-ES"] ?? f.LocalizedNames["EN-US"] ?? f.UniqueName,
    });
  }

  // --- Ciudad de especialidad por categoría --------------------------------
  const nombreCluster = new Map(world.map((w) => [w.Index, w.UniqueName]));
  const ciudadPorCategoria = new Map(); // categoria -> ciudad (+15 crafteo / +40 refinado)
  for (const loc of comoArray(modifiers.craftingmodifiers?.craftinglocation)) {
    const ciudad = nombreCluster.get(loc["@clusterid"]);
    if (!ciudad || !CIUDADES.includes(ciudad)) continue;
    for (const mod of comoArray(loc.craftingmodifier)) {
      const valor = numero(mod["@value"]);
      if (valor === 0.15 || valor === 0.4) ciudadPorCategoria.set(mod["@name"], ciudad);
    }
  }
  console.log(`Especialidades: ${ciudadPorCategoria.size} categorías con ciudad de bono`);

  // --- Objetos base ----------------------------------------------------------
  const todos = [];
  for (const valor of Object.values(itemsRaw.items ?? {})) {
    for (const it of comoArray(valor)) if (it && it["@uniquename"]) todos.push(it);
  }
  const porNombre = new Map(todos.map((it) => [it["@uniquename"], it]));

  const itemValueDe = (uniqueName) => {
    const it = porNombre.get(uniqueName);
    return it ? numero(it["@itemvalue"], 0) : 0;
  };

  // Fame que aporta un material a la receta (por unidad).
  function fameMaterial(uniqueName) {
    const it = porNombre.get(uniqueName);
    const tier = numero(it?.["@tier"], numero(uniqueName.match(/^T(\d)/)?.[1], 0));
    const enchant = numero(uniqueName.match(/_LEVEL(\d)$/)?.[1], 0);
    if (REFINADOS.some((r) => uniqueName.includes(`_${r}`)) && FAME_REFINADO[tier]) {
      return FAME_REFINADO[tier] * 2 ** enchant;
    }
    // Hierbas, cultivos, huevos, leche… traen su fame en el archivo.
    if (it?.["@famevalue"]) return numero(it["@famevalue"]);
    return 0; // artefactos, tokens, pescado, etc.: no aportan fame de receta
  }

  function construirVariante(it, enchant, recetaRaw) {
    const receta = elegirReceta(recetaRaw);
    if (!receta) return null;
    const baseId = it["@uniquename"];
    // Los cebos no traen craftingcategory: categoría comida solo para
    // spec/familia; ciudadBono queda null (sin especialidad de ciudad).
    const categoria = it["@craftingcategory"] ?? (baseId.includes("FISHINGBAIT") ? "food" : undefined);
    const cantidadCraft = Math.max(1, numero(receta["@amountcrafted"], 1));
    const materiales = comoArray(receta.craftresource).map((m) => {
      const nombre = m["@uniquename"];
      const retornable = numero(m["@maxreturnamount"], 1) !== 0 && !/ARTEFACT/.test(nombre);
      return {
        id: idMaterial(nombre),
        cantidad: numero(m["@count"], 1),
        retornable,
        ...(retornable ? {} : { artefacto: /ARTEFACT/.test(nombre) }),
        _uniqueName: nombre,
      };
    });
    if (materiales.length === 0) return null;

    // Item value: el del archivo si lo trae (refinados); si no, suma de los
    // item values de los ingredientes entre unidades producidas (así lo
    // calcula el juego para equipo: T4 Broadsword = 16×16 + 8×16 = 384).
    let itemValue = numero(it["@itemvalue"], 0);
    if (!itemValue || enchant > 0) {
      const suma = materiales.reduce((s, m) => s + itemValueDe(m._uniqueName) * m.cantidad, 0);
      if (suma > 0) itemValue = suma / cantidadCraft;
    }

    const factorArtefacto = numero(it["@destinyandjournalcraftfamefactor"], 1) || 1;
    let fame;
    const esRefinado = comoArray(it["@shopsubcategory1"]).includes("refinedresources") ||
      REFINADOS.some((r) => baseId.includes(`_${r}`)) && ["ore", "wood", "hide", "fiber", "rock"].includes(categoria);
    if (esRefinado) {
      fame = (FAME_REFINADO[numero(it["@tier"])] ?? 0) * 2 ** enchant;
    } else {
      fame =
        (materiales.reduce((s, m) => s + fameMaterial(m._uniqueName) * m.cantidad, 0) / cantidadCraft) *
        factorArtefacto;
    }

    // Los refinados encantados (T4_METALBAR_LEVEL1) no tienen nombre propio
    // en formatted/items.json: se usa el del refinado base.
    const nombre =
      nombres.get(baseId) ?? nombres.get(baseId.replace(/_LEVEL\d$/, "")) ?? { en: baseId, es: baseId };
    const esNivelRefinado = /_LEVEL\d$/.test(baseId);
    return {
      id: esNivelRefinado ? idMaterial(baseId) : enchant > 0 ? `${baseId}@${enchant}` : baseId,
      baseId,
      nombre: nombre.en,
      nombreEs: nombre.es,
      tier: numero(it["@tier"]),
      enchant,
      categoria,
      subcategoria: it["@shopsubcategory2"] ?? it["@shopsubcategory1"] ?? categoria,
      linea: baseId.replace(/^T\d_/, "").replace(/_LEVEL\d$/, ""),
      ciudadBono: baseId.includes("FISHINGBAIT") ? null : ciudadPorCategoria.get(categoria) ?? null,
      refinado: Boolean(esRefinado),
      receta: materiales.map(({ _uniqueName, ...m }) => m),
      cantidadCraft,
      plataReceta: numero(receta["@silver"], 0),
      focoBase: numero(receta["@craftingfocus"], 0),
      fame: Math.round(fame * 100) / 100,
      itemValue: Math.round(itemValue * 100) / 100,
    };
  }

  const items = [];
  for (const it of todos) {
    const esCebo = it["@uniquename"].includes("FISHINGBAIT");
    const categoria = it["@craftingcategory"] ?? (esCebo ? "food" : undefined);
    const tier = numero(it["@tier"], 0);
    if (!categoria || !it.craftingrequirements) continue;
    // T4-T8 todo; T1-T3 solo consumibles (comida/pociones) y cebos.
    if (tier > 8) continue;
    if (tier < 4 && !esCebo && categoria !== "food" && categoria !== "potion") continue;
    if (categoria.startsWith("meat_")) continue; // carnicería, fuera del ranking
    if (it["@uniquename"].includes("PROTOTYPE")) continue; // sin mercado, no lanzados
    const enchantBase = numero(it["@enchantmentlevel"], 0);
    const base = construirVariante(it, enchantBase, it.craftingrequirements);
    if (base) items.push(base);
    for (const enc of comoArray(it.enchantments?.enchantment)) {
      const nivel = numero(enc["@enchantmentlevel"], 0);
      if (nivel < 1 || nivel > 4 || !enc.craftingrequirements) continue;
      const variante = construirVariante(it, nivel, enc.craftingrequirements);
      if (variante) items.push(variante);
    }
  }
  items.sort((a, b) => a.id.localeCompare(b.id));

  mkdirSync(DIR_DATOS, { recursive: true });
  const salidaItems = {
    generado: new Date().toISOString(),
    fuente: "ao-data/ao-bin-dumps (items.json, formatted/items.json, craftingmodifiers.json)",
    total: items.length,
    items,
  };
  const gz = gzipSync(JSON.stringify({ items }), { level: 9 });
  writeFileSync(join(DIR_DATOS, "items.gz.b64"), gz.toString("base64").replace(/(.{100})/g, "$1\n"));
  const kb = Math.round(JSON.stringify(salidaItems).length / 1024);
  console.log(`items.gz.b64: ${items.length} variantes (${kb} KB)`);

  // --- Zonas Outlands --------------------------------------------------------
  const zonas = await construirZonas(nombreCluster);
  if (zonas) {
    const salidaZonas = {
      generado: new Date().toISOString(),
      fuente: "ao-data/ao-bin-dumps (cluster/*.cluster.xml + formatted/world.json)",
      total: zonas.length,
      zonas,
    };
    writeFileSync(join(DIR_DATOS, "zones.json"), JSON.stringify(salidaZonas));
    console.log(`zones.json: ${zonas.length} zonas Outlands`);
  } else if (existsSync(join(DIR_DATOS, "zones.json"))) {
    console.warn("No se pudo listar cluster/: se conserva el zones.json existente.");
  } else {
    writeFileSync(
      join(DIR_DATOS, "zones.json"),
      JSON.stringify({ generado: new Date().toISOString(), fuente: "sin datos: fallback manual", total: 0, zonas: [] }),
    );
    console.warn("No se pudo listar cluster/: zones.json vacío (fallback manual en lib/crafting.ts).");
  }
}

const BIOMAS = { SW: "Swamp", FR: "Forest", ST: "Steppe", HL: "Highland", MN: "Mountain" };

async function listarArchivosCluster() {
  // 1) git clone shallow sin blobs: solo el árbol de nombres.
  try {
    const tmp = mkdtempSync(join(tmpdir(), "ao-bin-"));
    try {
      execFileSync(
        "git",
        ["clone", "--depth", "1", "--filter=blob:none", "--no-checkout", "--quiet",
         "https://github.com/ao-data/ao-bin-dumps.git", tmp],
        { timeout: 180_000, stdio: "pipe" },
      );
      const salida = execFileSync("git", ["-C", tmp, "ls-tree", "-r", "--name-only", "HEAD", "cluster/"], {
        timeout: 60_000,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
      });
      return salida.split("\n").filter(Boolean);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } catch (e) {
    console.warn(`git clone falló (${e.message?.slice(0, 120)}); probando API de GitHub…`);
  }
  // 2) API de GitHub (puede fallar por límite sin token).
  try {
    const res = await fetch("https://api.github.com/repos/ao-data/ao-bin-dumps/git/trees/master?recursive=1", {
      headers: { "user-agent": "albion-craft build-game-data" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const datos = await res.json();
    return (datos.tree ?? []).map((n) => n.path).filter((p) => p.startsWith("cluster/"));
  } catch (e) {
    console.warn(`API de GitHub falló (${e.message?.slice(0, 120)}).`);
    return null;
  }
}

async function construirZonas(nombreCluster) {
  const archivos = await listarArchivosCluster();
  if (!archivos) return null;
  const porId = new Map();
  for (const archivo of archivos) {
    // cluster/0311_WRL_SW_AUTO_T5_KPR_OUT_Q5.cluster.xml
    const m = archivo.match(/^cluster\/(\d{4})_WRL_(SW|FR|ST|HL|MN)_.*?_T(\d)_.*?_OUT_Q([1-6])\.cluster\.xml$/);
    if (!m) continue;
    const [, id, bioma, tier, calidad] = m;
    if (!porId.has(id)) {
      porId.set(id, {
        id,
        nombre: nombreCluster.get(id) ?? id,
        bioma: BIOMAS[bioma],
        tier: Number(tier),
        calidad: Number(calidad),
        territorio: null,
        _archivo: archivo,
      });
    }
  }
  const zonas = [...porId.values()].filter((z) => z.nombre !== z.id);
  zonas.sort((a, b) => a.nombre.localeCompare(b.nombre));

  if (!SIN_TERRITORIO) {
    console.log(`Comprobando territorio en ${zonas.length} zonas (XML de cada clúster)…`);
    let indice = 0;
    const trabajadores = Array.from({ length: 12 }, async () => {
      while (indice < zonas.length) {
        const zona = zonas[indice++];
        try {
          const res = await fetch(`${BASE}/${zona._archivo}`, {
            headers: { "user-agent": "albion-craft build-game-data" },
          });
          if (res.ok) zona.territorio = /Territory/i.test(await res.text());
        } catch {
          zona.territorio = null;
        }
      }
    });
    await Promise.all(trabajadores);
  }
  for (const z of zonas) delete z._archivo;
  return zonas;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
