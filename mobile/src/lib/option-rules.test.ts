import { ApiError } from './api';
import {
  MAX_OPTIONS_PER_GROUP,
  VARIANT_RULES,
  canonicalOptionKey,
  defaultSelection,
  defaultSelections,
  emptyOptionDraft,
  groupDraftDirty,
  groupDraftError,
  groupDraftFrom,
  groupHint,
  groupRulesError,
  hasVariantGroup,
  invalidOptionsMessage,
  keepValidConfigurations,
  lineUnitCents,
  lineUnitPrice,
  optionDraftError,
  optionDraftErrorIndex,
  optionGroupErrorMessage,
  optionSummary,
  orderRows,
  productGroupsError,
  requiredGroupsWarning,
  selectionErrorMessage,
  selectionLabel,
  setOptionQuantity,
  toOptionGroupInput,
  toggleOption,
  unpickableRequiredGroups,
  validateSelection,
  type OptionGroupDraft,
  type OptionGroupRef,
} from './option-rules';

const group = (over: Partial<OptionGroupRef> = {}): OptionGroupRef => ({
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'modifier',
  selection_type: 'multiple',
  min_select: 0,
  max_select: 2,
  options: [
    { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: false, max_quantity: 1, is_active: true, sort_order: 0 },
    { option_id: 'o2', name: 'Grande', price_delta: '5.00', is_default: false, max_quantity: 1, is_active: true, sort_order: 1 },
    { option_id: 'o3', name: 'Queso', price_delta: '1.50', is_default: false, max_quantity: 2, is_active: true, sort_order: 2 },
  ],
  ...over,
});

const variant = (over: Partial<OptionGroupRef> = {}): OptionGroupRef =>
  group({
    group_id: 'gv',
    name: 'Tamaño',
    kind: 'variant',
    selection_type: 'single',
    min_select: 1,
    max_select: 1,
    options: group().options.map((option) => ({ ...option, is_default: option.option_id === 'o2' })),
    ...over,
  });

describe('canonicalOptionKey', () => {
  it('ignora el orden de las opciones', () => {
    expect(canonicalOptionKey([{ option_id: 'b', quantity: 1 }, { option_id: 'a', quantity: 2 }])).toBe('a:2,b:1');
    expect(canonicalOptionKey([{ option_id: 'a', quantity: 2 }, { option_id: 'b', quantity: 1 }])).toBe('a:2,b:1');
    expect(canonicalOptionKey([])).toBe('');
  });
});

describe('defaultSelection', () => {
  it('marca el default activo del grupo', () => {
    expect(defaultSelection(variant())).toEqual([{ option_id: 'o2', quantity: 1 }]);
  });

  it('sin default, un grupo obligatorio arranca con la primera activa', () => {
    expect(defaultSelection(variant({ options: variant().options.map((o) => ({ ...o, is_default: false })) }))).toEqual([
      { option_id: 'o1', quantity: 1 },
    ]);
  });

  it('un grupo opcional sin default arranca vacío', () => {
    expect(defaultSelection(group())).toEqual([]);
  });

  it('nunca pre-selecciona una opción inactiva', () => {
    const inactive = variant({
      options: variant().options.map((o) => ({ ...o, is_default: false, is_active: o.option_id !== 'o1' })),
    });
    expect(defaultSelection(inactive)).toEqual([{ option_id: 'o2', quantity: 1 }]);
  });
});

describe('hasVariantGroup y defaultSelections', () => {
  it('marca "desde" solo con un grupo de variantes (F5-N3)', () => {
    expect(hasVariantGroup([group()])).toBe(false);
    expect(hasVariantGroup([group(), variant()])).toBe(true);
    expect(hasVariantGroup([])).toBe(false);
  });

  it('junta el default de cada grupo en el orden del servidor', () => {
    const extras = group({
      group_id: 'g2',
      name: 'Extras',
      selection_type: 'single',
      min_select: 0,
      max_select: 1,
      options: [{ option_id: 'o9', name: 'Queso', price_delta: '1.00', is_default: true, max_quantity: 1 }],
    });

    expect(defaultSelections([variant(), extras])).toEqual([
      { option_id: 'o2', quantity: 1 },
      { option_id: 'o9', quantity: 1 },
    ]);
  });
});

