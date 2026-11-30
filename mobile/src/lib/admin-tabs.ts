import type { TabItem } from '@/components/ui/mostrador/tab-bar';

export type AdminTab = TabItem & { permission?: string };

/** Panel de plataforma: el root sin comercio solo ve estas pantallas. */
export const PLATFORM_TABS: AdminTab[] = [
  { key: 'comercios', label: 'Comercios', icon: 'business-outline' },
  { key: 'usuarios', label: 'Usuarios', icon: 'people-outline' },
  { key: 'metricas', label: 'Métricas', icon: 'bar-chart-outline' },
  { key: 'auditoria', label: 'Auditoría', icon: 'shield-checkmark-outline' },
];

/** Backoffice de un comercio; se filtra por permisos del usuario. */
export const TENANT_TABS: AdminTab[] = [
  { key: 'catalogo', label: 'Catálogo', icon: 'grid-outline' },
  { key: 'pantallas', label: 'Pantallas', icon: 'tv-outline', permission: 'screens:read' },
  { key: 'equipo', label: 'Equipo', icon: 'people-outline', permission: 'employees:read' },
  { key: 'ordenes', label: 'Órdenes', icon: 'receipt-outline' },
  { key: 'ventas', label: 'Ventas', icon: 'bar-chart-outline', permission: 'metrics:read' },
  { key: 'medios', label: 'Medios de pago', icon: 'card-outline', permission: 'payments:manage' },
  { key: 'apariencia', label: 'Apariencia', icon: 'color-palette-outline', permission: 'catalog_theme:update' },
  { key: 'ajustes', label: 'Ajustes', icon: 'settings-outline' },
];

type Session = { is_root: boolean; tenant: unknown; permissions: string[] } | null;

export const isPlatformRoot = (me: Session) => Boolean(me?.is_root && !me.tenant);

/** Root mirando el backoffice de un comercio (D1): mismo panel, con banner. */
export const isSupportMode = (me: Session) => Boolean(me?.is_root && me.tenant);

export function adminTabs(me: Session): AdminTab[] {
  if (isPlatformRoot(me)) return PLATFORM_TABS;
  const permissions = me?.permissions ?? [];
  return TENANT_TABS.filter((tab) => !tab.permission || permissions.includes(tab.permission));
}

/** Pestaña activa según los segmentos de la ruta; `undefined` si la ruta no es una pestaña. */
export function activeTabKey(segments: string[], tabs: AdminTab[]): string | undefined {
  return tabs.find((tab) => segments.includes(tab.key))?.key;
}

/** Destino cuando el root de plataforma cae en una ruta que no es pestaña. */
export const PLATFORM_HOME = 'comercios';
