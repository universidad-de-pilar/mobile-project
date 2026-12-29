import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CatalogSpinner } from '@/components/catalog/catalog-spinner';
import { CatalogView } from '@/components/catalog/catalog-view';
import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogData } from '@/context/CatalogDataContext';
import { useCatalogFontStatus, useCatalogTokens } from '@/context/CatalogThemeContext';
import { useCart } from '@/context/CartContext';
import { cartButtonLabel, quantityByProduct } from '@/lib/cart-rules';
import { catalogGate } from '@/lib/catalog-load';

export default function CatalogScreen() {
  const router = useRouter();
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { addProduct, itemCount, totalCents, lines } = useCart();
  const { colors, theme } = useCatalogTokens();
  // El catálogo se pide una sola vez, en el layout de la tienda.
  const { status, catalog, notFound, suspended, reload } = useCatalogData();
  const fontStatus = useCatalogFontStatus();
  const [capReached, setCapReached] = useState(false);

  const add = (
    product: Parameters<typeof addProduct>[0],
    quantity = 1,
    options?: Parameters<typeof addProduct>[2],
    children?: Parameters<typeof addProduct>[3],
  ) => {
    const accepted = addProduct(product, quantity, options, children);
    setCapReached(!accepted);
    return accepted;
  };
  // El tope es por unidades del producto sumando todas sus configuraciones.
  const inCart = quantityByProduct(lines);

  // Espera neutra hasta tener catálogo, tema y fuente (o vencido el plazo de la fuente).
  if (catalogGate(status, fontStatus) === 'spinner') return <CatalogSpinner />;

  let body;
  if (suspended) {
    body = (
      <FeedbackState
        type="error"
        title="Estamos en mantenimiento"
        message="Este local no está disponible por el momento. Volvé a intentar más tarde."
      />
    );
  } else if (notFound) {
    body = (
      <FeedbackState
        type="error"
        title="No encontramos este local"
        message="Revisá el enlace o volvé a escanear el QR."
      />
    );
  } else {
    body = (
      <FeedbackState
        type="error"
        title="No pudimos cargar el catálogo"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={reload}
      />
    );
  }

  // Con catálogo: la vista completa (banner, fondo con imagen y CTA) la arma CatalogView.
  if (catalog) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.bg }]}>
        <SafeAreaView edges={['top']} style={styles.safe}>
          <CatalogView
            catalog={catalog}
            interactive
            itemCount={itemCount}
            totalCents={totalCents}
            inCartCount={(productId) => inCart.get(productId) ?? 0}
            capReached={capReached}
            onAdd={add}
            onOpenCart={() => router.push(`/${tenantSlug}/${storeSlug}/cart`)}
          />
        </SafeAreaView>
      </View>
    );
  }

  // Sin catálogo (error): encabezado y CTA de carrito siempre visibles, como antes del cambio.
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <StoreHeader title={theme.title} logo={theme.images.logo} themed />
        <View style={styles.content}>{body}</View>
        {itemCount > 0 ? (
          <StickyFooter>
            <Button
              title={cartButtonLabel(itemCount, totalCents)}
              fullWidth
              // Menos padding y fuente para que el resumen entre en una línea a 360px.
              style={styles.cartButton}
              textStyle={styles.cartText}
              onPress={() => router.push(`/${tenantSlug}/${storeSlug}/cart`)}
            />
          </StickyFooter>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  content: { flex: 1, minHeight: 0 },
  cartButton: { paddingHorizontal: Spacing.md },
  cartText: { fontSize: Typography.bodyLarge },
});
