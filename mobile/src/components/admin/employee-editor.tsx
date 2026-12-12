import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { Checkbox } from '@/components/admin/checkbox';
import { SegmentButton } from '@/components/admin/choice';
import { EditorFrame, ScrollPane } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FieldGrid } from '@/components/admin/field-grid';
import { FormSection, SwitchRow } from '@/components/admin/form-section';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { createEmployee, listEmployees, setEmployeeMetrics, setEmployeeRole, setEmployeeStores, updateEmployee, type Employee } from '@/lib/admin-api';
import { employeeDraftDirty, employeeErrorMessage, nameError, storesError, toggleStore, validateEmployee, type EmployeeForm } from '@/lib/employee-rules';
import { SINGLE_COLUMN_MAX, formLayout } from '@/lib/layout-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

const EMPTY: EmployeeForm = { email: '', firstName: '', lastName: '', password: '', storeIds: [], role: 'employee' };
const ADMIN_HINT = 'Administra todo el comercio y ve todos los locales.';

type Loaded = { employee?: Employee; failed?: boolean };

/** Compartido por `/{tenant}/admin/equipo/nuevo` (sin id) y `/{tenant}/admin/equipo/[id]`. */
export function EmployeeEditor({ id }: { id?: string }) {
  const { me } = useSession();
  const router = useRouter();
  // Al entrar por URL directa (web) no hay historial: vuelve al equipo.
  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/equipo')));
  const allowed = me?.permissions.includes(id ? 'employees:update' : 'employees:create');
  const myId = me?.user.user_id;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(id ? null : {});

  useEffect(() => {
    if (!id || !allowed) return;
    let active = true;
    // La API no tiene GET /employees/:id: se busca en el listado.
    listEmployees()
      .then((list) => {
        // Un admin solo se abre para quitarle el rol, y nunca el propio.
        const employee = list.find((e) => e.user_id === id && (e.role !== 'owner' || e.user_id !== myId));
        if (active) setLoaded(employee ? { employee } : { failed: true });
      })
      .catch(() => active && setLoaded({ failed: true }));
    return () => {
      active = false;
    };
  }, [id, allowed, attempt, myId]);

  let body;
  if (!allowed) {
    body = <AdminState type="error" title="Sin permiso" message="Tu usuario no puede editar el equipo." />;
  } else if (!loaded) {
    body = <AdminState type="loading" title="Cargando empleado..." />;
  } else if (loaded.failed) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar el empleado"
        message="Puede que ya no exista o que no haya conexión."
        actionLabel="Reintentar"
        onAction={() => {
          setLoaded(null);
          setAttempt((a) => a + 1);
        }}
      />
    );
  }

  const title = id ? (loaded?.employee ? `${loaded.employee.first_name} ${loaded.employee.last_name}` : 'Editar empleado') : 'Nuevo empleado';

  if (body) {
    return (
      <View style={styles.screen}>
        <TopBar title={title} onBack={back} />
        <View style={pageContent('narrow')}>{body}</View>
      </View>
    );
  }

  // Cada formulario arma su página (EditorFrame) con la barra superior.
  return loaded?.employee?.role === 'owner' ? (
    <OwnerForm title={title} owner={loaded.employee} onChanged={(employee) => setLoaded({ employee })} onDone={back} />
  ) : (
    <Form
      title={title}
      employee={loaded?.employee}
      canChangeRole={!!loaded?.employee && loaded.employee.user_id !== myId}
      onChanged={(employee) => setLoaded({ employee })}
      onDone={back}
    />
  );
}

type FormProps = { title: string; employee?: Employee; canChangeRole: boolean; onChanged: (employee: Employee) => void; onDone: () => void };

