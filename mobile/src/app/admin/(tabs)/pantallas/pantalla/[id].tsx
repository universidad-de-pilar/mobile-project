import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CollapsibleHeader } from '@/components/admin/collapsible-header';
import { EditorFrame, ScrollPane } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { IconButton } from '@/components/admin/icon-button';
import { RowCard, RowText } from '@/components/admin/row-card';
import { SearchSelect } from '@/components/admin/search-select';
import { FormSection } from '@/components/admin/form-section';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { FirstUpload } from '@/components/pantallas/first-upload';
import { SlotSheet } from '@/components/pantallas/slot-sheet';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { SINGLE_COLUMN_MAX } from '@/lib/layout-rules';
import { getSchedule, listPlaylists, listScreens, pairScreen, saveSchedule, type Playlist, type Screen } from '@/lib/admin-api';
import { normalizePairingInput, pairErrorMessage } from '@/lib/pairing-rules';
import { addSlot, removeSlotAt, scheduleErrorMessage, setDefault, slotLabel, toInput, updateSlot, type ScheduleInput, type SlotInput } from '@/lib/schedule-rules';

type Status = 'idle' | 'saving' | 'saved' | { error: string };
type Sheet = { index: number | null };

/** One screen: what it always shows, special schedules and the TV link. Every change is saved right away. */
export default function ScreenDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { width, onLayout } = useMeasuredWidth(Layout.page.form);
  const { store, me } = useSession();
  const can = (code: string) => Boolean(me?.permissions.includes(code));
  const canEdit = can('screens:update');
  const [screen, setScreen] = useState<Screen | null>(null);
  const [schedule, setSchedule] = useState<ScheduleInput | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [slotNames, setSlotNames] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [confirmIndex, setConfirmIndex] = useState<number | null>(null);
  const [tvOpen, setTvOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [pairStatus, setPairStatus] = useState<'idle' | 'saving' | 'ok' | { error: string }>('idle');

  useEffect(() => {
    if (!store) return;
    Promise.all([listScreens(store.store_id), getSchedule(id), listPlaylists().catch(() => [])])
      .then(([screens, raw, lists]) => {
        const found = screens.find((s) => s.screen_id === id);
        if (!found) return setFailed(true);
        setScreen(found);
        setSchedule(toInput(raw));
        setSlotNames(Object.fromEntries(raw.slots.map((s) => [s.playlist_id, s.playlist_name])));
        setPlaylists(lists);
      })
      .catch(() => setFailed(true));
  }, [id, store]);

  const nameOf = (playlistId: string) => playlists.find((p) => p.playlist_id === playlistId)?.name ?? slotNames[playlistId] ?? 'Lista';

  // Optimistic: show the change, PUT it, and go back to the previous state if the server refuses.
  const commit = useCallback(
    async (next: ScheduleInput) => {
      if (!schedule || status === 'saving') return;
      const prev = schedule;
      setSchedule(next);
      setStatus('saving');
      try {
        const saved = await saveSchedule(id, next);
        setSchedule(toInput(saved));
        setSlotNames((n) => ({ ...n, ...Object.fromEntries(saved.slots.map((s) => [s.playlist_id, s.playlist_name])) }));
        setStatus('saved');
      } catch (e) {
        setSchedule(prev);
        setStatus({ error: scheduleErrorMessage(e) });
      }
    },
    [id, schedule, status],
  );

  async function copy(url: string) {
    try {
      await Clipboard.setStringAsync(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function pair() {
    setPairStatus('saving');
    try {
      await pairScreen(id, pairCode);
      setPairCode('');
      setPairStatus('ok');
    } catch (e) {
      setPairStatus({ error: pairErrorMessage(e) });
    }
  }

  function saveSlot(slot: SlotInput) {
    if (!schedule || !sheet) return;
    void commit(sheet.index === null ? addSlot(schedule, slot) : updateSlot(schedule, sheet.index, slot));
    setSheet(null);
  }

  if (failed || !schedule || !screen) {
    return (
      <View style={styles.screen}>
        <TopBar title="Pantalla" onBack={() => router.back()} />
        <View style={pageContent('narrow')}>
          {failed ? (
            <AdminState type="error" title="No pudimos cargar la pantalla" message="Revisá la conexión e intentá nuevamente." actionLabel="Volver" onAction={() => router.back()} />
          ) : (
            <AdminState type="loading" title="Cargando pantalla..." message="Un momento." />
          )}
        </View>
      </View>
    );
  }

  const saving = status === 'saving';
  const empty = schedule.default_playlist_id === null && schedule.slots.length === 0;
  const canPick = canEdit && playlists.length > 0;
  const playlistOptions = playlists.map((p) => ({ id: p.playlist_id, label: p.name }));

  const statusText =
    status === 'saving' ? 'Guardando...' : status === 'saved' ? 'Guardado' : canEdit ? 'Los cambios se guardan solos.' : undefined;

  // Autoguardado: el encabezado solo muestra el estado, sin acciones ni "cambios sin guardar".
  const header = <EditorHeader summary={statusText} error={typeof status === 'object' ? status.error : null} />;

  return (
    <EditorFrame title={screen.name} onBack={() => router.back()} maxWidth={Layout.page.form} header={header} onLayout={onLayout}>
      <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>

        {empty && canEdit && can('content:create') ? (
          <FirstUpload
            screenName={screen.name}
            onCreated={(list) => {
              setPlaylists((l) => [...l, list]);
              void commit(setDefault(schedule, list.playlist_id));
            }}
          />
        ) : null}

        <FormSection wide={false} title="Siempre muestra" description="Es lo que se ve cuando no hay un horario especial.">
          {canPick ? (
            <SearchSelect
              label="Lista"
              value={schedule.default_playlist_id}
              options={playlistOptions}
              noneLabel="Nada"
              disabled={saving}
              onChange={(playlistId) => void commit(setDefault(schedule, playlistId))}
            />
          ) : (
            <Text style={styles.value}>{schedule.default_playlist_id ? nameOf(schedule.default_playlist_id) : 'Nada'}</Text>
          )}
          {canEdit && playlists.length === 0 ? <Text style={styles.hint}>Primero creá una lista en la pestaña Listas.</Text> : null}
        </FormSection>

        <FormSection wide={false} title="Horarios especiales" description="Por ejemplo, desayunos de lunes a viernes por la mañana.">
          {schedule.slots.length === 0 ? <Text style={styles.hint}>No hay horarios especiales.</Text> : null}
          {schedule.slots.map((s, i) => (
            <View key={`${s.playlist_id}:${s.days}:${s.start}:${i}`} style={styles.slot}>
              <RowCard
                leading={<Ionicons name="time-outline" size={18} color={Colors.muted} />}
                trailing={
                  canEdit ? (
                    <IconButton
                      icon="trash-outline"
                      label={`Quitar horario ${slotLabel(s.days, s.start, s.end)}`}
                      disabled={saving}
                      onPress={() => setConfirmIndex(i)}
                    />
                  ) : null
                }
              >
                {/* La fila no es tocable entera: solo el texto abre el editor del horario. */}
                <Pressable
                  accessibilityRole={canEdit ? 'button' : undefined}
                  accessibilityLabel={canEdit ? `Editar horario ${slotLabel(s.days, s.start, s.end)}` : undefined}
                  disabled={!canEdit || saving}
                  onPress={() => setSheet({ index: i })}
                  style={styles.slotText}
                >
                  <RowText title={slotLabel(s.days, s.start, s.end)} subtitle={nameOf(s.playlist_id)} />
                </Pressable>
              </RowCard>
              {confirmIndex === i ? (
                <ConfirmPanel
                  message="¿Quitar este horario?"
                  confirmLabel="Sí, quitar"
                  onConfirm={() => {
                    setConfirmIndex(null);
                    void commit(removeSlotAt(schedule, i));
                  }}
                  onCancel={() => setConfirmIndex(null)}
                />
              ) : null}
            </View>
          ))}
          {canPick ? (
            <Button title="Agregar horario" variant="secondary" size="compact" disabled={saving} onPress={() => setSheet({ index: null })} style={styles.start} />
          ) : null}
        </FormSection>

        <FormSection wide={false} title="Televisor" description="Vinculá el televisor con su código o abrí el enlace en su navegador.">
          <View style={styles.tvHead}>
            <CollapsibleHeader
              variant="card"
              expanded={tvOpen}
              onToggle={() => setTvOpen(!tvOpen)}
              title="Conectar al televisor"
              accessibilityLabel="Conectar al televisor"
            />
          </View>
          {tvOpen ? (
            <>
              {canEdit ? (
                <View style={styles.pair}>
                  <Text style={styles.hint}>Abrí el enlace del televisor e ingresá el código que muestra.</Text>
                  <View style={styles.pairRow}>
                    <TextField
                      label="Código del televisor"
                      value={pairCode}
                      onChangeText={(t) => {
                        setPairCode(normalizePairingInput(t));
                        setPairStatus('idle');
                      }}
                      placeholder="ABC-D23"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={7}
                      containerStyle={styles.code}
                    />
                    <Button
                      title={pairStatus === 'saving' ? 'Vinculando...' : 'Vincular'}
                      size="compact"
                      disabled={pairCode.length < 6 || pairStatus === 'saving'}
                      onPress={() => void pair()}
                      style={styles.pairButton}
                    />
                  </View>
                  {pairStatus === 'ok' ? <Text accessibilityRole="alert" style={styles.ok}>TV vinculada</Text> : null}
                  {typeof pairStatus === 'object' ? <Text accessibilityRole="alert" style={styles.error}>{pairStatus.error}</Text> : null}
                </View>
              ) : null}
              <View style={styles.pair}>
                <Text style={styles.hint}>{canEdit ? 'O abrí' : 'Abrí'} este enlace en el navegador del televisor.</Text>
                <View style={styles.pairRow}>
                  <Text selectable numberOfLines={1} style={styles.url}>{screen.player_url}</Text>
                  <Button title="Copiar enlace" variant="secondary" size="compact" onPress={() => void copy(screen.player_url)} />
                </View>
                {copied ? <Text accessibilityRole="alert" style={styles.ok}>Enlace copiado</Text> : null}
              </View>
            </>
          ) : null}
        </FormSection>
      </ScrollPane>
      {sheet ? (
        <SlotSheet initial={sheet.index === null ? null : schedule.slots[sheet.index]} playlists={playlists} onSave={saveSlot} onClose={() => setSheet(null)} />
      ) : null}
    </EditorFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  value: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  slot: { gap: Spacing.sm },
  // El texto ocupa el ancho libre de la fila (RowText adentro se corta en una línea).
  slotText: { flex: 1, minWidth: 0, minHeight: 52, flexDirection: 'row', alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  // CollapsibleHeader de tarjeta va en una fila (ocupa el ancho con flex: 1).
  tvHead: { flexDirection: 'row', alignItems: 'center' },
  pair: { gap: Spacing.sm },
  pairRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: Spacing.sm },
  code: { flex: 1, width: 'auto', minWidth: 180 },
  pairButton: { minHeight: 48 },
  url: {
    flex: 1,
    minWidth: 200,
    color: Colors.ink,
    fontFamily: Fonts.medium,
    fontSize: Typography.body,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
  },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  ok: { color: Colors.success, fontFamily: Fonts.medium, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
});
