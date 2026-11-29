import { tenantFromPath } from './tenant';

describe('tenantFromPath', () => {
  it('toma el primer segmento de la ruta', () => {
    expect(tenantFromPath('/local1/palermo')).toBe('local1');
    expect(tenantFromPath('/local1/')).toBe('local1');
    expect(tenantFromPath('/local1')).toBe('local1');
  });

  it('trata /admin como el panel de plataforma', () => {
    expect(tenantFromPath('/admin')).toBe('admin');
    expect(tenantFromPath('/admin/login')).toBe('admin');
  });

  it('normaliza mayúsculas en la ruta, como hacía el host', () => {
    expect(tenantFromPath('/Local1')).toBe('local1');
    expect(tenantFromPath('/Demo/admin')).toBe('demo');
    expect(tenantFromPath('/Admin')).toBe('admin');
  });

  it.each([
    '/',
    '/assets/x',
    '/inspector',
    '/manifest',
    '/public',
    '/expo-dev-plugins',
    '/screen',
    '/Screen',
    '/ASSETS',
    '/_expo/x',
    '/www/palermo',
    '/ab',
    '/-abc',
  ])('devuelve null para %s', (pathname) => {
    expect(tenantFromPath(pathname)).toBeNull();
  });
});

// La web se resuelve por mocking de Platform y window; el nativo, sin ruta.
function withPlatform(os: string, pathname?: string) {
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  const globals = globalThis as { window?: unknown };
  if (pathname === undefined) delete globals.window;
  else globals.window = { location: { pathname } };
  let tenant!: typeof import('./tenant');
  jest.isolateModules(() => {
    tenant = jest.requireActual<typeof import('./tenant')>('./tenant');
  });
  return { ...tenant, cleanup: () => delete globals.window };
}

describe('resolveTenantSlug', () => {
  it('en web sale de la ruta', () => {
    const { resolveTenantSlug, cleanup } = withPlatform('web', '/local1/palermo');
    expect(resolveTenantSlug()).toBe('local1');
    cleanup();
  });

  it('en web la raíz de plataforma resuelve admin', () => {
    const { resolveTenantSlug, cleanup } = withPlatform('web', '/admin');
    expect(resolveTenantSlug()).toBe('admin');
    cleanup();
  });

  it('en nativo ignora la ruta', () => {
    const { resolveTenantSlug, cleanup } = withPlatform('ios', '/local9/palermo');
    expect(resolveTenantSlug()).not.toBe('local9');
    cleanup();
  });
});

describe('adminHref', () => {
  it('en web con tenant conserva el prefijo', () => {
    const { adminHref, cleanup } = withPlatform('web', '/local1/admin/catalogo');
    expect(adminHref('/equipo')).toBe('/local1/admin/equipo');
    cleanup();
  });

  it('en web sin tenant usa la raíz de plataforma', () => {
    const { adminHref, cleanup } = withPlatform('web', '/admin/login');
    expect(adminHref('/catalogo')).toBe('/admin/catalogo');
    cleanup();
  });

  it('en nativo usa la raíz de plataforma', () => {
    const { adminHref, cleanup } = withPlatform('ios');
    expect(adminHref('/catalogo')).toBe('/admin/catalogo');
    cleanup();
  });
});

