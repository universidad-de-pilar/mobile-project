import { ApiError } from './api';
import {
  MAX_COMBO_SLOTS,
  MAX_ITEMS_PER_SLOT,
  MAX_SLOT_ITEM_QUANTITY,
  canonicalChildrenKey,
  comboChildrenCents,
  comboChildrenLabel,
  comboDraftError,
  comboDraftFrom,
  comboErrorMessage,
  comboHasPremium,
  comboSelectionErrorMessage,
  comboUnitCents,
  completeChoiceMinimums,
  defaultComboChildren,
  emptyComboItem,
  emptyComboSlot,
  intFromInput,
  normalizeCombo,
  resolveComboChildren,
  toggleChoiceItem,
  toComboStructureInput,
  validateComboSelection,
  type ComboSlotRef,
  type ComboSlotDraft,
  type ComboStructureRef,
} from './combo-rules';
import type { OptionGroupRef } from './option-rules';

const cheese: OptionGroupRef = {
  group_id: 'g-aderezos',
  name: 'Aderezos',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [
    { option_id: 'o-cheddar', name: 'Cheddar', price_delta: '1.00', is_default: true, max_quantity: 1, is_active: true, sort_order: 0 },
    { option_id: 'o-sin', name: 'Sin aderezo', price_delta: '0.00', is_default: false, max_quantity: 1, is_active: true, sort_order: 1 },
  ],
};

const extra: OptionGroupRef = {
  group_id: 'g-extra',
  name: 'Extras',
  kind: 'modifier',
  selection_type: 'multiple',
  min_select: 0,
  max_select: 2,
  options: [
    { option_id: 'o-bacon', name: 'Bacon', price_delta: '0.50', is_default: false, max_quantity: 1, is_active: true, sort_order: 0 },
  ],
};

const papas: ComboSlotRef = {
  slot_id: 's-papas',
  name: 'Papas',
  kind: 'choice',
  min_select: 1,
  max_select: 1,
  sort_order: 1,
  items: [
    { slot_item_id: 'i-med', product_id: 'p-med', name: 'Papas medianas', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 },
    { slot_item_id: 'i-grand', product_id: 'p-grand', name: 'Papas grandes', quantity: 1, price_delta: '3.00', is_default: false, sort_order: 1 },
  ],
};

const bebida: ComboSlotRef = {
  slot_id: 's-bebida',
  name: 'Bebida',
  kind: 'choice',
  min_select: 0,
  max_select: 2,
  sort_order: 2,
  items: [
    { slot_item_id: 'i-cola', product_id: 'p-cola', name: 'Gaseosa', quantity: 1, price_delta: '0.00', is_default: false, sort_order: 0 },
    { slot_item_id: 'i-agua', product_id: 'p-agua', name: 'Agua', quantity: 1, price_delta: '1.00', is_default: false, sort_order: 1 },
  ],
};

const burger: ComboSlotRef = {
  slot_id: 's-fixed',
  name: 'Hamburguesa',
  kind: 'fixed',
  min_select: 1,
  max_select: 1,
  sort_order: 0,
  items: [
    { slot_item_id: 'i-burger', product_id: 'p-burger', name: 'Hamburguesa', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 },
  ],
};

const combo = (slots: ComboSlotRef[] = [burger, papas, bebida]): ComboStructureRef => ({ slots });

const groupsOf = (productId: string): OptionGroupRef[] =>
  productId === 'p-burger' ? [cheese] : productId === 'p-grand' ? [extra] : [];

const fullSelection = [
  { slot_id: 's-fixed', options: [{ option_id: 'o-cheddar', quantity: 1 }] },
  { slot_item_id: 'i-grand', options: [{ option_id: 'o-bacon', quantity: 1 }] },
];

