import { PostgreProductRepository } from 'src/products/infraestructure/postgre-product.repository';
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL de las franjas y de sus parametros.
describe('PostgreProductRepository franjas', () => {
  const db = { manager: { query: jest.fn() } };
  const repository = new PostgreProductRepository(db as any);

  beforeEach(() => jest.clearAllMocks());

  describe('findSlotsByProductIds', () => {
    it('debe filtrar por tenant y lote y mapear TIME a HH:MM (incluido 24:00)', async () => {
      db.manager.query.mockResolvedValue([
        { product_id: 'p1', days: 1, start: '08:00:00', end: '24:00:00' },
        { product_id: 'p2', days: 2, start: '12:00:00', end: '15:00:00' },
      ]);

      const rows = await repository.findSlotsByProductIds('t1', ['p1', 'p2']);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('SELECT product_id, days');
      expect(sql).toContain('FROM product_availability_slots');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('product_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['p1', 'p2']]);
      expect(rows).toEqual([
        { product_id: 'p1', days: 1, start: '08:00', end: '24:00' },
        { product_id: 'p2', days: 2, start: '12:00', end: '15:00' },
      ]);
    });

    it('sin ids no debe consultar', async () => {
      await expect(repository.findSlotsByProductIds('t1', [])).resolves.toEqual([]);
      expect(db.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('findSlotsByCategoryIds (catalogo publico)', () => {
    it('debe filtrar por tenant y lote de categorias', async () => {
      db.manager.query.mockResolvedValue([{ category_id: 'c1', days: 127, start: '08:00:00', end: '12:00:00' }]);

      const rows = await repository.findSlotsByCategoryIds('t1', ['c1']);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('FROM category_availability_slots');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('category_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['c1']]);
      expect(rows).toEqual([{ category_id: 'c1', days: 127, start: '08:00', end: '12:00' }]);
    });

    it('sin ids no debe consultar', async () => {
      await expect(repository.findSlotsByCategoryIds('t1', [])).resolves.toEqual([]);
      expect(db.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('replaceSlots (reemplazo atomico dentro de la transaccion)', () => {
    const manager = { query: jest.fn() };
    const replace = (slots: { days: number; start: string; end: string }[]) =>
      (repository as any).replaceSlots(manager, 't1', 'p1', slots);

    beforeEach(() => {
      manager.query.mockReset();
      manager.query.mockResolvedValue([]);
    });

    it('debe borrar e insertar sobre el mismo manager, con filtro tenant y alias sin "end"', async () => {
      await replace([
        { days: 1, start: '08:00', end: '24:00' },
        { days: 2, start: '12:00', end: '15:00' },
      ]);

      expect(manager.query).toHaveBeenCalledTimes(2);
      const [delSql, delParams] = manager.query.mock.calls[0];
      expect(delSql).toContain('DELETE FROM product_availability_slots');
      expect(delSql).toContain('product_id = $1 AND tenant_id = $2');
      expect(delParams).toEqual(['p1', 't1']);

      const [insSql, insParams] = manager.query.mock.calls[1];
      expect(insSql).toContain('INSERT INTO product_availability_slots');
      expect(insSql).toContain('unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)');
      expect(insSql).toContain('d.s::time, d.e::time');
      expect(insSql).not.toContain('IS NOT NULL');
      expect(insParams).toEqual(['p1', 't1', [1, 2], ['08:00', '12:00'], ['24:00', '15:00']]);
    });

    it('con [] debe borrar igual y no enviar filas a insertar (arrays vacios)', async () => {
      await replace([]);

      expect(manager.query).toHaveBeenCalledTimes(2);
      const [insSql, insParams] = manager.query.mock.calls[1];
      expect(insSql).toContain('INSERT INTO product_availability_slots');
      expect(insParams).toEqual(['p1', 't1', [], [], []]);
    });
  });

  describe('findPricesByProductIds', () => {
    it('debe filtrar por tenant y lote y dejar las fechas como YYYY-MM-DD (null abierto)', async () => {
      db.manager.query.mockResolvedValue([
        { product_id: 'p1', price_id: 'pr1', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'pr2', amount: '900.00', from: null, to: null },
      ]);

      const rows = await repository.findPricesByProductIds('t1', ['p1']);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('FROM product_prices');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('product_id = ANY($2::uuid[])');
      expect(sql).toContain('to_char(valid_from, \'YYYY-MM-DD\') AS "from"');
      expect(sql).toContain('to_char(valid_to, \'YYYY-MM-DD\') AS "to"');
      expect(params).toEqual(['t1', ['p1']]);
      expect(rows).toEqual([
        { product_id: 'p1', price_id: 'pr1', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'pr2', amount: '900.00', from: null, to: null },
      ]);
    });

    it('sin ids no debe consultar', async () => {
      await expect(repository.findPricesByProductIds('t1', [])).resolves.toEqual([]);
      expect(db.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('findPriceSlotsByPriceIds', () => {
    it('debe leer las franjas por lote de precios y mapear TIME a HH:MM', async () => {
      db.manager.query.mockResolvedValue([{ price_id: 'pr1', days: 64, start: '18:00:00', end: '20:00:00' }]);

      const rows = await repository.findPriceSlotsByPriceIds('t1', ['pr1']);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('FROM product_price_slots');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('price_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['pr1']]);
      expect(rows).toEqual([{ price_id: 'pr1', days: 64, start: '18:00', end: '20:00' }]);
      await expect(repository.findPriceSlotsByPriceIds('t1', [])).resolves.toEqual([]);
    });
  });

  describe('replacePrices (reemplazo atomico dentro de la transaccion)', () => {
    const manager = { query: jest.fn() };
    const replace = (prices: any[]) => (repository as any).replacePrices(manager, 't1', 'p1', prices);

    beforeEach(() => {
      manager.query.mockReset();
      manager.query.mockImplementation(async (sql: string) => (sql.includes('INSERT INTO product_prices') ? [{ price_id: 'pr1' }] : []));
    });

    it('debe borrar el conjunto y reinsertar cada precio con sus franjas por unnest', async () => {
      await replace([
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
        { amount: '900.00', from: null, to: null, slots: [{ days: 64, start: '18:00', end: '20:00' }] },
      ]);

      const [delSql, delParams] = manager.query.mock.calls[0];
      expect(delSql).toContain('DELETE FROM product_prices');
      expect(delSql).toContain('product_id = $1 AND tenant_id = $2');
      expect(delParams).toEqual(['p1', 't1']);

      const [priceSql, priceParams] = manager.query.mock.calls[1];
      expect(priceSql).toContain('INSERT INTO product_prices');
      expect(priceSql).toContain('RETURNING price_id');
      expect(priceParams).toEqual(['p1', 't1', '1200.00', '2026-12-01', '2026-12-31']);

      const [slotsSql, slotsParams] = manager.query.mock.calls[4];
      expect(slotsSql).toContain('INSERT INTO product_price_slots');
      expect(slotsSql).toContain('unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)');
      expect(slotsParams).toEqual(['pr1', 't1', [64], ['18:00'], ['20:00']]);
    });

    it('con [] debe borrar igual y no insertar precios', async () => {
      await replace([]);

      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(manager.query.mock.calls[0][0]).toContain('DELETE FROM product_prices');
    });
  });

  describe('update con SELECT ... FOR UPDATE (F3-D-6)', () => {
    const manager = { query: jest.fn(), getRepository: jest.fn() };
    const repo = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const db2 = { manager: { transaction: jest.fn((work: any) => work(manager)) } };
    let locking: PostgreProductRepository;

    beforeEach(() => {
      jest.clearAllMocks();
      manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) return [{ product_id: 'p1' }];
        if (sql.includes('INSERT INTO product_prices')) return [{ price_id: 'pr1' }];
        return [];
      });
      manager.getRepository.mockReturnValue(repo);
      locking = new PostgreProductRepository(db2 as any);
    });

    it('debe bloquear la fila del producto al inicio y reemplazar precios y franjas', async () => {
      jest.spyOn(locking, 'findOne').mockResolvedValue({ product_id: 'p1' } as any);

      await locking.update('t1', 'p1', { prices: [{ amount: '1200.00', from: '2026-12-01', to: null, slots: [] }] });

      const [lockSql, lockParams] = manager.query.mock.calls[0];
      expect(lockSql).toContain('WHERE product_id = $1 AND tenant_id = $2 FOR UPDATE');
      expect(lockParams).toEqual(['p1', 't1']);
      // El lock precede a cualquier escritura del conjunto.
      expect(manager.query.mock.calls.map(([sql]: [string]) => sql).findIndex((sql: string) => sql.includes('DELETE FROM product_prices')))
        .toBeGreaterThan(0);
      expect(repo.update).toHaveBeenCalledWith({ product_id: 'p1', tenant_id: 't1' }, { updated_at: expect.any(Date) });
    });

    it('debe devolver null sin escribir si la fila no existe o es de otro tenant', async () => {
      manager.query.mockResolvedValue([]);

      await expect(locking.update('t1', 'p1', { prices: [] })).resolves.toBeNull();

      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(manager.query.mock.calls[0][0]).toContain('FOR UPDATE');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('debe bloquear tambien un PATCH que solo cambia etiquetas o franjas', async () => {
      jest.spyOn(locking, 'findOne').mockResolvedValue({ product_id: 'p1' } as any);

      await locking.update('t1', 'p1', { tag_codes: ['vegano'] });

      expect(manager.query.mock.calls[0][0]).toContain('FOR UPDATE');
      expect(repo.update).toHaveBeenCalledWith(
        { product_id: 'p1', tenant_id: 't1' },
        { updated_at: expect.any(Date) },
      );
    });
  });

  describe('findAll por local (menu + agotado)', () => {
    const db2 = { manager: { query: jest.fn() }, find: jest.fn() };
    const repo = new PostgreProductRepository(db2 as any);

    beforeEach(() => {
      jest.clearAllMocks();
      jest.spyOn(repo, 'findTagsByProductIds').mockResolvedValue([]);
      jest.spyOn(repo, 'listTags').mockResolvedValue([]);
      jest.spyOn(repo, 'findSlotsByProductIds').mockResolvedValue([]);
      jest.spyOn(repo, 'findPricesByProductIds').mockResolvedValue([]);
      jest.spyOn(repo, 'findPriceSlotsByPriceIds').mockResolvedValue([]);
    });

    it('sin store_id lista por tenant con find y ordena por nombre', async () => {
      db2.find.mockResolvedValue([{ product_id: 'p1', category_id: 'c1', name: 'Agua', description: null, price: '1500.00', image_path: null, sku: 'A1', created_at: new Date(), updated_at: new Date() }]);

      const [product] = await repo.findAll('t1', {});

      expect(db2.find).toHaveBeenCalledWith({ where: { tenant_id: 't1' }, order: { name: 'ASC' } });
      expect(product).not.toHaveProperty('sold_out');
    });

    it('con store_id resuelve el menu del local, el filtro de categoria y el agotado en una sola consulta', async () => {
      db2.manager.query.mockResolvedValue([
        { product_id: 'p1', category_id: 'c1', name: 'Agua', description: null, price: '1500.00', image_path: null, sku: 'A1', sold_out: false, created_at: new Date(), updated_at: new Date() },
        { product_id: 'p2', category_id: 'c1', name: 'Soda', description: null, price: '1800.00', image_path: null, sku: 'A2', sold_out: true, created_at: new Date(), updated_at: new Date() },
      ]);

      const products = await repo.findAll('t1', { store_id: 's1', category_id: 'c1' });

      const [sql, params] = db2.manager.query.mock.calls[0];
      expect(sql).toContain('FROM menu_stores ms');
      expect(sql).toContain('JOIN menu_items mi');
      expect(sql).toContain('LEFT JOIN product_store_sold_out so');
      expect(sql).toContain('ms.store_id = $2');
      expect(sql).toContain('p.category_id = $3');
      expect(sql).toContain('ORDER BY mi.sort_order, p.name, p.product_id');
      expect(params).toEqual(['t1', 's1', 'c1']);
      expect(products.map((p) => ({ id: p.product_id, sold_out: p.sold_out }))).toEqual([
        { id: 'p1', sold_out: false }, { id: 'p2', sold_out: true },
      ]);
      // Una consulta por lote de cada detalle: sin N+1.
      expect(repo.findTagsByProductIds).toHaveBeenCalledWith('t1', ['p1', 'p2']);
    });

    it('un local sin menu devuelve []', async () => {
      db2.manager.query.mockResolvedValue([]);

      await expect(repo.findAll('t1', { store_id: 's1' })).resolves.toEqual([]);
      expect(repo.findTagsByProductIds).not.toHaveBeenCalled();
    });
  });

  describe('findCatalog por menu + agotado', () => {
    it('debe usar el nombre y el orden efectivos del menu y excluir los agotados', async () => {
      db.manager.query.mockResolvedValue([]);

      await repository.findCatalog('t1', 's1');

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('FROM menu_stores ms');
      expect(sql).toContain('JOIN menu_items mi ON mi.menu_id = ms.menu_id');
      expect(sql).toContain('LEFT JOIN menu_categories mc');
      expect(sql).toContain('COALESCE(mc.display_name, c.name) AS category_name');
      expect(sql).toContain('LEFT JOIN product_store_sold_out so');
      expect(sql).toContain('so.product_id IS NULL');
      expect(sql).toContain('ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id, mi.sort_order, p.name, p.product_id');
      expect(params).toEqual(['t1', 's1']);
    });

    it('tras el backfill sin personalizacion el COALESCE degenera al nombre y orden del tenant', async () => {
      // El SQL devuelve lo mismo que antes del 018: la fila de menu_categories copia categories.sort_order
      // y display_name NULL, asi que el cuerpo del catalogo publico no cambia.
      db.manager.query.mockResolvedValue([
        { category_id: 'c1', category_name: 'Bebidas', product_id: 'p1', name: 'Agua' },
        { category_id: 'c2', category_name: 'Postres', product_id: 'p2', name: 'Flan' },
      ]);

      const rows = await repository.findCatalog('t1', 's1');

      expect(rows.map((row) => row.category_name)).toEqual(['Bebidas', 'Postres']);
      expect(db.manager.query.mock.calls[0][0]).not.toContain('c.sort_order, c.name, c.category_id, mi.sort_order');
    });
  });

  describe('isCategoryOfTenant y setSoldOut', () => {
    it('valida la categoria contra el tenant (sin store_id)', async () => {
      db.manager.query.mockResolvedValue([{ '?column?': 1 }]);

      await expect(repository.isCategoryOfTenant('t1', 'c1')).resolves.toBe(true);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('FROM categories');
      expect(sql).not.toContain('store_id');
      expect(params).toEqual(['c1', 't1']);
    });

    it('marca agotado con INSERT ... ON CONFLICT DO NOTHING (idempotente)', async () => {
      db.manager.query.mockResolvedValue([]);

      await repository.setSoldOut('t1', 'p1', 's1', true);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('INSERT INTO product_store_sold_out');
      expect(sql).toContain('ON CONFLICT (product_id, store_id) DO NOTHING');
      expect(params).toEqual(['p1', 's1', 't1']);
    });

    it('desmarca agotado con DELETE acotado al tenant', async () => {
      db.manager.query.mockResolvedValue([]);

      await repository.setSoldOut('t1', 'p1', 's1', false);

      const [sql, params] = db.manager.query.mock.calls[0];
      expect(sql).toContain('DELETE FROM product_store_sold_out');
      expect(params).toEqual(['p1', 's1', 't1']);
    });
  });

  describe('withDetails con precios', () => {
    const db2 = { manager: { query: jest.fn() }, find: jest.fn() };
    const detailed = new PostgreProductRepository(db2 as any);

    beforeEach(() => {
      jest.clearAllMocks();
      jest.spyOn(detailed, 'findTagsByProductIds').mockResolvedValue([]);
      jest.spyOn(detailed, 'listTags').mockResolvedValue([]);
      jest.spyOn(detailed, 'findSlotsByProductIds').mockResolvedValue([]);
      db2.find.mockResolvedValue([{ product_id: 'p1', category_id: 'c1', name: 'Agua', description: null, price: '1500.00', image_path: null, sku: 'A1', created_at: new Date(), updated_at: new Date() }]);
    });

    it('debe cargar precios y franjas por lote y devolverlos en orden canonico', async () => {
      jest.spyOn(detailed, 'findPricesByProductIds').mockResolvedValue([
        { product_id: 'p1', price_id: 'b', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'a', amount: '900.00', from: null, to: null },
      ]);
      jest.spyOn(detailed, 'findPriceSlotsByPriceIds').mockResolvedValue([
        { price_id: 'a', days: 64, start: '20:00', end: '24:00' },
        { price_id: 'a', days: 64, start: '18:00', end: '20:00' },
      ]);

      const [product] = await detailed.findAll('t1', {});

      expect(detailed.findPricesByProductIds).toHaveBeenCalledWith('t1', ['p1']);
      expect(detailed.findPriceSlotsByPriceIds).toHaveBeenCalledWith('t1', ['b', 'a']);
      // null primero; las franjas se ordenan por days, start y end.
      expect(product.prices).toEqual([
        { amount: '900.00', from: null, to: null, slots: [
          { days: 64, start: '18:00', end: '20:00' }, { days: 64, start: '20:00', end: '24:00' },
        ] },
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
      ]);
    });
  });
});
