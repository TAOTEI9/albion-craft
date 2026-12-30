import { auth, clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Borrado de la cuenta de la sesión actual (derecho de supresión, RGPD).
// Borra el usuario de Clerk, y con él su correo y su perfil privado
// (vive en los metadatos privados de ese usuario). Los portales guardados
// en el dispositivo los limpia el cliente; nunca estuvieron en el servidor.
//
// Exige confirmación explícita en el cuerpo para que un DELETE accidental
// o de otro código no baste: { "confirmacion": "BORRAR" }.
export async function DELETE(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  }

  const cuerpo = (await req.json().catch(() => null)) as {
    confirmacion?: unknown;
  } | null;
  if (cuerpo?.confirmacion !== "BORRAR") {
    return NextResponse.json(
      { error: "Falta la confirmación de borrado" },
      { status: 400 },
    );
  }

  try {
    const client = await clerkClient();
    await client.users.deleteUser(userId);
  } catch {
    return NextResponse.json(
      { error: "No se pudo borrar la cuenta. Inténtalo de nuevo." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
