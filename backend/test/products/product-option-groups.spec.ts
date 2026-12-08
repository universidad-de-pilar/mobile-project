import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CreateProductUseCase } from 'src/products/application/create-product.use-case';
import { UpdateProductUseCase } from 'src/products/application/update-product.use-case';

const row = (extra: object = {}) => ({
  product_id: 'p1',
  category_id: 'c1',
  name: 'Agua',
  description: null,
  price: '1500.00',
  image_path: null,
  sku: 'AG-1',
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  created_at: new Date(),
  updated_at: new Date(),
  ...extra,
});

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const input = {
  category_id: uuid(1),
  name: 'Agua',
  price: '1500.00',
  sku: 'AG-1',
};

const expectError = async (
  promise: Promise<unknown>,
  type: any,
  code?: string,
  details?: object,
) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  if (code) expect(error.getResponse()).toMatchObject({ code });
  if (details) expect(error.getResponse()).toMatchObject({ details });
};

describe('Product.option_groups', () => {
  const productRepository = {
    isCategoryOfTenant: jest.fn(),
    skuTaken: jest.fn(),
    listTags: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findOwnedOptionGroups: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    productRepository.isCategoryOfTenant.mockResolvedValue(true);
    productRepository.skuTaken.mockResolvedValue(false);
    productRepository.listTags.mockResolvedValue([]);
    productRepository.findOne.mockResolvedValue(row());
    productRepository.create.mockResolvedValue(row());
    productRepository.update.mockResolvedValue(row());
    productRepository.findOwnedOptionGroups.mockResolvedValue([]);
  });

  describe('CreateProductUseCase', () => {
    const useCase = () => new CreateProductUseCase(productRepository as any);

    it('debe asignar los grupos en el orden del arreglo (sort_order)', async () => {
      productRepository.findOwnedOptionGroups.mockResolvedValue([
        { group_id: uuid(2), kind: 'modifier' },
        { group_id: uuid(3), kind: 'variant' },
      ]);

      await useCase().execute('t1', {
        ...input,
        option_groups: [uuid(3), uuid(2)],
      });

      expect(productRepository.findOwnedOptionGroups).toHaveBeenCalledWith(
        't1',
        [uuid(3), uuid(2)],
      );
      expect(productRepository.create).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          option_group_ids: [uuid(3), uuid(2)],
        }),
      );
    });

    it('debe crear sin grupos y sin consultar existencias si no se envian', async () => {
      await useCase().execute('t1', input);

      expect(productRepository.findOwnedOptionGroups).not.toHaveBeenCalled();
      expect(productRepository.create).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ option_group_ids: [] }),
      );
    });

    it('debe fallar con 404 OPTION_GROUP_NOT_FOUND si un grupo no es del tenant', async () => {
      productRepository.findOwnedOptionGroups.mockResolvedValue([]);

      await expectError(
        useCase().execute('t1', { ...input, option_groups: [uuid(2)] }),
        NotFoundException,
        'OPTION_GROUP_NOT_FOUND',
      );
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe fallar con 422 VARIANT_GROUP_ALREADY_ASSIGNED con dos grupos variante', async () => {
      productRepository.findOwnedOptionGroups.mockResolvedValue([
        { group_id: uuid(2), kind: 'variant' },
        { group_id: uuid(3), kind: 'variant' },
      ]);

      await expectError(
        useCase().execute('t1', {
          ...input,
          option_groups: [uuid(2), uuid(3)],
        }),
        UnprocessableEntityException,
        'VARIANT_GROUP_ALREADY_ASSIGNED',
      );
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('debe aceptar exactamente 10 grupos', async () => {
      const ten = Array.from({ length: 10 }, (_, i) => uuid(i + 2));
      productRepository.findOwnedOptionGroups.mockResolvedValue(
        ten.map((group_id) => ({ group_id, kind: 'modifier' })),
      );

      await useCase().execute('t1', { ...input, option_groups: ten });

      expect(productRepository.create).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ option_group_ids: ten }),
      );
    });

    it('debe fallar con 400 con mas de 10 grupos o un grupo repetido', async () => {
      const eleven = Array.from({ length: 11 }, (_, i) => uuid(i + 2));
      await expectError(
        useCase().execute('t1', { ...input, option_groups: eleven }),
        BadRequestException,
      );
      await expectError(
        useCase().execute('t1', {
          ...input,
          option_groups: [uuid(2), uuid(2)],
        }),
        BadRequestException,
      );
      expect(productRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('UpdateProductUseCase', () => {
    const useCase = () => new UpdateProductUseCase(productRepository as any);

    it('debe reemplazar el conjunto cuando viaja option_groups', async () => {
      productRepository.findOwnedOptionGroups.mockResolvedValue([
        { group_id: uuid(2), kind: 'modifier' },
      ]);

      await useCase().execute('t1', 'p1', { option_groups: [uuid(2)] });

      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', {
        option_group_ids: [uuid(2)],
      });
    });

    it('debe quitar todos los grupos con []', async () => {
      await useCase().execute('t1', 'p1', { option_groups: [] });

      expect(productRepository.findOwnedOptionGroups).not.toHaveBeenCalled();
      expect(productRepository.update).toHaveBeenCalledWith('t1', 'p1', {
        option_group_ids: [],
      });
    });

    it('no debe tocar los grupos si option_groups no viaja', async () => {
      await useCase().execute('t1', 'p1', { name: 'Soda' });

      expect(productRepository.findOwnedOptionGroups).not.toHaveBeenCalled();
      expect(Object.keys(productRepository.update.mock.calls[0][2])).toEqual([
        'name',
      ]);
    });

    it('debe aceptar un PATCH que solo cambia grupos', async () => {
      await useCase().execute('t1', 'p1', { option_groups: [] });

      expect(productRepository.update).toHaveBeenCalled();
    });

    it('debe validar la asignacion en el PATCH', async () => {
      await expectError(
        useCase().execute('t1', 'p1', { option_groups: [uuid(2), uuid(2)] }),
        BadRequestException,
      );

      productRepository.findOwnedOptionGroups.mockResolvedValue([
        { group_id: uuid(2), kind: 'variant' },
        { group_id: uuid(3), kind: 'variant' },
      ]);
      await expectError(
        useCase().execute('t1', 'p1', { option_groups: [uuid(2), uuid(3)] }),
        UnprocessableEntityException,
        'VARIANT_GROUP_ALREADY_ASSIGNED',
      );
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('debe fallar con 404 si el producto no existe antes de validar los grupos', async () => {
      productRepository.findOne.mockResolvedValue(null);

      await expectError(
        useCase().execute('t1', 'p1', { option_groups: [uuid(2)] }),
        NotFoundException,
        'PRODUCT_NOT_FOUND',
      );
    });
  });
});