describe('normalizeCombo', () => {
  it('normaliza la estructura y descarta basura', () => {
    const normalized = normalizeCombo({
      slots: [
        {
          slot_id: 's1', name: 'Papas', kind: 'choice', min_select: 1, max_select: 2, sort_order: 0,
          items: [
            { slot_item_id: 'i1', product_id: 'p1', name: 'Chicas', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 },
            { slot_item_id: 'i2', product_id: 'p2', name: 'Grandes', quantity: 99, price_delta: 'nope' },
            { product_id: 'p3', name: 'Sin id' },
            'basura',
          ],
        },
        { slot_id: 's2', kind: 'otro', min_select: 0, max_select: 1, items: [] },
        { kind: 'choice', min_select: 0, max_select: 1, items: [] },
        { slot_id: 's3', name: 'Sin items', kind: 'choice', min_select: 1, max_select: 1, items: [] },
      ],
    });

    expect(normalized?.slots.map((slot) => slot.slot_id)).toEqual(['s1', 's3']);
    expect(normalized?.slots[0].items).toEqual([
      expect.objectContaining({ slot_item_id: 'i1', quantity: 1, price_delta: '0.00', is_default: true }),
      // Cantidad fuera de rango y recargo inválido se normalizan a los valores seguros.
      expect.objectContaining({ slot_item_id: 'i2', quantity: 1, price_delta: '0.00', is_default: false }),
    ]);
    // Un slot obligatorio sin items se conserva para que la UI lo informe.
    expect(normalized?.slots[1].items).toEqual([]);
  });

  it('devuelve null sin estructura válida', () => {
    expect(normalizeCombo(null)).toBeNull();
    expect(normalizeCombo({ slots: [] })).toBeNull();
    expect(normalizeCombo({ slots: [{ slot_id: 'x', kind: 'choice', min_select: 2, max_select: 1, items: [] }] })).toBeNull();
  });
});

describe('resolveComboChildren y precio', () => {
  it('resuelve fijos y elegidos en el orden de la estructura', () => {
    expect(resolveComboChildren(combo(), fullSelection)).toEqual([
      expect.objectContaining({ slot_id: 's-fixed', slot_item_id: 'i-burger', product_id: 'p-burger', options: [{ option_id: 'o-cheddar', quantity: 1 }] }),
      expect.objectContaining({ slot_id: 's-papas', slot_item_id: 'i-grand', product_id: 'p-grand', options: [{ option_id: 'o-bacon', quantity: 1 }] }),
    ]);
  });

  it('expande los hijos fijos e ignora entradas desconocidas o de otro combo', () => {
    const resolved = resolveComboChildren(combo(), [{ slot_item_id: 'i-otro' }, { slot_id: 's-otro' }]);
    // El hijo fijo se expande siempre; las entradas desconocidas no se resuelven.
    expect(resolved).toEqual([
      expect.objectContaining({ slot_id: 's-fixed', slot_item_id: 'i-burger', product_id: 'p-burger', options: [] }),
    ]);
  });

  it('suma recargo del hijo por su cantidad y los deltas de sus opciones', () => {
    // Burger fija con Cheddar (1.00) + papas grandes (3.00) + bacon (0.50).
    expect(comboChildrenCents(combo(), fullSelection, groupsOf)).toBe(450);
    expect(comboUnitCents(450000, combo(), fullSelection, groupsOf)).toBe(450450);
  });

  it('multiplica el recargo y las opciones del hijo por la cantidad del item', () => {
    const doubled = combo([{ ...burger, items: [{ ...burger.items[0], quantity: 2 }] }, papas, bebida]);
    expect(comboChildrenCents(doubled, fullSelection, groupsOf)).toBe(200 + 300 + 50);
  });

  it('una opción con cantidad mayor a 1 suma su delta por esa cantidad', () => {
    const children = [
      { slot_id: 's-fixed', options: [{ option_id: 'o-cheddar', quantity: 2 }] },
      { slot_item_id: 'i-grand', options: [{ option_id: 'o-bacon', quantity: 2 }] },
    ];
    // Cheddar 1.00 × 2 + papas grandes 3.00 + bacon 0.50 × 2.
    expect(comboChildrenCents(combo(), children, groupsOf)).toBe(200 + 300 + 100);
  });
});

