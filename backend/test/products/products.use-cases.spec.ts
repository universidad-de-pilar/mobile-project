import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListProductsQueryDto } from 'src/products/api/dto/product.dto';
import { CreateProductUseCase } from 'src/products/application/create-product.use-case';
import { DeleteProductUseCase } from 'src/products/application/delete-product.use-case';
import { GetProductUseCase } from 'src/products/application/get-product.use-case';
import { ListProductsUseCase } from 'src/products/application/list-products.use-case';
import { SetProductStoreAvailabilityUseCase } from 'src/products/application/set-product-store-availability.use-case';
import { UpdateProductUseCase } from 'src/products/application/update-product.use-case';
import { toProductResponse } from 'src/products/domain/product.entity';

const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

const expectCode = async (promise: Promise<unknown>, type: any, code?: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  if (code) expect(error.getResponse()).toMatchObject({ code });
};

const row = (extra: object = {}) => ({
  product_id: 'p1', category_id: 'c1', name: 'Agua', description: null,
  price: '1500.00', image_path: null, sku: 'AG-1', tags: [], slots: [], prices: [],
  created_at: new Date(), updated_at: new Date(), ...extra,
});

const tag = (code: string, extra: object = {}) => ({
  code, label_es: code, icon: null, color: 'accent', sort_order: 1, is_active: true, ...extra,
});

const TAGS = [
  tag('sin_tacc', { sort_order: 1 }), tag('vegano', { sort_order: 2 }), tag('vegetariano', { sort_order: 3 }),
  tag('picante', { sort_order: 4 }), tag('nuevo', { sort_order: 5 }), tag('mas_vendido', { sort_order: 6 }),
  tag('retirada', { sort_order: 7, is_active: false }),
];

