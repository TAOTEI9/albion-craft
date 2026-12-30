import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import Link from "next/link";
import CookieConsent, {
  BotonPreferenciasCookies,
} from "@/components/CookieConsent";
import "./globals.css";

export const metadata: Metadata = {
  title: "Albion Craft",
  description: "Qué craftear en Albion Online según beneficio y volumen. Herramienta de fans no oficial.",
};

const clerkConfigurado = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const contenido = (
    <html lang="es">
      <body>
        {children}
        <footer
          style={{
            maxWidth: 760,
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
  return clerkConfigurado ? <ClerkProvider>{contenido}</ClerkProvider> : contenido;
}
