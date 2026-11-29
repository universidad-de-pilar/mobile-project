import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFocusRing } from './focus-ring';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from './tokens';

type TopBarProps = { title: string; store?: string; onBack?: () => void };

export function TopBar({ title, store, onBack }: TopBarProps) {
  const { top } = useSafeAreaInsets();
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <View style={[styles.bar, { height: 64 + top, paddingTop: top }]}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={onBack}
          {...focusProps}
          style={({ pressed }) => [styles.back, pressed && styles.backPressed, ringStyle]}
        >
          <Ionicons name="chevron-back" size={22} color={Colors.ink} />
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {store ? (
        <View accessibilityLabel={`Local: ${store}`} style={styles.store}>
          <Ionicons name="storefront-outline" size={16} color={Colors.muted} />
          <Text numberOfLines={1} style={styles.storeText}>{store}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Layout.screenPadding,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  back: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    marginLeft: -Spacing.md,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPressed: { backgroundColor: Colors.subtle },
  title: { flex: 1, color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.subtitle, letterSpacing: -0.3 },
  store: { maxWidth: '50%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  storeText: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.body },
});
