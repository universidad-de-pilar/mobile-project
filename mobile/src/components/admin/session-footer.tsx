import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type SessionFooterProps = {
  name: string;
  email: string;
  onSignOut: () => void;
  /** Solo con más de un comercio activo: vuelve al selector. */
  onSwitchTenant?: () => void;
};

/** Pie del menú lateral: usuario actual, cambio de comercio y cierre de sesión. */
export function SessionFooter({ name, email, onSignOut, onSwitchTenant }: SessionFooterProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const switchRing = useFocusRing();
  return (
    <View style={styles.container}>
      {onSwitchTenant ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cambiar de comercio"
          onPress={onSwitchTenant}
          {...switchRing.focusProps}
          style={({ hovered }) => [styles.switch, hovered && styles.hovered, switchRing.ringStyle]}
        >
          <Ionicons name="swap-horizontal-outline" size={16} color={Colors.muted} />
          <Text style={styles.switchLabel}>Cambiar de comercio</Text>
        </Pressable>
      ) : null}
      <View style={styles.row}>
        <View style={styles.text}>
          <Text numberOfLines={1} style={styles.name}>{name}</Text>
          <Text numberOfLines={1} style={styles.email}>{email}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar sesión"
          onPress={onSignOut}
          {...focusProps}
          style={({ hovered }) => [styles.button, hovered && styles.hovered, ringStyle]}
        >
          <Ionicons name="log-out-outline" size={18} color={Colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 36,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  switchLabel: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.small },
  text: { flex: 1, minWidth: 0 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.caption },
  email: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  button: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  hovered: { backgroundColor: Colors.subtle },
});
