import type { PublicCatalog } from '@/lib/api';
import {
  addLine,
  cartButtonLabel,
  changeQuantity,
  lineTotalCents,
  parseCart,
  quantityByProduct,
  reevaluatePrices,
  removeLine,
  setQuantity,
  toOrderItems,
  totalCents,
  type CartLine,
} from './cart-rules';
import type { ConditionalPrice } from './price-rules';

const product = (n: number, price = '10.10') => ({
  product_id: `p${n}`,
  name: `P${n}`,
  price,
  image_url: null,
});

describe('cart rules', () => {
  it('adds a product and increments an existing one', () => {
    let r = addLine([], product(1));
    r = addLine(r.lines, product(1));
    expect(r.rejected).toBe(false);
    expect(r.lines).toEqual([
      { productId: 'p1', name: 'P1', priceCents: 1010, imageUrl: null, quantity: 2 },
    ]);
  });

  it('caps quantity at 50', () => {
    let lines: CartLine[] = addLine([], product(1)).lines;
    lines = setQuantity(lines, 'p1', 50);
    expect(addLine(lines, product(1)).lines[0].quantity).toBe(50);
  });

  it('rejects the 51st distinct product', () => {
    let lines: CartLine[] = [];
    for (let i = 0; i < 50; i++) lines = addLine(lines, product(i)).lines;
    const r = addLine(lines, product(99));
    expect(r.rejected).toBe(true);
    expect(r.lines).toHaveLength(50);
  });

  it('adds a quantity to a new line', () => {
    expect(addLine([], product(1), 3).lines[0].quantity).toBe(3);
  });

  it('adds a quantity to an existing line', () => {
    const lines = addLine([], product(1), 2).lines;
    expect(addLine(lines, product(1), 4).lines[0].quantity).toBe(6);
  });

  it('caps the summed quantity at 50', () => {
    const lines = addLine([], product(1), 45).lines;
    expect(addLine(lines, product(1), 10).lines[0].quantity).toBe(50);
    expect(addLine([], product(2), 80).lines[0].quantity).toBe(50);
  });

  it('rejects a quantity for the 51st distinct product', () => {
    let lines: CartLine[] = [];
    for (let i = 0; i < 50; i++) lines = addLine(lines, product(i)).lines;
    const r = addLine(lines, product(99), 3);
    expect(r.rejected).toBe(true);
    expect(r.lines).toBe(lines);
  });

  it('clamps set quantity to 1..50', () => {
    const lines = addLine([], product(1)).lines;
    expect(setQuantity(lines, 'p1', 0)[0].quantity).toBe(1);
    expect(setQuantity(lines, 'p1', 80)[0].quantity).toBe(50);
    expect(setQuantity(lines, 'p1', 7)[0].quantity).toBe(7);
  });

  it('removes the line when the quantity drops below 1', () => {
    const lines = addLine([], product(1)).lines;
    expect(changeQuantity(lines, 'p1', 0)).toEqual([]);
    expect(changeQuantity(lines, 'p1', 3)[0].quantity).toBe(3);
  });

  it('removes a line', () => {
    const lines = addLine([], product(1)).lines;
    expect(removeLine(lines, 'p1')).toEqual([]);
  });

  it('totals in cents without float errors', () => {
    let lines = addLine([], product(1, '0.10')).lines;
    lines = setQuantity(lines, 'p1', 3);
    lines = addLine(lines, product(2, '0.20')).lines;
    expect(totalCents(lines)).toBe(50);
  });

  it('maps to order items', () => {
    const lines = setQuantity(addLine([], product(1)).lines, 'p1', 4);
    expect(toOrderItems(lines)).toEqual([{ product_id: 'p1', quantity: 4 }]);
  });
});

describe('quantityByProduct and lineTotalCents', () => {
  const lines = addLine(addLine([], product(1), 3).lines, product(2)).lines;
  it('maps each product id to its quantity', () => {
    expect(quantityByProduct(lines)).toEqual(new Map([['p1', 3], ['p2', 1]]));
    expect(quantityByProduct([]).size).toBe(0);
  });
  it('multiplies price by quantity in cents', () => {
    expect(lineTotalCents(lines[0])).toBe(3030);
  });
});

describe('reevaluatePrices', () => {
  const MONDAY_NOON = new Date('2026-12-07T15:00:00Z'); // 12:00 BA
  const catalogWith = (prices: ConditionalPrice[], price = '10.00'): PublicCatalog => ({
    tenant: { name: 'UNPILAR', slug: 'unpilar' },
    store: { store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/Argentina/Buenos_Aires' },
    categories: [
      {
        category_id: 'c1',
        name: 'Bebidas',
        slots: [],
        products: [
          {
            product_id: 'p1',
            name: 'P1',
            description: null,
            price,
            image_url: null,
            tags: [],
            slots: [],
            prices,
          },
        ],
      },
    ],
    tags: {},
    theme: null,
  });
  const line = (over: Partial<CartLine> = {}): CartLine => ({
    productId: 'p1',
    name: 'P1',
    priceCents: 1000,
    imageUrl: null,
    quantity: 2,
    ...over,
  });
  const promo: ConditionalPrice = { amount: '7.00', from: '2026-12-01', to: '2026-12-31', slots: [] };

  it('reescribe priceCents con el condicionado vigente', () => {
    const [updated] = reevaluatePrices([line()], catalogWith([promo]), MONDAY_NOON);

    expect(updated.priceCents).toBe(700);
    expect(totalCents([updated])).toBe(1400);
  });

  it('conserva el precio congelado cuando el producto ya no está en el catálogo', () => {
    const lines = [line({ productId: 'gone', priceCents: 1234 })];

    expect(reevaluatePrices(lines, catalogWith([], '20.00'), MONDAY_NOON)).toBe(lines);
  });

  it('devuelve la misma referencia cuando ningún precio cambia', () => {
    const lines = [line({ priceCents: 1000 })];

    expect(reevaluatePrices(lines, catalogWith([], '10.00'), MONDAY_NOON)).toBe(lines);
  });

  it('actualiza el carrito persistido con precios viejos', () => {
    const restored = parseCart(JSON.stringify([line({ priceCents: 990 })]));
    const [updated] = reevaluatePrices(restored, catalogWith([promo]), MONDAY_NOON);

    expect(updated.priceCents).toBe(700);
  });

  it('sigue al base cuando el catálogo cambió y ningún condicionado aplica', () => {
    const [updated] = reevaluatePrices([line({ priceCents: 1000 })], catalogWith([promo], '12.00'), new Date('2027-01-15T15:00:00Z'));

    expect(updated.priceCents).toBe(1200);
  });
});

describe('cartButtonLabel', () => {
  it('is just the action when the cart is empty', () => {
    expect(cartButtonLabel(0, 0)).toBe('Ver carrito');
  });

  it('uses singular with the total for one product', () => {
    expect(cartButtonLabel(1, 450050)).toBe('Ver carrito · 1 producto · $4.500,50');
  });

  it('uses plural for two or more', () => {
    expect(cartButtonLabel(3, 12000)).toBe('Ver carrito · 3 productos · $120');
  });
});

describe('parseCart', () => {
  const valid = [{ productId: 'p1', name: 'P1', priceCents: 100, imageUrl: null, quantity: 2 }];

  it('restores valid JSON', () => {
    expect(parseCart(JSON.stringify(valid))).toEqual(valid);
  });

  it.each([null, '', '{bad', '{"a":1}', '[{"productId":1}]'])(
    'returns an empty cart for %p',
    (raw) => {
      expect(parseCart(raw)).toEqual([]);
    },
  );
});
