import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FormSection, formContent } from '@/components/admin/form-section';
import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { ShownOn } from '@/components/pantallas/shown-on';
import { Thumb } from '@/components/pantallas/thumb';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { deletePlaylist, getPlaylist, listMedia, renamePlaylist, savePlaylistItems, type Media, type PlaylistItem } from '@/lib/admin-api';
import { contentErrorMessage, contentSubtitle, DEFAULT_IMAGE_SECONDS, itemsPayload, moveItem, validateScreenName } from '@/lib/content-rules';
import { pickAndUpload, uploadErrorMessage } from '@/lib/upload-media';

const SAVE_DELAY_MS = 600;

type Status = 'idle' | 'saving' | 'saved' | { error: string };

/** One list: items, durations and the screens that always show it. Changes save by themselves. */
export default function ListEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { me } = useSession();
  const can = (code: string) => Boolean(me?.permissions.includes(code));
  const canEdit = can('content:update');
  const [name, setName] = useState<string | null>(null);
  const [rows, setRows] = useState<PlaylistItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [adding, setAdding] = useState(false);
  const [library, setLibrary] = useState<Media[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<PlaylistItem[] | null>(null);

  useEffect(() => {
    getPlaylist(id)
      .then((p) => {
        setName(p.name);
        setRows(p.items);
      })
      .catch(() => setFailed(true));
  }, [id]);

  async function put(items: PlaylistItem[]) {
    pending.current = null;
    setStatus('saving');
    try {
      await savePlaylistItems(id, itemsPayload(items));
      setStatus('saved');
    } catch (e) {
      setStatus({ error: contentErrorMessage(e) });
    }
  }

  // Debounced so tapping the stepper does not send one request per tap.
  function change(next: PlaylistItem[]) {
    setRows(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void put(next), SAVE_DELAY_MS);
  }

  // Leaving the screen inside the debounce window must not lose the last edit.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current) void savePlaylistItems(id, itemsPayload(pending.current)).catch(() => undefined);
    },
    [id],
  );

  async function rename() {
    const invalid = validateScreenName(name ?? '');
    if (invalid) return setStatus({ error: invalid });
    setStatus('saving');
    try {
      await renamePlaylist(id, (name ?? '').trim());
      setStatus('saved');
    } catch (e) {
      setStatus({ error: contentErrorMessage(e) });
    }
  }

  const append = (m: Media) =>
    change([...rows, { media_id: m.media_id, type: m.type, url: m.url, original_name: m.original_name, duration_seconds: m.duration_seconds ?? DEFAULT_IMAGE_SECONDS }]);

  async function upload() {
    setUploading(true);
    try {
      const media = await pickAndUpload();
      if (media) {
        append(media);
        setLibrary(null);
        setAdding(false);
      }
    } catch (e) {
      setStatus({ error: uploadErrorMessage(e) });
    } finally {
      setUploading(false);
    }
  }

  async function openLibrary() {
    setLibrary(await listMedia().catch(() => []));
  }

  async function remove() {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    try {
      await deletePlaylist(id);
      router.back();
    } catch (e) {
      setConfirmingDelete(false);
      setStatus({ error: contentErrorMessage(e) });
    }
  }

  if (failed || name === null) {
    return (
      <View style={styles.screen}>
        <TopBar title="Lista" onBack={() => router.back()} />
        <View style={formContent}>
          {failed ? (
            <AdminState type="error" title="No pudimos cargar la lista" message="Puede que ya no exista." actionLabel="Volver" onAction={() => router.back()} />
          ) : (
            <AdminState type="loading" title="Cargando lista..." message="Un momento." />
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Lista" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
        <PageHeader
          summary={status === 'saving' ? 'Guardando...' : status === 'saved' ? 'Guardado' : canEdit ? 'Los cambios se guardan solos.' : undefined}
        />
        {typeof status === 'object' ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.error}>{status.error}</Text>
            {rows.length > 0 && canEdit ? <Button title="Reintentar" variant="secondary" size="compact" onPress={() => void put(rows)} /> : null}
          </View>
        ) : null}

        <FormSection wide={wide} title="Nombre">
          <TextField label="Nombre de la lista" value={name} onChangeText={setName} onBlur={() => canEdit && void rename()} editable={canEdit} maxLength={80} />
        </FormSection>

        <FormSection wide={wide} title="Qué se muestra" description="Se reproduce en este orden. Las imágenes duran los segundos que elijas.">
          {rows.length === 0 ? <Text style={styles.hint}>Todavía no hay nada. Agregá una imagen o un video.</Text> : null}
          {rows.length > 0 ? (
            <View style={styles.items}>
              {rows.map((r, i) => (
                <View key={`${r.media_id}:${i}`} style={[styles.item, i > 0 && styles.itemDivider]}>
                  <Text style={styles.position}>{i + 1}</Text>
                  <Thumb item={r} size={48} />
                  <View style={styles.info}>
                    <Text numberOfLines={1} style={styles.itemName}>{r.original_name}</Text>
                    {r.type === 'image' && canEdit ? null : <Text style={styles.hint}>{contentSubtitle(r)}</Text>}
                  </View>
                  {r.type === 'image' && canEdit ? (
                    <View style={styles.duration}>
                      <Stepper tone="neutral" value={r.duration_seconds} min={3} max={60} onChange={(v) => change(rows.map((x, j) => (j === i ? { ...x, duration_seconds: v } : x)))} />
                      <Text style={styles.hint}>s</Text>
                    </View>
                  ) : null}
                  {canEdit ? (
                    <View style={styles.actions}>
                      <IconButton icon="chevron-up" label={`Subir ${r.original_name}`} disabled={i === 0} onPress={() => change(moveItem(rows, i, -1))} />
                      <IconButton icon="chevron-down" label={`Bajar ${r.original_name}`} disabled={i === rows.length - 1} onPress={() => change(moveItem(rows, i, 1))} />
                      <IconButton icon="close" label={`Quitar ${r.original_name}`} onPress={() => change(rows.filter((_, j) => j !== i))} />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          {canEdit ? (
            adding ? (
              <View style={styles.panel}>
                <View style={styles.panelActions}>
                  {can('content:create') ? <Button title="Subir nuevo" size="compact" onPress={() => void upload()} loading={uploading} /> : null}
                  <Button title="Elegir de los ya subidos" variant="secondary" size="compact" onPress={() => void openLibrary()} />
                  <Button title="Cancelar" variant="secondary" size="compact" onPress={() => { setAdding(false); setLibrary(null); }} style={styles.cancel} />
                </View>
                {library?.length === 0 ? <Text style={styles.hint}>Todavía no subiste nada.</Text> : null}
                {library?.length ? (
                  <View style={styles.library}>
                    {library.map((m) => (
                      <Pressable
                        key={m.media_id}
                        accessibilityRole="button"
                        accessibilityLabel={`Agregar ${m.original_name}`}
                        onPress={() => {
                          append(m);
                          setAdding(false);
                          setLibrary(null);
                        }}
                        style={({ hovered }) => [styles.libraryItem, hovered && styles.libraryHover]}
                      >
                        <Thumb item={m} size={40} />
                        <View style={styles.info}>
                          <Text numberOfLines={1} style={styles.itemName}>{m.original_name}</Text>
                          <Text style={styles.hint}>{contentSubtitle(m)}</Text>
                        </View>
                        <Ionicons name="add" size={18} color={Colors.muted} />
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Button title="Agregar imagen o video" variant="secondary" size="compact" onPress={() => setAdding(true)} style={styles.start} />
            )
          ) : null}
        </FormSection>

        <FormSection wide={wide} title="Se muestra en" description="Activá una pantalla para que muestre esta lista siempre.">
          <ShownOn playlistId={id} canAssign={can('screens:update')} />
        </FormSection>

        {can('content:delete') ? (
          <FormSection wide={wide} title="Eliminar lista" description="Se quita también de las pantallas donde se muestra.">
            {confirmingDelete ? (
              <ConfirmPanel message="¿Eliminar esta lista?" confirmLabel="Sí, eliminar lista" onConfirm={() => void remove()} onCancel={() => setConfirmingDelete(false)} />
            ) : (
              <Button title="Eliminar lista" variant="secondary" size="compact" onPress={() => setConfirmingDelete(true)} style={styles.start} textStyle={styles.dangerText} />
            )}
          </FormSection>
        ) : null}
      </ScrollView>
    </View>
  );
}

function IconButton({ icon, label, disabled, onPress }: { icon: 'chevron-up' | 'chevron-down' | 'close'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ hovered }) => [styles.icon, hovered && !disabled && styles.iconHover, disabled && styles.off]}
    >
      <Ionicons name={icon} size={18} color={Colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  items: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  // En pantallas angostas la duración y las acciones bajan a otra línea.
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: Colors.surface },
  itemDivider: { borderTopWidth: 1, borderTopColor: Colors.border },
  position: { width: 16, color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  info: { flex: 1, minWidth: 140, gap: 2 },
  itemName: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  duration: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  icon: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconHover: { backgroundColor: Colors.subtle },
  off: { opacity: 0.3 },
  start: { alignSelf: 'flex-start' },
  dangerText: { color: Colors.danger },
  panel: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.sm, backgroundColor: Colors.subtle },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  cancel: { marginLeft: 'auto' },
  library: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, padding: Spacing.xs },
  libraryItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.sm, borderRadius: 6 },
  libraryHover: { backgroundColor: Colors.subtle },
  errorBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
});
