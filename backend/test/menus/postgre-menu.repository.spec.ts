import { PostgreMenuRepository } from 'src/menus/infraestructure/postgre-menu.repository';
import { StoreHasMenuError } from 'src/menus/domain/menu.errors';
jest.mock('@nestjs/typeorm', () => ({ InjectDataSource: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL y de sus parametros.
describe('PostgreMenuRepository', () => {
  const manager = { query: jest.fn() };
  const dataSource = { query: jest.fn(), transaction: jest.fn((work: any) => work(manager)) };
  const repository = new PostgreMenuRepository(dataSource as any);

  beforeEach(() => {
    jest.clearAllMocks();
    manager.query.mockResolvedValue([]);
  });

  describe('listado y detalle', () => {
    it('debe listar acotado al tenant con los conteos y ordenado por nombre', async () => {
      dataSource.query.mockResolvedValue([{ menu_id: 'm1', store_count: 1, item_count: 2 }]);

      await repository.list('t1');

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('FROM menus m');
      expect(sql).toContain('FROM menu_stores ms');
      expect(sql).toContain('FROM menu_items mi');
      expect(sql).toContain('ORDER BY lower(m.name), m.menu_id');
      expect(params).toEqual(['t1']);
    });

    it('debe devolver null si el menu no es del tenant', async () => {
      dataSource.query.mockResolvedValue([]);

      await expect(repository.findOne('t1', 'm9')).resolves.toBeNull();
      expect(dataSource.query.mock.calls[0][1]).toEqual(['t1', 'm9']);
    });

    it('debe listar items por sort_order y locales por nombre', async () => {
      dataSource.query.mockResolvedValue([]);

      await repository.listItems('t1', 'm1');
      await repository.listStores('t1', 'm1');

      const [itemsSql, itemsParams] = dataSource.query.mock.calls[0];
      expect(itemsSql).toContain('FROM menu_items mi');
      expect(itemsSql).toContain('ORDER BY mi.sort_order, p.name, mi.product_id');
      expect(itemsParams).toEqual(['m1', 't1']);

      const [storesSql] = dataSource.query.mock.calls[1];
      expect(storesSql).toContain('FROM menu_stores ms');
      expect(storesSql).toContain('ORDER BY s.name, ms.store_id');
    });

    it('debe listar las categorias derivadas de los productos con orden y nombre efectivos', async () => {
      dataSource.query.mockResolvedValue([]);

      await repository.listMenuCategories('t1', 'm1');

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('FROM menu_items mi');
      expect(sql).toContain('LEFT JOIN menu_categories mc');
      expect(sql).toContain('COALESCE(mc.sort_order, c.sort_order) AS sort_order');
      expect(sql).toContain('GROUP BY c.category_id, c.name, mc.display_name, mc.sort_order');
      expect(sql).toContain('ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id');
      expect(params).toEqual(['m1', 't1']);
    });
  });

  describe('create / rename / delete', () => {
    it('debe crear con los conteos en 0', async () => {
      dataSource.query.mockResolvedValue([{ menu_id: 'm1', store_count: 0, item_count: 0 }]);

      const result = await repository.create('t1', 'Menú');

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('INSERT INTO menus');
      expect(sql).toContain('0 AS store_count, 0 AS item_count');
      expect(params).toEqual(['t1', 'Menú']);
      expect(result).toMatchObject({ menu_id: 'm1', store_count: 0, item_count: 0 });
    });

    it('debe renombrar solo el menu del tenant', async () => {
      dataSource.query
        .mockResolvedValueOnce([[{ menu_id: 'm1' }]])
        .mockResolvedValueOnce([{ menu_id: 'm1', name: 'Noche', store_count: 0, item_count: 0 }]);

      await repository.rename('t1', 'm1', 'Noche');

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('UPDATE menus SET name = $3');
      expect(sql).toContain('tenant_id = $1 AND menu_id = $2');
      expect(params).toEqual(['t1', 'm1', 'Noche']);
    });

    it('debe borrar acotado al tenant: las filas hijas caen por CASCADE', async () => {
      dataSource.query.mockResolvedValue([[{ menu_id: 'm1' }], 1]);

      await expect(repository.delete('t1', 'm1')).resolves.toBe(true);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('DELETE FROM menus');
      expect(sql).not.toContain('menu_stores');
      expect(params).toEqual(['t1', 'm1']);
    });
  });

  describe('lecturas por lote (validacion del reemplazo)', () => {
    it('debe devolver producto y categoria del tenant por lote', async () => {
      dataSource.query.mockResolvedValue([{ product_id: 'p1', category_id: 'c1' }]);

      await expect(repository.findProductsByIds('t1', ['p1', 'pX'])).resolves.toEqual([{ product_id: 'p1', category_id: 'c1' }]);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('SELECT product_id, category_id FROM products');
      expect(sql).toContain('product_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['p1', 'pX']]);
      await expect(repository.findProductsByIds('t1', [])).resolves.toEqual([]);
    });

    it('debe devolver id y nombre de las categorias del tenant por lote', async () => {
      dataSource.query.mockResolvedValue([{ category_id: 'c1', name: 'Bebidas' }]);

      await expect(repository.findOwnedCategories('t1', ['c1', 'cX'])).resolves.toEqual([{ category_id: 'c1', name: 'Bebidas' }]);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('SELECT category_id, name FROM categories');
      expect(sql).toContain('category_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['c1', 'cX']]);
      await expect(repository.findOwnedCategories('t1', [])).resolves.toEqual([]);
    });

    it('debe filtrar locales del tenant por lote y no consultar sin ids', async () => {
      dataSource.query.mockResolvedValue([{ store_id: 's1' }]);

      await expect(repository.findOwnedStoreIds('t1', ['s1'])).resolves.toEqual(['s1']);
      await expect(repository.findOwnedStoreIds('t1', [])).resolves.toEqual([]);
      expect(dataSource.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('replaceItems con SELECT ... FOR UPDATE', () => {
    const groups = [
      { category_id: 'c2', display_name: 'Platos fríos', product_ids: ['p3', 'p2'] },
      { category_id: 'c1', display_name: null, product_ids: ['p1'] },
    ];

    it('debe bloquear el menu y reemplazar items y categorias en orden', async () => {
      manager.query.mockImplementation(async (sql: string) => (sql.includes('FOR UPDATE') ? [{ menu_id: 'm1' }] : []));

      await expect(repository.replaceItems('t1', 'm1', groups)).resolves.toBe(true);

      const [lockSql, lockParams] = manager.query.mock.calls[0];
      expect(lockSql).toContain('WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE');
      expect(lockParams).toEqual(['m1', 't1']);

      const sqls = manager.query.mock.calls.map(([sql]: [string]) => sql);
      expect(sqls[1]).toContain('DELETE FROM menu_items');
      expect(sqls[2]).toContain('DELETE FROM menu_categories');
      expect(sqls[3]).toContain('INSERT INTO menu_items');
      expect(sqls[3]).toContain('(v.position - 1)::int');
      expect(manager.query.mock.calls[3][1]).toEqual(['m1', 't1', ['p3', 'p2', 'p1']]);
      expect(sqls[4]).toContain('INSERT INTO menu_categories');
      expect(sqls[4]).toContain('(g.position - 1)::int');
      expect(manager.query.mock.calls[4][1]).toEqual(['m1', 't1', ['c2', 'c1'], ['Platos fríos', null]]);
      expect(sqls[5]).toContain('UPDATE menus SET updated_at = now()');
    });

    it('debe devolver false sin escribir si el menu no es del tenant', async () => {
      manager.query.mockResolvedValue([]);

      await expect(repository.replaceItems('t1', 'm9', groups)).resolves.toBe(false);

      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(manager.query.mock.calls[0][0]).toContain('FOR UPDATE');
    });

    it('debe aceptar la lista vacia (borra items y categorias y no inserta)', async () => {
      manager.query.mockImplementation(async (sql: string) => (sql.includes('FOR UPDATE') ? [{ menu_id: 'm1' }] : []));

      await repository.replaceItems('t1', 'm1', []);

      const sqls = manager.query.mock.calls.map(([sql]: [string]) => sql);
      expect(sqls.some((sql: string) => sql.includes('INSERT INTO menu_items'))).toBe(false);
      expect(sqls.some((sql: string) => sql.includes('INSERT INTO menu_categories'))).toBe(false);
      expect(sqls).toContain('DELETE FROM menu_categories WHERE menu_id = $1 AND tenant_id = $2');
    });
  });

  describe('replaceStores con SELECT ... FOR UPDATE', () => {
    it('debe liberar los locales de otros menus antes de insertar y devolver ok', async () => {
      manager.query.mockImplementation(async (sql: string) => (sql.includes('FOR UPDATE') ? [{ menu_id: 'm1' }] : []));

      await expect(repository.replaceStores('t1', 'm1', ['s1', 's2'])).resolves.toEqual({ status: 'ok' });

      const [lockSql, lockParams] = manager.query.mock.calls[0];
      expect(lockSql).toContain('WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE');
      expect(lockParams).toEqual(['m1', 't1']);

      const sqls = manager.query.mock.calls.map(([sql]: [string]) => sql);
      const clearMenuIndex = sqls.findIndex((sql: string) => sql.includes('DELETE FROM menu_stores WHERE menu_id = $1'));
      const freeStoresIndex = sqls.findIndex((sql: string) => sql.includes('DELETE FROM menu_stores WHERE tenant_id = $1 AND store_id = ANY($2::uuid[])'));
      const insertIndex = sqls.findIndex((sql: string) => sql.includes('INSERT INTO menu_stores'));
      expect(clearMenuIndex).toBeGreaterThan(0);
      expect(freeStoresIndex).toBeGreaterThan(clearMenuIndex);
      expect(insertIndex).toBeGreaterThan(freeStoresIndex);

      expect(manager.query.mock.calls[insertIndex][1]).toEqual(['m1', ['s1', 's2'], 't1']);
    });

    it('debe desasignar todos los locales con la lista vacia', async () => {
      manager.query.mockImplementation(async (sql: string) => (sql.includes('FOR UPDATE') ? [{ menu_id: 'm1' }] : []));

      await repository.replaceStores('t1', 'm1', []);

      const sqls = manager.query.mock.calls.map(([sql]: [string]) => sql);
      expect(sqls.some((sql: string) => sql.includes('INSERT INTO menu_stores'))).toBe(false);
      expect(sqls.filter((sql: string) => sql.includes('DELETE FROM menu_stores'))).toHaveLength(1);
    });

    it('debe devolver menu_not_found sin liberar locales si el menu no es del tenant', async () => {
      manager.query.mockResolvedValue([]);

      await expect(repository.replaceStores('t1', 'm9', ['s1'])).resolves.toEqual({ status: 'menu_not_found' });
      expect(manager.query).toHaveBeenCalledTimes(1);
    });

    it('debe traducir la violacion de uq_menu_stores_store a StoreHasMenuError', async () => {
      manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) return [{ menu_id: 'm1' }];
        if (sql.includes('INSERT INTO menu_stores')) throw { driverError: { code: '23505' } };
        return [];
      });

      await expect(repository.replaceStores('t1', 'm1', ['s1'])).rejects.toBeInstanceOf(StoreHasMenuError);
    });
  });
});
