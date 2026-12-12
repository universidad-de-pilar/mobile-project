import type { Product, Tag } from './admin-api';
import { comboDraftFrom, toComboStructureInput, type ComboSlotDraft, type ProductType } from './combo-rules';
import {
  priceFormErrors,
  productDescription,
  productDraftDirty,
  productFormFrom,
  toProductFields,
  type PriceForm,
  type ProductFormState,
} from './product-form-rules';
import { parsePrice, priceToInput } from './product-rules';
import { PARTIAL_DATE } from '@/lib/price-rules';
import type { AvailabilitySlot } from './availability-rules';

/**
 * ORÁCULO: copia literal del cuerpo que armaba `submit` en product-editor.tsx antes de
 * extraerlo (HEAD 8a26a56). Si toProductFields cambia el payload, estos tests lo detectan.
 */
function oracleFields(s: {
  categoryId: string;
  name: string;
  price: string;
  sku: string;
  tags: Tag[];
  selectedTags: string[];
  slots: AvailabilitySlot[];
  prices: PriceForm[];
  groupIds: string[];
  productType: ProductType;
  comboSlots: ComboSlotDraft[];
}) {
  const { categoryId, name, price, sku, tags, selectedTags, slots, prices, groupIds, productType, comboSlots } = s;
  const fields = {
    category_id: categoryId,
    name: name.trim(),
    price: parsePrice(price)!,
    sku: sku.trim(),
    // Orden canónico por sort_order, como lo devuelve el servidor.
    tags: tags.filter((tag) => selectedTags.includes(tag.code)).map((tag) => tag.code),
    slots,
    // Reemplazo de conjunto: [] quita todos los condicionados.
    prices: prices.map((p) => ({ amount: parsePrice(p.amount)!, from: p.from, to: p.to, slots: p.slots })),
    // Reemplazo de conjunto: el orden del arreglo es el sort_order del producto.
    option_groups: groupIds,
    // F6: pasar a simple viaja con [] y el servidor borra la estructura en la misma transacción.
    product_type: productType,
    combo: productType === 'combo' ? toComboStructureInput(comboSlots) : { slots: [] },
  };
  return fields;
}

const oracleDescription = (description: string, update: boolean) =>
  update ? description.trim() || null : description.trim() || undefined;

const tag = (code: string, sort_order: number, is_active = true): Tag =>
  ({ code, sort_order, is_active, label: code, icon: null, color: 'neutral' }) as unknown as Tag;

const TAGS = [tag('vegano', 1), tag('picante', 2), tag('sin-tacc', 3, false)];

const make = (over: Partial<Product> = {}): Product => ({
  product_id: 'p1',
  category_id: 'c1',
  name: 'Hamburguesa',
  description: null,
  price: '1500.00',
  image_url: null,
  sku: 'HAM-1',
  product_type: 'simple',
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  combo: null,
  ...over,
});

const group = (group_id: string) => ({
  group_id,
  name: group_id,
  kind: 'modifier' as const,
  selection_type: 'multiple' as const,
  min_select: 0,
  max_select: 2,
  options: [],
});

const PRICES: Product['prices'] = [
  { amount: '1200.00', from: '2026-01-01', to: '2026-01-31', slots: [] },
  { amount: '1300.50', from: null, to: null, slots: [{ days: 31, start: '12:00', end: '15:00' }] },
  { amount: '1400.00', from: '2026-03-01', to: null, slots: [{ days: 96, start: '20:00', end: '23:00' }] },
];

const COMBO: Product['combo'] = {
  slots: [
    {
      slot_id: 's1',
      name: '',
      kind: 'fixed',
      min_select: 1,
      max_select: 1,
      sort_order: 0,
      items: [{ slot_item_id: 'i1', product_id: 'burger', name: 'Burger', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 }],
    },
    {
      slot_id: 's2',
      name: 'Bebida',
      kind: 'choice',
      min_select: 1,
      max_select: 1,
      sort_order: 1,
      items: [
        { slot_item_id: 'i2', product_id: 'agua', name: 'Agua', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 },
        { slot_item_id: 'i3', product_id: 'gaseosa', name: 'Gaseosa', quantity: 2, price_delta: '350.00', is_default: false, sort_order: 1 },
      ],
    },
  ],
};

