// Optimizador de ruta del Plan del día.
//
// Las acciones son por objeto (comprar materiales → craftear → vender) con
// dependencias duras: una venta nunca va antes de craftear ese objeto,
// aunque la ciudad de venta ya se haya visitado para comprar. Si eso obliga
// a volver a una ciudad, la ruta lo refleja como una segunda visita.
//
// En cada visita se hace todo lo que ya se puede hacer en esa ciudad
// (comprar, craftear y vender lo desbloqueado): hacerlo antes nunca
// perjudica en este modelo, así que la decisión es solo el orden de visitas.
// Dijkstra sobre (acciones hechas, ciudad actual) minimizando minutos.

export type AccionRuta = { ciudad: string; deps: number[] };
export type VisitaRuta = { ciudad: string; acciones: number[] };

type Estado = {
  coste: number;
  ciudad: string;
  hechas: ReadonlySet<number>;
  visitas: VisitaRuta[];
};

export function optimizarRuta(
  acciones: AccionRuta[],
  ciudadBase: string,
  costeTramo: (desde: string, hasta: string) => number,
): VisitaRuta[] {
  if (!acciones.length) return [];
  const ciudades = [...new Set(acciones.map((a) => a.ciudad))];

  // Cierre de una visita: todo lo que se puede hacer en esa ciudad con lo
  // ya hecho, en orden de dependencia (comprar → craftear → vender).
  const cierre = (hechas: ReadonlySet<number>, ciudad: string): number[] => {
    const hechasAhora = new Set(hechas);
    const nuevas: number[] = [];
    let progreso = true;
    while (progreso) {
      progreso = false;
      for (let i = 0; i < acciones.length; i++) {
        if (hechasAhora.has(i) || acciones[i].ciudad !== ciudad) continue;
        if (acciones[i].deps.every((d) => hechasAhora.has(d))) {
          hechasAhora.add(i);
          nuevas.push(i);
          progreso = true;
        }
      }
    }
    return nuevas;
  };

  // Cola de prioridad sencilla (montículo binario por coste).
  const cola: Estado[] = [{ coste: 0, ciudad: ciudadBase, hechas: new Set(), visitas: [] }];
  const empujar = (e: Estado) => {
    cola.push(e);
    let i = cola.length - 1;
    while (i > 0) {
      const padre = (i - 1) >> 1;
      if (cola[padre].coste <= cola[i].coste) break;
      [cola[padre], cola[i]] = [cola[i], cola[padre]];
      i = padre;
    }
  };
  const sacar = (): Estado | undefined => {
    const cima = cola[0];
    const ultimo = cola.pop();
    if (cola.length && ultimo) {
      cola[0] = ultimo;
      let i = 0;
      for (;;) {
        const izq = 2 * i + 1;
        const der = izq + 1;
        let menor = i;
        if (izq < cola.length && cola[izq].coste < cola[menor].coste) menor = izq;
        if (der < cola.length && cola[der].coste < cola[menor].coste) menor = der;
        if (menor === i) break;
        [cola[menor], cola[i]] = [cola[i], cola[menor]];
        i = menor;
      }
    }
    return cima;
  };

  const mejorPorClave = new Map<string, number>();
  let expansiones = 0;
  while (cola.length) {
    const estado = sacar()!;
    if (estado.hechas.size === acciones.length) return estado.visitas;
    const clave = `${estado.ciudad}|${[...estado.hechas].sort((a, b) => a - b).join(",")}`;
    if ((mejorPorClave.get(clave) ?? Infinity) < estado.coste) continue;
    if (++expansiones > 60000) break;
    for (const ciudad of ciudades) {
      if (ciudad === estado.ciudad && estado.visitas.length) continue;
      const nuevas = cierre(estado.hechas, ciudad);
      if (!nuevas.length) continue;
      const hechas = new Set(estado.hechas);
      for (const i of nuevas) hechas.add(i);
      // +0,01 por parada: a igualdad de minutos, menos visitas.
      const coste = estado.coste + costeTramo(estado.ciudad, ciudad) + 0.01;
      const claveNueva = `${ciudad}|${[...hechas].sort((a, b) => a - b).join(",")}`;
      if ((mejorPorClave.get(claveNueva) ?? Infinity) <= coste) continue;
      mejorPorClave.set(claveNueva, coste);
      empujar({
        coste,
        ciudad,
        hechas,
        visitas: [...estado.visitas, { ciudad, acciones: nuevas }],
      });
    }
  }

  // Respaldo voraz (no debería pasar): siempre respeta las dependencias.
  const hechas = new Set<number>();
  const visitas: VisitaRuta[] = [];
  let ciudadActual = ciudadBase;
  while (hechas.size < acciones.length) {
    let mejor: { ciudad: string; nuevas: number[]; coste: number } | null = null;
    for (const ciudad of ciudades) {
      const nuevas = cierre(hechas, ciudad);
      if (!nuevas.length) continue;
      const coste = costeTramo(ciudadActual, ciudad);
      if (!mejor || coste < mejor.coste) mejor = { ciudad, nuevas, coste };
    }
    if (!mejor) break;
    for (const i of mejor.nuevas) hechas.add(i);
    visitas.push({ ciudad: mejor.ciudad, acciones: mejor.nuevas });
    ciudadActual = mejor.ciudad;
  }
  return visitas;
}