describe('canonicalChildrenKey', () => {
  it('ignora el orden de los hijos y de sus opciones', () => {
    const a = [{ slot_item_id: 'i-grand', options: [{ option_id: 'o-bacon', quantity: 1 }] }, { slot_id: 's-fixed' }];
    const b = [{ slot_id: 's-fixed' }, { slot_item_id: 'i-grand', options: [{ option_id: 'o-bacon', quantity: 1 }] }];
    expect(canonicalChildrenKey(a)).toBe(canonicalChildrenKey(b));
    expect(canonicalChildrenKey([])).toBe('');
  });

  it('distingue las opciones de un hijo fijo', () => {
    expect(canonicalChildrenKey([{ slot_id: 's-fixed' }])).not.toBe(
      canonicalChildrenKey([{ slot_id: 's-fixed', options: [{ option_id: 'o-cheddar', quantity: 1 }] }]),
    );
  });
});

describe('validateComboSelection', () => {
  it('acepta los defaults', () => {
    expect(validateComboSelection(combo(), fullSelection, groupsOf)).toEqual([]);
  });

  it('exige el mínimo de un slot de elección obligatorio', () => {
    expect(
      validateComboSelection(combo(), [{ slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] }], groupsOf),
    ).toEqual([{ reason: 'slot_missing', slot_id: 's-papas' }]);
  });

  it('rechaza más items de los permitidos y los repetidos', () => {
    const tooMany = [
      { slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] },
      { slot_item_id: 'i-med' },
      { slot_item_id: 'i-grand' },
    ];
    expect(validateComboSelection(combo(), tooMany, groupsOf)).toContainEqual({ reason: 'slot_selection_max', slot_id: 's-papas' });

    const duplicated = [
      { slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] },
      { slot_item_id: 'i-med' },
      { slot_item_id: 'i-med' },
    ];
    expect(validateComboSelection(combo(), duplicated, groupsOf)).toContainEqual({
      reason: 'slot_item_duplicated',
      slot_id: 's-papas',
      slot_item_id: 'i-med',
    });
  });

  it('rechaza un item de otro combo y una entrada de hijo fijo inexistente', () => {
    expect(validateComboSelection(combo(), [{ slot_item_id: 'i-otro' }], groupsOf)).toContainEqual({
      reason: 'slot_item_not_found',
      slot_item_id: 'i-otro',
    });
    expect(validateComboSelection(combo(), [{ slot_id: 's-otro' }], groupsOf)).toContainEqual({
      reason: 'slot_not_found',
      slot_id: 's-otro',
    });
  });

  it('un item del combo que no es de un slot de elección queda como no asignado', () => {
    // `i-burger` es el item del hijo fijo: existe, pero no se elige por `slot_item_id`.
    expect(validateComboSelection(combo(), [{ slot_item_id: 'i-burger' }], groupsOf)).toContainEqual({
      reason: 'slot_item_not_assigned',
      slot_item_id: 'i-burger',
      slot_id: 's-fixed',
    });
  });

  it('rechaza una entrada de hijo fijo repetida', () => {
    const duplicated = [{ slot_id: 's-fixed' }, { slot_id: 's-fixed' }, { slot_item_id: 'i-med' }];
    expect(validateComboSelection(combo(), duplicated, groupsOf)).toContainEqual({
      reason: 'slot_duplicated',
      slot_id: 's-fixed',
    });
  });

  it('exige el mínimo cuando el slot de elección admite varios pero pide más de uno', () => {
    const twoDrinks = combo([burger, papas, { ...bebida, min_select: 2, max_select: 2 }]);
    const selection = [{ slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] }, { slot_item_id: 'i-med' }, { slot_item_id: 'i-cola' }];
    expect(validateComboSelection(twoDrinks, selection, groupsOf)).toContainEqual({
      reason: 'slot_selection_min',
      slot_id: 's-bebida',
    });
  });

  it('un hijo fijo con grupo obligatorio sin entrada bloquea el combo', () => {
    expect(validateComboSelection(combo(), [{ slot_item_id: 'i-med' }], groupsOf)).toContainEqual({
      reason: 'group_missing',
      slot_id: 's-fixed',
      slot_item_id: 'i-burger',
      product_id: 'p-burger',
      group_id: 'g-aderezos',
    });
  });

  it('valida las opciones de un hijo elegido', () => {
    const inactive: OptionGroupRef = {
      ...extra,
      options: extra.options.map((option) => ({ ...option, is_active: false })),
    };
    const issues = validateComboSelection(combo(), [fullSelection[0], fullSelection[1]], (productId) =>
      productId === 'p-grand' ? [inactive] : groupsOf(productId),
    );
    expect(issues).toContainEqual(expect.objectContaining({ reason: 'option_inactive', product_id: 'p-grand' }));
  });

  it('marca una entrada con los dos ids a la vez', () => {
    expect(validateComboSelection(combo(), [{ slot_id: 's-fixed', slot_item_id: 'i-med' }], groupsOf)).toContainEqual(
      expect.objectContaining({ reason: 'slot_invalid' }),
    );
  });
});

