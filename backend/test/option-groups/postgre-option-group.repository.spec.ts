import { BadRequestException, ConflictException } from '@nestjs/common';
import { PostgreOptionGroupRepository } from 'src/option-groups/infraestructure/postgre-option-group.repository';

jest.mock('@nestjs/typeorm', () => ({
  InjectDataSource: () => () => undefined,
}));

const CREATED_AT = new Date('2026-12-01T00:00:00.000Z');
const groupRow = (extra: object = {}) => ({
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  created_at: CREATED_AT,
  updated_at: CREATED_AT,
  ...extra,
});
const optionRow = (extra: object = {}) => ({
  group_id: 'g1',
  option_id: 'o1',
  name: 'Grande',
  price_delta: '500.00',
  is_default: true,
  max_quantity: 1,
  is_active: true,
  sort_order: 0,
  ...extra,
});
// El repositorio arma la opcion sin group_id (ya cuelga del grupo).
const savedOption = (extra: object = {}) => ({
  option_id: 'o1',
  name: 'Grande',
  price_delta: '500.00',
  is_default: true,
  max_quantity: 1,
  is_active: true,
  sort_order: 0,
  ...extra,
});

describe('PostgreOptionGroupRepository', () => {
  const manager = { query: jest.fn() };
  const dataSource = {
    query: jest.fn(),
    transaction: jest.fn((work: any) => work(manager)),
  };
  const repository = new PostgreOptionGroupRepository(dataSource as any);

  beforeEach(() => jest.clearAllMocks());

  describe('list y findOne', () => {
    it('debe leer los grupos del tenant y sus opciones en dos consultas por lote', async () => {
      dataSource.query
        .mockResolvedValueOnce([groupRow()])
        .mockResolvedValueOnce([
          optionRow(),
          optionRow({ option_id: 'o2', sort_order: 1 }),
        ]);

      const groups = await repository.list('t1');

      const [groupsSql, groupsParams] = dataSource.query.mock.calls[0];
      expect(groupsSql).toContain('FROM option_groups');
      expect(groupsSql).toContain('tenant_id = $1');
      expect(groupsSql).toContain('ORDER BY name, group_id');
      expect(groupsParams).toEqual(['t1']);

      const [optionsSql, optionsParams] = dataSource.query.mock.calls[1];
      expect(optionsSql).toContain('FROM options');
      expect(optionsSql).toContain('group_id = ANY($2::uuid[])');
      expect(optionsSql).toContain('ORDER BY group_id, sort_order, option_id');
      expect(optionsParams).toEqual(['t1', ['g1']]);

      expect(groups).toEqual([
        {
          ...groupRow(),
          options: [
            savedOption(),
            savedOption({ option_id: 'o2', sort_order: 1 }),
          ],
        },
      ]);
    });

    it('sin grupos no consulta las opciones', async () => {
      dataSource.query.mockResolvedValueOnce([]);

      await expect(repository.list('t1')).resolves.toEqual([]);
      expect(dataSource.query).toHaveBeenCalledTimes(1);
    });

    it('findOne acota por tenant y grupo y devuelve null sin filas', async () => {
      dataSource.query.mockResolvedValueOnce([]);

      await expect(repository.findOne('t1', 'g1')).resolves.toBeNull();

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('tenant_id = $1 AND group_id = $2');
      expect(params).toEqual(['t1', 'g1']);
    });
  });

  describe('create', () => {
    it('debe insertar el grupo y reemplazar sus opciones en una transaccion', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      dataSource.query
        .mockResolvedValueOnce([groupRow()])
        .mockResolvedValueOnce([optionRow()]);

      const created = await repository.create('t1', {
        name: 'Tamaño',
        kind: 'variant',
        selection_type: 'single',
        min_select: 1,
        max_select: 1,
        options: [
          {
            name: 'Grande',
            price_delta: '500.00',
            is_default: true,
            max_quantity: 1,
            is_active: true,
          },
        ],
      });

      const [groupSql, groupParams] = manager.query.mock.calls[0];
      expect(groupSql).toContain('INSERT INTO option_groups');
      expect(groupSql).toContain('RETURNING group_id');
      expect(groupParams).toEqual(['t1', 'Tamaño', 'variant', 'single', 1, 1]);

      const [deleteSql, deleteParams] = manager.query.mock.calls[1];
      expect(deleteSql).toContain('DELETE FROM options');
      expect(deleteParams).toEqual(['g1', 't1']);

      const [insertSql, insertParams] = manager.query.mock.calls[2];
      expect(insertSql).toContain('INSERT INTO options');
      expect(insertSql).toContain(
        'WITH ORDINALITY AS o(name, price_delta, is_default, max_quantity, is_active, position)',
      );
      expect(insertParams).toEqual([
        'g1',
        't1',
        ['Grande'],
        ['500.00'],
        [true],
        [1],
        [true],
      ]);

      expect(created).toEqual({ ...groupRow(), options: [savedOption()] });
    });
  });

  describe('update', () => {
    const body = (extra: object = {}): any => ({
      name: 'Tamaño',
      kind: 'modifier',
      selection_type: 'multiple',
      min_select: 0,
      max_select: 2,
      options: [],
      ...extra,
    });
    const option = (optionId: string, extra: object = {}) => ({
      option_id: optionId,
      name: 'Grande',
      price_delta: '500.00',
      is_default: false,
      max_quantity: 1,
      is_active: true,
      ...extra,
    });
    const newOption = (extra: object = {}) => ({
      name: 'Nueva',
      price_delta: '0.00',
      is_default: false,
      max_quantity: 1,
      is_active: true,
      ...extra,
    });
    const after = () => {
      dataSource.query
        .mockResolvedValueOnce([groupRow()])
        .mockResolvedValueOnce([optionRow()]);
    };

    it('debe conservar los option_id al editar solo el nombre (F5-N6)', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1', kind: 'modifier' }])
        .mockResolvedValueOnce([{ option_id: 'oa' }, { option_id: 'ob' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      after();

      await repository.update(
        't1',
        'g1',
        body({
          options: [
            option('oa'),
            option('ob', { name: 'Mediana', price_delta: '0.00' }),
          ],
        }),
      );

      const [lockSql, lockParams] = manager.query.mock.calls[0];
      expect(lockSql).toContain('SELECT group_id, kind');
      expect(lockSql).toContain(
        'WHERE group_id = $1 AND tenant_id = $2 FOR UPDATE',
      );
      expect(lockParams).toEqual(['g1', 't1']);

      const [idsSql, idsParams] = manager.query.mock.calls[1];
      expect(idsSql).toContain('SELECT option_id FROM options');
      expect(idsSql).toContain('option_id = ANY($3::uuid[])');
      expect(idsParams).toEqual(['g1', 't1', ['oa', 'ob']]);

      expect(manager.query.mock.calls[2][0]).toContain('UPDATE option_groups');

      const [deleteSql, deleteParams] = manager.query.mock.calls[3];
      expect(deleteSql).toContain('NOT (option_id = ANY($3::uuid[]))');
      expect(deleteParams).toEqual(['g1', 't1', ['oa', 'ob']]);

      const [updateSql, updateParams] = manager.query.mock.calls[4];
      expect(updateSql).toContain('UPDATE options o');
      expect(updateSql).toContain('sort_order = v.sort_order');
      expect(updateParams).toEqual([
        'g1',
        't1',
        ['oa', 'ob'],
        ['Grande', 'Mediana'],
        ['500.00', '0.00'],
        [false, false],
        [1, 1],
        [true, true],
        [0, 1],
      ]);
      // Sin opciones nuevas no hay INSERT y ninguna fila cambia de identidad.
      expect(
        manager.query.mock.calls.some(([sql]: [string]) =>
          sql.includes('INSERT INTO options'),
        ),
      ).toBe(false);
    });

    it('debe crear las opciones sin option_id con la posicion del body (F5-N6)', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1', kind: 'modifier' }])
        .mockResolvedValueOnce([{ option_id: 'oa' }, { option_id: 'ob' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      after();

      await repository.update(
        't1',
        'g1',
        body({ options: [option('oa'), newOption(), option('ob')] }),
      );

      const [updateSql, updateParams] = manager.query.mock.calls[4];
      expect(updateSql).toContain('UPDATE options o');
      expect(updateParams[8]).toEqual([0, 2]);

      const [insertSql, insertParams] = manager.query.mock.calls[5];
      expect(insertSql).toContain('INSERT INTO options');
      expect(insertParams).toEqual([
        'g1',
        't1',
        ['Nueva'],
        ['0.00'],
        [false],
        [1],
        [true],
        [1],
      ]);
    });

    it('debe responder 400 sin escribir si un option_id no pertenece al grupo (F5-N6)', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1', kind: 'modifier' }])
        .mockResolvedValueOnce([{ option_id: 'oa' }]);

      const error: any = await repository
        .update('t1', 'g1', body({ options: [option('oa'), option('ajena')] }))
        .catch((e) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getResponse()).toMatchObject({ statusCode: 400 });
      expect(error.getResponse()).not.toHaveProperty('code');
      expect(manager.query).toHaveBeenCalledTimes(2);
    });

    it('debe responder 422 VARIANT_GROUP_ALREADY_ASSIGNED al pasar a variant con otro variant asignado (F5-N7)', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1', kind: 'modifier' }])
        .mockResolvedValueOnce([{ '?column?': 1 }]);

      const error: any = await repository
        .update(
          't1',
          'g1',
          body({
            kind: 'variant',
            selection_type: 'single',
            min_select: 1,
            max_select: 1,
          }),
        )
        .catch((e) => e);

      expect(error.getResponse()).toMatchObject({
        code: 'VARIANT_GROUP_ALREADY_ASSIGNED',
      });
      const [variantSql, variantParams] = manager.query.mock.calls[1];
      expect(variantSql).toContain("og.kind = 'variant'");
      expect(variantParams).toEqual(['t1', 'g1']);
      expect(manager.query).toHaveBeenCalledTimes(2);
    });

    it('debe permitir el cambio a variant sin otro variant asignado (F5-N7)', async () => {
      manager.query
        .mockResolvedValueOnce([{ group_id: 'g1', kind: 'modifier' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      after();

      await expect(
        repository.update(
          't1',
          'g1',
          body({
            kind: 'variant',
            selection_type: 'single',
            min_select: 1,
            max_select: 1,
          }),
        ),
      ).resolves.toBeDefined();

      expect(manager.query.mock.calls[1][0]).toContain(
        'FROM product_option_groups assigned',
      );
    });

    it('debe devolver null sin escribir si el grupo no existe o es de otro tenant', async () => {
      manager.query.mockResolvedValueOnce([]);

      await expect(repository.update('t1', 'g1', body())).resolves.toBeNull();

      expect(manager.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('delete', () => {
    it('debe borrar acotado al tenant', async () => {
      dataSource.query.mockResolvedValue([[], 1]);

      await expect(repository.delete('t1', 'g1')).resolves.toBe(true);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('DELETE FROM option_groups');
      expect(params).toEqual(['t1', 'g1']);
    });

    it('debe devolver false si no habia fila', async () => {
      dataSource.query.mockResolvedValue([[], 0]);

      await expect(repository.delete('t1', 'g1')).resolves.toBe(false);
    });

    it('debe traducir la violacion de FK (grupo asignado) a 409 OPTION_GROUP_IN_USE', async () => {
      dataSource.query.mockRejectedValue({ driverError: { code: '23503' } });

      const error: any = await repository.delete('t1', 'g1').catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'OPTION_GROUP_IN_USE',
      });
    });
  });
});
