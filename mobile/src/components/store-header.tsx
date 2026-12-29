import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { COVER_TEXT, LOGO_DP } from '@/lib/theme';

import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type StoreHeaderProps = {
  title: string;
  store?: string;
  tenant?: string;
  logo?: string | null;
  /**
   * Aplica alineación y tamaño de logo del tema (encabezado del catálogo).
   * Sin el flag (carrito, confirmación, final) queda como siempre: izquierda y logo chico.
   */
  themed?: boolean;
  /** Portada integrada: texto claro y sin fondo propio, sobre el velo oscuro del banner. */
  overlay?: boolean;
};

/** Encabezado del catálogo; con logo del tema reemplaza la marca genérica. */
export function StoreHeader({ title, store, tenant, logo, themed = false, overlay = false }: StoreHeaderProps) {
  const { colors, fonts, shapes, theme } = useCatalogTokens();
  const centered = themed && theme.headerAlign === 'center';
  const logoSize = LOGO_DP[themed ? theme.logoSize : 'small'];
  const subtitle = [tenant, store].filter(Boolean).join(' · ');
  const titleColor = overlay ? COVER_TEXT : colors.ink;
  const subtitleColor = overlay ? COVER_TEXT : colors.muted;

  const mark = (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.icon,
        { width: logoSize, height: logoSize, borderRadius: shapes.headerLogo, backgroundColor: colors.accent },
      ]}
    >
      {logo ? (
        <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
      ) : (
        <Ionicons name="storefront" size={logoSize > 40 ? 30 : 20} color={colors.surface} />
      )}
    </View>
  );

  return (
    <View
      style={[
        styles.header,
        centered ? styles.headerCenter : styles.headerLeft,
        overlay
          ? styles.headerOverlay
          : { backgroundColor: colors.surface, borderBottomColor: colors.border },
      ]}
    >
      {centered ? mark : null}
      <View style={[styles.text, centered && styles.textCenter]}>
        <Text
          accessibilityRole="header"
          numberOfLines={3}
          style={[styles.title, centered && styles.centerText, { color: titleColor, fontFamily: fonts.title }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            style={[styles.subtitle, centered && styles.centerText, { color: subtitleColor, fontFamily: fonts.body }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {centered ? null : mark}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: Layout.screenPadding,
    borderBottomWidth: 1,
  },
  headerOverlay: {
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.lg,
  },
  // Como siempre: fila con el texto a la izquierda y el logo a la derecha.
  headerLeft: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  // Columna: logo centrado arriba, título y subtítulo centrados.
  headerCenter: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: Spacing.md,
  },
  text: { flex: 1, gap: 2, minWidth: 0 },
  // En columna el texto toma su alto natural (flex:1 de `text` lo colapsaría a 0).
  textCenter: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignSelf: 'stretch', alignItems: 'center' },
  centerText: { textAlign: 'center' },
  title: { fontSize: Typography.heading },
  subtitle: { fontSize: Typography.caption },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: { width: '100%', height: '100%' },
});
