import { StyleSheet, View } from 'react-native';

import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Colors, Layout } from '@/components/ui/mostrador/tokens';

export default function NotFound() {
  return (
    <View style={styles.screen}>
      <FeedbackState
        type="error"
        title="No encontramos esta página"
        message="Revisá el enlace o volvé a escanear el QR."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, justifyContent: 'center', padding: Layout.screenPadding },
});
