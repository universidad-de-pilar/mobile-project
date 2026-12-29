import { Redirect, useIsFocused, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OrdersBoard } from '@/components/orders/orders-board';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { Colors, Layout } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { isPlatformRoot } from '@/lib/admin-tabs';
import { adminHref } from '@/lib/tenant';
import { useKeepAwakeWhileOpen } from '@/lib/use-keep-awake';

/** Cocina: misma pantalla de tablero sin barra de pestañas, texto grande y pantalla siempre encendida. */
export default function KitchenScreen() {
  const router = useRouter();
  const { status, me, store } = useSession();
  const focused = useIsFocused();
  useKeepAwakeWhileOpen('mostrador-cocina');

  if (status === 'loading') return null;
  if (status === 'out') return <Redirect href={adminHref('/login')} />;
  if (status === 'pick') return <Redirect href={adminHref('/tenants')} />;
  if (!me?.tenant || isPlatformRoot(me)) return <Redirect href={adminHref('')} />;

  return (
    <View style={styles.screen}>
      <TopBar title="Cocina" store={store?.name} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <OrdersBoard
            variant="kitchen"
            storeId={store?.store_id}
            focused={focused}
            canUpdate={Boolean(me.permissions.includes('orders:update'))}
            onExit={() => router.replace(adminHref('/ordenes'))}
          />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  safe: { flex: 1 },
  content: { padding: Layout.screenPadding, gap: 16, width: '100%', maxWidth: 1600, alignSelf: 'center' },
});
