import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

/** Inline yes/no confirmation (Alert is a no-op on web). */
export function ConfirmPanel({
  message,
  confirmLabel,
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
}: {
  message: string;
  confirmLabel: string;
  /** `danger` para acciones destructivas; `primary` para confirmar. */
  confirmVariant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <View accessibilityRole="alert" style={styles.panel}>
      <Text style={styles.message}>{message}</Text>
      <View style={styles.actions}>
        <Button title="No, volver" variant="secondary" size="compact" onPress={onCancel} />
        <Button title={confirmLabel} variant={confirmVariant} size="compact" onPress={onConfirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.dangerSoft,
    backgroundColor: Colors.surface,
  },
  message: { flex: 1, minWidth: 200, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginLeft: 'auto' },
});
