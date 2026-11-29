import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { ApiError, type TenantMembership } from '@/lib/api';
import { roleLabel } from '@/lib/platform-rules';
import { adminHref } from '@/lib/tenant';
import { activeMemberships, isActiveMembership } from '@/lib/tenant-context';

const pickErrorMessage = (error: unknown) =>
  error instanceof ApiError && error.code === 'TENANT_SUSPENDED'
    ? 'El comercio está suspendido.'
    : error instanceof ApiError && error.status === 0
      ? 'No se pudo conectar con el servidor.'
      : 'No pudimos abrir el comercio. Probá de nuevo.';

/** Selector de comercio: aparece cuando la sesión no tiene uno activo o tiene varios. */
export default function TenantsScreen() {
  const { status, memberships, pickTenant, signOut } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (status === 'loading') return null;
  if (status === 'in') return <Redirect href={adminHref('')} />;
  if (status === 'out') return <Redirect href={adminHref('/login')} />;

  const actives = activeMemberships(memberships);

  async function pick(slug: string) {
    setBusy(slug);
    setError(null);
    try {
      await pickTenant(slug);
    } catch (e) {
      setError(pickErrorMessage(e));
      setBusy(null);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.container}>
        <View style={styles.brandRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.logo}>
            <Ionicons name="storefront" size={18} color={Colors.surface} />
          </View>
          <Text accessibilityRole="header" style={styles.brand}>mostrador</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.intro}>
            <Text style={styles.title}>{actives.length ? 'Elegí un comercio' : 'Sin comercios activos'}</Text>
            <Text style={styles.subtitle}>
              {actives.length
                ? 'Entrá al backoffice del comercio que querés administrar.'
                : 'Tu usuario no tiene ningún comercio activo en este momento.'}
            </Text>
          </View>

          {actives.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="storefront-outline" size={22} color={Colors.muted} />
              <Text style={styles.emptyTitle}>No tenés comercios activos</Text>
              <Text style={styles.emptyText}>
                Pedile a la plataforma que active tu comercio para poder ingresar.
              </Text>
              <Button title="Cerrar sesión" variant="secondary" size="compact" onPress={() => void signOut()} />
            </View>
          ) : (
            <View style={styles.list}>
              {memberships.map((m) => (
                <MembershipRow key={m.tenant_id} membership={m} busy={busy} onPick={pick} />
              ))}
            </View>
          )}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>

        {actives.length ? (
          <Button title="Cerrar sesión" variant="ghost" size="compact" onPress={() => void signOut()} />
        ) : null}
      </View>
    </ScrollView>
  );
}

function MembershipRow({
  membership,
  busy,
  onPick,
}: {
  membership: TenantMembership;
  busy: string | null;
  onPick: (slug: string) => void;
}) {
  const { focusProps, ringStyle } = useFocusRing();
  const active = isActiveMembership(membership);
  const badge = !membership.is_active ? 'Inactivo' : !membership.tenant_active ? 'Suspendido' : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Entrar a ${membership.name}`}
      accessibilityState={{ disabled: !active, busy: busy === membership.slug }}
      disabled={!active || busy !== null}
      onPress={() => onPick(membership.slug)}
      {...focusProps}
      style={({ hovered }) => [styles.row, active && hovered && styles.rowHovered, !active && styles.rowDisabled, ringStyle]}
    >
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[styles.name, !active && styles.mutedText]}>{membership.name}</Text>
        <Text numberOfLines={1} style={styles.role}>{roleLabel(membership.role)}</Text>
      </View>
      {busy === membership.slug ? (
        <ActivityIndicator color={Colors.primary} />
      ) : badge ? (
        <View style={[styles.badge, badge === 'Suspendido' && styles.badgeSuspended]}>
          <Text style={[styles.badgeText, badge === 'Suspendido' && styles.badgeTextSuspended]}>{badge}</Text>
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { flexGrow: 1, justifyContent: 'center', padding: Layout.screenPadding },
  container: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: Spacing.lg },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  logo: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.subtitle, letterSpacing: -0.4 },
  card: {
    gap: Spacing.md,
    padding: Spacing.xl,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  intro: { gap: 2, marginBottom: Spacing.xs },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.large },
  subtitle: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  list: { gap: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  rowHovered: { backgroundColor: Colors.subtle },
  rowDisabled: { backgroundColor: Colors.subtle },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  mutedText: { color: Colors.muted },
  role: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: Colors.border,
  },
  badgeSuspended: { backgroundColor: Colors.dangerSoft },
  badgeText: { color: Colors.muted, fontFamily: Fonts.bold, fontSize: Typography.micro },
  badgeTextSuspended: { color: Colors.danger },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg },
  emptyTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  emptyText: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, textAlign: 'center' },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
});
