export const dynamic = "force-dynamic";

import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main className="centro">
      <h1>Albion Craft</h1>
      <p className="muted">Entra con tu correo: te llega un código de un solo uso, sin contraseña.
        Tu perfil queda guardado en tu cuenta y sincronizado entre dispositivos.</p>
      <SignIn />
      <p className="muted">Herramienta de fans no oficial, sin afiliación con Sandbox Interactive.</p>
    </main>
  );
}
