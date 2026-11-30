import { Stack, useGlobalSearchParams, useSegments } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';

import { useWide } from '@/components/ui/mostrador/use-wide';
import { CatalogDataProvider, useCatalogLoader } from '@/context/CatalogDataContext';
import { CatalogThemeProvider, NEUTRAL_CATALOG_TOKENS, themeCatalogTokens } from '@/context/CatalogThemeContext';
import { useCart } from '@/context/CartContext';
import { parseSourceScreenId, saveSourceScreen } from '@/lib/source-screen';
import { DEFAULT_THEME } from '@/lib/theme';

export default function StoreLayout() {
  const { tenantSlug, storeSlug, src } = useGlobalSearchParams<{ tenantSlug: string; storeSlug: string; src?: string }>();
  const { bindStore, setStoreName, setTenantName } = useCart();
  const wide = useWide();
  // Catalog is the index route ([tenantSlug]/[storeSlug]); cart, confirm and done add a third segment.
  const isCatalog = useSegments().length === 2;
  // Único fetch del catálogo: lo comparten el catálogo, el carrito, la confirmación y el final.
  const data = useCatalogLoader(storeSlug);
  const { status, catalog } = data;
  // Sin respuesta: tokens neutros (sin tema por defecto que luego cambie). Con error o sin tema
  // publicado se usa el tema por defecto, igual que antes.
  const theme = status === 'loading' ? null : (catalog?.theme ?? DEFAULT_THEME);
  const bg = useMemo(
    () => (theme ? themeCatalogTokens(theme).colors.bg : NEUTRAL_CATALOG_TOKENS.colors.bg),
    [theme],
  );

  // Kept per store so the order still carries the QR origin after leaving the landing URL.
  useEffect(() => {
    const id = parseSourceScreenId(src);
    if (id) saveSourceScreen(storeSlug, id);
  }, [tenantSlug, storeSlug, src]);

  useEffect(() => {
    bindStore(storeSlug);
  }, [storeSlug, bindStore]);

  // The name is cosmetic: on failure the headers keep showing the slug.
  useEffect(() => {
    if (!catalog) return;
    setStoreName(catalog.store.name);
    setTenantName(catalog.tenant.name);
  }, [catalog, setStoreName, setTenantName]);

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <CatalogDataProvider value={data}>
        <CatalogThemeProvider theme={theme}>
          <View style={{ flex: 1, width: '100%', maxWidth: wide ? (isCatalog ? 960 : 520) : 480, alignSelf: 'center' }}>
            <Stack screenOptions={{ headerShown: false }} />
          </View>
        </CatalogThemeProvider>
      </CatalogDataProvider>
    </View>
  );
}
