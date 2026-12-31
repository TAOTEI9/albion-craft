import type { Metadata, Viewport } from "next";
import Link from "next/link";
import CookieConsent, {
  BotonPreferenciasCookies,
} from "@/components/CookieConsent";
import "./globals.css";

export const metadata: Metadata = {
  title: "Albion Craft — Qué craftear en Albion Online",
  description: "Qué craftear en Albion Online según beneficio y volumen. Herramienta de fans no oficial.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#17110a" };

// Sin cuentas ni login: se entra directo y el perfil del jugador se
// guarda solo en su dispositivo (localStorage), nunca en un servidor.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
        <footer
          style={{
            maxWidth: 860,
            margin: "0 auto",
            // Hueco inferior para que la barra de pestañas de la app
            // (fija) no tape los enlaces legales.
            padding: "4px 16px calc(76px + env(safe-area-inset-bottom, 0px))",
            color: "var(--muted)",
            fontSize: ".85rem",
            textAlign: "center",
          }}
        >
          <Link href="/info" style={{ color: "var(--muted)" }}>
            Qué es Albion Craft
          </Link>
          {" · "}
          <Link href="/privacidad" style={{ color: "var(--muted)" }}>
            Privacidad
          </Link>
          {" · "}
          <Link href="/terminos" style={{ color: "var(--muted)" }}>
            Términos
          </Link>
          {" · "}
          <BotonPreferenciasCookies />
          <div style={{ marginTop: 6 }}>
            Herramienta de fans no oficial, sin afiliación con Sandbox
            Interactive.
          </div>
        </footer>
        <CookieConsent />
      </body>
    </html>
  );
}
