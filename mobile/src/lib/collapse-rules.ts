/**
 * Plegado de tarjetas de un editor por clave. Una tarjeta forzada (por ejemplo, con un error
 * adentro) no se cierra: el toque la deja guardada como abierta para cuando se corrija.
 */
export function toggleOpenKey(open: ReadonlySet<string>, key: string, forced: boolean): Set<string> {
  const next = new Set(open);
  if (forced || !next.has(key)) next.add(key);
  else next.delete(key);
  return next;
}
