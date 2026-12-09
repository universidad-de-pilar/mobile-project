import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateProductDto, UpdateProductDto } from 'src/products/api/dto/product.dto';
import { UpdateCategoryDto } from 'src/categories/api/dto/category.dto';

const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

describe('DTOs de PATCH con null explícito', () => {
  it('rechaza null en columnas NOT NULL de producto', () => {
    expect(errorsOf(UpdateProductDto, { category_id: null, price: null, name: null })).toEqual(
      expect.arrayContaining(['category_id', 'price', 'name']),
    );
  });

  it('permite null en description', () => {
    expect(errorsOf(UpdateProductDto, { description: null })).toEqual([]);
  });

  it('rechaza null en sort_order de categoría y acepta un entero', () => {
    expect(errorsOf(UpdateCategoryDto, { sort_order: null })).toEqual(['sort_order']);
    expect(errorsOf(UpdateCategoryDto, { sort_order: 2 })).toEqual([]);
  });

  it('rechaza null y formas inválidas en slots de producto y de categoría', () => {
    for (const cls of [UpdateProductDto, UpdateCategoryDto]) {
      expect(errorsOf(cls, { slots: null })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: [{ days: 0, start: '08:00', end: '12:00' }] })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: [{ days: 128, start: '08:00', end: '12:00' }] })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: [{ days: 1, start: '8:00', end: '12:00' }] })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: [{ days: 1, start: '08:00', end: '25:00' }] })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: Array.from({ length: 51 }, () => ({ days: 1, start: '08:00', end: '09:00' })) })).toEqual(['slots']);
      expect(errorsOf(cls, { slots: [] })).toEqual([]);
      expect(errorsOf(cls, { slots: [{ days: 1, start: '20:00', end: '24:00' }] })).toEqual([]);
    }
  });

  it('acepta slots opcional (incluido null) al crear un producto', () => {
    const base = { category_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b', name: 'Agua', price: '10', sku: 'A1' };
    expect(errorsOf(CreateProductDto, { ...base, slots: null })).toEqual([]);
    expect(errorsOf(CreateProductDto, { ...base, slots: [{ days: 127, start: '08:00', end: '24:00' }] })).toEqual([]);
  });

  it('rechaza null y SKU vacio o largo en el PATCH de producto', () => {
    expect(errorsOf(UpdateProductDto, { sku: null })).toEqual(['sku']);
    expect(errorsOf(UpdateProductDto, { sku: '   ' })).toEqual(['sku']);
    expect(errorsOf(UpdateProductDto, { sku: 'x'.repeat(65) })).toEqual(['sku']);
  });

  it('rechaza null y valores que no son arreglos de strings en tags', () => {
    expect(errorsOf(UpdateProductDto, { tags: null })).toEqual(['tags']);
    expect(errorsOf(UpdateProductDto, { tags: 'sin_tacc' })).toEqual(['tags']);
    expect(errorsOf(UpdateProductDto, { tags: [1] })).toEqual(['tags']);
  });

  it('acepta tags opcional y un arreglo de strings (incluso vacío) en el PATCH', () => {
    expect(errorsOf(UpdateProductDto, { tags: ['sin_tacc', 'vegano'] })).toEqual([]);
    expect(errorsOf(UpdateProductDto, { tags: [] })).toEqual([]);
    expect(errorsOf(UpdateProductDto, {})).toEqual([]);
  });

  it('exige sku al crear un producto y acepta tags opcional', () => {
    const base = { category_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b', name: 'Agua', price: '10' };
    expect(errorsOf(CreateProductDto, base)).toEqual(['sku']);
    expect(errorsOf(CreateProductDto, { ...base, sku: ' A1 ', tags: ['vegano'] })).toEqual([]);
    // En el alta null equivale a ausente (el caso de uso aplica []); solo el PATCH lo rechaza.
    expect(errorsOf(CreateProductDto, { ...base, sku: 'A1', tags: null })).toEqual([]);
  });

  it('ya no expone gluten_free en los DTO de producto', () => {
    expect(Object.keys(new CreateProductDto())).not.toContain('gluten_free');
    expect(Object.keys(new UpdateProductDto())).not.toContain('gluten_free');
  });

  it('rechaza null en option_groups del PATCH y acepta arreglos de uuids de hasta 10', () => {
    const id = '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b';
    const many = Array.from({ length: 11 }, (_, i) => `3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a${String(i).padStart(2, '0')}`);

    expect(errorsOf(UpdateProductDto, { option_groups: null })).toEqual(['option_groups']);
    expect(errorsOf(UpdateProductDto, { option_groups: 'x' })).toEqual(['option_groups']);
    expect(errorsOf(UpdateProductDto, { option_groups: ['no-uuid'] })).toEqual(['option_groups']);
    expect(errorsOf(UpdateProductDto, { option_groups: many })).toEqual(['option_groups']);
    expect(errorsOf(UpdateProductDto, { option_groups: [] })).toEqual([]);
    expect(errorsOf(UpdateProductDto, { option_groups: [id] })).toEqual([]);
    expect(errorsOf(UpdateProductDto, { option_groups: many.slice(0, 10) })).toEqual([]);
  });

  it('en el alta option_groups null equivale a ausente', () => {
    const base = { category_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b', name: 'Agua', price: '10', sku: 'A1' };

    expect(errorsOf(CreateProductDto, { ...base, option_groups: null })).toEqual([]);
    expect(errorsOf(CreateProductDto, { ...base, option_groups: ['no-uuid'] })).toEqual(['option_groups']);
  });

  it('rechaza null y tipos invalidos en product_type y combo del PATCH', () => {
    expect(errorsOf(UpdateProductDto, { product_type: null })).toEqual(['product_type']);
    expect(errorsOf(UpdateProductDto, { product_type: 'menu' })).toEqual(['product_type']);
    expect(errorsOf(UpdateProductDto, { product_type: 'combo' })).toEqual([]);
    expect(errorsOf(UpdateProductDto, { combo: null })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: 'x' })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: { slots: [] } })).toEqual([]);
  });

  it('valida la forma anidada de la estructura del combo', () => {
    const slot = (extra: object = {}) => ({
      kind: 'fixed', name: 'Hamburguesa',
      items: [{ product_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b' }], ...extra,
    });

    expect(errorsOf(UpdateProductDto, { combo: { slots: [slot()] } })).toEqual([]);
    expect(errorsOf(UpdateProductDto, { combo: { slots: [slot({ kind: 'otro' })] } })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: { slots: [slot({ items: [{ product_id: 'no-uuid' }] })] } })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: { slots: [slot({ items: [{ product_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b', quantity: 11 }] })] } })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: { slots: [slot({ items: [{ product_id: '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b', price_delta: 'x' }] })] } })).toEqual(['combo']);
    expect(errorsOf(UpdateProductDto, { combo: { slots: Array.from({ length: 9 }, () => slot()) } })).toEqual(['combo']);
  });
});
