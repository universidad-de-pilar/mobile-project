import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CatalogBackground } from '@/components/catalog/catalog-background';
import { CategoryNav } from '@/components/catalog/category-nav';
import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Image } from 'expo-image';
import { ProductCard } from '@/components/ui/mostrador/product-card';
import { ProductDetailSheet } from '@/components/ui/mostrador/product-detail-sheet';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import type { PublicCatalog, PublicProduct } from '@/lib/api';
import {
  catalogAvailability,
  catalogHasComboSlots,
  catalogHasDynamicAvailability,
  comboBlockedState,
  comboChildAvailability,
  productIndex,
  scheduleLabels,
} from '@/lib/catalog-availability';
import { cartButtonLabel, MAX_LINES, MAX_QUANTITY } from '@/lib/cart-rules';
import { catalogColumns, chunkRows, productsForCategory, visibleCategories } from '@/lib/catalog-rules';
import { comboHasPremium, type ComboChildSelection } from '@/lib/combo-rules';
import { formatPrice } from '@/lib/format-price';
import { toLocalParts } from '@/lib/availability-rules';
import { hasVariantGroup, type OptionSelection } from '@/lib/option-rules';
import { cardTags, catalogHasCardChips, resolveProductTags } from '@/lib/product-tags';
import { useAvailabilityNow } from '@/lib/use-availability-now';

export type CatalogViewProps = {
  catalog: PublicCatalog;
  /** false => vista previa del backoffice: los CTA quedan deshabilitados y el carrito intacto. */
  interactive: boolean;
  itemCount: number;
  totalCents: number;
  /** Unidades ya en el carrito por producto (para el máximo de la ficha). */
  inCartCount: (productId: string) => number;
  /** Aviso de tope de líneas del carrito; solo lo manda el catálogo real. */
  capReached?: boolean;
  /**
   * Vista de celular exacta (marco del backoffice): lista simple (1 columna; 2 en grilla).
   * Sin el flag, el catálogo público mantiene su comportamiento actual.
   */
  phoneLayout?: boolean;
  /** Devuelve false cuando el carrito rechazó el producto (tope alcanzado). */
  onAdd: (
    product: PublicProduct,
    quantity?: number,
    options?: OptionSelection[],
    children?: ComboChildSelection[],
  ) => boolean;
  onOpenCart: () => void;
};

/**
 * Vista completa del catálogo: banner del tema, categorías, productos y CTA de
 * carrito. La usa el catálogo público y la vista previa del backoffice.
 */
