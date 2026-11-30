import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { Layout, Spacing } from './tokens';

/** `safeArea={false}` cuando una barra inferior (TabBar) ya absorbe el inset. */
export function StickyFooter({ children, safeArea = true }: { children: ReactNode; safeArea?: boolean }) {
  const { colors } = useCatalogTokens();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Layout.screenPadding + (safeArea ? bottom : 0), borderTopColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    padding: Layout.screenPadding,
    borderTopWidth: 1,
  },
  content: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center', gap: Spacing.sm },
});