describe('toggleOption', () => {
  it('en selección única reemplaza la elegida', () => {
    expect(toggleOption([variant()], [{ option_id: 'o2', quantity: 1 }], 'o1')).toEqual([{ option_id: 'o1', quantity: 1 }]);
  });

  it('en múltiple suma hasta el máximo y después ignora', () => {
    let selections = toggleOption([group()], [], 'o1');
    selections = toggleOption([group()], selections, 'o2');
    expect(selections.map((s) => s.option_id)).toEqual(['o1', 'o2']);
    expect(toggleOption([group()], selections, 'o3')).toEqual(selections);
  });

  it('volver a tocar una opción la quita', () => {
    expect(toggleOption([group()], [{ option_id: 'o1', quantity: 1 }], 'o1')).toEqual([]);
  });
});

describe('setOptionQuantity', () => {
  it('acota la cantidad a 1..max_quantity', () => {
    expect(setOptionQuantity([group()], [{ option_id: 'o3', quantity: 1 }], 'o3', 9)).toEqual([{ option_id: 'o3', quantity: 2 }]);
    expect(setOptionQuantity([group()], [{ option_id: 'o3', quantity: 2 }], 'o3', 0)).toEqual([{ option_id: 'o3', quantity: 1 }]);
  });
});

describe('validateSelection', () => {
  it('acepta la variante elegida', () => {
    expect(validateSelection([variant()], [{ option_id: 'o1', quantity: 1 }])).toEqual([]);
  });

  it('marca el grupo obligatorio que falta', () => {
    expect(validateSelection([variant()], [])).toEqual([{ group_id: 'gv', reason: 'group_missing' }]);
  });

  it('marca mínimo y máximo del grupo', () => {
    expect(validateSelection([group({ min_select: 2 })], [{ option_id: 'o1', quantity: 1 }])).toEqual([
      { group_id: 'g1', reason: 'selection_min' },
    ]);
    expect(validateSelection([group({ max_select: 1 })], [{ option_id: 'o1', quantity: 1 }, { option_id: 'o2', quantity: 1 }])).toEqual([
      { group_id: 'g1', reason: 'selection_max' },
    ]);
  });

  it('marca cantidad fuera de rango, opción inactiva y repetida', () => {
    expect(validateSelection([group()], [{ option_id: 'o1', quantity: 2 }])).toEqual([
      { option_id: 'o1', reason: 'quantity_range' },
    ]);
    const inactive = group({ options: group().options.map((o) => (o.option_id === 'o1' ? { ...o, is_active: false } : o)) });
    expect(validateSelection([inactive], [{ option_id: 'o1', quantity: 1 }])).toEqual([
      { option_id: 'o1', reason: 'option_inactive' },
    ]);
    expect(
      validateSelection([group()], [
        { option_id: 'o1', quantity: 1 },
        { option_id: 'o1', quantity: 1 },
      ]),
    ).toEqual([{ option_id: 'o1', reason: 'option_duplicated' }]);
  });

  it('marca una opción que no es de los grupos del producto', () => {
    expect(validateSelection([group()], [{ option_id: 'zz', quantity: 1 }])).toEqual([
      { option_id: 'zz', reason: 'option_unknown' },
    ]);
  });
});

describe('selectionErrorMessage', () => {
  it('nombra el grupo y la opción de cada problema', () => {
    expect(selectionErrorMessage([variant()], [])).toBe('Elegí una opción en «Tamaño».');
    expect(selectionErrorMessage([group({ min_select: 2 })], [{ option_id: 'o1', quantity: 1 }])).toBe(
      'Elegí al menos 2 opciones en «Tamaño».',
    );
    expect(selectionErrorMessage([group()], [{ option_id: 'o1', quantity: 2 }])).toBe('«Chica» admite hasta 1.');
    expect(selectionErrorMessage([group()], [])).toBeNull();
  });
});

describe('precio de la línea', () => {
  it('suma base + delta × cantidad por unidad', () => {
    expect(lineUnitCents(1000, [group()], [{ option_id: 'o2', quantity: 1 }])).toBe(1500);
    expect(lineUnitCents(1000, [group()], [{ option_id: 'o3', quantity: 2 }])).toBe(1300);
    expect(lineUnitCents(1000, [group()], [])).toBe(1000);
    expect(lineUnitPrice('10.00', [group()], [{ option_id: 'o2', quantity: 1 }])).toBe('15.00');
  });

  it('arma la etiqueta de la configuración', () => {
    expect(selectionLabel([group()], [{ option_id: 'o2', quantity: 1 }, { option_id: 'o3', quantity: 2 }])).toBe(
      'Grande · Queso ×2',
    );
  });
});

