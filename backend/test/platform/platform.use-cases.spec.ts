import { ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { GetPlatformMetricsUseCase } from 'src/platform/application/get-platform-metrics.use-case';
import { GetTenantSummaryUseCase } from 'src/platform/application/get-tenant-summary.use-case';
import { ListPlatformUsersUseCase } from 'src/platform/application/list-users.use-case';
import { ResetUserPasswordUseCase } from 'src/platform/application/reset-user-password.use-case';
import { StartSupportUseCase } from 'src/platform/application/start-support.use-case';

const tenant = { tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true, created_at: new Date() };
const ACTOR = 'root-1';

describe('Platform use cases', () => {
  const platformRepository = { tenantSummary: jest.fn(), listUsers: jest.fn(), metrics: jest.fn() };
  const tenantRepository = { findById: jest.fn() };
  const auditRepository = { record: jest.fn() };
  const userRepository = { getById: jest.fn(), updatePasswordHash: jest.fn() };
  const roleRepository = { isRoot: jest.fn() };
  const passwordHasher = { hash: jest.fn() };
  const unitOfWork = { run: jest.fn((work: (tx: string) => Promise<unknown>) => work('tx')) };

  beforeEach(() => {
    jest.clearAllMocks();
    auditRepository.record.mockResolvedValue(undefined);
  });

  describe('GetTenantSummary', () => {
    const useCase = () => new GetTenantSummaryUseCase(platformRepository as any);

    it('devuelve el detalle del comercio', async () => {
      platformRepository.tenantSummary.mockResolvedValue({ ...tenant, stores: [], members: [], last_order_at: null });

      await expect(useCase().execute('t1')).resolves.toMatchObject({ tenant_id: 't1' });
      expect(platformRepository.tenantSummary).toHaveBeenCalledWith('t1');
    });

    it('404 TENANT_NOT_FOUND si no existe', async () => {
      platformRepository.tenantSummary.mockResolvedValue(null);

      const error = await useCase().execute('t1').catch((e) => e);

      expect(error).toBeInstanceOf(NotFoundException);
      expect(error.getResponse()).toMatchObject({ code: 'TENANT_NOT_FOUND' });
    });
  });

  describe('StartSupport', () => {
    const useCase = () => new StartSupportUseCase(tenantRepository as any, auditRepository as any);

    it('audita support_session_started sobre el comercio', async () => {
      tenantRepository.findById.mockResolvedValue(tenant);

      await useCase().execute('t1', ACTOR);

      expect(auditRepository.record).toHaveBeenCalledWith({
        actor_user_id: ACTOR,
        tenant_id: 't1',
        action: 'support_session_started',
        target: 'tenant:acme',
        metadata: {},
      });
    });

    it('404 TENANT_NOT_FOUND si no existe', async () => {
      tenantRepository.findById.mockResolvedValue(null);

      const error = await useCase().execute('t1', ACTOR).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'TENANT_NOT_FOUND' });
      expect(auditRepository.record).not.toHaveBeenCalled();
    });

    it('503 TENANT_SUSPENDED si el comercio esta suspendido', async () => {
      tenantRepository.findById.mockResolvedValue({ ...tenant, is_active: false });

      const error = await useCase().execute('t1', ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error.getResponse()).toMatchObject({ code: 'TENANT_SUSPENDED' });
      expect(auditRepository.record).not.toHaveBeenCalled();
    });

    it('propaga el fallo de la auditoria', async () => {
      tenantRepository.findById.mockResolvedValue(tenant);
      auditRepository.record.mockRejectedValue(new Error('audit down'));

      await expect(useCase().execute('t1', ACTOR)).rejects.toThrow('audit down');
    });
  });

  describe('ListPlatformUsers', () => {
    it('devuelve todos los usuarios con sus comercios', async () => {
      const users = [{ user_id: 'u1', email: 'a@b.c', tenants: [] }];
      platformRepository.listUsers.mockResolvedValue(users);

      await expect(new ListPlatformUsersUseCase(platformRepository as any).execute()).resolves.toEqual(users);
    });
  });

  describe('ResetUserPassword', () => {
    const useCase = () => new ResetUserPasswordUseCase(
      userRepository as any,
      roleRepository as any,
      passwordHasher as any,
      auditRepository as any,
      unitOfWork as any,
    );

    beforeEach(() => {
      userRepository.getById.mockResolvedValue({ user_id: 'u2', email: 'dueno@acme.com' });
      userRepository.updatePasswordHash.mockResolvedValue(true);
      roleRepository.isRoot.mockResolvedValue(false);
      passwordHasher.hash.mockResolvedValue('new-hash');
    });

    it('hashea la contrasena temporal y actualiza en una transaccion', async () => {
      const result = await useCase().execute('u2', 'Temporal!1', ACTOR);

      expect(passwordHasher.hash).toHaveBeenCalledWith('Temporal!1');
      expect(userRepository.updatePasswordHash).toHaveBeenCalledWith('u2', 'new-hash', 'tx');
      expect(result).toEqual({ user_id: 'u2', email: 'dueno@acme.com' });
    });

    it('audita user.reset_password sin guardar la contrasena ni el hash', async () => {
      await useCase().execute('u2', 'Temporal!1', ACTOR);

      const entry = auditRepository.record.mock.calls[0][0];
      expect(entry).toEqual({
        actor_user_id: ACTOR,
        tenant_id: null,
        action: 'user.reset_password',
        target: 'user:dueno@acme.com',
        metadata: { user_id: 'u2' },
      });
      expect(JSON.stringify(entry)).not.toContain('Temporal!1');
      expect(JSON.stringify(entry)).not.toContain('new-hash');
    });

    it('404 USER_NOT_FOUND si el usuario no existe', async () => {
      userRepository.getById.mockResolvedValue(null);

      const error = await useCase().execute('u2', 'Temporal!1', ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(NotFoundException);
      expect(error.getResponse()).toMatchObject({ code: 'USER_NOT_FOUND' });
      expect(passwordHasher.hash).not.toHaveBeenCalled();
    });

    it('403 USER_IS_ROOT: no se resetea la contrasena de un root', async () => {
      roleRepository.isRoot.mockResolvedValue(true);

      const error = await useCase().execute('u2', 'Temporal!1', ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error.getResponse()).toMatchObject({ code: 'USER_IS_ROOT' });
      expect(passwordHasher.hash).not.toHaveBeenCalled();
      expect(auditRepository.record).not.toHaveBeenCalled();
    });

    it('propaga el fallo de la auditoria', async () => {
      auditRepository.record.mockRejectedValue(new Error('audit down'));

      await expect(useCase().execute('u2', 'Temporal!1', ACTOR)).rejects.toThrow('audit down');
    });
  });

  describe('GetPlatformMetrics', () => {
    const useCase = () => new GetPlatformMetricsUseCase(platformRepository as any);
    const query = { from: '2026-11-29T03:00:00.000Z', to: '2026-11-30T03:00:00.000Z' };
    const summary = {
      active_tenants: 2, suspended_tenants: 1, total_stores: 5, orders: 10, revenue: '1000.00', avg_ticket: '100.00',
    };

    it('devuelve periodo, resumen y comercios con dias sin pedidos', async () => {
      platformRepository.metrics.mockResolvedValue({
        summary,
        tenants: [
          { tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true, stores: 2, orders: 4, revenue: '500.00', last_order_at: new Date('2026-11-20T12:00:00.000Z') },
          { tenant_id: 't2', name: 'Globex', slug: 'globex', is_active: false, stores: 0, orders: 0, revenue: '0.00', last_order_at: null },
        ],
      });

      const result = await useCase().execute(query, new Date('2026-11-29T12:00:00.000Z'));

      expect(platformRepository.metrics).toHaveBeenCalledWith({ from: query.from, to: query.to });
      expect(result.period).toEqual({ from: query.from, to: query.to });
      expect(result.summary).toEqual(summary);
      expect(result.tenants[0].days_since_last_order).toBe(9);
      expect(result.tenants[1].days_since_last_order).toBeNull();
    });

    it('nunca devuelve dias negativos si el ultimo pedido es del futuro', async () => {
      platformRepository.metrics.mockResolvedValue({
        summary,
        tenants: [{ tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true, stores: 1, orders: 1, revenue: '10.00', last_order_at: new Date('2026-12-05T12:00:00.000Z') }],
      });

      const result = await useCase().execute(query, new Date('2026-11-29T12:00:00.000Z'));

      expect(result.tenants[0].days_since_last_order).toBe(0);
    });

    it('normaliza el periodo a UTC con offset explicito', async () => {
      platformRepository.metrics.mockResolvedValue({ summary, tenants: [] });

      const result = await useCase().execute(
        { from: '2026-11-29T00:00:00+01:00', to: '2026-11-30T00:00:00+01:00' },
        new Date('2026-11-29T12:00:00.000Z'),
      );

      expect(result.period).toEqual({ from: '2026-11-28T23:00:00.000Z', to: '2026-11-29T23:00:00.000Z' });
    });

    it('400 INVALID_RANGE con rango invertido o mayor a 366 dias', async () => {
      for (const bad of [
        { from: '2026-11-30T00:00:00.000Z', to: '2026-11-29T00:00:00.000Z' },
        { from: '2026-11-30T00:00:00.000Z', to: '2026-11-30T00:00:00.000Z' },
        { from: '2025-11-01T00:00:00.000Z', to: '2026-11-30T00:00:00.000Z' },
      ]) {
        const error = await useCase().execute(bad).catch((e) => e);

        expect(error.getResponse()).toMatchObject({ code: 'INVALID_RANGE' });
      }
      expect(platformRepository.metrics).not.toHaveBeenCalled();
    });
  });
});
