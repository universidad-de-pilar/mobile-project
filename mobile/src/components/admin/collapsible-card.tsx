import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CollapsibleHeader } from '@/components/admin/collapsible-header';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type CollapsibleCardProps = {
  title: string;
  /** Resumen a la derecha del título, en una línea. */
  summary?: string;
  /** `below`: el resumen va bajo el título (encabezados angostos con acciones). Por defecto, en la misma línea. */
  summaryPlacement?: 'inline' | 'below';
  open: boolean;
  /** Abierta a la fuerza (p. ej. con un error adentro): se muestra abierta aunque `open` sea falso. */
  forced?: boolean;
  onToggle: () => void;
  /** Acciones a la derecha del encabezado (p. ej. `ReorderActions`). */
  headerActions?: ReactNode;
  /** Etiqueta breve junto a las acciones (p. ej. "Inactiva"). */
  badge?: string;
  /** Líneas del título; con resumen, el título se corta para dejarle lugar. */
  titleLines?: number;
  children: ReactNode;
  accessibilityLabel?: string;
};

/** Tarjeta plegable de un editor: encabezado con flecha, título y resumen; el cuerpo solo abierta. */
export function CollapsibleCard({
  title,
  summary,
  summaryPlacement = 'inline',
  open,
  forced = false,
  onToggle,
  headerActions,
  badge,
  titleLines,
  children,
  accessibilityLabel,
}: CollapsibleCardProps) {
  const expanded = open || forced;
  const aside = badge || headerActions;
  return (
    <View style={styles.card}>
      <View style={[styles.header, aside ? styles.headerWithActions : null]}>
        <CollapsibleHeader
          variant="card"
          expanded={expanded}
          onToggle={onToggle}
          title={title}
          titleLines={titleLines}
          detail={summary}
          detailBelow={summaryPlacement === 'below'}
          accessibilityLabel={accessibilityLabel ?? (summary ? `${title}: ${summary}` : title)}
        />
        {aside ? (
          <View style={styles.aside}>
            {badge ? <Text style={styles.badge}>{badge}</Text> : null}
            {headerActions}
          </View>
        ) : null}
      </View>
      {expanded ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerWithActions: { justifyContent: 'space-between', gap: Spacing.md },
  aside: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  badge: {
    color: Colors.muted,
    fontFamily: Fonts.bold,
    fontSize: Typography.micro,
    backgroundColor: Colors.subtle,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
