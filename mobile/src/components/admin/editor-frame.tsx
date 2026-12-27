import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';

import { Colors, Layout, Spacing } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { SIDE_PANEL_GAP } from '@/lib/layout-rules';

type EditorFrameProps = {
  title: string;
  onBack?: () => void;
  store?: string;
  /** Ancho máximo de la página (p. ej. `Layout.page.list`). */
  maxWidth: number;
  /** Encabezado fijo (normalmente `EditorHeader`), fuera del scroll. */
  header: ReactNode;
  /** Mide el ancho útil de la página (de `useMeasuredWidth`). */
  onLayout: (e: LayoutChangeEvent) => void;
  children: ReactNode;
};

/**
 * Página de editor: barra superior y cuerpo de alto fijo centrado. El scroll lo ponen
 * `SplitPanes` o `ScrollPane`, así el encabezado y cada columna quedan independientes.
 */
export function EditorFrame({ title, onBack, store, maxWidth, header, onLayout, children }: EditorFrameProps) {
  return (
    <View style={styles.screen}>
      <TopBar title={title} onBack={onBack} store={store} />
      <View style={[styles.body, { maxWidth }]}>
        {header}
        {/* Ancho útil de la página, común a todas las vistas: de acá salen las columnas. */}
        <View style={styles.measure} onLayout={onLayout} />
        {children}
      </View>
    </View>
  );
}

type SplitPanesProps = {
  side: ReactNode;
  main: ReactNode;
  sideWidth: number;
  sidePosition: 'left' | 'right';
  /** `false`: la columna lateral no tiene scroll y se estira al alto (p. ej. una vista previa). */
  sideScroll?: boolean;
};

/** Dos columnas con scroll propio: una lateral de ancho fijo y la principal. */
export function SplitPanes({ side, main, sideWidth, sidePosition, sideScroll = true }: SplitPanesProps) {
  const sidePane = sideScroll ? (
    <ScrollView
      style={[styles.side, { width: sideWidth }]}
      contentContainerStyle={styles.column}
      keyboardShouldPersistTaps="handled"
    >
      {side}
    </ScrollView>
  ) : (
    <View style={[styles.side, styles.staticSide, { width: sideWidth }]}>{side}</View>
  );
  const mainPane = (
    <ScrollView style={styles.main} contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
      {main}
    </ScrollView>
  );
  return (
    <View style={styles.split}>
      {sidePosition === 'left' ? sidePane : mainPane}
      {sidePosition === 'left' ? mainPane : sidePane}
    </View>
  );
}

type ScrollPaneProps = {
  children: ReactNode;
  /** Con `maxWidth` el contenido queda centrado. */
  maxWidth?: number;
  /** Ancho medido del panel: decide si el contenido llega a toparse en `maxWidth`. */
  availableWidth?: number;
};

/** Una sola columna con scroll. */
export function ScrollPane({ children, maxWidth, availableWidth }: ScrollPaneProps) {
  // Solo si el contenido queda topado y centrado: si ocupa todo el ancho, la canaleta lo
  // correría respecto del encabezado.
  const capped = maxWidth !== undefined && availableWidth !== undefined && availableWidth >= maxWidth;
  return (
    <ScrollView
      style={[styles.fill, capped && centeredGutter]}
      contentContainerStyle={[styles.column, maxWidth !== undefined && [styles.centered, { maxWidth }]]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

// Web: el contenido centrado se corría medio ancho de la barra de scroll respecto del
// encabezado. Se reserva la canaleta en los dos bordes (mismo eje) y el área de scroll
// se extiende sobre el padding del marco lo mismo que ocupa la barra, así el contenido
// conserva su ancho aunque el panel mida justo `maxWidth`.
// Ancho de una barra clásica de escritorio en Chrome y Edge (las superpuestas no ocupan
// lugar). Con barras de 17 px (Firefox) el contenido queda 2 px más angosto por lado.
const SCROLLBAR_WIDTH = 15;
const centeredGutter =
  Platform.OS === 'web'
    ? ({ scrollbarGutter: 'stable both-edges', marginHorizontal: -SCROLLBAR_WIDTH } as unknown as ViewStyle)
    : null;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  body: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Layout.screenPadding,
  },
  measure: { height: 0, alignSelf: 'stretch' },
  split: { flex: 1, minHeight: 0, flexDirection: 'row', gap: SIDE_PANEL_GAP },
  // Ancho fijo: el ScrollView de RNW crece por defecto.
  side: { flexGrow: 0, flexShrink: 0 },
  // Lateral sin scroll: mismo relleno que una columna y estirada al alto de la fila.
  staticSide: { minHeight: 0, paddingTop: Spacing.sm, paddingBottom: Layout.screenPadding, gap: Spacing.lg },
  main: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  column: { paddingTop: Spacing.sm, paddingBottom: Layout.screenPadding, gap: Spacing.lg },
  centered: { width: '100%', alignSelf: 'center' },
});
