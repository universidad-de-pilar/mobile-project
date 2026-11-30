import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  NewOrderSummary,
  type NewOrderSummaryProps,
} from '@/components/admin/new-order-summary';
import { Colors, Layout, Radius } from '@/components/ui/mostrador/tokens';

type NewOrderSheetProps = Omit<NewOrderSummaryProps, 'headerAction'> & {
  visible: boolean;
  onClose: () => void;
};

const CLOSE = 40;

/** Hoja inferior del teléfono con el resumen de la orden (mismo patrón visual que el detalle de producto). */
export function NewOrderSheet({ visible, onClose, ...summary }: NewOrderSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <NewOrderSummary
            {...summary}
            headerAction={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={onClose}
                hitSlop={(Layout.minTouchTarget - CLOSE) / 2}
                style={styles.close}
              >
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            }
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 25, 23, 0.5)' },
  sheet: {
    height: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  close: { width: CLOSE, height: CLOSE, alignItems: 'center', justifyContent: 'center' },
});
