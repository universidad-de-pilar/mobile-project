import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FieldRow, FormPanel, fieldInRow } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { LicenseBadge } from '@/components/ui/mostrador/badge';
import { SegmentButton } from '@/components/admin/choice';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { createTenant, listTenants, setTenantActive, type Tenant } from '@/lib/admin-api';
import { licenseStatus, licenseSummary, sortTenantsByLicense } from '@/lib/license-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';
import { tenantErrorMessage, validateNewTenant, type NewTenantField, type NewTenantForm } from '@/lib/tenant-rules';

const EMPTY: NewTenantForm = {
  name: '',
  slug: '',
  ownerMode: 'create',
  ownerEmail: '',
  ownerFirstName: '',
  ownerLastName: '',
  ownerPassword: '',
  storeName: '',
  storeSlug: '',
};

const FIELDS: { key: NewTenantField; label: string }[] = [
  { key: 'name', label: 'Nombre del comercio' },
  { key: 'slug', label: 'Slug (URL)' },
  { key: 'ownerEmail', label: 'Email del dueño' },
  { key: 'ownerFirstName', label: 'Nombre del dueño' },
  { key: 'ownerLastName', label: 'Apellido del dueño' },
  { key: 'ownerPassword', label: 'Contraseña inicial' },
  { key: 'storeName', label: 'Nombre del primer local' },
  { key: 'storeSlug', label: 'Slug del primer local' },
];

