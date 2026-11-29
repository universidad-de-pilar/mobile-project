import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FormPanel } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { narrowBlock, useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { createPlaylist, listPlaylists, type Playlist } from '@/lib/admin-api';
import { contentErrorMessage, validateScreenName } from '@/lib/content-rules';
import { createSubmitLock } from '@/lib/submit-lock';

const COUNT_WIDTH = 120;

export function ListsTab() {
  const router = useRouter();
  const wide = useWide();
  const { me } = useSession();
  const [items, setItems] = useState<Playlist[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  const load = useCallback(() => {
    listPlaylists()
      .then((list) => {
        setItems(list);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useFocusEffect(load);

  async function create() {
    const invalid = validateScreenName(name);
    if (invalid) return setError(invalid);
    if (!lock.acquire()) return;
    setSending(true);
    setError(null);
    try {
      const created = await createPlaylist(name.trim());
      setName('');
      setAdding(false);
      router.push({ pathname: '/admin/pantallas/lista/[id]', params: { id: created.playlist_id } });
    } catch (e) {
      setError(contentErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  if (failed && !items) {
    return <AdminState type="error" title="No pudimos cargar las listas" message="Revisá la conexión e intentá nuevamente." actionLabel="Reintentar" onAction={load} />;
  }
  if (!items) return <AdminState type="loading" title="Cargando listas..." message="Un momento." />;

  return (
    <>
      <PageHeader summary={`${items.length} ${items.length === 1 ? 'lista' : 'listas'} · imágenes y videos que se reproducen en orden`}>
        {me?.permissions.includes('content:create') && !adding ? <Button title="Nueva lista" size="compact" onPress={() => setAdding(true)} /> : null}
      </PageHeader>
      {adding ? (
        <FormPanel
          title="Nueva lista"
          error={error}
          style={wide && narrowBlock}
          actions={
            <>
              <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setAdding(false)} disabled={sending} />
              <Button title="Crear lista" size="compact" onPress={create} loading={sending} />
            </>
          }
        >
          <TextField label="Nombre" placeholder="Por ejemplo, Desayunos" value={name} onChangeText={setName} editable={!sending} maxLength={80} onSubmitEditing={create} />
        </FormPanel>
      ) : null}
      {items.length === 0 ? (
        <AdminState type="empty" title="Aún no hay listas" message="Creá la primera con su nombre." />
      ) : (
        <TableFrame>
          <TableHeader>
            <View style={styles.icon} />
            <HeaderCell style={styles.name}>Nombre</HeaderCell>
            <HeaderCell style={styles.count} align="right">Elementos</HeaderCell>
            <View style={styles.chevron} />
          </TableHeader>
          {items.map((p) => (
            <ListLine key={p.playlist_id} playlist={p} onPress={() => router.push({ pathname: '/admin/pantallas/lista/[id]', params: { id: p.playlist_id } })} />
          ))}
        </TableFrame>
      )}
    </>
  );
}

function ListLine({ playlist: p, onPress }: { playlist: Playlist; onPress: () => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir lista ${p.name}`}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [styles.row, hovered && styles.hovered, ringStyle]}
    >
      <Ionicons name="albums-outline" size={18} color={Colors.muted} />
      <Text numberOfLines={1} style={[styles.title, styles.name]}>{p.name}</Text>
      <Text style={[styles.muted, styles.count]}>{p.item_count}</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  hovered: { backgroundColor: Colors.subtle },
  // Mismo ancho que el ícono de la fila para alinear las columnas.
  icon: { width: 18 },
  name: { flex: 1, minWidth: 0 },
  count: { width: COUNT_WIDTH, textAlign: 'right', fontVariant: ['tabular-nums'] },
  chevron: { width: 16 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
