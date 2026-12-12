import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Checkbox } from '@/components/admin/checkbox';
import { CollapsibleHeader } from '@/components/admin/collapsible-header';
import { IconButton } from '@/components/admin/icon-button';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import type { Product } from '@/lib/admin-api';
import { menuGroupKey, type CandidateGroup } from '@/lib/menu-rules';

type Props = {
  query: string;
  onQueryChange: (query: string) => void;
  busy: boolean;
  limitError: string | null;
  /** El catálogo del comercio todavía no cargó. */
  loading: boolean;
  candidateGroups: CandidateGroup[];
  /** Plegado manual por grupo; sin entrada rige `groupsExpanded`. */
  openGroups: Record<string, boolean>;
  groupsExpanded: boolean;
  onToggleGroup: (key: string, expanded: boolean) => void;
  picked: ReadonlySet<string>;
  onTogglePicked: (productId: string, checked: boolean) => void;
  onSelectGroup: (products: Product[], select: boolean) => void;
  pendingCount: number;
  /** Quedan productos del catálogo fuera del menú. */
  canAddAll: boolean;
  onAddPicked: () => void;
  onAddAll: () => void;
  onClose: () => void;
};

/**
 * Hoja para sumar productos del catálogo al menú. Solo presenta: la búsqueda, la selección
 * y el plegado viven en el editor y se conservan al cerrarla.
 */
export function MenuProductsSheet({
  query,
  onQueryChange,
  busy,
  limitError,
  loading,
  candidateGroups,
  openGroups,
  groupsExpanded,
  onToggleGroup,
  picked,
  onTogglePicked,
  onSelectGroup,
  pendingCount,
  canAddAll,
  onAddPicked,
  onAddAll,
  onClose,
}: Props) {
  const wide = useWide();
  return (
    <Modal transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, wide && styles.dialog]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Agregar productos</Text>
            <IconButton icon="close" label="Cerrar" onPress={onClose} />
          </View>
          <View style={styles.top}>
            <Text style={styles.hint}>Elegí productos del catálogo del comercio; se suman al final de su categoría.</Text>
            <TextField
              accessibilityLabel="Buscar producto para agregar"
              placeholder="Buscar por nombre o SKU"
              value={query}
              onChangeText={onQueryChange}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {limitError ? <Text accessibilityRole="alert" style={styles.error}>{limitError}</Text> : null}
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {loading ? (
              <Text style={styles.hint}>Cargando catálogo...</Text>
            ) : candidateGroups.length === 0 ? (
              <Text style={styles.hint}>
                {query.trim() ? 'Ningún producto coincide con la búsqueda.' : 'No quedan productos para agregar.'}
              </Text>
            ) : (
              candidateGroups.map((group) => {
                const key = menuGroupKey(group.category_id);
                const expanded = openGroups[key] ?? groupsExpanded;
                const allPicked = group.products.every((product) => picked.has(product.product_id));
                const noun = group.products.length === 1 ? 'producto' : 'productos';
                return (
                  <View key={key} style={styles.group}>
                    <CollapsibleHeader
                      variant="bar"
                      expanded={expanded}
                      onToggle={() => onToggleGroup(key, !expanded)}
                      title={group.name}
                      detail={`${group.products.length} ${noun}`}
                      accessibilityLabel={`${group.name}, ${group.products.length} ${noun}`}
                      style={styles.groupHead}
                    />
                    {expanded ? (
                      <View style={styles.candidates}>
                        <Button
                          title={allPicked ? 'Quitar selección' : 'Seleccionar todos'}
                          accessibilityLabel={
                            allPicked ? `Quitar selección de ${group.name}` : `Seleccionar todos los productos de ${group.name}`
                          }
                          variant="ghost"
                          size="compact"
                          disabled={busy}
                          onPress={() => onSelectGroup(group.products, !allPicked)}
                          style={styles.start}
                        />
                        {group.products.map((product) => (
                          <Checkbox
                            key={product.product_id}
                            label={product.sku ? `${product.name} · ${product.sku}` : product.name}
                            checked={picked.has(product.product_id)}
                            onChange={(checked) => onTogglePicked(product.product_id, checked)}
                            disabled={busy}
                            labelLines={2}
                          />
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
          <View style={styles.footer}>
            {canAddAll ? (
              <Button title="Agregar todo el catálogo" variant="secondary" size="compact" disabled={busy} onPress={onAddAll} />
            ) : null}
            <Button
              title={`Agregar seleccionados (${pendingCount})`}
              size="compact"
              disabled={busy || pendingCount === 0}
              onPress={onAddPicked}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Mismo contenedor que CategoryEditorSheet: diálogo centrado en ancho, hoja inferior en el celular.
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 25, 23, 0.45)' },
  overlayWide: { justifyContent: 'center', padding: Spacing.xl },
  sheet: { maxHeight: '92%', width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, overflow: 'hidden' },
  dialog: { borderRadius: Radius.md, maxHeight: '88%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  top: { gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  content: { padding: Spacing.lg, gap: Spacing.md },
  group: { gap: Spacing.sm },
  groupHead: { backgroundColor: Colors.subtle },
  candidates: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, padding: Spacing.xs, gap: 2 },
  start: { alignSelf: 'flex-start' },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.subtle,
  },
});