describe('groupHint', () => {
  it('describe obligatorio/opcional y el rango de selección', () => {
    expect(groupHint(variant())).toBe('Elegí una');
    expect(groupHint(group({ max_select: 1 }))).toBe('Opcional');
    expect(groupHint(group({ min_select: 2, max_select: 3 }))).toBe('Elegí de 2 a 3');
    expect(groupHint(group())).toBe('Hasta 2');
  });
});

describe('productGroupsError', () => {
  it('limita a 10 grupos y a una sola variante', () => {
    const many = Array.from({ length: 11 }, (_, i) => `g${i}`);
    expect(productGroupsError(many, [])).toContain('10 grupos');
    expect(productGroupsError(['gv', 'gv2'], [variant({ group_id: 'gv' }), variant({ group_id: 'gv2' })])).toBe(
      'Un producto admite un solo grupo de variantes.',
    );
    expect(productGroupsError(['g1'], [group()])).toBeNull();
  });
});

describe('borrador del editor', () => {
  const draft = (over: Partial<OptionGroupDraft> = {}): OptionGroupDraft => ({
    name: 'Extras',
    kind: 'modifier',
    selection_type: 'multiple',
    min_select: 0,
    max_select: 2,
    options: [{ ...emptyOptionDraft(), name: 'Queso', amount: '1,50', max_quantity: 2 }],
    ...over,
  });

  it('convierte el grupo guardado en borrador y reenvía option_id e is_active', () => {
    const saved = variant({ options: variant().options.map((o) => ({ ...o, is_active: o.option_id !== 'o1' })) });
    const loaded = groupDraftFrom(saved);

    expect(loaded.options[0].amount).toBe('0,00');
    const input = toOptionGroupInput(loaded);
    expect(input.options[0]).toMatchObject({ option_id: 'o1', is_active: false });
    expect(input.selection_type).toBe('single');
  });

  it('una nueva opción no envía option_id y la variante fuerza sus reglas', () => {
    const input = toOptionGroupInput({
      ...draft({ kind: 'variant', selection_type: 'multiple', min_select: 0, max_select: 3 }),
      options: [{ ...emptyOptionDraft(), name: 'Grande', amount: '500' }],
    });

    expect(input.options[0]).not.toHaveProperty('option_id');
    expect(input).toMatchObject(VARIANT_RULES);
    expect(input.options[0].price_delta).toBe('500.00');
  });

  it('valida nombre, topes y reglas como el servidor', () => {
    expect(groupDraftError(draft({ name: ' ' }))).toBe('Ingresá el nombre del grupo.');
    expect(groupDraftError(draft({ min_select: 3, max_select: 2 }))).toBe('El mínimo no puede ser mayor que el máximo.');
    expect(groupDraftError(draft({ selection_type: 'single', max_select: 2 }))).toBe('Con selección única, el máximo es 1.');
    expect(
      groupDraftError(draft({ options: [{ ...emptyOptionDraft(), name: 'A', is_default: true }, { ...emptyOptionDraft(), name: 'B', is_default: true }] })),
    ).toBe('Marcá una sola opción predeterminada.');
    expect(
      groupDraftError(
        draft({ options: Array.from({ length: MAX_OPTIONS_PER_GROUP + 1 }, (_, i) => ({ ...emptyOptionDraft(), name: `O${i}` })) }),
      ),
    ).toBe(`Un grupo admite hasta ${MAX_OPTIONS_PER_GROUP} opciones.`);
    expect(groupDraftError(draft({ options: [{ ...emptyOptionDraft(), name: 'X', amount: 'abc' }] }))).toBe(
      'Opción 1: el recargo no es válido.',
    );
    expect(groupDraftError(draft())).toBeNull();
  });

  it('no envía la clave del cliente de una opción nueva', () => {
    const input = toOptionGroupInput(draft({ options: [{ ...emptyOptionDraft(), key: 'nueva-1', name: 'Queso' }] }));
    expect(input.options[0]).not.toHaveProperty('key');
  });

  it('valida cada opción por separado y ubica la primera con error', () => {
    expect(optionDraftError({ ...emptyOptionDraft(), name: ' ' }, 1)).toBe('Opción 2: ingresá el nombre.');
    expect(optionDraftError({ ...emptyOptionDraft(), name: 'X', max_quantity: 11 }, 0)).toBe(
      'Opción 1: la cantidad máxima va de 1 a 10.',
    );
    expect(optionDraftError({ ...emptyOptionDraft(), name: 'X' }, 0)).toBeNull();
    const options = [{ ...emptyOptionDraft(), name: 'A' }, { ...emptyOptionDraft(), name: 'B', amount: 'abc' }];
    expect(optionDraftErrorIndex(draft({ options }))).toBe(1);
    expect(optionDraftErrorIndex(draft())).toBeNull();
  });

  it('separa el error de las reglas del de las opciones', () => {
    expect(groupRulesError(draft({ name: '' }))).toBe('Ingresá el nombre del grupo.');
    expect(groupRulesError(draft({ min_select: 3, max_select: 2 }))).toBe('El mínimo no puede ser mayor que el máximo.');
    expect(groupRulesError(draft({ options: [{ ...emptyOptionDraft(), name: '' }] }))).toBeNull();
    expect(groupRulesError(draft())).toBeNull();
  });

  it('detecta cambios sin guardar comparando lo que se enviaría', () => {
    const saved = draft();
    expect(groupDraftDirty(draft(), saved)).toBe(false);
    expect(groupDraftDirty(draft({ name: '  Extras ' }), saved)).toBe(false);
    expect(groupDraftDirty(draft({ options: [{ ...saved.options[0], amount: '1,5' }] }), saved)).toBe(false);
    expect(groupDraftDirty(draft({ options: [{ ...saved.options[0], key: 'nueva-1' }] }), saved)).toBe(false);
    expect(groupDraftDirty(draft({ name: 'Salsas' }), saved)).toBe(true);
    expect(groupDraftDirty(draft({ options: [{ ...saved.options[0], is_active: false }] }), saved)).toBe(true);
    expect(groupDraftDirty(draft({ options: [] }), saved)).toBe(true);
  });

  it('cuenta un recargo inválido como cambio aunque el payload lo mande en 0', () => {
    const saved = draft({ options: [{ ...emptyOptionDraft(), name: 'Queso' }] });
    expect(groupDraftDirty(draft({ options: [{ ...saved.options[0], amount: 'abc' }] }), saved)).toBe(true);
  });

  it('resume una opción plegada', () => {
    expect(optionSummary({ ...emptyOptionDraft(), amount: '150', max_quantity: 3, is_default: true })).toBe(
      '+$150 · máx 3 · Predeterminada',
    );
    expect(optionSummary({ ...emptyOptionDraft(), amount: '1,50' })).toBe('+$1,50');
    expect(optionSummary(emptyOptionDraft())).toBe('Sin recargo');
  });
});

