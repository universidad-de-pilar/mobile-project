import { ApiError } from './api';
import {
  activePrice,
  buildOrderableCatalog,
  createAvailabilityCheck,
  createOrderErrorMessage,
  createPriceCheck,
  filterOrderableProducts,
  isProductOrderable,
  keepOrderable,
  orderBarLabel,
  searchOrderable,
  nextActions,
  orderErrorMessage,
  orderSummary,
  orderTime,
  todayRange,
} from './admin-order-rules';

describe('filterOrderableProducts', () => {
  const p = (name: string, sold_out = false) => ({ name, sold_out });
  const products = [p('Café con leche'), p('Medialuna'), p('Tostado', true), p('CAFÉ doble')];

  it('excludes products sold out in this store', () => {
    expect(filterOrderableProducts(products, '').map((x) => x.name)).toEqual(['Café con leche', 'Medialuna', 'CAFÉ doble']);
    expect(filterOrderableProducts(products, 'tostado')).toEqual([]);
  });

  it('searches ignoring case and accents', () => {
    expect(filterOrderableProducts(products, 'cafe').map((x) => x.name)).toEqual(['Café con leche', 'CAFÉ doble']);
    expect(filterOrderableProducts(products, 'MEDIALUNA')).toHaveLength(1);
  });

  it('treats a blank query as no filter', () => {
    expect(filterOrderableProducts(products, '   ')).toHaveLength(3);
  });
});

describe('orderable catalog index', () => {
  const categories = [
    { category_id: 'b', sort_order: 2 },
    { category_id: 'a', sort_order: 1 },
  ];
  const p = (name: string, category_id: string, sold_out = false) => ({ name, category_id, sold_out });
  // La API no agrupa por categoría.
  const products = [p('Medialuna', 'b'), p('Café con leche', 'a'), p('Tostado', 'a', true), p('Sin cat', 'z'), p('CAFÉ doble', 'a'), p('Té', 'b')];
  const catalog = buildOrderableCatalog(products, categories);
  const names = (list: { name: string }[]) => list.map((x) => x.name);

  it('excludes sold-out products and folds the names once', () => {
    expect(catalog.map((e) => e.product.name)).not.toContain('Tostado');
    expect(catalog.find((e) => e.product.name === 'CAFÉ doble')?.folded).toBe('cafe doble');
  });

  it('sorts by category sort_order keeping the API order inside each one, unknown categories last', () => {
    expect(catalog.map((e) => e.product.name)).toEqual(['Café con leche', 'CAFÉ doble', 'Medialuna', 'Té', 'Sin cat']);
  });

  it('searches by text and category ignoring case and accents', () => {
    expect(names(searchOrderable(catalog, 'CAFE', null))).toEqual(['Café con leche', 'CAFÉ doble']);
    expect(names(searchOrderable(catalog, '', 'b'))).toEqual(['Medialuna', 'Té']);
    expect(names(searchOrderable(catalog, 'te', 'b'))).toEqual(['Té']);
    expect(names(searchOrderable(catalog, 'cafe', 'b'))).toEqual([]);
  });

  it('treats a blank query as no text filter and returns an empty list without matches', () => {
    expect(searchOrderable(catalog, '   ', null)).toHaveLength(5);
    expect(searchOrderable(catalog, 'zzz', null)).toEqual([]);
  });
});

describe('buildOrderableCatalog with effective availability', () => {
  const categories = [{ category_id: 'a', sort_order: 1, slots: [] }, { category_id: 'b', sort_order: 2, slots: [] }];
  const p = (name: string, category_id: string, slots: { days: number; start: string; end: string }[] = []) => ({
    name,
    category_id,
    sold_out: false,
    slots,
  });
  // 2026-12-07T12:00Z son las 09:00 del lunes en Buenos Aires.
  const now = new Date('2026-12-07T12:00:00Z');
  const lunch = [{ days: 1, start: '08:00', end: '12:00' }];
  const products = [p('Almuerzo', 'a', lunch), p('Café', 'a'), p('Cena', 'b', [{ days: 1, start: '20:00', end: '23:00' }])];

  it('without availability it only looks at the store sold-out state', () => {
    expect(buildOrderableCatalog(products, categories).map((e) => e.product.name)).toEqual(['Almuerzo', 'Café', 'Cena']);
  });

  it('drops products outside their schedule now', () => {
    const catalog = buildOrderableCatalog(products, categories, { timeZone: 'America/Argentina/Buenos_Aires', now });
    expect(catalog.map((e) => e.product.name)).toEqual(['Almuerzo', 'Café']);
  });

  it('keeps the category order', () => {
    const catalog = buildOrderableCatalog(products, categories, { timeZone: 'America/Argentina/Buenos_Aires', now });
    expect(catalog.map((e) => e.product.category_id)).toEqual(['a', 'a']);
  });
});

