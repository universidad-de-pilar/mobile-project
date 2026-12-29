import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { ImageCropper } from '@/components/admin/image-cropper';
import { ThemePreview } from '@/components/admin/theme-preview';
import { EditorFrame, ScrollPane, SplitPanes } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FormSection, SwitchRow } from '@/components/admin/form-section';
import { SegmentButton } from '@/components/admin/choice';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { useMeasuredWidth, useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  deleteThemeImage,
  getCatalogTheme,
  publishTheme,
  discardThemeDraft,
  resetTheme,
  updateThemeDraft,
  uploadThemeImage,
  type CatalogThemeState,
  type PickedImage,
} from '@/lib/admin-api';
import {
  DEFAULT_THEME,
  DEFAULT_THEME_TITLE,
  MAX_THEME_TITLE_LENGTH,
  PALETTES,
  THEME_BACKGROUND_LABELS,
  THEME_BACKGROUND_TYPES,
  THEME_BUTTON_SHAPES,
  THEME_BUTTON_SHAPE_LABELS,
  THEME_CARD_LABELS,
  THEME_CARD_VARIANTS,
  THEME_CATEGORY_LABELS,
  THEME_CATEGORY_STYLES,
  THEME_CORNER_LABELS,
  THEME_CORNER_STYLES,
  THEME_FONTS,
  THEME_FONT_LABELS,
  THEME_HEADER_ALIGNS,
  THEME_HEADER_ALIGN_LABELS,
  THEME_HEADER_STYLES,
  THEME_HEADER_STYLE_LABELS,
  THEME_IMAGE_PLACES,
  THEME_LOGO_SIZES,
  THEME_LOGO_SIZE_LABELS,
  THEME_PALETTE_LABELS,
  THEME_PALETTES,
  THEME_PLACES,
  normalizeTitle,
  type ThemeBackgroundType,
  type ThemeDraftValues,
  type ThemePalette,
  type ThemePlace,
  type ThemeSpec,
} from '@/lib/theme';
import { SINGLE_COLUMN_MAX, previewPaneWidth } from '@/lib/layout-rules';
import { THEME_DRAFT_VALUES, TITLE_SAVE_DELAY_MS, checkThemeImage, themeErrorMessage } from '@/lib/theme-rules';

type Loaded = { key: string; state?: CatalogThemeState };
type ConfirmAction = 'publish' | 'discard' | 'reset';

const CONFIRM_COPY: Record<ConfirmAction, { message: string; label: string; danger: boolean }> = {
  publish: {
    message: 'Se publica el borrador tal como se ve en la vista previa; tus clientes lo ven enseguida.',
    label: 'Publicar ahora',
    danger: false,
  },
  discard: {
    message: 'Se descartan los cambios del borrador y se vuelve al último tema publicado.',
    label: 'Descartar cambios',
    danger: false,
  },
  reset: {
    message: 'Se borran el borrador y el tema publicado; el catálogo vuelve al tema por defecto.',
    label: 'Restablecer todo',
    danger: true,
  },
};

