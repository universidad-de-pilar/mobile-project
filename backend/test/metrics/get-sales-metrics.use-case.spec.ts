import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GetSalesMetricsUseCase } from 'src/metrics/application/get-sales-metrics.use-case';

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  expect(error.getResponse()).toMatchObject({ code });
};

const summary = (overrides = {}) => ({
  orders: 0, revenue: '0.00', avg_ticket: null, cancelled: 0, total_orders: 0,
  cancellation_rate: null, delivery_seconds_avg: null, ...overrides,
});

describe('GetSalesMetricsUseCase', () => {
  const repository = {
    summary: jest.fn(), byDay: jest.fn(), byHour: jest.fn(), byOrigin: jest.fn(), topProducts: jest.fn(),
    byPaymentMethod: jest.fn(), refundedTotal: jest.fn(), pendingRefunds: jest.fn(),
  };
  const tenantRepository = { isStoreOfTenant: jest.fn(), allowedStoreIds: jest.fn() };

  const useCase = () => new GetSalesMetricsUseCase(repository as any, tenantRepository as any);
  const now = new Date('2026-11-29T11:00:00.000Z');
  const query = {
    store_id: 's1',
    from: '2026-11-29T03:00:00.000Z',
    to: '2026-11-30T03:00:00.000Z',
    tz: 'America/Argentina/Buenos_Aires',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    tenantRepository.isStoreOfTenant.mockResolvedValue(true);
    tenantRepository.allowedStoreIds.mockResolvedValue(null);
    repository.summary.mockResolvedValue(summary());
    repository.byDay.mockResolvedValue([]);
    repository.byHour.mockResolvedValue([]);
    repository.byOrigin.mockResolvedValue([]);
    repository.topProducts.mockResolvedValue([]);
    repository.byPaymentMethod.mockResolvedValue([]);
    repository.refundedTotal.mockResolvedValue('0.00');
    repository.pendingRefunds.mockResolvedValue(0);
  });

  it('debe fallar con INVALID_TIME_ZONE antes de consultar el local', async () => {
    await expectCode(useCase().execute('t1', { ...query, tz: 'Marte/Olympus' }, 'u1', now), BadRequestException, 'INVALID_TIME_ZONE');
    expect(tenantRepository.isStoreOfTenant).not.toHaveBeenCalled();
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe aceptar alias IANA validos que supportedValuesOf no lista', async () => {
    await expect(useCase().execute('t1', { ...query, tz: 'America/Buenos_Aires' }, 'u1', now)).resolves.toBeDefined();
  });

  it('debe fallar con INVALID_RANGE si from es igual o posterior a to', async () => {
    await expectCode(useCase().execute('t1', { ...query, to: query.from }, 'u1', now), BadRequestException, 'INVALID_RANGE');
    await expectCode(
      useCase().execute('t1', { ...query, from: '2026-11-30T03:00:00.000Z', to: '2026-11-29T03:00:00.000Z' }, 'u1', now),
      BadRequestException,
      'INVALID_RANGE',
    );
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe fallar con INVALID_RANGE si el rango supera 366 dias', async () => {
    await expectCode(
      useCase().execute('t1', { ...query, from: '2025-11-28T03:00:00.000Z', to: '2026-11-30T03:00:00.000Z' }, 'u1', now),
      BadRequestException,
      'INVALID_RANGE',
    );
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe permitir exactamente 366 dias', async () => {
    await expect(
      useCase().execute('t1', { ...query, from: '2025-11-29T03:00:00.000Z', to: '2026-11-30T03:00:00.000Z' }, 'u1', now),
    ).resolves.toBeDefined();
  });

  it('debe fallar con INVALID_RANGE si las fechas no son instantes validos', async () => {
    await expectCode(useCase().execute('t1', { ...query, from: 'ayer' }, 'u1', now), BadRequestException, 'INVALID_RANGE');
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
    tenantRepository.isStoreOfTenant.mockResolvedValue(false);

    await expectCode(useCase().execute('t1', query, 'u1', now), NotFoundException, 'STORE_NOT_FOUND');
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe ocultar con STORE_NOT_FOUND un local no asignado al empleado', async () => {
    tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

    await expectCode(useCase().execute('t1', query, 'u1', now), NotFoundException, 'STORE_NOT_FOUND');
    expect(repository.summary).not.toHaveBeenCalled();
  });

  it('debe comparar contra la misma porcion transcurrida del periodo anterior', async () => {
    repository.summary
      .mockResolvedValueOnce(summary({ orders: 4, revenue: '1000.00' }))
      .mockResolvedValueOnce(summary({ orders: 3, revenue: '700.00' }));

    const result = await useCase().execute('t1', query, 'u1', now);

    // len = 24 h, effectiveTo = now: ayer de 03:00 a 11:00.
    expect(repository.summary).toHaveBeenNthCalledWith(1, 't1', query);
    expect(repository.summary).toHaveBeenNthCalledWith(2, 't1', {
      store_id: 's1',
      from: '2026-11-28T03:00:00.000Z',
      to: '2026-11-28T11:00:00.000Z',
      tz: query.tz,
    });
    expect(result.summary).toEqual({ orders: 4, revenue: '1000.00', avg_ticket: null, cancelled: 0, total_orders: 0, cancellation_rate: null, delivery_seconds_avg: null });
    expect(result.previous).toEqual({ orders: 3, revenue: '700.00', avg_ticket: null, cancelled: 0, total_orders: 0, cancellation_rate: null, delivery_seconds_avg: null });
  });

  it('debe usar el periodo completo como anterior cuando ya termino', async () => {
    const past = {
      ...query,
      from: '2026-11-20T03:00:00.000Z',
      to: '2026-11-21T03:00:00.000Z',
    };

    await useCase().execute('t1', past, 'u1', now);

    expect(repository.summary).toHaveBeenNthCalledWith(2, 't1', {
      store_id: 's1',
      from: '2026-11-19T03:00:00.000Z',
      to: '2026-11-20T03:00:00.000Z',
      tz: query.tz,
    });
  });

  it('no debe invertir el periodo anterior cuando el rango pedido es futuro', async () => {
    const future = { ...query, from: '2026-12-01T03:00:00.000Z', to: '2026-12-02T03:00:00.000Z' };

    await useCase().execute('t1', future, 'u1', now);

    // effectiveTo se limita a from: el recorte anterior queda vacio, nunca al reves.
    const previousCall = repository.summary.mock.calls[1][1];
    expect(previousCall).toEqual({
      store_id: 's1',
      from: '2026-11-30T03:00:00.000Z',
      to: '2026-11-30T03:00:00.000Z',
      tz: query.tz,
    });
    expect(Date.parse(previousCall.to)).toBeGreaterThanOrEqual(Date.parse(previousCall.from));
  });

  it('debe devolver el periodo, los resumenes y los detalles del repositorio', async () => {
    repository.summary
      .mockResolvedValueOnce(summary({ orders: 2, revenue: '300.00', avg_ticket: '150.00', total_orders: 3, cancelled: 1, cancellation_rate: '0.3333', delivery_seconds_avg: 600 }))
      .mockResolvedValueOnce(summary());
    repository.byDay.mockResolvedValue([{ day: '2026-11-29', orders: 2, revenue: '300.00' }]);
    repository.byHour.mockResolvedValue([{ hour: 12, orders: 2, revenue: '300.00' }]);
    repository.byOrigin.mockResolvedValue([{ origin: 'qr', orders: 1, revenue: '100.00' }, { origin: 'no_qr', orders: 1, revenue: '200.00' }]);
    repository.topProducts.mockResolvedValue([{ product_name: 'Agua 500 ml', quantity: 4, revenue: '800.00' }]);
    repository.byPaymentMethod.mockResolvedValue([{ method: 'cash', orders: 2, revenue: '300.00' }]);
    repository.refundedTotal.mockResolvedValue('150.00');
    repository.pendingRefunds.mockResolvedValue(1);

    const result = await useCase().execute('t1', query, 'u1', now);

    expect(result).toEqual({
      period: { from: query.from, to: query.to, tz: query.tz },
      summary: summary({ orders: 2, revenue: '300.00', avg_ticket: '150.00', total_orders: 3, cancelled: 1, cancellation_rate: '0.3333', delivery_seconds_avg: 600 }),
      previous: summary(),
      by_day: [{ day: '2026-11-29', orders: 2, revenue: '300.00' }],
      by_hour: [{ hour: 12, orders: 2, revenue: '300.00' }],
      by_origin: [{ origin: 'qr', orders: 1, revenue: '100.00' }, { origin: 'no_qr', orders: 1, revenue: '200.00' }],
      top_products: [{ product_name: 'Agua 500 ml', quantity: 4, revenue: '800.00' }],
      by_payment_method: [{ method: 'cash', orders: 2, revenue: '300.00' }],
      refunded_total: '150.00',
      pending_refunds: 1,
    });
  });

  it('debe calcular los detalles solo sobre el periodo pedido', async () => {
    await useCase().execute('t1', query, 'u1', now);

    for (const detail of [repository.byDay, repository.byHour, repository.byOrigin, repository.topProducts, repository.byPaymentMethod, repository.refundedTotal]) {
      expect(detail).toHaveBeenCalledTimes(1);
      expect(detail).toHaveBeenCalledWith('t1', query);
    }
  });

  it('debe contar los pendientes de reembolso del local sin filtro de periodo', async () => {
    await useCase().execute('t1', query, 'u1', now);

    expect(repository.pendingRefunds).toHaveBeenCalledTimes(1);
    expect(repository.pendingRefunds).toHaveBeenCalledWith('t1', query.store_id);
  });
});