const COMBO_PRODUCT = make({ product_type: 'combo', combo: COMBO, prices: PRICES, tags: ['picante', 'vegano'] });

/** Mismo formulario visto con las variables sueltas que usaba el editor. */
const expectSamePayload = (form: ProductFormState, tags: Tag[] = TAGS) => {
  expect(toProductFields(form, tags)).toEqual(oracleFields({ ...form, tags }));
  expect(productDescription(form, 'update')).toEqual(oracleDescription(form.description, true));
  expect(productDescription(form, 'create')).toEqual(oracleDescription(form.description, false));
};

describe('productFormFrom contra los useState de antes', () => {
  // ORÁCULO: los inicializadores del formulario en HEAD (sin los ids locales de los precios).
  const oracleState = (product?: Product) => ({
    name: product?.name ?? '',
    description: product?.description ?? '',
    price: product ? priceToInput(product.price) : '',
    categoryId: product?.category_id ?? '',
    sku: product?.sku ?? '',
    selectedTags: product?.tags ?? [],
    slots: product?.slots ?? [],
    prices: (product?.prices ?? []).map((p) => ({ amount: priceToInput(p.amount), from: p.from, to: p.to, slots: p.slots })),
    groupIds: (product?.option_groups ?? []).map((g) => g.group_id),
    productType: product?.product_type ?? 'simple',
    comboSlots: comboDraftFrom(product?.combo ?? null).slots,
  });
  const withoutIds = (form: ProductFormState) => ({ ...form, prices: form.prices.map(({ id: _id, ...rest }) => rest) });

  it.each([undefined, make({ description: 'Con queso', prices: PRICES }), COMBO_PRODUCT])('%#', (product) => {
    expect(withoutIds(productFormFrom(product))).toEqual(oracleState(product));
  });

  it('cada precio recibe un id local distinto', () => {
    const ids = productFormFrom(make({ prices: PRICES })).prices.map((p) => p.id);
    expect(new Set(ids).size).toBe(PRICES.length);
  });
});

describe('toProductFields contra el oráculo', () => {
  it('simple sin precios', () => {
    expectSamePayload(productFormFrom(make()));
  });

  it('con tres precios condicionados', () => {
    expectSamePayload(productFormFrom(make({ prices: PRICES })));
  });

  it('etiquetas en otro orden e inactivas quedan en el orden canónico', () => {
    const form = { ...productFormFrom(make()), selectedTags: ['sin-tacc', 'picante', 'vegano'] };
    expectSamePayload(form);
    expect(toProductFields(form, TAGS).tags).toEqual(['vegano', 'picante', 'sin-tacc']);
  });

  it('con grupos de opciones en orden', () => {
    expectSamePayload(productFormFrom(make({ option_groups: [group('g2'), group('g1')] })));
  });

  it('combo con hijo fijo y grupo de elección', () => {
    expectSamePayload(productFormFrom(COMBO_PRODUCT));
  });

  it('combo que pasa a simple viaja con slots vacíos', () => {
    const form = { ...productFormFrom(COMBO_PRODUCT), productType: 'simple' as const, comboSlots: [] };
    expectSamePayload(form);
    expect(toProductFields(form, TAGS).combo).toEqual({ slots: [] });
  });

  it('descripción vacía: null al editar, ausente al crear', () => {
    const form = { ...productFormFrom(), name: 'Nuevo', price: '100', description: '   ' };
    expectSamePayload(form);
    expect(productDescription(form, 'update')).toBeNull();
    expect(productDescription(form, 'create')).toBeUndefined();
  });
});

