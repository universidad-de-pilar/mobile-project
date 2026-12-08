import type { PublicCatalog } from '@/lib/api';
import type { CartLine } from '@/lib/cart-rules';
import { cartAvailability, unavailableOrderMessage } from './cart-availability';

const AT = (iso: string) => new Date(iso);
const MONDAY_MORNING = '2026-12-07T12:00:00Z'; // 09:00 BA
const MONDAY_NOON = '2026-12-07T15:00:00Z'; // 12:00 BA

const line = (productId: string, options: CartLine['options'] = []): CartLine => ({
  productId,
  name: productId,
  priceCents: 90000,
  imageUrl: null,
  quantity: 1,
  options,
});

const variantGroup = {
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'variant' as const,
  selection_type: 'single' as const,
  min_select: 1,
  max_select: 1,
  options: [
    { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: true, max_quantity: 1, sort_order: 0 },
    { option_id: 'o2', name: 'Grande', price_delta: '500.00', is_default: false, max_quantity: 1, sort_order: 1 },
  ],
};

const catalog: PublicCatalog = {
  tenant: { name: 'UNPILAR', slug: 'unpilar' },
  store: { store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/Argentina/Buenos_Aires' },
  categories: [
    {
      category_id: 'c1',
      name: 'Desayunos',
      slots: [],
      products: [
        {
          product_id: 'p1',
          name: 'Medialuna',
          description: null,
          price: '900.00',
          image_url: null,
          tags: [],
          slots: [{ days: 127, start: '08:00', end: '12:00' }],
          prices: [],
          option_groups: [],
        },
        {
          product_id: 'p2',
          name: 'Pizza',
          description: null,
          price: '1500.00',
          image_url: null,
          tags: [],
          slots: [{ days: 127, start: '08:00', end: '12:00' }],
          prices: [],
          option_groups: [variantGroup],
        },
      ],
    },
  ],
  tags: {},
  theme: null,
};

describe('cartAvailability', () => {
  it('marks a line that is now outside its schedule and blocks it', () => {
    const result = cartAvailability(catalog, [line('p1')], AT(MONDAY_NOON));

    expect(result.statuses.p1).toEqual({ disabled: true, label: 'Disponible de 8:00 a 12:00' });
    expect([...result.blocked]).toEqual(['p1']);
  });

  it('leaves the line untouched inside the schedule', () => {
    const result = cartAvailability(catalog, [line('p1')], AT(MONDAY_MORNING));

    expect(result.statuses.p1).toEqual({ disabled: false, label: null });
    expect(result.blocked.size).toBe(0);
  });

  it('does not mark a product that is no longer in the catalog (the 409 covers it)', () => {
    const result = cartAvailability(catalog, [line('p1'), line('gone')], AT(MONDAY_NOON));

    expect(result.statuses.gone).toBeUndefined();
    expect(result.blocked.has('gone')).toBe(false);
    expect(result.blocked.has('p1')).toBe(true);
  });

  it('without a catalog it blocks nothing', () => {
    const result = cartAvailability(null, [line('p1')], AT(MONDAY_NOON));

    expect(result.statuses).toEqual({});
    expect(result.blocked.size).toBe(0);
  });

  it('with an empty catalog (store without a menu) it marks nothing and blocks nothing', () => {
    const result = cartAvailability({ ...catalog, categories: [] }, [line('p1')], AT(MONDAY_NOON));

    expect(result.statuses).toEqual({});
    expect(result.blocked.size).toBe(0);
  });

  it('indexa por línea: dos configuraciones del mismo producto no se pisan', () => {
    const lines = [line('p2', [{ option_id: 'o1', quantity: 1 }]), line('p2', [{ option_id: 'o2', quantity: 1 }])];
    const result = cartAvailability(catalog, lines, AT(MONDAY_NOON));

    expect(Object.keys(result.statuses).sort()).toEqual(['p2|o1:1', 'p2|o2:1']);
    expect([...result.blocked].sort()).toEqual(['p2|o1:1', 'p2|o2:1']);
  });

  it('marca la configuración que ya no se puede pedir y bloquea solo esa línea', () => {
    const lines = [line('p2', [{ option_id: 'zz', quantity: 1 }]), line('p2', [{ option_id: 'o1', quantity: 1 }])];
    const result = cartAvailability(catalog, lines, AT(MONDAY_MORNING));

    expect(result.invalid['p2|zz:1']).toBe('Una de las opciones ya no está disponible.');
    expect(result.invalid['p2|o1:1']).toBeUndefined();
    expect([...result.blocked]).toEqual(['p2|zz:1']);
  });

  it('marca una línea vieja sin opciones si el producto hoy pide un grupo obligatorio', () => {
    const result = cartAvailability(catalog, [line('p2')], AT(MONDAY_MORNING));

    expect(result.invalid.p2).toContain('pide opciones obligatorias');
    expect([...result.blocked]).toEqual(['p2']);
  });

  it('nombra el grupo obligatorio que no tiene opciones disponibles (no se puede pedir ahora)', () => {
    const unpickable = {
      ...catalog,
      categories: [{
        ...catalog.categories[0],
        products: [{ ...catalog.categories[0].products[1], option_groups: [{ ...variantGroup, options: [] }] }],
      }],
    };

    const result = cartAvailability(unpickable, [line('p2')], AT(MONDAY_MORNING));

    expect(result.invalid.p2).toBe(
      'Este producto no se puede pedir ahora: «Tamaño» no tiene opciones disponibles.',
    );
    expect([...result.blocked]).toEqual(['p2']);
  });

  it('no marca una línea sin opciones si los grupos del producto son opcionales', () => {
    const optional = {
      ...catalog,
      categories: [{
        ...catalog.categories[0],
        products: [{ ...catalog.categories[0].products[1], option_groups: [{ ...variantGroup, min_select: 0 }] }],
      }],
    };

    expect(cartAvailability(optional, [line('p2')], AT(MONDAY_MORNING)).invalid).toEqual({});
  });

  it('no valida las opciones de un producto que ya no está en el catálogo (el 409 lo cubre)', () => {
    const result = cartAvailability(catalog, [line('gone', [{ option_id: 'zz', quantity: 1 }])], AT(MONDAY_MORNING));

    expect(result.invalid).toEqual({});
    expect(result.blocked.size).toBe(0);
  });

  it('avisa cuando el pedido pasa el tope de 500 líneas totales, aunque falte el catálogo', () => {
    const many = [line('p1', Array.from({ length: 500 }, (_, i) => ({ option_id: `o${i}`, quantity: 1 })))];

    expect(cartAvailability(catalog, many, AT(MONDAY_MORNING)).linesLimit).toContain('500 líneas');
    expect(cartAvailability(null, many, AT(MONDAY_MORNING)).linesLimit).toContain('500 líneas');
    expect(cartAvailability(catalog, [line('p1')], AT(MONDAY_MORNING)).linesLimit).toBeNull();
  });
});

describe('unavailableOrderMessage', () => {
  it('names the schedule when every reason is out_of_schedule', () => {
    expect(unavailableOrderMessage(['Milanesa'], ['out_of_schedule'])).toBe(
      'Algunos productos están fuera de horario: Milanesa. Quitálos de tu pedido para continuar.',
    );
    expect(unavailableOrderMessage(['Milanesa', 'Flan'], ['out_of_schedule', 'out_of_schedule'])).toBe(
      'Algunos productos están fuera de horario: Milanesa, Flan. Quitálos de tu pedido para continuar.',
    );
  });

  it('keeps the historic message for manual unavailability', () => {
    expect(unavailableOrderMessage(['Pizza'], ['unavailable'])).toBe(
      'Algunos productos ya no están disponibles: Pizza. Revisá tu pedido.',
    );
    expect(unavailableOrderMessage(['Pizza'], ['not_found'])).toBe(
      'Algunos productos ya no están disponibles: Pizza. Revisá tu pedido.',
    );
    expect(unavailableOrderMessage([], [])).toBe('Algunos productos ya no están disponibles. Revisá tu pedido.');
  });

  it('names no product when the removed one has no name in the 409 (not_found outside the menu)', () => {
    expect(unavailableOrderMessage([], ['not_found'])).toBe(
      'Algunos productos ya no están disponibles. Revisá tu pedido.',
    );
  });

  it('mentions the schedule when reasons are mixed', () => {
    expect(unavailableOrderMessage(['Milanesa', 'Pizza'], ['out_of_schedule', 'unavailable'])).toBe(
      'Algunos productos ya no están disponibles: Milanesa, Pizza; los que están fuera de horario no se pueden pedir ahora. Revisá tu pedido.',
    );
  });

  it('identifica la opción desactivada por su nombre cuando la conoce', () => {
    expect(unavailableOrderMessage(['Pizza'], ['option_unavailable'], ['Grande'])).toBe(
      'La opción «Grande» de Pizza ya no está disponible. Quitá o cambiá esa configuración para continuar.',
    );
    expect(unavailableOrderMessage([], ['option_unavailable'], ['Grande'])).toBe(
      'La opción «Grande» ya no está disponible. Quitá o cambiá esa configuración para continuar.',
    );
  });

  it('con option_unavailable sin nombre nombra el producto', () => {
    expect(unavailableOrderMessage(['Pizza'], ['option_unavailable'])).toBe(
      'Una opción elegida en Pizza ya no está disponible. Quitá o cambiá esa configuración para continuar.',
    );
    expect(unavailableOrderMessage([], ['option_unavailable'])).toBe(
      'Una opción elegida ya no está disponible. Quitá o cambiá esa configuración para continuar.',
    );
  });
});