describe('comboSelectionErrorMessage', () => {
  it('nombra el slot obligatorio vacío', () => {
    expect(
      comboSelectionErrorMessage(combo(), [{ slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] }], groupsOf),
    ).toBe('Elegí una opción en «Papas».');
  });

  it('nombra al hijo que pide una opción obligatoria', () => {
    expect(comboSelectionErrorMessage(combo(), [{ slot_item_id: 'i-med' }], groupsOf)).toBe(
      '«Hamburguesa» pide elegir una opción en «Aderezos».',
    );
  });

  it('null cuando la selección es válida', () => {
    expect(comboSelectionErrorMessage(combo(), fullSelection, groupsOf)).toBeNull();
  });
});

describe('comboErrorMessage', () => {
  it('nombra el componente bloqueante del 409 child_unavailable', () => {
    const error = new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', ['Combo Mediodía'], ['child_unavailable'], [
      { name: 'Combo Mediodía', reason: 'child_unavailable', child_name: 'Papas grandes' },
    ]);
    expect(comboErrorMessage(error)).toBe(
      'El combo «Combo Mediodía» tiene un componente que ya no está disponible: Papas grandes. Revisá la orden.',
    );
  });

  it('cae a un mensaje genérico sin nombres', () => {
    expect(comboErrorMessage(new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', [], ['child_unavailable']))).toBe(
      'Un componente de un combo ya no está disponible. Revisá la orden.',
    );
  });

  it('señala la línea del 400 con una razón de slot', () => {
    const error = new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [{ line_index: 1, reason: 'slot_missing', slot_id: 's1' }]);
    expect(comboErrorMessage(error)).toBe('Línea 2: falta elegir un componente obligatorio del combo.');
  });

  it('nombra el componente por su índice o por child_product_id', () => {
    const byIndex = new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [
      { line_index: 1, child_index: 2, reason: 'group_missing', group_id: 'g1' },
    ]);
    expect(comboErrorMessage(byIndex)).toBe('Línea 2, componente 3: falta elegir una opción obligatoria.');

    const byProduct = new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [
      { line_index: 0, child_index: 0, child_product_id: 'p-grand', reason: 'slot_selection_min', slot_id: 's1' },
    ]);
    expect(comboErrorMessage(byProduct, new Map([['p-grand', 'Papas grandes']]))).toBe(
      'Línea 1, Papas grandes: faltan componentes obligatorios del combo.',
    );
    expect(comboErrorMessage(byProduct)).toBe('Línea 1, componente 1: faltan componentes obligatorios del combo.');
  });

  it('null para errores ajenos a los combos', () => {
    expect(comboErrorMessage(new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [{ line_index: 0, reason: 'group_missing' }]))).toBeNull();
    expect(comboErrorMessage(new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x', ['Pizza']))).toBeNull();
    expect(comboErrorMessage(new Error('x'))).toBeNull();
  });
});

