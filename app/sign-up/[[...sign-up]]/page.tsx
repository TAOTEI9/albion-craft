export const dynamic = "force-dynamic";

import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="centro">
      <h1>Albion Craft</h1>
      <p className="muted">Crea tu cuenta con tu correo: te llega un código de un solo uso, sin contraseña.</p>
      <SignUp />
      <p className="muted">Herramienta de fans no oficial, sin afiliación con Sandbox Interactive.</p>
    </main>
  );
}
