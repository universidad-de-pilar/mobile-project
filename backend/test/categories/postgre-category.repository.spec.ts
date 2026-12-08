import { PostgreCategoryRepository } from 'src/categories/infraestructure/postgre-category.repository';
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL de las franjas y de sus parametros.
describe('PostgreCategoryRepository franjas', () => {
  const db = { manager: { query: jest.fn() } };
  const repository = new PostgreCategoryRepository(db as any);

  beforeEach(() => jest.clearAllMocks());

  describe('findSlotsByCategoryIds', () => {
    it('debe filtrar por tenant y lote y mapear TIME a HH:MM (incluido 24:00)', async () => {
      db.manager.query.mockResolvedValue([
        { category_id: 'c1', days: 127, start: '08:00:00', end: '12:00:00' },
        { category_id: 'c2', days: 96, start: '20:00:00', end: '24:00:00' },
      ]);

      const rows = await repository.findSlotsByCategoryIds('t1', ['c1', 'c2']);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('SELECT category_id, days');
      expect(sql).toContain('FROM category_availability_slots');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('category_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['c1', 'c2']]);
      expect(rows).toEqual([
        { category_id: 'c1', days: 127, start: '08:00', end: '12:00' },
        { category_id: 'c2', days: 96, start: '20:00', end: '24:00' },
      ]);
    });

    it('sin ids no debe consultar', async () => {
      await expect(repository.findSlotsByCategoryIds('t1', [])).resolves.toEqual([]);
      expect(db.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('replaceSlots (reemplazo atomico dentro de la transaccion)', () => {
    const manager = { query: jest.fn() };
    const replace = (slots: { days: number; start: string; end: string }[]) =>
      (repository as any).replaceSlots(manager, 't1', 'c1', slots);

    beforeEach(() => {
      manager.query.mockReset();
      manager.query.mockResolvedValue([]);
    });

    it('debe borrar e insertar sobre el mismo manager, con filtro tenant y alias sin "end"', async () => {
      await replace([
        { days: 127, start: '08:00', end: '12:00' },
        { days: 96, start: '20:00', end: '24:00' },
      ]);

      expect(manager.query).toHaveBeenCalledTimes(2);
      const [delSql, delParams] = manager.query.mock.calls[0];
      expect(delSql).toContain('DELETE FROM category_availability_slots');
      expect(delSql).toContain('category_id = $1 AND tenant_id = $2');
      expect(delParams).toEqual(['c1', 't1']);

      const [insSql, insParams] = manager.query.mock.calls[1];
      expect(insSql).toContain('INSERT INTO category_availability_slots');
      expect(insSql).toContain('unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)');
      expect(insSql).toContain('d.s::time, d.e::time');
      expect(insSql).not.toContain('IS NOT NULL');
      expect(insParams).toEqual(['c1', 't1', [127, 96], ['08:00', '20:00'], ['12:00', '24:00']]);
    });

    it('con [] debe borrar igual y no enviar filas a insertar (arrays vacios)', async () => {
      await replace([]);

      expect(manager.query).toHaveBeenCalledTimes(2);
      const [insSql, insParams] = manager.query.mock.calls[1];
      expect(insSql).toContain('INSERT INTO category_availability_slots');
      expect(insParams).toEqual(['c1', 't1', [], [], []]);
    });
  });

  describe('findAll por tenant o derivado del menu del local', () => {
    const findDb = { manager: { query: jest.fn() }, find: jest.fn() };
    const repo = new PostgreCategoryRepository(findDb as any);

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('sin storeId debe listar las categorias del tenant por sort_order y nombre', async () => {
      findDb.find.mockResolvedValue([{ category_id: 'c1', tenant_id: 't1', name: 'Bebidas', sort_order: 0 }]);
      findDb.manager.query.mockResolvedValue([]);

      const rows = await repo.findAll('t1');

      expect(findDb.find).toHaveBeenCalledWith({ where: { tenant_id: 't1' }, order: { sort_order: 'ASC', name: 'ASC' } });
      expect(rows).toEqual([expect.objectContaining({ category_id: 'c1', name: 'Bebidas', slots: [] })]);
      expect(findDb.manager.query).toHaveBeenCalledTimes(1); // solo las franjas por lote
    });

    it('con storeId debe derivar las categorias del menu del local (incluidos los agotados)', async () => {
      findDb.manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM menu_stores ms')) {
          return [{ category_id: 'c1', tenant_id: 't1', name: 'Bebidas sin alcohol', sort_order: 3, created_at: new Date('2026-12-07T12:00:00Z'), updated_at: new Date('2026-12-07T12:00:00Z') }];
        }
        return [{ category_id: 'c1', days: 127, start: '08:00:00', end: '12:00:00' }];
      });

      const rows = await repo.findAll('t1', 's1');

      const [sql, params] = findDb.manager.query.mock.calls[0];
      expect(sql).toContain('FROM menu_stores ms');
      expect(sql).toContain('JOIN menu_items mi');
      expect(sql).toContain('JOIN products p');
      expect(sql).toContain('JOIN categories c');
      expect(sql).toContain('LEFT JOIN menu_categories mc');
      expect(sql).toContain('COALESCE(mc.display_name, c.name) AS name');
      expect(sql).toContain('COALESCE(mc.sort_order, c.sort_order) AS sort_order');
      expect(sql).toContain('ms.tenant_id = $1 AND ms.store_id = $2');
      expect(sql).toContain('GROUP BY c.category_id, mc.display_name, mc.sort_order');
      expect(sql).toContain('ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id');
      expect(sql).not.toContain('product_store_sold_out');
      expect(params).toEqual(['t1', 's1']);
      // Las franjas se cargan en un solo lote para las categorias derivadas.
      const [slotsSql, slotsParams] = findDb.manager.query.mock.calls[1];
      expect(slotsSql).toContain('FROM category_availability_slots');
      expect(slotsParams).toEqual(['t1', ['c1']]);
      expect(rows[0]).toMatchObject({ name: 'Bebidas sin alcohol', sort_order: 3 });
      expect(rows[0].slots).toEqual([{ days: 127, start: '08:00', end: '12:00' }]);
    });

    it('con storeId sin menu debe devolver []', async () => {
      findDb.manager.query.mockResolvedValue([]);

      await expect(repo.findAll('t1', 's1')).resolves.toEqual([]);
      expect(findDb.manager.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('update con SELECT ... FOR UPDATE (F4-N2)', () => {
    const manager = { query: jest.fn(), getRepository: jest.fn() };
    const repo = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const db2 = { manager: { transaction: jest.fn((work: any) => work(manager)), query: jest.fn() }, findOne: jest.fn() };
    let locking: PostgreCategoryRepository;

    beforeEach(() => {
      jest.clearAllMocks();
      manager.query.mockResolvedValue([{ category_id: 'c1' }]);
      db2.manager.query.mockResolvedValue([]);
      manager.getRepository.mockReturnValue(repo);
      db2.findOne.mockResolvedValue({ category_id: 'c1', tenant_id: 't1', name: 'Postres', sort_order: 0 });
      locking = new PostgreCategoryRepository(db2 as any);
    });

    it('debe bloquear la fila de la categoria antes de reemplazar las franjas', async () => {
      await locking.update('t1', 'c1', { slots: [{ days: 1, start: '08:00', end: '12:00' }] });

      const [lockSql, lockParams] = manager.query.mock.calls[0];
      expect(lockSql).toContain('WHERE category_id = $1 AND tenant_id = $2 FOR UPDATE');
      expect(lockParams).toEqual(['c1', 't1']);
      expect(repo.update).toHaveBeenCalledWith({ category_id: 'c1', tenant_id: 't1' }, { updated_at: expect.any(Date) });
      // El lock precede al DELETE de las franjas.
      expect(manager.query.mock.calls.map(([sql]: [string]) => sql).findIndex((sql: string) => sql.includes('DELETE FROM category_availability_slots')))
        .toBeGreaterThan(0);
    });

    it('debe devolver null sin escribir si la fila no existe o es de otro tenant', async () => {
      manager.query.mockResolvedValue([]);

      await expect(locking.update('t1', 'c9', { name: 'Postres' })).resolves.toBeNull();

      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(manager.query.mock.calls[0][0]).toContain('FOR UPDATE');
      expect(repo.update).not.toHaveBeenCalled();
    });
  });
});
