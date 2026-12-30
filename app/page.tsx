"use client";

export const dynamic = "force-dynamic";

import { UserButton } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { PERFIL_POR_DEFECTO, type Perfil } from "@/lib/profile";
import DeleteAccount from "@/components/DeleteAccount";
import AdSlot from "@/components/AdSlot";

const fmt = (n: number) => Math.round(n).toLocaleString("es-ES");
const edadTxt = (h: number | null) => h === null ? "sin dato" : h < 1 ? "hace <1 h" : h < 48 ? `hace ${Math.round(h)} h` : `hace ${Math.round(h / 24)} días`;

type Resultado = {
  id: string; nombre: string; nombreEs: string; tier: number; enchant: number; categoria: string;
  ciudadCrafteo: string; esEspecialidad: boolean; retorno: number;
  bonus: { base: number; especialidad: number; foco: number; diario: number; total: number };
  materiales: { id: string; cantidadPorUnidad: number; ciudadCompra: string; costeNeto: number; edadHoras: number | null }[];
  costeUnidad: number; tarifaEstacion: number;
  venta: { ciudad: string; precio: number; edadHoras: number | null; ingresoNeto: number };
  beneficioUnidad: number; roi: number; focoReal: number; plataPorFoco: number | null;
  volumenDiario: number | null; unidadesPotenciales: number; potencialDiario: number; factorLimitante: string;
  avisos: string[];
};

