import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { filterOptions, type SelectOption } from '@/lib/select-rules';

// Más filas que esto no se dibujan: con miles de opciones se pide refinar la búsqueda.
const MAX_VISIBLE = 50;

const WEB_NO_OUTLINE = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

type SearchSelectProps = {
  label: string;
  value: string | null;
  options: SelectOption[];
  onChange: (id: string | null) => void;
  placeholder?: string;
  /** Opción extra para "ninguna", por ejemplo "Nada". */
  noneLabel?: string;
  disabled?: boolean;
  error?: string;
  /** Etiqueta accesible que distingue el campo cuando hay varios iguales (p. ej. por fila). */
  accessibilityLabel?: string;
  /** Sin etiqueta visible (p. ej. en una fila con encabezado de columna); el lector la sigue leyendo. */
  hideLabel?: boolean;
};

/** Lista desplegable con buscador; pensada para listas largas (cientos o miles de opciones). */
export function SearchSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Elegir',
  noneLabel,
  disabled = false,
  error,
  accessibilityLabel,
  hideLabel = false,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { focusProps, ringStyle } = useFocusRing();
  const selected = value ? options.find((o) => o.id === value)?.label : noneLabel;
  const { visible, hidden } = filterOptions(options, query, MAX_VISIBLE);
  const fieldLabel = accessibilityLabel ?? label;

  function pick(id: string | null) {
    onChange(id);
    setOpen(false);
    setQuery('');
  }

  return (
    <View style={styles.field}>
      {hideLabel ? null : <Text style={styles.label}>{label}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${fieldLabel}: ${selected ?? placeholder}`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen((v) => !v)}
        {...focusProps}
        style={[styles.trigger, open && styles.triggerOpen, Boolean(error) && styles.triggerError, disabled && styles.disabled, ringStyle]}
      >
        <Text numberOfLines={1} style={selected ? styles.value : styles.placeholder}>{selected ?? placeholder}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.muted} />
      </Pressable>
      {open ? (
        <View style={styles.panel}>
          <View style={styles.search}>
            <Ionicons name="search" size={16} color={Colors.muted} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar"
              placeholderTextColor={Colors.muted}
              accessibilityLabel={`Buscar en ${fieldLabel}`}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.list}>
            {noneLabel && !query.trim() ? <Option label={noneLabel} selected={value === null} onPress={() => pick(null)} /> : null}
            {visible.map((o) => (
              <Option key={o.id} label={o.label} selected={o.id === value} onPress={() => pick(o.id)} />
            ))}
            {visible.length === 0 ? <Text style={styles.hint}>{options.length ? 'Ninguna coincide con la búsqueda.' : 'No hay opciones.'}</Text> : null}
            {hidden > 0 ? <Text style={styles.hint}>{`Y ${hidden} más. Escribí para acotar la búsqueda.`}</Text> : null}
          </ScrollView>
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Option({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ hovered }) => [styles.option, (hovered || selected) && styles.optionActive]}
    >
      <Text numberOfLines={1} style={[styles.optionText, selected && styles.optionSelected]}>{label}</Text>
      {selected ? <Ionicons name="checkmark" size={16} color={Colors.ink} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: 13 },
  trigger: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  triggerOpen: { borderColor: Colors.ink },
  triggerError: { borderColor: Colors.danger },
  disabled: { opacity: 0.55 },
  value: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.regular },
  placeholder: { flex: 1, color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.regular },
  panel: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, overflow: 'hidden' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  // Sin el contorno del navegador: el foco ya se ve en el panel abierto.
  searchInput: { flex: 1, minHeight: 40, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body, ...WEB_NO_OUTLINE },
  list: { maxHeight: 264, padding: Spacing.xs },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, minHeight: 40, paddingHorizontal: Spacing.md, borderRadius: 6 },
  optionActive: { backgroundColor: Colors.subtle },
  optionText: { flex: 1, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
  optionSelected: { fontFamily: Fonts.bold },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, padding: Spacing.md },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
