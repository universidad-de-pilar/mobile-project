import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Thumb } from '@/components/pantallas/thumb';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { deleteMedia, listMedia, type Media } from '@/lib/admin-api';
import { contentErrorMessage } from '@/lib/content-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { pickAndUpload, uploadErrorMessage } from '@/lib/upload-media';

const TILE = 128;

export function MediaTab() {
  const { me } = useSession();
  const can = (code: string) => Boolean(me?.permissions.includes(code));
  const [items, setItems] = useState<Media[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState<Media | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(createSubmitLock()).current;

  const load = useCallback(
    () =>
      listMedia()
        .then((list) => {
          setItems(list);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    [],
  );
  useFocusEffect(useCallback(() => void load(), [load]));

  async function upload() {
    if (!lock.acquire()) return;
    setError(null);
    setUploading(true);
    try {
      if (await pickAndUpload()) await load();
    } catch (e) {
      setError(uploadErrorMessage(e));
    } finally {
      lock.release();
      setUploading(false);
    }
  }

  async function remove(item: Media) {
    if (!lock.acquire()) return;
    setError(null);
    try {
      await deleteMedia(item.media_id);
      await load();
    } catch (e) {
      setError(contentErrorMessage(e));
    } finally {
      setConfirming(null);
      lock.release();
    }
  }

  if (failed && !items) {
    return <AdminState type="error" title="No pudimos cargar las imágenes y videos" message="Revisá la conexión e intentá nuevamente." actionLabel="Reintentar" onAction={() => void load()} />;
  }
  if (!items) return <AdminState type="loading" title="Cargando..." message="Un momento." />;

  return (
    <>
      <PageHeader summary={`${items.length} ${items.length === 1 ? 'archivo' : 'archivos'} · imagen hasta 5 MB, video MP4 hasta 50 MB y 60 s`}>
        {can('content:create') ? <Button title="Subir imagen o video" size="compact" onPress={() => void upload()} loading={uploading} /> : null}
      </PageHeader>
      {confirming ? (
        <ConfirmPanel message={`¿Eliminar "${confirming.original_name}"?`} confirmLabel="Sí, eliminar" onConfirm={() => void remove(confirming)} onCancel={() => setConfirming(null)} />
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {items.length === 0 ? (
        <AdminState type="empty" title="Aún no hay imágenes ni videos" message="Subí uno para usarlo en tus listas." />
      ) : (
        <View style={styles.grid}>
          {items.map((m) => (
            <View key={m.media_id} style={styles.tile}>
              <Thumb item={m} size={TILE} />
              <View style={styles.caption}>
                <Text numberOfLines={1} style={styles.name}>{m.original_name}</Text>
                {can('content:delete') ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Eliminar ${m.original_name}`} onPress={() => setConfirming(m)} hitSlop={6} style={({ hovered }) => [styles.remove, hovered && styles.removeHover]}>
                    <Ionicons name="trash-outline" size={16} color={Colors.muted} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  tile: { width: TILE, gap: Spacing.xs },
  caption: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 32 },
  name: { flex: 1, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.small },
  remove: { width: 32, height: 32, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  removeHover: { backgroundColor: Colors.dangerSoft },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
