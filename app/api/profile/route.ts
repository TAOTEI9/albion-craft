import { auth, clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { normalizarPerfil, PERFIL_POR_DEFECTO } from "@/lib/profile";

// El perfil vive en los metadatos PRIVADOS de la cuenta Clerk del jugador:
// solo el servidor puede leerlos y solo los de la sesión que pide. Nadie ve
// el perfil de otro. Si el perfil crece (red de portales, varios personajes)
// se migrará a Neon (ya instalado gratis en el equipo de Vercel).
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const guardado = (user.privateMetadata as { perfil?: unknown })?.perfil;
  return NextResponse.json({ perfil: guardado ? normalizarPerfil(guardado) : PERFIL_POR_DEFECTO, existe: Boolean(guardado) });
}

export async function PUT(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  const perfil = normalizarPerfil(await req.json().catch(() => null));
  if (JSON.stringify(perfil).length > 7000) {
    return NextResponse.json({ error: "Perfil demasiado grande" }, { status: 413 });
  }
  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, { privateMetadata: { perfil } });
  return NextResponse.json({ ok: true, perfil });
}

export async function DELETE() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, { privateMetadata: { perfil: null } });
  return NextResponse.json({ ok: true });
}
