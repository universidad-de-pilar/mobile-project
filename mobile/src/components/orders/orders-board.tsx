import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import {
  KITCHEN_COLUMNS_MIN,
  boardColumns,
  boardSummary,
  offlineText,
  olderActiveText,
  type BoardStatus,
} from '@/lib/board-rules';
import { useNewOrderSound, useSoundPlayer } from '@/lib/use-order-sound';
import { useOrdersBoard } from '@/lib/use-orders-board';
import { usePageVisible } from '@/lib/use-screen-active';
import { useWebFullscreen } from '@/lib/use-web-fullscreen';

import { BoardCard } from './board-card';

const COLUMN_ACCENT: Record<BoardStatus, string> = {
  generada: Colors.primary,
  en_preparacion: Colors.muted,
  lista: Colors.success,
};

type OrdersBoardProps = {
  storeId: string | undefined;
  /**
   * Pantalla enfocada (el tablero además solo se monta en la vista Tablero).
   * El sondeo decide con esto, la visibilidad de la página y el estado del sonido en web.
   */
  focused: boolean;
  variant: 'board' | 'kitchen';
  canUpdate: boolean;
  /** Tablero: abre Historial con el filtro Todas desde el aviso de pedidos viejos. */
  onOpenHistoryTodas?: () => void;
  canCreate?: boolean;
  onNewOrder?: () => void;
  onOpenKitchen?: () => void;
  /** Cocina: vuelve a Órdenes. */
  onExit?: () => void;
};

