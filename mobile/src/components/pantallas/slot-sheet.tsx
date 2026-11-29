import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SegmentButton } from '@/components/admin/choice';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import type { Playlist } from '@/lib/admin-api';
import { DAY_LABELS, DAY_SHORTCUTS, endOptions, formatTime, startOptions, toggleDay, type SlotInput } from '@/lib/schedule-rules';

type Props = { initial: SlotInput | null; playlists: Playlist[]; onSave: (slot: SlotInput) => void; onClose: () => void };

/** Add or edit a special schedule. Mount it only while open so the form starts from `initial`. */
export function SlotSheet({ initial, playlists, onSave, onClose }: Props) {
  // En pantalla ancha se muestra como diálogo centrado; en el celular, como hoja inferior.
  const wide = useWide();
  const [playlistId, setPlaylistId] = useState(initial?.playlist_id ?? playlists[0]?.playlist_id ?? '');
  const [days, setDays] = useState(initial?.days ?? 31);
  const [start, setStart] = useState(initial?.start ?? '08:00');
  const [end, setEnd] = useState(initial?.end ?? '12:00');

  const ends = endOptions(start);
  const pickStart = (t: string) => {
    setStart(t);
    if (end <= t) setEnd(endOptions(t)[0]);
  };

  return (
    <Modal transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, wide && styles.dialog]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{initial ? 'Editar horario' : 'Nuevo horario especial'}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            <SearchSelect
              label="Qué se muestra"
              value={playlistId || null}
              options={playlists.map((p) => ({ id: p.playlist_id, label: p.name }))}
              onChange={(id) => setPlaylistId(id ?? '')}
            />

            <View style={styles.group}>
              <Text style={styles.label}>Días</Text>
              <View style={styles.row}>
                {DAY_SHORTCUTS.map((d) => (
                  <SegmentButton key={d.label} label={d.label} selected={days === d.mask} onPress={() => setDays(d.mask)} />
                ))}
              </View>
              <View style={styles.row}>
                {DAY_LABELS.map((d, i) => (
                  <SegmentButton key={d} label={d} selected={Boolean(days & (1 << i))} onPress={() => setDays(toggleDay(days, i))} />
                ))}
              </View>
            </View>

            <View style={styles.times}>
              <TimeColumn label="Desde" options={startOptions} value={start} onPick={pickStart} />
              <TimeColumn label="Hasta" options={ends} value={end} onPick={setEnd} />
            </View>
          </ScrollView>
          <View style={styles.footer}>
            <Button title="Cancelar" variant="secondary" size="compact" onPress={onClose} />
            <Button title="Guardar horario" size="compact" disabled={!playlistId || days < 1} onPress={() => onSave({ playlist_id: playlistId, days, start, end })} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function TimeColumn({ label, options, value, onPick }: { label: string; options: string[]; value: string; onPick: (t: string) => void }) {
  return (
    <View style={styles.column}>
      <Text style={styles.label}>{label}</Text>
      <ScrollView nestedScrollEnabled style={styles.timeList}>
        {options.map((t) => (
          <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: t === value }} onPress={() => onPick(t)} style={[styles.time, t === value && styles.timeOn]}>
            <Text style={[styles.timeText, t === value && styles.timeTextOn]}>{formatTime(t)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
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
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  times: { flexDirection: 'row', gap: Spacing.md },
  column: { flex: 1, gap: Spacing.xs },
  timeList: { height: Layout.minTouchTarget * 3, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm },
  time: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  timeOn: { backgroundColor: Colors.ink },
  timeText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body, fontVariant: ['tabular-nums'] },
  timeTextOn: { color: Colors.surface },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.subtle },
});
