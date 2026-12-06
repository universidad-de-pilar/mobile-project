import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateProductDto, UpdateProductDto } from 'src/products/api/dto/product.dto';

const UUID = '3f2b8c1e-5d4a-4b6e-8f7a-1c2d3e4f5a6b';
const base = { store_id: UUID, category_id: UUID, name: 'Agua', price: '10', sku: 'A1' };
const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);
const price = (extra: object = {}) => ({ amount: '1200.00', ...extra });

describe('PriceDto (prices de producto)', () => {
  it('debe aceptar un precio con fechas, con null y con slots', () => {
    expect(errorsOf(CreateProductDto, { ...base, prices: [
      price({ from: '2026-12-01', to: '2026-12-31' }),
      price({ from: null, to: null, slots: [{ days: 64, start: '18:00', end: '20:00' }] }),
      price(),
    ] })).toEqual([]);
  });

  it('debe rechazar fechas de calendario inexistentes o con formato distinto', () => {
    for (const value of ['2026-02-30', '2026-13-01', '2026-2-3', '30/02/2026', 'ayer']) {
      expect(errorsOf(CreateProductDto, { ...base, prices: [price({ from: value })] })).toEqual(['prices']);
      expect(errorsOf(CreateProductDto, { ...base, prices: [price({ to: value })] })).toEqual(['prices']);
    }
    expect(errorsOf(CreateProductDto, { ...base, prices: [price({ from: '2024-02-29' })] })).toEqual([]);
  });

  it('debe rechazar montos malformados y aceptar hasta 2 decimales', () => {
    for (const amount of ['', '-1', 'abc', '1.234', '12345678']) {
      expect(errorsOf(CreateProductDto, { ...base, prices: [price({ amount })] })).toEqual(['prices']);
    }
    expect(errorsOf(CreateProductDto, { ...base, prices: [price({ amount: '0.01' })] })).toEqual([]);
  });

  it('debe rechazar mas de 10 franjas por precio y mas de 20 precios', () => {
    const eleven = Array.from({ length: 11 }, () => ({ days: 1, start: '08:00', end: '09:00' }));
    expect(errorsOf(CreateProductDto, { ...base, prices: [price({ slots: eleven })] })).toEqual(['prices']);

    const twentyOne = Array.from({ length: 21 }, () => price());
    expect(errorsOf(CreateProductDto, { ...base, prices: twentyOne })).toEqual(['prices']);
  });

  it('debe rechazar una franja malformada dentro de un precio', () => {
    for (const slot of [
      { days: 0, start: '08:00', end: '12:00' },
      { days: 128, start: '08:00', end: '12:00' },
      { days: 1, start: '8:00', end: '12:00' },
      { days: 1, start: '08:00', end: '25:00' },
    ]) {
      expect(errorsOf(CreateProductDto, { ...base, prices: [price({ slots: [slot] })] })).toEqual(['prices']);
    }
  });

  it('en el alta prices ausente o null equivale a sin condicionados', () => {
    expect(errorsOf(CreateProductDto, base)).toEqual([]);
    expect(errorsOf(CreateProductDto, { ...base, prices: null })).toEqual([]);
    expect(errorsOf(CreateProductDto, { ...base, prices: [] })).toEqual([]);
  });

  it('en el PATCH prices null da 400, [] quita todos y ausente no cambia', () => {
    expect(errorsOf(UpdateProductDto, { prices: null })).toEqual(['prices']);
    expect(errorsOf(UpdateProductDto, { prices: [] })).toEqual([]);
    expect(errorsOf(UpdateProductDto, {})).toEqual([]);
    expect(errorsOf(UpdateProductDto, { prices: [price({ from: '2026-12-01' })] })).toEqual([]);
  });
});
