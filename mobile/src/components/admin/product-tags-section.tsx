import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FormSection } from '@/components/admin/form-section';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Tag } from '@/lib/admin-api';

type ProductTagsSectionProps = {
  /** Etiquetas activas más las inactivas ya asignadas (para poder quitarlas). */
  visibleTags: readonly Tag[];
  selectedTags: readonly string[];
  sending: boolean;
  tagsWarning: string | null;
  onToggle: (code: string) => void;
};

/** Sección "Etiquetas" del editor de producto: pastillas para marcar y desmarcar. */
export function ProductTagsSection({ visibleTags, selectedTags, sending, tagsWarning, onToggle }: ProductTagsSectionProps) {
  return (
    <FormSection wide={false} title="Etiquetas" description="Se muestran junto al producto en el menú.">
      {visibleTags.length === 0 ? (
        <Text style={styles.hint}>No hay etiquetas disponibles.</Text>
      ) : (
        <View style={styles.tagRow}>
          {visibleTags.map((tag) => {
            const selected = selectedTags.includes(tag.code);
            return (
              <Pressable
                key={tag.code}
                accessibilityRole="button"
                accessibilityLabel={tag.is_active ? tag.label : `${tag.label} (inactiva)`}
                accessibilityState={{ selected, disabled: sending }}
                disabled={sending}
                onPress={() => onToggle(tag.code)}
                style={[
                  styles.tag,
                  {
                    backgroundColor: selected ? Colors.primarySoft : Colors.surface,
                    borderColor: selected ? Colors.primary : Colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tagText,
                    { color: selected ? Colors.primary : Colors.ink, fontFamily: selected ? Fonts.medium : Fonts.body },
                  ]}
                >
                  {tag.label}
                </Text>
                {selected ? <Ionicons name="checkmark" size={14} color={Colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {tagsWarning ? <Text accessibilityRole="alert" style={styles.error}>{tagsWarning}</Text> : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.pill,
  },
  tagText: { fontSize: Typography.body },
});
