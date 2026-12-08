import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { OptionGroupBodyDto } from 'src/option-groups/api/dto/option-group.dto';
import { CreateOptionGroupUseCase } from 'src/option-groups/application/create-option-group.use-case';
import { DeleteOptionGroupUseCase } from 'src/option-groups/application/delete-option-group.use-case';
import { GetOptionGroupUseCase } from 'src/option-groups/application/get-option-group.use-case';
import { ListOptionGroupsUseCase } from 'src/option-groups/application/list-option-groups.use-case';
import { UpdateOptionGroupUseCase } from 'src/option-groups/application/update-option-group.use-case';
import { optionGroupInUse } from 'src/option-groups/domain/option-group.errors';

const errorsOf = (cls: any, body: object) =>
  validateSync(plainToInstance(cls, body)).map((e) => e.property);

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const option = (extra: object = {}) => ({
  option_id: 'o1',
  name: 'Grande',
  price_delta: '500.00',
  is_default: true,
  max_quantity: 1,
  is_active: true,
  sort_order: 0,
  ...extra,
});

const group = (extra: object = {}) => ({
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [option()],
  created_at: new Date(),
  updated_at: new Date(),
  ...extra,
});

const body = (extra: object = {}): any => ({
  name: ' Tamaño ',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [{ name: ' Grande ', price_delta: '500' }],
  ...extra,
});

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

