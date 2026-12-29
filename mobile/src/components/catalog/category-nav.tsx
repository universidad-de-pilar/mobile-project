import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import type { AvailabilityState } from '@/lib/catalog-availability';
import { navScrollX } from '@/lib/catalog-rules';
import { useReduceMotion } from '@/lib/use-reduce-motion';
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

/** Navegación horizontal de categorías según el tema: chips o pestañas con subrayado. */
export function CategoryNav({ categories, activeId, availability, onSelect }: CategoryNavProps) {
  const { theme } = useCatalogTokens();
  const scrollRef = useRef<ScrollView>(null);
  const layouts = useRef(new Map<string, { x: number; width: number }>());
  const viewportWidth = useRef(0);
  const scrollX = useRef(0);
  const reduceMotion = useReduceMotion();

  const centerActive = () => {
    const item = layouts.current.get(activeId);
    if (!item || viewportWidth.current <= 0) return;
    const target = navScrollX(item.x, item.width, viewportWidth.current);
    if (Math.abs(target - scrollX.current) < 1) return;
    scrollX.current = target;
    scrollRef.current?.scrollTo({ x: target, animated: reduceMotion === false });
  };

  useEffect(() => {
    centerActive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, categories, reduceMotion]);

  const onItemLayout = (id: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    layouts.current.set(id, { x, width });
    if (id === activeId) centerActive();
  };

  const onViewportLayout = (e: LayoutChangeEvent) => {
    viewportWidth.current = e.nativeEvent.layout.width;
    centerActive();
  };

  const onHorizontalScroll = (e: { nativeEvent: { contentOffset: { x: number } } }) => {
    scrollX.current = e.nativeEvent.contentOffset.x;
  };

  if (theme.categoryStyle === 'tabs') {
    return (
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={onViewportLayout}
        onScroll={onHorizontalScroll}
        scrollEventThrottle={16}
        style={styles.bar}
        contentContainerStyle={styles.tabsContent}
      >
        {categories.map((c) => (
          <CategoryTab
            key={c.category_id}
            label={c.name}
            availabilityLabel={availability?.[c.category_id]?.label}
            active={c.category_id === activeId}
            onLayout={onItemLayout(c.category_id)}
            onSelect={() => onSelect(c.category_id)}
          />
        ))}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={onViewportLayout}
      onScroll={onHorizontalScroll}
      scrollEventThrottle={16}
      style={styles.bar}
      contentContainerStyle={styles.chipsContent}
    >
      {categories.map((c) => {
        const state = availability?.[c.category_id];
        return (
          <View key={c.category_id} onLayout={onItemLayout(c.category_id)}>
            <Chip
              label={c.name}
              active={c.category_id === activeId}
              availabilityLabel={state?.label}
              onPress={() => onSelect(c.category_id)}
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

/** Pestaña de texto con subrayado: activa con peso y subrayado, nunca solo por color. */
function CategoryTab({
  label,
  availabilityLabel,
  active,
  onLayout,
  onSelect,
}: {
  label: string;
  availabilityLabel?: string | null;
  active: boolean;
  onLayout: (e: LayoutChangeEvent) => void;
  onSelect: () => void;
}) {
  const { colors, fonts } = useCatalogTokens();
  const { focusProps, ringStyle } = useFocusRing(colors.accent);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={availabilityLabel ? `${label}, fuera de horario, ${availabilityLabel.toLowerCase()}` : label}
      accessibilityState={{ selected: active }}
      aria-selected={active}
      onPress={onSelect}
      onLayout={onLayout}
      {...focusProps}
      style={[
        styles.tab,
        { borderBottomColor: active ? colors.cta : 'transparent' },
        ringStyle,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.tabText,
          { color: active ? colors.ink : colors.muted, fontFamily: active ? fonts.bold : fonts.medium },
          availabilityLabel && !active && { color: colors.muted, fontFamily: fonts.body },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, flexShrink: 0 },
  chipsContent: { gap: Spacing.sm, paddingHorizontal: Layout.screenPadding, paddingVertical: Spacing.sm },
  tabsContent: { paddingHorizontal: Layout.screenPadding, gap: Spacing.lg },
  tab: {
    minHeight: Layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
    borderBottomWidth: 3,
  },
  tabText: { fontSize: Typography.body },
});
