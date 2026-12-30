# Publicidad (AdSense): estado y pasos de activación

Decisión de Ernest (2026-12-30): anuncios solo cuando la app esté acabada y
con algo de tráfico. Esto deja el terreno preparado **sin activar nada**: no
hay scripts de terceros, no hay IDs y no hay `ads.txt`.

## Qué hay ya en el código

| Pieza | Estado |
|---|---|
| `components/AdSlot.tsx` | Hueco inactivo. Devuelve `null` salvo que `NEXT_PUBLIC_ADS_ENABLED=true`, exista `NEXT_PUBLIC_ADSENSE_CLIENT_ID` real **y** la persona haya aceptado cookies. Aun así solo pinta un marcador «Publicidad» con un TODO: no carga scripts. **Sin montar** en ninguna página todavía. |
| `components/CookieConsent.tsx` | Aviso aceptar/rechazar, elección en `localStorage` (`lib/consentimiento.ts`), sin cargar terceros. **Montado** en `app/layout.tsx`, con enlace «Cookies» en el pie para cambiar la elección. |
| `/info`, `/privacidad`, `/terminos` | Páginas públicas sin login (middleware). Contenido abierto que AdSense exige revisar. Privacidad/términos en borrador: faltan responsable y correo de contacto. |
| `public/ads.txt` | **No existe a propósito.** Sin ID de editor real, un `ads.txt` vacío o inventado no sirve y puede dar problemas. |
| Variables | `NEXT_PUBLIC_ADS_ENABLED` y `NEXT_PUBLIC_ADSENSE_CLIENT_ID` documentadas en `.env.example`, sin valores. |

## Por qué no se puede activar hoy

1. **Vercel Hobby no permite uso comercial.** Mostrar anuncios es uso
   comercial: hay que pasar a Vercel Pro o a un alojamiento que lo permita.
2. **Sin dominio propio, AdSense no aprueba.** Un subdominio `*.vercel.app`
   no es un sitio que controles; AdSense revisa y aprueba dominios propios.
3. **Faltan datos legales**: responsable y correo de contacto en
   `/privacidad` y `/terminos`.

## Pasos exactos para activar AdSense (en orden)

1. **Dominio propio**: comprar el dominio, conectarlo al proyecto en Vercel
   (Settings → Domains) y comprobar que la app responde en él con HTTPS.
   Actualizar en Clerk el dominio de producción si lo pide.
2. **Salir de Hobby**: pasar el equipo de Vercel a Pro (o mover el proyecto
   a un alojamiento que permita uso comercial) **antes** de mostrar el
   primer anuncio.
3. **Completar lo legal**: rellenar responsable y correo de contacto en
   `app/privacidad/page.tsx` y `app/terminos/page.tsx`, quitar los avisos
   de borrador, y actualizar la sección de cookies/publicidad describiendo
   AdSense (cookies publicitarias, personalización, enlaces a las políticas
   de Google).
4. **Cuenta de AdSense**: crearla en adsense.google.com con el dominio
   propio, completar datos fiscales/pago y esperar la revisión del sitio
   (necesita las páginas públicas accesibles y contenido suficiente: por eso
   `/info` es pública). No inventar ni reutilizar IDs de otra cuenta.
5. **CMP certificada UE**: antes de anuncios personalizados a usuarios del
   EEE/Reino Unido/Suiza, usar una plataforma de consentimiento certificada
   por Google (la propia de AdSense, «Privacy & messaging», o una CMP
   certificada de terceros) y sustituir el aviso básico actual. Sin
   consentimiento no se carga nada publicitario.
6. **ads.txt con el ID real**: crear `public/ads.txt` con la línea que dé
   AdSense, del tipo:
   `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`
   (con el `pub-…` real de la cuenta). Verificar que responde en
   `https://<dominio>/ads.txt`.
7. **Código**: en `components/AdSlot.tsx`, sustituir el marcador por el
   bloque real de AdSense (script + `ins.adsbygoogle` con
   `data-ad-client` = ID real y `data-ad-slot` del bloque creado en el
   panel), cargándolo solo tras consentimiento. Montar `<AdSlot />` donde
   se decida (p. ej. al final de listas, nunca tapando pestañas ni
   botones) y comprobar en móvil que no rompe el diseño ni desplaza
   contenido.
8. **Variables en Vercel** (Production): `NEXT_PUBLIC_ADS_ENABLED=true` y
   `NEXT_PUBLIC_ADSENSE_CLIENT_ID=ca-pub-…` (el real). Redeploy.
9. **Comprobación final**: con cookies rechazadas no se carga ningún script
   de Google (pestaña Red del navegador); con aceptadas, el anuncio carga;
   `ads.txt` correcto; políticas actualizadas; sin clics propios en los
   anuncios (motivo de cierre de cuenta).

## Para apagarlo

Poner `NEXT_PUBLIC_ADS_ENABLED=false` (o quitarla) y redeploy: `AdSlot`
vuelve a no renderizar nada.