export default function AppearanceTab() {
  const { store, me } = useSession();
  const wide = useWide();
  const { width, onLayout } = useMeasuredWidth(Layout.page.formTwoPane);
  const canEdit = Boolean(me?.permissions.includes('catalog_theme:update'));
  const [attempt, setAttempt] = useState(0);
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<ThemeSpec>(DEFAULT_THEME);
  // Lo que se tipea en el título: estado propio, las respuestas del servidor nunca lo pisan.
  const [titleText, setTitleText] = useState(DEFAULT_THEME.title);
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ConfirmAction | null>(null);
  const [acting, setActing] = useState(false);
  const [busyPlace, setBusyPlace] = useState<ThemePlace | null>(null);
  const [cropping, setCropping] = useState<{ place: ThemePlace; image: PickedImage & { width: number; height: number } } | null>(null);
  const key = `${store?.store_id}:${attempt}:${focused}`;
  // Título tipeado sin guardar (null = nada pendiente) y su debounce.
  const pendingTitle = useRef<string | null>(null);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    getCatalogTheme()
      .then((state) => {
        if (!active) return;
        // El editor arranca desde el borrador guardado, no desde el tema por defecto.
        // Con un título tipeado sin guardar, la recarga no lo pisa.
        const typing = pendingTitle.current;
        setDraft(typing === null ? state.draft : { ...state.draft, title: normalizeTitle(typing) });
        if (typing === null) setTitleText(state.draft.title);
        setDirty(state.dirty);
        setLoaded({ key, state });
      })
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [key, focused]);

  const ready = loaded?.key === key ? loaded : null;

  // Mutaciones en cola: cada cambio espera al anterior y resincroniza si falla.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Solo la respuesta del último cambio pisa la vista: las anteriores traen valores viejos.
  const lastChange = useRef(0);
  const applyState = (state: CatalogThemeState) => {
    setDraft(state.draft);
    setDirty(state.dirty);
  };
  const enqueue = (run: () => Promise<CatalogThemeState>, action: string, place: ThemePlace | null = null) => {
    const change = ++lastChange.current;
    const isLatest = () => change === lastChange.current;
    queue.current = queue.current
      .then(() => {
        setBusyPlace(place);
        return run();
      })
      .then((state) => {
        if (!isLatest()) return;
        applyState(state);
        setFormError(null);
      })
      .catch((e) => {
        setFormError(themeErrorMessage(e, action));
        // El borrador del servidor manda: resincronizamos la vista.
        return getCatalogTheme()
          .then((state) => isLatest() && applyState(state))
          .catch(() => {});
      })
      .finally(() => setBusyPlace(null));
  };

  // Cambio de valores (paleta, fuente, formas, encabezado, tarjeta, fondo): local al toque + PUT.
  const setValues = (values: Partial<ThemeDraftValues>) => {
    const next = { ...draft, ...values };
    setDraft(next);
    setDirty(true);
    enqueue(() => updateThemeDraft(THEME_DRAFT_VALUES(next)), 'guardar');
  };

  // Título: se guarda con debounce, no un PUT por tecla. `pendingTitle` es lo tipeado sin guardar.
  const latestDraft = useRef(draft);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);
  const cancelTitle = () => {
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = null;
    pendingTitle.current = null;
  };

  // Guarda ya lo tipeado (fin del debounce, al salir del campo o antes de publicar).
  const commitTitle = () => {
    const text = pendingTitle.current;
    if (text === null) return;
    cancelTitle();
    const next = { ...latestDraft.current, title: normalizeTitle(text) };
    setDirty(true);
    enqueue(() => updateThemeDraft(THEME_DRAFT_VALUES(next)), 'guardar');
  };

  const changeTitle = (text: string) => {
    setTitleText(text);
    // La vista previa sigue lo tipeado; vacío muestra el título por defecto.
    setDraft((current) => ({ ...current, title: normalizeTitle(text) }));
    // Las respuestas de cambios anteriores traen el título viejo: ya no deben pisar la vista.
    lastChange.current += 1;
    pendingTitle.current = text;
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(commitTitle, TITLE_SAVE_DELAY_MS);
  };

  // Al salir de la pantalla no se pierde lo tipeado en los últimos 600 ms.
  useEffect(
    () => () => {
      const text = pendingTitle.current;
      if (text === null) return;
      if (titleTimer.current) clearTimeout(titleTimer.current);
      const next = { ...latestDraft.current, title: normalizeTitle(text) };
      // Encadenado al final de la cola para no cruzarse con un guardado en curso.
      queue.current = queue.current
        .catch(() => {})
        .then(() => updateThemeDraft(THEME_DRAFT_VALUES(next)))
        .catch(() => {});
    },
    [],
  );

  async function pickImage(place: ThemePlace) {
    // On web the picker rejects non-image files by throwing.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] }).catch(() => null);
    if (!result || result.canceled) return;
    const asset = result.assets[0];
    const message = checkThemeImage({
      mimeType: asset.mimeType ?? asset.file?.type,
      fileSize: asset.fileSize ?? asset.file?.size,
    });
    if (message) return setFormError(message);
    if (!asset.width || !asset.height) return setFormError('No se pudo leer la imagen. Probá con otra.');
    setFormError(null);
    setCropping({
      place,
      image: {
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType ?? asset.file?.type ?? 'image/jpeg',
        width: asset.width,
        height: asset.height,
        file: asset.file,
      },
    });
  }

  const uploadCropped = (place: ThemePlace, image: PickedImage) =>
    enqueue(() => uploadThemeImage(place, image), 'subir la imagen de', place);

  const removeImage = (place: ThemePlace) => enqueue(() => deleteThemeImage(place), 'quitar la imagen de', place);

  const runAction = (action: ConfirmAction) => {
    setConfirming(null);
    setActing(true);
    // Publicar lleva el título tipeado; descartar y restablecer lo abandonan.
    if (action === 'publish') commitTitle();
    else cancelTitle();
    const run =
      action === 'publish' ? publishTheme : action === 'discard' ? discardThemeDraft : resetTheme;
    const label = action === 'publish' ? 'publicar' : action === 'discard' ? 'descartar' : 'restablecer';
    const change = ++lastChange.current;
    const isLatest = () => change === lastChange.current;
    queue.current = queue.current
      .then(run)
      .then((state: CatalogThemeState) => {
        if (!isLatest()) return;
        applyState(state);
        if (action !== 'publish') setTitleText(state.draft.title);
        setFormError(null);
      })
      .catch((e) => {
        setFormError(themeErrorMessage(e, label));
        return getCatalogTheme()
          .then((state) => isLatest() && applyState(state))
          .catch(() => {});
      })
      .finally(() => setActing(false));
  };

  const editing = canEdit && ready?.state != null;

  const stateBody = !canEdit ? (
    <AdminState type="error" title="Sin permiso" message="Tu usuario no puede editar la apariencia." />
  ) : !ready ? (
    <AdminState type="loading" title="Cargando apariencia..." message="Un momento." />
  ) : !ready.state ? (
    <AdminState
      type="error"
      title="No pudimos cargar la apariencia"
      message="Revisá la conexión e intentá nuevamente."
      actionLabel="Reintentar"
      onAction={() => setAttempt((a) => a + 1)}
    />
  ) : null;

  const previewSection = (
    <FormSection
      wide={false}
      title="Vista previa"
      description="El catálogo con tu borrador y los productos reales del local."
    >
      <ThemePreview theme={draft} storeSlug={store?.slug ?? null} />
    </FormSection>
  );

  // Columna fija del editor ancho: el marco toma el alto de la columna y no se corta el footer.
  const widePreviewSection = (
    <View style={styles.previewCard}>
      <ThemePreview theme={draft} storeSlug={store?.slug ?? null} fill />
    </View>
  );

  const blocked = acting || busyPlace !== null;

  const optionsSections = (
    <>
      <FormSection wide={false} title="Contenido" description="El título que ven tus clientes arriba del catálogo.">
        <TextField
          label="Título del catálogo"
          value={titleText}
          maxLength={MAX_THEME_TITLE_LENGTH}
          placeholder={DEFAULT_THEME_TITLE}
          autoCapitalize="sentences"
          returnKeyType="done"
          onChangeText={changeTitle}
          onBlur={commitTitle}
        />
        <Text
          accessibilityLabel={`${titleText.length} de ${MAX_THEME_TITLE_LENGTH} caracteres`}
          style={styles.counter}
        >
          {titleText.length}/{MAX_THEME_TITLE_LENGTH}
        </Text>
      </FormSection>

      <FormSection wide={false} title="Colores" description="Paleta del catálogo.">
        <View style={styles.options}>
          {THEME_PALETTES.map((paletteKey) => (
            <PaletteOption
              key={paletteKey}
              paletteKey={paletteKey}
              selected={draft.palette === paletteKey}
              disabled={blocked}
              onPress={() => setValues({ palette: paletteKey })}
            />
          ))}
        </View>
      </FormSection>

      <FormSection wide={false} title="Tipografía" description="Títulos y textos del catálogo.">
        <View style={styles.options}>
          {THEME_FONTS.map((font) => (
            <SegmentButton
              key={font}
              label={THEME_FONT_LABELS[font]}
              selected={draft.font === font}
              disabled={blocked}
              minHeight={Layout.minTouchTarget}
              onPress={() => setValues({ font })}
            />
          ))}
        </View>
      </FormSection>

      <FormSection wide={false} title="Formas" description="Botones, chips y esquinas del catálogo.">
        <View style={styles.subgroup}>
          <Text style={styles.subgroupLabel}>Botones y chips</Text>
          <View style={styles.options}>
            {THEME_BUTTON_SHAPES.map((shape) => (
              <SegmentButton
                key={shape}
                label={THEME_BUTTON_SHAPE_LABELS[shape]}
                selected={draft.buttonShape === shape}
                disabled={blocked}
                minHeight={Layout.minTouchTarget}
                onPress={() => setValues({ buttonShape: shape })}
              />
            ))}
          </View>
        </View>
        <View style={styles.subgroup}>
          <Text style={styles.subgroupLabel}>Esquinas</Text>
          <View style={styles.options}>
            {THEME_CORNER_STYLES.map((corner) => (
              <SegmentButton
                key={corner}
                label={THEME_CORNER_LABELS[corner]}
                selected={draft.cornerStyle === corner}
                disabled={blocked}
                minHeight={Layout.minTouchTarget}
                onPress={() => setValues({ cornerStyle: corner })}
              />
            ))}
          </View>
        </View>
      </FormSection>

      <FormSection wide={false} title="Encabezado" description="Cómo se acomoda el título y el logo.">
        <View style={styles.subgroup}>
          <Text style={styles.subgroupLabel}>Estilo</Text>
          <View style={styles.options}>
            {THEME_HEADER_STYLES.map((style) => (
              <SegmentButton
                key={style}
                label={THEME_HEADER_STYLE_LABELS[style]}
                selected={draft.headerStyle === style}
                disabled={blocked || (style === 'integrated' && !draft.images.banner)}
                minHeight={Layout.minTouchTarget}
                onPress={() => setValues({ headerStyle: style })}
              />
            ))}
          </View>
          {!draft.images.banner ? (
            <Text style={styles.hint}>
              Subí un banner en «Imágenes del catálogo» para usar la portada integrada; sin banner se ve el encabezado simple.
            </Text>
          ) : null}
        </View>
        <View style={styles.subgroup}>
          <Text style={styles.subgroupLabel}>Alineación</Text>
          <View style={styles.options}>
            {THEME_HEADER_ALIGNS.map((align) => (
              <SegmentButton
                key={align}
                label={THEME_HEADER_ALIGN_LABELS[align]}
                selected={draft.headerAlign === align}
                disabled={blocked}
                minHeight={Layout.minTouchTarget}
                onPress={() => setValues({ headerAlign: align })}
              />
            ))}
          </View>
        </View>
        <View style={styles.subgroup}>
          <Text style={styles.subgroupLabel}>Logo</Text>
          <View style={styles.options}>
            {THEME_LOGO_SIZES.map((size) => (
              <SegmentButton
                key={size}
                label={THEME_LOGO_SIZE_LABELS[size]}
                selected={draft.logoSize === size}
                disabled={blocked}
                minHeight={Layout.minTouchTarget}
                onPress={() => setValues({ logoSize: size })}
              />
            ))}
          </View>
        </View>
      </FormSection>

      <FormSection wide={false} title="Categorías" description="Cómo se navegan las categorías.">
        <View style={styles.options}>
          {THEME_CATEGORY_STYLES.map((style) => (
            <SegmentButton
              key={style}
              label={THEME_CATEGORY_LABELS[style]}
              selected={draft.categoryStyle === style}
              disabled={blocked}
              minHeight={Layout.minTouchTarget}
              onPress={() => setValues({ categoryStyle: style })}
            />
          ))}
        </View>
      </FormSection>

      <FormSection wide={false} title="Tarjetas" description="Cómo se muestra cada producto.">
        <View style={styles.options}>
          {THEME_CARD_VARIANTS.map((variant) => (
            <SegmentButton
              key={variant}
              label={THEME_CARD_LABELS[variant]}
              selected={draft.cardVariant === variant}
              disabled={blocked}
              minHeight={Layout.minTouchTarget}
              onPress={() => setValues({ cardVariant: variant })}
            />
          ))}
        </View>
        <SwitchRow
          label="Mostrar precio anterior tachado"
          hint="Cuando el precio vigente es menor que el precio base."
        >
          <Toggle
            label="Mostrar precio anterior tachado"
            value={draft.showPreviousPrice}
            onValueChange={(value) => setValues({ showPreviousPrice: value })}
            disabled={blocked}
          />
        </SwitchRow>
      </FormSection>

      <FormSection wide={false} title="Fondo" description="Detrás de las tarjetas del catálogo.">
        <View style={styles.options}>
          {THEME_BACKGROUND_TYPES.map((type) => (
            <SegmentButton
              key={type}
              label={THEME_BACKGROUND_LABELS[type]}
              selected={draft.backgroundType === type}
              disabled={blocked}
              minHeight={Layout.minTouchTarget}
              onPress={() => setValues({ backgroundType: type })}
            />
          ))}
        </View>
      </FormSection>

      <FormSection
        wide={false}
        title="Imágenes del catálogo"
        description="JPG, PNG o WebP hasta 5 MB. Cada lugar se recorta a su proporción."
      >
        <View style={styles.places}>
          {THEME_PLACES.map((place) => (
            <PlaceRow
              key={place}
              place={place}
              url={draft.images[place]}
              backgroundType={draft.backgroundType}
              busy={busyPlace !== null}
              busyHere={busyPlace === place}
              onPick={() => void pickImage(place)}
              onRemove={() => removeImage(place)}
            />
          ))}
        </View>
      </FormSection>
    </>
  );
  const split = wide && editing;
  const canAct = Boolean(ready?.state) && canEdit;

  const header = (
    // Una columna: el encabezado se alinea con el contenido angosto (el marco se mide al ancho total).
    <View style={split ? null : styles.narrowHeader}>
      <EditorHeader
        summary={dirty ? undefined : 'Todo publicado'}
        dirty={dirty}
        dirtyLabel="Hay cambios sin publicar"
        error={formError}
        notice={
          canAct && confirming ? (
            <ConfirmPanel
              message={CONFIRM_COPY[confirming].message}
              confirmLabel={CONFIRM_COPY[confirming].label}
              confirmVariant={CONFIRM_COPY[confirming].danger ? 'danger' : 'primary'}
              onConfirm={() => runAction(confirming)}
              onCancel={() => setConfirming(null)}
            />
          ) : null
        }
      >
        {canAct && !confirming ? (
          <>
            <Button
              title="Descartar cambios"
              variant="secondary"
              size="compact"
              disabled={!dirty || acting || busyPlace !== null}
              onPress={() => setConfirming('discard')}
            />
            <Button
              // En pantalla angosta el texto largo desborda la barra; la confirmación aclara el alcance.
              title={wide ? 'Restablecer tema por defecto' : 'Restablecer'}
              variant="ghostDanger"
              size="compact"
              disabled={acting || busyPlace !== null}
              onPress={() => setConfirming('reset')}
            />
            <Button
              title="Publicar"
              size="compact"
              disabled={!dirty || acting || busyPlace !== null}
              loading={acting}
              onPress={() => setConfirming('publish')}
            />
          </>
        ) : null}
      </EditorHeader>
    </View>
  );

  return (
    <EditorFrame title="Apariencia" store={store?.name} maxWidth={Layout.page.formTwoPane} header={header} onLayout={onLayout}>
      {split ? (
        // Pantalla ancha: opciones con scroll propio y vista previa fija al costado.
        <SplitPanes
          sidePosition="right"
          sideWidth={previewPaneWidth(width)}
          sideScroll={false}
          main={optionsSections}
          side={widePreviewSection}
        />
      ) : (
        <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
          {editing ? (
            <>
              {previewSection}
              {optionsSections}
            </>
          ) : (
            stateBody
          )}
        </ScrollPane>
      )}

      <ImageCropper
        visible={cropping !== null}
        place={cropping?.place ?? 'logo'}
        image={cropping?.image ?? null}
        onCancel={() => setCropping(null)}
        onDone={(cropped) => {
          if (cropping) uploadCropped(cropping.place, cropped);
          setCropping(null);
        }}
        onError={(message) => {
          setFormError(message);
          setCropping(null);
        }}
      />
    </EditorFrame>
  );
}

