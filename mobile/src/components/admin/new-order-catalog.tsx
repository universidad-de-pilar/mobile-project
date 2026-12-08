import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, type ListRenderItem } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { NewOrderRow, ROW_HEIGHT } from '@/components/admin/new-order-row';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Layout, Radius, Spacing } from '@/components/ui/mostrador/tokens';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import type { Category, Product } from '@/lib/admin-api';
import { searchOrderable, type OrderableCatalog } from '@/lib/admin-order-rules';

const ALL = 'all';

type NewOrderCatalogProps = {
  catalog: OrderableCatalog<Product>;
  categories: Category[];
  quantities: Map<string, number>;
  disabled: boolean;
  /** Precio vigente por producto (zona y reloj del local); estable para no romper la memoización. */
  priceOf: (product: Product) => string;
  /** Debe ser estable (dispatch del reducer): las filas están memoizadas. */
  onChange: (product: Product, quantity: number) => void;
  /** Abre la hoja de opciones del producto; debe ser estable. */
  onConfigure: (product: Product) => void;
};

const keyOf = (p: Product) => p.product_id;
const layoutOf = (_: ArrayLike<Product> | null | undefined, index: number) => ({
  length: ROW_HEIGHT,
  offset: ROW_HEIGHT * index,
  index,
});

/** Buscador, pestañas por categoría y listado virtualizado del catálogo pedible. */
export const NewOrderCatalog = memo(function NewOrderCatalog({
  catalog,
  categories,
  quantities,
  disabled,
  priceOf,
  onChange,
  onConfigure,
}: NewOrderCatalogProps) {
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Product>>(null);
  const tabs = useMemo(
    () => [{ key: ALL, label: 'Todas' }, ...categories.map((c) => ({ key: c.category_id, label: c.name }))],
    [categories],
  );
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.category_id, c.name])), [categories]);
  const visible = useMemo(() => searchOrderable(catalog, query, categoryId), [catalog, query, categoryId]);

  const backToTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: false });
  const onQuery = (text: string) => {
    setQuery(text);
    backToTop();
  };
  const onCategory = (key: string) => {
    if (disabled) return;
    setCategoryId(key === ALL ? null : key);
    backToTop();
  };

  const renderItem: ListRenderItem<Product> = useCallback(
    ({ item }) => (
      <NewOrderRow
        product={item}
        price={priceOf(item)}
        quantity={quantities.get(item.product_id) ?? 0}
        disabled={disabled}
        categoryName={categoryId ? undefined : categoryNames.get(item.category_id)}
        onChange={onChange}
        onConfigure={onConfigure}
      />
    ),
    [quantities, disabled, categoryId, categoryNames, priceOf, onChange, onConfigure],
  );

  const filtering = Boolean(query.trim()) || categoryId !== null;
  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <TextField
          accessibilityLabel="Buscar producto"
          placeholder="Buscar producto"
          value={query}
          onChangeText={onQuery}
          editable={!disabled}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <UnderlineTabs items={tabs} activeKey={categoryId ?? ALL} onSelect={onCategory} />
      </View>
      {visible.length === 0 ? (
        <View style={styles.state}>
          <AdminState
            type="empty"
            title={filtering ? 'Sin resultados' : 'No hay productos disponibles'}
            message={filtering ? 'Ningún producto coincide con la búsqueda.' : 'Cargá o habilitá productos en el catálogo.'}
          />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.list}
          data={visible}
          extraData={quantities}
          renderItem={renderItem}
          keyExtractor={keyOf}
          getItemLayout={layoutOf}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  top: { gap: Spacing.lg, paddingHorizontal: Layout.screenPadding, paddingTop: Spacing.lg, paddingBottom: Spacing.sm },
  state: { paddingHorizontal: Layout.screenPadding },
  list: {
    flex: 1,
    marginHorizontal: Layout.screenPadding,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
});
