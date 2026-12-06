import { MAX_LINES, MAX_QUANTITY } from './cart-rules';
import { MAX_LINES_MESSAGE, initialNewOrder, newOrderReducer, type NewOrderState } from './new-order-reducer';

const product = (id: string, price = '10.00') => ({ product_id: id, name: `P${id}`, price, image_url: null });

describe('newOrderReducer', () => {
  it('adds a new line with the requested quantity', () => {
    const state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a', '12.50'), quantity: 1 });
    expect(state.lines).toEqual([{ productId: 'a', name: 'Pa', priceCents: 1250, imageUrl: null, quantity: 1 }]);
    expect(state.error).toBeNull();
  });

  it('changes the quantity of an existing line and removes it at zero', () => {
    let state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 1 });
    state = newOrderReducer(state, { type: 'setQuantity', product: product('a'), quantity: 4 });
    expect(state.lines[0].quantity).toBe(4);
    state = newOrderReducer(state, { type: 'changeQuantity', productId: 'a', quantity: 99 });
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
    state = newOrderReducer(state, { type: 'remove', productId: 'b' });
    expect(state.lines.map((l) => l.productId)).toEqual(['a', 'c']);
  });

  it('rejects a new product past the line cap with the message, and clears it on the next change', () => {
    let state: NewOrderState = initialNewOrder;
    for (let i = 0; i < MAX_LINES; i++) state = newOrderReducer(state, { type: 'setQuantity', product: product(String(i)), quantity: 1 });
    const full = newOrderReducer(state, { type: 'setQuantity', product: product('extra'), quantity: 1 });
    expect(full.lines).toHaveLength(MAX_LINES);
    expect(full.error).toBe(MAX_LINES_MESSAGE);
    expect(MAX_LINES_MESSAGE).toBe('Podés cargar hasta 50 productos distintos por orden.');
    const after = newOrderReducer(full, { type: 'changeQuantity', productId: '0', quantity: 2 });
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

  it('keepOrderable drops unavailable lines in order and preserves the error', () => {
    let state: NewOrderState = initialNewOrder;
    for (const id of ['a', 'b', 'c']) state = newOrderReducer(state, { type: 'setQuantity', product: product(id), quantity: 1 });
    state = newOrderReducer(state, { type: 'setError', error: 'Ya no están disponibles' });
    state = newOrderReducer(state, {
      type: 'keepOrderable',
      products: [
        { product_id: 'a', is_available: true },
        { product_id: 'b', is_available: false },
        { product_id: 'c', is_available: true },
      ],
      availability: { categories: [], timeZone: 'UTC', now: new Date(2026, 11, 7, 12) },
    });
    expect(state.lines.map((l) => l.productId)).toEqual(['a', 'c']);
    expect(state.error).toBe('Ya no están disponibles');
  });

  it('reset empties lines and error', () => {
    let state = newOrderReducer(initialNewOrder, { type: 'setQuantity', product: product('a'), quantity: 2 });
    state = newOrderReducer(state, { type: 'setError', error: 'x' });
    expect(newOrderReducer(state, { type: 'reset' })).toEqual(initialNewOrder);
  });
});
