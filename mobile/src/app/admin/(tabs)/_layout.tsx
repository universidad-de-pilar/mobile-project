import { Redirect, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';

import { SessionFooter } from '@/components/admin/session-footer';
import { SupportBanner } from '@/components/admin/support-banner';
import { TabBar } from '@/components/ui/mostrador/tab-bar';
import { Colors } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { PLATFORM_HOME, PLATFORM_TABS, TENANT_TABS, activeTabKey, adminTabs, isPlatformRoot, isSupportMode } from '@/lib/admin-tabs';
import { adminHref } from '@/lib/tenant';

// Todas las pantallas registradas como pestaña; las que el usuario no ve quedan con href null.
const ALL_TABS = [...TENANT_TABS, ...PLATFORM_TABS];

export default function TabsLayout() {
  const { status, me, signOut, exitSupport, canSwitchTenant, switchTenant } = useSession();
  const wide = useWide();
  const segments = useSegments() as string[];
  if (status === 'loading') return null;
  if (status === 'out') return <Redirect href={adminHref('/login')} />;
  if (status === 'pick') return <Redirect href={adminHref('/tenants')} />;

  // El root de plataforma no tiene backoffice de comercio: solo sus cuatro pantallas.
  const platformRoot = isPlatformRoot(me);
  const visible = adminTabs(me);
  const current = activeTabKey(segments, ALL_TABS);
  if (current && !visible.some((t) => t.key === current)) {
    return <Redirect href={adminHref(`/${platformRoot ? PLATFORM_HOME : (visible[0]?.key ?? PLATFORM_HOME)}`)} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: Colors.bg }}>
      <View style={{ flex: 1, width: '100%', maxWidth: wide ? undefined : 480, alignSelf: 'center' }}>
        {isSupportMode(me) && me?.tenant ? (
          <SupportBanner tenantName={me.tenant.name} onExit={() => void exitSupport()} />
        ) : null}
        <View style={{ flex: 1 }}>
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
                    <SessionFooter
                      name={`${me.user.first_name} ${me.user.last_name}`}
                      email={me.user.email}
                      onSignOut={() => void signOut()}
                      onSwitchTenant={canSwitchTenant ? () => void switchTenant() : undefined}
                    />
                  ) : null
                }
              />
            )}
          >
            {ALL_TABS.map((t) => (
              <Tabs.Screen key={t.key} name={t.key} options={visible.includes(t) ? {} : { href: null }} />
            ))}
          </Tabs>
        </View>
      </View>
    </View>
  );
}
