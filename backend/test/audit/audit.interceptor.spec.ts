import { lastValueFrom, of, throwError } from 'rxjs';
import { AuditInterceptor } from 'src/audit/api/audit.interceptor';

const contextFor = (request: any) => ({ switchToHttp: () => ({ getRequest: () => request }) }) as any;

const tenantRequest = (overrides: Record<string, unknown> = {}) => ({
  method: 'PATCH',
  originalUrl: '/products/abc?x=1',
  tenant: { tenant_id: 't1', slug: 'local1', name: 'Local 1', is_active: true },
  user: { sub: 'u1' },
  ...overrides,
});

describe('AuditInterceptor', () => {
  const auditRepository = { record: jest.fn() };
  const roleRepository = { isRoot: jest.fn() };
  const interceptor = new AuditInterceptor(auditRepository as any, roleRepository as any);

  const run = (request: any, data: unknown = { ok: true }) =>
    lastValueFrom(interceptor.intercept(contextFor(request), { handle: () => of(data) }));

  beforeEach(() => {
    jest.clearAllMocks();
    auditRepository.record.mockResolvedValue(undefined);
  });

  it('registra la escritura del root dentro de un tenant, sin query string', async () => {
    roleRepository.isRoot.mockResolvedValue(true);

    await run(tenantRequest());

    expect(roleRepository.isRoot).toHaveBeenCalledWith('u1');
    expect(auditRepository.record).toHaveBeenCalledWith({
      actor_user_id: 'u1',
      tenant_id: 't1',
      action: 'PATCH /products/abc',
      target: '/products/abc',
      metadata: {},
    });
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('audita el metodo %s', async (method) => {
    roleRepository.isRoot.mockResolvedValue(true);

    await run(tenantRequest({ method, originalUrl: '/orders' }));

    expect(auditRepository.record).toHaveBeenCalledWith(expect.objectContaining({ action: `${method} /orders` }));
  });

  it('ignora al owner: no es root', async () => {
    roleRepository.isRoot.mockResolvedValue(false);

    await run(tenantRequest());

    expect(auditRepository.record).not.toHaveBeenCalled();
  });

  it('ignora las lecturas', async () => {
    roleRepository.isRoot.mockResolvedValue(true);

    await run(tenantRequest({ method: 'GET', originalUrl: '/orders' }));

    expect(roleRepository.isRoot).not.toHaveBeenCalled();
    expect(auditRepository.record).not.toHaveBeenCalled();
  });

  it('ignora el contexto admin de la plataforma (sin tenant)', async () => {
    roleRepository.isRoot.mockResolvedValue(true);

    await run(tenantRequest({ tenant: undefined, originalUrl: '/tenants' }));

    expect(auditRepository.record).not.toHaveBeenCalled();
  });

  it('ignora las peticiones sin usuario autenticado', async () => {
    roleRepository.isRoot.mockResolvedValue(true);

    await run(tenantRequest({ user: undefined }));

    expect(auditRepository.record).not.toHaveBeenCalled();
  });

  it('no audita cuando la respuesta es un error', async () => {
    roleRepository.isRoot.mockResolvedValue(true);

    const result = lastValueFrom(
      interceptor.intercept(contextFor(tenantRequest()), { handle: () => throwError(() => new Error('boom')) }),
    );

    await expect(result).rejects.toThrow('boom');
    expect(auditRepository.record).not.toHaveBeenCalled();
  });

  it('propaga el fallo de la auditoria para que la respuesta no salga como exitosa', async () => {
    roleRepository.isRoot.mockResolvedValue(true);
    auditRepository.record.mockRejectedValue(new Error('audit down'));

    await expect(run(tenantRequest())).rejects.toThrow('audit down');
  });

  it('devuelve el cuerpo original cuando la auditoria sale bien', async () => {
    roleRepository.isRoot.mockResolvedValue(true);
    const data = { tenant_id: 't1' };

    await expect(run(tenantRequest(), data)).resolves.toEqual(data);
  });
});
