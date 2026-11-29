import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FieldRow, FormPanel, fieldInRow } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { listUsers, resetUserPassword, type PlatformUser } from '@/lib/admin-api';
import { platformErrorMessage, roleLabel, validateResetPassword } from '@/lib/platform-rules';
import { createSubmitLock } from '@/lib/submit-lock';

const COLUMNS = {
  name: { flex: 2 },
  email: { flex: 2 },
  tenants: { flex: 2 },
  status: { width: 88 },
  action: { width: 132 },
} as const;

const tenantSummary = (u: PlatformUser) =>
  u.tenants.length ? u.tenants.map((t) => `${t.name} · ${roleLabel(t.role)}`).join(', ') : 'Sin comercio';

type Loaded = { key: string; users?: PlatformUser[] };

export default function UsersTab() {
  const wide = useWide();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [target, setTarget] = useState<PlatformUser | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirmation?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;
  const key = `${attempt}:${focused}`;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    listUsers()
      .then((users) => active && setLoaded({ key, users }))
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [focused, key]);

  function openReset(u: PlatformUser) {
    setTarget(u);
    setPassword('');
    setConfirmation('');
    setFieldErrors({});
    setError(null);
    setDone(null);
  }

  function closeReset() {
    setTarget(null);
    setFieldErrors({});
    setError(null);
  }

  async function reset() {
    if (!target) return;
    const errors = validateResetPassword(password, confirmation);
    setFieldErrors(errors);
    setError(null);
    if (errors.password || errors.confirmation || !lock.acquire()) return;
    setSending(true);
    try {
      const updated = await resetUserPassword(target.user_id, password);
      setDone(`Contraseña actualizada para ${updated.email}. Compartila con el usuario.`);
      setTarget(null);
    } catch (e) {
      setError(platformErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  const ready = loaded?.key === key ? loaded : null;
  let list;
  if (!ready) {
    list = <AdminState type="loading" title="Cargando usuarios..." message="Un momento." />;
  } else if (!ready.users) {
    list = (
      <AdminState
        type="error"
        title="No pudimos cargar los usuarios"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else if (ready.users.length === 0) {
    list = <AdminState type="empty" title="Todavía no hay usuarios" message="Cuando se registren vas a verlos acá." />;
  } else {
    list = (
      <TableFrame>
        {wide ? (
          <TableHeader>
            <HeaderCell style={COLUMNS.name}>Usuario</HeaderCell>
            <HeaderCell style={COLUMNS.email}>Email</HeaderCell>
            <HeaderCell style={COLUMNS.tenants}>Comercios</HeaderCell>
            <HeaderCell style={COLUMNS.status}>Estado</HeaderCell>
            <HeaderCell style={COLUMNS.action} align="right">Contraseña</HeaderCell>
          </TableHeader>
        ) : null}
        {ready.users.map((u) => (
          <View key={u.user_id} style={styles.row}>
            <View style={[styles.nameCell, COLUMNS.name]}>
              <View style={styles.nameLine}>
                <Text numberOfLines={1} style={[styles.title, !u.is_active && styles.inactive]}>
                  {u.first_name} {u.last_name}
                </Text>
                {u.is_root ? (
                  <View style={styles.tag}>
                    <Text style={styles.tagText}>Root</Text>
                  </View>
                ) : null}
              </View>
              {wide ? null : (
                <Text numberOfLines={1} style={styles.muted}>
                  {u.email} · {u.is_active ? 'Activo' : 'Inactivo'}
                </Text>
              )}
              {wide ? null : (
                <Text numberOfLines={1} style={styles.muted}>{tenantSummary(u)}</Text>
              )}
            </View>
            {wide ? <Text numberOfLines={1} style={[styles.muted, COLUMNS.email]}>{u.email}</Text> : null}
            {wide ? <Text numberOfLines={1} style={[styles.muted, COLUMNS.tenants]}>{tenantSummary(u)}</Text> : null}
            {wide ? (
              <Text style={[styles.muted, COLUMNS.status]}>{u.is_active ? 'Activo' : 'Inactivo'}</Text>
            ) : null}
            <View style={[styles.actionCell, wide && COLUMNS.action]}>
              {u.is_root ? (
                <Text style={styles.muted}>Cuenta root</Text>
              ) : (
                <Button title="Restablecer" variant="secondary" size="compact" onPress={() => openReset(u)} />
              )}
            </View>
          </View>
        ))}
      </TableFrame>
    );
  }

  const total = ready?.users?.length ?? 0;

  return (
    <View style={styles.screen}>
      <TopBar title="Usuarios" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageHeader summary={ready?.users ? `${total} ${total === 1 ? 'usuario' : 'usuarios'}` : undefined} />
        {target ? (
          <FormPanel
            title={`Restablecer contraseña de ${target.email}`}
            description="Fijá una contraseña temporal y compartila con el usuario."
            error={error}
            style={wide && styles.form}
            actions={
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={closeReset} disabled={sending} />
                <Button title="Restablecer" size="compact" onPress={() => void reset()} loading={sending} />
              </>
            }
          >
            <FieldRow wide={wide}>
              <TextField
                label="Contraseña temporal"
                value={password}
                onChangeText={setPassword}
                error={fieldErrors.password}
                editable={!sending}
                autoCapitalize="none"
                secureTextEntry
                containerStyle={wide && fieldInRow}
              />
              <TextField
                label="Repetir contraseña"
                value={confirmation}
                onChangeText={setConfirmation}
                error={fieldErrors.confirmation}
                editable={!sending}
                autoCapitalize="none"
                secureTextEntry
                containerStyle={wide && fieldInRow}
              />
            </FieldRow>
          </FormPanel>
        ) : null}
        {done ? <Text style={styles.success}>{done}</Text> : null}
        {list}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  form: { maxWidth: 720 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  nameCell: { minWidth: 0, gap: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title: { flexShrink: 1, color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  inactive: { color: Colors.muted },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: Colors.subtle, borderWidth: 1, borderColor: Colors.border },
  tagText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.micro },
  actionCell: { flexDirection: 'row', justifyContent: 'flex-end' },
  success: { color: Colors.success, fontFamily: Fonts.body, fontSize: Typography.caption },
});