describe('isProductOrderable', () => {
  // Lunes 09:00 en Buenos Aires.
  const now = new Date('2026-12-07T12:00:00Z');
  const base = { timeZone: 'America/Argentina/Buenos_Aires', now, categories: [{ category_id: 'c1', slots: [] }] };

  it('follows the store sold-out state with no schedules', () => {
    expect(isProductOrderable({ sold_out: false }, base)).toBe(true);
    expect(isProductOrderable({ sold_out: true }, base)).toBe(false);
  });

  it('intersects product and category slots', () => {
    const categories = [{ category_id: 'c1', slots: [{ days: 1, start: '08:00', end: '12:00' }] }];
    const context = { ...base, categories };
    expect(isProductOrderable({ sold_out: false, category_id: 'c1' }, context)).toBe(true);
    expect(isProductOrderable({ sold_out: false, category_id: 'c1', slots: [{ days: 1, start: '12:00', end: '14:00' }] }, context)).toBe(false);
    expect(isProductOrderable({ sold_out: false, category_id: 'other', slots: [{ days: 1, start: '20:00', end: '23:00' }] }, context)).toBe(false);
  });
});

describe('createAvailabilityCheck', () => {
  // Lunes 09:00 en Buenos Aires.
  const now = new Date('2026-12-07T12:00:00Z');
  const context = {
    timeZone: 'America/Argentina/Buenos_Aires',
    now,
    categories: [{ category_id: 'c1', slots: [{ days: 1, start: '08:00', end: '12:00' }] }],
  };

  it('evaluates a whole batch with the category window and the store sold-out state', () => {
    const check = createAvailabilityCheck(context);
    expect(check({ sold_out: false, category_id: 'c1' })).toBe(true);
    expect(check({ sold_out: false, category_id: 'c1', slots: [{ days: 1, start: '12:00', end: '14:00' }] })).toBe(false);
    expect(check({ sold_out: true })).toBe(false);
  });
});

describe('keepOrderable', () => {
  const lines = [{ productId: 'c' }, { productId: 'a' }, { productId: 'b' }];
  const now = new Date('2026-12-07T12:00:00Z');
  const manual = { categories: [], timeZone: 'UTC', now };

  it('drops lines whose product is sold out or gone, keeping the order', () => {
    const products = [
      { product_id: 'a', sold_out: false },
      { product_id: 'b', sold_out: true },
      { product_id: 'c', sold_out: false },
    ];
    expect(keepOrderable(lines, products, manual)).toEqual([{ productId: 'c' }, { productId: 'a' }]);
    expect(keepOrderable(lines, [], manual)).toEqual([]);
  });

  it('drops lines out of schedule in the store zone', () => {
    const products = [
      { product_id: 'a', sold_out: false, category_id: 'c1', slots: [{ days: 1, start: '08:00', end: '12:00' }] },
      { product_id: 'b', sold_out: false, category_id: 'c1', slots: [{ days: 1, start: '20:00', end: '23:00' }] },
      { product_id: 'c', sold_out: false, category_id: 'c1' },
    ];
    const availability = {
      categories: [{ category_id: 'c1', slots: [{ days: 1, start: '07:00', end: '15:00' }] }],
      timeZone: 'America/Argentina/Buenos_Aires',
      now,
    };
    expect(keepOrderable(lines, products, availability)).toEqual([{ productId: 'c' }, { productId: 'a' }]);
  });

  it('a product without slots inherits the category window', () => {
    const products = [{ product_id: 'c', sold_out: false, category_id: 'c1' }];
    const closed = { categories: [{ category_id: 'c1', slots: [{ days: 1, start: '20:00', end: '23:00' }] }], timeZone: 'America/Argentina/Buenos_Aires', now };
    expect(keepOrderable([{ productId: 'c' }], products, closed)).toEqual([]);
  });
});

