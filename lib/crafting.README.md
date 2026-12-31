# Motor de ranking de crafteo — notas de interfaz

Pieza: `scripts/build-game-data.mjs` + `lib/data/items.json` +
`lib/data/zones.json` + `lib/crafting.ts` + `app/api/ranking/route.ts`.
No toca `app/page.tsx` ni el README principal.

## Datos (`node scripts/build-game-data.mjs`)

Descarga de `ao-data/ao-bin-dumps` (master): `items.json`,
`formatted/items.json`, `craftingmodifiers.json`, `formatted/world.json` y
la lista `cluster/*.cluster.xml` (clone shallow sin blobs; la API de GitHub
sin token se queda sin cuota). Genera:

- `lib/data/items.json` (~3,6 MB, 6.9xx variantes): objetos
  crafteables/refinables T4–T8 con categoría de crafteo, encantamientos
  .1–.4 expandidos como variantes con id estilo AODP (`T4_MAIN_SWORD@1`,
  `T4_METALBAR_LEVEL1@1`). Campos: `id, baseId, nombre, nombreEs, tier,
  enchant, categoria, subcategoria, linea, ciudadBono, refinado,
  receta[{id,cantidad,retornable,artefacto?}], cantidadCraft, plataReceta,
  focoBase (por unidad producida; un crafteo en lote cuesta focoBase × cantidadCraft), fame (por unidad, sin premium), itemValue (por
  unidad)`. Excluye carnicería (`meat_*`) y prototipos. Receta elegida: la
  que no usa tokens de facción/favor. Item value de equipo = suma de item
  values de ingredientes ÷ unidades (T4 Broadsword = 384). Fame: tabla por
  tier de material refinado (T4 22,5 … T8 1.395, ×2 por encantamiento) ×
  factor de artefacto; comida/pociones aproximadas con el `@famevalue` de
  sus ingredientes.
- `lib/data/zones.json` (~26 KB, 268 zonas): Outlands con nombre, `bioma`
  (Forest/Highland/Steppe/Mountain/Swamp), `tier`, `calidad` Q1–Q6 y
  `territorio` comprobado en el XML de cada clúster.

Regenerar cuando haya parche grande. Tarda ~30 s.

## `lib/crafting.ts` (solo servidor: importa items.json)

Desde el cliente importar solo tipos (`import type { ResultadoCraft }`).

Exports útiles: `ITEMS`, `ZONAS`, `ITEM_POR_ID`, `CIUDADES_MERCADO`,
`calcularCraft(item, precios, perfil, opciones)`,
`aplicarVolumen(resultado, volumenDiario, perfil)`,
`bonusProduccion(...)`, `fceParaItem(item, niveles)`,
`focoRealUnidad(item, fce)`, `resolverZonaHO(perfil, opciones)`,
`categoriaDesdeTexto(texto)`, `parsearBonoDiarioHtml(html, servidor)`.

Reglas implementadas:

- Retorno = bonus/(100+bonus). Ciudad: base 18 + especialidad 15 crafteo /
  40 refinado (solo en su ciudad) + foco 59 + bono diario 10/20 si la
  categoría coincide. Artefactos y materiales con `maxreturnamount=0` no
  retornan.
- HO: sin base 18. Crafteo: general por poder 1–9 =
  0,6,11,15,18,20,22,24,26; solo especialidades del bioma
  (Forest=Lymhurst, Highland=Martlock, Steppe=Bridgewatch,
  Mountain=Fort Sterling, Swamp=Thetford): calidad Q1–Q6 = 1,6,11,16,21,26
  + especialista por poder 0,3.75,…,30. Refinado en HO: bonus fijo 15
  (antes de foco/diario). Mapa no encontrado → aviso en la fila y sin
  especialidad, salvo fallback manual `hoBioma`/`hoCalidad` en filtros.
- FCE: foco real = base × 0,5^(FCE/10000) por unidad. Maestría +30/nivel,
  spec propia +280/nivel (capas 370, bolsas 340), hermanas +30/nivel.
  Emparejamiento de `perfil.niveles` tolerante: rama por alias ES/EN sin
  acentos («Espadas», «Armadura de cuero», «Refinado de mineral»…),
  especialización por nombre EN/ES, línea o subcategoría («Broadsword»,
  «Espada ancha»); en refinado, spec por tier («T6»).
