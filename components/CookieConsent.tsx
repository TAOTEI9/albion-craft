"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  EVENTO_ABRIR_COOKIES,
  guardarConsentimiento,
  leerConsentimiento,
  type EleccionCookies,
} from "@/lib/consentimiento";

// Aviso de cookies básico. Hoy la app no usa cookies propias (sin cuentas
// ni sesión) y no carga terceros, así que aceptar/rechazar no activa nada:
// la elección queda guardada en el dispositivo para cuando haya publicidad.
// TODO(activación AdSense): sustituir por una CMP certificada por Google
// para la UE antes de mostrar anuncios personalizados (docs/publicidad.md).
export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(leerConsentimiento() === null);
    const abrir = () => setVisible(true);
    window.addEventListener(EVENTO_ABRIR_COOKIES, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_COOKIES, abrir);
  }, []);

  if (!visible) return null;

  const elegir = (eleccion: EleccionCookies) => {
    guardarConsentimiento(eleccion);
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Aviso de cookies"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        // Por encima de la barra de pestañas de la app, sin taparla del todo.
        bottom: "calc(64px + env(safe-area-inset-bottom, 0px))",
        zIndex: 50,
        maxWidth: 560,
        margin: "0 auto",
        boxSizing: "border-box",
        background: "var(--card)",
        border: "1px solid var(--line)",
        borderRadius: 14,
        padding: "14px 16px",
        boxShadow: "0 8px 30px rgba(0,0,0,.45)",
        fontSize: ".92rem",
      }}
    >
      <p style={{ margin: "0 0 6px" }}>
        <strong>Cookies.</strong> Hoy Albion Craft solo usa las cookies
        necesarias para tu sesión y no muestra publicidad ni seguimiento. Si
        en el futuro hay anuncios, solo se cargarían con tu permiso.{" "}
        <Link href="/privacidad" style={{ color: "var(--accent)" }}>
          Más información
        </Link>
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => elegir("aceptado")}
          style={{ flex: "1 1 140px", marginTop: 8 }}
        >
          Aceptar
        </button>
        <button
          type="button"
          className="secundario"
          onClick={() => elegir("rechazado")}
          style={{ flex: "1 1 140px", marginTop: 8 }}
        >
          Rechazar
        </button>
      </div>
    </div>
  );
}

// Enlace para el pie: permite cambiar la elección en cualquier momento,
// como exige la normativa de la UE (retirar el consentimiento debe ser
// tan fácil como darlo).
export function BotonPreferenciasCookies() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_COOKIES))}
      style={{
        background: "none",
        border: 0,
        padding: 0,
        margin: 0,
        color: "var(--muted)",
        fontSize: "inherit",
        fontWeight: 400,
        textDecoration: "underline",
        cursor: "pointer",
      }}
    >
      Cookies
    </button>
  );
}
