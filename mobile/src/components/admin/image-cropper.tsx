import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { PickedImage } from '@/lib/admin-api';
import { THEME_IMAGE_PLACES, themeExportFormat, type ThemePlace } from '@/lib/theme';

type ImageCropperProps = {
  visible: boolean;
  place: ThemePlace;
  /** Imagen elegida; necesita uri y dimensiones en px. */
  image: (PickedImage & { width: number; height: number }) | null;
  onCancel: () => void;
  /** Devuelve la imagen recortada en caché lista para subir (PNG para el logo, JPEG para el resto). */
  onDone: (cropped: PickedImage) => void;
  onError: (message: string) => void;
};

type CropView = { zoom: number; tx: number; ty: number };

/** Handlers que PanResponder expone como props del View. */
type PanResponderCallbacks = Record<string, unknown>;
const EMPTY_HANDLERS: PanResponderCallbacks = {};

const MAX_ZOOM = 5;
const ZOOM_STEP = 1.15;
// Paso de los botones de mover el encuadre (dp).
const MOVE_STEP = 24;

/**
 * Recortador propio con máscara de proporción fija (web y Android): arrastra para
 * mover, pellizca (o los botones / la rueda del mouse) para zoom, y exporta con
 * expo-image-manipulator. El servidor vuelve a recortar y comprimir igual.
 */