export default function Home() {
  const [tab, setTab] = useState<"craftear" | "estudiar" | "rutas" | "perfil">("craftear");
  const [perfil, setPerfil] = useState<Perfil>(PERFIL_POR_DEFECTO);
  const [aviso, setAviso] = useState("");
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [info, setInfo] = useState("Cargando ranking con precios reales…");
  const [orden, setOrden] = useState("potencialDiario");
  const [cargando, setCargando] = useState(false);

  const cargarRanking = useCallback(async (p: Perfil, ord: string) => {
    setCargando(true);
    try {
      const r = await fetch("/api/ranking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: p, filtros: { orden: ord, limite: 40 } }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setResultados(d.resultados);
      const bonos = (d.bonoDiario?.bonos ?? []).map((b: { nombreOriginal?: string; categoria: string; valor: number }) => `+${b.valor}% ${b.nombreOriginal ?? b.categoria}`).join(" · ");
      setInfo(`Precios AODP (${p.servidor}) leídos ${new Date(d.generadoEn).toLocaleTimeString("es-ES")}, refresco cada 15 min. ${d.estadisticas.candidatos} candidatos.${bonos ? ` Bono diario hoy: ${bonos}.` : ""}${d.avisos?.length ? " " + d.avisos.join(" ") : ""}`);
    } catch (e) { setInfo(`Error: ${(e as Error).message}`); }
    setCargando(false);
  }, []);

  useEffect(() => {
    fetch("/api/profile").then((r) => r.json()).then((d) => {
      const p = d.perfil ?? PERFIL_POR_DEFECTO;
      setPerfil(p); cargarRanking(p, "potencialDiario");
    }).catch(() => cargarRanking(PERFIL_POR_DEFECTO, "potencialDiario"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setInterval(() => cargarRanking(perfil, orden), 15 * 60 * 1000);
    return () => clearInterval(t);
  }, [perfil, orden, cargarRanking]);

  return (
    <main>
      <div className="row"><h1>Albion Craft</h1>{process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? <UserButton /> : null}</div>
      <div>
        <span className="chip">{perfil.servidor}</span>
        <span className="chip">{perfil.premium ? "Premium" : "Sin Premium"}</span>
        <span className="chip">{perfil.usarFoco ? `Con foco (${fmt(perfil.focoDisponible)})` : "Sin foco"}</span>
        <span className="chip">{perfil.lugarCrafteo === "ho" ? `HO: ${perfil.mapaHO || "sin mapa"}` : perfil.lugarCrafteo === "ciudad-normal" ? perfil.ciudadNormal : "Ciudad con bono"}</span>
        <span className="chip">Capital {fmt(perfil.capital)}</span>
      </div>
      {aviso && <div className="aviso">{aviso}</div>}

      {tab === "craftear" && (
        <section>
          <h2>Qué craftear</h2>
          <p className="muted">{info}</p>
          <p className="muted">Beneficio neto con materiales, retorno, bono de ciudad/HO, foco, tarifa de estación, impuesto y orden de venta. No descuenta transporte entre ciudades ni riesgo full loot. Cada precio lleva su antigüedad: Albion no tiene API oficial en tiempo real.</p>
          <label>Ordenar por</label>
          <select value={orden} onChange={(e) => { setOrden(e.target.value); cargarRanking(perfil, e.target.value); }}>
            <option value="potencialDiario">Potencial diario</option>
            <option value="beneficioUnidad">Beneficio por unidad</option>
            <option value="roi">ROI</option>
            <option value="plataPorFoco">Plata por foco</option>
            <option value="volumenDiario">Volumen diario</option>
          </select>
          <button className="secundario" disabled={cargando} onClick={() => cargarRanking(perfil, orden)}>{cargando ? "Actualizando…" : "Actualizar precios"}</button>
          {resultados.map((r) => (
            <details className="card" key={r.id}>
              <summary>
                <strong>{r.nombreEs || r.nombre}</strong> <span className="muted">T{r.tier}{r.enchant ? `.${r.enchant}` : ""}</span><br />
                <span className={r.beneficioUnidad >= 0 ? "pos" : "neg"}>{r.beneficioUnidad >= 0 ? "+" : ""}{fmt(r.beneficioUnidad)} plata/ud</span>
                {" · "}potencial {fmt(r.potencialDiario)}/día ({r.factorLimitante})
                {r.volumenDiario !== null && <> · vende {fmt(r.volumenDiario)}/día</>}
              </summary>
              <div className="muted">
                Craftear en {r.ciudadCrafteo}{r.esEspecialidad ? " (especialidad)" : ""} · retorno {(r.retorno * 100).toFixed(1)}% (bono {r.bonus.total}: base {r.bonus.base} + especialidad {r.bonus.especialidad} + foco {r.bonus.foco} + diario {r.bonus.diario})<br />
                Coste/ud {fmt(r.costeUnidad)} (tarifa estación {fmt(r.tarifaEstacion)}) · ROI {(r.roi * 100).toFixed(0)}%<br />
                Vender en {r.venta.ciudad} a {fmt(r.venta.precio)} ({edadTxt(r.venta.edadHoras)}), neto {fmt(r.venta.ingresoNeto)}<br />
                {perfil.usarFoco && <>Foco real/ud {fmt(r.focoReal)}{r.plataPorFoco !== null && <> · {r.plataPorFoco.toFixed(1)} plata por foco</>}<br /></>}
                Materiales: {r.materiales.map((m) => `${m.cantidadPorUnidad}× ${m.id} en ${m.ciudadCompra} (${edadTxt(m.edadHoras)})`).join(" · ")}
                {r.avisos.length > 0 && <><br />⚠️ {r.avisos.join(" ")}</>}
              </div>
            </details>
          ))}
          <AdSlot />
        </section>
      )}

      {tab === "estudiar" && <Estudiar perfil={perfil} />}
      {tab === "rutas" && <Rutas perfil={perfil} />}
      {tab === "perfil" && <PerfilTab perfil={perfil} setPerfil={setPerfil} setAviso={setAviso} alGuardar={(p) => cargarRanking(p, orden)} />}

      <nav className="tabs">
        {([["craftear", "Qué craftear"], ["estudiar", "Estudiar"], ["rutas", "Rutas"], ["perfil", "Mi perfil"]] as const).map(([id, nombre]) => (
          <button key={id} className={tab === id ? "activa" : ""} onClick={() => setTab(id)}>{nombre}</button>
        ))}
      </nav>
    </main>
  );
}

type FilaEstudio = { id: string; nombre: string; tier: number; enchant: number; via: string; costeUnidad: number; famaUnidad: number; ciudad: string; plataPorMilFama: number; objetosNecesarios: number; costeTotal: number; focoTotal: number; diasFoco: number };
const VIA: Record<string, string> = { "comprar-estudiar": "Comprar y estudiar", "craftear-estudiar": "Craftear y estudiar", "craftear-vender": "Craftear y vender" };

function Estudiar({ perfil }: { perfil: Perfil }) {
  const [categorias, setCategorias] = useState<string[]>([]);
  const [categoria, setCategoria] = useState("sword");
  const [famaObjetivo, setFamaObjetivo] = useState(1000000);
  const [conFoco, setConFoco] = useState(false);
  const [filas, setFilas] = useState<FilaEstudio[]>([]);
  const [estado, setEstado] = useState("");
  useEffect(() => { fetch("/api/study").then((r) => r.json()).then((d) => setCategorias((d.categorias ?? []).map((c: { categoria: string }) => c.categoria))).catch(() => {}); }, []);
  const calcular = async () => {
    setEstado("Calculando con precios reales…");
    try {
      const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil, categoria, famaObjetivo, conFocoEstudio: conFoco }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? r.status);
      setFilas(d.resultados);
      setEstado(`Rama ${d.categoria}${d.bonoDiario ? ` · bono diario +${d.bonoDiario}% aplicado` : ""}. Ordenado por plata por 1.000 de fama (menos = mejor; negativo = ganas plata). ${(d.avisos ?? []).join(" ")}`);
    } catch (e) { setEstado(`Error: ${(e as Error).message}`); }
  };
  return (
    <section>
      <h2>Estudiar una rama</h2>
      <p className="muted">Compara comprar y estudiar, craftear y estudiar, y craftear y vender, con precios reales y tu lugar de crafteo. Fama de estudio = fama de crafteo × 2,75 × bono diario × 1,59 con foco × 1,5 Premium. La calidad no afecta: compra la más barata.</p>
      <label>Rama</label>
      <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
        {(categorias.length ? categorias : [categoria]).map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <label>Fama que te falta</label>
      <input type="number" value={famaObjetivo} onChange={(e) => setFamaObjetivo(Number(e.target.value))} />
      <label><input type="checkbox" checked={conFoco} onChange={(e) => setConFoco(e.target.checked)} /> Estudiar con foco</label>
      <button onClick={calcular}>Calcular</button>
      {estado && <p className="muted">{estado}</p>}
      {filas.map((f, i) => (
        <div className="card" key={i}>
          <div className="row"><strong>{f.nombre} T{f.tier}{f.enchant ? `.${f.enchant}` : ""}</strong><span className={f.plataPorMilFama <= 0 ? "pos" : ""}>{fmt(f.plataPorMilFama)} /1.000 fama</span></div>
          <div className="muted">{VIA[f.via]} en {f.ciudad} · {fmt(f.famaUnidad)} fama/ud · coste {fmt(f.costeUnidad)}/ud<br />
          Necesitas {fmt(f.objetosNecesarios)} objetos · coste total {fmt(f.costeTotal)} plata{f.focoTotal > 0 && <> · foco {fmt(f.focoTotal)} ({f.diasFoco.toFixed(1)} días)</>}</div>
        </div>
      ))}
    </section>
  );
}

type Portal = { desde: string; hasta: string; caduca: number; cargas: number };
type Zona = { nombre: string; color: string; tier: number | null };
type RutaResp = {
  ok: boolean; error?: string; avisos?: string[];
  ruta?: { pasos: { orden: number; zona: Zona; llegadaPor: { tipo: string } | null }[]; resumen: { zonas: number; conteoPorColor: Record<string, number>; minutosEstimados: number; estimacionEtiqueta: string }; avisos: string[] };
  ahorro?: { pasos: number; minutosEstimados: number } | null;
};

function Rutas({ perfil }: { perfil: Perfil }) {
  const [origen, setOrigen] = useState("Bridgewatch");
  const [destino, setDestino] = useState("Caerleon");
  const [modo, setModo] = useState("segura");
  const [velocidad, setVelocidad] = useState("normal");
  const [sugerencias, setSugerencias] = useState<Zona[]>([]);
  const [campo, setCampo] = useState<"origen" | "destino">("origen");
  const [resp, setResp] = useState<RutaResp | null>(null);
  const [portales, setPortales] = useState<Portal[]>(() => { try { return JSON.parse(localStorage.getItem("portales") ?? "[]"); } catch { return []; } });
  const [pDesde, setPDesde] = useState(""); const [pHasta, setPHasta] = useState("");
  const [pMinutos, setPMinutos] = useState(720); const [pCargas, setPCargas] = useState(7);
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const vigentes = portales.filter((p) => p.caduca > Date.now());
  const guardarPortales = (l: Portal[]) => { setPortales(l); localStorage.setItem("portales", JSON.stringify(l)); };

  const buscar = async (texto: string, cual: "origen" | "destino") => {
    setCampo(cual);
    if (texto.length < 2) { setSugerencias([]); return; }
    const r = await fetch(`/api/routes?buscar=${encodeURIComponent(texto)}&limite=8`);
    const d = await r.json();
    setSugerencias(d.resultados ?? []);
  };
  const calcular = async (o = origen, d = destino) => {
    const r = await fetch("/api/routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origen: o, destino: d, modo, velocidad, portales: vigentes.map((p) => ({ desde: p.desde, hasta: p.hasta, caduca: new Date(p.caduca).toISOString(), cargas: p.cargas })) }) });
    setResp(await r.json());
  };
  const emoji: Record<string, string> = { azul: "🔵", amarilla: "🟡", roja: "🔴", negra: "⚫" };

  return (
    <section>
      <h2>Rutas mapa a mapa</h2>
      <p className="muted">Cualquier mapa a cualquier mapa, incluidos portales de reino a Tierras Lejanas. A Caerleon no hay ruta segura: mínimo 3 zonas rojas. Los portales de Caminos son aleatorios y el juego no los publica: registra los que explores y entran en el cálculo con su cuenta atrás.</p>
      <label>Origen</label>
      <input value={origen} onChange={(e) => { setOrigen(e.target.value); buscar(e.target.value, "origen"); }} />
      <label>Destino</label>
      <input value={destino} onChange={(e) => { setDestino(e.target.value); buscar(e.target.value, "destino"); }} />
      {sugerencias.length > 0 && <div className="card">{sugerencias.map((z) => (
        <button key={z.nombre} className="secundario" onClick={() => { if (campo === "origen") setOrigen(z.nombre); else setDestino(z.nombre); setSugerencias([]); }}>
          {emoji[z.color] ?? ""} {z.nombre}{z.tier ? ` T${z.tier}` : ""}
        </button>))}</div>}
      <label>Modo</label>
      <select value={modo} onChange={(e) => setModo(e.target.value)}>
        <option value="segura">Más segura</option><option value="rapida">Más rápida</option><option value="amarillo">Solo azul/amarilla</option>
      </select>
      <label>Velocidad de montura (estimación)</label>
      <select value={velocidad} onChange={(e) => setVelocidad(e.target.value)}>
        <option value="lenta">Lenta</option><option value="normal">Normal</option><option value="rapida">Rápida</option>
      </select>
      <button onClick={() => calcular()}>Calcular ruta</button>{" "}
      <button className="secundario" onClick={() => { setOrigen(destino); setDestino(origen); }}>⇄ Intercambiar</button>{" "}
      {perfil.tieneHO && perfil.mapaHO && <button className="secundario" onClick={() => { setDestino(perfil.mapaHO); calcular(origen, perfil.mapaHO); }}>Ir a mi HO ({perfil.mapaHO})</button>}

      {resp && !resp.ok && <div className="aviso">{resp.error}</div>}
      {resp?.ok && resp.ruta && (
        <div className="card">
          <div className="row"><strong>{resp.ruta.resumen.zonas} zonas</strong><span>~{fmt(resp.ruta.resumen.minutosEstimados)} min ({resp.ruta.resumen.estimacionEtiqueta})</span></div>
          <div className="muted">{Object.entries(resp.ruta.resumen.conteoPorColor).filter(([, n]) => n > 0).map(([c, n]) => `${emoji[c] ?? ""} ${n} ${c}`).join(" · ")}
          {resp.ahorro && <> · Por Caminos ahorras {resp.ahorro.pasos} zonas (~{fmt(resp.ahorro.minutosEstimados)} min)</>}</div>
          <ol>{resp.ruta.pasos.map((p) => <li key={p.orden}>{emoji[p.zona.color] ?? ""} {p.zona.nombre}{p.zona.tier ? ` T${p.zona.tier}` : ""}{p.llegadaPor?.tipo === "caminos" ? " (portal de Caminos)" : p.llegadaPor?.tipo === "portal-reino" ? " (portal de reino)" : ""}</li>)}</ol>
          {[...(resp.avisos ?? []), ...resp.ruta.avisos].map((a, i) => <div className="aviso" key={i}>{a}</div>)}
        </div>
      )}

      <h2>Portales de Caminos explorados</h2>
      <p className="muted">Se guardan en este dispositivo con cuenta atrás; al caducar salen solos de las rutas.</p>
      <label>Desde</label><input value={pDesde} onChange={(e) => setPDesde(e.target.value)} placeholder="Ej.: Bridgewatch" />
      <label>Hasta</label><input value={pHasta} onChange={(e) => setPHasta(e.target.value)} placeholder="Ej.: Darkbough Snag" />
      <label>Minutos que le quedan</label><input type="number" value={pMinutos} onChange={(e) => setPMinutos(Number(e.target.value))} />
      <label>Cargas</label><input type="number" value={pCargas} onChange={(e) => setPCargas(Number(e.target.value))} />
      <button onClick={() => { if (pDesde && pHasta) guardarPortales([...vigentes, { desde: pDesde, hasta: pHasta, caduca: Date.now() + pMinutos * 60000, cargas: pCargas }]); }}>Registrar portal</button>
      {vigentes.map((p, i) => {
        const min = Math.round((p.caduca - Date.now()) / 60000);
        return (
          <div className="card" key={i}>
            <div className="row"><strong>{p.desde} → {p.hasta}</strong><span className={min < 60 ? "neg" : ""}>{min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`}</span></div>
            <div className="muted">{p.cargas} cargas · full loot{min < 60 ? " · caduca en menos de 1 h" : ""}</div>
            <button className="secundario" onClick={() => guardarPortales(vigentes.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        );
      })}
    </section>
  );
}

function PerfilTab({ perfil, setPerfil, setAviso, alGuardar }: {
  perfil: Perfil; setPerfil: (p: Perfil) => void; setAviso: (s: string) => void; alGuardar: (p: Perfil) => void;
}) {
  const [texto, setTexto] = useState("");
  const set = (cambios: Partial<Perfil>) => setPerfil({ ...perfil, ...cambios });
  const guardar = async () => {
    const r = await fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(perfil) });
    setAviso(r.ok ? "Perfil guardado en tu cuenta. Solo tú lo ves." : "No se pudo guardar el perfil.");
    if (r.ok) alGuardar(perfil);
  };
  return (
    <section>
      <h2>Mi perfil</h2>
      <p className="muted">Guardado en tu cuenta, privado y sincronizado. Nadie ve el perfil de otro jugador.</p>
      <label>Servidor</label>
      <select value={perfil.servidor} onChange={(e) => set({ servidor: e.target.value as Perfil["servidor"] })}>
        <option value="europe">Europe</option><option value="americas">Americas</option><option value="asia">Asia</option>
      </select>
      <label><input type="checkbox" checked={perfil.premium} onChange={(e) => set({ premium: e.target.checked })} /> Tengo Premium</label>
      <label>Plata disponible para invertir</label>
      <input type="number" value={perfil.capital} onChange={(e) => set({ capital: Number(e.target.value) })} />
      <label><input type="checkbox" checked={perfil.usarFoco} onChange={(e) => set({ usarFoco: e.target.checked })} /> Calcular con foco</label>
      <label>Foco disponible</label>
      <input type="number" value={perfil.focoDisponible} onChange={(e) => set({ focoDisponible: Number(e.target.value) })} />
      <label>Tarifa de estación en ciudad (por 100 de nutrición)</label>
      <input type="number" value={perfil.tarifaEstacion} onChange={(e) => set({ tarifaEstacion: Number(e.target.value) })} />
      <label>Dónde crafteas</label>
      <select value={perfil.lugarCrafteo} onChange={(e) => set({ lugarCrafteo: e.target.value as Perfil["lugarCrafteo"] })}>
        <option value="ciudad-bono">Ciudad con bono (recomendado)</option>
        <option value="ciudad-normal">Una ciudad concreta</option>
        <option value="ho">Mi HO</option>
      </select>
      {perfil.lugarCrafteo === "ciudad-normal" && (<>
        <label>Ciudad</label>
        <select value={perfil.ciudadNormal} onChange={(e) => set({ ciudadNormal: e.target.value })}>
          {["Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Caerleon", "Brecilien"].map((c) => <option key={c}>{c}</option>)}
        </select></>)}
      <label><input type="checkbox" checked={perfil.tieneHO} onChange={(e) => set({ tieneHO: e.target.checked })} /> Tengo HO</label>
      {perfil.tieneHO && (<>
        <label>Mapa del HO (la app deduce bioma y calidad)</label>
        <input value={perfil.mapaHO} onChange={(e) => set({ mapaHO: e.target.value })} placeholder="Ej.: Darkbough Snag" />
        <label>Nivel de poder del HO (1–9)</label>
        <input type="number" min={1} max={9} value={perfil.poderHO} onChange={(e) => set({ poderHO: Number(e.target.value) })} />
        <label>Tarifa de estación del HO</label>
        <input type="number" value={perfil.tarifaHO} onChange={(e) => set({ tarifaHO: Number(e.target.value) })} />
      </>)}

      <h2>Maestría y especialización</h2>
      <p className="muted">Afectan al foco que gastas: maestría +30 de eficiencia por nivel, especialización propia +280.</p>
      {perfil.niveles.map((n, i) => (
        <div className="card" key={i}>
          <label>Rama</label>
          <input value={n.rama} onChange={(e) => { const l = [...perfil.niveles]; l[i] = { ...n, rama: e.target.value }; set({ niveles: l }); }} placeholder="Ej.: Espadas" />
          <label>Maestría (0–100)</label>
          <input type="number" min={0} max={100} value={n.maestria} onChange={(e) => { const l = [...perfil.niveles]; l[i] = { ...n, maestria: Number(e.target.value) }; set({ niveles: l }); }} />
          <label>Especialización (objeto)</label>
          <input value={n.especializacion} onChange={(e) => { const l = [...perfil.niveles]; l[i] = { ...n, especializacion: e.target.value }; set({ niveles: l }); }} placeholder="Ej.: Broadsword" />
          <label>Nivel de especialización (0–100)</label>
          <input type="number" min={0} max={100} value={n.nivelSpec} onChange={(e) => { const l = [...perfil.niveles]; l[i] = { ...n, nivelSpec: Number(e.target.value) }; set({ niveles: l }); }} />
          <button className="secundario" onClick={() => set({ niveles: perfil.niveles.filter((_, j) => j !== i) })}>Quitar rama</button>
        </div>
      ))}
      <button className="secundario" onClick={() => set({ niveles: [...perfil.niveles, { rama: "", maestria: 0, especializacion: "", nivelSpec: 0 }] })}>Añadir rama</button>
      <br />
      <button onClick={guardar}>Guardar perfil</button>

      <h2>Exportar / importar</h2>
      <textarea rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pega aquí un perfil exportado…" />
      <button className="secundario" onClick={() => setTexto(JSON.stringify(perfil))}>Exportar mi perfil</button>{" "}
      <button className="secundario" onClick={() => {
        try { setPerfil({ ...PERFIL_POR_DEFECTO, ...JSON.parse(texto) }); setAviso("Perfil importado. Pulsa «Guardar perfil» para fijarlo en tu cuenta."); }
        catch { setAviso("Ese texto no es un perfil válido."); }
      }}>Importar</button>

      <h2>Cuenta</h2>
      <DeleteAccount />
    </section>
  );
}