describe('comboHasPremium y comboChildrenLabel', () => {
  it('hay premium con un item de elección con recargo o con una variante F5', () => {
    expect(comboHasPremium(combo())).toBe(true);
    const free = combo([{ ...papas, items: papas.items.map((item) => ({ ...item, price_delta: '0.00' })) }]);
    expect(comboHasPremium(free)).toBe(false);
    expect(comboHasPremium(free, [cheese])).toBe(true);
  });

  it('arma una etiqueta corta con los hijos y sus opciones', () => {
    expect(comboChildrenLabel(combo(), fullSelection, groupsOf)).toBe(
      'Hamburguesa (Cheddar) · Papas grandes (Bacon)',
    );
    expect(comboChildrenLabel(combo(), [], groupsOf)).toBe('Hamburguesa');
  });
});

describe('defaultComboChildren', () => {
  it('preselecciona el default de los slots obligatorios y las opciones del hijo fijo', () => {
    expect(defaultComboChildren(combo(), groupsOf)).toEqual([
      { slot_id: 's-fixed', options: [{ option_id: 'o-cheddar', quantity: 1 }] },
      { slot_item_id: 'i-med' },
    ]);
  });

  it('sin default, un slot obligatorio arranca con el primero', () => {
    const noDefault = combo([
      burger,
      { ...papas, items: papas.items.map((item) => ({ ...item, is_default: false })) },
      bebida,
    ]);
    expect(defaultComboChildren(noDefault, groupsOf)).toContainEqual({ slot_item_id: 'i-med' });
  });

  it('un hijo fijo con grupo obligatorio sin default arranca con su primera opción activa', () => {
    const cheeseNoDefault: OptionGroupRef = {
      ...cheese,
      options: cheese.options.map((option) => ({ ...option, is_default: false })),
    };
    const groups = (productId: string): OptionGroupRef[] => (productId === 'p-burger' ? [cheeseNoDefault] : groupsOf(productId));
    expect(defaultComboChildren(combo(), groups)).toContainEqual({
      slot_id: 's-fixed',
      options: [{ option_id: 'o-cheddar', quantity: 1 }],
    });
  });

  it('un slot opcional con default preselecciona el incluido', () => {
    const optional = combo([{ ...papas, min_select: 0, max_select: 2 }]);
    expect(defaultComboChildren(optional, () => [])).toEqual([{ slot_item_id: 'i-med' }]);
  });

  it('un slot opcional sin default arranca vacío', () => {
    const optional = combo([
      { ...papas, min_select: 0, max_select: 2, items: papas.items.map((item) => ({ ...item, is_default: false })) },
    ]);
    expect(defaultComboChildren(optional, () => [])).toEqual([]);
  });
});

describe('toggleChoiceItem', () => {
  it('con máximo 1 reemplaza la selección', () => {
    expect(toggleChoiceItem(papas, ['i-med'], 'i-grand')).toEqual(['i-grand']);
    expect(toggleChoiceItem(papas, ['i-med'], 'i-med')).toEqual([]);
  });

  it('con máximo mayor agrega hasta el tope', () => {
    expect(toggleChoiceItem(bebida, [], 'i-cola')).toEqual(['i-cola']);
    expect(toggleChoiceItem(bebida, ['i-cola', 'i-agua'], 'i-otro')).toEqual(['i-cola', 'i-agua']);
  });
});

