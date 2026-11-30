import {
  PLATFORM_HOME,
  PLATFORM_TABS,
  TENANT_TABS,
  activeTabKey,
  adminTabs,
  isPlatformRoot,
  isSupportMode,
} from '@/lib/admin-tabs';

const keys = (tabs: { key: string }[]) => tabs.map((t) => t.key);

const platformRoot = { is_root: true, tenant: null, permissions: [] };
const support = { is_root: true, tenant: { tenant_id: 't1', slug: 'local1' }, permissions: ['screens:read', 'employees:read', 'metrics:read', 'catalog_theme:update', 'payments:manage'] };
const owner = {
  is_root: false,
  tenant: { tenant_id: 't1', slug: 'local1' },
  permissions: ['screens:read', 'employees:read', 'metrics:read', 'catalog_theme:update', 'payments:manage'],
};
const employee = {
  is_root: false,
  tenant: { tenant_id: 't1', slug: 'local1' },
  permissions: ['orders:read', 'orders:update'],
};

describe('isPlatformRoot / isSupportMode', () => {
  it('recognizes the platform panel and the support session', () => {
    expect(isPlatformRoot(platformRoot)).toBe(true);
    expect(isSupportMode(platformRoot)).toBe(false);

    expect(isPlatformRoot(support)).toBe(false);
    expect(isSupportMode(support)).toBe(true);
  });

  it('is false for a tenant user and for a signed-out session', () => {
    expect(isPlatformRoot(owner)).toBe(false);
    expect(isSupportMode(owner)).toBe(false);
    expect(isPlatformRoot(null)).toBe(false);
    expect(isSupportMode(null)).toBe(false);
  });
});

describe('adminTabs', () => {
  it('shows the four platform screens to the platform root', () => {
    expect(keys(adminTabs(platformRoot))).toEqual(['comercios', 'usuarios', 'metricas', 'auditoria']);
    expect(keys(adminTabs(platformRoot))).toEqual(keys(PLATFORM_TABS));
  });

  it('shows the tenant panel with every permission to the owner', () => {
    expect(keys(adminTabs(owner))).toEqual(['catalogo', 'pantallas', 'equipo', 'ordenes', 'ventas', 'medios', 'apariencia', 'ajustes']);
  });

  it('hides the permission screens from an employee', () => {
    expect(keys(adminTabs(employee))).toEqual(['catalogo', 'ordenes', 'ajustes']);
    expect(keys(TENANT_TABS)).toHaveLength(8);
  });

  it('keeps the tenant panel in support mode, without the platform screens', () => {
    const tabs = keys(adminTabs(support));
    expect(tabs).toEqual(['catalogo', 'pantallas', 'equipo', 'ordenes', 'ventas', 'medios', 'apariencia', 'ajustes']);
    expect(tabs).not.toContain('comercios');
  });

  it('falls back to the tabs without permission to a signed-out session', () => {
    expect(keys(adminTabs(null))).toEqual(['catalogo', 'ordenes', 'ajustes']);
  });
});

describe('activeTabKey', () => {
  it('finds the tab inside the route segments', () => {
    expect(activeTabKey(['admin', '(tabs)', 'metricas'], PLATFORM_TABS)).toBe('metricas');
    expect(activeTabKey(['admin', '(tabs)', 'equipo', '[id]'], TENANT_TABS)).toBe('equipo');
  });

  it('is undefined outside the tabs', () => {
    expect(activeTabKey(['admin', 'tenant', '[tenantId]'], PLATFORM_TABS)).toBeUndefined();
    expect(activeTabKey(['admin', '(tabs)', 'login'], PLATFORM_TABS)).toBeUndefined();
  });

  it('keeps the platform home on comercios', () => {
    expect(PLATFORM_HOME).toBe('comercios');
  });
});