describe('Products use cases', () => {
  const productRepository = {
    findAll: jest.fn(), findOne: jest.fn(), isCategoryOfTenant: jest.fn(), skuTaken: jest.fn(),
    create: jest.fn(), update: jest.fn(), delete: jest.fn(), listTags: jest.fn(), setSoldOut: jest.fn(),
    findOwnedOptionGroups: jest.fn(), findProductsByIds: jest.fn(), countCombosUsingProduct: jest.fn(),
  };
  const tenantRepository = { isStoreOfTenant: jest.fn(), allowedStoreIds: jest.fn() };
  const input = { category_id: 'c1', name: 'Agua', price: '1500.00', sku: 'AG-1' };

  beforeEach(() => {
    jest.clearAllMocks();
    tenantRepository.isStoreOfTenant.mockResolvedValue(true);
    tenantRepository.allowedStoreIds.mockResolvedValue(null);
    productRepository.isCategoryOfTenant.mockResolvedValue(true);
    productRepository.create.mockResolvedValue(row());
    productRepository.skuTaken.mockResolvedValue(false);
    productRepository.listTags.mockResolvedValue(TAGS);
    productRepository.findOne.mockResolvedValue(row());
    productRepository.findOwnedOptionGroups.mockResolvedValue([]);
    productRepository.findProductsByIds.mockResolvedValue([]);
    productRepository.countCombosUsingProduct.mockResolvedValue(0);
  });

  describe('toProductResponse', () => {
    it('debe devolver image_url null sin imagen y ocultar image_path', () => {
      const response: any = toProductResponse(row() as any);

      expect(response.image_url).toBeNull();
      expect(response).not.toHaveProperty('image_path');
    });

    it('debe armar image_url con el prefijo /media', () => {
      expect(toProductResponse(row({ image_path: 'c1/products/a.webp' }) as any).image_url).toBe('/media/c1/products/a.webp');
    });

    it('debe normalizar prices con from/to y slots presentes', () => {
      const response: any = toProductResponse(row({ prices: [
        { amount: '1200.00', from: '2026-12-01', to: undefined, slots: undefined },
      ] }) as any);

      expect(response.prices).toEqual([{ amount: '1200.00', from: '2026-12-01', to: null, slots: [] }]);
      expect(toProductResponse(row({ prices: undefined }) as any).prices).toEqual([]);
    });

    it('debe incluir sold_out solo cuando viene definido', () => {
      expect(toProductResponse(row({ sold_out: false }) as any).sold_out).toBe(false);
      expect(toProductResponse(row() as any)).not.toHaveProperty('sold_out');
    });
  });

  describe('ListProductsQueryDto', () => {
    const parse = (body: object) => plainToInstance(ListProductsQueryDto, body);

    it('debe aceptar store_id y category_id opcionales', () => {
      expect(parse({})).toEqual({});
      expect(parse({ store_id: '8b4c7d1e-5f2a-4c3b-9d6e-1a2b3c4d5e6f' }).store_id).toBe('8b4c7d1e-5f2a-4c3b-9d6e-1a2b3c4d5e6f');
    });

    it('debe rechazar un store_id que no es uuid', () => {
      expect(errorsOf(ListProductsQueryDto, { store_id: 's1' })).toEqual(['store_id']);
    });
  });

  describe('ListProductsUseCase', () => {
    const useCase = () => new ListProductsUseCase(productRepository as any, tenantRepository as any);

    it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
      tenantRepository.isStoreOfTenant.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', { store_id: 's1' }, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(productRepository.findAll).not.toHaveBeenCalled();
    });

    it('debe ocultar con STORE_NOT_FOUND un local no asignado al empleado', async () => {
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', { store_id: 's1' }, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(productRepository.findAll).not.toHaveBeenCalled();
    });

    it('debe ocultar con STORE_NOT_FOUND el listado sin store_id para el empleado', async () => {
      tenantRepository.allowedStoreIds.mockResolvedValue(['s1']);

      await expectCode(useCase().execute('t1', {}, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(productRepository.findAll).not.toHaveBeenCalled();
    });

    it('debe listar todos los productos del tenant para owner/root sin store_id', async () => {
      productRepository.findAll.mockResolvedValue([row({ image_path: 'x.webp' })]);

      const result: any = await useCase().execute('t1', { category_id: 'c1' }, 'u1');

      expect(tenantRepository.allowedStoreIds).toHaveBeenCalledWith('t1', 'u1');
      expect(productRepository.findAll).toHaveBeenCalledWith('t1', { category_id: 'c1' });
      expect(result[0].image_url).toBe('/media/x.webp');
      expect(result[0]).not.toHaveProperty('sold_out');
    });

    it('debe pasar el local al repositorio y exponer sold_out del menu', async () => {
      productRepository.findAll.mockResolvedValue([row({ sold_out: true })]);

      const result: any = await useCase().execute('t1', { store_id: 's1', category_id: 'c1' }, 'u1');

      expect(productRepository.findAll).toHaveBeenCalledWith('t1', { store_id: 's1', category_id: 'c1' });
      expect(result[0].sold_out).toBe(true);
    });
  });

  describe('GetProductUseCase', () => {
    const useCase = () => new GetProductUseCase(productRepository as any);

    it('debe fallar con PRODUCT_NOT_FOUND si no existe o es de otro tenant', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'p1'), NotFoundException, 'PRODUCT_NOT_FOUND');
      expect(productRepository.findOne).toHaveBeenCalledWith('t1', 'p1');
    });

    it('debe devolver el producto mapeado sin sold_out', async () => {
      productRepository.findOne.mockResolvedValue(row());

      const result: any = await useCase().execute('t1', 'p1');

      expect(result).toMatchObject({ product_id: 'p1', image_url: null });
      expect(result).not.toHaveProperty('sold_out');
    });
  });

  describe('CreateProductUseCase', () => {
    const useCase = () => new CreateProductUseCase(productRepository as any);

    it('debe fallar con CATEGORY_NOT_FOUND si la categoria es de otro tenant', async () => {
      productRepository.isCategoryOfTenant.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', input), NotFoundException, 'CATEGORY_NOT_FOUND');
      expect(productRepository.isCategoryOfTenant).toHaveBeenCalledWith('t1', 'c1');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it.each(['0', '0.00', '0.0', '-1'])('debe rechazar el precio %s con 400', async (price) => {
      await expectCode(useCase().execute('t1', { ...input, price }), BadRequestException);
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe aceptar el precio minimo 0.01', async () => {
      await useCase().execute('t1', { ...input, price: '0.01' });

      expect(productRepository.create).toHaveBeenCalled();
    });

    it('debe aplicar defaults: descripcion null, nombre recortado, sin etiquetas, sin franjas y sin precios', async () => {
      await useCase().execute('t1', { ...input, name: '  Agua  ', sku: ' AG-1 ' });

      expect(productRepository.create).toHaveBeenCalledWith('t1', {
        category_id: 'c1', name: 'Agua', description: null,
        price: '1500.00', sku: 'AG-1', product_type: 'simple', tag_codes: [], slots: [], prices: [], option_group_ids: [],
      });
      expect(productRepository.skuTaken).toHaveBeenCalledWith('t1', 'AG-1');
    });

    it('debe normalizar y guardar los precios condicionados', async () => {
      await useCase().execute('t1', { ...input, prices: [
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-15', slots: [] },
        { amount: '900.00', from: '2026-12-16', to: '2026-12-31', slots: [{ days: 64, start: '18:00', end: '20:00' }] },
        { amount: '800.00', to: '2026-11-30', slots: [{ days: 1, start: '08:00', end: '09:00' }] },
      ] as any });

      expect(productRepository.create).toHaveBeenCalledWith('t1', expect.objectContaining({
        prices: [
          { amount: '1200.00', from: '2026-12-01', to: '2026-12-15', slots: [] },
          { amount: '900.00', from: '2026-12-16', to: '2026-12-31', slots: [{ days: 64, start: '18:00', end: '20:00' }] },
          { amount: '800.00', from: null, to: '2026-11-30', slots: [{ days: 1, start: '08:00', end: '09:00' }] },
        ],
      }));
    });

    it.each(['0', '0.00', '-1'])('debe rechazar un precio condicionado con monto %s', async (amount) => {
      await expectCode(useCase().execute('t1', { ...input, prices: [{ amount, from: '2026-12-01', to: null }] }), BadRequestException);
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con INVALID_PRICE si un condicionado no tiene fechas ni franjas', async () => {
      const error: any = await useCase().execute('t1', { ...input, prices: [{ amount: '900.00', from: null, to: null, slots: [] }] }).catch((e) => e);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.getResponse()).toMatchObject({ code: 'INVALID_PRICE', details: { price_index: 0 } });
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con INVALID_PRICE si from es posterior a to', async () => {
      const error: any = await useCase().execute('t1', { ...input, prices: [{ amount: '900.00', from: '2026-12-31', to: '2026-12-01' }] }).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'INVALID_PRICE', details: { price_index: 0 } });
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con PRICE_OVERLAP indicando el par de precios', async () => {
      const error: any = await useCase().execute('t1', { ...input, prices: [
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { amount: '900.00', from: '2026-12-15' },
      ] }).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'PRICE_OVERLAP', details: { prices: [0, 1] } });
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe sumar el indice del precio a INVALID_SLOT de sus franjas', async () => {
      const error: any = await useCase().execute('t1', { ...input, prices: [
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { amount: '900.00', slots: [{ days: 1, start: '12:00', end: '08:00' }] },
      ] }).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'INVALID_SLOT', details: { price_index: 1 } });
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe validar y guardar las etiquetas enviadas', async () => {
      await useCase().execute('t1', { ...input, tags: [' sin_tacc ', 'vegano'] });

      expect(productRepository.listTags).toHaveBeenCalled();
      expect(productRepository.create).toHaveBeenCalledWith('t1', expect.objectContaining({ tag_codes: ['sin_tacc', 'vegano'] }));
    });

    it('debe fallar con TAG_NOT_FOUND si una etiqueta no existe', async () => {
      await expectCode(useCase().execute('t1', { ...input, tags: ['caro'] }), BadRequestException, 'TAG_NOT_FOUND');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con TAG_INACTIVE si se asigna una etiqueta inactiva en el alta', async () => {
      await expectCode(useCase().execute('t1', { ...input, tags: ['retirada'] }), BadRequestException, 'TAG_INACTIVE');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con TAG_DUPLICATED si una etiqueta se repite', async () => {
      await expectCode(useCase().execute('t1', { ...input, tags: ['vegano', 'vegano'] }), BadRequestException, 'TAG_DUPLICATED');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con TOO_MANY_TAGS con mas de 5 etiquetas', async () => {
      const six = TAGS.slice(0, 6).map((t) => t.code);

      await expectCode(useCase().execute('t1', { ...input, tags: six }), BadRequestException, 'TOO_MANY_TAGS');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con SKU_ALREADY_EXISTS (409) si el SKU ya existe en el tenant', async () => {
      productRepository.skuTaken.mockResolvedValue(true);

      await expectCode(useCase().execute('t1', input), ConflictException, 'SKU_ALREADY_EXISTS');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('el alta ya no aplica el tope de productos: el tope es por menu', async () => {
      await expect(useCase().execute('t1', input)).resolves.toMatchObject({ product_id: 'p1', image_url: null });

      expect(productRepository).not.toHaveProperty('countByStore');
      expect(productRepository.create).toHaveBeenCalled();
    });

    it('debe validar y guardar las franjas enviadas', async () => {
      const slots = [{ days: 31, start: '12:00', end: '15:00' }, { days: 31, start: '20:00', end: '24:00' }];

      await useCase().execute('t1', { ...input, slots });

      expect(productRepository.create).toHaveBeenCalledWith('t1', expect.objectContaining({ slots }));
    });

    it('debe aceptar 24:00 como fin de franja', async () => {
      const slots = [{ days: 64, start: '20:00', end: '24:00' }];

      await useCase().execute('t1', { ...input, slots });

      expect(productRepository.create).toHaveBeenCalledWith('t1', expect.objectContaining({ slots }));
    });

    it('debe fallar con INVALID_SLOT si el fin no es posterior al inicio', async () => {
      await expectCode(useCase().execute('t1', { ...input, slots: [{ days: 1, start: '12:00', end: '12:00' }] }), UnprocessableEntityException, 'INVALID_SLOT');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con INVALID_SLOT si la hora no tiene formato HH:MM', async () => {
      await expectCode(useCase().execute('t1', { ...input, slots: [{ days: 1, start: '8:00', end: '12:00' }] }), UnprocessableEntityException, 'INVALID_SLOT');
      await expectCode(useCase().execute('t1', { ...input, slots: [{ days: 1, start: '08:00', end: '25:00' }] }), UnprocessableEntityException, 'INVALID_SLOT');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con SLOT_OVERLAP indicando las franjas que chocan', async () => {
      const error: any = await useCase().execute('t1', { ...input, slots: [
        { days: 1, start: '08:00', end: '12:00' }, { days: 2, start: '08:00', end: '12:00' }, { days: 1, start: '11:00', end: '13:00' },
      ] }).catch((e) => e);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.getResponse()).toMatchObject({ code: 'SLOT_OVERLAP', details: { slots: [0, 2] } });
      expect(productRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('UpdateProductUseCase', () => {
    const useCase = () => new UpdateProductUseCase(productRepository as any);

    it('debe fallar con 400 si no se envia ningun campo', async () => {
      await expectCode(useCase().execute('t1', 'p1', {}), BadRequestException);
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe rechazar precio 0', async () => {
      await expectCode(useCase().execute('t1', 'p1', { price: '0.00' }), BadRequestException);
    });

    it('debe actualizar acotado al tenant, recortando el nombre y sin claves undefined', async () => {
      productRepository.update.mockResolvedValue(row({ name: 'Soda' }));

      const result: any = await useCase().execute('t1', 'p1', { name: ' Soda ', price: undefined });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { name: 'Soda' });
      expect(Object.keys(productRepository.update.mock.calls[0][2])).toEqual(['name']);
      expect(result.name).toBe('Soda');
      expect(result).not.toHaveProperty('is_available');
    });

    it('debe fallar con SKU_REQUIRED si el producto no tiene SKU y la peticion no lo envia', async () => {
      productRepository.findOne.mockResolvedValue(row({ sku: null }));

      await expectCode(useCase().execute('t1', 'p1', { name: 'Soda' }), BadRequestException, 'SKU_REQUIRED');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe aceptar el SKU enviado (recortado) en un producto sin SKU', async () => {
      productRepository.findOne.mockResolvedValue(row({ sku: null }));
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { sku: ' NEW-1 ' });

      expect(productRepository.skuTaken).toHaveBeenCalledWith('t1', 'NEW-1', 'p1');
      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { sku: 'NEW-1' });
    });

    it('debe fallar con SKU_ALREADY_EXISTS (409) si otro producto del tenant ya usa el SKU', async () => {
      productRepository.skuTaken.mockResolvedValue(true);

      await expectCode(useCase().execute('t1', 'p1', { sku: 'dup' }), ConflictException, 'SKU_ALREADY_EXISTS');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe permitir vaciar la descripcion con null', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { description: null });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { description: null });
    });

    it('debe reemplazar el conjunto de etiquetas cuando se envian', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { tags: [' sin_tacc ', 'vegano'] });

      expect(productRepository.listTags).toHaveBeenCalled();
      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { tag_codes: ['sin_tacc', 'vegano'] });
    });

    it('debe permitir un PATCH que solo envia etiquetas y vaciarlas con []', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { tags: [] });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { tag_codes: [] });
    });

    it('no debe tocar las etiquetas si no se envian', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { name: 'Soda' });

      expect(productRepository.listTags).not.toHaveBeenCalled();
      expect(Object.keys(productRepository.update.mock.calls[0][2])).toEqual(['name']);
    });

    it('debe reemplazar las franjas cuando se envian y quitarlas con []', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { slots: [{ days: 31, start: '12:00', end: '15:00' }] });
      await useCase().execute('t1', 'p1', { slots: [] });

      expect(productRepository.update).toHaveBeenNthCalledWith(1, 't1', 'p1', { slots: [{ days: 31, start: '12:00', end: '15:00' }] });
      expect(productRepository.update).toHaveBeenNthCalledWith(2, 't1', 'p1', { slots: [] });
    });

    it('no debe tocar las franjas si no se envian', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { name: 'Soda' });

      expect(Object.keys(productRepository.update.mock.calls[0][2])).toEqual(['name']);
    });

    it('debe reemplazar los precios cuando se envian y quitarlos con []', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { prices: [{ amount: '1200.00', from: '2026-12-01', to: '2026-12-31' }] });
      await useCase().execute('t1', 'p1', { prices: [] });

      expect(productRepository.update).toHaveBeenNthCalledWith(1, 't1', 'p1', {
        prices: [{ amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] }],
      });
      expect(productRepository.update).toHaveBeenNthCalledWith(2, 't1', 'p1', { prices: [] });
    });

    it('no debe tocar los precios si no se envian', async () => {
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { name: 'Soda' });

      expect(Object.keys(productRepository.update.mock.calls[0][2])).toEqual(['name']);
    });

    it('debe rechazar precios invalidos en el PATCH con sus codigos', async () => {
      await expectCode(
        useCase().execute('t1', 'p1', { prices: [{ amount: '900.00', from: '2026-12-31', to: '2026-12-01' }] }),
        UnprocessableEntityException, 'INVALID_PRICE',
      );
      await expectCode(
        useCase().execute('t1', 'p1', { prices: [{ amount: '900.00', from: '2026-12-01' }, { amount: '800.00', from: '2026-12-02' }] }),
        UnprocessableEntityException, 'PRICE_OVERLAP',
      );
      await expectCode(
        useCase().execute('t1', 'p1', { prices: [{ amount: '0' }] }),
        BadRequestException,
      );
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe rechazar franjas invalidas en el PATCH con INVALID_SLOT', async () => {
      await expectCode(useCase().execute('t1', 'p1', { slots: [{ days: 1, start: '12:00', end: '08:00' }] }), UnprocessableEntityException, 'INVALID_SLOT');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe rechazar franjas solapadas en el PATCH con SLOT_OVERLAP', async () => {
      await expectCode(
        useCase().execute('t1', 'p1', { slots: [{ days: 1, start: '08:00', end: '12:00' }, { days: 1, start: '11:00', end: '13:00' }] }),
        UnprocessableEntityException, 'SLOT_OVERLAP',
      );
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe conservar una etiqueta inactiva ya asignada al producto', async () => {
      productRepository.findOne.mockResolvedValue(row({ tags: ['retirada'] }));
      productRepository.update.mockResolvedValue(row());

      await useCase().execute('t1', 'p1', { tags: ['retirada', 'vegano'] });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { tag_codes: ['retirada', 'vegano'] });
    });

    it('debe rechazar una etiqueta inactiva que el producto no tenia', async () => {
      await expectCode(useCase().execute('t1', 'p1', { tags: ['retirada'] }), BadRequestException, 'TAG_INACTIVE');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe rechazar mas de 5 etiquetas', async () => {
      const six = TAGS.slice(0, 6).map((t) => t.code);

      await expectCode(useCase().execute('t1', 'p1', { tags: six }), BadRequestException, 'TOO_MANY_TAGS');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe fallar con PRODUCT_NOT_FOUND si no existe o es de otro tenant', async () => {
      productRepository.update.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'p1', { name: 'Soda' }), NotFoundException, 'PRODUCT_NOT_FOUND');
    });

    it('al cambiar de categoria debe validar que sea del tenant', async () => {
      productRepository.findOne.mockResolvedValue(row());
      productRepository.isCategoryOfTenant.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', 'p1', { category_id: 'c2' }), NotFoundException, 'CATEGORY_NOT_FOUND');
      expect(productRepository.isCategoryOfTenant).toHaveBeenCalledWith('t1', 'c2');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('al cambiar de categoria de un producto inexistente debe fallar con PRODUCT_NOT_FOUND', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'p1', { category_id: 'c2' }), NotFoundException, 'PRODUCT_NOT_FOUND');
    });

    it('debe cambiar de categoria si es del tenant', async () => {
      productRepository.findOne.mockResolvedValue(row());
      productRepository.update.mockResolvedValue(row({ category_id: 'c2' }));

      await useCase().execute('t1', 'p1', { category_id: 'c2' });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { category_id: 'c2' });
    });
  });

  describe('SetProductStoreAvailabilityUseCase', () => {
    const useCase = () => new SetProductStoreAvailabilityUseCase(productRepository as any, tenantRepository as any);

    it('debe marcar agotado on idempotente y devolver el estado', async () => {
      await expect(useCase().execute('t1', 'p1', 's1', true, 'u1')).resolves.toEqual({ product_id: 'p1', store_id: 's1', sold_out: true });

      expect(tenantRepository.isStoreOfTenant).toHaveBeenCalledWith('t1', 's1');
      expect(productRepository.setSoldOut).toHaveBeenCalledWith('t1', 'p1', 's1', true);
    });

    it('debe desmarcar agotado con DELETE', async () => {
      await useCase().execute('t1', 'p1', 's1', false, 'u1');

      expect(productRepository.setSoldOut).toHaveBeenCalledWith('t1', 'p1', 's1', false);
    });

    it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
      tenantRepository.isStoreOfTenant.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', 'p1', 's1', true, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(productRepository.setSoldOut).not.toHaveBeenCalled();
    });

    it('debe fallar con STORE_NOT_FOUND si el empleado no tiene asignado el local', async () => {
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', 'p1', 's1', true, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(productRepository.setSoldOut).not.toHaveBeenCalled();
    });

    it('debe fallar con PRODUCT_NOT_FOUND si el producto no es del tenant', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'p1', 's1', true, 'u1'), NotFoundException, 'PRODUCT_NOT_FOUND');
      expect(productRepository.setSoldOut).not.toHaveBeenCalled();
    });
  });

  describe('DeleteProductUseCase', () => {
    const useCase = () => new DeleteProductUseCase(productRepository as any, { remove: jest.fn() } as any);

    it('debe eliminar acotado al tenant y devolver el image_path', async () => {
      productRepository.delete.mockResolvedValue(row({ image_path: 'a/b.webp' }));

      await expect(useCase().execute('t1', 'p1')).resolves.toEqual({ image_path: 'a/b.webp' });
      expect(productRepository.delete).toHaveBeenCalledWith('t1', 'p1');
    });

    it('debe fallar con PRODUCT_NOT_FOUND si no existe o es de otro tenant', async () => {
      productRepository.delete.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'p1'), NotFoundException, 'PRODUCT_NOT_FOUND');
    });
  });

  describe('combos', () => {
    const child = (product_id: string, name: string, product_type = 'simple') => ({ product_id, name, product_type });
    const comboInput = (extra: object = {}) => ({
      product_type: 'combo' as const,
      combo: {
        slots: [
          { kind: 'fixed' as const, name: 'ignorado', min_select: 1, max_select: 1, items: [{ product_id: 'h1' }] },
          { kind: 'choice' as const, name: 'Bebida', min_select: 1, max_select: 1, items: [{ product_id: 'h2', price_delta: '300.00', is_default: true }] },
        ],
      },
      ...extra,
    });

    it('el alta de combo valida los hijos y guarda la estructura con el nombre fijo del hijo', async () => {
      productRepository.create.mockResolvedValue(row({ product_type: 'combo' }));
      productRepository.findProductsByIds.mockResolvedValue([child('h1', 'Hamburguesa'), child('h2', 'Gaseosa')]);

      await new CreateProductUseCase(productRepository as any).execute('t1', { ...input, ...comboInput() });

      expect(productRepository.findProductsByIds).toHaveBeenCalledWith('t1', null, ['h1', 'h2']);
      expect(productRepository.create).toHaveBeenCalledWith('t1', expect.objectContaining({
        product_type: 'combo',
        combo: {
          slots: [
            { name: 'Hamburguesa', kind: 'fixed', min_select: 1, max_select: 1, items: [{ product_id: 'h1', quantity: 1, price_delta: '0.00', is_default: false }] },
            { name: 'Bebida', kind: 'choice', min_select: 1, max_select: 1, items: [{ product_id: 'h2', quantity: 1, price_delta: '300.00', is_default: true }] },
          ],
        },
      }));
    });

    it('el alta falla con 422 si product_type es combo y no hay estructura', async () => {
      await expectCode(new CreateProductUseCase(productRepository as any).execute('t1', { ...input, product_type: 'combo' }), UnprocessableEntityException, 'INVALID_COMBO');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('el alta falla con 400 si es simple y trae estructura', async () => {
      await expectCode(new CreateProductUseCase(productRepository as any).execute('t1', {
        ...input, product_type: 'simple', combo: { slots: [{ kind: 'fixed', items: [{ product_id: 'h1' }] }] },
      }), BadRequestException);
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('el alta falla con 404 si un hijo no existe o es de otro tenant', async () => {
      productRepository.findProductsByIds.mockResolvedValue([child('h1', 'Hamburguesa')]);

      await expectCode(new CreateProductUseCase(productRepository as any).execute('t1', { ...input, ...comboInput() }), NotFoundException, 'PRODUCT_NOT_FOUND');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('cambiar a simple borra la estructura en el mismo PATCH', async () => {
      productRepository.findOne.mockResolvedValue(row({ product_type: 'combo', combo: { slots: [] } }));
      productRepository.update.mockResolvedValue(row({ product_type: 'simple' }));

      await new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', { product_type: 'simple' });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', { product_type: 'simple', combo: null });
    });

    it('quitar los slots sin pasar a simple falla con 422', async () => {
      productRepository.findOne.mockResolvedValue(row({ product_type: 'combo', combo: { slots: [] } }));

      await expectCode(new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', { combo: { slots: [] } }), UnprocessableEntityException, 'INVALID_COMBO');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('el PATCH reemplaza la estructura y valida los hijos', async () => {
      productRepository.findOne.mockResolvedValue(row({ product_type: 'combo' }));
      productRepository.update.mockResolvedValue(row({ product_type: 'combo' }));
      productRepository.findProductsByIds.mockResolvedValue([child('h2', 'Gaseosa')]);

      await new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', {
        combo: {
          slots: [{ kind: 'choice', name: 'Bebida', min_select: 1, max_select: 2, items: [{ product_id: 'h2', is_default: true }] }],
        },
      });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', {
        product_type: 'combo',
        combo: {
          slots: [{ name: 'Bebida', kind: 'choice', min_select: 1, max_select: 2, items: [{ product_id: 'h2', quantity: 1, price_delta: '0.00', is_default: true }] }],
        },
      });
    });

    it('el PATCH puede cambiar el hijo de un slot_item existente conservando su id', async () => {
      productRepository.findOne.mockResolvedValue(row({ product_type: 'combo' }));
      productRepository.update.mockResolvedValue(row({ product_type: 'combo' }));
      productRepository.findProductsByIds.mockResolvedValue([child('h-new', 'Gaseosa nueva')]);

      await new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', {
        combo: {
          slots: [{ kind: 'choice', name: 'Bebida', min_select: 1, max_select: 1, items: [
            { slot_item_id: 'si1', product_id: 'h-new', is_default: true },
          ] }],
        },
      });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', {
        product_type: 'combo',
        combo: {
          slots: [{ name: 'Bebida', kind: 'choice', min_select: 1, max_select: 1, items: [
            { slot_item_id: 'si1', product_id: 'h-new', quantity: 1, price_delta: '0.00', is_default: true },
          ] }],
        },
      });
    });

    it('combo vacio sobre un combo con estructura falla con 422 combo_without_slots', async () => {
      productRepository.findOne.mockResolvedValue(row({
        product_type: 'combo',
        combo: { slots: [{ slot_id: 's1', name: 'Bebida', kind: 'choice', min_select: 0, max_select: 1, sort_order: 0, items: [] }] },
      }));

      await expectCode(new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', { combo: { slots: [] } }), UnprocessableEntityException, 'INVALID_COMBO');
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('cambiar a combo un hijo en uso responde 409 PRODUCT_IN_COMBO_USE (F6-N1)', async () => {
      productRepository.findOne.mockResolvedValue(row({ product_type: 'simple', combo: null }));
      productRepository.countCombosUsingProduct.mockResolvedValue(2);

      await expectCode(
        new UpdateProductUseCase(productRepository as any).execute('t1', 'p1', { product_type: 'combo' }),
        ConflictException, 'PRODUCT_IN_COMBO_USE',
      );
      expect(productRepository.countCombosUsingProduct).toHaveBeenCalledWith('t1', 'p1');
      expect(productRepository.update).not.toHaveBeenCalled();
    });
  });
});
