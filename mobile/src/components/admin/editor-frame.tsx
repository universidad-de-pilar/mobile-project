import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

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
};

/** Dos columnas con scroll propio: una lateral de ancho fijo y la principal. */
export function SplitPanes({ side, main, sideWidth, sidePosition }: SplitPanesProps) {
  const sidePane = (
    <ScrollView
      style={[styles.side, { width: sideWidth }]}
      contentContainerStyle={styles.column}
      keyboardShouldPersistTaps="handled"
    >
      {side}
    </ScrollView>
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

/** Una sola columna con scroll; con `maxWidth` el contenido queda centrado. */
export function ScrollPane({ children, maxWidth }: { children: ReactNode; maxWidth?: number }) {
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[styles.column, maxWidth !== undefined && [styles.centered, { maxWidth }]]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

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
  main: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  column: { paddingTop: Spacing.sm, paddingBottom: Layout.screenPadding, gap: Spacing.lg },
  centered: { width: '100%', alignSelf: 'center' },
});
