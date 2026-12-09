import { BadRequestException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  normalizeComboStructure, resolveComboChildren, type ComboStructureInput,
} from 'src/products/domain/product-combo';

const item = (extra: object = {}) => ({
  product_id: 'p-child', quantity: 1, price_delta: '0.00', is_default: false, ...extra,
});
const choice = (extra: object = {}) => ({
  name: 'Papas', kind: 'choice' as const, min_select: 0, max_select: 1, items: [item()], ...extra,
});
const fixed = (extra: object = {}) => ({
  name: 'Hamburguesa', kind: 'fixed' as const, min_select: 1, max_select: 1, items: [item()], ...extra,
});
const structure = (slots: object[]) => ({ slots } as ComboStructureInput);

const errorOf = (run: () => unknown): any => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to throw');
};

describe('normalizeComboStructure', () => {
  it('debe aceptar un combo fijo y completar defaults', () => {
    expect(normalizeComboStructure(null, structure([{ kind: 'fixed', items: [{ product_id: 'p1' }] }]))).toEqual({
      slots: [{ name: '', kind: 'fixed', min_select: 1, max_select: 1, items: [
        { product_id: 'p1', quantity: 1, price_delta: '0.00', is_default: false },
      ] }],
    });
  });

  it('debe rechazar mas de 8 slots y mas de 20 items con 400', () => {
    expect(() => normalizeComboStructure(null, structure(Array.from({ length: 9 }, () => choice())))).toThrow(BadRequestException);
    expect(() => normalizeComboStructure(null, structure([choice({ items: Array.from({ length: 21 }, () => item()) })]))).toThrow(BadRequestException);
  });

  it('debe rechazar cantidad y price_delta invalidos con 400', () => {
    expect(() => normalizeComboStructure(null, structure([choice({ items: [item({ quantity: 0 })] })]))).toThrow(BadRequestException);
    expect(() => normalizeComboStructure(null, structure([choice({ items: [item({ quantity: 11 })] })]))).toThrow(BadRequestException);
    expect(() => normalizeComboStructure(null, structure([choice({ items: [item({ price_delta: 'x' })] })]))).toThrow(BadRequestException);
  });

  it('debe exigir nombre en los slots de eleccion', () => {
    expect(() => normalizeComboStructure(null, structure([choice({ name: '  ' })]))).toThrow(BadRequestException);
  });

  it('debe rechazar el combo sin slots, el slot fijo invalido y min > max con 422 INVALID_COMBO', () => {
    const codeOf = (run: () => unknown) => {
      const error: any = errorOf(run);
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      return error.getResponse();
    };

    expect(codeOf(() => normalizeComboStructure(null, structure([])))).toMatchObject({
      code: 'INVALID_COMBO', details: [{ reason: 'combo_without_slots' }],
    });
    expect(codeOf(() => normalizeComboStructure(null, structure([fixed({ items: [item(), item({ product_id: 'p2' })] })])))).toMatchObject({
      details: [{ reason: 'fixed_slot_items', slot_index: 0 }],
    });
    expect(codeOf(() => normalizeComboStructure(null, structure([fixed({ min_select: 0 })])))).toMatchObject({
      details: [{ reason: 'fixed_slot_rules', slot_index: 0 }],
    });
    expect(codeOf(() => normalizeComboStructure(null, structure([choice({ min_select: 3, max_select: 2 })])))).toMatchObject({
      details: [{ reason: 'min_greater_than_max', slot_index: 0 }],
    });
  });

  it('debe rechazar mas de un is_default por slot con 422', () => {
    const error: any = errorOf(() => normalizeComboStructure(null, structure([choice({ items: [
      item({ is_default: true }), item({ product_id: 'p2', is_default: true }),
    ] })])));

    expect(error.getResponse()).toMatchObject({ code: 'INVALID_COMBO', details: [{ reason: 'multiple_defaults', slot_index: 0 }] });
  });

  it('debe rechazar la auto-referencia con 422', () => {
    const error: any = errorOf(() => normalizeComboStructure('p-combo', structure([choice({ items: [item({ product_id: 'p-combo' })] })])));

    expect(error.getResponse()).toMatchObject({ details: [{ reason: 'self_reference', product_id: 'p-combo' }] });
  });
});

describe('resolveComboChildren', () => {
  const normalized = normalizeComboStructure(null, structure([fixed(), choice()]));

  it('debe fallar con 404 si un hijo no existe o es de otro tenant', () => {
    expect(() => resolveComboChildren(normalized, [])).toThrow(NotFoundException);
  });

  it('debe rechazar un hijo combo con 422', () => {
    const error: any = errorOf(() => resolveComboChildren(normalized, [
      { product_id: 'p-child', name: 'Hijo', product_type: 'combo' },
    ]));

    expect(error.getResponse()).toMatchObject({ code: 'INVALID_COMBO' });
    expect(error.getResponse().details).toContainEqual({ reason: 'child_is_combo', slot_index: 0, item_index: 0, product_id: 'p-child' });
  });

  it('debe autocompletar el nombre del slot fijo con el del hijo', () => {
    const resolved = resolveComboChildren(normalized, [{ product_id: 'p-child', name: ' Hamburguesa  ', product_type: 'simple' }]);

    expect(resolved.slots[0].name).toBe('Hamburguesa');
    expect(resolved.slots[1].name).toBe('Papas');
  });
});
