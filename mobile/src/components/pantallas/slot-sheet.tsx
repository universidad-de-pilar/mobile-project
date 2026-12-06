import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SlotFields } from '@/components/pantallas/slot-fields';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import type { Playlist } from '@/lib/admin-api';
import { slotsFromSelection, slotLimitMessage, type AvailabilitySlot } from '@/lib/availability-rules';
import type { SlotInput } from '@/lib/schedule-rules';

// Pantallas: una franja con su playlist. Disponibilidad: una o dos franjas (cruce de medianoche), sin playlist.
type ScreenProps = {
  hidePlaylist?: false;
  initial: SlotInput | null;
  playlists: Playlist[];
  onSave: (slot: SlotInput) => void;
  onClose: () => void;
};

type AvailabilityProps = {
  hidePlaylist: true;
  /** Lugares libres del dueño: si el par nocturno no entra, no deja guardar. */
  maxSlots?: number;
  onSave: (slots: AvailabilitySlot[]) => void;
  onClose: () => void;
};

type Props = ScreenProps | AvailabilityProps;

const isAvailability = (props: Props): props is AvailabilityProps => props.hidePlaylist === true;

/** Add or edit a special schedule. Mount it only while open so the form starts from `initial`. */
export function SlotSheet(props: Props) {
  // En pantalla ancha se muestra como diálogo centrado; en el celular, como hoja inferior.
  const wide = useWide();
  const availability = props.hidePlaylist === true;
  const screen = isAvailability(props) ? null : props;
  const [playlistId, setPlaylistId] = useState(screen?.initial?.playlist_id ?? screen?.playlists[0]?.playlist_id ?? '');
  const [days, setDays] = useState(screen?.initial?.days ?? 31);
  const [start, setStart] = useState(screen?.initial?.start ?? '08:00');
  const [end, setEnd] = useState(screen?.initial?.end ?? '12:00');
  const [crossesMidnight, setCrossesMidnight] = useState(false);

  const slots = slotsFromSelection({ days, start, end, crossesMidnight });
  const limitMessage = availability ? slotLimitMessage({ crossesMidnight, remaining: props.maxSlots }) : null;
  const title = availability ? 'Nuevo horario' : screen?.initial ? 'Editar horario' : 'Nuevo horario especial';

  function emit(next: AvailabilitySlot[]) {
    if (isAvailability(props)) return props.onSave(next);
    const [slot] = next;
    props.onSave({ playlist_id: playlistId, ...slot });
  }

  const saveDisabled = limitMessage !== null || days < 1 || (!availability && !playlistId);

  return (
    <Modal transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={props.onClose}>
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={props.onClose} />
        <View style={[styles.sheet, wide && styles.dialog]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            <SlotFields
              playlists={availability ? undefined : screen?.playlists}
              playlistId={playlistId}
              onPlaylistChange={setPlaylistId}
              days={days}
              onDaysChange={setDays}
              start={start}
              onStartChange={setStart}
              end={end}
              onEndChange={setEnd}
              crossesMidnight={crossesMidnight}
              onCrossesMidnightChange={setCrossesMidnight}
            />
            {limitMessage ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {limitMessage}
              </Text>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <Button title="Cancelar" variant="secondary" size="compact" onPress={props.onClose} />
            <Button title="Guardar horario" size="compact" disabled={saveDisabled} onPress={() => emit(slots)} />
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
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.subtle },
});