describe('mensajes de error', () => {
  it('traduce los códigos del CRUD de grupos', () => {
    expect(optionGroupErrorMessage(new ApiError(404, 'OPTION_GROUP_NOT_FOUND', 'x'))).toBe('El grupo ya no existe.');
    expect(optionGroupErrorMessage(new ApiError(409, 'OPTION_GROUP_IN_USE', 'x'))).toContain('asignado');
    expect(optionGroupErrorMessage(new ApiError(422, 'VARIANT_GROUP_ALREADY_ASSIGNED', 'x'))).toContain('un solo grupo de variantes');
    expect(optionGroupErrorMessage(new ApiError(403, null, 'x'))).toContain('permiso');
    expect(optionGroupErrorMessage(new Error('x'))).toBe('No se pudo guardar el grupo de opciones.');
  });

  it('señala la línea del 400 INVALID_OPTIONS', () => {
    const error = new ApiError(400, 'INVALID_OPTIONS', 'x', [], [], [
      { line_index: 2, reason: 'quantity_range', option_id: 'o1' },
    ]);

    expect(invalidOptionsMessage(error)).toBe('Línea 3: la cantidad de una opción está fuera de rango.');
    expect(invalidOptionsMessage(new ApiError(400, 'INVALID_OPTIONS', 'x'))).toBe('Revisá las opciones elegidas en la orden.');
    expect(invalidOptionsMessage(new ApiError(409, 'PRODUCTS_UNAVAILABLE', 'x'))).toBeNull();
  });
});

