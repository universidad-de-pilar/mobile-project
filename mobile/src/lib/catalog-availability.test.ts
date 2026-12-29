import type { PublicCatalog } from '@/lib/api';
import {
  catalogAvailability,
  catalogHasDynamicAvailability,
  catalogHasPrices,
  comboBlockedState,
  productIndex,
  scheduleLabels,
  type ComboChildAvailability,
} from './catalog-availability';
import type { AvailabilitySlot } from './availability-rules';
import type { ConditionalPrice } from './price-rules';

const slot = (days: number, start: string, end: string): AvailabilitySlot => ({ days, start, end });

// Lunes 7/12/2026 15:00Z = 12:00 en Buenos Aires.
const AT = (iso: string) => new Date(iso);
const MONDAY_NOON = '2026-12-07T15:00:00Z';
const MONDAY_MORNING = '2026-12-07T12:00:00Z'; // 09:00 BA

const catalogWith = (
  categorySlots: AvailabilitySlot[],
  productSlots: AvailabilitySlot[],
  prices: ConditionalPrice[] = [],
): PublicCatalog => ({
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
      name: 'Desayunos',
      slots: categorySlots,
      products: [
        {
          product_id: 'p1',
          name: 'Medialuna',
          description: null,
          price: '900.00',
          image_url: null,
          tags: [],
          slots: productSlots,
          prices,
          option_groups: [],
          combo: null,
        },
      ],
    },
  ],
  tags: {},
  theme: null,
});

describe('catalogAvailability', () => {
  it('marks everything available without slots and does not reserve the label row', () => {
    const result = catalogAvailability(catalogWith([], []), AT(MONDAY_NOON));

    expect(result.hasSlots).toBe(false);
    expect(result.categories.c1).toEqual({ disabled: false, label: null });
    expect(result.products.p1).toEqual({ disabled: false, label: null });
  });

  it('an empty catalog (store without a menu) has no states and no dynamic availability', () => {
    const empty: PublicCatalog = { ...catalogWith([], []), categories: [] };

    expect(catalogAvailability(empty, AT(MONDAY_NOON))).toEqual({
      categories: {},
      products: {},
      prices: {},
      hasSlots: false,
    });
    expect(catalogHasDynamicAvailability(empty)).toBe(false);
  });

  it('disables a product outside its own window and keeps the short schedule label', () => {
    const slots = [slot(127, '08:00', '12:00')];
    const result = catalogAvailability(catalogWith([], slots), AT(MONDAY_NOON));

    expect(result.hasSlots).toBe(true);
    expect(result.products.p1).toEqual({ disabled: true, label: 'Disponible de 8:00 a 12:00' });
    // Dentro de la franja el producto está habilitado y no muestra texto.
    expect(catalogAvailability(catalogWith([], slots), AT(MONDAY_MORNING)).products.p1).toEqual({
      disabled: false,
      label: null,
    });
  });

  it('names the day when the product window is partial', () => {
    const result = catalogAvailability(catalogWith([], [slot(1, '08:00', '12:00')]), AT(MONDAY_NOON));
    expect(result.products.p1).toEqual({ disabled: true, label: 'Disponible de Lun, 8:00 a 12:00' });
  });

  it('applies the category window to products without their own slots', () => {
    const categorySlots = [slot(127, '08:00', '12:00')];
    const result = catalogAvailability(catalogWith(categorySlots, []), AT(MONDAY_NOON));

    expect(result.categories.c1).toEqual({ disabled: true, label: 'Disponible de 8:00 a 12:00' });
    expect(result.products.p1).toEqual({ disabled: true, label: 'Disponible de 8:00 a 12:00' });
  });

  it('shows the effective window when both sides restrict', () => {
    // Producto 10-14 (abierto a las 12) pero categoría 08-12 (cerrada): la ventana efectiva es 10-12.
    const result = catalogAvailability(
      catalogWith([slot(127, '08:00', '12:00')], [slot(127, '10:00', '14:00')]),
      AT(MONDAY_NOON),
    );
    expect(result.products.p1).toEqual({ disabled: true, label: 'Disponible de 10:00 a 12:00' });

    // Categoría abierta y producto cerrado: la ventana efectiva es la del producto.
    const productClosed = catalogAvailability(
      catalogWith([slot(127, '08:00', '20:00')], [slot(127, '10:00', '14:00')]),
      AT(MONDAY_MORNING),
    );
    expect(productClosed.products.p1).toEqual({ disabled: true, label: 'Disponible de 10:00 a 14:00' });
  });

  it('explains an empty intersection (product never sellable)', () => {
    const result = catalogAvailability(
      catalogWith([slot(127, '08:00', '10:00')], [slot(127, '12:00', '14:00')]),
      AT(MONDAY_NOON),
    );
    expect(result.products.p1).toEqual({ disabled: true, label: 'No disponible por ahora' });
  });

  it('evaluates with the store timezone, not the device one', () => {
    const lateSunday = catalogWith([], [slot(64, '23:00', '24:00')]);
    // 02:30Z del lunes es domingo 23:30 en Buenos Aires y lunes 02:30 en UTC.
    expect(catalogAvailability(lateSunday, AT('2026-12-07T02:30:00Z')).products.p1.disabled).toBe(false);
    expect(
      catalogAvailability(
        { ...lateSunday, store: { ...lateSunday.store, timezone: 'UTC' } },
        AT('2026-12-07T02:30:00Z'),
      ).products.p1.disabled,
    ).toBe(true);
  });

  it('covers the night pair across the day change', () => {
    const night = [slot(96, '20:00', '24:00'), slot(65, '00:00', '02:00')];
    const catalog = catalogWith([], night);
    expect(catalogAvailability(catalog, AT('2026-12-07T02:00:00Z')).products.p1.disabled).toBe(false); // dom 23:00
    expect(catalogAvailability(catalog, AT('2026-12-07T05:00:00Z')).products.p1.disabled).toBe(true); // lun 02:00
  });
});

