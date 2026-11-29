import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TABLE_ROW_PADDING } from '@/components/admin/data-table';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Employee } from '@/lib/admin-api';

type EmployeeRowProps = {
  employee: Employee;
  /** Texto de locales ya resuelto (por ejemplo "Todos los locales"). */
  stores: string;
  layout: 'table' | 'card';
  onPress?: () => void;
  /** Sin handler el estado solo se muestra. */
  onToggleActive?: (active: boolean) => void;
  toggleDisabled?: boolean;
};

export const EMPLOYEE_COLUMNS = {
  avatar: { width: 32 },
  name: { flex: 2 },
  email: { flex: 2 },
  stores: { flex: 1.5 },
  status: { width: 132 },
  chevron: { width: 16 },
} as const;

export function EmployeeRow({ employee: e, stores, layout, onPress, onToggleActive, toggleDisabled }: EmployeeRowProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const table = layout === 'table';
  const isOwner = e.role === 'owner';
  const name = `${e.first_name} ${e.last_name}`;
  const status = e.is_active ? 'Activo' : 'Inactivo';

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `Editar a ${name}` : undefined}
      disabled={!onPress}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [table ? styles.row : styles.card, hovered && onPress && styles.hovered, ringStyle]}
    >
      <View style={[styles.avatar, !e.is_active && styles.avatarInactive]}>
        <Text style={styles.initials}>{`${e.first_name[0] ?? ''}${e.last_name[0] ?? ''}`.toUpperCase()}</Text>
      </View>
      <View style={[styles.nameCell, EMPLOYEE_COLUMNS.name]}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={[styles.name, !e.is_active && styles.inactive]}>{name}</Text>
          {isOwner ? (
            <View style={styles.role}>
              <Text style={styles.roleText}>Dueño</Text>
            </View>
          ) : null}
        </View>
        {table ? null : <Text numberOfLines={1} style={styles.muted}>{`${e.email} · ${stores}`}</Text>}
      </View>
      {table ? <Text numberOfLines={1} style={[styles.muted, EMPLOYEE_COLUMNS.email]}>{e.email}</Text> : null}
      {table ? <Text numberOfLines={1} style={[styles.muted, EMPLOYEE_COLUMNS.stores]}>{stores}</Text> : null}
      <View style={[styles.statusCell, table && EMPLOYEE_COLUMNS.status]}>
        {onToggleActive ? (
          <Toggle
            label={`${e.is_active ? 'Desactivar' : 'Activar'} a ${e.first_name}`}
            value={e.is_active}
            disabled={toggleDisabled}
            onValueChange={onToggleActive}
          />
        ) : null}
        {table || !onToggleActive ? <Text style={styles.muted}>{status}</Text> : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={Colors.muted} /> : table ? <View style={EMPLOYEE_COLUMNS.chevron} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  hovered: { backgroundColor: Colors.subtle },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.subtle,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInactive: { opacity: 0.6 },
  initials: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.small },
  nameCell: { minWidth: 0, gap: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { flexShrink: 1, color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  inactive: { color: Colors.muted },
  role: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: Colors.subtle, borderWidth: 1, borderColor: Colors.border },
  roleText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.micro },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  statusCell: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
