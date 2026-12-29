import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoreHeader } from '@/components/store-header';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogTokens, type CatalogColors, type CatalogFonts } from '@/context/CatalogThemeContext';
import { getPublicOrderTracking } from '@/lib/api';
import { offlineText } from '@/lib/board-rules';
import { DELIVERY_MODE_LABELS } from '@/lib/delivery-rules';
import {
  isTrackingFinal,
  trackingAnnouncement,
  trackingErrorKind,
  trackingStatusLabel,
  trackingSteps,
  type TrackingOrder,
  type TrackingStep,
} from '@/lib/tracking-rules';
import { useScreenActive } from '@/lib/use-screen-active';

const TRACKING_POLL_MS = 15000;

type TrackingState =
  | { phase: 'loading' }
  | { phase: 'not_found' }
  | { phase: 'suspended' }
  | { phase: 'error' }
  | { phase: 'ready'; order: TrackingOrder; stale: boolean; lastOkAt: number };

/** Seguimiento público del pedido: sin nombre ni total, sondea cada 15 s mientras está visible y no terminó. */
export default function OrderTrackingScreen() {
  const { tenantSlug, orderId } = useLocalSearchParams<{
    tenantSlug: string;
    storeSlug: string;
    orderId: string;
  }>();
  const { colors, fonts, shapes, theme } = useCatalogTokens();
  const active = useScreenActive();
  const [state, setState] = useState<TrackingState>({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [announcement, setAnnouncement] = useState('');
  const requestSeq = useRef(0);
  const lastAppliedSeq = useRef(0);
  const announcedStatus = useRef<string | null>(null);

  const tracking = state.phase === 'ready' ? state.order : null;
  const final = tracking ? isTrackingFinal(tracking.status) : false;
  // 404 (inexistente, otro comercio o vencido): no se vuelve a sondear.
  const notFound = state.phase === 'not_found';

  useEffect(() => {
    if (!active || final || notFound || !orderId) return;
    let cancelled = false;
    const load = async () => {
      const seq = ++requestSeq.current;
      try {
        const order = await getPublicOrderTracking(orderId, tenantSlug);
        if (cancelled || seq <= lastAppliedSeq.current) return;
        lastAppliedSeq.current = seq;
        setState((prev) =>
          prev.phase === 'ready' && isTrackingFinal(prev.order.status) && !isTrackingFinal(order.status)
            ? prev
            : { phase: 'ready', order, stale: false, lastOkAt: Date.now() },
        );
        setNow(new Date());
      } catch (error) {
        if (cancelled) return;
        const kind = trackingErrorKind(error);
        setNow(new Date());
        setState((prev) => {
          if (kind === 'not_found') return { phase: 'not_found' };
          if (kind === 'suspended') return { phase: 'suspended' };
          if (prev.phase === 'ready') return { ...prev, stale: true };
          return { phase: 'error' };
        });
      }
    };
    void load();
    const timer = setInterval(() => void load(), TRACKING_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, final, notFound, orderId, tenantSlug, attempt]);

  // Anuncia cada cambio de estado con cortesía para lectores de pantalla.
  useEffect(() => {
    if (!tracking) return;
    if (announcedStatus.current === tracking.status) return;
    announcedStatus.current = tracking.status;
    setAnnouncement(trackingAnnouncement(tracking.status, tracking.delivery_mode));
  }, [tracking]);

  const retry = () => {
    setState({ phase: 'loading' });
    setAttempt((value) => value + 1);
  };

  const steps = tracking ? trackingSteps(tracking.status, tracking.delivery_mode) : [];

  let body;
  if (state.phase === 'loading') {
    body = <FeedbackState type="loading" title="Cargando el seguimiento..." message="Un momento." />;
  } else if (state.phase === 'not_found') {
    body = (
      <FeedbackState
        type="error"
        title="No encontramos este pedido"
        message="Revisá el enlace o pedí el número en el local."
      />
    );
  } else if (state.phase === 'suspended') {
    body = (
      <FeedbackState
        type="error"
        title="Estamos en mantenimiento"
        message="Este local no está disponible por el momento. Volvé a intentar más tarde."
      />
    );
  } else if (state.phase === 'error') {
    body = (
      <FeedbackState
        type="error"
        title="No pudimos cargar el seguimiento"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={retry}
      />
    );
  } else {
    const order = state.order;
    const mode = order.delivery_mode;
    body = (
      <View style={styles.ready}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.feedback },
          ]}
        >
          <Text style={[styles.kicker, { color: colors.muted, fontFamily: fonts.medium }]}>Pedido</Text>
          <Text
            accessibilityLabel={`Número de pedido ${order.order_number}`}
            style={[styles.number, { color: colors.cta, fontFamily: fonts.title }]}
          >
            #{order.order_number}
          </Text>
          <Text accessibilityRole="header" style={[styles.status, { color: colors.ink, fontFamily: fonts.subtitle }]}>
            {trackingStatusLabel(order.status, mode)}
          </Text>
          {steps.length > 0 ? <TrackingStepper steps={steps} colors={colors} fonts={fonts} /> : null}
          {order.status === 'cancelada' ? (
            <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
              Este pedido fue cancelado. Consultá en el local si tenés dudas.
            </Text>
          ) : null}
          <View style={[styles.details, { borderTopColor: colors.border }]}>
            {mode ? (
              <Text style={[styles.detail, { color: colors.ink, fontFamily: fonts.medium }]}>
                {`Modalidad: ${DELIVERY_MODE_LABELS[mode]}`}
              </Text>
            ) : null}
            {mode === 'en_el_local' && order.table_number ? (
              <Text style={[styles.detail, { color: colors.muted, fontFamily: fonts.body }]}>
                {`Mesa: ${order.table_number}`}
              </Text>
            ) : null}
            <Text style={[styles.detail, { color: colors.muted, fontFamily: fonts.body }]}>
              {`Local: ${order.store.name}`}
            </Text>
          </View>
          {state.stale ? (
            <View accessibilityRole="alert" style={[styles.stale, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="cloud-offline-outline" size={18} color={colors.ink} />
              <Text style={[styles.staleText, { color: colors.ink, fontFamily: fonts.medium }]}>
                {offlineText(state.lastOkAt, now)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <StoreHeader
          title="Seguí tu pedido"
          tenant={tracking?.tenant.name}
          store={tracking?.store.name}
          logo={theme.images.logo}
        />
        <ScrollView contentContainerStyle={styles.content}>
          {body}
          <Text accessibilityLiveRegion="polite" style={styles.srOnly}>
            {announcement}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function TrackingStepper({ steps, colors, fonts }: { steps: TrackingStep[]; colors: CatalogColors; fonts: CatalogFonts }) {
  const summary = steps
    .map((step) => `${step.label} ${step.state === 'done' ? 'completado' : step.state === 'current' ? 'en curso' : 'pendiente'}`)
    .join(', ');
  return (
    <View accessible accessibilityRole="summary" accessibilityLabel={`Progreso del pedido: ${summary}`}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.stepper}
      >
        {steps.map((step, index) => {
          const done = step.state === 'done';
          const current = step.state === 'current';
          const pending = step.state === 'pending';
          return (
            <View key={step.key} style={styles.step}>
              <View style={styles.track}>
                {index > 0 ? (
                  <View
                    style={[
                      styles.connector,
                      styles.connectorLeft,
                      { backgroundColor: pending ? colors.border : colors.success },
                    ]}
                  />
                ) : null}
                {index < steps.length - 1 ? (
                  <View
                    style={[
                      styles.connector,
                      styles.connectorRight,
                      { backgroundColor: done ? colors.success : colors.border },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: pending ? colors.surface : current ? colors.accent : colors.success,
                      borderColor: pending ? colors.border : current ? colors.accent : colors.success,
                    },
                  ]}
                >
                  {done ? <Ionicons name="checkmark" size={15} color={colors.surface} /> : null}
                  {current ? <View style={[styles.dotCurrent, { backgroundColor: colors.surface }]} /> : null}
                </View>
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  {
                    color: pending ? colors.muted : colors.ink,
                    fontFamily: current ? fonts.bold : fonts.medium,
                  },
                ]}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  content: { flexGrow: 1, gap: Spacing.lg, padding: Layout.screenPadding, paddingTop: Spacing.xl, paddingBottom: Spacing.xxl },
  ready: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  card: {
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.xl,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  kicker: { fontSize: Typography.caption, textTransform: 'uppercase', letterSpacing: 0.6 },
  number: { fontSize: Typography.display, fontVariant: ['tabular-nums'] },
  status: { fontSize: Typography.heading, textAlign: 'center' },
  message: { fontSize: Typography.body, textAlign: 'center', lineHeight: 21 },
  details: {
    width: '100%',
    alignItems: 'center',
    gap: 4,
    marginTop: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
  },
  detail: { fontSize: Typography.body, textAlign: 'center' },
  stale: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
  },
  staleText: { fontSize: Typography.caption },
  stepper: { flexDirection: 'row', alignSelf: 'stretch', marginTop: Spacing.md },
  step: { flex: 1, alignItems: 'center', gap: Spacing.xs, minWidth: 0 },
  track: { width: '100%', height: 30, alignItems: 'center', justifyContent: 'center' },
  connector: { position: 'absolute', top: 14, height: 2, width: '50%' },
  connectorLeft: { left: 0 },
  connectorRight: { right: 0 },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotCurrent: { width: 10, height: 10, borderRadius: 5 },
  stepLabel: { fontSize: Typography.caption, lineHeight: 16, textAlign: 'center', paddingHorizontal: 2 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