- Calidad esperada (equipo, `perfil.calidadEsperada`, defecto sí): una
  tirada base Normal 68,9% · Bueno 25% · Sobresaliente 5% · Excelente 1% ·
  Obra maestra 0,1%; los puntos de calidad añaden tiradas y se queda el
  mejor resultado (cada 100 puntos una tirada garantizada, el resto es la
  probabilidad de otra). Puntos: maestría +0,75/nivel, spec propia
  +6,75/nivel, hermanas +0,75/nivel aprox., foco +50; ciudad/HO y bono
  diario no dan puntos. Cada vía de venta se valora Σ probabilidad ×
  precio de cada calidad en ese mercado (AODP `qualities=1..5`; sin
  precio fresco de una calidad se usa el de la inferior), con ingreso
  esperado con/sin foco por separado. Comida/pociones/refinados sin
  calidades. Interruptor apagado = solo calidad Normal.
- Costes: materiales a la orden de venta más barata entre las 7 ciudades
  (sin Black Market), tarifa = itemValue × 0,1125 × tarifa/100
  (`tarifaHO` en HO). Venta comparada entre dos vías y gana la de mayor
  ingreso neto: orden de venta en la mejor ciudad (impuesto 4% premium /
  8% + setup 2,5%) frente a venta instantánea en el Black Market (orden
  de compra más alta del NPC, solo impuesto; ahí no hay órdenes de
  venta). La vía perdedora viaja en `venta.alternativa` para la
  comparativa, y si gana BM (`venta.esBlackMarket`) la fila avisa del
  transporte a Caerleon por zonas rojas. `modoVenta: "instantanea"`
  explícito limita a BM.
- Compra en una ciudad (solo plan, no ranking): cada material lleva
  `preciosPorCiudad` (precio en cada ciudad con precio registrado,
  también viejos marcados). El plan elige ciudad base —la de crafteo si
  tiene todos los precios; si no, la ciudad única más barata para todo—
  y, si algún material se compra fuera, ofrece solo el botón «Comprar
  todo en [base] (+N, sin viajes)», que recalcula lista, inversión y
  beneficio. Sin sección de viajes ni avisos de compensación.
- Precios viejos/atípicos: para elegir venta principal y ranking se
  descartan precios más viejos que `edadMaxHoras`. El reparto manual del
  plan recibe además todos los mercados con algún precio registrado
  (`mercadosVentaReparto`), marcados `precioViejo` si superan ese límite,
  para poder repartir asumiendo el riesgo; solo se bloquea un mercado
  sin precio nunca. Con ≥3 ciudades, compras <20% de la mediana; las
  ventas >3× la mediana se capan provisionalmente sin excluir la ciudad.
  Después, en la ruta, el precio de venta usado se capa a 1,2× el precio
  medio real de venta de los últimos 7 días en ese mercado (historial
  AODP; con calidad esperada, el capado es por calidad contra el precio
  medio local de esa calidad). Segundo techo solo para órdenes absurdas:
  si además la orden supera 3× la mediana de las órdenes de las demás
  ciudades (≥3 de referencia), el precio usado tampoco supera 1,2× esa
  mediana entre ciudades —la media local puede venir inflada por un pico
  de ventas caras ya pasado (gigantismo T7.1 en Fort Sterling: orden
  troll de 7,5M, media local 59.104, cap solo local 70.925 frente a
  ~47.000 reales y mediana de las demás ciudades 39.983; con el segundo
  techo, 47.980)—. No se aplica si la orden no supera su media local
  (mercado caro legítimo). Si el original supera ese umbral se marca
  `venta.precioMercadoFino` y fila/detalle avisan «precio muy por encima
  de la media, mercado fino» (`venta.precioAjustado`,
  `venta.precioReferenciaHistorica`): una orden troll de 14M no encabeza
  el ranking y una orden cara en un mercado fino no infla el beneficio
  un refresco para desplomarse al siguiente. La referencia es local, así
  que un mercado legítimamente caro (guiso en Lymhurst) no se capa
  contra la media global. Cada precio lleva fecha y edad en horas.
- Salida por objeto (`ResultadoCraft`): desglose de bonus y retorno
  con/sin foco, materiales con ciudad/edad/coste bruto y neto, coste,
  venta, beneficio con/sin foco y principal (según `perfil.usarFoco`),
  ROI, foco real, `plataPorFoco` = (beneficio con foco − sin foco)/foco
  real, fame, y potencial diario: unidades limitadas por volumen, capital
  y foco (el menor manda, `factorLimitante`), × beneficio. El capital se
  supone inmovilizado un día por unidad, sin rotación intradía.

Verificación del ejemplo: T4 Broadsword, maestría 100 + spec 100 →
FCE 31.000, foco real 150,0; especialidad+foco → bonus 92, retorno 47,92%.

## `POST /api/ranking`

