# Albion Craft

App web (móvil primero, en español) para decidir qué craftear en Albion Online
según beneficio y volumen de ventas. Herramienta de fans no oficial, sin
afiliación con Sandbox Interactive.

## Arquitectura (ruta gratuita, sin dominio de pago)

| Pieza | Elección | Coste |
|---|---|---|
| Alojamiento | Vercel Hobby, subdominio gratuito `*.vercel.app` | 0 € |
| Cuentas | Clerk plan Hobby, instalado desde el marketplace de Vercel | 0 € |
| Login | Obligatorio, código de un solo uso al correo, sin contraseña, sin invitado | — |
| Perfil | Metadatos **privados** de la cuenta Clerk (solo el servidor los lee; nadie ve el de otro) | 0 € |
| Precios | Albion Online Data Project (AODP), caché de 15 min en el servidor | 0 € |
| Base de datos futura | Neon gratuito (ya instalado en el equipo de Vercel) cuando el perfil crezca: red de portales, varios personajes | 0 € |

El subdominio gratuito de Vercel no puede enviar correos (no se editan sus
registros SPF/DKIM); por eso los códigos los envía Clerk desde su dominio.
Si algún día se compra dominio propio, se migra sin perder usuarios.

## Variables de entorno

Las inyecta Clerk al instalarlo desde el marketplace de Vercel. Ver
`.env.example` (sin valores reales; nunca subir secretos al repo):

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`
- `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up`

Sin esas variables la app **no simula un login**: redirige todo a `/setup`
con los pasos de instalación. Con ellas, el middleware protege todas las
rutas y la API salvo `/sign-in` y `/sign-up`.

## Puesta en marcha (una vez)

1. En Vercel, proyecto `albion-craft` → Integrations/Marketplace → **Clerk**,
   plan Hobby gratuito, aceptar términos y conectar al proyecto.
   - Hecho el 2026-12-30: Ernest conectó Clerk al proyecto; las claves están
     inyectadas en Production y Preview y el acceso en vivo ya es el de Clerk.
     Pendiente opcional: poner el dominio de producción
     `albion-craft-orcin.vercel.app` en el recurso de Clerk en Vercel para
     pasar de instancia de desarrollo a producción.
2. En el panel de Clerk: método de acceso = **código por correo**;
   desactivar contraseña. Nombre de la app: «Albion Craft».
3. Redeploy en Vercel. La pantalla `/setup` desaparece y aparece el acceso.

## Desarrollo y despliegue

```bash
npm install
npm run build   # verificación local
npm run dev     # desarrollo (necesita las variables de Clerk en .env.local)
```

Despliegue: proyecto `albion-craft` en el equipo de Vercel de Ernest,
framework Next.js, producción en https://albion-craft-orcin.vercel.app.
Flujo Git→Vercel: el código vive en el repo de GitHub
`TAOTEI9/albion-craft` (rama `main`) enlazado al proyecto de Vercel; cada
push a `main` despliega automáticamente a producción. No subir nunca
secretos: las variables de Clerk las inyecta Vercel y `.env*.local` está en
`.gitignore`. El conector de Vercel no expone cambiar el dominio de
producción del recurso de Clerk: ese clic lo hace Ernest en Vercel →
Integrations → Clerk → recurso conectado → Production domain =
`albion-craft-orcin.vercel.app`; después redeploy porque las claves cambian.

## Estado (fase 2, 2026-12-30)

Funciona: login obligatorio por código al correo vía Clerk, perfil privado
por cuenta con importar/exportar y borrado de cuenta, ranking de crafteo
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
  `docs/publicidad.md`. El resto sigue exigiendo cuenta.
- Al activar anuncios habrá que: (1) salir del plan Hobby de Vercel —es solo
  uso personal no comercial— pasando a Pro o a un alojamiento que permita uso
  comercial; (2) tener dominio propio, porque una red como AdSense no aprueba
  un subdominio `*.vercel.app` que no controlas; (3) completar la política de
  privacidad, añadir consentimiento de cookies (UE) y el `ads.txt` con el ID
  de editor real. Sin ID no se crea `ads.txt`: uno vacío o inventado no sirve.

## Qué falta

- Dominio de producción en el recurso de Clerk (instancia de producción) y
  comprobar en el panel de Clerk: código por correo, contraseña desactivada,
  nombre «Albion Craft».
- Responsable legal y correo de contacto en privacidad/términos.
- Portales y varios personajes en la cuenta (Neon) en vez de dispositivo.
- Calidad del objeto (proc y prima), diarios de trabajador, coste de
  transporte en el ranking.
- APK: envolver la web con Capacitor (icono, nombre, pantalla de carga,
  clave de firma con copia en dos sitios), APK directo para probar y
  Google Play después (cuenta 25 USD, prueba cerrada 12 personas/14 días).
