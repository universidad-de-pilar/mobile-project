import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { TenantMiddleware } from 'src/tenants/api/tenant.middleware';

describe('TenantMiddleware', () => {
  const repository = { findBySlug: jest.fn() };
  const middleware = new TenantMiddleware(repository as any);
  const tenant = { tenant_id: 't1', slug: 'local1', name: 'Local 1', is_active: true };

  const run = async (headers: Record<string, string> = {}, path = '/stores') => {
    const req: any = { headers: { ...headers }, originalUrl: path };
    const next = jest.fn();
    await middleware.use(req, {} as any, next);
    return { req, next };
  };

  beforeEach(() => jest.clearAllMocks());

  it('resolves the tenant from X-Tenant-Slug', async () => {
    repository.findBySlug.mockResolvedValue(tenant);
    const { req, next } = await run({ 'x-tenant-slug': 'local1' });
    expect(repository.findBySlug).toHaveBeenCalledWith('local1');
    expect(req.tenant).toBe(tenant);
    expect(next).toHaveBeenCalled();
  });

  it.each([
    ['no header', {}],
    ['reserved slug in header', { 'x-tenant-slug': 'www' }],
    ['invalid slug in header', { 'x-tenant-slug': 'Bad_Slug' }],
  ])('404 TENANT_NOT_FOUND: %s (no lookup)', async (_n, headers) => {
    await expect(run({ host: 'local1.localhost:3000', ...headers })).rejects.toMatchObject({
      response: { code: 'TENANT_NOT_FOUND' },
    });
    expect(repository.findBySlug).not.toHaveBeenCalled();
  });

  it('404 TENANT_NOT_FOUND when the tenant does not exist', async () => {
    repository.findBySlug.mockResolvedValue(null);
    await expect(run({ 'x-tenant-slug': 'nope' })).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('suspended tenant (is_active = false)', () => {
    beforeEach(() => repository.findBySlug.mockResolvedValue({ ...tenant, is_active: false }));

    it.each(['/stores', '/public/stores/x/catalog', '/orders', '/auth/login', '/auth/register'])(
      '503 TENANT_SUSPENDED on %s',
      async (path) => {
        const error = await run({ 'x-tenant-slug': 'local1' }, path).catch((e) => e);
        expect(error).toBeInstanceOf(ServiceUnavailableException);
        expect(error.getResponse()).toMatchObject({ statusCode: 503, code: 'TENANT_SUSPENDED' });
      },
    );

    it('the admin context is unaffected', async () => {
      const { req, next } = await run({ 'x-tenant-slug': 'admin' }, '/tenants');
      expect(req.platformAdmin).toBe(true);
      expect(next).toHaveBeenCalled();
    });
  });

  describe('admin context', () => {
    it('flags the platform context without a tenant lookup', async () => {
      const { req, next } = await run({ 'x-tenant-slug': 'admin' }, '/tenants');
      expect(req.platformAdmin).toBe(true);
      expect(req.tenant).toBeUndefined();
      expect(repository.findBySlug).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
    });

    it.each(['/auth/register', '/me', '/tenants', '/tenants/abc?x=1'])('allows %s', async (path) => {
      const { req } = await run({ 'x-tenant-slug': 'admin' }, path);
      expect(req.platformAdmin).toBe(true);
    });

    it.each([
      '/users',
      '/users/6a1c1c1e-1f2a-4b3c-9d4e-5f60718293a4/reset-password',
      '/audit?page=1&limit=20',
      '/audit',
      '/metrics/platform?from=2026-11-29T00:00:00Z&to=2026-11-30T00:00:00Z',
    ])('allows the root panel route %s', async (path) => {
      const { req, next } = await run({ 'x-tenant-slug': 'admin' }, path);
      expect(req.platformAdmin).toBe(true);
      expect(next).toHaveBeenCalled();
    });

    it.each(['/stores', '/public/stores/x/catalog', '/orders', '/tenantsx', '/usersx', '/auditx', '/metrics', '/metrics/orders', '/metrics/platforms', '/media/a.png'])(
      '404 TENANT_NOT_FOUND on %s (no leak of tenant-scoped routes)',
      async (path) => {
        await expect(run({ 'x-tenant-slug': 'admin' }, path)).rejects.toMatchObject({
          response: { code: 'TENANT_NOT_FOUND' },
        });
      },
    );
  });

  describe('auth routes', () => {
    it('go through without a tenant when the header does not resolve one', async () => {
      repository.findBySlug.mockResolvedValue(null);
      const { req, next } = await run({ 'x-tenant-slug': 'nope' }, '/auth/login');
      expect(req.tenant).toBeUndefined();
      expect(req.platformAdmin).toBeUndefined();
      expect(next).toHaveBeenCalled();
    });
  });

  describe('self routes', () => {
    it.each(['/me/tenants', '/me/tenants?fresh=1'])('allows %s without a header', async (path) => {
      const { req, next } = await run({}, path);
      expect(req.tenant).toBeUndefined();
      expect(repository.findBySlug).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
    });

    it('404 TENANT_NOT_FOUND on /me without a header', async () => {
      await expect(run({}, '/me')).rejects.toMatchObject({
        response: { code: 'TENANT_NOT_FOUND' },
      });
    });
  });

  describe('Mercado Pago webhook', () => {
    it.each(['/webhooks/mercadopago', '/webhooks/mercadopago?data.id=ORD1&type=order'])(
      'goes through without a tenant on %s',
      async (path) => {
        const { req, next } = await run({}, path);
        expect(req.tenant).toBeUndefined();
        expect(repository.findBySlug).not.toHaveBeenCalled();
        expect(next).toHaveBeenCalled();
      },
    );

    it('does not exempt other webhook-like routes', async () => {
      await expect(run({}, '/webhooks/mercadopagox')).rejects.toMatchObject({
        response: { code: 'TENANT_NOT_FOUND' },
      });
    });
  });
});
