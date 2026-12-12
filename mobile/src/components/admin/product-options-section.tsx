import { StyleSheet, Text, View } from 'react-native';

import { FormSection } from '@/components/admin/form-section';
import { ReorderActions } from '@/components/admin/reorder-actions';
import { RowCard, RowText } from '@/components/admin/row-card';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { activeOptions, type OptionGroupRef } from '@/lib/option-rules';

type ProductOptionsSectionProps = {
  /** Grupos asignados en el orden del producto. */
  groupIds: string[];
  /** Grupos conocidos por id (los del tenant y los ya asignados al producto). */
  groupById: ReadonlyMap<string, OptionGroupRef>;
  /** Grupos del tenant que todavía no están asignados. */
  availableGroups: readonly OptionGroupRef[];
  /** Hay grupos en el tenant (para el texto cuando no queda ninguno por asignar). */
  hasTenantGroups: boolean;
  sending: boolean;
  groupsWarning: string | null;
  groupsError: string | null;
  /** Muestra "Administrar grupos" (permiso option_groups:read). */
  canManageGroups: boolean;
  onAdd: (groupId: string | null) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (groupId: string) => void;
  onManage: () => void;
};

/** Sección "Opciones" del editor de producto: grupos asignados en orden y alta desde el listado. */
export function ProductOptionsSection({
  groupIds,
  groupById,
  availableGroups,
  hasTenantGroups,
  sending,
  groupsWarning,
  groupsError,
  canManageGroups,
  onAdd,
  onMove,
  onRemove,
  onManage,
}: ProductOptionsSectionProps) {
  return (
    <FormSection
      wide={false}
      title="Opciones"
      description="Grupos de variantes o modificadores que el cliente elige al pedir. El orden es el que ve en el catálogo."
    >
      {groupIds.length === 0 ? (
        <Text style={styles.hint}>Este producto no ofrece opciones.</Text>
      ) : (
        <View style={styles.list}>
          {groupIds.map((groupId, index) => {
            const group = groupById.get(groupId);
            const optionCount = group ? activeOptions(group).length : 0;
            return (
              <RowCard
                key={groupId}
                trailing={
                  <ReorderActions
                    label={`el grupo ${group?.name ?? ''}`}
                    isFirst={index === 0}
                    isLast={index === groupIds.length - 1}
                    disabled={sending}
                    onMoveUp={() => onMove(index, -1)}
                    onMoveDown={() => onMove(index, 1)}
                    onRemove={() => onRemove(groupId)}
                  />
                }
              >
                <RowText
                  title={group?.name ?? 'Grupo no encontrado'}
                  subtitle={`${group?.kind === 'variant' ? 'Variante' : 'Modificador'} · ${optionCount} ${
                    optionCount === 1 ? 'opción activa' : 'opciones activas'
                  }`}
                />
              </RowCard>
            );
          })}
        </View>
      )}
      {availableGroups.length > 0 ? (
        <SearchSelect
          label="Agregar grupo"
          value={null}
          placeholder="Elegir grupo"
          options={availableGroups.map((group) => ({ id: group.group_id, label: group.name }))}
          onChange={onAdd}
          disabled={sending || groupIds.length >= 10}
        />
      ) : (
        <Text style={styles.hint}>
          {hasTenantGroups ? 'Ya asignaste todos los grupos.' : 'No hay grupos disponibles para asignar.'}
        </Text>
      )}
      {groupsWarning ? (
        <Text accessibilityRole="alert" style={styles.warning}>{groupsWarning}</Text>
      ) : null}
      {groupIds.length >= 10 ? <Text style={styles.hint}>Un producto admite hasta 10 grupos.</Text> : null}
      {canManageGroups ? (
        <Button
          title="Administrar grupos"
          variant="secondary"
          size="compact"
          onPress={onManage}
          disabled={sending}
          style={styles.start}
        />
      ) : null}
      {groupIds.length > 0 ? (
        <Text style={styles.warning}>
          Un grupo compartido afecta a todos sus productos: si cambiás sus opciones, cambian en todos.
        </Text>
      ) : null}
      {groupsError ? <Text accessibilityRole="alert" style={styles.error}>{groupsError}</Text> : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.xs },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  start: { alignSelf: 'flex-start' },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
});
