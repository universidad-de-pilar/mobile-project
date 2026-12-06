import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import type { AvailabilityState } from '@/lib/catalog-availability';
import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { Chip } from '@/components/ui/mostrador/chip';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type CategoryNavProps = {
  categories: { category_id: string; name: string }[];
  activeId: string;
  /** Estado por categoría: fuera de horario se ve atenuada y anuncia su horario. */
  availability?: Record<string, AvailabilityState>;
  onSelect: (id: string) => void;
};

/** Navegación de categorías según el tema: chips, lista o grilla. */
export function CategoryNav({ categories, activeId, availability, onSelect }: CategoryNavProps) {
  const { colors, fonts, shapes, theme } = useCatalogTokens();

  if (theme.categoryStyle === 'chips') {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chips}
        contentContainerStyle={styles.chipsContent}
      >
        {categories.map((c) => {
          const state = availability?.[c.category_id];
          return (
            <Chip
              key={c.category_id}
              label={c.name}
              active={c.category_id === activeId}
              availabilityLabel={state?.label}
              onPress={() => onSelect(c.category_id)}
            />
          );
        })}
      </ScrollView>
    );
  }

  if (theme.categoryStyle === 'list') {
    return (
      <View style={styles.stack} accessibilityRole="tablist">
        {categories.map((c) => (
          <CategoryRow
            key={c.category_id}
            label={c.name}
            availabilityLabel={availability?.[c.category_id]?.label}
            active={c.category_id === activeId}
            colors={colors}
            fonts={fonts}
            radius={shapes.category}
            onSelect={() => onSelect(c.category_id)}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={styles.grid} accessibilityRole="tablist">
      {categories.map((c) => (
        <CategoryRow
          key={c.category_id}
          label={c.name}
          availabilityLabel={availability?.[c.category_id]?.label}
          active={c.category_id === activeId}
          colors={colors}
          fonts={fonts}
          radius={shapes.category}
          cell
          onSelect={() => onSelect(c.category_id)}
        />
      ))}
    </View>
  );
}

type RowColors = ReturnType<typeof useCatalogTokens>['colors'];
type RowFonts = ReturnType<typeof useCatalogTokens>['fonts'];

/** Fila de lista o celda de grilla: activa con relleno, borde y peso, nunca solo color. */
function CategoryRow({
  label,
  availabilityLabel,
  active,
  colors,
  fonts,
  radius,
  cell = false,
  onSelect,
}: {
  label: string;
  availabilityLabel?: string | null;
  active: boolean;
  colors: RowColors;
  fonts: RowFonts;
  radius: number;
  cell?: boolean;
  onSelect: () => void;
}) {
  const { focusProps, ringStyle } = useFocusRing(colors.accent);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={availabilityLabel ? `${label}, fuera de horario, ${availabilityLabel.toLowerCase()}` : label}
      accessibilityState={{ selected: active }}
      onPress={onSelect}
      {...focusProps}
      style={[
        styles.row,
        cell && styles.cell,
        {
          // `cta` es el accentText de la paleta: activa con relleno, borde y texto, nunca solo color.
          borderRadius: radius,
          borderColor: active ? colors.cta : colors.border,
          backgroundColor: active ? colors.accentSoft : colors.surface,
        },
        ringStyle,
      ]}
    >
      <Text
        style={[
          styles.rowText,
          { color: active ? colors.cta : colors.ink, fontFamily: active ? fonts.bold : fonts.medium },
          availabilityLabel && !active && { color: colors.muted, fontFamily: fonts.body },
        ]}
      >
        {label}
      </Text>
      {availabilityLabel ? (
        <Text numberOfLines={1} style={[styles.rowAvailability, { color: colors.muted, fontFamily: fonts.body }]}>
          {availabilityLabel}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexGrow: 0, flexShrink: 0 },
  chipsContent: { gap: Spacing.sm, paddingHorizontal: Layout.screenPadding, paddingVertical: Spacing.sm },
  stack: { gap: Spacing.sm, paddingHorizontal: Layout.screenPadding, paddingVertical: Spacing.sm },
  // Dos columnas: base 48% + gap 4% entra justo en cualquier ancho.
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Layout.screenPadding, paddingVertical: Spacing.sm },
  row: {
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  cell: { flexBasis: '48%', flexGrow: 1 } as unknown as ViewStyle,
  rowText: { fontSize: Typography.body },
  rowAvailability: { fontSize: Typography.small, marginTop: 2 },
});