describe('comboBlockedState', () => {
  const empty: ComboChildAvailability = { outOfSchedule: new Set(), fixedBlocked: [], shortSlots: [] };

  it('sin estado de hijos el combo no se bloquea', () => {
    expect(comboBlockedState(undefined)).toEqual({ disabled: false, label: null });
    expect(comboBlockedState(empty)).toEqual({ disabled: false, label: null });
  });

  it('un hijo fijo fuera de horario bloquea la tarjeta con su ventana', () => {
    const state: ComboChildAvailability = {
      ...empty,
      fixedBlocked: [{ slot_id: 's1', name: 'Hamburguesa', label: 'Disponible de 8:00 a 12:00' }],
    };

    expect(comboBlockedState(state)).toEqual({ disabled: true, label: 'Disponible de 8:00 a 12:00' });
  });

  it('sin ventana conocida usa el texto genérico', () => {
    const state: ComboChildAvailability = {
      ...empty,
      fixedBlocked: [{ slot_id: 's1', name: 'Hamburguesa', label: null }],
    };

    expect(comboBlockedState(state)).toEqual({ disabled: true, label: 'No disponible ahora' });
  });

  it('un slot de elección bajo su mínimo también la bloquea', () => {
    const state: ComboChildAvailability = {
      ...empty,
      shortSlots: [{ slot_id: 's2', name: 'Papas', min_select: 2 }],
    };

    expect(comboBlockedState(state)).toEqual({ disabled: true, label: 'No disponible ahora' });
  });

  it('un item de elección fuera de horario por sí solo no bloquea el combo', () => {
    const state: ComboChildAvailability = { ...empty, outOfSchedule: new Set(['i1']) };

    expect(comboBlockedState(state).disabled).toBe(false);
  });
});

