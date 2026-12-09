import type { ComboSlotDraft } from '@/lib/combo-rules';

/**
 * Resumen en una línea del slot para su encabezado plegable:
 * `"Grupo 2 · Bebidas · elegir 1–1 · 6 productos"` o `"Hijo fijo 1 · Coca-Cola · cantidad 2"`.
 */
export function comboSlotSummary(slot: ComboSlotDraft, index: number): string {
  if (slot.kind === 'fixed') {
    const item = slot.items[0];
    return [`Hijo fijo ${index + 1}`, item?.name || 'Sin producto', `cantidad ${item?.quantity ?? 1}`].join(' · ');
  }
  const count = slot.items.length;
  return [
    `Grupo ${index + 1}`,
    slot.name.trim() || 'Sin nombre',
    `elegir ${slot.min_select}–${slot.max_select}`,
    `${count} ${count === 1 ? 'producto' : 'productos'}`,
  ].join(' · ');
}

/**
 * Índice del slot al que apunta un error de `comboDraftError` ("Hijo fijo 2: ..." o "Grupo 3...");
 * null si el error no nombra un slot.
 */
export function comboErrorSlotIndex(error: string | null): number | null {
  const match = error?.match(/^(?:Hijo fijo|Grupo) (\d+)\b/);
  return match ? Number(match[1]) - 1 : null;
}