describe('precio vigente del alta de órdenes', () => {
  // Lunes 09:00 en Buenos Aires.
  const now = new Date('2026-12-07T12:00:00Z');
  const context = { timeZone: 'America/Argentina/Buenos_Aires', now };
  const product = (prices: { amount: string; from: string | null; to: string | null; slots: { days: number; start: string; end: string }[] }[]) => ({
    price: '1500.00',
    prices,
  });

  it('usa el condicionado que aplica hoy, o el base', () => {
    expect(activePrice(product([{ amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] }]), context)).toBe('1200.00');
    expect(activePrice(product([{ amount: '900.00', from: null, to: null, slots: [{ days: 1, start: '18:00', end: '20:00' }] }]), context)).toBe('1500.00');
    expect(activePrice(product([]), context)).toBe('1500.00');
  });

  it('nunca aplica un vencido ni uno que todavía no empieza', () => {
    expect(activePrice(product([{ amount: '1200.00', from: '2026-01-01', to: '2026-01-31', slots: [] }]), context)).toBe('1500.00');
    expect(activePrice(product([{ amount: '1200.00', from: '2027-01-01', to: '2027-01-31', slots: [] }]), context)).toBe('1500.00');
  });

  it('createPriceCheck calcula la zona y el reloj una vez para todo el lote', () => {
    const check = createPriceCheck(context);
    expect(check(product([{ amount: '1000.00', from: null, to: null, slots: [{ days: 1, start: '08:00', end: '12:00' }] }]))).toBe('1000.00');
    expect(check(product([]))).toBe('1500.00');
    // Producto sin `prices` (respuesta vieja): el base.
    expect(check({ price: '700.00' })).toBe('700.00');
  });
});

describe('orderBarLabel', () => {
  it('is a plain label when empty and shows count and total otherwise', () => {
    expect(orderBarLabel(0, 0)).toBe('Ver orden');
    expect(orderBarLabel(3, 125050)).toBe('Ver orden (3) · $1.250,50');
  });
});

describe('createOrderErrorMessage', () => {
  it('lists the unavailable products by name when the API sends them', () => {
    expect(createOrderErrorMessage(new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', ['Pizza', 'Coca']))).toBe(
      'Ya no están disponibles: Pizza, Coca. Los quitamos de la orden.',
    );
  });

  it('falls back to a generic unavailable message without names', () => {
    expect(createOrderErrorMessage(new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x'))).toBe(
      'Algunos productos ya no están disponibles. Los quitamos de la orden.',
    );
  });

  it('explica una opción desactivada al confirmar (F5)', () => {
    expect(
      createOrderErrorMessage(
        new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', ['Pizza'], ['option_unavailable'],
          [{ name: 'Pizza', reason: 'option_unavailable', option_id: 'o1' }]),
      ),
    ).toBe('Una opción elegida ya no está disponible (Pizza). Quitamos esa configuración de la orden.');
  });

  it('nombra el componente del combo que ya no está disponible (F6)', () => {
    expect(
      createOrderErrorMessage(
        new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', ['Combo Mediodía'], ['child_unavailable'],
          [{ name: 'Combo Mediodía', reason: 'child_unavailable', child_name: 'Papas grandes' }]),
      ),
    ).toBe('El combo «Combo Mediodía» tiene un componente que ya no está disponible: Papas grandes. Revisá la orden.');
  });

  it('señala el slot del 400 INVALID_OPTIONS de un combo (F6)', () => {
    expect(
      createOrderErrorMessage(
        new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [{ line_index: 1, reason: 'slot_missing', slot_id: 's1' }]),
      ),
    ).toBe('Línea 2: falta elegir un componente obligatorio del combo.');
  });

  it('señala la línea del 400 INVALID_OPTIONS', () => {
    expect(
      createOrderErrorMessage(
        new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [{ line_index: 0, reason: 'group_missing', group_id: 'g1' }]),
      ),
    ).toBe('Línea 1: falta elegir una opción obligatoria.');
    expect(createOrderErrorMessage(new ApiError(400, 'INVALID_OPTIONS', 'x'))).toBe(
      'Revisá las opciones elegidas en la orden.',
    );
  });

  it('explains store, permission, network and unknown errors', () => {
    expect(createOrderErrorMessage(new ApiError(400, 'INVALID_DELIVERY', 'x'))).toBe('Revisá los datos de entrega.');
    expect(createOrderErrorMessage(new ApiError(409, 'DELIVERY_MODE_NOT_OFFERED', 'x'))).toBe(
      'El local ya no ofrece ese modo de entrega.',
    );
    expect(createOrderErrorMessage(new ApiError(409, 'STORE_CLOSED', 'x'))).toBe(
      'El local está cerrado en este horario.',
    );
    expect(createOrderErrorMessage(new ApiError(404, 'STORE_NOT_FOUND', 'x'))).toBe('No encontramos el local. Volvé a iniciar sesión.');
    expect(createOrderErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para crear órdenes.');
    expect(createOrderErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(createOrderErrorMessage(new ApiError(500, null, 'x'))).toBe('No se pudo crear la orden.');
    expect(createOrderErrorMessage(new Error('x'))).toBe('No se pudo crear la orden.');
  });
});

