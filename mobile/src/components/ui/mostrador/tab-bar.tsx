import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SIDEBAR_WIDTH } from '@/lib/layout-rules';

import { useFocusRing } from './focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from './tokens';

export type TabItem = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

type TabBarProps = {
  items: TabItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Sidebar layout for wide screens. */
  vertical?: boolean;
  /** Contenido al pie del menú lateral (usuario y cierre de sesión). */
  footer?: ReactNode;
};

export function TabBar({ items, activeKey, onSelect, vertical, footer }: TabBarProps) {
  const { bottom } = useSafeAreaInsets();
  if (vertical) {
    return (
      <View style={styles.side}>
        <View style={styles.brand}>
          <View style={styles.mark}>
            <Ionicons name="storefront" size={16} color={Colors.surface} />
          </View>
          <Text style={styles.brandText}>mostrador</Text>
        </View>
        <View accessibilityRole="tablist" style={styles.sideItems}>
          {items.map((item) => (
            <SideTab key={item.key} item={item} active={item.key === activeKey} onSelect={onSelect} />
          ))}
        </View>
        {footer ? <View style={styles.sideFooter}>{footer}</View> : null}
      </View>
    );
  }
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { height: 56 + bottom, paddingBottom: bottom }]}>
      {items.map((item) => {
        const active = item.key === activeKey;
        const color = active ? Colors.primary : Colors.muted;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item.key)}
            style={styles.tab}
          >
            <Ionicons name={item.icon} size={22} color={color} />
            <Text style={[styles.label, { color }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SideTab({ item, active, onSelect }: { item: TabItem; active: boolean; onSelect: (key: string) => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  const color = active ? Colors.ink : Colors.muted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(item.key)}
      {...focusProps}
      style={({ hovered }) => [styles.sideTab, (active || hovered) && styles.sideTabActive, ringStyle]}
    >
      {active ? <View style={styles.indicator} /> : null}
      <Ionicons name={item.icon} size={20} color={color} />
      <Text style={[styles.sideLabel, { color }, active && styles.sideLabelActive]}>{item.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontFamily: Fonts.medium, fontSize: Typography.micro },
  side: {
    width: SIDEBAR_WIDTH,
    backgroundColor: Colors.surface,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  // Misma altura que TopBar para que ambas líneas inferiores queden alineadas.
  brand: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.large, letterSpacing: -0.4 },
  sideItems: { flex: 1, padding: Spacing.md, gap: 2 },
  sideFooter: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  sideTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    borderRadius: Radius.sm,
  },
  sideTabActive: { backgroundColor: Colors.subtle },
  indicator: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  sideLabel: { fontFamily: Fonts.medium, fontSize: Typography.body },
  sideLabelActive: { fontFamily: Fonts.bold },
});
