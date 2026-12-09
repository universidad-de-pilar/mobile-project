import { MAX_LINES, MAX_QUANTITY } from './cart-rules';
import { MAX_LINES_MESSAGE, initialNewOrder, newOrderReducer, type NewOrderState } from './new-order-reducer';
import type { OptionGroupRef } from './option-rules';

const product = (id: string, price = '10.00') => ({ product_id: id, name: `P${id}`, price, image_url: null });

const variants: OptionGroupRef = {
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [
    { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: true, max_quantity: 1, is_active: true, sort_order: 0 },
    { option_id: 'o2', name: 'Grande', price_delta: '5.00', is_default: false, max_quantity: 1, is_active: true, sort_order: 1 },
  ],
};

describe('newOrderReducer', () => {
  it('adds a new line with the requested quantity', () => {
    const state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a', '12.50'), quantity: 1 });
    expect(state.lines).toEqual([
      { productId: 'a', name: 'Pa', priceCents: 1250, imageUrl: null, quantity: 1, options: [], children: [] },
    ]);
    expect(state.error).toBeNull();
  });

  it('changes the quantity of an existing line and removes it at zero', () => {
    let state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 1 });
    state = newOrderReducer(state, { type: 'setQuantity', product: product('a'), quantity: 4 });
    expect(state.lines[0].quantity).toBe(4);
    state = newOrderReducer(state, { type: 'changeQuantity', key: 'a', quantity: 99 });
    expect(state.lines[0].quantity).toBe(MAX_QUANTITY);
    state = newOrderReducer(state, { type: 'setQuantity', product: product('a'), quantity: 0 });
    expect(state.lines).toEqual([]);
  });

  it('ignores a zero quantity for a product that is not in the order', () => {
    const state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 0 });
    expect(state.lines).toEqual([]);
  });

  it('freezes the active price passed by the order screen', () => {
    // El alta calcula el vigente (zona + reloj del local) y lo congela al agregar la línea.
    const state = newOrderReducer(initialNewOrder, {
      type: 'setQuantity',
      product: product('a', '12.50'),
      price: '9.00',
      quantity: 1,
    });
    expect(state.lines[0].priceCents).toBe(900);
    // Sumar más del mismo producto conserva el precio congelado.
    const more = newOrderReducer(state, { type: 'setQuantity', product: product('a', '12.50'), price: '10.00', quantity: 2 });
    expect(more.lines[0].priceCents).toBe(900);
  });

  it('falls back to the product base price without an explicit one', () => {
    const state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a', '12.50'), quantity: 1 });
    expect(state.lines[0].priceCents).toBe(1250);
  });

  it('removes a line and keeps insertion order', () => {
    let state: NewOrderState = initialNewOrder;
    for (const id of ['a', 'b', 'c']) state = newOrderReducer(state, { type: 'setQuantity', product: product(id), quantity: 1 });
    state = newOrderReducer(state, { type: 'remove', key: 'b' });
    expect(state.lines.map((l) => l.productId)).toEqual(['a', 'c']);
  });

  it('rejects a new product past the line cap with the message, and clears it on the next change', () => {
    let state: NewOrderState = initialNewOrder;
    for (let i = 0; i < MAX_LINES; i++) state = newOrderReducer(state, { type: 'setQuantity', product: product(String(i)), quantity: 1 });
    const full = newOrderReducer(state, { type: 'setQuantity', product: product('extra'), quantity: 1 });
    expect(full.lines).toHaveLength(MAX_LINES);
    expect(full.error).toBe(MAX_LINES_MESSAGE);
    expect(MAX_LINES_MESSAGE).toBe('Podés cargar hasta 50 líneas por orden.');
    const after = newOrderReducer(full, { type: 'changeQuantity', key: '0', quantity: 2 });
    expect(after.error).toBeNull();
  });

  it('does not reject increasing an existing line when the cap is reached', () => {
    let state: NewOrderState = initialNewOrder;
    for (let i = 0; i < MAX_LINES; i++) state = newOrderReducer(state, { type: 'setQuantity', product: product(String(i)), quantity: 1 });
    state = newOrderReducer(state, { type: 'setQuantity', product: product('0'), quantity: 5 });
    expect(state.error).toBeNull();
    expect(state.lines).toHaveLength(MAX_LINES);
    expect(state.lines[0].quantity).toBe(5);
  });

  it('clamps the quantity of a new product to MAX_QUANTITY', () => {
    const state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 99 });
    expect(state.lines[0].quantity).toBe(MAX_QUANTITY);
  });

  it('adds two lines of the same product with different options and freezes base + deltas', () => {
    let state = newOrderReducer(initialNewOrder, {
      type: 'addConfigured',
      product: product('a', '10.00'),
      price: '10.00',
      quantity: 1,
      options: [{ option_id: 'o1', quantity: 1 }],
    });
    state = newOrderReducer(state, {
      type: 'addConfigured',
      product: product('a', '10.00'),
      price: '15.00',
      quantity: 2,
      options: [{ option_id: 'o2', quantity: 1 }],
    });

    expect(state.lines.map((l) => [l.priceCents, l.quantity, l.options])).toEqual([
      [1000, 1, [{ option_id: 'o1', quantity: 1 }]],
      [1500, 2, [{ option_id: 'o2', quantity: 1 }]],
    ]);
    expect(state.error).toBeNull();
  });

  it('congela el precio completo de un combo y no fusiona otra configuración', () => {
    let state = newOrderReducer(initialNewOrder, {
      type: 'addConfigured',
      product: product('c', '45.00'),
      price: '49.00',
      quantity: 1,
      options: [],
      children: [{ slot_item_id: 'i-med' }],
    });
    state = newOrderReducer(state, {
      type: 'addConfigured',
      product: product('c', '45.00'),
      price: '52.00',
      quantity: 1,
      options: [],
      children: [{ slot_item_id: 'i-grand' }],
    });
    // La misma configuración (mismo item y opciones del hijo) sí se fusiona.
    state = newOrderReducer(state, {
      type: 'addConfigured',
      product: product('c', '45.00'),
      price: '49.00',
      quantity: 2,
      options: [],
      children: [{ slot_item_id: 'i-med' }],
    });

    expect(state.lines.map((l) => [l.priceCents, l.quantity, l.children])).toEqual([
      [4900, 3, [{ slot_item_id: 'i-med' }]],
      [5200, 1, [{ slot_item_id: 'i-grand' }]],
    ]);
  });

  it('keepOrderable drops sold-out lines in order and preserves the error', () => {
    let state: NewOrderState = initialNewOrder;
    for (const id of ['a', 'b', 'c']) state = newOrderReducer(state, { type: 'setQuantity', product: product(id), quantity: 1 });
    state = newOrderReducer(state, { type: 'setError', error: 'Ya no están disponibles' });
    state = newOrderReducer(state, {
      type: 'keepOrderable',
      products: [
        { product_id: 'a', sold_out: false },
        { product_id: 'b', sold_out: true },
        { product_id: 'c', sold_out: false },
      ],
      availability: { categories: [], timeZone: 'UTC', now: new Date(2026, 11, 7, 12) },
    });
    expect(state.lines.map((l) => l.productId)).toEqual(['a', 'c']);
    expect(state.error).toBe('Ya no están disponibles');
  });

  it('keepValid quita la configuración con una opción o un grupo que ya no aplica', () => {
    let state = newOrderReducer(initialNewOrder, {
      type: 'addConfigured',
      product: product('a', '10.00'),
      price: '15.00',
      quantity: 1,
      options: [{ option_id: 'o2', quantity: 1 }],
    });
    state = newOrderReducer(state, { type: 'keepValid', products: [{ product_id: 'a', option_groups: [variants] }] });
    expect(state.lines).toHaveLength(1);

    const inactive: OptionGroupRef = {
      ...variants,
      options: variants.options.map((option) => (option.option_id === 'o2' ? { ...option, is_active: false } : option)),
    };
    state = newOrderReducer(state, { type: 'keepValid', products: [{ product_id: 'a', option_groups: [inactive] }] });
    expect(state.lines).toEqual([]);
  });

  it('reset empties lines and error', () => {
    let state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 2 });
    state = newOrderReducer(state, { type: 'setError', error: 'x' });
    expect(newOrderReducer(state, { type: 'reset' })).toEqual(initialNewOrder);
  });
});
