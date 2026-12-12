import { StyleSheet, Text, View } from 'react-native';

import { Checkbox } from '@/components/admin/checkbox';
import { CollapsibleCard } from '@/components/admin/collapsible-card';
import { FieldGrid } from '@/components/admin/field-grid';
import { REORDER_ACTIONS_WIDTH, ReorderActions } from '@/components/admin/reorder-actions';
import { RowCard, RowPosition } from '@/components/admin/row-card';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { MAX_OPTION_QUANTITY, optionSummary, type OptionDraft } from '@/lib/option-rules';

type OptionRowProps = {
  option: OptionDraft;
  index: number;
  /** Fila densa en columnas (pantalla ancha); si no, tarjeta plegable. */
  dense: boolean;
  editable: boolean;
  isLast: boolean;
  onChange: (changes: Partial<OptionDraft>) => void;
  onToggleDefault: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  /** Solo tarjeta: plegado. */
  open?: boolean;
  forced?: boolean;
  onToggleOpen?: () => void;
};

// Anchos de las columnas de la fila densa; el encabezado usa los mismos.
const COLUMNS = { name: 232, amount: 112, quantity: 72, isDefault: 64, active: 56 } as const;

/** Opción de un grupo: fila densa en columnas o tarjeta plegable con los mismos campos. */
export function OptionRow({
  option,
  index,
  dense,
  editable,
  isLast,
  onChange,
  onToggleDefault,
  onMoveUp,
  onMoveDown,
  onRemove,
  open = false,
  forced = false,
  onToggleOpen,
}: OptionRowProps) {
  const label = `la opción ${option.name || index + 1}`;
  const actions = editable ? (
    <ReorderActions
      label={label}
      isFirst={index === 0}
      isLast={isLast}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      onRemove={onRemove}
      removeIcon="trash-outline"
    />
  ) : null;
  const nameLabel = `Nombre de la opción ${index + 1}`;
  const amountLabel = `Recargo de la opción ${index + 1}`;
  const quantityLabel = `Cantidad máxima de la opción ${index + 1}`;
  const parseQuantity = (text: string) => onChange({ max_quantity: Number.parseInt(text, 10) || 1 });

  if (dense) {
    return (
      <RowCard leading={<RowPosition n={index + 1} />} trailing={actions}>
        <TextField
          value={option.name}
          onChangeText={(name) => onChange({ name })}
          editable={editable}
          maxLength={80}
          accessibilityLabel={nameLabel}
          containerStyle={styles.name}
          inputStyle={styles.input}
        />
        <TextField
          value={option.amount}
          onChangeText={(amount) => onChange({ amount })}
          keyboardType="decimal-pad"
          editable={editable}
          accessibilityLabel={amountLabel}
          containerStyle={styles.amount}
          inputStyle={styles.input}
        />
        <TextField
          value={String(option.max_quantity)}
          onChangeText={parseQuantity}
          keyboardType="number-pad"
          editable={editable}
          accessibilityLabel={quantityLabel}
          containerStyle={styles.quantity}
          inputStyle={styles.input}
        />
        <View style={styles.isDefault}>
          <Checkbox label={`Predeterminada: opción ${index + 1}`} checked={option.is_default} onChange={onToggleDefault} disabled={!editable} hideLabel />
        </View>
        <View style={styles.active}>
          <Checkbox
            label={`Activa: opción ${index + 1}`}
            checked={option.is_active}
            onChange={(isActive) => onChange({ is_active: isActive })}
            disabled={!editable}
            hideLabel
          />
        </View>
      </RowCard>
    );
  }

  return (
    <CollapsibleCard
      title={option.name || `Opción ${index + 1}`}
      titleLines={1}
      summary={optionSummary(option)}
      // Angosto, con tres acciones al lado: el resumen va bajo el título para que se lea.
      summaryPlacement="below"
      open={open}
      forced={forced}
      onToggle={() => onToggleOpen?.()}
      badge={option.option_id && !option.is_active ? 'Inactiva' : undefined}
      headerActions={actions}
    >
      <TextField
        label="Nombre"
        value={option.name}
        onChangeText={(name) => onChange({ name })}
        editable={editable}
        maxLength={80}
        accessibilityLabel={nameLabel}
      />
      <FieldGrid columns={2}>
        <TextField
          label="Recargo"
          value={option.amount}
          onChangeText={(amount) => onChange({ amount })}
          keyboardType="decimal-pad"
          editable={editable}
          accessibilityLabel={amountLabel}
        />
        <TextField
          label={`Cantidad máxima (1 a ${MAX_OPTION_QUANTITY})`}
          value={String(option.max_quantity)}
          onChangeText={parseQuantity}
          keyboardType="number-pad"
          editable={editable}
          accessibilityLabel={quantityLabel}
        />
      </FieldGrid>
      <View style={styles.checks}>
        <Checkbox label="Predeterminada" checked={option.is_default} onChange={onToggleDefault} disabled={!editable} />
        <Checkbox
          label="Activa"
          checked={option.is_active}
          onChange={(isActive) => onChange({ is_active: isActive })}
          disabled={!editable}
        />
      </View>
    </CollapsibleCard>
  );
}

/** Encabezado de columnas de las filas densas, alineado con `OptionRow`. */
export function OptionColumnsHeader({ actions }: { actions: boolean }) {
  return (
    <View style={styles.header} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.position} />
      <Text style={[styles.column, styles.name]}>Nombre</Text>
      <Text style={[styles.column, styles.amount]}>Recargo</Text>
      <Text style={[styles.column, styles.quantity]}>Cant.</Text>
      <Text style={[styles.column, styles.isDefault, styles.centered]}>Predet.</Text>
      <Text style={[styles.column, styles.active, styles.centered]}>Activa</Text>
      {actions ? <View style={styles.actions} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Mismo relleno que RowCard (borde de 3 + padding) para que las columnas queden alineadas.
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingLeft: 3 + Spacing.sm, paddingRight: 1 + Spacing.xs },
  position: { width: 20 },
  column: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.micro },
  centered: { textAlign: 'center' },
  name: { flex: 1, minWidth: COLUMNS.name, width: 'auto' },
  amount: { width: COLUMNS.amount },
  quantity: { width: COLUMNS.quantity },
  isDefault: { width: COLUMNS.isDefault, alignItems: 'center' },
  active: { width: COLUMNS.active, alignItems: 'center' },
  actions: { width: REORDER_ACTIONS_WIDTH },
  input: { paddingHorizontal: Spacing.md },
  checks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
});
