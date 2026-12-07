import type { PublicCatalog } from '@/lib/api';
import type { CartLine } from '@/lib/cart-rules';
import { cartAvailability, unavailableOrderMessage } from './cart-availability';

const AT = (iso: string) => new Date(iso);
const MONDAY_MORNING = '2026-12-07T12:00:00Z'; // 09:00 BA
const MONDAY_NOON = '2026-12-07T15:00:00Z'; // 12:00 BA

const line = (productId: string): CartLine => ({
  productId,
  name: productId,
  priceCents: 90000,
  imageUrl: null,
  quantity: 1,
});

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
});
