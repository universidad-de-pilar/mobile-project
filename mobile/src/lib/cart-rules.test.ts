import type { PublicCatalog, PublicOptionGroup } from '@/lib/api';
import {
  addLine,
  cartButtonLabel,
  changeQuantity,
  configuredUnitCents,
  lineKey,
  lineTotalCents,
  MAX_ORDER_LINES,
  orderLineCount,
  orderLinesLimitMessage,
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
      { productId: 'p1', name: 'P1', priceCents: 1010, imageUrl: null, quantity: 2, options: [] },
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
  const catalogWith = (prices: ConditionalPrice[], price = '10.00', optionGroups: PublicOptionGroup[] = []): PublicCatalog => ({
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
            option_groups: optionGroups,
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
    options: [],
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

  it('recalcula base vigente + deltas de una configuración válida', () => {
    const groups: PublicOptionGroup[] = [
      {
        group_id: 'g1',
        name: 'Tamaño',
        kind: 'variant',
        selection_type: 'single',
        min_select: 1,
        max_select: 1,
        options: [
          { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: false, max_quantity: 1, sort_order: 0 },
          { option_id: 'o2', name: 'Grande', price_delta: '5.00', is_default: false, max_quantity: 1, sort_order: 1 },
        ],
      },
    ];
    const lines = [line({ priceCents: 1000, options: [{ option_id: 'o2', quantity: 1 }] })];

    const [updated] = reevaluatePrices(lines, catalogWith([promo], '12.00', groups), MONDAY_NOON);

    // 7.00 del condicionado vigente + 5.00 del recargo.
    expect(updated.priceCents).toBe(1200);
  });

  it('no inventa precio cuando una opción ya no existe: conserva el congelado', () => {
    const lines = [line({ priceCents: 1500, options: [{ option_id: 'zz', quantity: 1 }] })];

    expect(reevaluatePrices(lines, catalogWith([], '20.00', []), MONDAY_NOON)).toBe(lines);
  });
});

describe('identidad compuesta por configuración', () => {
  const grande = [{ option_id: 'o2', quantity: 1 }];
  const chica = [{ option_id: 'o1', quantity: 1 }];
  const groups: PublicOptionGroup[] = [
    {
      group_id: 'g1',
      name: 'Tamaño',
      kind: 'variant',
      selection_type: 'single',
      min_select: 1,
      max_select: 1,
      options: [
        { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: false, max_quantity: 1, sort_order: 0 },
        { option_id: 'o2', name: 'Grande', price_delta: '5.00', is_default: false, max_quantity: 1, sort_order: 1 },
      ],
    },
  ];

  it('congela base + recargos de la configuración al agregar', () => {
    expect(configuredUnitCents('10.00', groups, grande)).toBe(1500);
    expect(configuredUnitCents('10.00', groups, [])).toBe(1000);
    // addLine congela el monto que recibe: el alta del backoffice ya lo manda con recargos.
    expect(addLine([], product(1, '15.00'), 1, grande).lines[0].priceCents).toBe(1500);
  });

  it('no fusiona el mismo producto con opciones distintas', () => {
    let lines = addLine([], product(1), 1, grande).lines;
    lines = addLine(lines, product(1), 1, chica).lines;

    expect(lines.map(lineKey)).toEqual(['p1|o2:1', 'p1|o1:1']);
  });

  it('fusiona configuraciones idénticas sin importar el orden de las opciones', () => {
    const a = [{ option_id: 'o1', quantity: 1 }, { option_id: 'o2', quantity: 2 }];
    const b = [{ option_id: 'o2', quantity: 2 }, { option_id: 'o1', quantity: 1 }];
    let lines = addLine([], product(1), 1, a).lines;
    lines = addLine(lines, product(1), 2, b).lines;

    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(3);
  });

  it('cambia y quita por clave de línea, no por producto', () => {
    let lines = addLine([], product(1), 1, grande).lines;
    lines = addLine(lines, product(1), 1, chica).lines;
    lines = changeQuantity(lines, 'p1|o1:1', 4);

    expect(lines.map((l) => [lineKey(l), l.quantity])).toEqual([
      ['p1|o2:1', 1],
      ['p1|o1:1', 4],
    ]);
    expect(removeLine(lines, 'p1|o2:1').map(lineKey)).toEqual(['p1|o1:1']);
  });

  it('suma cantidades por producto y envía las opciones al pedido', () => {
    let lines = addLine([], product(1), 2, grande).lines;
    lines = addLine(lines, product(1), 1, chica).lines;

    expect(quantityByProduct(lines)).toEqual(new Map([['p1', 3]]));
    expect(toOrderItems(lines)).toEqual([
      { product_id: 'p1', quantity: 2, options: grande },
      { product_id: 'p1', quantity: 1, options: chica },
    ]);
  });
});

describe('tope de líneas totales del pedido', () => {
  const withChildren = (children: number): CartLine => ({
    productId: 'p1',
    name: 'P1',
    priceCents: 100,
    imageUrl: null,
    quantity: 1,
    options: Array.from({ length: children }, (_, i) => ({ option_id: `o${i}`, quantity: 1 })),
  });

  it('cuenta cada línea y sus hijas de opción', () => {
    expect(orderLineCount([])).toBe(0);
    expect(orderLineCount([withChildren(2), withChildren(0)])).toBe(4);
  });

  it('avisa solo al pasar el tope del servidor', () => {
    expect(orderLinesLimitMessage([withChildren(MAX_ORDER_LINES - 1)])).toBeNull();
    const message = orderLinesLimitMessage([withChildren(MAX_ORDER_LINES)]);
    expect(message).toContain(`hasta ${MAX_ORDER_LINES} líneas`);
    expect(message).toContain('volvé al catálogo para cambiar las opciones');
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
  const valid = [{ productId: 'p1', name: 'P1', priceCents: 100, imageUrl: null, quantity: 2, options: [] }];

  it('restores valid JSON', () => {
    expect(parseCart(JSON.stringify(valid))).toEqual(valid);
  });

  it('lee un carrito viejo sin options como []', () => {
    const old = [{ productId: 'p1', name: 'P1', priceCents: 100, imageUrl: null, quantity: 2 }];
    expect(parseCart(JSON.stringify(old))).toEqual(valid);
  });

  it.each([null, '', '{bad', '{"a":1}', '[{"productId":1}]'])(
    'returns an empty cart for %p',
    (raw) => {
      expect(parseCart(raw)).toEqual([]);
    },
  );
});
