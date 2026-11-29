import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type SessionFooterProps = { name: string; email: string; onSignOut: () => void };

/** Pie del menú lateral: usuario actual y botón para cerrar sesión. */
export function SessionFooter({ name, email, onSignOut }: SessionFooterProps) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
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
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  text: { flex: 1, minWidth: 0 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.caption },
  email: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  button: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  hovered: { backgroundColor: Colors.subtle },
});
