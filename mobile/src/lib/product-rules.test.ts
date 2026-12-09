import { ApiError } from './api';
import type { Product } from './admin-api';
import {
  categoryErrorMessage,
  checkImage,
  filterAdminProducts,
  parsePrice,
  priceToInput,
  productErrorMessage,
  uploadErrorMessage,
  validateProduct,
  validateTags,
} from './product-rules';

describe('parsePrice', () => {
  it.each([
    ['8500', '8500.00'],
    ['8.500', '8500.00'],
    ['8500,50', '8500.50'],
    ['8.500,5', '8500.50'],
    [' 1.234.567,89 ', '1234567.89'],
    ['15.5', '15.50'],
    ['0,5', '0.50'],
  ])('accepts %s', (input, expected) => expect(parsePrice(input)).toBe(expected));

  it.each(['', '  ', '-5', '0', '0,00', 'abc', '8,500,5', '8,505', '1..5', '10000000', '$8500'])(
    'rejects %j',
    (input) => expect(parsePrice(input)).toBeNull(),
  );
});

describe('priceToInput', () => {
  it('turns the API string into the field text', () => {
    expect(priceToInput('1500.00')).toBe('1500,00');
  });
});

describe('validateProduct', () => {
  const ok = { name: ' Agua ', description: '', price: '1500', categoryId: 'c1', sku: 'AG-1' };

  it('accepts a valid product', () => expect(validateProduct(ok)).toEqual({}));

  it('requires name, category and a positive price', () => {
    const errors = validateProduct({ name: ' ', description: '', price: '0', categoryId: '', sku: ' ' });
    expect(errors.name).toBe('Ingresá el nombre.');
    expect(errors.categoryId).toBe('Elegí una categoría.');
    expect(errors.price).toBe('El precio debe ser mayor que 0.');
    expect(errors.sku).toBe('Ingresá el SKU.');
  });

  it('limits sku to 64 characters', () => {
    expect(validateProduct({ ...ok, sku: 'a'.repeat(65) }).sku).toBe('El SKU admite hasta 64 caracteres.');
    expect(validateProduct({ ...ok, sku: 'a'.repeat(64) }).sku).toBeUndefined();
  });

  it('limits name to 80 and description to 500 characters', () => {
    expect(validateProduct({ ...ok, name: 'a'.repeat(81) }).name).toBe('El nombre admite hasta 80 caracteres.');
    expect(validateProduct({ ...ok, name: 'a'.repeat(80) }).name).toBeUndefined();
    expect(validateProduct({ ...ok, description: 'a'.repeat(501) }).description).toBe(
      'La descripción admite hasta 500 caracteres.',
    );
  });
});

