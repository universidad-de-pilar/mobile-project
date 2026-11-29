import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { Checkbox } from '@/components/admin/checkbox';
import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { createEmployee, listEmployees, setEmployeeMetrics, setEmployeeStores, updateEmployee, type Employee } from '@/lib/admin-api';
import { employeeErrorMessage, nameError, toggleStore, validateEmployee, type EmployeeForm } from '@/lib/employee-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

const EMPTY: EmployeeForm = { email: '', firstName: '', lastName: '', password: '', storeIds: [] };

type Loaded = { employee?: Employee; failed?: boolean };

/** Compartido por `/{tenant}/admin/equipo/nuevo` (sin id) y `/{tenant}/admin/equipo/[id]`. */
export function EmployeeEditor({ id }: { id?: string }) {
  const { me } = useSession();
  const router = useRouter();
  // Al entrar por URL directa (web) no hay historial: vuelve al equipo.
  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/equipo')));
  const allowed = me?.permissions.includes(id ? 'employees:update' : 'employees:create');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(id ? null : {});

  useEffect(() => {
    if (!id || !allowed) return;
    let active = true;
    // La API no tiene GET /employees/:id: se busca en el listado.
    listEmployees()
      .then((list) => {
        const employee = list.find((e) => e.user_id === id && e.role !== 'owner');
        if (active) setLoaded(employee ? { employee } : { failed: true });
      })
      .catch(() => active && setLoaded({ failed: true }));
    return () => {
      active = false;
    };
  }, [id, allowed, attempt]);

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

  return (
    <View style={styles.screen}>
      <TopBar title={title} onBack={back} />
      {body ? <View style={formContent}>{body}</View> : <Form employee={loaded?.employee} onDone={back} />}
    </View>
  );
}

function Form({ employee, onDone }: { employee?: Employee; onDone: () => void }) {
  const { me } = useSession();
  const wide = useWide();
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

  async function save() {
    setError(null);
    let run: (() => Promise<unknown>) | undefined;
    if (employee) {
      const errors = {
        firstName: nameError(form.firstName),
        lastName: nameError(form.lastName),
        storeIds: form.storeIds.length ? undefined : 'Elegí al menos un local.',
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

  return (
    <>
      <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
        {employee ? (
          <FormSection wide={wide} title="Datos personales" description={employee.email}>
            <FieldRow wide={wide}>
              <TextField label="Nombre" value={form.firstName} onChangeText={(v) => set({ firstName: v })} error={fieldErrors.firstName} editable={!sending} containerStyle={wide && fieldInRow} />
              <TextField label="Apellido" value={form.lastName} onChangeText={(v) => set({ lastName: v })} error={fieldErrors.lastName} editable={!sending} containerStyle={wide && fieldInRow} />
            </FieldRow>
          </FormSection>
        ) : (
          <>
            <FormSection wide={wide} title="Acceso" description="Entra al backoffice con su email y esta contraseña.">
              <FieldRow wide={wide}>
                <TextField
                  label="Email"
                  value={form.email}
                  onChangeText={(v) => set({ email: v })}
                  error={fieldErrors.email}
                  editable={!sending}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  containerStyle={wide && fieldInRow}
                />
                <TextField
                  label="Contraseña inicial"
                  value={form.password}
                  onChangeText={(v) => set({ password: v })}
                  error={fieldErrors.password}
                  editable={!sending}
                  autoCapitalize="none"
                  secureTextEntry
                  containerStyle={wide && fieldInRow}
                />
              </FieldRow>
            </FormSection>
            <FormSection wide={wide} title="Datos personales">
              <FieldRow wide={wide}>
                <TextField label="Nombre" value={form.firstName} onChangeText={(v) => set({ firstName: v })} error={fieldErrors.firstName} editable={!sending} containerStyle={wide && fieldInRow} />
                <TextField label="Apellido" value={form.lastName} onChangeText={(v) => set({ lastName: v })} error={fieldErrors.lastName} editable={!sending} containerStyle={wide && fieldInRow} />
              </FieldRow>
            </FormSection>
          </>
        )}
        <FormSection wide={wide} title="Locales" description="Locales donde trabaja.">
          <View style={styles.checks}>
            {stores.map((s) => (
              <Checkbox
                key={s.store_id}
                label={s.name}
                checked={form.storeIds.includes(s.store_id)}
                disabled={sending}
                onChange={() => set({ storeIds: toggleStore(form.storeIds, s.store_id) })}
              />
            ))}
          </View>
          {fieldErrors.storeIds ? <Text accessibilityRole="alert" style={styles.error}>{fieldErrors.storeIds}</Text> : null}
        </FormSection>
        {employee ? (
          <FormSection wide={wide} title="Permisos" description="Además de las órdenes, qué puede ver este empleado.">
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
      </ScrollView>
      <SaveBar message={error}>
        <Button title="Cancelar" variant="secondary" size="compact" onPress={onDone} disabled={sending} />
        <Button title={employee ? 'Guardar cambios' : 'Crear empleado'} size="compact" onPress={() => void save()} loading={sending} />
      </SaveBar>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  checks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.lg },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
