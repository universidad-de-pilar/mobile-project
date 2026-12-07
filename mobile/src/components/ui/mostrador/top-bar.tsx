import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/context/SessionContext';

import { useFocusRing } from './focus-ring';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from './tokens';

type TopBarProps = { title: string; store?: string; onBack?: () => void };

export function TopBar({ title, store, onBack }: TopBarProps) {
  const { top } = useSafeAreaInsets();
  const { focusProps, ringStyle } = useFocusRing();
  const { me, store: currentStore, canSwitchStore, selectStore } = useSession();
  const [open, setOpen] = useState(false);
  const switchable = Boolean(store && canSwitchStore);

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
        switchable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Local: ${store}. Cambiar de local`}
            onPress={() => setOpen(true)}
            {...focusProps}
            style={({ pressed }) => [styles.store, styles.storeSwitch, pressed && styles.storePressed, ringStyle]}
          >
            <Ionicons name="storefront-outline" size={16} color={Colors.muted} />
            <Text numberOfLines={1} style={styles.storeText}>{store}</Text>
            <Ionicons name="chevron-down" size={14} color={Colors.muted} />
          </Pressable>
        ) : (
          <View accessibilityLabel={`Local: ${store}`} style={styles.store}>
            <Ionicons name="storefront-outline" size={16} color={Colors.muted} />
            <Text numberOfLines={1} style={styles.storeText}>{store}</Text>
          </View>
        )
      ) : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.dialogTitle}>Elegir local</Text>
            <ScrollView contentContainerStyle={styles.list}>
              {(me?.stores ?? []).map((candidate) => {
                const selected = candidate.store_id === currentStore?.store_id;
                return (
                  <Pressable
                    key={candidate.store_id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={candidate.name}
                    onPress={() => {
                      selectStore(candidate.store_id);
                      setOpen(false);
                    }}
                    style={({ hovered }) => [styles.option, (hovered || selected) && styles.optionActive]}
                  >
                    <Text numberOfLines={1} style={[styles.optionText, selected && styles.optionSelected]}>
                      {candidate.name}
                    </Text>
                    {selected ? <Ionicons name="checkmark" size={18} color={Colors.ink} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  storeSwitch: {
    minHeight: 36,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  storePressed: { backgroundColor: Colors.subtle },
  storeText: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.body },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl, backgroundColor: 'rgba(28, 25, 23, 0.45)' },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '70%',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  dialogTitle: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    color: Colors.ink,
    fontFamily: Fonts.subtitle,
    fontSize: Typography.regular,
  },
  list: { padding: Spacing.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
  },
  optionActive: { backgroundColor: Colors.subtle },
  optionText: { flex: 1, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
  optionSelected: { fontFamily: Fonts.bold },
});