export function ImageCropper({ visible, place, image, onCancel, onDone, onError }: ImageCropperProps) {
  const spec = THEME_IMAGE_PLACES[place];
  const [containerW, setContainerW] = useState(0);
  const [view, setView] = useState<CropView>({ zoom: 1, tx: 0, ty: 0 });
  const [session, setSession] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const frameRef = useRef<View | null>(null);
  const start = useRef({ tx: 0, ty: 0, zoom: 1, dist: 0 });

  // Encuadre disponible: ancho del contenedor y alto proporcional con tope.
  const frame = useMemo(() => {
    const availW = containerW > 0 ? containerW - Spacing.lg * 2 : 320;
    const availH = Dimensions.get('window').height * 0.55;
    let w = availW;
    let h = w / spec.ratio;
    if (h > availH) {
      h = availH;
      w = h * spec.ratio;
    }
    if (w > availW) {
      w = availW;
      h = w / spec.ratio;
    }
    return { w: Math.round(w), h: Math.round(h) };
  }, [containerW, spec.ratio]);

  const imgW = image?.width ?? 0;
  const imgH = image?.height ?? 0;
  // Escala base "cover": el encuadre nunca queda con bordes vacíos.
  const base = frame.w > 0 && imgW > 0 ? Math.max(frame.w / imgW, frame.h / imgH) : 1;
  const scale = base * view.zoom;
  const centered = (): CropView => ({
    zoom: 1,
    tx: (frame.w - imgW * base) / 2,
    ty: (frame.h - imgH * base) / 2,
  });

  // Reset al abrir una imagen nueva o al medir el contenedor (durante el render, como el ProductDetailSheet).
  const nextSession = image ? `${image.uri}:${frame.w}x${frame.h}` : null;
  if (session !== nextSession) {
    setSession(nextSession);
    setView(centered());
  }

  // Zoom anclado al centro del encuadre, con límites para que la imagen siempre cubra.
  const zoomFrom = useCallback(
    (current: CropView, zoom: number): CropView => {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const prevScale = base * current.zoom;
      const nextScale = base * next;
      const cx = (-current.tx + frame.w / 2) / prevScale;
      const cy = (-current.ty + frame.h / 2) / prevScale;
      return {
        zoom: next,
        tx: Math.min(0, Math.max(frame.w - imgW * nextScale, frame.w / 2 - cx * nextScale)),
        ty: Math.min(0, Math.max(frame.h - imgH * nextScale, frame.h / 2 - cy * nextScale)),
      };
    },
    [base, frame.w, frame.h, imgW, imgH],
  );
  const panFrom = useCallback(
    (current: CropView, dx: number, dy: number): CropView => ({
      zoom: current.zoom,
      tx: Math.min(0, Math.max(frame.w - imgW * base * current.zoom, current.tx + dx)),
      ty: Math.min(0, Math.max(frame.h - imgH * base * current.zoom, current.ty + dy)),
    }),
    [base, frame.w, frame.h, imgW, imgH],
  );

  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Arrastre y pellizco: un dedo (o el mouse) mueve; dos dedos escalan.
  // Se crea fuera del render: los handlers leen refs y solo corren en eventos.
  const [panHandlers, setPanHandlers] = useState<PanResponderCallbacks>(EMPTY_HANDLERS);
  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        start.current = { ...viewRef.current, dist: touchDistance(e) };
      },
      onPanResponderMove: (e, g) => {
        const dist = touchDistance(e);
        if (dist > 0 && start.current.dist > 0) {
          setView(zoomFrom(start.current, start.current.zoom * (dist / start.current.dist)));
        } else {
          setView(panFrom(start.current, g.dx, g.dy));
        }
      },
      onPanResponderRelease: () => {
        setView((v) => panFrom(v, 0, 0));
      },
    });
    setPanHandlers(responder.panHandlers as PanResponderCallbacks);
  }, [zoomFrom, panFrom]);

  // Web: la rueda del mouse acerca y aleja.
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const el = frameRef.current as unknown as HTMLElement | null;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const current = viewRef.current;
      setView(zoomFrom(current, current.zoom * (e.deltaY > 0 ? 1 / ZOOM_STEP : ZOOM_STEP)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [visible, image?.uri, zoomFrom]);

  async function confirmCrop() {
    if (!image) return;
    setExporting(true);
    let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
    try {
      // Rectángulo en píxeles de la imagen original que ve el encuadre.
      const originX = Math.max(0, Math.round(-view.tx / scale));
      const originY = Math.max(0, Math.round(-view.ty / scale));
      const width = Math.min(imgW - originX, Math.round(frame.w / scale));
      const height = Math.min(imgH - originY, Math.round(frame.h / scale));

      context = ImageManipulator.manipulate(image.uri);
      context.crop({ originX, originY, width, height });
      // Solo achica al tamaño del lugar; nunca agranda.
      if (width > spec.width) context.resize({ width: spec.width, height: spec.height });
      const rendered = await context.renderAsync();
      try {
        // El logo va en PNG para preservar transparencia; el resto en JPEG.
        const format = themeExportFormat(place);
        const saved =
          format === 'png'
            ? await rendered.saveAsync({ format: SaveFormat.PNG })
            : await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
        onDone({
          uri: saved.uri,
          fileName: `${place}.${format === 'png' ? 'png' : 'jpg'}`,
          mimeType: `image/${format}`,
          width: saved.width,
          height: saved.height,
        });
      } finally {
        rendered.release();
      }
    } catch {
      onError('No se pudo recortar la imagen. Probá otra vez.');
    } finally {
      context?.release();
      setExporting(false);
    }
  }

  const ratioText = `${spec.width}×${spec.height}`;
  const closeRing = useFocusRing();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text accessibilityRole="header" style={styles.title}>
              Encuadrar {spec.label.toLowerCase()}
            </Text>
            <Text style={styles.subtitle}>
              {spec.label} · proporción {spec.ratioLabel} · se guarda en {ratioText}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancelar recorte"
            onPress={onCancel}
            hitSlop={(Layout.minTouchTarget - 40) / 2}
            {...closeRing.focusProps}
            style={({ pressed }) => [styles.close, pressed && styles.closePressed, closeRing.ringStyle]}
          >
            <Ionicons name="close" size={22} color={Colors.ink} />
          </Pressable>
        </View>

        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}
          scrollEnabled={false}
        >
          {image ? (
            <View
              ref={frameRef}
              accessibilityLabel={`Área de recorte de ${spec.label}. Arrastrá para mover o usá los botones Mover y Alejar y Acercar.`}
              style={[styles.frame, { width: frame.w, height: frame.h }]}
              {...panHandlers}
            >
              <Image
                source={{ uri: image.uri }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: Math.round(imgW * scale),
                  height: Math.round(imgH * scale),
                  transform: [{ translateX: view.tx }, { translateY: view.ty }],
                }}
                contentFit="fill"
              />
              <View pointerEvents="none" style={[styles.edge, { width: frame.w, height: frame.h }]} />
            </View>
          ) : null}
        </ScrollView>

        {/* Alternativa al gesto: mover el encuadre con botones (teclado y táctil). */}
        <View style={styles.controls}>
          <CropIconButton
            label="Mover a la izquierda"
            icon="chevron-back"
            disabled={exporting}
            onPress={() => setView((v) => panFrom(v, -MOVE_STEP, 0))}
          />
          <CropIconButton
            label="Mover arriba"
            icon="chevron-up"
            disabled={exporting}
            onPress={() => setView((v) => panFrom(v, 0, -MOVE_STEP))}
          />
          <CropIconButton
            label="Mover abajo"
            icon="chevron-down"
            disabled={exporting}
            onPress={() => setView((v) => panFrom(v, 0, MOVE_STEP))}
          />
          <CropIconButton
            label="Mover a la derecha"
            icon="chevron-forward"
            disabled={exporting}
            onPress={() => setView((v) => panFrom(v, MOVE_STEP, 0))}
          />
        </View>

        <View style={styles.controls}>
          <CropIconButton
            label="Alejar"
            icon="remove"
            disabled={exporting || view.zoom <= 1}
            onPress={() => setView(zoomFrom(view, view.zoom / ZOOM_STEP))}
          />
          <Button
            title="Restablecer encuadre"
            variant="secondary"
            size="compact"
            disabled={exporting}
            onPress={() => setView(centered())}
          />
          <CropIconButton
            label="Acercar"
            icon="add"
            disabled={exporting || view.zoom >= MAX_ZOOM}
            onPress={() => setView(zoomFrom(view, view.zoom * ZOOM_STEP))}
          />
        </View>

        <View style={styles.footer}>
          <Button title="Cancelar" variant="secondary" size="compact" onPress={onCancel} disabled={exporting} />
          <Button title="Usar foto" size="compact" loading={exporting} onPress={() => void confirmCrop()} />
        </View>
      </View>
    </Modal>
  );
}

function CropIconButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [styles.zoom, pressed && styles.closePressed, ringStyle]}
    >
      <Ionicons name={icon} size={22} color={Colors.ink} />
    </Pressable>
  );
}

/** Distancia entre los dos toques; 0 si hay un solo dedo (o mouse). */
function touchDistance(e: { nativeEvent: { touches: { pageX: number; pageY: number }[] } }): number {
  const touches = e.nativeEvent.touches;
  if (touches.length < 2) return 0;
  const dx = touches[1].pageX - touches[0].pageX;
  const dy = touches[1].pageY - touches[0].pageY;
  return Math.hypot(dx, dy);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerText: { flex: 1, gap: 2 },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.subtitle },
  subtitle: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  close: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closePressed: { backgroundColor: Colors.subtle },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  frame: {
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  // Línea interior que marca el borde del encuadre por encima de la imagen.
  edge: { position: 'absolute', top: 0, left: 0, borderWidth: 1, borderColor: Colors.border },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingHorizontal: Layout.screenPadding,
    paddingBottom: Spacing.md,
  },
  zoom: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    padding: Layout.screenPadding,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.surface,
  },
});
