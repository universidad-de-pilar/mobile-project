import { PostgreMetricsRepository } from 'src/metrics/infraestructure/postgre-metrics.repository';
import { MetricsRange } from 'src/metrics/domain/metrics.repository';

// Sin base real: se verifica el contrato del SQL (tenant, rango y cantidad de parametros).
const range: MetricsRange = {
  store_id: 's1',
  from: '2026-11-29T03:00:00.000Z',
  to: '2026-11-30T03:00:00.000Z',
  tz: 'America/Argentina/Buenos_Aires',
};

describe('PostgreMetricsRepository', () => {
  const db = { query: jest.fn() };
  const repository = new PostgreMetricsRepository(db as any);

  const call = async (run: () => Promise<unknown>) => {
    db.query.mockResolvedValue([]);
    await run();
    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    return { sql, params };
  };

  beforeEach(() => jest.resetAllMocks());

  const queries = [
    { name: 'summary', run: () => repository.summary('t1', range), params: 4 },
    { name: 'byDay', run: () => repository.byDay('t1', range), params: 5 },
    { name: 'byHour', run: () => repository.byHour('t1', range), params: 5 },
    { name: 'byOrigin', run: () => repository.byOrigin('t1', range), params: 4 },
    { name: 'topProducts', run: () => repository.topProducts('t1', range), params: 4 },
  ];

  it.each(queries)('$name filtra por tenant, local y rango con exactamente $params parametros', async ({ run, params: expected }) => {
    const { sql, params } = await call(run);

    expect(params).toHaveLength(expected);
    expect(params.slice(0, 4)).toEqual(['t1', 's1', range.from, range.to]);
    expect(sql).toContain('o.tenant_id = $1');
    expect(sql).toContain('o.store_id = $2');
    expect(sql).toContain('o.created_at >= $3');
    expect(sql).toContain('o.created_at < $4');
    const highest = Math.max(...(sql.match(/\$\d+/g) ?? ['$0']).map((p) => Number(p.slice(1))));
    expect(highest).toBe(expected);
  });

  it('los detalles agrupan por zona horaria y solo cuentan ventas', async () => {
    const { sql, params } = await call(() => repository.byDay('t1', range));
    expect(params[4]).toBe(range.tz);
    expect(sql).toContain('AT TIME ZONE $5::text');
    expect(sql).toContain("o.status <> 'cancelada'");
  });

  it('top_products une order_items por orden y tenant', async () => {
    const { sql } = await call(() => repository.topProducts('t1', range));
    expect(sql).toContain('JOIN order_items oi ON oi.order_id = o.order_id AND oi.tenant_id = o.tenant_id');
    expect(sql).toContain('LIMIT 10');
  });

  it('top_products desempata de forma determinista por nombre de producto', async () => {
    const { sql } = await call(() => repository.topProducts('t1', range));
    expect(sql).toContain('ORDER BY SUM(oi.quantity) DESC, SUM(oi.line_total) DESC, oi.product_name');
  });

  it('byHour agrupa por hora local y solo cuenta ventas', async () => {
    const { sql, params } = await call(() => repository.byHour('t1', range));
    expect(params[4]).toBe(range.tz);
    expect(sql).toContain('EXTRACT(HOUR FROM o.created_at AT TIME ZONE $5::text)');
    expect(sql).toContain("o.status <> 'cancelada'");
    expect(sql).toContain('o.tenant_id = $1');
    expect(sql).toContain('o.store_id = $2');
  });

  it('byOrigin y topProducts solo cuentan ventas y filtran por tenant y local', async () => {
    for (const run of [() => repository.byOrigin('t1', range), () => repository.topProducts('t1', range)]) {
      const { sql } = await call(run);
      expect(sql).toContain("o.status <> 'cancelada'");
      expect(sql).toContain('o.tenant_id = $1');
      expect(sql).toContain('o.store_id = $2');
      expect(sql).toContain('o.created_at >= $3');
      expect(sql).toContain('o.created_at < $4');
    }
  });

  it('byOrigin clasifica backoffice por created_by con prioridad sobre source_screen_id', async () => {
    const { sql } = await call(() => repository.byOrigin('t1', range));
    const compact = sql.replace(/\s+/g, ' ');
    expect(compact).toContain("WHEN o.created_by IS NOT NULL THEN 'backoffice' WHEN o.source_screen_id IS NULL THEN 'no_qr' ELSE 'qr'");
  });

  it('el resumen distingue ventas de canceladas y mide la entrega solo de entregadas', async () => {
    const { sql } = await call(() => repository.summary('t1', range));
    expect(sql).toContain("count(*) FILTER (WHERE o.status <> 'cancelada')::int AS orders");
    expect(sql).toContain("FILTER (WHERE o.status = 'cancelada')");
    expect(sql).toContain("FILTER (WHERE o.status = 'entregada')");
  });

  it('el promedio de entrega aplica el FILTER sobre AVG y no sobre otro agregado', async () => {
    const { sql } = await call(() => repository.summary('t1', range));
    expect(sql).toMatch(/AVG\([^)]*\)\s+FILTER \(WHERE o\.status = 'entregada'\)/);
  });
});