/** Muestras de paleta: punto de color + nombre, activa con relleno y borde. */
function PaletteOption({
  paletteKey,
  selected,
  disabled,
  onPress,
}: {
  paletteKey: ThemePalette;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const palette = PALETTES[paletteKey];
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Paleta ${THEME_PALETTE_LABELS[paletteKey]}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.palette,
        { borderColor: selected ? Colors.ink : Colors.border },
        selected && styles.paletteOn,
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      <View style={styles.dots}>
        <View style={[styles.dot, { backgroundColor: palette.accent }]} />
        <View style={[styles.dot, { backgroundColor: palette.accentText }]} />
        <View style={[styles.dot, { backgroundColor: palette.accentSoft }]} />
      </View>
      <Text style={[styles.paletteText, selected && styles.paletteTextOn]}>
        {THEME_PALETTE_LABELS[paletteKey]}
      </Text>
    </Pressable>
  );
}

function PlaceRow({
  place,
  url,
  backgroundType,
  busy,
  busyHere,
  onPick,
  onRemove,
}: {
  place: ThemePlace;
  url: string | null;
  backgroundType: ThemeBackgroundType;
  busy: boolean;
  busyHere: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const spec = THEME_IMAGE_PLACES[place];
  const hint =
    place === 'background' && backgroundType === 'color' && !url
      ? 'Se usa cuando el fondo es «Imagen».'
      : `${spec.ratioLabel} · se optimiza a ${spec.width}×${spec.height}`;
  return (
    <View style={styles.placeRow}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.thumb, { width: thumbWidth(place), height: thumbHeight(place) }]}
      >
        {url ? (
          <Image source={{ uri: url }} style={styles.thumbImage} contentFit="cover" />
        ) : (
          <Ionicons name="image-outline" size={18} color={Colors.muted} />
        )}
      </View>
      <View style={styles.placeText}>
        <Text style={styles.placeName}>{spec.label}</Text>
        <Text style={styles.placeHint}>{hint}</Text>
      </View>
      <View style={styles.placeActions}>
        <Button
          title={url ? 'Cambiar' : 'Subir'}
          variant="secondary"
          size="compact"
          disabled={busy}
          loading={busyHere}
          onPress={onPick}
          accessibilityLabel={`${url ? 'Cambiar' : 'Subir'} ${spec.label.toLowerCase()}`}
        />
        {url ? (
          <Button
            title="Quitar"
            variant="ghostDanger"
            size="compact"
            disabled={busy}
            onPress={onRemove}
            accessibilityLabel={`Quitar ${spec.label.toLowerCase()}`}
          />
        ) : null}
      </View>
    </View>
  );
}