export function CatalogView({
  catalog,
  interactive,
  itemCount,
  totalCents,
  inCartCount,
  capReached = false,
  phoneLayout = false,
  onAdd,
  onOpenCart,
}: CatalogViewProps) {
  const { colors, fonts, theme } = useCatalogTokens();
  const wide = useWide();
  // El reloj también corre por precios condicionados, no solo por franjas.
  const hasDynamic = useMemo(() => catalogHasDynamicAvailability(catalog), [catalog]);
  const now = useAvailabilityNow(hasDynamic);
  const columns = catalogColumns({ cardVariant: theme.cardVariant, phoneLayout, wide });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PublicProduct | null>(null);

  const availability = useMemo(() => catalogAvailability(catalog, now), [catalog, now]);
  // Una sola conversión local por render: tarjetas y hoja evalúan el horario de los hijos igual.
  const parts = useMemo(() => toLocalParts(now, catalog.store.timezone), [now, catalog.store.timezone]);
  const index = useMemo(() => productIndex(catalog), [catalog]);
  const categories = visibleCategories(catalog.categories);
  const selectedId = (categories.find((c) => c.category_id === activeId) ?? categories[0])?.category_id;
  const products = productsForCategory(catalog.categories, selectedId ?? null);
  const activeCategoryState = selectedId ? availability.categories[selectedId] : undefined;
  // Se evalúa sobre todo el catálogo (no solo la categoría activa) para que la
  // fila de chips reservada no mueva el layout al cambiar de categoría.
  const reserveTagRow = useMemo(
    () => catalogHasCardChips(catalog.categories, catalog.tags),
    [catalog.categories, catalog.tags],
  );
  // Las franjas de un hijo de combo ocupan la línea de disponibilidad en todas las tarjetas.
  const reserveAvailabilityRow = useMemo(
    () => availability.hasSlots || catalogHasComboSlots(catalog),
    [availability.hasSlots, catalog],
  );
  // Memoized so the sheet's reset-on-change does not fire on every render.
  const detail = useMemo(() => {
    if (!selected) return null;
    const state = availability.products[selected.product_id];
    const disabled = Boolean(state?.disabled);
    return {
      productId: selected.product_id,
      name: selected.name,
      description: selected.description,
      // Crudo: la hoja lo formatea. El vigente sale del mismo mapa que la tarjeta.
      price: availability.prices[selected.product_id] ?? selected.price,
      imageUrl: selected.image_url,
      tags: resolveProductTags(selected.tags, catalog.tags),
      optionGroups: selected.option_groups,
      // Un combo evalúa el horario de cada hijo con el reloj del local (D-5).
      combo: selected.combo,
      comboAvailability: selected.combo ? comboChildAvailability(selected.combo, parts) : undefined,
      disabled,
      availabilityLabel: disabled ? state.label : null,
      schedules: disabled ? scheduleLabels(index.get(selected.product_id)?.category.slots ?? [], selected.slots) : [],
    };
  }, [selected, catalog.tags, availability, index, parts]);
  const inCart = inCartCount(selected?.product_id ?? '');
  // Última fila incompleta: se rellena con celdas vacías para que las tarjetas no se estiren.
  const padded: (PublicProduct | null)[] = [...products];
  while (columns > 1 && padded.length % columns !== 0) padded.push(null);

  const cardProps = (item: PublicProduct) => {
    const state = availability.products[item.product_id];
    // Un combo bloqueado por sus hijos se marca igual que un producto agotado o fuera de franja (D-5).
    const childState = item.combo ? comboChildAvailability(item.combo, parts) : undefined;
    const comboBlock = comboBlockedState(childState);
    const disabled = Boolean(state?.disabled) || comboBlock.disabled;
    const availabilityLabel = state?.disabled ? state.label : comboBlock.label;
    // Un combo con alternativas con recargo o con variante F5 muestra "Desde" (F6-N3).
    const from =
      hasVariantGroup(item.option_groups) ||
      (item.combo !== null && comboHasPremium(item.combo, item.option_groups));
    const configurable = item.option_groups.length > 0 || item.combo !== null;
    return {
      name: item.name,
      description: item.description ?? undefined,
      price: formatPrice(availability.prices[item.product_id] ?? item.price),
      priceFrom: from,
      chooseOptions: configurable,
      imageUrl: item.image_url,
      tags: cardTags(resolveProductTags(item.tags, catalog.tags)),
      reserveTagRow,
      disabled,
      availabilityLabel,
      reserveAvailabilityRow,
      // Con grupos o combos no se agrega a ciegas: el "+" abre la hoja para configurar (F5/F6).
      onAdd: () => (configurable ? setSelected(item) : onAdd(item)),
      onPress: () => setSelected(item),
    };
  };

  return (
    <View style={styles.view}>
      <CatalogBackground />

      {theme.images.banner ? (
        <Image
          source={{ uri: theme.images.banner }}
          style={styles.banner}
          contentFit="cover"
          accessibilityLabel="Banner del local"
        />
      ) : null}

      <StoreHeader
        title={theme.title}
        themed
        tenant={catalog.tenant.name}
        store={catalog.store.name}
        logo={theme.images.logo}
      />

      {categories.length === 0 ? (
        <View style={styles.empty}>
          <FeedbackState
            type="empty"
            title="Todavía no hay productos disponibles"
            message="Pronto vas a encontrar novedades en este local."
          />
        </View>
      ) : (
        <>
          <CategoryNav
            categories={categories}
            activeId={selectedId ?? ''}
            availability={availability.categories}
            onSelect={(id) => setActiveId(id)}
          />
          {activeCategoryState?.disabled && activeCategoryState.label ? (
            <Text
              numberOfLines={1}
              style={[styles.categoryNotice, { color: colors.muted, fontFamily: fonts.medium }]}
            >
              Fuera de horario · {activeCategoryState.label}
            </Text>
          ) : null}
          {capReached ? (
            <Text
              accessibilityRole="alert"
              style={[styles.cap, { backgroundColor: colors.dangerSoft, color: colors.dangerText, fontFamily: fonts.medium }]}
            >
              El pedido admite hasta {MAX_LINES} líneas.
            </Text>
          ) : null}
          {phoneLayout ? (
            // Marco del backoffice: lista simple (el ScrollView del editor no admite
            // VirtualizedLists anidados) con su propio scroll dentro del marco.
            <ScrollView nestedScrollEnabled contentContainerStyle={styles.list}>
              {columns === 1
                ? products.map((item) => <ProductCard key={item.product_id} {...cardProps(item)} />)
                : chunkRows(products, columns).map((row, index) => (
                    <View key={index} style={styles.gridRow}>
                      {row.map((item, i) => (
                        <View key={item ? item.product_id : `pad-${i}`} style={styles.cell}>
                          {item ? <ProductCard {...cardProps(item)} /> : null}
                        </View>
                      ))}
                    </View>
                  ))}
            </ScrollView>
          ) : (
            <FlatList
              data={padded}
              keyExtractor={(p, i) => (p ? p.product_id : `pad-${i}`)}
              key={columns}
              numColumns={columns}
              columnWrapperStyle={columns > 1 ? styles.columns : undefined}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <View style={columns > 1 ? styles.cell : undefined}>
                  {item ? <ProductCard {...cardProps(item)} /> : null}
                </View>
              )}
            />
          )}
        </>
      )}

      <StickyFooter>
        <Button
          title={cartButtonLabel(itemCount, totalCents)}
          fullWidth
          // Menos padding y fuente para que el resumen entre en una línea a 360px.
          style={styles.cartButton}
          textStyle={styles.cartText}
          disabled={!interactive || itemCount === 0}
          onPress={onOpenCart}
        />
      </StickyFooter>

      <ProductDetailSheet
        product={detail}
        maxQuantity={MAX_QUANTITY - inCart}
        addDisabled={!interactive}
        onClose={() => setSelected(null)}
        onAdd={(q, options, children) => {
          // La hoja ya muestra el precio vigente: se congela ese base + recargos.
          if (selected) onAdd({ ...selected, price: detail?.price ?? selected.price }, q, options, children);
          setSelected(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  view: { flex: 1, minHeight: 0 },
  banner: { width: '100%', aspectRatio: 3, maxHeight: 160 },
  empty: { flex: 1, paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.md },
  cap: {
    marginHorizontal: Layout.screenPadding,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontSize: Typography.body,
  },
  categoryNotice: {
    marginHorizontal: Layout.screenPadding,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.sm,
    fontSize: Typography.caption,
  },
  columns: { gap: Spacing.md },
  // Vista previa (ScrollView): la fila de celdas la arma el propio componente.
  gridRow: { flexDirection: 'row', gap: Spacing.md },
  // Partes iguales de la fila; la última fila incompleta trae celdas vacías.
  cell: { flex: 1, minWidth: 0 },
  list: { gap: Spacing.md, paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.sm, paddingBottom: Spacing.lg },
  cartButton: { paddingHorizontal: Spacing.md },
  cartText: { fontSize: Typography.bodyLarge },
});
