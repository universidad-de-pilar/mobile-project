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
});
