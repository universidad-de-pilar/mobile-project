import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';

import { CatalogBackground } from '@/components/catalog/catalog-background';
import { CategoryNav } from '@/components/catalog/category-nav';
import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { ProductCard } from '@/components/ui/mostrador/product-card';
import { ProductDetailSheet } from '@/components/ui/mostrador/product-detail-sheet';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import type { CatalogCategory, PublicCatalog, PublicProduct } from '@/lib/api';
import {
  catalogAvailability,
  catalogHasComboSlots,
  catalogHasDynamicAvailability,
  comboBlockedState,
  comboChildAvailability,
  productIndex,
  scheduleLabels,
} from '@/lib/catalog-availability';
import {
  activeCategoryAt,
  catalogColumns,
  catalogRows,
  catalogSections,
  visibleCategories,
  type CatalogRow,
} from '@/lib/catalog-rules';
import { cartButtonLabel, MAX_LINES, MAX_QUANTITY } from '@/lib/cart-rules';
import { comboHasPremium, type ComboChildSelection } from '@/lib/combo-rules';
import { storeClosedNotice } from '@/lib/delivery-rules';
import { priceDisplay } from '@/lib/price-rules';
import { toLocalParts } from '@/lib/availability-rules';
import { hasVariantGroup, type OptionSelection } from '@/lib/option-rules';
import { cardTags, catalogHasCardChips, resolveProductTags } from '@/lib/product-tags';
import { COVER_SCRIM_GRADIENT } from '@/lib/theme';
import { useAvailabilityNow } from '@/lib/use-availability-now';
import { useReduceMotion } from '@/lib/use-reduce-motion';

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
 * Vista completa del catálogo: portada del tema, búsqueda, categorías continuas,
 * productos y CTA de carrito. La usa el catálogo público y la vista previa del backoffice.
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
  const reduceMotion = useReduceMotion();
  // El reloj también corre por precios condicionados y por el horario de atención del local.
  const hasDynamic = useMemo(() => catalogHasDynamicAvailability(catalog), [catalog]);
  const now = useAvailabilityNow(hasDynamic || catalog.store.opening_hours.length > 0);
  const closedNotice = storeClosedNotice(catalog.store.opening_hours, now, catalog.store.timezone);
  const columns = catalogColumns({ cardVariant: theme.cardVariant, phoneLayout, wide });
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PublicProduct | null>(null);

  const availability = useMemo(() => catalogAvailability(catalog, now), [catalog, now]);
  // Una sola conversión local por render: tarjetas y hoja evalúan el horario de los hijos igual.
  const parts = useMemo(() => toLocalParts(now, catalog.store.timezone), [now, catalog.store.timezone]);
  const index = useMemo(() => productIndex(catalog), [catalog]);
  const categories = visibleCategories(catalog.categories);
  const sections = useMemo(() => catalogSections(catalog.categories, query), [catalog.categories, query]);
  const sectionCategories = useMemo(() => sections.map((section) => section.category), [sections]);
  const activeSectionId = sections.some((section) => section.category.category_id === activeId)
    ? (activeId ?? '')
    : (sections[0]?.category.category_id ?? '');
  const rows = useMemo(() => catalogRows(sections, columns, query), [sections, columns, query]);

  const scrollRef = useRef<ScrollView>(null);
  const sectionRefs = useRef(new Map<string, View>());
  const offsets = useRef(new Map<string, number>());
  const navHeightRef = useRef(0);
  const scrollLockRef = useRef<{ id: string } | null>(null);
  const pendingScrollRef = useRef<string | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollMetricsRef = useRef({ y: 0, viewport: 0, content: 0 });
  const activeSectionIdRef = useRef(activeSectionId);

  useEffect(() => {
    activeSectionIdRef.current = activeSectionId;
  }, [activeSectionId]);

  useEffect(
    () => () => {
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    },
    [],
  );

  // En web la rueda no dispara onScrollBeginDrag: hay que soltar el bloqueo al instante.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const container: any = scrollRef.current;
    const node: any = container?.getScrollableNode?.();
    if (!node?.addEventListener) return;
    const onUserScroll = () => {
      scrollLockRef.current = null;
      pendingScrollRef.current = null;
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
    node.addEventListener('wheel', onUserScroll, { passive: true });
    node.addEventListener('pointerdown', onUserScroll);
    node.addEventListener('touchstart', onUserScroll, { passive: true });
    return () => {
      node.removeEventListener('wheel', onUserScroll);
      node.removeEventListener('pointerdown', onUserScroll);
      node.removeEventListener('touchstart', onUserScroll);
    };
  }, []);

  const releaseLock = () => {
    scrollLockRef.current = null;
    pendingScrollRef.current = null;
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  };

  const applyActiveFromScroll = (y: number, viewport: number, content: number) => {
    const orderedIds = sections.map((section) => section.category.category_id);
    if (orderedIds.length === 0) return;
    if (content > 0 && viewport > 0 && y + viewport >= content - 2) {
      const last = orderedIds[orderedIds.length - 1];
      if (activeSectionIdRef.current !== last) {
        activeSectionIdRef.current = last;
        setActiveId(last);
      }
      return;
    }
    const next = activeCategoryAt(offsets.current, orderedIds, y + navHeightRef.current) ?? orderedIds[0];
    if (next !== activeSectionIdRef.current) {
      activeSectionIdRef.current = next;
      setActiveId(next);
    }
  };

  const scrollToOffset = (y: number, animated: boolean) => {
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated });
  };

  // Espera a que el scroll quede quieto para soltar el bloqueo y recalcular la activa real.
  const scheduleSettle = () => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      if (!scrollLockRef.current) return;
      scrollLockRef.current = null;
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      const { y, viewport, content } = scrollMetricsRef.current;
      applyActiveFromScroll(y, viewport, content);
    }, 120);
  };

  const measureSection = (categoryId: string) => {
    const node = sectionRefs.current.get(categoryId);
    const container: any = scrollRef.current;
    if (!node || !container) return;
    const responder = container.getScrollResponder?.() ?? container;
    const inner = responder.getInnerViewNode?.();
    if (!inner) return;
    (node as any).measureLayout(
      inner,
      (_x: number, y: number) => {
        offsets.current.set(categoryId, y);
        const pending = pendingScrollRef.current;
        if (pending !== categoryId) return;
        pendingScrollRef.current = null;
        scrollToOffset(y - navHeightRef.current, false);
        scheduleSettle();
      },
      () => {},
    );
  };

  const layoutKey = `${columns}:${theme.cardVariant}:${phoneLayout}:${closedNotice ? 1 : 0}`;
  useEffect(() => {
    offsets.current.clear();
    const timer = setTimeout(() => {
      for (const id of sectionRefs.current.keys()) measureSection(id);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, layoutKey]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    scrollMetricsRef.current = {
      y: contentOffset.y,
      viewport: layoutMeasurement.height,
      content: contentSize.height,
    };
    if (scrollLockRef.current) {
      scheduleSettle();
      return;
    }
    applyActiveFromScroll(contentOffset.y, layoutMeasurement.height, contentSize.height);
  };

  const scrollToCategory = (id: string) => {
    activeSectionIdRef.current = id;
    setActiveId(id);
    scrollLockRef.current = { id };
    pendingScrollRef.current = null;
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    safetyTimerRef.current = setTimeout(() => {
      safetyTimerRef.current = null;
      if (!scrollLockRef.current) return;
      pendingScrollRef.current = null;
      scrollLockRef.current = null;
      const { y, viewport, content } = scrollMetricsRef.current;
      applyActiveFromScroll(y, viewport, content);
    }, 2000);
    const target = offsets.current.get(id);
    if (target === undefined) {
      // Si el título todavía no se midió, el onLayout/medición lo desplaza al estar listo.
      pendingScrollRef.current = id;
      measureSection(id);
      return;
    }
    const y = target - navHeightRef.current;
    const viewport = scrollMetricsRef.current.viewport || 800;
    const near = Math.abs(y - scrollMetricsRef.current.y) <= viewport * 1.5;
    scrollToOffset(y, reduceMotion === false && near);
    scheduleSettle();
  };

  const changeQuery = (text: string) => {
    setQuery(text);
    releaseLock();
    setActiveId(null);
    activeSectionIdRef.current = '';
  };

  // Se evalúa sobre todo el catálogo (no solo una categoría) para que la fila de
  // chips reservada no mueva el layout al buscar o cambiar de categoría.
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
      basePrice: selected.price,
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
    const effectivePrice = availability.prices[item.product_id] ?? item.price;
    const price = priceDisplay({
      basePrice: item.price,
      effectivePrice,
      showPreviousPrice: theme.showPreviousPrice,
      from,
    });
    return {
      name: item.name,
      description: item.description ?? undefined,
      price: price.current,
      previousPrice: price.previous,
      priceAccessibilityLabel: price.accessibilityLabel,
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

  const banner = theme.images.banner;
  const integratedCover = Boolean(banner) && theme.headerStyle === 'integrated';
  const cover = (
    <View>
      {integratedCover && banner ? (
        <View style={styles.cover}>
          <Image
            source={{ uri: banner }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityLabel="Banner del local"
          />
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, coverScrimStyle]}
          />
          <StoreHeader
            title={theme.title}
            themed
            overlay
            tenant={catalog.tenant.name}
            store={catalog.store.name}
            logo={theme.images.logo}
          />
        </View>
      ) : (
        <>
          {banner ? (
            <Image
              source={{ uri: banner }}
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
        </>
      )}
    </View>
  );

  const stickyNav = (
    <View
      style={[styles.stickyBar, { backgroundColor: colors.bg, borderBottomColor: colors.border }]}
      onLayout={(e: LayoutChangeEvent) => {
        navHeightRef.current = e.nativeEvent.layout.height;
      }}
    >
      <SearchField value={query} onChange={changeQuery} />
      {sectionCategories.length > 0 ? (
        <CategoryNav
          categories={sectionCategories}
          activeId={activeSectionId}
          availability={availability.categories}
          onSelect={scrollToCategory}
        />
      ) : null}
      {closedNotice ? (
        <Text
          accessibilityRole="alert"
          style={[styles.closedNotice, { backgroundColor: colors.dangerSoft, color: colors.dangerText, fontFamily: fonts.medium }]}
        >
          {closedNotice}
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
    </View>
  );

  const renderSectionHeader = (category: CatalogCategory, key: string) => {
    const state = availability.categories[category.category_id];
    return (
      <View
        key={key}
        ref={(node) => {
          if (node) sectionRefs.current.set(category.category_id, node);
          else sectionRefs.current.delete(category.category_id);
        }}
        onLayout={(e) => {
          // El título es hijo directo del contenido del ScrollView: su y es el offset real.
          offsets.current.set(category.category_id, e.nativeEvent.layout.y);
          measureSection(category.category_id);
        }}
        style={styles.sectionHeader}
      >
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.subtitle }]}
        >
          {category.name}
        </Text>
        {state?.disabled && state.label ? (
          <Text style={[styles.categoryNotice, { color: colors.muted, fontFamily: fonts.medium }]}>
            Fuera de horario · {state.label}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderRow = (row: CatalogRow) => {
    if (row.kind === 'section') return renderSectionHeader(row.category, row.key);
    if (row.kind === 'empty') {
      return (
        <View key={row.key} style={styles.emptyRow}>
          <FeedbackState
            type="empty"
            title={`No encontramos productos para «${row.query}»`}
            message="Probá con otro nombre o quitá el filtro."
          />
        </View>
      );
    }
    return (
      <View key={row.key} style={styles.gridRow}>
        {row.items.map((item, i) => (
          <View key={item ? item.product_id : `pad-${i}`} style={styles.cell}>
            {item ? <ProductCard {...cardProps(item)} /> : null}
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.view}>
      <CatalogBackground />

      {categories.length === 0 ? (
        <>
          {cover}
          <View style={styles.empty}>
            <FeedbackState
              type="empty"
              title="Todavía no hay productos disponibles"
              message="Pronto vas a encontrar novedades en este local."
            />
          </View>
        </>
      ) : (
        <ScrollView
          ref={scrollRef}
          nestedScrollEnabled={phoneLayout}
          stickyHeaderIndices={[1]}
          contentContainerStyle={styles.scrollContent}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={releaseLock}
        >
          {cover}
          {stickyNav}
          {rows.map((row) => renderRow(row))}
        </ScrollView>
      )}

      {itemCount > 0 ? (
        <StickyFooter>
          <Button
            title={cartButtonLabel(itemCount, totalCents)}
            fullWidth
            // Menos padding y fuente para que el resumen entre en una línea a 360px.
            style={styles.cartButton}
            textStyle={styles.cartText}
            disabled={!interactive}
            onPress={onOpenCart}
          />
        </StickyFooter>
      ) : null}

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

/** Campo de búsqueda siempre visible en la cabecera fija de la carta. */
function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const [focused, setFocused] = useState(false);
  const { focusProps, ringStyle } = useFocusRing(colors.accent);
  return (
    <View style={styles.searchWrap}>
      <View
        style={[
          styles.searchBox,
          {
            borderColor: focused ? colors.accent : colors.border,
            backgroundColor: colors.surface,
            borderRadius: shapes.button,
          },
        ]}
      >
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Buscar en la carta"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Buscar en la carta"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          style={[styles.searchInput, { color: colors.ink, fontFamily: fonts.body }]}
        />
        {value.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda"
            onPress={() => onChange('')}
            {...focusProps}
            style={[styles.clearButton, ringStyle]}
          >
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// react-native-web solo reconoce la propiedad CSS; React Native 0.86, solo la experimental.
const coverScrimStyle = (
  Platform.OS === 'web'
    ? { backgroundImage: COVER_SCRIM_GRADIENT }
    : { experimental_backgroundImage: COVER_SCRIM_GRADIENT }
) as ViewStyle;

const styles = StyleSheet.create({
  view: { flex: 1, minHeight: 0 },
  cover: { width: '100%', minHeight: 250, justifyContent: 'flex-end', overflow: 'hidden' },
  banner: { width: '100%', aspectRatio: 3, maxHeight: 160 },
  stickyBar: { borderBottomWidth: 1, zIndex: 2 },
  searchWrap: { paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.sm, paddingBottom: Spacing.xs },
  searchBox: {
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingLeft: Spacing.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    fontSize: Typography.regular,
  },
  clearButton: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cap: {
    marginHorizontal: Layout.screenPadding,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
    borderRadius: 12,
    fontSize: Typography.body,
  },
  closedNotice: {
    marginHorizontal: Layout.screenPadding,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: 8,
    fontSize: Typography.caption,
  },
  sectionHeader: {
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: 2,
  },
  sectionTitle: { fontSize: Typography.large },
  categoryNotice: { fontSize: Typography.caption },
  scrollContent: { paddingBottom: Spacing.lg },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Layout.screenPadding,
    marginBottom: Spacing.md,
  },
  // Partes iguales de la fila; la última fila incompleta trae celdas vacías.
  cell: { flex: 1, minWidth: 0 },
  empty: { paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.md },
  emptyRow: { paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.sm },
  cartButton: { paddingHorizontal: Spacing.md },
  cartText: { fontSize: Typography.bodyLarge },
});
