/**
 * Reglas puras de maquetación responsiva (sin react-native): `tokens.ts` y `use-wide.ts`
 * reutilizan estas constantes para no duplicar números.
 */

export type Breakpoint = 'compact' | 'medium' | 'expanded' | 'wide';

export const BREAKPOINT_MEDIUM = 600;
export const BREAKPOINT_EXPANDED = 900;
export const BREAKPOINT_WIDE = 1280;

/** Ancho del menú lateral del backoffice en pantalla ancha (`TabBar` vertical). */
export const SIDEBAR_WIDTH = 232;
/** Ancho del panel lateral de un formulario (`Layout.sidePanel`). */
export const SIDE_PANEL_WIDTH = 320;
/** Separación entre la columna principal y el panel lateral (igual a `Spacing.xl`). */
export const SIDE_PANEL_GAP = 24;
/** Ancho de contenido desde el que aparece el panel lateral. */
export const SIDE_PANEL_MIN_CONTENT = 960;
/** Ancho de la columna principal desde el que entran 2 y 3 columnas de campos. */
export const TWO_COLUMNS_MIN = 520;
export const THREE_COLUMNS_MIN = 880;
/** Ancho útil de un formulario de una columna: `Layout.page.form` (760) menos el padding web (2 × 24). */
export const SINGLE_COLUMN_MAX = 760 - 2 * 24;
/**
 * Ancho de la columna principal desde el que una colección entra en filas densas
 * (fila de un producto del combo: unos 680 px más los paddings de la tarjeta y del slot).
 */
export const DENSE_ROW_MIN = 760;

/** Ancho de contenido desde el que una pantalla maestro-detalle muestra las dos columnas. */
export const MASTER_DETAIL_MIN = 720;
/** Ancho de contenido desde el que la columna maestra pasa de 280 a 320. */
export const MASTER_WIDE_MIN = 1000;
/** Ancho del detalle desde el que el precio va en su propia columna. */
export const DETAIL_PRICE_MIN = 560;

export type MasterDetailLayout = {
  /** Maestro y detalle lado a lado; si no, se navega de la lista al detalle. */
  split: boolean;
  masterWidth: number;
  detailWidth: number;
  priceColumn: boolean;
};

/** Columnas de una pantalla maestro-detalle según el ancho medido del contenido. */
export function masterDetailLayout(width: number): MasterDetailLayout {
  if (width < MASTER_DETAIL_MIN) return { split: false, masterWidth: width, detailWidth: width, priceColumn: false };
  const masterWidth = width >= MASTER_WIDE_MIN ? 320 : 280;
  const detailWidth = width - masterWidth - SIDE_PANEL_GAP;
  return { split: true, masterWidth, detailWidth, priceColumn: detailWidth >= DETAIL_PRICE_MIN };
}

/** Columna de opciones mínima junto a la vista previa de Apariencia. */
const PREVIEW_OPTIONS_MIN = 340;

/**
 * Ancho de la vista previa de Apariencia junto a las opciones: lo que dejan 340 px de
 * opciones, entre 280 y 462 (marco ideal de 430 más el padding de la tarjeta).
 */
export function previewPaneWidth(contentWidth: number): number {
  return Math.min(462, Math.max(280, contentWidth - SIDE_PANEL_GAP - PREVIEW_OPTIONS_MIN));
}

/** Ancho de contenido desde el que las reglas de un grupo van al costado y las opciones siguen densas (1104). */
export const OPTION_SIDE_MIN = DENSE_ROW_MIN + SIDE_PANEL_WIDTH + SIDE_PANEL_GAP;

export type SplitLayout = {
  split: boolean;
  /** Ancho de la columna principal: el contenido menos el panel lateral (si lo hay). */
  mainWidth: number;
  denseRows: boolean;
};

/** Panel lateral solo si la columna principal conserva `mainMin`; filas densas desde DENSE_ROW_MIN. */
export function splitLayout(contentWidth: number, { sideWidth, mainMin }: { sideWidth: number; mainMin: number }): SplitLayout {
  const split = contentWidth - sideWidth - SIDE_PANEL_GAP >= mainMin;
  const mainWidth = split ? contentWidth - sideWidth - SIDE_PANEL_GAP : contentWidth;
  return { split, mainWidth, denseRows: mainWidth >= DENSE_ROW_MIN };
}

export type FormLayout = {
  columns: 1 | 2 | 3;
  sidePanel: boolean;
  /** Ancho de la columna principal: sin panel lateral, topado por `SINGLE_COLUMN_MAX`. */
  mainWidth: number;
  /** La columna principal admite filas densas (`DENSE_ROW_MIN`). */
  denseRows: boolean;
};

export function breakpointFor(width: number): Breakpoint {
  if (width < BREAKPOINT_MEDIUM) return 'compact';
  if (width < BREAKPOINT_EXPANDED) return 'medium';
  if (width < BREAKPOINT_WIDE) return 'expanded';
  return 'wide';
}

/**
 * Columnas de campos y panel lateral según el ancho medido del contenido. Las columnas
 * se calculan sobre la columna principal real (sin panel, la de una columna está topada).
 */
export function formLayout(contentWidth: number): FormLayout {
  const sidePanel = contentWidth >= SIDE_PANEL_MIN_CONTENT;
  const mainWidth = sidePanel
    ? contentWidth - SIDE_PANEL_WIDTH - SIDE_PANEL_GAP
    : Math.min(contentWidth, SINGLE_COLUMN_MAX);
  const columns = mainWidth < TWO_COLUMNS_MIN ? 1 : mainWidth < THREE_COLUMNS_MIN ? 2 : 3;
  return { columns, sidePanel, mainWidth, denseRows: mainWidth >= DENSE_ROW_MIN };
}

/** Grupos de `size` elementos; a diferencia de `chunkRows`, la última fila no se completa. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size));
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += step) rows.push(items.slice(i, i + step));
  return rows;
}
