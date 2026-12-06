import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SegmentButton } from '@/components/admin/choice';
import { SearchSelect } from '@/components/admin/search-select';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Playlist } from '@/lib/admin-api';
import { nightEndOptions } from '@/lib/availability-rules';
import { DAY_LABELS, DAY_SHORTCUTS, endOptions, formatTime, startOptions, toggleDay } from '@/lib/schedule-rules';

type Props = {
  /** Sin lista el formulario es de disponibilidad: sin playlist y con fin 24:00 o de madrugada. */
  playlists?: Playlist[];
  playlistId?: string;
  onPlaylistChange?: (id: string) => void;
  days: number;
  onDaysChange: (mask: number) => void;
  start: string;
  onStartChange: (t: string) => void;
  end: string;
  onEndChange: (t: string) => void;
  crossesMidnight: boolean;
  onCrossesMidnightChange: (value: boolean) => void;
};

// El fin nocturno por defecto es 02:00; si el inicio es temprano se usa el último válido.
function defaultNightEnd(start: string) {
  const options = nightEndOptions(start);
  return options.includes('02:00') ? '02:00' : (options[options.length - 1] ?? '00:30');
}

/**
 * Campos de una franja (días, horas y, en disponibilidad, el cruce de medianoche).
 * No incluye scroll ni botones: los pone el contenedor (hoja o paso de un modal).
 */
export function SlotFields({
  playlists,
  playlistId,
  onPlaylistChange,
  days,
  onDaysChange,
  start,
  onStartChange,
  end,
  onEndChange,
  crossesMidnight,
  onCrossesMidnightChange,
}: Props) {
  const availability = playlists === undefined;
  const canCross = availability && nightEndOptions(start).length > 0;
  // La disponibilidad admite 24:00 como fin; la agenda de pantallas sigue con tope 23:59.
  const ends = !availability ? endOptions(start) : crossesMidnight ? nightEndOptions(start) : [...endOptions(start), '24:00'];

  const pickStart = (t: string) => {
    onStartChange(t);
    if (availability && crossesMidnight) {
      if (!(end > '00:00' && end < t)) {
        const options = nightEndOptions(t);
        if (options.length > 0) onEndChange(defaultNightEnd(t));
        else {
          onCrossesMidnightChange(false);
          onEndChange(endOptions(t)[0]);
        }
      }
    } else if (end <= t) onEndChange(endOptions(t)[0]);
  };

  const toggleCross = (value: boolean) => {
    onCrossesMidnightChange(value);
    if (value) {
      if (!(end > '00:00' && end < start)) onEndChange(defaultNightEnd(start));
    } else if (end <= start) {
      onEndChange(endOptions(start)[0]);
    }
  };

  return (
    <>
      {availability ? null : (
        <SearchSelect
          label="Qué se muestra"
          value={(playlistId ?? '') || null}
          options={(playlists ?? []).map((p) => ({ id: p.playlist_id, label: p.name }))}
          onChange={(id) => onPlaylistChange?.(id ?? '')}
        />
      )}

      <View style={styles.group}>
        <Text style={styles.label}>Días</Text>
        <View style={styles.row}>
          {DAY_SHORTCUTS.map((d) => (
            <SegmentButton key={d.label} label={d.label} selected={days === d.mask} onPress={() => onDaysChange(d.mask)} />
          ))}
        </View>
        <View style={styles.row}>
          {DAY_LABELS.map((d, i) => (
            <SegmentButton key={d} label={d} selected={Boolean(days & (1 << i))} onPress={() => onDaysChange(toggleDay(days, i))} />
          ))}
        </View>
      </View>

      <View style={styles.times}>
        <TimeColumn label="Desde" options={startOptions} value={start} onPick={pickStart} />
        <TimeColumn label="Hasta" options={ends} value={end} onPick={onEndChange} />
      </View>

      {availability ? (
        <View style={styles.crossRow}>
          <View style={styles.crossText}>
            <Text style={styles.crossLabel}>Termina al día siguiente</Text>
            <Text style={styles.note}>
              {crossesMidnight
                ? 'Se guardan dos franjas: la madrugada queda en el día siguiente.'
                : canCross
                  ? 'Para horarios como 20:00 a 02:00.'
                  : 'Elegí una hora de inicio posterior a las 00:30.'}
            </Text>
          </View>
          <Toggle
            label="Termina al día siguiente"
            value={crossesMidnight}
            onValueChange={toggleCross}
            disabled={!canCross}
          />
        </View>
      ) : null}
    </>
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
  crossRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  crossText: { flex: 1, gap: 2 },
  crossLabel: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  note: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
});
