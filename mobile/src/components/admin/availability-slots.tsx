import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SlotSheet } from '@/components/pantallas/slot-sheet';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { MAX_SLOTS_PER_OWNER, type AvailabilitySlot } from '@/lib/availability-rules';
import { slotLabel } from '@/lib/schedule-rules';

type ListProps = {
  slots: AvailabilitySlot[];
  onChange: (next: AvailabilitySlot[]) => void;
  disabled?: boolean;
  /** Tope del contenedor; por defecto el de la disponibilidad del producto (50). */
  maxSlots?: number;
  /** Texto cuando no hay franjas; por defecto, el de disponibilidad del producto. */
  emptyHint?: string;
};

const DEFAULT_EMPTY = 'Sin horarios: se puede pedir siempre que esté disponible.';

type SlotListProps = ListProps & {
  /** 'chips': franjas compactas en fila que se acomodan en varias líneas. */
  layout?: 'list' | 'chips';
};

/** Lista de franjas con quitar; el contenedor decide cómo agregar. */
export function SlotList({ slots, onChange, disabled = false, emptyHint = DEFAULT_EMPTY, layout = 'list' }: SlotListProps) {
  const remove = (index: number) => onChange(slots.filter((_, i) => i !== index));

  if (layout === 'chips') {
    return (
      <View style={styles.root}>
        {slots.length === 0 ? <Text style={styles.hint}>{emptyHint}</Text> : null}
        {slots.length > 0 ? (
          <View style={styles.chips}>
            {slots.map((slot, index) => {
              const label = slotLabel(slot.days, slot.start, slot.end);
              return (
                <View key={`${slot.days}:${slot.start}:${slot.end}:${index}`} style={styles.chip}>
                  <Text style={styles.chipText}>{label}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Quitar horario ${label}`}
                    accessibilityState={{ disabled }}
                    disabled={disabled}
                    onPress={() => remove(index)}
                    hitSlop={6}
                    style={({ hovered }) => [styles.chipRemove, hovered && styles.removeHover]}
                  >
                    <Ionicons name="close" size={14} color={Colors.muted} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {slots.length === 0 ? <Text style={styles.hint}>{emptyHint}</Text> : null}
      {slots.map((slot, index) => {
        const label = slotLabel(slot.days, slot.start, slot.end);
        return (
          <View key={`${slot.days}:${slot.start}:${slot.end}:${index}`} style={styles.line}>
            <Ionicons name="time-outline" size={18} color={Colors.muted} />
            <Text style={styles.text}>{label}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Quitar horario ${label}`}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => remove(index)}
              style={({ hovered }) => [styles.remove, hovered && styles.removeHover]}
            >
              <Ionicons name="close" size={18} color={Colors.muted} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** Lista con el alta en su propia hoja; para pantallas que no son un modal (editor de producto). */
export function AvailabilitySlotList({
  slots,
  onChange,
  disabled = false,
  maxSlots = MAX_SLOTS_PER_OWNER,
  emptyHint,
  layout,
}: SlotListProps) {
  const [open, setOpen] = useState(false);
  const full = slots.length >= maxSlots;

  return (
    <View style={styles.root}>
      <SlotList slots={slots} onChange={onChange} disabled={disabled} emptyHint={emptyHint} layout={layout} />
      {full ? <Text style={styles.hint}>{`Máximo ${maxSlots} horarios.`}</Text> : null}
      <Button
        title="Agregar horario"
        variant="secondary"
        size="compact"
        disabled={disabled || full}
        onPress={() => setOpen(true)}
        style={styles.add}
      />
      {open ? (
        <SlotSheet
          hidePlaylist
          maxSlots={maxSlots - slots.length}
          onSave={(added) => {
            onChange([...slots, ...added]);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.sm },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingLeft: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  text: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body, paddingVertical: Spacing.md },
  remove: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  removeHover: { backgroundColor: Colors.dangerSoft },
  add: { alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.caption },
  chipRemove: { width: 24, height: 24, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
});
