// Ajustes de cuota al vender con orden: modificar una orden de venta
// cuesta 2,5% del valor de la orden cada vez. Si pones a la venta la
// cantidad que se vende en todo un día en ese mercado, lo normal es
// tener que bajar el precio varias veces para que salga; cuanta más
// cantidad frente al volumen diario, más ajustes.
//
// Modelo estimado (no hay dato público de ajustes reales):
// - Hasta el 25% del volumen diario del mercado: 0 ajustes esperados.
// - A partir de ahí crecen con la ratio cantidad/volumen:
//   vender un día entero (ratio 1) = 2 ajustes; dos días = 4.
//   Tope 6 ajustes.
// - Cada ajuste cuesta 2,5% del valor que quede en la orden; se supone
//   que de media queda el 75% sin vender cuando se ajusta.
// La venta instantánea (Black Market) no tiene orden que ajustar: 0.

export function ajustesEsperados(cantidad: number, volumenDiario: number | null): number {
  if (!volumenDiario || volumenDiario <= 0 || cantidad <= 0) return 0;
  const ratio = cantidad / volumenDiario;
  if (ratio <= 0.25) return 0;
  if (ratio <= 1) return (ratio - 0.25) * (2 / 0.75);
  return Math.min(6, 2 * ratio);
}

export function costeAjustesCuota(
  precio: number,
  cantidad: number,
  volumenDiario: number | null,
  esOrden: boolean,
): { ajustes: number; coste: number } {
  if (!esOrden) return { ajustes: 0, coste: 0 };
  const ajustes = ajustesEsperados(cantidad, volumenDiario);
  return { ajustes, coste: ajustes * 0.025 * 0.75 * precio * cantidad };
}