const thumbWidth = (place: ThemePlace) => {
  if (place === 'logo') return 48;
  if (place === 'banner') return 108;
  return 40;
};

const thumbHeight = (place: ThemePlace) => {
  if (place === 'logo') return 48;
  if (place === 'banner') return 36;
  return 64;
};

const styles = StyleSheet.create({
  // Mismo tope que el contenido de una columna.
  narrowHeader: { width: '100%', maxWidth: SINGLE_COLUMN_MAX, alignSelf: 'center' },
  // Mismo lenguaje que la tarjeta de FormSection, pero estirada al alto de la columna.
  previewCard: {
    flex: 1,
    minHeight: 0,
    padding: Spacing.lg,
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  subgroup: { gap: Spacing.sm },
  subgroupLabel: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.caption },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  counter: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, textAlign: 'right' },
  palette: {
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: Colors.surface,
  },
  paletteOn: { backgroundColor: Colors.ink },
  pressed: { opacity: 0.85 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: Colors.border },
  paletteText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.caption },
  paletteTextOn: { color: Colors.surface },
  places: { gap: Spacing.lg },
  placeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  thumb: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { width: '100%', height: '100%' },
  placeText: { flex: 1, flexBasis: 160, gap: 2 },
  placeName: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  placeHint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  placeActions: { flexDirection: 'row', gap: Spacing.sm, marginLeft: 'auto' },
});
