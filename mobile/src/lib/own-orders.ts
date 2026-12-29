// Órdenes creadas en este dispositivo: el tablero no suena cuando aparecen en el primer sondeo.
const own = new Set<string>();

export function markOwnOrder(orderId: string) {
  if (orderId) own.add(orderId);
}

export function ownOrderIds(): ReadonlySet<string> {
  return own;
}

/** Solo para pruebas: limpia el registro en memoria. */
export function clearOwnOrders() {
  own.clear();
}
