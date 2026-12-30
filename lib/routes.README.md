# Rutas mapa a mapa — interfaz

Pieza de rutas de Albion Craft: grafo del mundo abierto, Dijkstra con tres
modos, portales de Caminos de Avalon registrados por el usuario y API HTTP.
Todo en español; los nombres de mapa van como en el juego (en inglés).

## Archivos

| Archivo | Qué es |
|---|---|
| `scripts/build-world-data.mjs` | Descarga el grafo de ao-bin-dumps y genera el JSON compacto. |
| `lib/data/world.json` | 442 zonas y 708 conexiones (~110 KB, minificado). Generado el 2026-12-30. |
| `lib/routes.ts` | Librería: `buscarZonas`, `obtenerZona`, `calcularRuta`, tipos y constantes. |
| `app/api/routes/route.ts` | API HTTP (GET buscar/ruta, POST con portales). |

Regenerar los datos (tras un parche del juego, por ejemplo):

```bash
node scripts/build-world-data.mjs
```

La fuente es `cluster/world.json` de
[ao-data/ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps) (rama
`master`); ojo, la ruta real es `cluster/world.json`, no `world/clusters`.
El script valida lo básico (5 ciudades reales, Caerleon, Brecilien, 5
portales de reino, nombres únicos) y falla sin escribir si algo no cuadra.
Se puede apuntar a un espejo con `AO_BIN_DUMPS_WORLD_URL`.

## Datos (`world.json`)

```jsonc
{
  "fuente": "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.json",
  "generadoEn": "2026-12-30T18:30:46.152Z",
  "nota": "…",
  "zonas": [
    { "id": "1358", "nombre": "Darkbough Snag", "color": "negra", "tier": 8,
      "tipo": "outlands", "continente": "outlands", "bioma": "bosque",
      "territorio": true, "calidad": "Q6" }
  ],
  "conexiones": [
    { "a": "1000", "b": "1301", "tipo": "portal-reino", "bidireccional": true }
  ]
}
```

- `color`: `azul` (segura, incluye ciudades), `amarilla`, `roja`, `negra`.
  Roja y negra son full loot.