describe('completeChoiceMinimums', () => {
  const unavailable = (...ids: string[]) => new Set(ids);

  it('no toca una selección que ya cumple el mínimo', () => {
    expect(completeChoiceMinimums(combo(), fullSelection, unavailable(), groupsOf)).toEqual(fullSelection);
  });

  it('agrega el primer item disponible no elegido cuando el default quedó fuera de horario', () => {
    // Papas: el incluido (i-med) no está disponible y el slot pide uno.
    const children = completeChoiceMinimums(combo(), [{ slot_id: 's-fixed', options: [{ option_id: 'o-sin', quantity: 1 }] }], unavailable('i-med'), groupsOf);

    expect(children).toContainEqual({ slot_item_id: 'i-grand' });
    expect(children.some((child) => child.slot_item_id === 'i-med')).toBe(false);
  });

  it('cubre el mínimo con varios items disponibles', () => {
    const twoDrinks = combo([burger, papas, { ...bebida, min_select: 2, max_select: 2 }]);
    const children = completeChoiceMinimums(twoDrinks, [fullSelection[0], fullSelection[1]], unavailable('i-agua'), groupsOf);

    expect(children.filter((child) => child.slot_item_id).map((child) => child.slot_item_id)).toEqual(['i-grand', 'i-cola']);
  });

  it('no inventa items si no quedan disponibles y conserva los slots opcionales', () => {
    const closed = combo([burger, { ...papas, items: papas.items.map((item) => ({ ...item, slot_item_id: `x-${item.slot_item_id}` })) }, bebida]);
    const children = completeChoiceMinimums(closed, [], unavailable('x-i-med', 'x-i-grand'), groupsOf);

    expect(children).toEqual([]);
    expect(completeChoiceMinimums(combo(), [], unavailable('i-med', 'i-grand'), groupsOf).some((child) => child.slot_item_id)).toBe(false);
  });
});

describe('intFromInput', () => {
  it('devuelve el valor escrito y conserva el fallback con el campo vacío', () => {
    expect(intFromInput('3', 0)).toBe(3);
    expect(intFromInput(' 12 ', 1)).toBe(12);
    // Vacío o sin dígitos: el fallback del campo (antes devolvía 0 incluso con fallback 1).
    expect(intFromInput('', 1)).toBe(1);
    expect(intFromInput('', 0)).toBe(0);
    expect(intFromInput('abc', 2)).toBe(2);
  });
});

