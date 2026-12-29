import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from './focus-ring';
import { Colors, Fonts, Spacing, Typography } from './tokens';

type UnderlineTabsProps<K extends string> = {
  items: { key: K; label: string }[];
  activeKey: K;
  onSelect: (key: K) => void;
};

/** Pestañas de filtro del backoffice; se desplazan en horizontal si no entran. */
export function UnderlineTabs<K extends string>({ items, activeKey, onSelect }: UnderlineTabsProps<K>) {
  return (
    <View style={styles.rule}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {items.map((item) => (
          <Tab key={item.key} label={item.label} active={item.key === activeKey} onPress={() => onSelect(item.key)} />
        ))}
      </ScrollView>
    </View>
  );
}

function Tab({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      onPress={onPress}
      {...focusProps}
      style={[styles.tab, active && styles.tabActive, ringStyle]}
    >
      <Text style={[styles.text, active && styles.textActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rule: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  tabs: { gap: Spacing.xl },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabActive: { borderBottomColor: Colors.ink },
  text: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.body },
  textActive: { color: Colors.ink, fontFamily: Fonts.bold },
});
