import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { Checkbox } from '@/components/admin/checkbox';
import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection, SaveBar, formContent } from '@/components/admin/form-section';
import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import {
  deleteOptionGroup,
  getOptionGroup,
  listProducts,
  updateOptionGroup,
  type OptionGroup,
} from '@/lib/admin-api';
import { moveItem } from '@/lib/content-rules';
import {
  MAX_OPTION_QUANTITY,
  MAX_OPTIONS_PER_GROUP,
  VARIANT_RULES,
  emptyOptionDraft,
  groupDraftError,
  groupDraftFrom,
  optionGroupErrorMessage,
  toOptionGroupInput,
  type OptionDraft,
  type OptionGroupDraft,
  type OptionKind,
  type OptionSelectionType,
} from '@/lib/option-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

type Status = 'idle' | 'saving' | 'saved' | { error: string };

const KIND_ITEMS: { key: OptionKind; label: string }[] = [
  { key: 'modifier', label: 'Modificador' },
  { key: 'variant', label: 'Variante' },
];

const SELECTION_ITEMS: { key: OptionSelectionType; label: string }[] = [
  { key: 'single', label: 'Una opción' },
  { key: 'multiple', label: 'Varias opciones' },
];

/** Editor de un grupo: reglas, opciones en orden y borrado (F5). El grupo se guarda completo. */
export default function OptionGroupEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { me } = useSession();
  const can = (code: string) => Boolean(me?.permissions.includes(code));
  const canRead = can('option_groups:read');
  const canUpdate = can('option_groups:update');
  const canDelete = can('option_groups:delete');

  const [group, setGroup] = useState<OptionGroup | null>(null);
  const [draft, setDraft] = useState<OptionGroupDraft | null>(null);
  const [productCount, setProductCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    Promise.all([getOptionGroup(id), listProducts().catch(() => [])])
      .then(([loaded, products]) => {
        if (!active) return;
        setGroup(loaded);
        setDraft(groupDraftFrom(loaded));
        setProductCount(products.filter((product) => product.option_groups.some((row) => row.group_id === id)).length);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [id, canRead]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo/grupos')));
  const busy = status === 'saving';

  function patch(changes: Partial<OptionGroupDraft>) {
    setDraft((current) => (current ? { ...current, ...changes } : current));
  }

  // La variante arrastra sus reglas fijas; selección única fuerza un máximo de 1.
  function setKind(next: OptionKind) {
    if (next === 'variant') return patch({ kind: next, ...VARIANT_RULES });
    patch({ kind: next });
  }

  function setSelection(next: OptionSelectionType) {
    setDraft((current) =>
      current
        ? next === 'single'
          ? { ...current, selection_type: next, max_select: 1 }
          : { ...current, selection_type: next, max_select: Math.max(current.max_select, 1) }
        : current,
    );
  }

  function updateOption(index: number, changes: Partial<OptionDraft>) {
    setDraft((current) =>
      current ? { ...current, options: current.options.map((option, i) => (i === index ? { ...option, ...changes } : option)) } : current,
    );
  }

  function setDefault(index: number) {
    setDraft((current) =>
      current
        ? {
            ...current,
            options: current.options.map((option, i) =>
              i === index ? { ...option, is_default: !option.is_default } : { ...option, is_default: false },
            ),
          }
        : current,
    );
  }

  function addOption() {
    setDraft((current) =>
      current && current.options.length < MAX_OPTIONS_PER_GROUP
        ? { ...current, options: [...current.options, emptyOptionDraft()] }
        : current,
    );
  }

  function removeOption(index: number) {
    setDraft((current) => (current ? { ...current, options: current.options.filter((_, i) => i !== index) } : current));
  }

  function moveOption(index: number, direction: -1 | 1) {
    setDraft((current) => (current ? { ...current, options: moveItem(current.options, index, direction) } : current));
  }

  async function save() {
    if (!draft) return;
    const invalid = groupDraftError(draft);
    if (invalid) return setStatus({ error: invalid });
    if (!lock.acquire()) return;
    setStatus('saving');
    try {
      const saved = await updateOptionGroup(id, toOptionGroupInput(draft));
      setGroup(saved);
      setDraft(groupDraftFrom(saved));
      setStatus('saved');
    } catch (e) {
      setStatus({ error: optionGroupErrorMessage(e) });
    } finally {
      lock.release();
    }
  }

  async function remove() {
    // Mismo lock que el guardado: evita dos DELETE seguidos desde la confirmación.
    if (!lock.acquire()) return;
    setStatus('saving');
    try {
      await deleteOptionGroup(id);
      router.replace(adminHref('/catalogo/grupos'));
    } catch (e) {
      setConfirmingDelete(false);
      setStatus({ error: optionGroupErrorMessage(e) });
    } finally {
      lock.release();
    }
  }

  if (!canRead) {
    return (
      <View style={styles.screen}>
        <TopBar title="Grupo" onBack={back} />
        <View style={formContent}>
          <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar grupos de opciones." />
        </View>
      </View>
    );
  }

  if (failed || !group || !draft) {
    return (
      <View style={styles.screen}>
        <TopBar title="Grupo" onBack={back} />
        <View style={formContent}>
          {failed ? (
            <AdminState type="error" title="No pudimos cargar el grupo" message="Puede que ya no exista." actionLabel="Volver" onAction={back} />
          ) : (
            <AdminState type="loading" title="Cargando grupo..." message="Un momento." />
          )}
        </View>
      </View>
    );
  }

  const editable = canUpdate && !busy;
  const isVariant = draft.kind === 'variant';
  const statusError = typeof status === 'object' ? status.error : null;
  const noun = draft.options.length === 1 ? 'opción' : 'opciones';
  const statusText =
    status === 'saving'
      ? 'Guardando...'
      : status === 'saved'
        ? 'Guardado'
        : `${isVariant ? 'Variante' : 'Modificador'} · ${draft.options.length} ${noun}${
            productCount > 0 ? ` · usado en ${productCount} ${productCount === 1 ? 'producto' : 'productos'}` : ''
          }`;

  return (
    <View style={styles.screen}>
      <TopBar title="Grupo de opciones" onBack={back} />
      <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
        <PageHeader summary={statusText} />
        {statusError ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.error}>{statusError}</Text>
          </View>
        ) : null}
        {productCount > 0 ? (
          <Text style={styles.warning}>
            {`Este grupo está asignado a ${productCount} ${productCount === 1 ? 'producto' : 'productos'}: los cambios afectan a todos.`}
          </Text>
        ) : null}

        <FormSection wide={wide} title="Reglas" description="Se aplican en todos los productos que usan el grupo.">
          <TextField label="Nombre" value={draft.name} onChangeText={(name) => patch({ name })} editable={editable} maxLength={80} />
          <View style={styles.field}>
            <Text style={styles.label}>Tipo</Text>
            <UnderlineTabs items={KIND_ITEMS} activeKey={draft.kind} onSelect={setKind} />
            <Text style={styles.hint}>
              {isVariant
                ? 'Una variante es única y obligatoria por producto; el precio del producto más chico es la base.'
                : 'Un modificador agrega recargos (extras, quitar ingredientes) o agrupa opciones del producto.'}
            </Text>
          </View>
          {isVariant ? (
            <Text style={styles.hint}>La variante se elige entre las opciones del grupo, siempre una sola.</Text>
          ) : (
            <>
              <View style={styles.field}>
                <Text style={styles.label}>Selección</Text>
                <UnderlineTabs items={SELECTION_ITEMS} activeKey={draft.selection_type} onSelect={setSelection} />
              </View>
              <FieldRow wide={wide}>
                <TextField
                  label="Mínimo"
                  value={String(draft.min_select)}
                  onChangeText={(text) => patch({ min_select: Number.parseInt(text, 10) || 0 })}
                  keyboardType="number-pad"
                  editable={editable}
                  containerStyle={wide && fieldInRow}
                  accessibilityLabel="Mínimo de opciones"
                />
                <TextField
                  label="Máximo"
                  value={String(draft.max_select)}
                  onChangeText={(text) => patch({ max_select: Number.parseInt(text, 10) || 1 })}
                  keyboardType="number-pad"
                  editable={editable && draft.selection_type !== 'single'}
                  containerStyle={wide && fieldInRow}
                  accessibilityLabel="Máximo de opciones"
                />
              </FieldRow>
              <Text style={styles.hint}>
                Con mínimo 1 o más el grupo es obligatorio. Se cuentan opciones distintas, no cantidades.
              </Text>
            </>
          )}
        </FormSection>

        <FormSection
          wide={wide}
          title="Opciones"
          description={`Hasta ${MAX_OPTIONS_PER_GROUP} opciones. El orden es el que ve el cliente y una sola puede venir marcada por defecto.`}
        >
          {draft.options.length === 0 ? <Text style={styles.hint}>Todavía no hay opciones.</Text> : null}
          {draft.options.map((option, index) => (
            <View key={option.option_id ?? `nueva-${index}`} style={styles.optionCard}>
              <View style={styles.optionHeader}>
                <Text style={styles.optionTitle}>{`Opción ${index + 1}`}</Text>
                <View style={styles.optionActions}>
                  {option.option_id && !option.is_active ? <Text style={styles.inactiveBadge}>Inactiva</Text> : null}
                  {editable ? (
                    <>
                      <IconButton
                        icon="chevron-up"
                        label={`Subir la opción ${option.name || index + 1}`}
                        disabled={index === 0}
                        onPress={() => moveOption(index, -1)}
                      />
                      <IconButton
                        icon="chevron-down"
                        label={`Bajar la opción ${option.name || index + 1}`}
                        disabled={index === draft.options.length - 1}
                        onPress={() => moveOption(index, 1)}
                      />
                      <IconButton
                        icon="trash-outline"
                        label={`Quitar la opción ${option.name || index + 1}`}
                        onPress={() => removeOption(index)}
                      />
                    </>
                  ) : null}
                </View>
              </View>
              <TextField
                label="Nombre"
                value={option.name}
                onChangeText={(name) => updateOption(index, { name })}
                editable={editable}
                maxLength={80}
                accessibilityLabel={`Nombre de la opción ${index + 1}`}
              />
              <FieldRow wide={wide}>
                <TextField
                  label="Recargo"
                  value={option.amount}
                  onChangeText={(amount) => updateOption(index, { amount })}
                  keyboardType="decimal-pad"
                  editable={editable}
                  containerStyle={wide && fieldInRow}
                  accessibilityLabel={`Recargo de la opción ${index + 1}`}
                />
                <TextField
                  label={`Cantidad máxima (1 a ${MAX_OPTION_QUANTITY})`}
                  value={String(option.max_quantity)}
                  onChangeText={(text) => updateOption(index, { max_quantity: Number.parseInt(text, 10) || 1 })}
                  keyboardType="number-pad"
                  editable={editable}
                  containerStyle={wide && fieldInRow}
                  accessibilityLabel={`Cantidad máxima de la opción ${index + 1}`}
                />
              </FieldRow>
              <View style={styles.checks}>
                <Checkbox
                  label="Predeterminada"
                  checked={option.is_default}
                  onChange={() => setDefault(index)}
                  disabled={!editable}
                />
                <Checkbox
                  label="Activa"
                  checked={option.is_active}
                  onChange={(isActive) => updateOption(index, { is_active: isActive })}
                  disabled={!editable}
                />
              </View>
            </View>
          ))}
          {canUpdate ? (
            <Button
              title="Agregar opción"
              variant="secondary"
              size="compact"
              onPress={addOption}
              disabled={!editable || draft.options.length >= MAX_OPTIONS_PER_GROUP}
              style={styles.start}
            />
          ) : null}
        </FormSection>

        {canDelete ? (
          <FormSection
            wide={wide}
            title="Eliminar grupo"
            description="El grupo se borra del comercio; los pedidos históricos conservan el nombre y el precio."
          >
            {confirmingDelete ? (
              <ConfirmPanel
                message={
                  productCount > 0
                    ? `Este grupo está asignado a ${productCount} ${productCount === 1 ? 'producto' : 'productos'}. Quitalo de ellos antes de borrarlo.`
                    : `¿Eliminar "${group.name}"? Esta acción no se puede deshacer.`
                }
                confirmLabel="Sí, eliminar grupo"
                onConfirm={() => void remove()}
                onCancel={() => setConfirmingDelete(false)}
              />
            ) : (
              <Button
                title="Eliminar grupo"
                variant="secondary"
                size="compact"
                onPress={() => setConfirmingDelete(true)}
                style={styles.start}
                textStyle={styles.dangerText}
              />
            )}
          </FormSection>
        ) : null}
      </ScrollView>

      {canUpdate ? (
        <SaveBar message={statusError}>
          <Button title="Cancelar" variant="secondary" size="compact" onPress={back} disabled={busy} />
          <Button title="Guardar grupo" size="compact" onPress={() => void save()} loading={busy} />
        </SaveBar>
      ) : null}
    </View>
  );
}

function IconButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-up' | 'chevron-down' | 'trash-outline';
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      {...focusProps}
      style={({ hovered }) => [styles.icon, hovered && !disabled && styles.iconHover, ringStyle, disabled && styles.off]}
    >
      <Ionicons name={icon} size={18} color={Colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  start: { alignSelf: 'flex-start' },
  field: { gap: 6 },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: 13 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  errorBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  optionCard: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
  },
  optionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  optionTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  optionActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  inactiveBadge: {
    color: Colors.muted,
    fontFamily: Fonts.bold,
    fontSize: Typography.micro,
    backgroundColor: Colors.subtle,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  checks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  icon: { width: Layout.minTouchTarget, height: Layout.minTouchTarget, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconHover: { backgroundColor: Colors.subtle },
  off: { opacity: 0.3 },
  dangerText: { color: Colors.danger },
});