describe('validateTags', () => {
  it('accepts up to five tags', () => {
    expect(validateTags([])).toBeNull();
    expect(validateTags(['a', 'b', 'c', 'd', 'e'])).toBeNull();
  });

  it('rejects more than five with the same message as the server error', () => {
    expect(validateTags(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('Podés asignar hasta 5 etiquetas.');
  });
});

describe('checkImage', () => {
  const MB = 1024 * 1024;
  it('accepts JPG and PNG up to exactly 5 MB', () => {
    expect(checkImage({ mimeType: 'image/jpeg', fileSize: 5 * MB })).toBeNull();
    expect(checkImage({ mimeType: 'image/png', fileSize: 1 })).toBeNull();
  });
  it('rejects bigger files and other types', () => {
    expect(checkImage({ mimeType: 'image/png', fileSize: 5 * MB + 1 })).toBe('La imagen supera el límite de 5 MB.');
    expect(checkImage({ mimeType: 'image/webp', fileSize: 1 })).toBe('Elegí una imagen JPG o PNG.');
    expect(checkImage({ mimeType: null, fileSize: 1 })).toBe('Elegí una imagen JPG o PNG.');
  });
  it('lets an unknown size through for the server to judge', () => {
    expect(checkImage({ mimeType: 'image/png', fileSize: undefined })).toBeNull();
  });
});

describe('server error messages', () => {
  it('maps upload codes', () => {
    expect(uploadErrorMessage(new ApiError(413, 'MEDIA_TOO_LARGE', 'x'))).toBe('La imagen supera el límite de 5 MB.');
    expect(uploadErrorMessage(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'x'))).toBe('Elegí una imagen JPG o PNG.');
    expect(uploadErrorMessage(new ApiError(422, 'MEDIA_UNREADABLE', 'x'))).toBe('No se pudo leer la imagen. Probá con otra.');
    expect(uploadErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(uploadErrorMessage(new Error('x'))).toBe('No se pudo subir la imagen.');
  });
  it('maps product codes', () => {
    expect(productErrorMessage(new ApiError(404, 'PRODUCT_NOT_FOUND', 'x'))).toBe('El producto ya no existe.');
    expect(productErrorMessage(new ApiError(404, 'STORE_NOT_FOUND', 'x'))).toBe('No encontramos el local. Volvé a elegir el local.');
    expect(productErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para esta acción.');
    expect(productErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(productErrorMessage(new ApiError(409, 'SKU_ALREADY_EXISTS', 'x'))).toBe('Ya existe un producto con ese SKU.');
    expect(productErrorMessage(new ApiError(400, 'SKU_REQUIRED', 'x'))).toBe('Ingresá el SKU para guardar este producto.');
    expect(productErrorMessage(new ApiError(400, 'TAG_NOT_FOUND', 'x'))).toBe('Una de las etiquetas ya no está disponible.');
    expect(productErrorMessage(new ApiError(400, 'TAG_INACTIVE', 'x'))).toBe('Una de las etiquetas ya no se puede asignar.');
    expect(productErrorMessage(new ApiError(400, 'TAG_DUPLICATED', 'x'))).toBe('Hay una etiqueta repetida.');
    expect(productErrorMessage(new ApiError(400, 'TOO_MANY_TAGS', 'x'))).toBe('Podés asignar hasta 5 etiquetas.');
    expect(productErrorMessage(new ApiError(422, 'INVALID_SLOT', 'x'))).toBe('El fin de cada horario debe ser posterior al inicio.');
    expect(productErrorMessage(new ApiError(422, 'SLOT_OVERLAP', 'x'))).toBe('Dos horarios se superponen.');
    expect(productErrorMessage(new ApiError(422, 'INVALID_PRICE', 'x'))).toBe(
      'Cada precio condicionado necesita fechas u horarios, con la fecha de inicio anterior a la de fin.',
    );
    expect(productErrorMessage(new ApiError(422, 'PRICE_OVERLAP', 'x'))).toBe('Dos precios condicionados se superponen.');
    expect(productErrorMessage(new Error('x'))).toBe('No se pudo guardar el producto.');
  });
  it('delega los errores de grupos de opciones en option-rules (sin duplicar textos)', () => {
    expect(productErrorMessage(new ApiError(404, 'OPTION_GROUP_NOT_FOUND', 'x'))).toBe('El grupo ya no existe.');
    expect(productErrorMessage(new ApiError(422, 'VARIANT_GROUP_ALREADY_ASSIGNED', 'x'))).toBe(
      'Un producto admite un solo grupo de variantes: revisá los grupos asignados.',
    );
    expect(productErrorMessage(new ApiError(422, 'INVALID_OPTION_GROUP', 'x'))).toContain('Revisá las reglas del grupo');
  });
  it('explica los errores de combos (F6)', () => {
    expect(productErrorMessage(new ApiError(409, 'PRODUCT_IN_COMBO_USE', 'x'))).toBe(
      'El producto es parte de uno o más combos: quitalo de esos combos antes de borrarlo o convertirlo en combo.',
    );
    expect(productErrorMessage(new ApiError(422, 'INVALID_COMBO', 'x'))).toBe('Revisá la estructura del combo.');
    expect(
      productErrorMessage(
        new ApiError(422, 'INVALID_COMBO', 'x', [], [], [{ reason: 'child_is_combo', slot_index: 1 }]),
      ),
    ).toBe('Revisá el combo. Slot 2: un hijo no puede ser a su vez un combo.');
    expect(
      productErrorMessage(new ApiError(422, 'INVALID_COMBO', 'x', [], [], [{ reason: 'combo_without_slots' }])),
    ).toBe('Revisá el combo: el combo necesita al menos un hijo.');
    expect(
      productErrorMessage(new ApiError(422, 'INVALID_COMBO', 'x', [], [], [{ reason: 'una_razon_nueva', slot_index: 0 }])),
    ).toBe('Revisá el combo. Slot 1: hay una regla que no se cumple.');
  });
  it('maps category codes', () => {
    expect(categoryErrorMessage(new ApiError(409, 'CATEGORY_NAME_TAKEN', 'x'))).toBe('Ya existe una categoría con ese nombre.');
    expect(categoryErrorMessage(new ApiError(422, 'INVALID_SLOT', 'x'))).toBe('El fin de cada horario debe ser posterior al inicio.');
    expect(categoryErrorMessage(new ApiError(422, 'SLOT_OVERLAP', 'x'))).toBe('Dos horarios se superponen.');
    expect(categoryErrorMessage(new Error('x'))).toBe('No se pudo guardar la categoría.');
  });
});

describe('filterAdminProducts', () => {
  const make = (id: string, over: Partial<Product & { in_menu?: boolean }> = {}): Product & { in_menu?: boolean } => ({
    product_id: id, category_id: 'c1', name: id, description: null, price: '1.00',
    image_url: null, sku: null, product_type: 'simple', tags: [], slots: [], prices: [], option_groups: [], combo: null, ...over,
  });
  const list = [
    make('Café', { sku: 'CAF-01' }),
    make('Medialuna', { category_id: 'c2', sku: 'MED-02', sold_out: true }),
    make('Tostado', { category_id: 'c2' }),
  ];
  const all: { categoryId: string | null; query: string; onlyAvailable: boolean } = { categoryId: null, query: '', onlyAvailable: false };
  const names = (o: Partial<typeof all>) => filterAdminProducts(list, { ...all, ...o }).map((p) => p.name);

  it('returns everything with no filters or a blank query', () => {
    expect(names({})).toHaveLength(3);
    expect(names({ query: '   ' })).toHaveLength(3);
  });
  it('filters by category', () => expect(names({ categoryId: 'c2' })).toEqual(['Medialuna', 'Tostado']));
  it('matches name, ignoring case and accents', () => {
    expect(names({ query: 'CAFE' })).toEqual(['Café']);
    expect(names({ query: ' médialuna ' })).toEqual(['Medialuna']);
  });
  it('matches SKU and tolerates null SKU', () => {
    expect(names({ query: 'med-02' })).toEqual(['Medialuna']);
    expect(names({ query: 'zzz' })).toEqual([]);
  });
  // "Solo disponibles" en el local: ni agotado ni fuera del menú.
  it('filters only available in this store', () => {
    expect(names({ onlyAvailable: true })).toEqual(['Café', 'Tostado']);
    const outside = [...list, make('Vino', { in_menu: false })];
    expect(filterAdminProducts(outside, { ...all, onlyAvailable: true }).map((p) => p.name)).toEqual(['Café', 'Tostado']);
  });
  it('combines filters', () => {
    expect(names({ categoryId: 'c2', onlyAvailable: true, query: 'tost' })).toEqual(['Tostado']);
    expect(names({ categoryId: 'c1', query: 'tost' })).toEqual([]);
  });
});
