import { useIsFocused, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { OrdersHistory, type HistoryFilter } from '@/components/admin/orders-history';
import { OrdersBoard } from '@/components/orders/orders-board';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { Colors, Layout, Spacing } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { adminHref } from '@/lib/tenant';

type View_ = 'tablero' | 'historial';
const VIEWS: { key: View_; label: string }[] = [
  { key: 'tablero', label: 'Tablero' },
  { key: 'historial', label: 'Historial' },
];

export default function OrdersTab() {
  const router = useRouter();
  const { store, me } = useSession();
  const focused = useIsFocused();
  const [view, setView] = useState<View_>('tablero');
  const [filter, setFilter] = useState<HistoryFilter>('hoy');
  const canUpdate = Boolean(me?.permissions.includes('orders:update'));
  const canCreate = Boolean(me?.permissions.includes('orders:create'));

  return (
    <View style={styles.screen}>
      <TopBar title="Órdenes" store={store?.name} />
      <View style={styles.tabs}>
        <UnderlineTabs items={VIEWS} activeKey={view} onSelect={setView} />
      </View>
      {view === 'tablero' ? (
        <ScrollView contentContainerStyle={styles.content}>
          <OrdersBoard
            variant="board"
            storeId={store?.store_id}
            focused={focused}
            canUpdate={canUpdate}
            canCreate={canCreate}
            onNewOrder={() => router.push(adminHref('/ordenes/nueva'))}
            onOpenKitchen={() => router.push(adminHref('/cocina'))}
            onOpenHistoryTodas={() => {
              setFilter('todas');
              setView('historial');
            }}
          />
        </ScrollView>
      ) : (
        // Solo se monta en Historial: su sondeo nunca convive con el del tablero.
        <OrdersHistory filter={filter} onFilterChange={setFilter} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  tabs: { paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.lg, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
});
