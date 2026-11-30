import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { shouldAnimateSpinner } from '@/lib/spinner-rules';
import { useReduceMotion } from '@/lib/use-reduce-motion';

import { Button } from './button';
import { Radius, Spacing, Typography } from './tokens';

type FeedbackStateProps = {
  type: 'loading' | 'empty' | 'error';
  title?: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
};

const DEFAULT_CONTENT = {
  loading: {
    title: 'Cargando...',
    message: 'Esperá un momento.',
  },
  empty: {
    title: 'No hay contenido',
    message: 'Todavía no hay elementos para mostrar.',
  },
  error: {
    title: 'Ocurrió un error',
    message: 'No se pudo completar la operación.',
  },
};

function Skeleton() {
  const { colors } = useCatalogTokens();
  const [opacity] = useState(() => new Animated.Value(0.5));
  // Con "reducir movimiento" (o sin resolver todavía) las filas quedan quietas.
  const animate = shouldAnimateSpinner(useReduceMotion());

  useEffect(() => {
    if (!animate) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, opacity]);

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.skeleton}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[styles.skeletonRow, { opacity, backgroundColor: colors.border }]} />
      ))}
    </View>
  );
}

export function FeedbackState({
  type,
  title,
  message,
  actionLabel,
  onAction,
}: FeedbackStateProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const content = DEFAULT_CONTENT[type];
  const resolvedTitle = title ?? content.title;
  const resolvedMessage = message ?? content.message;

  if (type === 'loading') {
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`${resolvedTitle} ${resolvedMessage}`}
        style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.feedback }]}
      >
        <Skeleton />
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.bold }]}>{resolvedTitle}</Text>
        <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{resolvedMessage}</Text>
      </View>
    );
  }

  const isError = type === 'error';

  return (
    <View
      accessibilityRole="summary"
      style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.feedback }]}
    >
      <View style={[styles.indicator, { backgroundColor: colors.accentSoft }, isError && { backgroundColor: colors.dangerSoft }]}>
        <Ionicons
          name={isError ? 'alert-circle-outline' : 'file-tray-outline'}
          size={24}
          color={isError ? colors.danger : colors.accent}
        />
      </View>

      <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.bold }]}>{resolvedTitle}</Text>
      <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{resolvedMessage}</Text>

      {actionLabel && onAction ? (
        <Button size="sm" title={actionLabel} onPress={onAction} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.xxl,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  skeleton: {
    width: '100%',
    gap: Spacing.sm,
  },
  skeletonRow: {
    height: 64,
    borderRadius: Radius.lg,
  },
  indicator: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: Typography.regular,
    textAlign: 'center',
  },
  message: {
    fontSize: Typography.body,
    lineHeight: 21,
    textAlign: 'center',
  },
});