describe('todayRange', () => {
  it('spans the local calendar day, not 24h from now', () => {
    const now = new Date(2026, 10, 2, 23, 30);
    const { from, to } = todayRange(now);
    expect(from).toBe(new Date(2026, 10, 2).toISOString());
    expect(to).toBe(new Date(2026, 10, 3).toISOString());
    expect(new Date(from) <= now && now < new Date(to)).toBe(true);
  });

  it('keeps a local late-evening order in today and early morning too', () => {
    const early = todayRange(new Date(2026, 10, 2, 0, 5));
    expect(early.from).toBe(new Date(2026, 10, 2).toISOString());
  });

  it('rolls over month ends', () => {
    expect(todayRange(new Date(2026, 0, 31, 12)).to).toBe(new Date(2026, 1, 1).toISOString());
  });
});

describe('nextActions', () => {
  it('maps each status to its next step and cancel', () => {
    expect(nextActions('generada')).toEqual([
      { label: 'Empezar preparación', to: 'en_preparacion' },
      { label: 'Cancelar', to: 'cancelada' },
    ]);
    expect(nextActions('en_preparacion').map((a) => a.to)).toEqual(['lista', 'cancelada']);
    expect(nextActions('lista').map((a) => a.label)).toEqual(['Marcar entregada', 'Cancelar']);
  });

  it('has no actions in terminal states', () => {
    expect(nextActions('entregada')).toEqual([]);
    expect(nextActions('cancelada')).toEqual([]);
  });
});

describe('orderSummary', () => {
  const base = { customer_name: 'Juan', items_count: 3, source_screen: { screen_id: 's', name: 'Entrada' } };
  it('joins name, items and QR origin', () => {
    expect(orderSummary(base)).toBe('Juan · 3 ítems · QR');
  });
  it('singular item, no name, no origin', () => {
    expect(orderSummary({ customer_name: null, items_count: 1, source_screen: null })).toBe('Sin nombre · 1 ítem');
  });
});

describe('orderTime', () => {
  const now = new Date(2026, 10, 29, 18, 0);
  it('shows only the time for an order of the same local day', () => {
    expect(orderTime(new Date(2026, 10, 29, 9, 5).toISOString(), now)).toBe('09:05');
  });
  it('prefixes the date for an order of another day', () => {
    expect(orderTime(new Date(2026, 10, 28, 23, 59).toISOString(), now)).toBe('28/11 23:59');
    expect(orderTime(new Date(2025, 10, 29, 12, 0).toISOString(), now)).toBe('29/11 12:00');
  });
});

describe('orderErrorMessage', () => {
  it('explains the invalid transition and connection errors', () => {
    expect(orderErrorMessage(new ApiError(409, 'INVALID_STATUS_TRANSITION', 'x'))).toBe(
      'La orden ya cambió de estado. Actualizamos la lista.',
    );
    expect(orderErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(orderErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para esta acción.');
    expect(orderErrorMessage(new Error('x'))).toBe('No se pudo actualizar la orden.');
  });

  it('explains a payment transition failure when cancelling', () => {
    expect(orderErrorMessage(new ApiError(409, 'INVALID_PAYMENT_TRANSITION', 'x'))).toBe(
      'El pago ya cambió de estado. Actualizamos la orden.',
    );
  });
});
