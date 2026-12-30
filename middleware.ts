import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const clerkConfigurado = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);

// Públicas sin cuenta: acceso y las páginas abiertas de información,
// privacidad y términos (más /setup, que solo explica la instalación).
// Todo lo demás (la app en / y la API) exige sesión.
const esPublica = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/info",
  "/privacidad",
  "/terminos",
  "/setup",
]);

// Login obligatorio: sin sesión no se entra a ninguna pestaña ni a la API.
// Si Clerk aún no está instalado, la app no simula un login: muestra /setup.
export default clerkConfigurado
  ? clerkMiddleware(async (auth, req) => {
      if (!esPublica(req)) await auth.protect();
    })
  : function middleware(req: Request) {
      const url = new URL(req.url);
      // Sin Clerk, /sign-in y /sign-up no pueden funcionar: van a /setup.
      if (["/setup", "/info", "/privacidad", "/terminos"].includes(url.pathname))
        return NextResponse.next();
      return NextResponse.redirect(new URL("/setup", url.origin));
    };

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