/** Tablero de pedidos compartido por la pestaña Órdenes y la pantalla de Cocina. */
export function OrdersBoard({
  storeId,
  focused,
  variant,
  canUpdate,
  onOpenHistoryTodas,
  canCreate = false,
  onNewOrder,
  onOpenKitchen,
  onExit,
}: OrdersBoardProps) {
  const kitchen = variant === 'kitchen';
  const wide = useWide();
  const { width } = useWindowDimensions();
  const visible = usePageVisible();
  // El reproductor vive mientras la pantalla está enfocada, aunque la pestaña quede oculta.
  const sound = useSoundPlayer(focused);
  // En web, con el sonido realmente encendido se sigue sondeando con la pestaña oculta para
  // avisar pedidos nuevos; apagado o bloqueado (y en nativo en segundo plano) se pausa.
  const alertWhileHidden = Platform.OS === 'web' && sound.state === 'on';
  const board = useOrdersBoard({
    storeId,
    enabled: focused,
    pageVisible: visible,
    keepPollingHidden: alertWhileHidden,
  });
  useNewOrderSound({
    sound,
    active: focused,
    storeId,
    orders: board.phase === 'ready' ? board.orders : null,
    loadSeq: board.loadedSeq,
  });
  const fullscreen = useWebFullscreen();
  // Cocina: columnas desde 720 dp en cualquier plataforma; tablero: solo en pantalla ancha web.
  const columns = kitchen ? width >= KITCHEN_COLUMNS_MIN : wide;
  // A 800 dp las tres columnas de cocina comparten ~240 px: título y contador más chicos para que entren en una línea.
  const compactKitchenHeader = kitchen && width < 1000;
  const ready = board.phase === 'ready';

  let body;
  if (board.phase === 'loading') {
    body = <AdminState type="loading" title="Cargando pedidos..." />;
  } else if (board.phase === 'forbidden') {
    body = (
      <AdminState
        type="error"
        title="No tenés permiso para ver los pedidos"
        message="Pedile al dueño del comercio que te habilite el acceso a Órdenes."
      />
    );
  } else if (board.phase === 'error') {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar los pedidos"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={board.retry}
      />
    );
  } else if (board.orders.length === 0) {
    body = (
      <AdminState
        type="empty"
        title="No hay pedidos activos"
        message={kitchen ? 'Cuando llegue un pedido nuevo aparece acá y suena.' : 'Cuando lleguen pedidos nuevos los vas a ver acá.'}
      />
    );
  } else {
    body = (
      <View style={[styles.columns, columns && styles.columnsRow]}>
        {boardColumns(board.orders).map((column) => (
          <View key={column.key} style={[styles.column, columns && styles.columnWide]}>
            <View style={[styles.columnHead, { borderBottomColor: COLUMN_ACCENT[column.key] }]}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[
                  styles.columnTitle,
                  kitchen && styles.columnTitleKitchen,
                  compactKitchenHeader && styles.columnTitleKitchenCompact,
                ]}
              >
                {column.title}
              </Text>
              <View
                style={[
                  styles.count,
                  kitchen && styles.countKitchen,
                  compactKitchenHeader && styles.countKitchenCompact,
                ]}
              >
                <Text
                  accessibilityLabel={`${column.orders.length} ${column.orders.length === 1 ? 'pedido' : 'pedidos'}`}
                  style={[
                    styles.countText,
                    kitchen && styles.countTextKitchen,
                    compactKitchenHeader && styles.countTextKitchenCompact,
                  ]}
                >
                  {column.orders.length}
                </Text>
              </View>
            </View>
            {column.orders.length === 0 ? (
              <Text style={[styles.columnEmpty, kitchen && styles.columnEmptyKitchen]}>Sin pedidos</Text>
            ) : (
              <View style={styles.cards}>
                {column.orders.map((order) => (
                  <BoardCard
                    key={order.order_id}
                    order={order}
                    variant={variant}
                    canUpdate={canUpdate}
                    pending={Boolean(board.pending[order.order_id])}
                    error={board.errors[order.order_id] ?? null}
                    now={board.now}
                    onAdvance={(to) => void board.runAction(order.order_id, { kind: 'status', to })}
                    onPayment={(action) => void board.runAction(order.order_id, { kind: 'payment', action })}
                  />
                ))}
              </View>
            )}
          </View>
        ))}
      </View>
    );
  }

  const soundButton = (
    <Button
      title={sound.label}
      variant={sound.state === 'blocked' ? 'primary' : 'secondary'}
      size={kitchen ? 'md' : 'compact'}
      onPress={sound.toggle}
      textStyle={kitchen ? styles.kitchenToolbarText : undefined}
      style={[styles.touch, kitchen && styles.kitchenToolbarButton]}
    />
  );

  return (
    <View style={styles.board}>
      {kitchen ? (
        <View style={styles.toolbar}>
          {soundButton}
          {fullscreen.supported ? (
            <Button
              title={fullscreen.isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              variant="secondary"
              size="md"
              onPress={fullscreen.toggle}
              textStyle={styles.kitchenToolbarText}
              style={[styles.touch, styles.kitchenToolbarButton]}
            />
          ) : null}
          {onExit ? (
            <Button
              title="Salir"
              variant="secondary"
              size="md"
              onPress={onExit}
              textStyle={styles.kitchenToolbarText}
              style={[styles.touch, styles.kitchenToolbarButton]}
            />
          ) : null}
        </View>
      ) : (
        <PageHeader summary={ready ? boardSummary(board.orders.length) : undefined}>
          {canCreate && onNewOrder ? <Button title="Nueva orden" size="compact" onPress={onNewOrder} style={styles.touch} /> : null}
          {onOpenKitchen ? <Button title="Modo cocina" variant="secondary" size="compact" onPress={onOpenKitchen} style={styles.touch} /> : null}
          {soundButton}
        </PageHeader>
      )}

      {ready && board.offline ? (
        <View accessibilityRole="alert" style={[styles.offline, kitchen && styles.noticeKitchen]}>
          <Ionicons name="cloud-offline-outline" size={kitchen ? 24 : 18} color={Colors.warningText} />
          <Text style={[styles.offlineText, kitchen && styles.noticeTextKitchen]}>
            {offlineText(board.lastSuccessAt ?? board.now.getTime(), board.now)}
          </Text>
        </View>
      ) : null}

      {ready && !canUpdate ? (
        <View style={styles.readOnly}>
          <Text style={[styles.readOnlyText, kitchen && styles.noticeTextKitchen]}>
            Solo lectura: no tenés permiso para cambiar el estado de los pedidos.
          </Text>
        </View>
      ) : null}

      {ready && board.olderActiveCount > 0 ? (
        <View style={[styles.older, kitchen && styles.noticeKitchen]}>
          <Text style={[styles.olderText, kitchen && styles.noticeTextKitchen]}>
            {olderActiveText(board.olderActiveCount)}
          </Text>
          {!kitchen && onOpenHistoryTodas ? (
            <Button title="Ver en Historial · Todas" variant="secondary" size="compact" onPress={onOpenHistoryTodas} style={styles.touch} />
          ) : null}
        </View>
      ) : null}

      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { gap: Spacing.lg },
  touch: { minHeight: Layout.minTouchTarget },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.sm },
  kitchenToolbarButton: { minHeight: 56, paddingHorizontal: Spacing.xl },
  kitchenToolbarText: { fontSize: 20 },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warningSoft,
  },
  offlineText: { flex: 1, color: Colors.warningText, fontFamily: Fonts.bold, fontSize: Typography.body },
  readOnly: { padding: Spacing.sm, borderRadius: Radius.sm, backgroundColor: Colors.subtle },
  readOnlyText: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  older: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  olderText: { flexShrink: 1, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
  noticeKitchen: { padding: Spacing.lg },
  noticeTextKitchen: { fontSize: 20, lineHeight: 26 },
  columns: { gap: Spacing.lg },
  columnsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.lg },
  column: { gap: Spacing.md, minWidth: 0 },
  columnWide: { flex: 1, minWidth: 0 },
  columnHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingBottom: Spacing.xs,
    borderBottomWidth: 2,
  },
  columnTitle: { flex: 1, color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  columnTitleKitchen: { fontSize: 28, lineHeight: 34, fontFamily: Fonts.title },
  columnTitleKitchenCompact: { fontSize: 20, lineHeight: 26 },
  count: {
    minWidth: 28,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
  },
  countKitchen: { minWidth: 40, paddingVertical: Spacing.xs },
  countKitchenCompact: { minWidth: 32, paddingHorizontal: 6, paddingVertical: 2 },
  countText: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body, fontVariant: ['tabular-nums'] },
  countTextKitchen: { fontSize: 24 },
  countTextKitchenCompact: { fontSize: 20 },
  columnEmpty: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, paddingVertical: Spacing.sm },
  columnEmptyKitchen: { fontSize: 20 },
  cards: { gap: Spacing.sm },
});
