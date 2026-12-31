import { NextResponse } from "next/server";
import { HOSTS, obtenerVolumenPorMercado } from "@/lib/mercado";
import type { Perfil } from "@/lib/profile";

// Volumen diario por mercado de unos pocos materiales, para estimar el
// impacto en precio al comprar cantidades grandes en los planes.
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const servidor = (["europe", "americas", "asia"].includes(body.servidor) ? body.servidor : "europe") as Perfil["servidor"];
    const ids = (Array.isArray(body.ids) ? body.ids : [])
      .filter((x: unknown): x is string => typeof x === "string" && /^[A-Z0-9_@]+$/.test(x))
      .slice(0, 60);
    if (!ids.length) return NextResponse.json({ ok: true, volumenes: {} });
    const volumenes = await obtenerVolumenPorMercado(HOSTS[servidor], ids);
    return NextResponse.json({ ok: true, volumenes });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "error" }, { status: 502 });
  }
}
