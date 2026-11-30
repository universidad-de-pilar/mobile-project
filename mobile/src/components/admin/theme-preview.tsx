import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CatalogView } from '@/components/catalog/catalog-view';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { CatalogThemeProvider, useCatalogFontStatus } from '@/context/CatalogThemeContext';
import { getActiveTenant } from '@/lib/active-tenant';
import { getPublicCatalog, type PublicCatalog } from '@/lib/api';
import { fontGateOpen } from '@/lib/font-load';
import type { ThemeSpec } from '@/lib/theme';

type Loaded = { key: string; catalog?: PublicCatalog; failed?: boolean };

type ThemePreviewProps = {
  /** Borrador actual: la vista previa refleja los cambios al toque. */
  theme: ThemeSpec;
  storeSlug: string | null;
  /** Ocupa todo el alto disponible (columna fija del editor); sin fill usa 640 px. */
  fill?: boolean;
};

/**
 * Vista previa del catálogo con el borrador y los productos reales del local
 * activo. No suma al carrito ni afecta a los clientes.
 */
export function ThemePreview({ theme, storeSlug, fill = false }: ThemePreviewProps) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${storeSlug}:${attempt}`;

  useEffect(() => {
    if (!storeSlug) return;
    let active = true;
    getPublicCatalog(storeSlug, getActiveTenant())
      .then((catalog) => active && setLoaded({ key, catalog }))
      .catch(() => active && setLoaded({ key, failed: true }));
    return () => {
      active = false;
    };
  }, [storeSlug, key]);

  const ready = loaded?.key === key ? loaded : null;

  return (
    <View style={[styles.wrap, fill && styles.wrapFill]}>
      <View style={styles.caption}>
        <Text style={styles.captionTitle}>Vista previa</Text>
        <Text style={styles.captionText}>
          Así lo ven tus clientes con el borrador. No afecta los pedidos ni el catálogo publicado.
        </Text>
      </View>
      {/* Marco de celular: la vista previa refleja el dispositivo real del cliente. */}
      <View style={[styles.device, fill ? styles.deviceFill : styles.deviceFixed]}>
        <CatalogThemeProvider theme={theme}>
          <PreviewBody ready={ready} onRetry={() => setAttempt((a) => a + 1)} />
        </CatalogThemeProvider>
      </View>
    </View>
  );
}

/** Dentro del provider: espera también la fuente del borrador (estado de carga breve). */
function PreviewBody({ ready, onRetry }: { ready: Loaded | null; onRetry: () => void }) {
  const fontStatus = useCatalogFontStatus();
  if (!ready || !fontGateOpen(fontStatus)) {
    return <FeedbackState type="loading" title="Cargando vista previa..." message="Un momento." />;
  }
  if (ready.failed) {
    return (
      <FeedbackState
        type="error"
        title="No pudimos cargar la vista previa"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={onRetry}
      />
    );
  }
  return ready.catalog ? (
    <CatalogView
      catalog={ready.catalog}
      interactive={false}
      phoneLayout
      itemCount={0}
      totalCents={0}
      inCartCount={() => 0}
      onAdd={() => false}
      onOpenCart={() => {}}
    />
  ) : null;
}
const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  wrapFill: { flex: 1, minHeight: 0 },
  caption: { gap: 2 },
  captionTitle: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  captionText: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  device: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    backgroundColor: Colors.bg,
    overflow: 'hidden',
  },
  // Alto definido: sin él, la lista de la vista previa colapsa (padre sin altura).
  deviceFixed: { height: 640 },
  deviceFill: { flex: 1, minHeight: 0 },
});