describe('Option groups use cases', () => {
  const repository = {
    list: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    repository.list.mockResolvedValue([group()]);
    repository.findOne.mockResolvedValue(group());
    repository.create.mockResolvedValue(group());
    repository.update.mockResolvedValue(group());
    repository.delete.mockResolvedValue(true);
  });

  describe('CreateOptionGroupUseCase', () => {
    const useCase = () => new CreateOptionGroupUseCase(repository);

    it('debe normalizar nombre, opciones y defaults y delegar el alta', async () => {
      await useCase().execute(
        't1',
        body({
          options: [
            { name: ' Grande ', price_delta: '500' },
            { name: 'Mediana' },
          ],
        }),
      );

      expect(repository.create).toHaveBeenCalledWith('t1', {
        name: 'Tamaño',
        kind: 'variant',
        selection_type: 'single',
        min_select: 1,
        max_select: 1,
        options: [
          {
            name: 'Grande',
            price_delta: '500',
            is_default: false,
            max_quantity: 1,
            is_active: true,
          },
          {
            name: 'Mediana',
            price_delta: '0.00',
            is_default: false,
            max_quantity: 1,
            is_active: true,
          },
        ],
      });
    });

    it('debe aceptar options ausente como []', async () => {
      await useCase().execute('t1', body({ options: undefined }));

      expect(repository.create).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ options: [] }),
      );
    });

    it('debe ignorar option_id en el alta (siempre crea opciones nuevas, F5-N6)', async () => {
      await useCase().execute(
        't1',
        body({
          options: [{ option_id: uuid(1), name: 'Grande', price_delta: '500' }],
        }),
      );

      expect(repository.create).toHaveBeenCalledWith('t1', {
        name: 'Tamaño',
        kind: 'variant',
        selection_type: 'single',
        min_select: 1,
        max_select: 1,
        options: [
          {
            name: 'Grande',
            price_delta: '500',
            is_default: false,
            max_quantity: 1,
            is_active: true,
          },
        ],
      });
    });

    it.each([
      [
        {
          min_select: 2,
          max_select: 1,
          kind: 'modifier',
          selection_type: 'multiple',
        },
        'min_select_gt_max_select',
      ],
      [
        {
          min_select: 0,
          max_select: 2,
          kind: 'modifier',
          selection_type: 'single',
        },
        'single_max_select',
      ],
      [
        {
          min_select: 1,
          max_select: 1,
          kind: 'variant',
          selection_type: 'multiple',
        },
        'variant_rules',
      ],
    ])('debe fallar con 422 INVALID_OPTION_GROUP (%j)', async (extra, rule) => {
      await expectError(
        useCase().execute('t1', body(extra)),
        UnprocessableEntityException,
        'INVALID_OPTION_GROUP',
        { rule },
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('debe aceptar el nombre de 80 caracteres y min/max en el tope de 20', async () => {
      const longName = 'x'.repeat(80);

      await useCase().execute(
        't1',
        body({
          name: longName,
          kind: 'modifier',
          selection_type: 'multiple',
          min_select: 20,
          max_select: 20,
          options: [],
        }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          name: longName,
          min_select: 20,
          max_select: 20,
        }),
      );
    });

    it('debe fallar con 422 si hay mas de una opcion por defecto', async () => {
      await expectError(
        useCase().execute(
          't1',
          body({
            kind: 'modifier',
            options: [
              { name: 'A', is_default: true },
              { name: 'B', is_default: true },
            ],
          }),
        ),
        UnprocessableEntityException,
        'INVALID_OPTION_GROUP',
        { rule: 'multiple_defaults' },
      );
    });

    it.each([
      [{ name: '   ' }],
      [{ kind: 'otro' }],
      [{ selection_type: 'otra' }],
      [{ min_select: -1 }],
      [{ max_select: 0 }],
      [{ min_select: 21 }],
      [{ max_select: 21 }],
      [{ options: [{ name: 'A', option_id: 'no-uuid' }] }],
      [
        {
          options: [
            { name: 'A', option_id: uuid(1) },
            { name: 'B', option_id: uuid(1) },
          ],
        },
      ],
      [
        {
          options: Array.from({ length: 21 }, (_, i) => ({
            name: `Opcion ${i}`,
          })),
        },
      ],
      [{ options: [{ name: 'A', max_quantity: 11 }] }],
      [{ options: [{ name: 'A', max_quantity: 0 }] }],
      [{ options: [{ name: 'A', price_delta: '-1.00' }] }],
      [{ options: [{ name: 'A', price_delta: '1.234' }] }],
      [{ options: [{ name: '' }] }],
    ])(
      'debe rechazar la forma o los topes con 400 sin code (%j)',
      async (extra) => {
        const error: any = await useCase()
          .execute('t1', body(extra))
          .catch((e) => e);
        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getResponse()).not.toHaveProperty('code');
        expect(repository.create).not.toHaveBeenCalled();
      },
    );
  });

  describe('UpdateOptionGroupUseCase', () => {
    const useCase = () => new UpdateOptionGroupUseCase(repository);

    it('debe reemplazar el grupo completo y devolverlo', async () => {
      await expect(
        useCase().execute('t1', 'g1', body()),
      ).resolves.toMatchObject({ group_id: 'g1' });

      expect(repository.update).toHaveBeenCalledWith(
        't1',
        'g1',
        expect.objectContaining({ name: 'Tamaño' }),
      );
    });

    it('debe pasar los option_id al repositorio para conservar la identidad (F5-N6)', async () => {
      await useCase().execute(
        't1',
        'g1',
        body({
          options: [{ option_id: uuid(1), name: 'Grande' }, { name: 'Nueva' }],
        }),
      );

      expect(repository.update).toHaveBeenCalledWith(
        't1',
        'g1',
        expect.objectContaining({
          options: [
            {
              option_id: uuid(1),
              name: 'Grande',
              price_delta: '0.00',
              is_default: false,
              max_quantity: 1,
              is_active: true,
            },
            {
              name: 'Nueva',
              price_delta: '0.00',
              is_default: false,
              max_quantity: 1,
              is_active: true,
            },
          ],
        }),
      );
    });

    it('debe rechazar un option_id repetido antes de la transaccion (F5-N6)', async () => {
      await expectError(
        useCase().execute(
          't1',
          'g1',
          body({
            options: [
              { option_id: uuid(1), name: 'A' },
              { option_id: uuid(1), name: 'B' },
            ],
          }),
        ),
        BadRequestException,
      );
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('debe fallar con 404 OPTION_GROUP_NOT_FOUND si no existe o es de otro tenant', async () => {
      repository.update.mockResolvedValue(null);

      await expectError(
        useCase().execute('t1', 'g1', body()),
        NotFoundException,
        'OPTION_GROUP_NOT_FOUND',
      );
    });

    it('debe validar las reglas antes de la transaccion', async () => {
      await expectError(
        useCase().execute('t1', 'g1', body({ min_select: 3 })),
        UnprocessableEntityException,
        'INVALID_OPTION_GROUP',
      );
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('GetOptionGroupUseCase y ListOptionGroupsUseCase', () => {
    it('debe devolver el grupo del tenant', async () => {
      await expect(
        new GetOptionGroupUseCase(repository as any).execute('t1', 'g1'),
      ).resolves.toMatchObject({ group_id: 'g1' });
      expect(repository.findOne).toHaveBeenCalledWith('t1', 'g1');
    });

    it('debe fallar con 404 si no existe', async () => {
      repository.findOne.mockResolvedValue(null);

      await expectError(
        new GetOptionGroupUseCase(repository).execute('t1', 'g1'),
        NotFoundException,
        'OPTION_GROUP_NOT_FOUND',
      );
    });

    it('debe listar los grupos del tenant', async () => {
      await expect(
        new ListOptionGroupsUseCase(repository as any).execute('t1'),
      ).resolves.toHaveLength(1);
      expect(repository.list).toHaveBeenCalledWith('t1');
    });
  });

  describe('DeleteOptionGroupUseCase', () => {
    const useCase = () => new DeleteOptionGroupUseCase(repository);

    it('debe borrar el grupo del tenant', async () => {
      await useCase().execute('t1', 'g1');

      expect(repository.delete).toHaveBeenCalledWith('t1', 'g1');
    });

    it('debe fallar con 404 si no existe', async () => {
      repository.delete.mockResolvedValue(false);

      await expectError(
        useCase().execute('t1', 'g1'),
        NotFoundException,
        'OPTION_GROUP_NOT_FOUND',
      );
    });

    it('debe propagar el 409 OPTION_GROUP_IN_USE de un grupo asignado', async () => {
      repository.delete.mockRejectedValue(optionGroupInUse());

      await expectError(
        useCase().execute('t1', 'g1'),
        ConflictException,
        'OPTION_GROUP_IN_USE',
      );
    });
  });

  describe('OptionGroupBodyDto', () => {
    it('debe aceptar el cuerpo completo y opciones con defaults opcionales', () => {
      expect(errorsOf(OptionGroupBodyDto, body())).toEqual([]);
      expect(errorsOf(OptionGroupBodyDto, { ...body(), options: [] })).toEqual(
        [],
      );
      expect(
        errorsOf(
          OptionGroupBodyDto,
          body({ options: [{ option_id: uuid(1), name: 'A' }] }),
        ),
      ).toEqual([]);
    });

    it('debe aceptar el nombre de 80 caracteres y min/max en el tope de 20', () => {
      expect(
        errorsOf(
          OptionGroupBodyDto,
          body({
            name: 'x'.repeat(80),
            kind: 'modifier',
            selection_type: 'multiple',
            min_select: 20,
            max_select: 20,
            options: [],
          }),
        ),
      ).toEqual([]);
    });

    it.each([
      [{ name: undefined }],
      [{ kind: 'otro' }],
      [{ selection_type: 'otra' }],
      [{ min_select: -1 }],
      [{ max_select: 0 }],
      [{ min_select: 21 }],
      [{ max_select: 21 }],
      [{ options: Array.from({ length: 21 }, () => ({ name: 'A' })) }],
      [{ options: [{ name: 'A', max_quantity: 11 }] }],
      [{ options: [{ name: 'A', price_delta: 'x' }] }],
      [{ options: [{ name: 'A', is_default: 'si' }] }],
      [{ options: [{ name: 'A', is_active: 'si' }] }],
      [{ options: [{ name: 'A', option_id: 'no-uuid' }] }],
    ])('debe rechazar %j', (extra) => {
      expect(errorsOf(OptionGroupBodyDto, body(extra)).length).toBeGreaterThan(
        0,
      );
    });
  });
});
