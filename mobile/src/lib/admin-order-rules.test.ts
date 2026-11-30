import { ApiError } from './api';
import {
  buildOrderableCatalog,
  createOrderErrorMessage,
  filterOrderableProducts,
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
  const p = (name: string, is_available = true) => ({ name, is_available });
  const products = [p('Café con leche'), p('Medialuna'), p('Tostado', false), p('CAFÉ doble')];

  it('excludes unavailable products', () => {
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
  const p = (name: string, category_id: string, is_available = true) => ({ name, category_id, is_available });
  // La API no agrupa por categoría.
  const products = [p('Medialuna', 'b'), p('Café con leche', 'a'), p('Tostado', 'a', false), p('Sin cat', 'z'), p('CAFÉ doble', 'a'), p('Té', 'b')];
  const catalog = buildOrderableCatalog(products, categories);
  const names = (list: { name: string }[]) => list.map((x) => x.name);

  it('excludes unavailable products and folds the names once', () => {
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

describe('keepOrderable', () => {
  const lines = [{ productId: 'c' }, { productId: 'a' }, { productId: 'b' }];
  it('drops lines whose product is unavailable or gone, keeping the order', () => {
    const products = [
      { product_id: 'a', is_available: true },
      { product_id: 'b', is_available: false },
      { product_id: 'c', is_available: true },
    ];
    expect(keepOrderable(lines, products)).toEqual([{ productId: 'c' }, { productId: 'a' }]);
    expect(keepOrderable(lines, [])).toEqual([]);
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

  it('explains store, permission, network and unknown errors', () => {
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
