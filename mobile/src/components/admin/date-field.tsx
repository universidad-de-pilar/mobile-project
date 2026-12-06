import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { isValidCalendarDate } from '@/lib/price-rules';

/**
 * Fecha calendario `YYYY-MM-DD` sin dependencias (F3-N2):
 * en web usa el `<input type="date">` nativo; en nativo, tres campos DD/MM/AAAA.
 * Vaciar la fecha la deja abierta (`null`).
 */
type DateFieldProps = {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

/**
 * Valor interno para una fecha nativa a medio completar: el editor lo trata como
 * fecha inválida (bloquea Guardar) y nunca se envía al backend.
 */
export const PARTIAL_DATE = '0000-00-00';

export type DateInput = {
  /** `null` = abierta (vacía); `PARTIAL_DATE` = parcial. */
  value: string | null;
  empty: boolean;
  partial: boolean;
  invalid: boolean;
};

/**
 * Regla pura de los tres subcampos DD/MM/AAAA:
 * los tres vacíos son "abierta"; una fecha incompleta es inválida, no abierta.
 */
export function parseDateInput(day: string, month: string, year: string): DateInput {
  if (!day && !month && !year) return { value: null, empty: true, partial: false, invalid: false };
  const complete = day.length > 0 && month.length > 0 && year.length === 4;
  if (!complete) return { value: PARTIAL_DATE, empty: false, partial: true, invalid: true };
  const value = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return { value, empty: false, partial: false, invalid: !isValidCalendarDate(value) };
}

const parts = (value: string | null) =>
  value && value !== PARTIAL_DATE
    ? { day: value.slice(8, 10), month: value.slice(5, 7), year: value.slice(0, 4) }
    : { day: '', month: '', year: '' };

export function DateField(props: DateFieldProps) {
  return Platform.OS === 'web' ? <WebDateField {...props} /> : <NativeDateField {...props} />;
}

// En web el navegador valida el calendario y devuelve siempre `YYYY-MM-DD` o vacío.
function WebDateField({ label, value, onChange, disabled = false, containerStyle }: DateFieldProps) {
  return (
    <View style={[styles.container, containerStyle]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <input
          type="date"
          aria-label={label}
          value={value ?? ''}
          disabled={disabled}
          onChange={(event: { target: { value: string } }) => onChange(event.target.value || null)}
          style={webInputStyle}
        />
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${label}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onChange(null)}
            hitSlop={8}
            style={styles.clear}
          >
            <Text style={styles.clearText}>Quitar</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function NativeDateField({ label, value, onChange, disabled = false, containerStyle }: DateFieldProps) {
  const initial = parts(value);
  const [day, setDay] = useState(initial.day);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  // Última fecha emitida: evita reescribir los campos mientras se escribe.
  const emitted = useRef<string | null>(null);

  useEffect(() => {
    if (value === emitted.current) return;
    emitted.current = value;
    const next = parts(value);
    setDay(next.day);
    setMonth(next.month);
    setYear(next.year);
  }, [value]);

  const current = parseDateInput(day, month, year);

  function update(next: { day: string; month: string; year: string }) {
    setDay(next.day);
    setMonth(next.month);
    setYear(next.year);
    emitted.current = parseDateInput(next.day, next.month, next.year).value;
    onChange(emitted.current);
  }

  const digits = (text: string) => text.replace(/\D/g, '');
  const clear = () => update({ day: '', month: '', year: '' });

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {day || month || year ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${label}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={clear}
            hitSlop={8}
          >
            <Text style={styles.clearText}>Quitar</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.row}>
        <TextInput
          value={day}
          onChangeText={(text) => update({ day: digits(text).slice(0, 2), month, year })}
          placeholder="DD"
          placeholderTextColor={Colors.muted}
          keyboardType="number-pad"
          maxLength={2}
          editable={!disabled}
          accessibilityLabel={`${label}: día`}
          style={[styles.input, styles.day, disabled && styles.inputDisabled]}
        />
        <Text style={styles.separator}>/</Text>
        <TextInput
          value={month}
          onChangeText={(text) => update({ day, month: digits(text).slice(0, 2), year })}
          placeholder="MM"
          placeholderTextColor={Colors.muted}
          keyboardType="number-pad"
          maxLength={2}
          editable={!disabled}
          accessibilityLabel={`${label}: mes`}
          style={[styles.input, styles.month, disabled && styles.inputDisabled]}
        />
        <Text style={styles.separator}>/</Text>
        <TextInput
          value={year}
          onChangeText={(text) => update({ day, month, year: digits(text).slice(0, 4) })}
          placeholder="AAAA"
          placeholderTextColor={Colors.muted}
          keyboardType="number-pad"
          maxLength={4}
          editable={!disabled}
          accessibilityLabel={`${label}: año`}
          style={[styles.input, styles.year, disabled && styles.inputDisabled]}
        />
      </View>
      {current.invalid ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {current.partial ? 'Completá la fecha o dejala vacía.' : 'Fecha inválida.'}
        </Text>
      ) : null}
    </View>
  );
}

const webInputStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  height: 48,
  boxSizing: 'border-box',
  border: `1px solid ${Colors.border}`,
  borderRadius: Radius.md,
  paddingLeft: Spacing.lg,
  paddingRight: Spacing.sm,
  fontSize: 16,
  fontFamily: Fonts.body,
  color: Colors.ink,
  backgroundColor: Colors.surface,
};

const input: TextStyle = {
  height: 48,
  borderWidth: 1,
  borderColor: Colors.border,
  borderRadius: Radius.md,
  paddingHorizontal: Spacing.md,
  fontSize: 16,
  fontFamily: Fonts.body,
  color: Colors.ink,
  backgroundColor: Colors.surface,
  textAlign: 'center',
};

const styles = StyleSheet.create({
  container: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  input,
  day: { flex: 1 },
  month: { flex: 1 },
  year: { flex: 1.4 },
  inputDisabled: { backgroundColor: Colors.bg, opacity: 0.65 },
  separator: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.regular },
  clear: { paddingVertical: Spacing.xs },
  clearText: { color: Colors.primary, fontFamily: Fonts.medium, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