export default function TenantsTab() {
  const router = useRouter();
  const { signOut } = useSession();
  const wide = useWide();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; tenants?: Tenant[] } | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [creating, setCreating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<NewTenantField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;
  // Volver del detalle de un comercio (nombre, estado) recarga la lista.
  const key = `${attempt}:${focused}`;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    listTenants()
      .then((tenants) => active && setLoaded({ key, tenants }))
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [focused, key]);

  const replace = (t: Tenant) =>
    setLoaded((l) => (l ? { ...l, tenants: l.tenants?.map((x) => (x.tenant_id === t.tenant_id ? t : x)) } : l));

  async function toggle(t: Tenant, active: boolean) {
    setBusyId(t.tenant_id);
    setError(null);
    try {
      replace(await setTenantActive(t.tenant_id, active));
    } catch (e) {
      setError(tenantErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function create() {
    const { input, errors } = validateNewTenant(form);
    setFieldErrors(errors ?? {});
    setError(null);
    if (!input || !lock.acquire()) return;
    setSending(true);
    try {
      await createTenant(input);
      setForm(EMPTY);
      setCreating(false);
      setAttempt((a) => a + 1);
    } catch (e) {
      setError(tenantErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  const ready = loaded?.key === key ? loaded : null;
  const now = new Date();
  // El orden depende solo de la licencia; suspender o reactivar nunca mueve la fila.
  const tenants = ready?.tenants ? sortTenantsByLicense(ready.tenants, now) : undefined;
  let list;
  if (!ready) {
    list = <AdminState type="loading" title="Cargando comercios..." message="Un momento." />;
  } else if (!ready.tenants) {
    list = (
      <AdminState
        type="error"
        title="No pudimos cargar los comercios"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else if (ready.tenants.length === 0) {
    list = <AdminState type="empty" title="Todavía no hay comercios" message="Creá el primero arriba." />;
  } else {
    list = (
      <TableFrame>
        {wide ? (
          <TableHeader>
            <HeaderCell style={styles.name}>Comercio</HeaderCell>
            <HeaderCell style={styles.slug}>Slug</HeaderCell>
            <HeaderCell style={styles.license}>Licencia</HeaderCell>
            <HeaderCell style={styles.status}>Estado</HeaderCell>
            <View style={styles.chevron} />
          </TableHeader>
        ) : null}
        {(tenants ?? []).map((t) => (
          <TenantRow
            key={t.tenant_id}
            tenant={t}
            wide={wide}
            now={now}
            busy={busyId === t.tenant_id}
            onOpen={() => router.push(adminHref(`/tenant/${t.tenant_id}`))}
            onToggle={(active) => void toggle(t, active)}
          />
        ))}
      </TableFrame>
    );
  }

  const total = ready?.tenants?.length ?? 0;
  const summary = tenants ? licenseSummary(tenants, now) : '';
  const summaryText = ready?.tenants
    ? `${total} ${total === 1 ? 'comercio' : 'comercios'}${summary ? ` · ${summary}` : ''}`
    : undefined;
  const creatingOwner = form.ownerMode === 'create';
  const field = (key: NewTenantField) => {
    const f = FIELDS.find((x) => x.key === key)!;
    const personName = key === 'ownerFirstName' || key === 'ownerLastName';
    return (
      <TextField
        label={key === 'ownerEmail' && !creatingOwner ? 'Email del dueño (ya registrado)' : f.label}
        value={form[key]}
        onChangeText={(v) => setForm((s) => ({ ...s, [key]: v }))}
        error={fieldErrors[key]}
        editable={!sending}
        autoCapitalize={personName ? 'words' : 'none'}
        keyboardType={key === 'ownerEmail' ? 'email-address' : 'default'}
        secureTextEntry={key === 'ownerPassword'}
        containerStyle={wide && fieldInRow}
      />
    );
  };
  const setOwnerMode = (ownerMode: NewTenantForm['ownerMode']) => {
    setForm((s) => ({ ...s, ownerMode }));
    setFieldErrors({});
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Comercios" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageHeader summary={summaryText}>
          {creating ? null : <Button title="Nuevo comercio" size="compact" onPress={() => setCreating(true)} />}
        </PageHeader>
        {creating ? (
          <FormPanel
            title="Nuevo comercio"
            description="Podés crear la cuenta del dueño acá o vincular una ya registrada. El slug es el segmento de la URL del comercio."
            error={error}
            style={wide && styles.form}
            actions={
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={() => { setForm(EMPTY); setFieldErrors({}); setError(null); setCreating(false); }} disabled={sending} />
                <Button title="Crear comercio" size="compact" onPress={() => void create()} loading={sending} />
              </>
            }
          >
            <FieldRow wide={wide}>
              {field('name')}
              {field('slug')}
            </FieldRow>
            <View style={styles.owner}>
              <Text style={styles.ownerLabel}>Dueño</Text>
              <View style={styles.segments}>
                <SegmentButton label="Crear cuenta del dueño" selected={creatingOwner} disabled={sending} onPress={() => setOwnerMode('create')} />
                <SegmentButton label="El dueño ya tiene cuenta" selected={!creatingOwner} disabled={sending} onPress={() => setOwnerMode('existing')} />
              </View>
              <Text style={styles.muted}>
                {creatingOwner ? 'Entra al backoffice con su email y esta contraseña.' : 'Se vincula la cuenta registrada con ese email.'}
              </Text>
            </View>
            {creatingOwner ? (
              <>
                <FieldRow wide={wide}>
                  {field('ownerEmail')}
                  {field('ownerPassword')}
                </FieldRow>
                <FieldRow wide={wide}>
                  {field('ownerFirstName')}
                  {field('ownerLastName')}
                </FieldRow>
              </>
            ) : (
              field('ownerEmail')
            )}
            <FieldRow wide={wide}>
              {field('storeName')}
              {field('storeSlug')}
            </FieldRow>
          </FormPanel>
        ) : error ? (
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        ) : null}
        {list}
        {/* En pantalla ancha la sesión se cierra desde el menú lateral. */}
        {wide ? null : (
          <Button title="Cerrar sesión" variant="secondary" size="compact" onPress={() => void signOut()} style={styles.logout} />
        )}
      </ScrollView>
    </View>
  );
}

type TenantRowProps = {
  tenant: Tenant;
  wide: boolean;
  now: Date;
  busy: boolean;
  onOpen: () => void;
  onToggle: (active: boolean) => void;
};

/** Fila que abre el detalle del comercio; el interruptor de estado sigue siendo independiente. */
function TenantRow({ tenant: t, wide, now, busy, onOpen, onToggle }: TenantRowProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const status = licenseStatus(t, now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${t.name}`}
      onPress={onOpen}
      {...focusProps}
      style={({ hovered }) => [styles.row, hovered && styles.hovered, ringStyle]}
    >
      <View style={styles.name}>
        <Text numberOfLines={1} style={[styles.title, !t.is_active && styles.inactive]}>{t.name}</Text>
        {wide ? null : <Text numberOfLines={1} style={styles.muted}>{t.slug}</Text>}
        {wide ? null : <LicenseBadge status={status} />}
      </View>
      {wide ? <Text numberOfLines={1} style={[styles.muted, styles.slug]}>{t.slug}</Text> : null}
      {wide ? (
        <View style={styles.license}>
          <LicenseBadge status={status} />
        </View>
      ) : null}
      <View style={[styles.statusCell, wide && styles.status]}>
        <Toggle
          label={`${t.is_active ? 'Suspender' : 'Reactivar'} ${t.name}`}
          value={t.is_active}
          disabled={busy}
          onValueChange={onToggle}
        />
        {wide ? <Text style={styles.muted}>{t.is_active ? 'Activo' : 'Suspendido'}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.muted} style={styles.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  form: { maxWidth: 720 },
  owner: { gap: Spacing.xs },
  ownerLabel: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.caption },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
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
  hovered: { backgroundColor: Colors.subtle },
  name: { flex: 2, minWidth: 0, gap: 1 },
  slug: { flex: 1 },
  license: { width: 112, alignItems: 'flex-start' },
  status: { width: 160 },
  statusCell: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  inactive: { color: Colors.muted },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  chevron: { width: 16 },
  logout: { alignSelf: 'flex-start' },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
