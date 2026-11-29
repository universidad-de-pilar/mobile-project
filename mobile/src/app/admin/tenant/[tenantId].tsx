import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  getTenantSummary,
  resetUserPassword,
  setTenantActive,
  updateTenant,
  type TenantSummary,
  type TenantSummaryMember,
} from '@/lib/admin-api';
import { formatDateTime, platformErrorMessage, roleLabel, validateResetPassword } from '@/lib/platform-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

const STORE_COLUMNS = { name: { flex: 2 }, contact: { width: 168 }, screens: { width: 88 }, status: { width: 96 } } as const;
const MEMBER_COLUMNS = { name: { flex: 2 }, role: { width: 120 }, status: { width: 96 } } as const;

type Loaded = { key: string; summary?: TenantSummary };

export default function TenantDetail() {
  const { tenantId } = useLocalSearchParams<{ tenantId: string }>();
  const router = useRouter();
  const { me, enterSupport } = useSession();
  const wide = useWide();
  const allowed = Boolean(me?.is_root);
  // Al entrar por URL directa (web) no hay historial: vuelve a comercios.
  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/comercios')));

  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<{ password?: string; confirmation?: string }>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);
  const [passwordDone, setPasswordDone] = useState<string | null>(null);
  const [busyActive, setBusyActive] = useState(false);
  const [enteringSupport, setEnteringSupport] = useState(false);
  const [sendingName, setSendingName] = useState(false);
  const [sendingPassword, setSendingPassword] = useState(false);
  const nameLock = useRef(createSubmitLock()).current;
  const passwordLock = useRef(createSubmitLock()).current;
  const key = `${tenantId}:${attempt}`;

  useEffect(() => {
    if (!tenantId || !allowed) return;
    let active = true;
    getTenantSummary(tenantId)
      .then((summary) => {
        if (!active) return;
        setName(summary.name);
        setLoaded({ key, summary });
      })
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [tenantId, allowed, key]);

  const ready = loaded?.key === key ? loaded : null;
  const summary = ready?.summary;
  const owner = summary?.members.find((m) => m.role === 'owner');

  const replaceSummary = (patch: Partial<TenantSummary>) =>
    setLoaded((l) => (l?.summary ? { ...l, summary: { ...l.summary, ...patch } } : l));

  async function toggleActive(active: boolean) {
    if (!summary) return;
    setBusyActive(true);
    setActionError(null);
    try {
      const updated = await setTenantActive(summary.tenant_id, active);
      replaceSummary({ is_active: updated.is_active });
    } catch (e) {
      setActionError(platformErrorMessage(e));
    } finally {
      setBusyActive(false);
    }
  }

  async function saveName() {
    if (!summary) return;
    const trimmed = name.trim();
    setNameError(
      !trimmed ? 'Ingresá el nombre.' : trimmed.length > 150 ? 'El nombre admite hasta 150 caracteres.' : null,
    );
    setActionError(null);
    setNameSaved(false);
    if (!trimmed || trimmed.length > 150 || !nameLock.acquire()) return;
    setSendingName(true);
    try {
      const updated = await updateTenant(summary.tenant_id, { name: trimmed });
      setName(updated.name);
      replaceSummary({ name: updated.name });
      setNameSaved(true);
    } catch (e) {
      setActionError(platformErrorMessage(e));
    } finally {
      nameLock.release();
      setSendingName(false);
    }
  }

  async function resetOwnerPassword(member: TenantSummaryMember) {
    const errors = validateResetPassword(password, confirmation);
    setPasswordErrors(errors);
    setActionError(null);
    setPasswordDone(null);
    if (errors.password || errors.confirmation || !passwordLock.acquire()) return;
    setSendingPassword(true);
    try {
      const updated = await resetUserPassword(member.user_id, password);
      setPassword('');
      setConfirmation('');
      setPasswordDone(`Contraseña actualizada para ${updated.email}. Compartila con el usuario.`);
    } catch (e) {
      setActionError(platformErrorMessage(e));
    } finally {
      passwordLock.release();
      setSendingPassword(false);
    }
  }

  async function enterAsSupport() {
    if (!summary || !summary.is_active) return;
    setEnteringSupport(true);
    setActionError(null);
    try {
      await enterSupport(summary.slug, summary.tenant_id);
    } catch (e) {
      setActionError(platformErrorMessage(e));
      setEnteringSupport(false);
    }
  }

  let body;
  if (!allowed) {
    body = <AdminState type="error" title="Sin permiso" message="Solo el administrador de la plataforma puede abrir un comercio." />;
  } else if (!ready) {
    body = <AdminState type="loading" title="Cargando comercio..." message="Un momento." />;
  } else if (!summary) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar el comercio"
        message="Puede que ya no exista o que no haya conexión."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title={summary?.name ?? 'Comercio'} onBack={back} />
      {body ? (
        <View style={styles.state}>{body}</View>
      ) : (
        <>
          <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
            <FormSection wide={wide} title="Comercio" description={`${summary!.slug} · Alta ${formatDateTime(summary!.created_at)}`}>
              <TextField
                label="Nombre del comercio"
                value={name}
                onChangeText={setName}
                error={nameError ?? undefined}
                editable={!sendingName}
                maxLength={150}
              />
              <SwitchRow
                label="Estado del comercio"
                hint={
                  summary!.is_active
                    ? 'Activo: el menú y el backoffice están publicados.'
                    : 'Suspendido: nadie del comercio puede ingresar, incluido el soporte.'
                }
              >
                <Toggle
                  label={summary!.is_active ? 'Suspender comercio' : 'Reactivar comercio'}
                  value={summary!.is_active}
                  disabled={busyActive}
                  onValueChange={(active) => void toggleActive(active)}
                />
              </SwitchRow>
              <View style={styles.field}>
                <Text style={styles.label}>Último pedido</Text>
                <Text style={styles.value}>
                  {summary!.last_order_at ? formatDateTime(summary!.last_order_at) : 'Sin pedidos'}
                </Text>
              </View>
            </FormSection>

            <FormSection
              wide={wide}
              title="Soporte"
              description="Entrá al backoffice del comercio con tu usuario root. Para volver, usá el banner superior."
            >
              {Platform.OS !== 'web' ? (
                <Text style={styles.hint}>El modo soporte solo está disponible en la web.</Text>
              ) : (
                <View style={styles.field}>
                  <Button
                    title="Entrar como soporte"
                    size="compact"
                    disabled={!summary!.is_active}
                    onPress={() => void enterAsSupport()}
                    loading={enteringSupport}
                    style={styles.inlineAction}
                  />
                  {summary!.is_active ? null : (
                    <Text style={styles.hint}>El comercio está suspendido: reactivalo arriba para entrar como soporte.</Text>
                  )}
                </View>
              )}
            </FormSection>

            <FormSection wide={wide} title="Locales" description={`${summary!.stores.length} ${summary!.stores.length === 1 ? 'local' : 'locales'}`}>
              {summary!.stores.length === 0 ? (
                <Text style={styles.hint}>El comercio todavía no tiene locales.</Text>
              ) : (
                <TableFrame>
                  {wide ? (
                    <TableHeader>
                      <HeaderCell style={STORE_COLUMNS.name}>Local</HeaderCell>
                      <HeaderCell style={STORE_COLUMNS.contact}>Contacto</HeaderCell>
                      <HeaderCell style={STORE_COLUMNS.screens} align="right">Pantallas</HeaderCell>
                      <HeaderCell style={STORE_COLUMNS.status}>Estado</HeaderCell>
                    </TableHeader>
                  ) : null}
                  {summary!.stores.map((s) => (
                    <View key={s.store_id} style={styles.row}>
                      <View style={[styles.nameCell, STORE_COLUMNS.name]}>
                        <Text numberOfLines={1} style={styles.title}>{s.name}</Text>
                        <Text numberOfLines={1} style={styles.muted}>{s.slug}</Text>
                        {s.address ? <Text numberOfLines={1} style={styles.muted}>{s.address}</Text> : null}
                        {wide ? null : (
                          <Text numberOfLines={1} style={styles.muted}>
                            {s.screens_count} {s.screens_count === 1 ? 'pantalla' : 'pantallas'} · {s.is_active ? 'Activo' : 'Inactivo'}
                          </Text>
                        )}
                      </View>
                      {wide ? (
                        <Text numberOfLines={1} style={[styles.muted, STORE_COLUMNS.contact]}>
                          {s.whatsapp_number ?? s.phone ?? '—'}
                        </Text>
                      ) : null}
                      {wide ? <Text style={[styles.number, STORE_COLUMNS.screens]}>{s.screens_count}</Text> : null}
                      {wide ? <Text style={[styles.muted, STORE_COLUMNS.status]}>{s.is_active ? 'Activo' : 'Inactivo'}</Text> : null}
                    </View>
                  ))}
                </TableFrame>
              )}
            </FormSection>

            <FormSection wide={wide} title="Miembros" description={`${summary!.members.length} ${summary!.members.length === 1 ? 'persona' : 'personas'}`}>
              {summary!.members.length === 0 ? (
                <Text style={styles.hint}>El comercio todavía no tiene miembros.</Text>
              ) : (
                <TableFrame>
                  {wide ? (
                    <TableHeader>
                      <HeaderCell style={MEMBER_COLUMNS.name}>Miembro</HeaderCell>
                      <HeaderCell style={MEMBER_COLUMNS.role}>Rol</HeaderCell>
                      <HeaderCell style={MEMBER_COLUMNS.status}>Estado</HeaderCell>
                    </TableHeader>
                  ) : null}
                  {summary!.members.map((m) => (
                    <View key={m.user_id} style={styles.row}>
                      <View style={[styles.nameCell, MEMBER_COLUMNS.name]}>
                        <Text numberOfLines={1} style={styles.title}>{m.first_name} {m.last_name}</Text>
                        <Text numberOfLines={1} style={styles.muted}>{m.email}</Text>
                        {wide ? null : (
                          <Text numberOfLines={1} style={styles.muted}>
                            {roleLabel(m.role)} · {m.is_active ? 'Activo' : 'Inactivo'}
                          </Text>
                        )}
                      </View>
                      {wide ? <Text style={[styles.muted, MEMBER_COLUMNS.role]}>{roleLabel(m.role)}</Text> : null}
                      {wide ? <Text style={[styles.muted, MEMBER_COLUMNS.status]}>{m.is_active ? 'Activo' : 'Inactivo'}</Text> : null}
                    </View>
                  ))}
                </TableFrame>
              )}
            </FormSection>

            <FormSection
              wide={wide}
              title="Contraseña del dueño"
              description={owner ? `Fijá una contraseña temporal para ${owner.email} y compartila.` : 'El comercio no tiene un dueño registrado.'}
            >
              {owner ? (
                <>
                  <TextField
                    label="Contraseña temporal"
                    value={password}
                    onChangeText={setPassword}
                    error={passwordErrors.password}
                    editable={!sendingPassword}
                    autoCapitalize="none"
                    secureTextEntry
                  />
                  <TextField
                    label="Repetir contraseña"
                    value={confirmation}
                    onChangeText={setConfirmation}
                    error={passwordErrors.confirmation}
                    editable={!sendingPassword}
                    autoCapitalize="none"
                    secureTextEntry
                  />
                  <Button
                    title="Restablecer contraseña"
                    size="compact"
                    onPress={() => void resetOwnerPassword(owner)}
                    loading={sendingPassword}
                    style={styles.inlineAction}
                  />
                  {passwordDone ? <Text style={styles.success}>{passwordDone}</Text> : null}
                </>
              ) : null}
            </FormSection>
          </ScrollView>
          <SaveBar
            message={actionError ?? (nameSaved ? 'Nombre guardado.' : null)}
            tone={actionError ? 'error' : 'success'}
          >
            <Button title="Guardar nombre" size="compact" onPress={() => void saveName()} loading={sendingName} />
          </SaveBar>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  state: { padding: Spacing.lg },
  field: { gap: 6 },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  value: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  inlineAction: { alignSelf: 'flex-start' },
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
  nameCell: { minWidth: 0, gap: 1 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  number: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  success: { color: Colors.success, fontFamily: Fonts.body, fontSize: Typography.caption },
});
