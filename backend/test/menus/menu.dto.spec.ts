import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ReplaceMenuItemsDto, ReplaceMenuStoresDto } from 'src/menus/api/dto/menu.dto';

const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

// UUIDs validos y distintos para armar listas de 200/201 sin repetir.
const uuids = (count: number) =>
  Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);

const group = (extra: object = {}) => ({ category_id: uuids(1)[0], product_ids: [uuids(2)[1]], ...extra });

describe('DTOs de menus', () => {
  it('acepta la forma nueva con display_name opcional, null o vacio', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group()] })).toEqual([]);
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ display_name: 'Bebidas sin alcohol' })] })).toEqual([]);
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ display_name: null })] })).toEqual([]);
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [] })).toEqual([]);
  });

  it('rechaza la forma vieja { product_ids } sin categories', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { product_ids: [uuids(1)[0]] })).toEqual(['categories']);
    expect(errorsOf(ReplaceMenuItemsDto, {})).toEqual(['categories']);
  });

  it('valida category_id y product_ids como uuid', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ category_id: 'c1' })] })).toEqual(['categories']);
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ product_ids: ['p1'] })] })).toEqual(['categories']);
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ product_ids: 'p1' })] })).toEqual(['categories']);
  });

  it('rechaza un display_name de mas de 80 caracteres', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ display_name: 'x'.repeat(81) })] })).toEqual(['categories']);
  });

  it('no aplica el tope de 200 en el DTO: lo valida el caso de uso (N2)', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { categories: [group({ product_ids: uuids(201) })] })).toEqual([]);
  });

  it('valida store_ids como arreglo de uuid', () => {
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: uuids(2) })).toEqual([]);
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: [] })).toEqual([]);
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: ['s1'] })).toEqual(['store_ids']);
    expect(errorsOf(ReplaceMenuStoresDto, {})).toEqual(['store_ids']);
  });
});
