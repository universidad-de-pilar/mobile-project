import type { PublicCatalog, PublicCombo, PublicOptionGroup, PublicSlotItem } from '@/lib/api';
import {
  addLine,
  cartButtonLabel,
  catalogCombos,
  catalogOptionGroups,
  changeQuantity,
  childGroupsLookup,
  comboChildNames,
  configuredComboUnitCents,
  configuredUnitCents,
  lineConfigurationLabel,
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
      { productId: 'p1', name: 'P1', priceCents: 1010, imageUrl: null, quantity: 2, options: [], children: [] },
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
    store: {
      store_id: 's1',
      name: 'Palermo',
      slug: 'palermo',
      timezone: 'America/Argentina/Buenos_Aires',
      delivery_modes: ['en_el_local'],
      shipping_amount: null,
      opening_hours: [],
    },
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
            combo: null,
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
    children: [],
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

  it('no fusiona el mismo combo con hijos distintos y envía children al pedido', () => {
    const mediana = [{ slot_item_id: 'i-med' }];
    const grandes = [{ slot_item_id: 'i-grand' }];
    let lines = addLine([], product(1, '10.00'), 1, [], mediana).lines;
    lines = addLine(lines, product(1, '10.00'), 1, [], grandes).lines;
    // La misma configuración sí se fusiona.
    lines = addLine(lines, product(1, '10.00'), 2, [], mediana).lines;

    expect(lines).toHaveLength(2);
    expect(lines[0].quantity).toBe(3);
    expect(lineKey(lines[0])).toBe('p1|c:i:i-med');
    expect(toOrderItems(lines)).toEqual([
      { product_id: 'p1', quantity: 3, children: mediana },
      { product_id: 'p1', quantity: 1, children: grandes },
    ]);
  });

  it('las opciones de un hijo fijo forman parte de la identidad de la línea', () => {
    const sinCebolla = [{ slot_id: 's-fixed', options: [{ option_id: 'o1', quantity: 1 }] }];
    const conCebolla = [{ slot_id: 's-fixed' }];
    let lines = addLine([], product(1), 1, [], sinCebolla).lines;
    lines = addLine(lines, product(1), 1, [], conCebolla).lines;

    expect(lines.map(lineKey)).toEqual(['p1|c:s:s-fixed(o1:1)', 'p1|c:s:s-fixed']);
  });

  it('envía las opciones propias y los hijos en la misma línea', () => {
    const children = [{ slot_id: 's-fixed', options: [{ option_id: 'o9', quantity: 1 }] }];
    const lines = addLine([], product(1), 1, chica, children).lines;

    expect(toOrderItems(lines)).toEqual([
      { product_id: 'p1', quantity: 1, options: chica, children },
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
    children: [],
  });

  const fixedSlot = (index: number) => ({
    slot_id: `s${index}`,
    name: `Fijo ${index}`,
    kind: 'fixed' as const,
    min_select: 1,
    max_select: 1,
    sort_order: index,
    items: [
      {
        slot_item_id: `i${index}`,
        product_id: `p${index}`,
        name: `Hijo ${index}`,
        quantity: 1,
        price_delta: '0.00',
        is_default: true,
        sort_order: 0,
      },
    ],
  });
  const combos = new Map([['combo', { slots: [fixedSlot(0), fixedSlot(1), fixedSlot(2)] }]]);
  const comboLine = (children: CartLine['children']): CartLine => ({ ...withChildren(0), productId: 'combo', children });

  it('cuenta cada línea, sus opciones y los hijos del combo con sus opciones', () => {
    expect(orderLineCount([])).toBe(0);
    expect(orderLineCount([withChildren(2), withChildren(0)])).toBe(4);

    const withChild: CartLine = {
      ...withChildren(1),
      children: [{ slot_item_id: 'i1' }, { slot_id: 's1', options: [{ option_id: 'o9', quantity: 1 }] }],
    };
    // 1 línea + 1 opción propia + 2 hijos + 1 opción de hijo.
    expect(orderLineCount([withChild])).toBe(5);
  });

  it('cuenta los hijos fijos que el servidor expande aunque el body no los envíe', () => {
    // 1 línea del combo + 3 hijos fijos expandidos.
    expect(orderLineCount([comboLine([])], combos)).toBe(4);
  });

  it('no cuenta dos veces el hijo fijo que viaja con su entrada', () => {
    const line = comboLine([{ slot_id: 's0' }, { slot_id: 's1', options: [{ option_id: 'o1', quantity: 1 }] }]);
    // 1 línea + 2 entradas + 1 opción + 1 hijo fijo sin entrada.
    expect(orderLineCount([line], combos)).toBe(5);
  });

  it('sin estructura cuenta solo lo conocido', () => {
    expect(orderLineCount([comboLine([])])).toBe(1);
    expect(orderLineCount([comboLine([])], new Map())).toBe(1);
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
  const valid = [{ productId: 'p1', name: 'P1', priceCents: 100, imageUrl: null, quantity: 2, options: [], children: [] }];

  it('restores valid JSON', () => {
    expect(parseCart(JSON.stringify(valid))).toEqual(valid);
  });

  it('lee un carrito viejo sin options ni children como []', () => {
    const old = [{ productId: 'p1', name: 'P1', priceCents: 100, imageUrl: null, quantity: 2 }];
    expect(parseCart(JSON.stringify(old))).toEqual(valid);
  });

  it('restaura la configuración del combo y descarta entradas mal formadas', () => {
    const withCombo = [
      {
        ...valid[0],
        children: [
          { slot_item_id: 'i1', options: [{ option_id: 'o1', quantity: 2 }] },
          { slot_id: 's1' },
          { slot_item_id: 'i2', slot_id: 's2' },
          { option_id: 'x' },
          'basura',
        ],
      },
    ];
    expect(parseCart(JSON.stringify(withCombo))[0].children).toEqual([
      { slot_item_id: 'i1', options: [{ option_id: 'o1', quantity: 2 }] },
      { slot_id: 's1' },
    ]);
  });

  it.each([null, '', '{bad', '{"a":1}', '[{"productId":1}]'])(
    'returns an empty cart for %p',
    (raw) => {
      expect(parseCart(raw)).toEqual([]);
    },
  );
});

describe('combos en el carrito', () => {
  const cheese: PublicOptionGroup = {
    group_id: 'g-aderezos',
    name: 'Aderezos',
    kind: 'modifier',
    selection_type: 'single',
    min_select: 1,
    max_select: 1,
    options: [
      { option_id: 'o-cheddar', name: 'Cheddar', price_delta: '1.00', is_default: true, max_quantity: 1, sort_order: 0 },
    ],
  };

  const child = (
    extra: Partial<PublicSlotItem> & { slot_item_id: string; product_id: string; name: string },
  ): PublicSlotItem => ({
    image_url: null,
    quantity: 1,
    price_delta: '0.00',
    is_default: false,
    sort_order: 0,
    slots: [],
    category_slots: [],
    option_groups: [],
    ...extra,
  });

  const structure: PublicCombo = {
    slots: [
      {
        slot_id: 's-burger',
        name: 'Hamburguesa',
        kind: 'fixed',
        min_select: 1,
        max_select: 1,
        sort_order: 0,
        items: [
          child({
            slot_item_id: 'i-burger',
            product_id: 'p-burger',
            name: 'Hamburguesa',
            is_default: true,
            option_groups: [cheese],
          }),
        ],
      },
      {
        slot_id: 's-papas',
        name: 'Papas',
        kind: 'choice',
        min_select: 1,
        max_select: 1,
        sort_order: 1,
        items: [
          child({ slot_item_id: 'i-med', product_id: 'p-med', name: 'Papas medianas', is_default: true }),
          child({ slot_item_id: 'i-grand', product_id: 'p-grand', name: 'Papas grandes', price_delta: '3.00', sort_order: 1 }),
        ],
      },
    ],
  };

  const comboCatalog = (combo: PublicCombo | null = structure, price = '45.00'): PublicCatalog => ({
    tenant: { name: 'UNPILAR', slug: 'unpilar' },
    store: {
      store_id: 's1',
      name: 'Palermo',
      slug: 'palermo',
      timezone: 'America/Argentina/Buenos_Aires',
      delivery_modes: ['en_el_local'],
      shipping_amount: null,
      opening_hours: [],
    },
    categories: [
      {
        category_id: 'c1',
        name: 'Combos',
        slots: [],
        products: [
          {
            product_id: 'combo',
            name: 'Combo Mediodía',
            description: null,
            price,
            image_url: null,
            tags: [],
            slots: [],
            prices: [],
            option_groups: [],
            combo,
          },
        ],
      },
    ],
    tags: {},
    theme: null,
  });

  const groupsOf = () => childGroupsLookup(catalogOptionGroups(comboCatalog()));
  const withCheddar = [{ slot_id: 's-burger', options: [{ option_id: 'o-cheddar', quantity: 1 }] }];
  const comboLine = (over: Partial<CartLine> = {}): CartLine => ({
    productId: 'combo',
    name: 'Combo Mediodía',
    priceCents: 4500,
    imageUrl: null,
    quantity: 1,
    options: [],
    children: [...withCheddar, { slot_item_id: 'i-med' }],
    ...over,
  });

  it('congela el unitario del combo con los recargos de los hijos', () => {
    const children = [...withCheddar, { slot_item_id: 'i-grand' }];

    // 45.00 del combo + 1.00 del aderezo del hijo fijo + 3.00 de las papas grandes.
    expect(configuredComboUnitCents('45.00', [], [], structure, children, groupsOf())).toBe(4900);
    expect(configuredComboUnitCents('45.00', [], [], null, [], groupsOf())).toBe(4500);
  });

  it('reevalúa el combo contra el catálogo vigente', () => {
    const [updated] = reevaluatePrices(
      [comboLine({ children: [...withCheddar, { slot_item_id: 'i-grand' }] })],
      comboCatalog(),
      new Date('2026-12-07T15:00:00Z'),
    );

    expect(updated.priceCents).toBe(4900);
  });

  it('conserva el precio congelado si la estructura cambió', () => {
    const removed = [comboLine({ children: [{ slot_item_id: 'i-gone' }] })];

    expect(reevaluatePrices(removed, comboCatalog(), new Date('2026-12-07T15:00:00Z'))).toBe(removed);

    // El combo dejó de ser combo: la línea con hijos ya no se puede recalcular.
    const noCombo = [comboLine()];
    expect(reevaluatePrices(noCombo, comboCatalog(null), new Date('2026-12-07T15:00:00Z'))).toBe(noCombo);
  });

  it('indexa los grupos de los hijos, la estructura y sus nombres', () => {
    const catalog = comboCatalog();

    expect(catalogOptionGroups(catalog).get('p-burger')).toEqual([cheese]);
    expect(catalogCombos(catalog).get('combo')?.slots).toHaveLength(2);
    expect(comboChildNames(catalog)).toEqual(
      new Map([
        ['p-burger', 'Hamburguesa'],
        ['p-med', 'Papas medianas'],
        ['p-grand', 'Papas grandes'],
      ]),
    );
  });

  it('arma la etiqueta de la configuración con los hijos y sus opciones', () => {
    expect(lineConfigurationLabel(comboLine(), catalogOptionGroups(comboCatalog()), catalogCombos(comboCatalog()))).toBe(
      'Hamburguesa (Cheddar) · Papas medianas',
    );
    expect(
      lineConfigurationLabel(
        comboLine({ options: [], children: [...withCheddar, { slot_item_id: 'i-grand' }] }),
        catalogOptionGroups(comboCatalog()),
        catalogCombos(comboCatalog()),
      ),
    ).toBe('Hamburguesa (Cheddar) · Papas grandes');
  });
});
