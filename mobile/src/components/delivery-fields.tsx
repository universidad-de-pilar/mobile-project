import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/ui/mostrador/text-field';
import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { webSpaceActivation } from '@/components/ui/mostrador/web-space';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import {
  DELIVERY_MODE_LABELS,
  MAX_DELIVERY_ADDRESS,
  MAX_DELIVERY_FLOOR,
  MAX_DELIVERY_PHONE,
  MAX_TABLE_NUMBER,
  type DeliveryFieldErrors,
  type DeliveryForm,
  type DeliveryMode,
} from '@/lib/delivery-rules';

type DeliveryFieldsProps = {
  /** Modos que ofrece el local; con uno solo no hay selector. */
  offered: DeliveryMode[];
  /** Modo efectivo seleccionado (null si falta elegir entre varios). */
  mode: DeliveryMode | null;
  onSelectMode: (mode: DeliveryMode) => void;
  form: DeliveryForm;
  onChange: (field: keyof DeliveryForm, value: string) => void;
  errors?: DeliveryFieldErrors;
  disabled?: boolean;
  title?: string;
};

/** Selector de modalidad y campos condicionales de entrega; lo comparten autopedido y backoffice. */
export function DeliveryFields({
  offered,
  mode,
  onSelectMode,
  form,
  onChange,
  errors = {},
  disabled = false,
  title = '¿Cómo lo querés recibir?',
}: DeliveryFieldsProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  return (
    <View style={styles.root}>
      {offered.length > 1 ? (
        <View style={styles.group}>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.medium }]}>{title}</Text>
          <View accessibilityRole="radiogroup" style={styles.options}>
            {offered.map((option) => {
              const selected = mode === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled }}
                  aria-checked={selected}
                  accessibilityLabel={DELIVERY_MODE_LABELS[option]}
                  disabled={disabled}
                  onPress={() => onSelectMode(option)}
                  {...webSpaceActivation(() => onSelectMode(option))}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      borderColor: selected ? colors.accent : colors.border,
                      backgroundColor: colors.surface,
                      borderRadius: shapes.button,
                    },
                    pressed && !disabled && styles.optionPressed,
                    disabled && styles.optionDisabled,
                  ]}
                >
                  <View style={[styles.radio, { borderColor: selected ? colors.accent : colors.border }]}>
                    {selected ? <View style={[styles.radioDot, { backgroundColor: colors.accent }]} /> : null}
                  </View>
                  <Text style={[styles.optionText, { color: colors.ink, fontFamily: fonts.body }]}>
                    {DELIVERY_MODE_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      {errors.delivery_mode ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger, fontFamily: fonts.body }]}>
          {errors.delivery_mode}
        </Text>
      ) : null}

      {mode === 'en_el_local' ? (
        <TextField
          label="Mesa (opcional)"
          value={form.tableNumber}
          onChangeText={(value) => onChange('tableNumber', value)}
          maxLength={MAX_TABLE_NUMBER + 1}
          editable={!disabled}
          error={errors.table_number}
          placeholder="Ej. 5"
          autoComplete="off"
        />
      ) : null}

      {mode === 'envio' ? (
        <View style={styles.group}>
          <TextField
            label="Dirección de entrega"
            value={form.address}
            onChangeText={(value) => onChange('address', value)}
            maxLength={MAX_DELIVERY_ADDRESS + 1}
            editable={!disabled}
            error={errors.delivery_address}
            placeholder="Calle, número, localidad"
            autoComplete="street-address"
            autoCapitalize="words"
          />
          <TextField
            label="Piso, depto o referencia (opcional)"
            value={form.floor}
            onChangeText={(value) => onChange('floor', value)}
            maxLength={MAX_DELIVERY_FLOOR + 1}
            editable={!disabled}
            error={errors.delivery_floor}
            placeholder="Ej. Piso 3 B"
            autoComplete="off"
          />
          <TextField
            label="Teléfono de contacto"
            value={form.phone}
            onChangeText={(value) => onChange('phone', value)}
            maxLength={MAX_DELIVERY_PHONE + 1}
            editable={!disabled}
            error={errors.delivery_phone}
            placeholder="11 2345-6789"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.md },
  group: { gap: Spacing.sm },
  title: { fontSize: Typography.bodyLarge },
  options: { gap: Spacing.sm },
  option: {
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
  },
  optionPressed: { opacity: 0.85 },
  optionDisabled: { opacity: 0.6 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optionText: { fontSize: Typography.bodyLarge },
  error: { fontSize: 12 },
});