- `tipo`: `zona`, `outlands` (negra de Outlands), `pasaje` (subterráneo),
  `ciudad-real`, `caerleon`, `brecilien`, `portal-reino`, `descanso`
  (Arthur's/Merlyn's/Morgana's Rest) y `ciudad-inicial` (los Cross).
- `continente`: `real`, `outlands` o `nieblas` (Brecilien y sus 4 zonas).
- `tier`: número en zonas y pasajes; `null` en ciudades, portales,
  descansos y Cross (el tier del fichero de juego ahí es un artefacto:
  T1 en ciudades reales, T7 en Caerleon).
- `bioma`: `bosque`, `estepa`, `tierras-altas`, `pantano`, `montaña` o
  `nieblas`. `calidad`: `Q1`–`Q6`, solo en zonas de Outlands (294 zonas).
  `territorio`: true en 269 zonas negras con territorio.
- `conexiones[].tipo`: `salida`, `pasaje` o `portal-reino`.
  `bidireccional: false` significa que solo se puede ir de `a` a `b`:
  pasa en 4 salidas de The Underway hacia zonas rojas de Caerleon, según
  los datos de juego; no se inventa la vuelta.

Qué **no** hay en el grafo, a propósito:

- Viaje rápido entre ciudades (`travelpoints`): esto es rutas a montura.
  La única excepción es el portal de reino ciudad real ↔ ciudad portal,
  que en los datos pasa por la Sala de Conquistadores y aquí se sintetiza
  como conexión directa `portal-reino` (contrastada con el travelpoint de
  coste 0 de cada ciudad).
- Caminos de Avalon fijos: son aleatorios. Entran como portales
  registrados por el usuario (abajo).
- Interiores (bancos, mercados, guaridas), mazmorras, islas, arenas,
  expediciones y zonas de prueba (p. ej. `1900-DynamicTest`).

Brecilien queda aislada del resto (componente de 5 zonas: la ciudad y sus
4 zonas de Nieblas). Sin portal registrado, cualquier ruta desde/hacia
fuera devuelve error con la nota de Nieblas + planificador de viajes.

## Librería (`lib/routes.ts`)

En el cliente conviene llamar a la API para no meter el JSON del mundo en
el bundle; la librería es para servidor (o aceptando ese peso).

```ts
import { buscarZonas, calcularRuta } from "@/lib/routes";

buscarZonas("dark");        // -> [Darkbough Snag, …] para autocompletado
buscarZonas("", 20);        // -> destinos principales (ciudades, portales…)

const r = calcularRuta({
  origen: "Bridgewatch",    // nombre exacto o id; buscarZonas ayuda a elegir
  destino: "Caerleon",
  modo: "segura",           // "rapida" | "segura" | "amarillo" (def. segura)
  velocidad: "normal",      // "lenta" | "normal" | "rapida" | minutos/zona
  // minutosPorZona: 1.5,   // ajuste fino; manda sobre velocidad
  portales: [               // Caminos registrados por el usuario (opcional)
    { desde: "Lazygrass Plain", hasta: "Wyre Forest",
      caduca: "2026-12-31T01:00:00Z", cargas: 7 },
  ],
});
```

### Modos (coste lexicográfico de Dijkstra)

- `rapida`: menos pasos; a igualdad, menos zonas rojas/negras.
- `segura`: menos zonas rojas/negras **en las que se entra** (el origen no cuenta,
  ya estás ahí; un portal de Caminos cuenta como una peligrosa, es full
  loot); a igualdad, menos pasos y luego menos amarillas.
- `amarillo`: solo zonas azules/amarillas, sin portales de Caminos. Si es
  imposible devuelve `ok: false` con `codigo: "modo-amarillo-imposible"` y
  el motivo (destino rojo/negro, o que toda ruta fija cruza roja/negra).

### Tiempo estimado

`pasos × minutosPorZona`, siempre etiquetado como estimación
(`resumen.estimacionEtiqueta`). Presets en `VELOCIDADES`: lenta 3,
normal 2, rapida 1,25 min/zona. No son estadísticas de ninguna montura:
el tiempo real depende de montura, carga y camino dentro de cada zona.
Cada conexión cuenta 1 paso, también el portal de reino y el de Caminos.

### Portales de Caminos

- `{ desde, hasta, caduca, cargas? }`: nombres o ids de zona, caducidad
  ISO/epoch/`Date`. El portal se usa en **ambos sentidos**.
- Se excluyen (y se listan en `portalesExcluidos` con el motivo) los
  caducados, los sin cargas (`cargas: 0`), los de mapas desconocidos y
  los de fecha inválida. Un portal malo no tumba la petición.
- Se calcula la ruta con y sin Caminos. Si la de Caminos ahorra según el
  modo, `ruta` es esa y vienen `rutaConCaminos`, `rutaSinCaminos` y
  `ahorro` (`pasos`, `minutosEstimados`, `zonasRojasONegras`; este último
  puede ser negativo en modo rapida si el atajo cruza más peligro). Si no
  ahorra, `ruta` es la fija y `rutaConCaminos`/`ahorro` van a `null` con
  un aviso. Si sin Caminos no hay ruta (p. ej. salir de Brecilien),
  `rutaSinCaminos` y `ahorro` van a `null` y hay aviso.
- Avisos de caducidad: en `avisos` (nivel resultado) cualquier portal
  válido que caduque en menos de 1 h; en `ruta.avisos`, si un portal
  usado caduca antes de la llegada estimada a él o durante el viaje
  estimado (en ese caso: cruzas a tiempo según la estimación, pero no
  cuentes con él para volver).

### Resultado

```ts
type ResultadoRuta =
  | { ok: true; origen: Zona; destino: Zona; modo: ModoRuta;
      ruta: Ruta; rutaConCaminos: Ruta | null; rutaSinCaminos: Ruta | null;
      ahorro: { pasos: number; minutosEstimados: number;
                zonasRojasONegras: number } | null;
      portalesExcluidos: PortalExcluido[]; avisos: string[] }
  | { ok: false;
      codigo: "zona-no-encontrada" | "modo-amarillo-imposible"
            | "sin-ruta" | "parametros-invalidos";
      error: string; sugerencias?: Zona[];
      portalesExcluidos?: PortalExcluido[]; avisos: string[] };

type Ruta = {
  pasos: { orden: number; zona: Zona;
           llegadaPor: { tipo: "salida" | "pasaje" | "portal-reino" | "caminos";
                         desde: string;
                         portal?: { desde: string; hasta: string;
                                    caduca: string; cargas?: number } } | null }[];
  resumen: { zonas: number; pasos: number;
             conteoPorColor: Record<ColorZona, number>; // origen y destino incluidos
             zonasRojasONegras: number; portalesCaminos: number;
             minutosPorZona: number; minutosEstimados: number;
             estimacionEtiqueta: string };
  avisos: string[]; // full loot roja/negra/Caminos, amarilla, portal de reino…
};
```

`calcularRuta` también acepta `ahora` (referencia para caducidades, para
pruebas). `obtenerZona(nombreOId)`, `ZONAS`, `CONEXIONES` y `DATOS_MUNDO`
(fuente, fecha de generación y totales) completan la interfaz.

## API (`app/api/routes/route.ts`)

La sesión la exige el middleware, como en el resto de la API.

```http
GET /api/routes?buscar=dark&limite=10
-> 200 { ok: true, resultados: [Zona…], datos: DATOS_MUNDO }
   Sin texto en buscar devuelve los destinos principales.

GET /api/routes?origen=Bridgewatch&destino=Caerleon&modo=segura&velocidad=normal
-> 200 ResultadoRuta (ok: true)
   velocidad acepta lenta|normal|rapida o minutos/zona (1.5 o 1,5);
   también minutosPorZona=. modo por defecto: segura.

POST /api/routes
{ "origen": "Bridgewatch", "destino": "Caerleon", "modo": "segura",
  "velocidad": "normal",
  "portales": [{ "desde": "Lazygrass Plain", "hasta": "Wyre Forest",
                 "caduca": "2026-12-31T01:00:00Z", "cargas": 7 }] }
-> 200 ResultadoRuta con comparación con/sin Caminos si ahorra.
   Máximo 200 portales por petición.
```

Errores (mismo cuerpo `ResultadoRuta` con `ok: false`): 400 parámetros
inválidos, 404 mapa no conocido (con `sugerencias`), 422 ruta imposible
(`sin-ruta` o `modo-amarillo-imposible`).

## Verificación (2026-12-30, sobre los datos generados)

- Bridgewatch → Caerleon `segura`: 8 zonas, 7 pasos, **3 rojas**,
  2 amarillas, 3 azules, ≈14 min a ritmo normal.
  Bridgewatch > Smoothfloor Cleft > Redstone Plain > Flatriver Trough >
  Shiftshadow Expanse > Deadvein Gully > Wyre Forest > Caerleon.
- Bridgewatch → Caerleon `amarillo`: imposible
  (`modo-amarillo-imposible`).
- Martlock → Thetford `amarillo`: 8 zonas, **0 rojas y 0 negras** (de
  hecho, todo azul: Martlock > Haytor > Curlew Fen > Dewleaf Fen >
  Fog Fen > Stinkhag > Chillhag > Thetford).
- Lymhurst → Darkbough Snag `rapida`: 9 zonas, 7 negras, vía portal de
  reino (Lymhurst > Lymhurst Portal > Hightree Lake > Thunderrock Rapids
  > Everglow Deep > Thunderrock Upland > Rivercopse Fount >
  Thunderrock Ascent > Darkbough Snag). Darkbough Snag: negra T8,
  bosque, Q6, con territorio. Desde Bridgewatch, segura: 16 zonas
  entrando por el portal de Lymhurst.
- Portal Lazygrass Plain ↔ Wyre Forest (caduca en 5 h, 7 cargas) en
  Bridgewatch → Caerleon `segura`: con Caminos 4 zonas y 1 roja frente a
  8 zonas y 3 rojas sin él; ahorro 4 pasos, ≈8 min, 2 zonas peligrosas.
  El mismo portal caducado hace 1 h se excluye y la ruta vuelve a ser la
  fija de 3 rojas. Avisos comprobados con caducidad en 30 min (<1 h),
  4 min (durante el viaje estimado) y 1 min (antes de llegar a él).
- Brecilien → Bridgewatch: `sin-ruta` con nota de Nieblas/planificador;
  con un portal registrado Brecilien Grove ↔ Lazygrass Plain sí hay ruta
  (4 zonas) y `rutaSinCaminos: null`.
- The Underway: Caerleon → Malag Crevasse va por el pasaje (3 zonas);
  la vuelta Malag Crevasse → Caerleon no lo usa (va por Birken Fell).
- `npx tsc --noEmit` limpio. Los handlers GET/POST se probaron invocando
  el código compilado (buscar, ruta, 422, 400 y POST con portales); no se
  levantó el servidor de desarrollo porque el middleware exige sesión de
  Clerk y esta pieza no despliega nada.

## Limitaciones

- El grafo es de conexiones entre mapas, no de caminos dentro de cada
  mapa: ni distancias reales, ni cuellos de botella, ni dónde está la
  salida. El tiempo es una estimación por pasos.
- Los datos son una foto de ao-bin-dumps; si un parche cambia el mapa hay
  que regenerar `world.json`. No hay actualización automática.
- Las salidas se tratan como transitables siempre: no se modelan
  restricciones de facción, bloqueos por territorio/HO, ni el coste o las
  cargas del portal de reino, ni tiempos de espera.
- En un portal de Caminos, `cargas` es un solo número para ambos
  sentidos y cruzar cuenta como 1 paso, sin modelar el mapa de Caminos
  intermedio ni sus salidas.
- Brecilien solo conecta por sus 4 zonas de Nieblas; las Nieblas en sí
  (aleatorias) no se modelan, solo se avisa de la alternativa.
