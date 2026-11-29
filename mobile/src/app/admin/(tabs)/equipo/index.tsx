import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TableFrame, TableHeader } from '@/components/admin/data-table';
import { EMPLOYEE_COLUMNS, EmployeeRow } from '@/components/admin/employee-row';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { listEmployees, updateEmployee, type Employee } from '@/lib/admin-api';
import { canChangeRole, employeeErrorMessage, storesSummary } from '@/lib/employee-rules';
import { adminHref } from '@/lib/tenant';

export default function TeamTab() {
  const router = useRouter();
  const { me } = useSession();
  const wide = useWide();
  const stores = me?.stores ?? [];
  const canCreate = me?.permissions.includes('employees:create');
  const canUpdate = me?.permissions.includes('employees:update');
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; employees?: Employee[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Volver de crear o editar un empleado recarga la lista.
  const key = `${attempt}:${focused}`;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    listEmployees()
      .then((employees) => active && setLoaded({ key, employees }))
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [focused, key]);

  const reload = () => setAttempt((a) => a + 1);

  async function toggle(e: Employee, active: boolean) {
    setBusyId(e.user_id);
    setError(null);
    try {
      await updateEmployee(e.user_id, { is_active: active });
      reload();
    } catch (err) {
      setError(employeeErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const ready = loaded?.key === key ? loaded : null;
  let list;
  if (!ready) {
    list = <AdminState type="loading" title="Cargando equipo..." />;
  } else if (!ready.employees) {
    list = (
      <AdminState type="error" title="No pudimos cargar el equipo" message="Revisá la conexión e intentá nuevamente." actionLabel="Reintentar" onAction={reload} />
    );
  } else {
    const rows = ready.employees.map((e) => {
      const isOwner = e.role === 'owner';
      const editable = !isOwner && canUpdate;
      // A un admin no se le editan datos ni estado, pero se le puede quitar el rol.
      const openable = editable || (isOwner && canChangeRole(e, me?.user.user_id, !!canUpdate));
      return (
        <EmployeeRow
          key={e.user_id}
          employee={e}
          stores={isOwner ? 'Todos los locales' : storesSummary(e.store_ids, stores)}
          layout={wide ? 'table' : 'card'}
          onPress={openable ? () => router.push(adminHref(`/equipo/${e.user_id}`)) : undefined}
          onToggleActive={editable ? (active) => void toggle(e, active) : undefined}
          toggleDisabled={e.user_id === me?.user.user_id || busyId === e.user_id}
        />
      );
    });
    list = wide ? (
      <TableFrame>
        <TableHeader>
          <View style={EMPLOYEE_COLUMNS.avatar} />
          <HeaderCell style={EMPLOYEE_COLUMNS.name}>Nombre</HeaderCell>
          <HeaderCell style={EMPLOYEE_COLUMNS.email}>Email</HeaderCell>
          <HeaderCell style={EMPLOYEE_COLUMNS.stores}>Locales</HeaderCell>
          <HeaderCell style={EMPLOYEE_COLUMNS.status}>Estado</HeaderCell>
          <View style={EMPLOYEE_COLUMNS.chevron} />
        </TableHeader>
        {rows}
      </TableFrame>
    ) : (
      <View style={styles.cards}>{rows}</View>
    );
  }

  const total = ready?.employees?.length ?? 0;

  return (
    <View style={styles.screen}>
      <TopBar title="Equipo" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageHeader summary={ready?.employees ? `${total} ${total === 1 ? 'persona' : 'personas'}` : undefined}>
          {canCreate ? <Button title="Nuevo empleado" size="compact" onPress={() => router.push(adminHref('/equipo/nuevo'))} /> : null}
        </PageHeader>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {list}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  cards: { gap: Spacing.sm },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