describe('productDraftDirty', () => {
  const dirty = (product: Product, change: (form: ProductFormState) => ProductFormState, image = false) =>
    productDraftDirty(change(productFormFrom(product)), product, TAGS, image);

  it('sin cambios no hay nada para guardar (también con precios y combo)', () => {
    expect(dirty(make(), (f) => f)).toBe(false);
    expect(dirty(make({ prices: PRICES }), (f) => f)).toBe(false);
    expect(dirty(COMBO_PRODUCT, (f) => f)).toBe(false);
  });

  it('detecta un nombre cambiado', () => {
    expect(dirty(make(), (f) => ({ ...f, name: 'Otra' }))).toBe(true);
  });

  it('el mismo monto escrito distinto no es un cambio', () => {
    expect(dirty(make(), (f) => ({ ...f, price: '1500' }))).toBe(false);
    expect(dirty(make({ prices: PRICES }), (f) => ({ ...f, prices: f.prices.map((p, i) => (i === 0 ? { ...p, amount: '1200' } : p)) }))).toBe(false);
  });

  it('un monto inválido cuenta como cambio', () => {
    expect(dirty(make(), (f) => ({ ...f, price: 'abc' }))).toBe(true);
    expect(dirty(make({ prices: PRICES }), (f) => ({ ...f, prices: f.prices.map((p, i) => (i === 1 ? { ...p, amount: '' } : p)) }))).toBe(true);
  });

  it('reordenar precios, grupos o slots del combo es un cambio', () => {
    expect(dirty(make({ prices: PRICES }), (f) => ({ ...f, prices: [f.prices[1], f.prices[0], f.prices[2]] }))).toBe(true);
    expect(dirty(make({ option_groups: [group('g1'), group('g2')] }), (f) => ({ ...f, groupIds: ['g2', 'g1'] }))).toBe(true);
    expect(dirty(COMBO_PRODUCT, (f) => ({ ...f, comboSlots: [f.comboSlots[1], f.comboSlots[0]] }))).toBe(true);
  });

  it('una imagen elegida siempre es un cambio', () => {
    expect(dirty(make(), (f) => f, true)).toBe(true);
  });

  it('editar y volver al valor original no deja cambios', () => {
    expect(dirty(make(), (f) => ({ ...{ ...f, name: 'Otra' }, name: 'Hamburguesa' }))).toBe(false);
    expect(dirty(make(), (f) => ({ ...f, description: '  ' }))).toBe(false);
  });
});

describe('priceFormErrors', () => {
  const row = (over: Partial<PriceForm> = {}): PriceForm => ({ id: 'x', amount: '100', from: '2026-01-01', to: null, slots: [], ...over });

  it('sin precios no hay error', () => {
    expect(priceFormErrors([])).toEqual({ priceError: null, amountErrorIndex: -1, forcedIndexes: [] });
  });

  it('precios válidos no tienen error', () => {
    expect(priceFormErrors([row()])).toEqual({ priceError: null, amountErrorIndex: -1, forcedIndexes: [] });
  });

  it('el monto inválido manda primero', () => {
    expect(priceFormErrors([row(), row({ amount: '', from: PARTIAL_DATE })])).toEqual({
      priceError: 'Precio 2: el monto debe ser mayor que 0.',
      amountErrorIndex: 1,
      forcedIndexes: [1],
    });
  });

  it('fecha parcial e inválida', () => {
    expect(priceFormErrors([row({ to: PARTIAL_DATE })])).toMatchObject({
      priceError: 'Precio 1: completá la fecha o dejala vacía.',
      forcedIndexes: [0],
    });
    expect(priceFormErrors([row({ from: '2026-02-30' })])).toMatchObject({
      priceError: 'Precio 1: la fecha no es válida.',
      forcedIndexes: [0],
    });
  });

  it('dos precios superpuestos fuerzan el par', () => {
    const prices = [row({ to: '2026-01-31' }), row({ id: 'y', from: '2026-01-15', to: '2026-02-15' })];
    expect(priceFormErrors(prices)).toEqual({
      priceError: 'Dos precios se superponen.',
      amountErrorIndex: -1,
      forcedIndexes: [0, 1],
    });
  });

  it('horarios superpuestos dentro de un precio', () => {
    const slots = [
      { days: 127, start: '08:00', end: '12:00' },
      { days: 127, start: '10:00', end: '14:00' },
    ];
    expect(priceFormErrors([row({ from: null, slots })])).toMatchObject({
      priceError: 'Precio 1: dos horarios se superponen.',
      forcedIndexes: [0],
    });
  });
});
