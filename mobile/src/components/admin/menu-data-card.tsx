import { StyleSheet, Text, View } from 'react-native';

import { Checkbox } from '@/components/admin/checkbox';
import { CollapsibleHeader } from '@/components/admin/collapsible-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type MenuDataCardProps = {
  open: boolean;
  onToggle: () => void;
  /** Resumen de los locales elegidos (p. ej. «Palermo · 1 local»). */
  storesSummary: string;
  canUpdate: boolean;
  canDelete: boolean;
  busy: boolean;
  name: string;
  onNameChange: (name: string) => void;
  onSaveName: () => void;
  stores: readonly { store_id: string; name: string }[];
  selectedStoreIds: readonly string[];
  onToggleStore: (storeId: string) => void;
  /** Locales que pasan desde otro menú; null = sin aviso. */
  reassignedText: string | null;
  confirmingStoreRemoval: boolean;
  removedText: string;
  onConfirmStoreRemoval: () => void;
  onCancelStoreRemoval: () => void;
  onSaveStores: () => void;
  /** Nombre guardado del menú, para la confirmación de borrado. */
  menuName: string;
  confirmingDelete: boolean;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
};

/** Bloque plegable «Datos del menú»: nombre, locales y borrado. Solo presenta; el estado vive en el editor. */
export function MenuDataCard({
  open,
  onToggle,
  storesSummary,
  canUpdate,
  canDelete,
  busy,
  name,
  onNameChange,
  onSaveName,
  stores,
  selectedStoreIds,
  onToggleStore,
  reassignedText,
  confirmingStoreRemoval,
  removedText,
  onConfirmStoreRemoval,
  onCancelStoreRemoval,
  onSaveStores,
  menuName,
  confirmingDelete,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: MenuDataCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <CollapsibleHeader
          variant="card"
          expanded={open}
          onToggle={onToggle}
          title="Datos del menú"
          detail={storesSummary}
          accessibilityLabel={`Datos del menú: ${storesSummary}`}
        />
      </View>
      {open ? (
        <>
          <View style={styles.block}>
            <TextField label="Nombre del menú" value={name} onChangeText={onNameChange} editable={canUpdate && !busy} maxLength={80} />
            {canUpdate ? (
              <Button title="Guardar nombre" variant="secondary" size="compact" onPress={onSaveName} disabled={busy} style={styles.start} />
            ) : null}
          </View>
          <View style={styles.block}>
            <Text accessibilityRole="header" style={styles.blockTitle}>Locales</Text>
            <Text style={styles.hint}>
              Un local tiene a lo sumo un menú. Si ya tiene otro, al guardar pasa a este; los locales sin menú no venden.
            </Text>
            {stores.length === 0 ? (
              <Text style={styles.hint}>No hay locales para asignar.</Text>
            ) : (
              <View style={styles.checks}>
                {stores.map((store) => (
                  <Checkbox
                    key={store.store_id}
                    label={store.name}
                    checked={selectedStoreIds.includes(store.store_id)}
                    onChange={() => onToggleStore(store.store_id)}
                    disabled={!canUpdate || busy}
                  />
                ))}
              </View>
            )}
            {reassignedText ? (
              <Text style={styles.warning}>
                {`Al guardar, estos locales pasan a este menú y el que tenían deja de mostrarlos: ${reassignedText}.`}
              </Text>
            ) : null}
            {confirmingStoreRemoval ? (
              <ConfirmPanel
                message={`Al guardar, estos locales quedan sin catálogo hasta que les asignes otro menú: ${removedText}.`}
                confirmLabel="Sí, guardar locales"
                onConfirm={onConfirmStoreRemoval}
                onCancel={onCancelStoreRemoval}
              />
            ) : canUpdate ? (
              <Button
                title="Guardar locales"
                variant="secondary"
                size="compact"
                onPress={onSaveStores}
                disabled={busy}
                style={styles.start}
              />
            ) : null}
          </View>
          {canDelete ? (
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.blockTitle}>Eliminar menú</Text>
              <Text style={styles.hint}>El menú se quita de sus locales y ellos quedan sin catálogo.</Text>
              {confirmingDelete ? (
                <ConfirmPanel
                  message={`¿Eliminar "${menuName}"? Los locales asignados quedan sin catálogo hasta que les asignes otro menú.`}
                  confirmLabel="Sí, eliminar menú"
                  onConfirm={onConfirmDelete}
                  onCancel={onCancelDelete}
                />
              ) : (
                <Button title="Eliminar menú" variant="secondary" size="compact" onPress={onRequestDelete} style={styles.start} textStyle={styles.dangerText} />
              )}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  block: { gap: Spacing.sm },
  blockTitle: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  start: { alignSelf: 'flex-start' },
  checks: { gap: Spacing.xs },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  dangerText: { color: Colors.danger },
});
