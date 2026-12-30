"use client";

import { useEffect, useState } from "react";
import {
  EVENTO_CONSENTIMIENTO,
  leerConsentimiento,
  type EleccionCookies,
} from "@/lib/consentimiento";

// Hueco publicitario INACTIVO por defecto.
//
// Hoy no carga ningún script de terceros ni muestra anuncios reales.
// Solo renderiza (un marcador discreto, todavía sin anuncio) si se cumplen
// TODAS estas condiciones:
//   1. NEXT_PUBLIC_ADS_ENABLED=true
//   2. NEXT_PUBLIC_ADSENSE_CLIENT_ID tiene un ID real (ca-pub-…)
//   3. La persona aceptó las cookies en CookieConsent
// En cualquier otro caso devuelve null: ni hueco vacío ni scripts.
//
// TODO(activación AdSense): cuando exista cuenta aprobada con dominio
// propio (ver docs/publicidad.md), sustituir el marcador por el bloque
// real de AdSense usando `slot`, y pasar el consentimiento a una CMP
// certificada por Google para la UE. No pegar aquí ningún ID inventado.

const ANUNCIOS_ACTIVOS = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";
const ID_EDITOR = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim();

export default function AdSlot({
  slot,
  etiqueta = "Publicidad",
}: {
  /** ID del bloque de anuncios de AdSense (data-ad-slot), cuando exista. */
  slot?: string;
  etiqueta?: string;
}) {
  const [consentimiento, setConsentimiento] = useState<EleccionCookies | null>(
    null,
  );

  useEffect(() => {
    setConsentimiento(leerConsentimiento());
    const alCambiar = (e: Event) =>
      setConsentimiento((e as CustomEvent<EleccionCookies>).detail);
    window.addEventListener(EVENTO_CONSENTIMIENTO, alCambiar);
    return () => window.removeEventListener(EVENTO_CONSENTIMIENTO, alCambiar);
  }, []);

  if (!ANUNCIOS_ACTIVOS || !ID_EDITOR || consentimiento !== "aceptado") {
    return null;
  }

  // Marcador de posición: aún no es un anuncio. Mantiene el tamaño acotado
  // para no romper el móvil ni empujar el contenido (sin scroll lateral,
  // altura mínima reservada).
  return (
    <aside
      aria-label={etiqueta}
      data-ad-slot={slot}
      style={{
        boxSizing: "border-box",
        width: "100%",
        maxWidth: "100%",
        minHeight: 100,
        margin: "16px 0",
        padding: "10px 12px",
        border: "1px dashed var(--line)",
        borderRadius: 12,
        color: "var(--muted)",
        fontSize: ".8rem",
        textAlign: "center",
        overflow: "hidden",
      }}
    >
      {etiqueta}
      {/* TODO: bloque real de AdSense aquí (ver docs/publicidad.md). */}
    </aside>
  );
}
