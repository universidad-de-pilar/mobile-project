import { Platform } from 'react-native';

import { SIDE_PANEL_WIDTH } from '@/lib/layout-rules';

export const Colors = {
  ink: '#1C1917',
  primary: '#EA580C',
  primarySoft: '#FFEDD5',
  bg: '#FAF7F2',
  surface: '#FFFFFF',
  muted: '#6B6560',
  border: '#E7E5E4',
  // Fondo neutro del backoffice: encabezados de tabla, hover y menú activo.
  subtle: '#F5F5F4',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  successText: '#15803D',
  whatsapp: '#25D366',
  warningSoft: '#FEF3C7',
  warningText: '#92400E',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dangerText: '#B91C1C',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  section: 24,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 18,
  pill: 999,
} as const;

export const Typography = {
  micro: 11,
  small: 12,
  caption: 13,
  body: 14,
  bodyLarge: 15,
  regular: 16,
  large: 18,
  subtitle: 20,
  heading: 22,
  title: 28,
  display: 48,
} as const;

// Values match the font names registered with useFonts in the root layout.
export const Fonts = {
  title: 'PlusJakartaSans_800ExtraBold',
  subtitle: 'PlusJakartaSans_700Bold',
  body: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  bold: 'DMSans_700Bold',
} as const;

export const Layout = {
  contentMaxWidth: 760,
  minTouchTarget: 44,
  screenPadding: Platform.select({ web: 24, default: 16 }) ?? 16,
  // Ancho máximo de página según su contenido; ver pageContent en use-wide.ts.
  page: { narrow: 560, form: 760, formTwoPane: 1200, list: 1600 },
  sidePanel: SIDE_PANEL_WIDTH,
} as const;