describe('orderRows', () => {
  it('indenta las opciones bajo su producto y nombra el grupo', () => {
    expect(
      orderRows([
        { line_number: 1, line_type: 'product', parent_line_number: null, group_name: null, product_name: 'Pizza', quantity: 2, line_total: '3000.00' },
        { line_number: 2, line_type: 'option', parent_line_number: 1, group_name: 'Tamaño', product_name: 'Grande', quantity: 2, line_total: '1000.00' },
      ]),
    ).toEqual([
      { line_number: 1, depth: 0, label: 'Pizza', quantity: 2, line_total: '3000.00' },
      { line_number: 2, depth: 1, label: 'Tamaño: Grande', quantity: 2, line_total: '1000.00' },
    ]);
  });

  it('un pedido viejo sin line_type se trata como producto y combo_child se indenta', () => {
    expect(
      orderRows([
        { line_number: 1, product_name: 'Pizza', quantity: 1, line_total: '1500.00' },
        { line_number: 2, line_type: 'combo_child', parent_line_number: 1, product_name: 'Empanada', quantity: 2, line_total: '800.00' },
      ]),
    ).toEqual([
      { line_number: 1, depth: 0, label: 'Pizza', quantity: 1, line_total: '1500.00' },
      { line_number: 2, depth: 1, label: 'Empanada', quantity: 2, line_total: '800.00' },
    ]);
  });

  it('indenta las opciones de un hijo de combo un nivel más (profundidad 2)', () => {
    expect(
      orderRows([
        { line_number: 1, line_type: 'product', parent_line_number: null, product_name: 'Combo', quantity: 1, line_total: '4500.00' },
        { line_number: 2, line_type: 'combo_child', parent_line_number: 1, product_name: 'Hamburguesa', quantity: 1, line_total: '0.00' },
        { line_number: 3, line_type: 'option', parent_line_number: 2, group_name: 'Aderezos', product_name: 'Cheddar', quantity: 1, line_total: '100.00' },
        { line_number: 4, line_type: 'option', parent_line_number: 1, group_name: 'Extras', product_name: 'Bacon', quantity: 1, line_total: '50.00' },
      ]),
    ).toEqual([
      { line_number: 1, depth: 0, label: 'Combo', quantity: 1, line_total: '4500.00' },
      { line_number: 2, depth: 1, label: 'Hamburguesa', quantity: 1, line_total: '0.00' },
      { line_number: 3, depth: 2, label: 'Aderezos: Cheddar', quantity: 1, line_total: '100.00' },
      // La opción propia del combo sigue en profundidad 1.
      { line_number: 4, depth: 1, label: 'Extras: Bacon', quantity: 1, line_total: '50.00' },
    ]);
  });
});

describe('unpickableRequiredGroups y requiredGroupsWarning', () => {
  it('solo marca grupos obligatorios sin opciones activas suficientes', () => {
    const ok = variant();
    const empty = variant({ group_id: 'gv2', name: 'Tamaño 2', options: [] });
    const optional = group({ group_id: 'g3', name: 'Extras', options: [] });

    expect(unpickableRequiredGroups([ok, empty, optional])).toEqual([empty]);
    expect(requiredGroupsWarning([ok, optional])).toBeNull();
  });

  it('avisa con los nombres de los grupos bloqueados', () => {
    const empty = variant({ group_id: 'gv2', name: 'Tamaño', options: [] });
    expect(requiredGroupsWarning([empty])).toBe(
      '«Tamaño» es obligatorio y no tiene opciones activas suficientes: el producto no se va a poder pedir.',
    );
    expect(
      requiredGroupsWarning([empty, variant({ group_id: 'gv3', name: 'Sabor', options: [] })]),
    ).toBe('«Tamaño», «Sabor» son obligatorios y no tienen opciones activas suficientes: el producto no se va a poder pedir.');
  });

  it('un grupo con menos activas que el mínimo también bloquea', () => {
    const twoRequired = group({ min_select: 2, options: group().options.slice(0, 1) });
    expect(unpickableRequiredGroups([twoRequired])).toEqual([twoRequired]);
  });
});

describe('keepValidConfigurations', () => {
  it('conserva lo válido y descarta configuraciones con opciones o grupos que ya no aplican', () => {
    const lines = [
      { productId: 'p1', options: [{ option_id: 'o1', quantity: 1 }] },
      { productId: 'p1', options: [{ option_id: 'zz', quantity: 1 }] },
      { productId: 'p2', options: [] },
      { productId: 'gone', options: [{ option_id: 'o1', quantity: 1 }] },
    ];

    expect(keepValidConfigurations(lines, [{ product_id: 'p1', option_groups: [group()] }, { product_id: 'p2' }])).toEqual([
      lines[0],
      lines[2],
      lines[3],
    ]);
  });
});