La sesión la exige el middleware (Clerk), como el resto de la API. El
perfil viaja en el cuerpo y **no se persiste** aquí.

Request:

```jsonc
{
  "perfil": { /* Perfil de lib/profile.ts; se normaliza en servidor */ },
  "filtros": {
    "tiers": [4,5,6,7,8],        // defecto todos
    "enchantMax": 2,              // defecto 2 (0–4); .3/.4 piden más datos AODP
    "edadMaxHoras": 24,           // defecto 24; 0/null = sin filtro
    "modoVenta": "orden",         // "orden" | "instantanea"
    "orden": "potencialDiario",   // potencialDiario|beneficioUnidad|roi|plataPorFoco|volumenDiario
    "limite": 60,                 // 1–100
    "categorias": ["sword"],      // opcional; acepta alias ES/EN
    "incluirRefinados": true,
    "soloRentables": false,
    "soloDesbloqueados": false,   // true: solo tiers desbloqueados por maestría de rama del perfil (Plan del día)
    "hoBioma": "Forest",          // fallback manual HO (con hoCalidad 1–6)
    "hoCalidad": 4,
    "bonoDiarioManual": [{ "categoria": "sword", "valor": 10 }], // opcional, sustituye al automático
    "sinBonoDiario": false
  }
}
```

Los filtros escalares también se aceptan por query string
(`?tiers=4,5&enchantMax=1&orden=roi`), con prioridad sobre el cuerpo.

Response 200:

```jsonc
{
  "ok": true,
  "servidor": "europe",
  "generadoEn": "2026-12-30T18:40:00.000Z",
  "filtrosAplicados": { /* eco de filtros + lugarCrafteo/usarFoco */ },
  "bonoDiario": {
    "fuente": "albionfreemarket.com",   // | "manual" | "ninguna"
    "bonos": [{ "categoria": "leather_armor", "valor": 10, "nombreOriginal": "Leather Jacket" }]
  },
  "avisos": ["…"],               // bono diario no leído, lotes fallidos, etc.
  "estadisticas": {
    "candidatos": 4257, "conPrecios": 3100,
    "descartados": { "sin precio de venta": 900 },
    "idsConsultados": 5000, "lotesAodp": 25
  },
  "resultados": [ /* ResultadoCraft[], top `limite` ya ordenado */ ]
}
```

Errores: `400 {ok:false,error}` cuerpo no JSON; `502 {ok:false,error}` si
AODP no responde en ningún lote. Fallos parciales (algún lote, historial,
bono diario) no tumban la respuesta: van en `avisos` y se calcula con lo
que hay, sin inventar datos.

Cómo trabaja: precios AODP (`europe|west|east.albion-online-data.com`,
8 mercados, `qualities=1` y `2,3,4,5` solo para objetos con calidad
esperada) en lotes de 200 ids, concurrencia 4, caché
15 min (memoria + `revalidate`); historial (`time-scale=24`, media de los últimos 7 días en los 8 mercados:
volumen en la ciudad de venta y precio medio real para el anti-troll) solo
para un pool de hasta ~450 mejores candidatos (top por el orden pedido ∪
top por plata/foco ∪ top por beneficio); sin ventas en la ciudad de venta,
volumen 0 y potencial a cero en esa ciudad, con aviso; bono diario parseado del HTML SSR de
`albionfreemarket.com/daily-bonus` por servidor (caché 30 min).

## Limitaciones honestas

- Calidad normal (quality=1) siempre: no se modela el proc de calidad ni
  su prima de precio.
- Sin diarios de trabajador, sin coste de transporte entre ciudades y sin
  tiempo de venta: el potencial por volumen supone vender todo el volumen
  diario medio de esa ciudad a ese precio.
- La fame de comida/pociones y la tarifa de estación de comida son
  aproximaciones (la comida real paga por nutrición, no por item value).
- El bono diario depende del HTML de un tercero; si cambia, se calcula sin
  bono y se avisa (hay override manual en filtros).
- Con `enchantMax: 4` y todos los tiers se consultan ~8.000 ids a AODP:
  la primera petición sin caché puede tardar; por eso el defecto es 2.

## Encantar con runas/almas/reliquias

En el detalle de equipo .1–.3 se compara craftear encantado directo
frente a craftear la versión anterior (y la .0 si es .2/.3) y encantar
en la Fundición de artefactos: .0→.1 runas, .1→.2 almas, .2→.3
reliquias, del tier del objeto, 12× los materiales de la receta sin
artefacto por paso, sin retorno. A .4 no se puede encantar. El plan
usa por defecto la vía más barata y la lista incluye las
runas/almas/reliquias sin retorno.
