# Albion Craft

App web (móvil primero, en español) para decidir qué craftear en Albion Online
según beneficio y volumen de ventas. Herramienta de fans no oficial, sin
afiliación con Sandbox Interactive.

## Arquitectura (ruta gratuita, sin dominio de pago)

| Pieza | Elección | Coste |
|---|---|---|
| Alojamiento | Vercel Hobby, subdominio gratuito `*.vercel.app` | 0 € |
| Cuentas | Ninguna: sin registro ni login, se entra directo | 0 € |
| Perfil | Sin cuenta: se guarda solo en el dispositivo (localStorage, apagable y borrable en «Mi perfil») y se carga solo al entrar; defecto Europe + Premium | 0 € |
| Precios | Albion Online Data Project (AODP), caché de 15 min en el servidor | 0 € |
| Base de datos | No hace falta: ningún dato del jugador se guarda en servidor | 0 € |

Dominio: `albioncraft.vetotokens.com` (subdominio de un dominio de Ernest,
DNS en Cloudflare) además del `*.vercel.app` de Vercel. El recurso Clerk que
se instaló en Vercel ya no lo usa la app (decisión de Ernest, 2026-12-30:
sin login; el perfil se guarda solo en el dispositivo); puede borrarse cuando quiera.

## Variables de entorno

Ninguna obligatoria: sin cuentas, la app funciona sin variables. Ver
`.env.example` (solo publicidad inactiva, sin valores reales).

## Desarrollo y despliegue

```bash
npm install
npm run build   # verificación local
npm run dev     # desarrollo
```

Despliegue: proyecto `albion-craft` en el equipo de Vercel de Ernest,
framework Next.js, producción en https://albioncraft.vetotokens.com (y
https://albion-craft-orcin.vercel.app). Flujo Git→Vercel: el código vive en
el repo de GitHub `TAOTEI9/albion-craft` (rama `main`) enlazado al proyecto
de Vercel; cada push a `main` despliega automáticamente a producción. No
subir nunca secretos: `.env*.local` está en `.gitignore`.

## Estado (fase 2, 2026-12-30)

Funciona: entrada directa sin cuenta, perfil guardado en el dispositivo
(se rellena en «Mi perfil» y se carga solo al entrar), ranking de crafteo
completo (recetas de ao-bin-dumps en `lib/data/items.json`, retorno,
bonos de ciudad/HO por mapa con `lib/data/zones.json`, FCE, volumen diario
AODP, bono diario automático, plata por foco, potencial limitado por
volumen/capital/foco), Estudiar automático por rama con tres vías, Rutas
mapa a mapa sobre el grafo real (`lib/data/world.json`, 442 zonas) con
«Ir a mi HO» y portales de Caminos registrados con cuenta atrás y
comparativa con/sin Caminos. Regenerar datos tras parche:
`node scripts/build-game-data.mjs` y `node scripts/build-world-data.mjs`.

## Publicidad (preparado, sin activar)

Decisión de Ernest (2026-12-30): anuncios solo cuando la app esté acabada y
con algo de tráfico; desde ya se deja el terreno preparado.

- Hecho: páginas públicas sin login `/info`, `/privacidad` y `/terminos`
  (borrador: faltan responsable y correo de contacto), consentimiento de
  cookies montado y `components/AdSlot.tsx` inactivo. Pasos en
  `docs/publicidad.md`.
- Al activar anuncios habrá que: (1) salir del plan Hobby de Vercel —es solo
  uso personal no comercial— pasando a Pro o a un alojamiento que permita uso
  comercial; (2) tener dominio propio, porque una red como AdSense no aprueba
  un subdominio `*.vercel.app` que no controlas; (3) completar la política de
  privacidad, añadir consentimiento de cookies (UE) y el `ads.txt` con el ID
  de editor real. Sin ID no se crea `ads.txt`: uno vacío o inventado no sirve.

## Qué falta

- Responsable legal y correo de contacto en privacidad/términos.
- (Opcional) Borrar el recurso Clerk de Vercel y sus variables: la app ya
  no lo usa.
- Calidad del objeto (proc y prima), diarios de trabajador, coste de
  transporte en el ranking.
- APK: envolver la web con Capacitor (icono, nombre, pantalla de carga,
  clave de firma con copia en dos sitios), APK directo para probar y
  Google Play después (cuenta 25 USD, prueba cerrada 12 personas/14 días).
