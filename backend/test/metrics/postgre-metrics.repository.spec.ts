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
    { name: 'byPaymentMethod', run: () => repository.byPaymentMethod('t1', range), params: 4 },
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

  it('top_products solo cuenta lineas de producto (las opciones no aparecen ni inflan revenue)', async () => {
    const { sql } = await call(() => repository.topProducts('t1', range));
    expect(sql).toContain("oi.line_type = 'product'");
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

  it('byPaymentMethod solo cuenta ventas con datos de pago y agrupa sin_definir', async () => {
    const { sql } = await call(() => repository.byPaymentMethod('t1', range));
    const compact = sql.replace(/\s+/g, ' ');

    expect(compact).toContain("COALESCE(o.payment_method, 'sin_definir') AS method");
    expect(compact).toContain('o.payment_status IS NOT NULL');
    expect(compact).toContain("o.status <> 'cancelada'");
    expect(compact).toContain('GROUP BY 1 ORDER BY 1');
  });

  it('refundedTotal suma los reembolsos por refunded_at dentro del periodo', async () => {
    db.query.mockResolvedValue([{ refunded_total: '150.00' }]);

    await expect(repository.refundedTotal('t1', range)).resolves.toBe('150.00');

    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(['t1', 's1', range.from, range.to]);
    expect(sql).toContain("o.payment_status = 'reembolsado'");
    expect(sql).toContain('o.refunded_at >= $3');
    expect(sql).toContain('o.refunded_at < $4');
  });

  it('pendingRefunds cuenta las ordenes a_reembolsar del local sin filtro de periodo', async () => {
    db.query.mockResolvedValue([{ pending_refunds: 3 }]);

    await expect(repository.pendingRefunds('t1', 's1')).resolves.toBe(3);

    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(['t1', 's1']);
    expect(sql).toContain("o.payment_status = 'a_reembolsar'");
    expect(sql).not.toContain('o.created_at');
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

  it('todos los ingresos y el ticket promedio excluyen el envio con total - COALESCE(shipping_amount, 0)', async () => {
    const net = '(o.total - COALESCE(o.shipping_amount, 0::numeric))';
    const revenueQueries = [
      () => repository.summary('t1', range),
      () => repository.byDay('t1', range),
      () => repository.byHour('t1', range),
      () => repository.byOrigin('t1', range),
      () => repository.byPaymentMethod('t1', range),
    ];
    for (const run of revenueQueries) {
      const { sql } = await call(run);
      expect(sql).toContain(net);
    }
    const { sql: summarySql } = await call(() => repository.summary('t1', range));
    expect(summarySql).toContain(`ROUND(COALESCE(SUM(${net}) FILTER (WHERE o.status <> 'cancelada'), 0::numeric), 2)::text AS revenue`);
    expect(summarySql).toContain(`ROUND(SUM(${net}) FILTER (WHERE o.status <> 'cancelada')`);
    expect(summarySql).toContain('AS avg_ticket');
  });

  it('top_products sigue usando line_total y los reembolsos usan el total completo con envio', async () => {
    const { sql: topSql } = await call(() => repository.topProducts('t1', range));
    expect(topSql).toContain('SUM(oi.line_total)');
    expect(topSql).not.toContain('shipping_amount');

    db.query.mockResolvedValue([{ refunded_total: '150.00' }]);
    await repository.refundedTotal('t1', range);
    const [refundSql] = db.query.mock.calls.find(([s]) => String(s).includes('refunded_total')) as [string];
    expect(refundSql).toContain('SUM(o.total)');
    expect(refundSql).not.toContain('shipping_amount');
  });
});
