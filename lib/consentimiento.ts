// Consentimiento de cookies/publicidad, guardado SOLO en el dispositivo
// (localStorage). Hoy no se carga ningún script de terceros: esta elección
// es el terreno preparado para cuando haya publicidad. Sin un «aceptado»
// explícito, AdSlot no renderiza nada.

export type EleccionCookies = "aceptado" | "rechazado";

export const CLAVE_CONSENTIMIENTO = "albion-craft:consentimiento-cookies";

// Eventos para comunicar componentes sin estado global: CookieConsent avisa
// al guardar, y el enlace «Cookies» del pie pide reabrir el aviso.
export const EVENTO_CONSENTIMIENTO = "albion-craft:consentimiento";
export const EVENTO_ABRIR_COOKIES = "albion-craft:abrir-cookies";

export function leerConsentimiento(): EleccionCookies | null {
  try {
    const bruto = window.localStorage.getItem(CLAVE_CONSENTIMIENTO);
    if (!bruto) return null;
    const datos = JSON.parse(bruto) as { eleccion?: unknown };
    return datos.eleccion === "aceptado" || datos.eleccion === "rechazado"
      ? datos.eleccion
      : null;
  } catch {
    return null;
  }
}

export function guardarConsentimiento(eleccion: EleccionCookies) {
  try {
    window.localStorage.setItem(
      CLAVE_CONSENTIMIENTO,
      JSON.stringify({ eleccion, fecha: new Date().toISOString(), version: 1 }),
    );
  } catch {
    // Si el navegador bloquea localStorage, la elección vale para esta
    // visita vía evento; sin guardado, el aviso volverá a salir.
  }
  window.dispatchEvent(
    new CustomEvent<EleccionCookies>(EVENTO_CONSENTIMIENTO, { detail: eleccion }),
  );
}
