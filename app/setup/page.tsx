export default function SetupPage() {
  return (
    <main className="centro">
      <h1>Albion Craft</h1>
      <p className="muted" style={{ maxWidth: 480 }}>
        La app está desplegada, pero falta el último paso para activar el acceso con correo:
        instalar <strong>Clerk</strong> (plan gratuito) desde el marketplace de Vercel en este proyecto.
        Hasta entonces no hay entrada: no simulamos un login falso.
      </p>
      <div className="card" style={{ textAlign: "left", maxWidth: 520 }}>
        <strong>Pasos para el dueño del proyecto</strong>
        <ol>
          <li>En Vercel, abre el proyecto <code>albion-craft</code> → pestaña <em>Integrations</em> (o Marketplace).</li>
          <li>Busca <strong>Clerk</strong>, instálalo con el plan <strong>Hobby (gratuito)</strong> y acepta sus términos.</li>
          <li>Conéctalo a este proyecto: inyectará <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> y <code>CLERK_SECRET_KEY</code>.</li>
          <li>En el panel de Clerk, deja como método de acceso el <strong>código por correo</strong> y desactiva la contraseña.</li>
          <li>Vuelve a desplegar (Deployments → Redeploy). Al terminar, esta pantalla desaparece y aparecerá el acceso con correo.</li>
        </ol>
      </div>
      <p className="muted">Herramienta de fans no oficial, sin afiliación con Sandbox Interactive.</p>
    </main>
  );
}