describe('editor del combo', () => {
  it('convierte la estructura leída en borrador conservando la identidad', () => {
    const draft = comboDraftFrom(combo());
    expect(draft.slots.map((slot) => slot.slot_id)).toEqual(['s-fixed', 's-papas', 's-bebida']);
    expect(draft.slots[1].items.map((item) => item.slot_item_id)).toEqual(['i-med', 'i-grand']);
    expect(draft.slots[1].items[1].amount).toBe('3,00');
  });

  it('vuelve a la forma de escritura con ids, orden y defaults', () => {
    const draft = comboDraftFrom(combo());
    expect(toComboStructureInput(draft.slots)).toEqual({
      slots: [
        {
          slot_id: 's-fixed', kind: 'fixed', min_select: 1, max_select: 1,
          items: [{ slot_item_id: 'i-burger', product_id: 'p-burger', quantity: 1, price_delta: '0.00', is_default: true }],
        },
        {
          slot_id: 's-papas', name: 'Papas', kind: 'choice', min_select: 1, max_select: 1,
          items: [
            { slot_item_id: 'i-med', product_id: 'p-med', quantity: 1, price_delta: '0.00', is_default: true },
            { slot_item_id: 'i-grand', product_id: 'p-grand', quantity: 1, price_delta: '3.00', is_default: false },
          ],
        },
        {
          slot_id: 's-bebida', name: 'Bebida', kind: 'choice', min_select: 0, max_select: 2,
          items: [
            { slot_item_id: 'i-cola', product_id: 'p-cola', quantity: 1, price_delta: '0.00', is_default: false },
            { slot_item_id: 'i-agua', product_id: 'p-agua', quantity: 1, price_delta: '1.00', is_default: false },
          ],
        },
      ],
    });
  });

  it('un item nuevo no lleva slot_item_id y un fijo viaja siempre como incluido', () => {
    const draft: ComboSlotDraft[] = [
      { kind: 'fixed', name: '', min_select: 1, max_select: 1, items: [{ product_id: 'p1', quantity: 2, amount: '1,50', is_default: false }] },
    ];
    expect(toComboStructureInput(draft).slots[0]).toEqual({
      kind: 'fixed', min_select: 1, max_select: 1,
      items: [{ product_id: 'p1', quantity: 2, price_delta: '1.50', is_default: true }],
    });
  });

  it('valida topes, cantidades, recargos y defaults', () => {
    expect(comboDraftError([])).toBe('Agregá al menos un hijo al combo.');
    expect(comboDraftError(Array.from({ length: MAX_COMBO_SLOTS + 1 }, () => emptyComboSlot('fixed')))).toBe(
      `Un combo admite hasta ${MAX_COMBO_SLOTS} slots.`,
    );
    expect(comboDraftError([{ ...emptyComboSlot('choice'), name: 'Papas', items: [] }])).toBe(
      'Grupo 1: agregá al menos un producto.',
    );
    expect(comboDraftError([{ ...emptyComboSlot('fixed'), items: [emptyComboItem(), emptyComboItem()] }])).toBe(
      'Hijo fijo 1: tiene que tener un solo producto.',
    );
    expect(comboDraftError([{ ...emptyComboSlot('choice'), name: 'Papas' }])).toBe('Grupo 1, producto 1: elegí el producto.');
    expect(
      comboDraftError([
        { kind: 'fixed', name: '', min_select: 1, max_select: 1, items: [{ product_id: 'p1', quantity: MAX_SLOT_ITEM_QUANTITY + 1, amount: '0,00', is_default: false }] },
      ]),
    ).toBe(`Hijo fijo 1, producto 1: la cantidad va de 1 a ${MAX_SLOT_ITEM_QUANTITY}.`);
    expect(
      comboDraftError([{ kind: 'fixed', name: '', min_select: 1, max_select: 1, items: [{ product_id: 'p1', quantity: 1, amount: 'nope', is_default: false }] }]),
    ).toBe('Hijo fijo 1, producto 1: el recargo no es válido.');
    expect(
      comboDraftError([{ ...emptyComboSlot('choice'), name: 'Papas', min_select: 3, max_select: 2, items: [{ ...emptyComboItem(), product_id: 'p1' }] }]),
    ).toBe('Grupo 1: el mínimo no puede ser mayor que el máximo.');
    expect(
      comboDraftError([
        {
          ...emptyComboSlot('choice'), name: 'Papas',
          items: [{ ...emptyComboItem(), product_id: 'p1', is_default: true }, { ...emptyComboItem(), product_id: 'p2', is_default: true }],
        },
      ]),
    ).toBe('Grupo 1: marcá un solo incluido.');
    expect(comboDraftError([{ ...emptyComboSlot('fixed'), items: [{ ...emptyComboItem(), product_id: 'p1' }] }])).toBeNull();
  });

  it('el tope de items por slot y el nombre del grupo', () => {
    expect(
      comboDraftError([{ ...emptyComboSlot('choice'), name: 'Papas', items: Array.from({ length: MAX_ITEMS_PER_SLOT + 1 }, () => ({ ...emptyComboItem(), product_id: 'p1' })) }]),
    ).toBe(`Grupo 1: admite hasta ${MAX_ITEMS_PER_SLOT} productos.`);
    expect(comboDraftError([{ ...emptyComboSlot('choice'), name: '  ', items: [{ ...emptyComboItem(), product_id: 'p1' }] }])).toBe(
      'Grupo 1: ingresá el nombre.',
    );
  });
});