describe('precio vigente y disponibilidad dinámica', () => {
  const MONDAY_ONLY = 1;
  const promo: ConditionalPrice = { amount: '700.00', from: '2026-12-01', to: '2026-12-31', slots: [] };
  const happyHour: ConditionalPrice = { amount: '500.00', from: null, to: null, slots: [slot(MONDAY_ONLY, '18:00', '20:00')] };

  it('catalogHasPrices solo cuenta los condicionados, no el base', () => {
    expect(catalogHasPrices(catalogWith([], []))).toBe(false);
    expect(catalogHasPrices(catalogWith([], [], [promo]))).toBe(true);
  });

  it('catalogHasDynamicAvailability suma franjas y precios', () => {
    expect(catalogHasDynamicAvailability(catalogWith([], []))).toBe(false);
    expect(catalogHasDynamicAvailability(catalogWith([], [slot(127, '08:00', '12:00')]))).toBe(true);
    expect(catalogHasDynamicAvailability(catalogWith([], [], [promo]))).toBe(true);
  });

  it('las franjas de un hijo de combo hacen dinámico el catálogo (F6)', () => {
    const base = catalogWith([], []);
    const withCombo: PublicCatalog = {
      ...base,
      categories: [
        {
          ...base.categories[0],
          products: [
            {
              ...base.categories[0].products[0],
              combo: {
                slots: [
                  {
                    slot_id: 's1',
                    name: 'Hamburguesa',
                    kind: 'fixed',
                    min_select: 1,
                    max_select: 1,
                    sort_order: 0,
                    items: [
                      {
                        slot_item_id: 'i1',
                        product_id: 'p1',
                        name: 'Hamburguesa',
                        image_url: null,
                        quantity: 1,
                        price_delta: '0.00',
                        is_default: true,
                        sort_order: 0,
                        slots: [slot(127, '08:00', '12:00')],
                        category_slots: [],
                        option_groups: [],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    expect(catalogHasDynamicAvailability(withCombo)).toBe(true);
  });

  it('expone el condicionado que aplica por fecha y el base cuando no aplica', () => {
    const catalog = catalogWith([], [], [promo]);

    expect(catalogAvailability(catalog, AT(MONDAY_NOON)).prices.p1).toBe('700.00');
    expect(catalogAvailability(catalog, AT('2027-01-15T15:00:00Z')).prices.p1).toBe('900.00');
  });

  it('evalúa una franja de precio con la hora local del local', () => {
    const catalog = catalogWith([], [], [happyHour]);

    // Lunes 21:00Z = 18:00 BA: empieza la franja.
    expect(catalogAvailability(catalog, AT('2026-12-07T21:00:00Z')).prices.p1).toBe('500.00');
    // Lunes 23:00Z = 20:00 BA: la franja es [18, 20) y ya no aplica.
    expect(catalogAvailability(catalog, AT('2026-12-07T23:00:00Z')).prices.p1).toBe('900.00');
  });
});

describe('productIndex', () => {
  it('maps every product to its category', () => {
    const catalog = catalogWith([], []);
    const entry = productIndex(catalog).get('p1');
    expect(entry?.product.name).toBe('Medialuna');
    expect(entry?.category.category_id).toBe('c1');
  });
});

describe('scheduleLabels', () => {
  it('lists the effective window (product ∩ category)', () => {
    expect(scheduleLabels([slot(127, '08:00', '12:00')], [slot(1, '08:00', '11:00')])).toEqual([
      'Lun · 8:00 a 11:00',
    ]);
  });

  it('lists the night pair split across the day change', () => {
    const night = [slot(96, '20:00', '24:00'), slot(65, '00:00', '02:00')];
    expect(scheduleLabels(night, night)).toEqual(['Lun, Dom · 0:00 a 2:00', 'Fin de semana · 20:00 a 24:00']);
  });

  it('is empty without slots or with an empty intersection', () => {
    expect(scheduleLabels([], [])).toEqual([]);
    expect(scheduleLabels([slot(127, '08:00', '10:00')], [slot(127, '12:00', '14:00')])).toEqual([]);
  });
});
