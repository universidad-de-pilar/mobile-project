export type SelectOption = { id: string; label: string };

// Sin tildes ni mayúsculas: "cafe" encuentra "Café".
const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Opciones que coinciden con la búsqueda, cortadas en `limit` para no dibujar miles de filas.
 * `hidden` es cuántas coincidencias quedaron afuera del corte.
 */
export function filterOptions(options: SelectOption[], query: string, limit: number): { visible: SelectOption[]; hidden: number } {
  const q = fold(query.trim());
  const matches = q ? options.filter((o) => fold(o.label).includes(q)) : options;
  return { visible: matches.slice(0, limit), hidden: Math.max(0, matches.length - limit) };
}
