import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { FormSection } from '@/components/admin/form-section';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type ProductImageSectionProps = {
  /** Imagen elegida o la guardada; sin valor muestra el ícono vacío. */
  preview: string | null | undefined;
  sending: boolean;
  imageError: string | null;
  onPick: () => void;
};

/** Sección "Imagen" del editor de producto: vista previa y botón para elegirla. */
export function ProductImageSection({ preview, sending, imageError, onPick }: ProductImageSectionProps) {
  return (
    <FormSection wide={false} title="Imagen" description="JPG o PNG, hasta 5 MB.">
      <View style={styles.imageRow}>
        <View style={styles.imageFrame}>
          {preview ? (
            <Image source={{ uri: preview }} style={styles.preview} contentFit="cover" />
          ) : (
            <Ionicons name="image-outline" size={28} color={Colors.muted} />
          )}
        </View>
        <Button
          title={preview ? 'Cambiar imagen' : 'Subir imagen'}
          variant="secondary"
          size="compact"
          onPress={onPick}
          disabled={sending}
          accessibilityLabel="Imagen del producto"
        />
      </View>
      {imageError ? <Text accessibilityRole="alert" style={styles.error}>{imageError}</Text> : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  imageFrame: {
    width: 120,
    height: 120,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%' },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
