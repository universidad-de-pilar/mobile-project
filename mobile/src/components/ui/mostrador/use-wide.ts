import { useCallback, useState } from 'react';
import { Platform, useWindowDimensions, type LayoutChangeEvent, type ViewStyle } from 'react-native';

import { SIDEBAR_WIDTH, breakpointFor, type Breakpoint } from '@/lib/layout-rules';

import { Layout, Spacing } from './tokens';

// Web only: native keeps the phone layout whatever the window size.
export function useWide() {
  const { width } = useWindowDimensions();
  const breakpoint = breakpointFor(width);
  return Platform.OS === 'web' && (breakpoint === 'expanded' || breakpoint === 'wide');
}

/** Breakpoint del ancho de la ventana, en web y en nativo. */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  return breakpointFor(width);
}

/**
 * Ancho real del contenido de una página vía onLayout. Hasta la primera medición estima:
 * la ventana menos el menú lateral (en ancho), topada por `pageMaxWidth`, menos el padding.
 */
export function useMeasuredWidth(pageMaxWidth = Infinity): { width: number; onLayout: (e: LayoutChangeEvent) => void } {
  const { width: windowWidth } = useWindowDimensions();
  const wide = useWide();
  const [width, setWidth] = useState(
    () => Math.min(windowWidth - (wide ? SIDEBAR_WIDTH : 0), pageMaxWidth) - Layout.screenPadding * 2,
  );
  // Redondea y solo actualiza si cambió: evita renders en bucle por anchos fraccionarios en web.
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    setWidth((current) => (current === next ? current : next));
  }, []);
  return { width, onLayout };
}

/** Contenedor de página centrado con el ancho máximo de su variante. */
export const pageContent = (variant: keyof typeof Layout.page): ViewStyle => ({
  padding: Layout.screenPadding,
  gap: Spacing.xl,
  width: '100%',
  maxWidth: Layout.page[variant],
  alignSelf: 'center',
});

// CSS grid is web-only too; call it only when useWide() is true.
export const wideGrid = (minColumn: number): ViewStyle =>
  ({
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${minColumn}px, 1fr))`,
    alignItems: 'start',
    gap: Spacing.md,
  }) as unknown as ViewStyle;

// auto-fit colapsa las columnas vacías: con auto-fill, pocas tarjetas, gráficos o tablas
// dejan un tercio (o la mitad) del ancho sin usar en pantallas grandes. Solo web.
export const fitGrid = (minColumn: number): ViewStyle =>
  ({
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${minColumn}px, 1fr))`,
    alignItems: 'start',
    gap: Spacing.md,
  }) as unknown as ViewStyle;

// Non-grid blocks (forms, buttons) keep the form width instead of stretching.
export const narrowBlock: ViewStyle = { maxWidth: 560 };
