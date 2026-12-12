import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { CollapsibleCard } from '@/components/admin/collapsible-card';
import { EditorFrame, ScrollPane, SplitPanes } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FieldGrid } from '@/components/admin/field-grid';
import { OptionColumnsHeader, OptionRow } from '@/components/admin/option-row';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { toggleOpenKey } from '@/lib/collapse-rules';
import { DENSE_ROW_MIN, SIDE_PANEL_WIDTH, TWO_COLUMNS_MIN, splitLayout } from '@/lib/layout-rules';
import {
  deleteOptionGroup,
  getOptionGroup,
  listProducts,
  updateOptionGroup,
  type OptionGroup,
} from '@/lib/admin-api';
import { moveItem } from '@/lib/content-rules';
import {
  MAX_OPTIONS_PER_GROUP,
  VARIANT_RULES,
  emptyOptionDraft,
  groupDraftDirty,
  groupDraftError,
  groupDraftFrom,
  groupRulesError,
  optionDraftErrorIndex,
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
  const { width, onLayout } = useMeasuredWidth(Layout.page.formTwoPane);
  // Reglas al costado solo si las opciones siguen en filas densas (OPTION_SIDE_MIN).
  const layout = splitLayout(width, { sideWidth: SIDE_PANEL_WIDTH, mainMin: DENSE_ROW_MIN });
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
  // Tarjetas de opción abiertas (por optionKey): las guardadas arrancan plegadas, las nuevas abiertas.
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const [rulesOpen, setRulesOpen] = useState(false);
  const nextKey = useRef(0);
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
    if (!draft || draft.options.length >= MAX_OPTIONS_PER_GROUP) return;
    nextKey.current += 1;
    const key = `nueva-${nextKey.current}`;
    setOpenKeys((current) => new Set(current).add(key));
    setDraft((current) =>
      current && current.options.length < MAX_OPTIONS_PER_GROUP
        ? { ...current, options: [...current.options, { ...emptyOptionDraft(), key }] }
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
        <View style={pageContent('narrow')}>
          <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar grupos de opciones." />
        </View>
      </View>
    );
  }

  if (failed || !group || !draft) {
    return (
      <View style={styles.screen}>
        <TopBar title="Grupo" onBack={back} />
        <View style={pageContent('narrow')}>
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
  const dirty = canUpdate && groupDraftDirty(draft, groupDraftFrom(group));
  const rulesForced = groupRulesError(draft) !== null;
  const forcedIndex = optionDraftErrorIndex(draft);
  // Resumen de "Datos del grupo" con las reglas efectivas (la variante tiene las suyas fijas).
  const rules = isVariant ? VARIANT_RULES : draft;
  const rulesSummary = [
    draft.name.trim() || 'Sin nombre',
    isVariant ? 'Variante' : 'Modificador',
    rules.selection_type === 'single' ? 'Una' : 'Varias',
    `${rules.min_select} a ${rules.max_select}`,
  ].join(' · ');
  const fieldColumns = layout.mainWidth >= TWO_COLUMNS_MIN ? 2 : 1;

  const header = (
    <EditorHeader
      summary={statusText}
      dirty={dirty}
      error={statusError}
      notice={
        productCount > 0 ? (
          <Text style={styles.warning}>
            {`Este grupo está asignado a ${productCount} ${productCount === 1 ? 'producto' : 'productos'}: los cambios afectan a todos.`}
          </Text>
        ) : null
      }
    >
      {canUpdate ? (
        <>
          <Button title="Cancelar" variant="secondary" size="compact" onPress={back} disabled={busy} />
          <Button title="Guardar grupo" size="compact" onPress={() => void save()} loading={busy} />
        </>
      ) : null}
    </EditorHeader>
  );

  const kindField = (
    <View style={styles.field}>
      <Text style={styles.label}>Tipo</Text>
      <UnderlineTabs items={KIND_ITEMS} activeKey={draft.kind} onSelect={setKind} />
      <Text style={styles.hint}>
        {isVariant
          ? 'Una variante es única y obligatoria por producto; el precio del producto más chico es la base.'
          : 'Un modificador agrega recargos (extras, quitar ingredientes) o agrupa opciones del producto.'}
      </Text>
    </View>
  );

  const selectionField = (
    <View style={styles.field}>
      <Text style={styles.label}>Selección</Text>
      <UnderlineTabs items={SELECTION_ITEMS} activeKey={draft.selection_type} onSelect={setSelection} />
    </View>
  );

  const limitsField = (
    <FieldGrid columns={2}>
      <TextField
        label="Mínimo"
        value={String(draft.min_select)}
        onChangeText={(text) => patch({ min_select: Number.parseInt(text, 10) || 0 })}
        keyboardType="number-pad"
        editable={editable}
        accessibilityLabel="Mínimo de opciones"
      />
      <TextField
        label="Máximo"
        value={String(draft.max_select)}
        onChangeText={(text) => patch({ max_select: Number.parseInt(text, 10) || 1 })}
        keyboardType="number-pad"
        editable={editable && draft.selection_type !== 'single'}
        accessibilityLabel="Máximo de opciones"
      />
    </FieldGrid>
  );

  // Reglas en `columns` columnas: 1 en el panel lateral, hasta 2 en "Datos del grupo".
  const rulesFields = (columns: 1 | 2) => (
    <>
      <FieldGrid columns={columns}>
        <TextField label="Nombre" value={draft.name} onChangeText={(name) => patch({ name })} editable={editable} maxLength={80} />
        {kindField}
        {isVariant ? null : selectionField}
        {isVariant ? null : limitsField}
      </FieldGrid>
      <Text style={styles.hint}>
        {isVariant
          ? 'La variante se elige entre las opciones del grupo, siempre una sola.'
          : 'Con mínimo 1 o más el grupo es obligatorio. Se cuentan opciones distintas, no cantidades.'}
      </Text>
    </>
  );

  const deleteBlock = canDelete ? (
    <View style={styles.block}>
      <Text accessibilityRole="header" style={styles.blockTitle}>Eliminar grupo</Text>
      <Text style={styles.hint}>El grupo se borra del comercio; los pedidos históricos conservan el nombre y el precio.</Text>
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
    </View>
  ) : null;

  const options = (
    <>
      <View style={styles.optionsHead}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Opciones</Text>
          <Text
            accessibilityLabel={`${draft.options.length} de ${MAX_OPTIONS_PER_GROUP} opciones`}
            style={styles.count}
          >
            {`${draft.options.length}/${MAX_OPTIONS_PER_GROUP}`}
          </Text>
        </View>
        {canUpdate ? (
          <Button
            title="Agregar opción"
            variant="secondary"
            size="compact"
            onPress={addOption}
            disabled={!editable || draft.options.length >= MAX_OPTIONS_PER_GROUP}
          />
        ) : null}
      </View>
      <Text style={styles.hint}>
        {`Hasta ${MAX_OPTIONS_PER_GROUP} opciones. El orden es el que ve el cliente y una sola puede venir marcada por defecto.`}
      </Text>
      {draft.options.length === 0 ? <Text style={styles.hint}>Todavía no hay opciones.</Text> : null}
      {draft.options.length > 0 && layout.denseRows ? <OptionColumnsHeader actions={editable} /> : null}
      <View style={layout.denseRows ? styles.rows : styles.cards}>
        {draft.options.map((option, index) => {
          const key = optionKey(option, index);
          const forced = forcedIndex === index;
          return (
            <OptionRow
              key={key}
              option={option}
              index={index}
              dense={layout.denseRows}
              editable={editable}
              isLast={index === draft.options.length - 1}
              onChange={(changes) => updateOption(index, changes)}
              onToggleDefault={() => setDefault(index)}
              onMoveUp={() => moveOption(index, -1)}
              onMoveDown={() => moveOption(index, 1)}
              onRemove={() => removeOption(index)}
              open={openKeys.has(key)}
              forced={forced}
              onToggleOpen={() => setOpenKeys((current) => toggleOpenKey(current, key, forced))}
            />
          );
        })}
      </View>
    </>
  );

  return (
    <EditorFrame title="Grupo de opciones" onBack={back} maxWidth={Layout.page.formTwoPane} header={header} onLayout={onLayout}>
      {layout.split ? (
        <SplitPanes
          sidePosition="right"
          sideWidth={Layout.sidePanel}
          main={options}
          side={
            <>
              <View style={styles.panel}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Reglas</Text>
                <Text style={styles.hint}>Se aplican en todos los productos que usan el grupo.</Text>
                {rulesFields(1)}
              </View>
              {deleteBlock ? <View style={styles.panel}>{deleteBlock}</View> : null}
            </>
          }
        />
      ) : (
        <ScrollPane>
          <CollapsibleCard
            title="Datos del grupo"
            summary={rulesSummary}
            open={rulesOpen}
            forced={rulesForced}
            onToggle={() => setRulesOpen(rulesForced ? true : !rulesOpen)}
          >
            <Text style={styles.hint}>Se aplican en todos los productos que usan el grupo.</Text>
            {rulesFields(fieldColumns)}
            {deleteBlock}
          </CollapsibleCard>
          {options}
        </ScrollPane>
      )}
    </EditorFrame>
  );
}

/** Clave estable de una opción: su id si ya existe, si no la del cliente. */
const optionKey = (option: OptionDraft, index: number) => option.option_id ?? option.key ?? `nueva-${index}`;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  start: { alignSelf: 'flex-start' },
  field: { gap: 6 },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: 13 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  // Misma tarjeta que FormSection: el panel de reglas y el borrado.
  panel: {
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  block: { gap: Spacing.sm },
  blockTitle: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  optionsHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  count: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  rows: { gap: Spacing.xs },
  cards: { gap: Spacing.sm },
  dangerText: { color: Colors.danger },
});