function Form({ title, employee, canChangeRole, onChanged, onDone }: FormProps) {
  const { me } = useSession();
  const { width, onLayout } = useMeasuredWidth(Layout.page.form);
  const { columns } = formLayout(width);
  const stores = me?.stores ?? [];
  const [form, setForm] = useState<EmployeeForm>(
    employee ? { ...EMPTY, firstName: employee.first_name, lastName: employee.last_name, storeIds: employee.store_ids } : EMPTY,
  );
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof EmployeeForm, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;
  const set = (patch: Partial<EmployeeForm>) => setForm((s) => ({ ...s, ...patch }));
  const [metricsEnabled, setMetricsEnabled] = useState((employee?.permissions ?? []).includes('metrics:read'));
  const [metricsSending, setMetricsSending] = useState(false);
  const [confirmPromote, setConfirmPromote] = useState(false);
  const isOwner = form.role === 'owner';

  async function promote() {
    if (!employee || !lock.acquire()) return;
    setSending(true);
    setError(null);
    try {
      onChanged(await setEmployeeRole(employee.user_id, 'owner'));
    } catch (err) {
      setError(employeeErrorMessage(err));
      setConfirmPromote(false);
    } finally {
      lock.release();
      setSending(false);
    }
  }

  async function save() {
    setError(null);
    let run: (() => Promise<unknown>) | undefined;
    if (employee) {
      const errors = {
        firstName: nameError(form.firstName),
        lastName: nameError(form.lastName),
        storeIds: storesError(form.storeIds),
      };
      setFieldErrors(errors);
      if (!Object.values(errors).some(Boolean)) {
        run = async () => {
          await updateEmployee(employee.user_id, { first_name: form.firstName.trim(), last_name: form.lastName.trim() });
          await setEmployeeStores(employee.user_id, form.storeIds);
        };
      }
    } else {
      const { input, errors } = validateEmployee(form);
      setFieldErrors(errors ?? {});
      if (input) run = () => createEmployee(input);
    }
    if (!run || !lock.acquire()) return;
    setSending(true);
    try {
      await run();
      onDone();
    } catch (err) {
      setError(employeeErrorMessage(err));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  // El permiso va por su propio endpoint: no espera a "Guardar cambios".
  async function toggleMetrics(enabled: boolean) {
    if (!employee) return;
    setMetricsSending(true);
    setError(null);
    try {
      const updated = await setEmployeeMetrics(employee.user_id, enabled);
      setMetricsEnabled((updated.permissions ?? []).includes('metrics:read'));
    } catch (err) {
      setError(employeeErrorMessage(err));
    } finally {
      setMetricsSending(false);
    }
  }

  // Solo en una edición: el alta y el permiso de métricas (se guarda al tocarlo) no cuentan.
  const dirty = employee ? employeeDraftDirty(form, employee) : false;
  const header = (
    <EditorHeader dirty={dirty} error={error}>
      <Button title="Cancelar" variant="secondary" size="compact" onPress={onDone} disabled={sending} />
      <Button title={employee ? 'Guardar cambios' : isOwner ? 'Crear admin' : 'Crear empleado'} size="compact" onPress={() => void save()} loading={sending} />
    </EditorHeader>
  );

  return (
    <EditorFrame title={title} onBack={onDone} maxWidth={Layout.page.form} header={header} onLayout={onLayout}>
      <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
        {employee ? (
          <FormSection wide={false} title="Datos personales" description={employee.email}>
            <FieldGrid columns={columns}>
              <TextField label="Nombre" value={form.firstName} onChangeText={(v) => set({ firstName: v })} error={fieldErrors.firstName} editable={!sending} />
              <TextField label="Apellido" value={form.lastName} onChangeText={(v) => set({ lastName: v })} error={fieldErrors.lastName} editable={!sending} />
            </FieldGrid>
          </FormSection>
        ) : (
          <>
            <FormSection wide={false} title="Acceso" description="Entra al backoffice con su email y esta contraseña.">
              <FieldGrid columns={columns}>
                <TextField
                  label="Email"
                  value={form.email}
                  onChangeText={(v) => set({ email: v })}
                  error={fieldErrors.email}
                  editable={!sending}
                  autoCapitalize="none"
                  keyboardType="email-address"
                 
                />
                <TextField
                  label="Contraseña inicial"
                  value={form.password}
                  onChangeText={(v) => set({ password: v })}
                  error={fieldErrors.password}
                  editable={!sending}
                  autoCapitalize="none"
                  secureTextEntry
                 
                />
              </FieldGrid>
            </FormSection>
            <FormSection wide={false} title="Datos personales">
              <FieldGrid columns={columns}>
                <TextField label="Nombre" value={form.firstName} onChangeText={(v) => set({ firstName: v })} error={fieldErrors.firstName} editable={!sending} />
                <TextField label="Apellido" value={form.lastName} onChangeText={(v) => set({ lastName: v })} error={fieldErrors.lastName} editable={!sending} />
              </FieldGrid>
            </FormSection>
            <FormSection wide={false} title="Rol" description={isOwner ? ADMIN_HINT : 'Trabaja en los locales que elijas.'}>
              <View style={styles.segments}>
                <SegmentButton label="Empleado" selected={!isOwner} disabled={sending} onPress={() => set({ role: 'employee' })} />
                <SegmentButton label="Admin" selected={isOwner} disabled={sending} onPress={() => set({ role: 'owner' })} />
              </View>
            </FormSection>
          </>
        )}
        {isOwner ? null : (
          <StoresSection stores={stores} selected={form.storeIds} error={fieldErrors.storeIds} disabled={sending} onChange={(storeIds) => set({ storeIds })} />
        )}
        {employee && canChangeRole ? (
          <FormSection wide={false} title="Rol" description="Si lo hacés admin, va a administrar todo el comercio y ver todos los locales.">
            <View style={styles.actions}>
              {confirmPromote ? (
                <>
                  <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setConfirmPromote(false)} disabled={sending} />
                  <Button title={`Confirmar: hacer admin a ${employee.first_name}`} size="compact" onPress={() => void promote()} loading={sending} />
                </>
              ) : (
                <Button title="Hacer admin" variant="secondary" size="compact" onPress={() => setConfirmPromote(true)} disabled={sending} />
              )}
            </View>
          </FormSection>
        ) : null}
        {employee ? (
          <FormSection wide={false} title="Permisos" description="Además de las órdenes, qué puede ver este empleado.">
            <SwitchRow label="Ver métricas" hint="Puede abrir la pantalla Ventas y ver los totales del local.">
              <Toggle
                label={`Ver métricas de ${employee.first_name}`}
                value={metricsEnabled}
                disabled={metricsSending || sending}
                onValueChange={(enabled) => void toggleMetrics(enabled)}
              />
            </SwitchRow>
          </FormSection>
        ) : null}
      </ScrollPane>
    </EditorFrame>
  );
}

type StoresSectionProps = {
  stores: { store_id: string; name: string }[];
  selected: string[];
  error?: string;
  disabled: boolean;
  onChange: (ids: string[]) => void;
  description?: string;
};

function StoresSection({ stores, selected, error, disabled, onChange, description = 'Locales donde trabaja.' }: StoresSectionProps) {
  return (
    <FormSection wide={false} title="Locales" description={description}>
      <View style={styles.checks}>
        {stores.map((s) => (
          <Checkbox
            key={s.store_id}
            label={s.name}
            checked={selected.includes(s.store_id)}
            disabled={disabled}
            onChange={() => onChange(toggleStore(selected, s.store_id))}
          />
        ))}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </FormSection>
  );
}

type OwnerFormProps = { title: string; owner: Employee; onChanged: (employee: Employee) => void; onDone: () => void };

/** Un admin no se edita: solo se le puede quitar el rol eligiendo sus locales. */
function OwnerForm({ title, owner, onChanged, onDone }: OwnerFormProps) {
  const { me } = useSession();
  const { width, onLayout } = useMeasuredWidth(Layout.page.form);
  const [demoting, setDemoting] = useState(false);
  const [storeIds, setStoreIds] = useState<string[]>([]);
  const [storeError, setStoreError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  async function demote() {
    setError(null);
    const invalid = storesError(storeIds);
    setStoreError(invalid);
    if (invalid || !lock.acquire()) return;
    setSending(true);
    try {
      onChanged(await setEmployeeRole(owner.user_id, 'employee', storeIds));
    } catch (err) {
      setError(employeeErrorMessage(err));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  const header = (
    <EditorHeader error={error}>
      {demoting ? (
        <>
          <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setDemoting(false)} disabled={sending} />
          <Button title="Confirmar: quitar admin" size="compact" onPress={() => void demote()} loading={sending} />
        </>
      ) : (
        <Button title="Volver" variant="secondary" size="compact" onPress={onDone} />
      )}
    </EditorHeader>
  );

  return (
    <EditorFrame title={title} onBack={onDone} maxWidth={Layout.page.form} header={header} onLayout={onLayout}>
      <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
        <FormSection wide={false} title="Rol" description={`Admin · ${owner.email}. ${ADMIN_HINT}`}>
          {demoting ? (
            <Text style={styles.hint}>Para quitarle el rol de admin, elegí en qué locales va a trabajar como empleado.</Text>
          ) : (
            <View style={styles.actions}>
              <Button title="Quitar admin" variant="secondary" size="compact" onPress={() => setDemoting(true)} />
            </View>
          )}
        </FormSection>
        {demoting ? (
          <StoresSection
            stores={me?.stores ?? []}
            selected={storeIds}
            error={storeError}
            disabled={sending}
            onChange={setStoreIds}
            description="Locales donde va a trabajar como empleado."
          />
        ) : null}
      </ScrollPane>
    </EditorFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  checks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.lg },
  segments: { flexDirection: 'row', gap: Spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
