import { Redirect, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';

import { SessionFooter } from '@/components/admin/session-footer';
import { TabBar, type TabItem } from '@/components/ui/mostrador/tab-bar';
import { Colors } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { adminHref } from '@/lib/tenant';

const ROOT_TAB: TabItem = { key: 'comercios', label: 'Comercios', icon: 'business-outline' };

const TABS: (TabItem & { permission?: string })[] = [
  { key: 'catalogo', label: 'Catálogo', icon: 'grid-outline' },
  { key: 'pantallas', label: 'Pantallas', icon: 'tv-outline', permission: 'screens:read' },
  { key: 'equipo', label: 'Equipo', icon: 'people-outline', permission: 'employees:read' },
  { key: 'ordenes', label: 'Órdenes', icon: 'receipt-outline' },
  { key: 'ventas', label: 'Ventas', icon: 'bar-chart-outline', permission: 'metrics:read' },
  { key: 'ajustes', label: 'Ajustes', icon: 'settings-outline' },
  ROOT_TAB,
];

export default function TabsLayout() {
  const { status, me, signOut } = useSession();
  const wide = useWide();
  const segments = useSegments() as string[];
  if (status === 'loading') return null;
  if (status === 'out') return <Redirect href={adminHref('/login')} />;

  // Root on the admin host has no tenant: only the tenants panel applies.
  const platformRoot = Boolean(me?.is_root && !me.tenant);
  if (platformRoot && !segments.includes('comercios')) return <Redirect href={adminHref('/comercios')} />;

  const visible = TABS.filter((t) =>
    t === ROOT_TAB ? platformRoot : !platformRoot && (!t.permission || me?.permissions.includes(t.permission)),
  );

  return (
    <View style={{ flex: 1, backgroundColor: Colors.bg }}>
      <View style={{ flex: 1, width: '100%', maxWidth: wide ? undefined : 480, alignSelf: 'center' }}>
        <Tabs
          screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom' }}
          tabBar={({ state, navigation }) => (
            <TabBar
              items={visible}
              vertical={wide}
              activeKey={state.routes[state.index].name}
              onSelect={(key) => navigation.navigate(key)}
              footer={
                me ? (
                  <SessionFooter name={`${me.user.first_name} ${me.user.last_name}`} email={me.user.email} onSignOut={() => void signOut()} />
                ) : null
              }
            />
          )}
        >
          {TABS.map((t) => (
            <Tabs.Screen key={t.key} name={t.key} options={visible.includes(t) ? {} : { href: null }} />
          ))}
        </Tabs>
      </View>
    </View>
  );
}
