import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { EditorFrame, ScrollPane, SplitPanes } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FormSection } from '@/components/admin/form-section';
import { ReorderActions } from '@/components/admin/reorder-actions';
import { RowCard, RowPosition, RowText } from '@/components/admin/row-card';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { ShownOn } from '@/components/pantallas/shown-on';
import { Thumb } from '@/components/pantallas/thumb';
import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth, useWide, wideGrid } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { deletePlaylist, getPlaylist, listMedia, renamePlaylist, savePlaylistItems, type Media, type PlaylistItem } from '@/lib/admin-api';
import { contentErrorMessage, contentSubtitle, DEFAULT_IMAGE_SECONDS, itemsPayload, moveItem, validateScreenName } from '@/lib/content-rules';
import { SINGLE_COLUMN_MAX, formLayout } from '@/lib/layout-rules';
import { pickAndUpload, uploadErrorMessage } from '@/lib/upload-media';

const SAVE_DELAY_MS = 600;

type Status = 'idle' | 'saving' | 'saved' | { error: string };

/** One list: items, durations and the screens that always show it. Changes save by themselves. */
export default function ListEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { width, onLayout } = useMeasuredWidth(Layout.page.formTwoPane);
  const { columns, sidePanel } = formLayout(width);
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
        <View style={pageContent('narrow')}>
          {failed ? (
            <AdminState type="error" title="No pudimos cargar la lista" message="Puede que ya no exista." actionLabel="Volver" onAction={() => router.back()} />
          ) : (
            <AdminState type="loading" title="Cargando lista..." message="Un momento." />
          )}
        </View>
      </View>
    );
  }

  const statusText = status === 'saving' ? 'Guardando...' : status === 'saved' ? 'Guardado' : canEdit ? 'Los cambios se guardan solos.' : undefined;
  const statusError = typeof status === 'object' ? status.error : null;

  const header = (
    // Una columna: el encabezado se alinea con el contenido angosto (el marco se mide al ancho total).
    <View style={sidePanel ? null : styles.narrowHeader}>
      <EditorHeader summary={statusText} error={statusError}>
        {statusError && rows.length > 0 && canEdit ? (
          <Button title="Reintentar" variant="secondary" size="compact" onPress={() => void put(rows)} />
        ) : null}
      </EditorHeader>
    </View>
  );

  const nameSection = (
    <FormSection wide={false} title="Nombre">
      <TextField label="Nombre de la lista" value={name} onChangeText={setName} onBlur={() => canEdit && void rename()} editable={canEdit} maxLength={80} />
    </FormSection>
  );

  const itemsSection = (
    <FormSection wide={false} title="Qué se muestra" description="Se reproduce en este orden. Las imágenes duran los segundos que elijas.">
      {rows.length === 0 ? <Text style={styles.hint}>Todavía no hay nada. Agregá una imagen o un video.</Text> : null}
      {rows.length > 0 ? (
        <View style={styles.items}>
          {rows.map((r, i) => {
            const editableImage = r.type === 'image' && canEdit;
            const duration = editableImage ? (
              <View style={styles.duration}>
                <Stepper tone="neutral" value={r.duration_seconds} min={3} max={60} onChange={(v) => change(rows.map((x, j) => (j === i ? { ...x, duration_seconds: v } : x)))} />
                <Text style={styles.hint}>s</Text>
              </View>
            ) : null;
            const text = <RowText title={r.original_name} subtitle={editableImage ? undefined : contentSubtitle(r)} />;
            const leading = (
              <>
                <RowPosition n={i + 1} />
                <Thumb item={r} size={40} />
              </>
            );
            const actions = canEdit ? (
              <ReorderActions
                label={r.original_name}
                isFirst={i === 0}
                isLast={i === rows.length - 1}
                onMoveUp={() => change(moveItem(rows, i, -1))}
                onMoveDown={() => change(moveItem(rows, i, 1))}
                onRemove={() => change(rows.filter((_, j) => j !== i))}
              />
            ) : null;
            if (columns >= 2) {
              return (
                <RowCard key={`${r.media_id}:${i}`} leading={leading} trailing={actions}>
                  {text}
                  {duration}
                </RowCard>
              );
            }
            // Angosto: dos líneas. Arriba posición, miniatura, nombre y acciones; abajo la
            // duración alineada con el nombre, así no se pisan con las flechas.
            return (
              <RowCard key={`${r.media_id}:${i}`}>
                <View style={styles.twoLines}>
                  <View style={styles.firstLine}>
                    {leading}
                    {text}
                    {actions}
                  </View>
                  {duration ? <View style={styles.secondLine}>{duration}</View> : null}
                </View>
              </RowCard>
            );
          })}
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
              <View style={[styles.library, wide && wideGrid(140)]}>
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
                    style={({ hovered }) => [wide ? styles.tile : styles.libraryItem, hovered && styles.libraryHover]}
                  >
                    {wide ? (
                      <>
                        {/* Miniatura cuadrada del ancho de la celda; los videos no tienen vista previa. */}
                        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.tileThumb}>
                          {m.type === 'image' ? (
                            <Image source={{ uri: m.url }} style={styles.fill} contentFit="cover" />
                          ) : (
                            <Ionicons name="videocam-outline" size={32} color={Colors.muted} />
                          )}
                        </View>
                        <Text numberOfLines={1} style={styles.itemName}>{m.original_name}</Text>
                        <Text numberOfLines={1} style={styles.hint}>{contentSubtitle(m)}</Text>
                      </>
                    ) : (
                      <>
                        <Thumb item={m} size={40} />
                        <View style={styles.info}>
                          <Text numberOfLines={1} style={styles.itemName}>{m.original_name}</Text>
                          <Text style={styles.hint}>{contentSubtitle(m)}</Text>
                        </View>
                        <Ionicons name="add" size={18} color={Colors.muted} />
                      </>
                    )}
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
  );

  const shownOnSection = (
    <FormSection wide={false} title="Se muestra en" description="Activá una pantalla para que muestre esta lista siempre.">
      <ShownOn playlistId={id} canAssign={can('screens:update')} />
    </FormSection>
  );

  const deleteSection = can('content:delete') ? (
    <FormSection wide={false} title="Eliminar lista" description="Se quita también de las pantallas donde se muestra.">
      {confirmingDelete ? (
        <ConfirmPanel message="¿Eliminar esta lista?" confirmLabel="Sí, eliminar lista" onConfirm={() => void remove()} onCancel={() => setConfirmingDelete(false)} />
      ) : (
        <Button title="Eliminar lista" variant="secondary" size="compact" onPress={() => setConfirmingDelete(true)} style={styles.start} textStyle={styles.dangerText} />
      )}
    </FormSection>
  ) : null;

  return (
    <EditorFrame title="Lista" onBack={() => router.back()} maxWidth={Layout.page.formTwoPane} header={header} onLayout={onLayout}>
      {sidePanel ? (
        <SplitPanes
          sidePosition="right"
          sideWidth={Layout.sidePanel}
          main={itemsSection}
          side={
            <>
              {nameSection}
              {shownOnSection}
              {deleteSection}
            </>
          }
        />
      ) : (
        <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
          {nameSection}
          {itemsSection}
          {shownOnSection}
          {deleteSection}
        </ScrollPane>
      )}
    </EditorFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  // Mismo tope que el contenido de una columna (formLayout calcula las columnas con él).
  narrowHeader: { width: '100%', maxWidth: SINGLE_COLUMN_MAX, alignSelf: 'center' },
  items: { gap: Spacing.xs },
  twoLines: { flex: 1, minWidth: 0, gap: Spacing.xs },
  firstLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // Alineada con el nombre: posición (20) + miniatura (40) + los dos huecos de la fila.
  secondLine: { flexDirection: 'row', paddingLeft: 20 + 40 + Spacing.sm * 2 },
  info: { flex: 1, minWidth: 140, gap: 2 },
  itemName: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  duration: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  start: { alignSelf: 'flex-start' },
  dangerText: { color: Colors.danger },
  panel: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.sm, backgroundColor: Colors.subtle },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  cancel: { marginLeft: 'auto' },
  library: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, padding: Spacing.xs },
  libraryItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.sm, borderRadius: 6 },
  libraryHover: { backgroundColor: Colors.subtle },
  tile: { gap: 2, padding: Spacing.sm, borderRadius: 6, minWidth: 0 },
  tileThumb: {
    width: '100%',
    aspectRatio: 1,
    marginBottom: Spacing.xs,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
