import { ConflictException, NotFoundException } from '@nestjs/common';
import { ChangeOrderStatusUseCase } from 'src/orders/application/change-order-status.use-case';
import { GetOrderTrackingUseCase } from 'src/orders/application/get-order-tracking.use-case';
import { GetOrderUseCase } from 'src/orders/application/get-order.use-case';
import { ListOrdersUseCase } from 'src/orders/application/list-orders.use-case';
import { PublicOrderTrackingController } from 'src/orders/api/public-order-tracking.controller';

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  expect(error.getResponse()).toMatchObject({ code });
};

const payment = (status: string | null = null) => ({
  method: status ? 'cash' : null, status, confirmed_at: null, confirmed_by: null, refunded_at: null, refunded_by: null,
});

describe('Orders admin use cases', () => {
  const orderRepository = {
    list: jest.fn(), listBoard: jest.fn(), findById: jest.fn(), findTracking: jest.fn(), changeStatus: jest.fn(),
  };
  const tenantRepository = { isStoreOfTenant: jest.fn(), allowedStoreIds: jest.fn() };
  const tx = { query: jest.fn() };
  const unitOfWork = { run: jest.fn((work: any) => work(tx)) };
  const paymentRepository = { findOrderPayment: jest.fn(), markToRefund: jest.fn() };
  const chargeRepository = { findByOrderId: jest.fn(), updateStatus: jest.fn(), appendEvent: jest.fn() };
  const mercadoPagoClient = { cancelOrder: jest.fn() };
  const mercadoPagoTokens = { getAccessToken: jest.fn(), markDisconnected: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    tenantRepository.isStoreOfTenant.mockResolvedValue(true);
    tenantRepository.allowedStoreIds.mockResolvedValue(null);
    paymentRepository.findOrderPayment.mockResolvedValue({ store_id: 's1', payment_method: null, payment_status: null });
    chargeRepository.findByOrderId.mockResolvedValue(null);
    chargeRepository.updateStatus.mockResolvedValue(true);
    chargeRepository.appendEvent.mockResolvedValue(undefined);
    mercadoPagoTokens.getAccessToken.mockResolvedValue('token');
    mercadoPagoTokens.markDisconnected.mockResolvedValue(undefined);
  });

  describe('ListOrdersUseCase', () => {
    const useCase = () => new ListOrdersUseCase(orderRepository as any, tenantRepository as any);

    it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
      tenantRepository.isStoreOfTenant.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', { store_id: 's1' }, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(orderRepository.list).not.toHaveBeenCalled();
    });

    it('debe ocultar con STORE_NOT_FOUND un local no asignado al empleado', async () => {
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', { store_id: 's1' }, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(orderRepository.list).not.toHaveBeenCalled();
    });

    it('debe usar page 1 y limit 20 por defecto y devolver data con meta', async () => {
      orderRepository.list.mockResolvedValue({ rows: [{ order_id: 'o1' }], total: 1 });

      const result = await useCase().execute('t1', { store_id: 's1' }, 'u1');

      expect(orderRepository.list).toHaveBeenCalledWith('t1', {
        store_id: 's1', status: undefined, payment_status: undefined, from: undefined, to: undefined, offset: 0, limit: 20,
      });
      expect(result).toEqual({ data: [{ order_id: 'o1' }], meta: { page: 1, limit: 20, total: 1 } });
    });

    it('debe pasar los filtros (incluido payment_status) y calcular el offset de la pagina', async () => {
      orderRepository.list.mockResolvedValue({ rows: [], total: 0 });

      const result = await useCase().execute('t1', {
        store_id: 's1', status: 'lista', payment_status: 'a_reembolsar',
        from: '2026-11-01T00:00:00.000Z', to: '2026-11-02T00:00:00.000Z', page: 3, limit: 10,
      }, 'u1');

      expect(orderRepository.list).toHaveBeenCalledWith('t1', {
        store_id: 's1', status: 'lista', payment_status: 'a_reembolsar',
        from: '2026-11-01T00:00:00.000Z', to: '2026-11-02T00:00:00.000Z', offset: 20, limit: 10,
      });
      expect(result).toEqual({ data: [], meta: { page: 3, limit: 10, total: 0 } });
    });

    it('debe devolver el tablero activo ignorando filtros y paginacion', async () => {
      const rows = [{ order_id: 'o1', items: [] }];
      orderRepository.listBoard.mockResolvedValue({ rows, older_active_count: 4 });

      const result = await useCase().execute('t1', {
        store_id: 's1', view: 'board', status: 'cancelada', payment_status: 'confirmado',
        from: '2026-11-01T00:00:00.000Z', to: '2026-11-02T00:00:00.000Z', page: 3, limit: 10,
      }, 'u1');

      expect(orderRepository.listBoard).toHaveBeenCalledWith('t1', 's1');
      expect(orderRepository.list).not.toHaveBeenCalled();
      expect(result).toEqual({ data: rows, meta: { total: 1, older_active_count: 4 } });
    });

    it('debe aplicar los mismos controles de local al tablero', async () => {
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', { store_id: 's1', view: 'board' }, 'u1'), NotFoundException, 'STORE_NOT_FOUND');
      expect(orderRepository.listBoard).not.toHaveBeenCalled();
    });
  });

  describe('GetOrderTrackingUseCase', () => {
    const useCase = () => new GetOrderTrackingUseCase(orderRepository as any);

    it('debe fallar con ORDER_NOT_FOUND si no existe, es de otro tenant o vencio', async () => {
      orderRepository.findTracking.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'o1'), NotFoundException, 'ORDER_NOT_FOUND');
      expect(orderRepository.findTracking).toHaveBeenCalledWith('t1', 'o1');
    });

    it('debe devolver solo los datos publicos de seguimiento', async () => {
      const tracking = {
        order_number: 12, status: 'en_preparacion', delivery_mode: 'en_el_local', table_number: 'Mesa 2',
        store: { name: 'Palermo', slug: 'palermo' }, tenant: { name: 'UNPILAR' },
      };
      orderRepository.findTracking.mockResolvedValue(tracking);

      await expect(useCase().execute('t1', 'o1')).resolves.toEqual(tracking);
    });

    it('el controller publico responde sin sesion y con Cache-Control no-store', async () => {
      orderRepository.findTracking.mockResolvedValue({
        order_number: 12, status: 'generada', delivery_mode: 'retiro', table_number: null,
        store: { name: 'Palermo', slug: 'palermo' }, tenant: { name: 'UNPILAR' },
      });
      const controller = new PublicOrderTrackingController(useCase());
      const res = { setHeader: jest.fn() };

      const result = await controller.get({ tenant_id: 't1' } as any, 'o1', res as any);

      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(result).toMatchObject({ order_number: 12, status: 'generada' });
    });
  });

  describe('GetOrderUseCase', () => {
    const useCase = () => new GetOrderUseCase(orderRepository as any, tenantRepository as any);

    it('debe fallar con ORDER_NOT_FOUND si no existe o es de otro tenant', async () => {
      orderRepository.findById.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'o1', 'u1'), NotFoundException, 'ORDER_NOT_FOUND');
      expect(orderRepository.findById).toHaveBeenCalledWith('t1', 'o1');
    });

    it('debe ocultar con ORDER_NOT_FOUND la orden de un local no asignado al empleado', async () => {
      orderRepository.findById.mockResolvedValue({ order_id: 'o1', store_id: 's1', items: [] });
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', 'o1', 'u1'), NotFoundException, 'ORDER_NOT_FOUND');
    });

    it('debe devolver el detalle de la orden', async () => {
      orderRepository.findById.mockResolvedValue({ order_id: 'o1', items: [] });

      await expect(useCase().execute('t1', 'o1', 'u1')).resolves.toEqual({ order_id: 'o1', items: [] });
    });
  });

  describe('ChangeOrderStatusUseCase', () => {
    const useCase = () => new ChangeOrderStatusUseCase(
      orderRepository as any, tenantRepository as any, unitOfWork as any, paymentRepository as any,
      chargeRepository as any, mercadoPagoClient as any, mercadoPagoTokens as any,
    );

    it('debe fallar con ORDER_NOT_FOUND si no existe', async () => {
      orderRepository.findById.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'o1', 'u1', 'en_preparacion'), NotFoundException, 'ORDER_NOT_FOUND');
      expect(orderRepository.changeStatus).not.toHaveBeenCalled();
      expect(unitOfWork.run).not.toHaveBeenCalled();
    });

    it('debe ocultar con ORDER_NOT_FOUND la orden de un local no asignado al empleado', async () => {
      orderRepository.findById.mockResolvedValue({ order_id: 'o1', store_id: 's1', status: 'generada' });
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute('t1', 'o1', 'u1', 'en_preparacion'), NotFoundException, 'ORDER_NOT_FOUND');
      expect(orderRepository.changeStatus).not.toHaveBeenCalled();
    });

    it('debe rechazar una transicion invalida sin abrir la transaccion', async () => {
      orderRepository.findById.mockResolvedValue({ order_id: 'o1', status: 'entregada' });

      await expectCode(useCase().execute('t1', 'o1', 'u1', 'generada'), ConflictException, 'INVALID_STATUS_TRANSITION');
      expect(orderRepository.changeStatus).not.toHaveBeenCalled();
      expect(unitOfWork.run).not.toHaveBeenCalled();
    });

    it('debe cambiar el estado dentro de la transaccion y devolver la orden actualizada', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', payment: payment() })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'en_preparacion', total: '100.00', payment: payment() });
      orderRepository.changeStatus.mockResolvedValue(true);

      const result = await useCase().execute('t1', 'o1', 'u1', 'en_preparacion');

      expect(unitOfWork.run).toHaveBeenCalledTimes(1);
      expect(paymentRepository.findOrderPayment).toHaveBeenCalledWith('t1', 'o1', tx);
      expect(orderRepository.changeStatus).toHaveBeenCalledWith('t1', 'o1', 'generada', 'en_preparacion', 'u1', tx);
      expect(paymentRepository.markToRefund).not.toHaveBeenCalled();
      expect(result).toMatchObject({ order_id: 'o1', status: 'en_preparacion', refund_amount: null });
    });

    it('debe responder 409 con el estado actual si otro cambio gano la carrera', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', payment: payment() })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'en_preparacion' });
      orderRepository.changeStatus.mockResolvedValue(false);

      const error: any = await useCase().execute('t1', 'o1', 'u1', 'en_preparacion').catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'INVALID_STATUS_TRANSITION',
        details: { from: 'en_preparacion', to: 'en_preparacion', allowed: ['lista', 'cancelada'] },
      });
      expect(orderRepository.findById).toHaveBeenLastCalledWith('t1', 'o1', tx);
    });

    it('debe pasar a a_reembolsar una orden cobrada al cancelarla y devolver el monto', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('confirmado') })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment('a_reembolsar') });
      orderRepository.changeStatus.mockResolvedValue(true);
      paymentRepository.findOrderPayment.mockResolvedValue({ store_id: 's1', payment_method: 'cash', payment_status: 'confirmado' });
      paymentRepository.markToRefund.mockResolvedValue(true);

      const result: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada');

      expect(paymentRepository.markToRefund).toHaveBeenCalledWith('t1', 'o1', tx);
      expect(result.refund_amount).toBe('100.00');
    });

    it('debe revertir la cancelacion y responder 409 si markToRefund no afecta filas', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('confirmado') });
      orderRepository.changeStatus.mockResolvedValue(true);
      paymentRepository.findOrderPayment.mockResolvedValue({ store_id: 's1', payment_method: 'cash', payment_status: 'confirmado' });
      paymentRepository.markToRefund.mockResolvedValue(false);

      const error: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada').catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'INVALID_PAYMENT_TRANSITION',
        details: { from: 'confirmado', to: 'a_reembolsar' },
      });
      expect(paymentRepository.markToRefund).toHaveBeenCalledWith('t1', 'o1', tx);
    });

    it('debe dejar pendiente el pago de una orden no cobrada al cancelarla, sin reembolso', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('pendiente') })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment('pendiente') });
      orderRepository.changeStatus.mockResolvedValue(true);
      paymentRepository.findOrderPayment.mockResolvedValue({ store_id: 's1', payment_method: 'cash', payment_status: 'pendiente' });

      const result: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada');

      expect(paymentRepository.markToRefund).not.toHaveBeenCalled();
      expect(result.refund_amount).toBeNull();
      expect(result.payment.status).toBe('pendiente');
    });

    it('debe cancelar el cobro pendiente en Mercado Pago despues del commit', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('pendiente') })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment('pendiente') });
      orderRepository.changeStatus.mockResolvedValue(true);
      paymentRepository.findOrderPayment.mockResolvedValue({ store_id: 's1', payment_method: 'mercadopago', payment_status: 'pendiente' });
      chargeRepository.findByOrderId.mockResolvedValue({
        charge_id: 'c1', status: 'pendiente', mp_order_id: 'ORDTST1', order_id: 'o1', tenant_id: 't1',
      });
      mercadoPagoClient.cancelOrder.mockResolvedValue({ id: 'ORDTST1', status: 'canceled', status_detail: 'canceled_transaction' });

      const result: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada');

      expect(mercadoPagoClient.cancelOrder).toHaveBeenCalledWith('ORDTST1', 'token', expect.any(String));
      expect(chargeRepository.updateStatus).toHaveBeenCalledWith('c1', 'cancelado');
      expect(chargeRepository.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
        charge_id: 'c1', event_type: 'cancel', mp_status: 'canceled', mp_payment_id: null,
      }));
      expect(result.refund_amount).toBeNull();
    });

    it('no debe revertir la cancelacion si Mercado Pago rechaza el cancel', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('pendiente') })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment('pendiente') });
      orderRepository.changeStatus.mockResolvedValue(true);
      chargeRepository.findByOrderId.mockResolvedValue({
        charge_id: 'c1', status: 'pendiente', mp_order_id: 'ORDTST1', order_id: 'o1', tenant_id: 't1',
      });
      mercadoPagoClient.cancelOrder.mockRejectedValue(new Error('MP caido'));

      const result: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada');

      expect(result).toMatchObject({ status: 'cancelada', refund_amount: null });
      expect(chargeRepository.updateStatus).not.toHaveBeenCalled();
      // D8: el cancel fallido deja su evento de auditoria sin secretos.
      expect(chargeRepository.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
        charge_id: 'c1',
        event_type: 'cancel',
        mp_status: null,
        mp_payment_id: null,
        mp_response_json: { error: 'unexpected' },
      }));
    });

    it('no debe romper la cancelacion si tambien falla la auditoria del cancel (D8)', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment('pendiente') })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment('pendiente') });
      orderRepository.changeStatus.mockResolvedValue(true);
      chargeRepository.findByOrderId.mockResolvedValue({
        charge_id: 'c1', status: 'pendiente', mp_order_id: 'ORDTST1', order_id: 'o1', tenant_id: 't1',
      });
      mercadoPagoClient.cancelOrder.mockRejectedValue(new Error('MP caido'));
      chargeRepository.appendEvent.mockRejectedValue(new Error('db down'));

      await expect(useCase().execute('t1', 'o1', 'u1', 'cancelada')).resolves.toMatchObject({ status: 'cancelada' });
    });

    it('debe cancelar una orden anterior a la funcionalidad (pago NULL) sin acciones de pago', async () => {
      orderRepository.findById
        .mockResolvedValueOnce({ order_id: 'o1', status: 'generada', total: '100.00', payment: payment() })
        .mockResolvedValueOnce({ order_id: 'o1', status: 'cancelada', total: '100.00', payment: payment() });
      orderRepository.changeStatus.mockResolvedValue(true);

      const result: any = await useCase().execute('t1', 'o1', 'u1', 'cancelada');

      expect(paymentRepository.markToRefund).not.toHaveBeenCalled();
      expect(result.refund_amount).toBeNull();
      expect(result.payment.status).toBeNull();
    });
  });
});
