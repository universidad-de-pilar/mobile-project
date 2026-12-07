import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ReplaceMenuItemsDto, ReplaceMenuStoresDto } from 'src/menus/api/dto/menu.dto';

const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

// UUIDs validos y distintos para armar listas de 200/201 sin repetir.
const uuids = (count: number) =>
  Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);

describe('DTOs de menus', () => {
  it('acepta hasta 200 product_ids validos (el tope es el DTO, 400)', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { product_ids: uuids(200) })).toEqual([]);
  });

  it('rechaza 201 product_ids', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { product_ids: uuids(201) })).toEqual(['product_ids']);
  });

  it('acepta la lista vacia y rechaza ids que no son uuid', () => {
    expect(errorsOf(ReplaceMenuItemsDto, { product_ids: [] })).toEqual([]);
    expect(errorsOf(ReplaceMenuItemsDto, { product_ids: ['p1'] })).toEqual(['product_ids']);
    expect(errorsOf(ReplaceMenuItemsDto, {})).toEqual(['product_ids']);
  });

  it('valida store_ids como arreglo de uuid', () => {
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: uuids(2) })).toEqual([]);
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: [] })).toEqual([]);
    expect(errorsOf(ReplaceMenuStoresDto, { store_ids: ['s1'] })).toEqual(['store_ids']);
    expect(errorsOf(ReplaceMenuStoresDto, {})).toEqual(['store_ids']);
  });
});
