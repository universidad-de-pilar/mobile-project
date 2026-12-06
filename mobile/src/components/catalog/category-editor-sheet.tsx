import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SlotList } from '@/components/admin/availability-slots';
import { SlotFields } from '@/components/pantallas/slot-fields';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { updateCategory, type Category } from '@/lib/admin-api';
import { MAX_SLOTS_PER_OWNER, findOverlap, slotsFromSelection, type AvailabilitySlot } from '@/lib/availability-rules';
import { categoryErrorMessage } from '@/lib/product-rules';
import { createSubmitLock } from '@/lib/submit-lock';

type Props = {
  category: Category;
  onSaved: (category: Category) => void;
  onClose: () => void;
};

type Step = 'list' | 'slot';

/**
 * Nombre y horarios de una categoría; el horario de la categoría aplica a todos sus productos.
 * El alta de franja es un paso dentro de este modal: no se abre otra hoja encima.
 */
export function CategoryEditorSheet({ category, onSaved, onClose }: Props) {
  const wide = useWide();
  const [name, setName] = useState(category.name);
  const [slots, setSlots] = useState<AvailabilitySlot[]>(category.slots ?? []);
  const [step, setStep] = useState<Step>('list');
  const [days, setDays] = useState(31);
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('12:00');
  const [crossesMidnight, setCrossesMidnight] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  const overlap = findOverlap(slots);
  const full = slots.length >= MAX_SLOTS_PER_OWNER;
  const pending = slotsFromSelection({ days, start, end, crossesMidnight });
  const tooMany = slots.length + pending.length > MAX_SLOTS_PER_OWNER;

  function openSlotStep() {
    setDays(31);
    setStart('08:00');
    setEnd('12:00');
    setCrossesMidnight(false);
    setStep('slot');
  }

  function addSlot() {
    if (tooMany || days < 1) return;
    setSlots([...slots, ...pending]);
    setStep('list');
  }

  async function save() {
    const trimmed = name.trim();
    setNameError(!trimmed ? 'Ingresá el nombre.' : trimmed.length > 80 ? 'El nombre admite hasta 80 caracteres.' : null);
    setError(null);
    if (!trimmed || trimmed.length > 80 || overlap || sending || !lock.acquire()) return;
    setSending(true);
    try {
      onSaved(await updateCategory(category.category_id, { name: trimmed, slots }));
    } catch (e) {
      setError(categoryErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  return (
    <Modal transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, wide && styles.dialog]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{step === 'slot' ? 'Nuevo horario' : 'Editar categoría'}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {step === 'slot' ? (
              <>
                <SlotFields
                  days={days}
                  onDaysChange={setDays}
                  start={start}
                  onStartChange={setStart}
                  end={end}
                  onEndChange={setEnd}
                  crossesMidnight={crossesMidnight}
                  onCrossesMidnightChange={setCrossesMidnight}
                />
                {tooMany ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {`No podés superar los ${MAX_SLOTS_PER_OWNER} horarios.`}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <TextField label="Nombre" value={name} onChangeText={setName} editable={!sending} maxLength={80} error={nameError ?? undefined} />
                <View style={styles.group}>
                  <Text style={styles.label}>Horarios</Text>
                  <Text style={styles.hint}>Aplican a todos los productos de la categoría.</Text>
                  <SlotList slots={slots} onChange={setSlots} disabled={sending} />
                  {full ? <Text style={styles.hint}>{`Máximo ${MAX_SLOTS_PER_OWNER} horarios.`}</Text> : null}
                  {overlap ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      Dos horarios se superponen. Revisalos antes de guardar.
                    </Text>
                  ) : null}
                  <Button
                    title="Agregar horario"
                    variant="secondary"
                    size="compact"
                    disabled={sending || full}
                    onPress={openSlotStep}
                    style={styles.add}
                  />
                </View>
                {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              </>
            )}
          </ScrollView>
          <View style={styles.footer}>
            {step === 'slot' ? (
              <>
                <Button title="Volver" variant="secondary" size="compact" onPress={() => setStep('list')} />
                <Button title="Agregar horario" size="compact" disabled={days < 1 || tooMany} onPress={addSlot} />
              </>
            ) : (
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={onClose} disabled={sending} />
                <Button title="Guardar cambios" size="compact" onPress={() => void save()} loading={sending} disabled={Boolean(overlap)} />
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 25, 23, 0.45)' },
  overlayWide: { justifyContent: 'center', padding: Spacing.xl },
  sheet: { maxHeight: '92%', width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, overflow: 'hidden' },
  dialog: { borderRadius: Radius.md, maxHeight: '88%' },
  header: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  group: { gap: Spacing.sm },
  label: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  add: { alignSelf: 'flex-start' },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.subtle },
});
