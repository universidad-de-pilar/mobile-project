// Estado de carga de una fuente del tema (serif/rounded): lógica pura, sin expo-font.

/**
 * loading  : todavía no hay fuente ni plazo vencido.
 * ready    : la fuente del tema está cargada.
 * fallback : venció el plazo o falló la carga; se usa la fuente classic.
 */
export type FontStatus = 'loading' | 'ready' | 'fallback';

export const FONT_LOAD_TIMEOUT_MS = 3500;

/**
 * Lanza la carga y avisa cada cambio de estado. Si el plazo vence primero pasa a
 * `fallback`; si la fuente llega tarde, vuelve a `ready` (se cambia sin bloquear).
 * Una carga fallida queda en `fallback`. Devuelve la función que cancela todo.
 */
export function startFontLoad(
  load: () => Promise<void>,
  onStatus: (status: FontStatus) => void,
  timeoutMs: number = FONT_LOAD_TIMEOUT_MS,
): () => void {
  let cancelled = false;
  let settled = false;
  const emit = (status: FontStatus) => {
    if (!cancelled) onStatus(status);
  };

  const timer = setTimeout(() => {
    if (!settled) emit('fallback');
  }, timeoutMs);

  load().then(
    () => {
      settled = true;
      clearTimeout(timer);
      emit('ready');
    },
    () => {
      settled = true;
      clearTimeout(timer);
      emit('fallback');
    },
  );

  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/** Las fuentes que hay que descargar; classic y sans ya cargan con la app. */
export const isLazyFont = (font: string): boolean => font === 'serif' || font === 'rounded';

/** El gate del catálogo solo espera mientras la fuente siga cargando. */
export const fontGateOpen = (status: FontStatus): boolean => status !== 'loading';
