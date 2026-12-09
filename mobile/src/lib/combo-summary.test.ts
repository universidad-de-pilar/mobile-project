import { comboDraftError, emptyComboItem, emptyComboSlot, type ComboSlotDraft } from './combo-rules';
import { comboErrorSlotIndex, comboSlotSummary } from './combo-summary';

const item = (name: string, quantity = 1) => ({ ...emptyComboItem(), product_id: `p-${name}`, name, quantity });

describe('comboSlotSummary', () => {
  it('summarizes a choice slot with its range and product count', () => {
    const slot: ComboSlotDraft = {
      kind: 'choice',
      name: ' Bebidas ',
      min_select: 1,
      max_select: 1,
      items: Array.from({ length: 6 }, (_, i) => item(`b${i}`)),
    };
    expect(comboSlotSummary(slot, 1)).toBe('Grupo 2 · Bebidas · elegir 1–1 · 6 productos');
  });

  it('uses the singular and a placeholder name', () => {
    expect(comboSlotSummary(emptyComboSlot('choice'), 0)).toBe('Grupo 1 · Sin nombre · elegir 1–1 · 1 producto');
  });

  it('summarizes a fixed slot with its product and quantity', () => {
    const slot: ComboSlotDraft = { ...emptyComboSlot('fixed'), items: [item('Hamburguesa', 2)] };
    expect(comboSlotSummary(slot, 0)).toBe('Hijo fijo 1 · Hamburguesa · cantidad 2');
  });

  it('labels a fixed slot without a product', () => {
    expect(comboSlotSummary(emptyComboSlot('fixed'), 2)).toBe('Hijo fijo 3 · Sin producto · cantidad 1');
  });
});

describe('comboErrorSlotIndex', () => {
  it('maps the errors of comboDraftError to their slot', () => {
    const fixed = emptyComboSlot('fixed');
    const choice: ComboSlotDraft = { ...emptyComboSlot('choice'), items: [item('a')] };
    expect(comboErrorSlotIndex(comboDraftError([fixed]))).toBe(0);
    expect(comboErrorSlotIndex(comboDraftError([{ ...fixed, items: [item('a')] }, choice]))).toBe(1);
    expect(comboErrorSlotIndex('Grupo 12, producto 3: elegí el producto.')).toBe(11);
  });

  it('returns null for errors without a slot', () => {
    expect(comboErrorSlotIndex(comboDraftError([]))).toBeNull();
    expect(comboErrorSlotIndex('Un combo admite hasta 20 slots.')).toBeNull();
    expect(comboErrorSlotIndex(null)).toBeNull();
  });
});
