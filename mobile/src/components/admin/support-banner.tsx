import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

/** Franja del modo soporte (D1): recuerda qué comercio se está mirando y cómo salir. */
export function SupportBanner({ tenantName, onExit }: { tenantName: string; onExit: () => void }) {
  return (
    <View accessibilityRole="summary" style={styles.banner}>
      <Ionicons name="construct-outline" size={16} color={Colors.primary} />
      <Text numberOfLines={1} style={styles.text}>Modo soporte · {tenantName}</Text>
      <Button title="Volver al panel" variant="secondary" size="compact" onPress={onExit} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Layout.screenPadding,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.primarySoft,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  text: { flex: 1, minWidth: 0, color: Colors.primary, fontFamily: Fonts.medium, fontSize: Typography.caption },
});
