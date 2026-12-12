import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { EditorFrame, ScrollPane } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FormSection, SwitchRow } from '@/components/admin/form-section';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { Colors, Fonts, Layout, Typography } from '@/components/ui/mostrador/tokens';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import {
  getPaymentMethods,
  putMercadoPagoCredentials,
  updatePaymentMethods,
  type PaymentMethodsConfig,
} from '@/lib/admin-api';
import { SINGLE_COLUMN_MAX } from '@/lib/layout-rules';
import { mercadopagoConnectionMessage, paymentErrorMessage, paymentMethodsDirty } from '@/lib/payment-rules';

type Loaded = { key: string; config?: PaymentMethodsConfig };

const PRODUCTION_HINT = 'Usá las credenciales de producción de tu app de Mercado Pago.';
const TOKEN_TOO_SHORT = 'Ingresá el Access Token de tu cuenta de Mercado Pago.';

export default function PaymentMethodsTab() {
  const { store, me } = useSession();
  const canManage = Boolean(me?.permissions.includes('payments:manage'));
  const { width, onLayout } = useMeasuredWidth(Layout.page.form);
  const [attempt, setAttempt] = useState(0);
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [cash, setCash] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mpBusy, setMpBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [mpMessage, setMpMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [accessToken, setAccessToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [webhookCopied, setWebhookCopied] = useState(false);
  const key = `${store?.store_id}:${attempt}:${focused}`;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    getPaymentMethods()
      .then((config) => {
        if (!active) return;
        setCash(config.cash.active);
        setLoaded({ key, config });
      })
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [key, focused]);

  const ready = loaded?.key === key ? loaded : null;
  const config = ready?.config;
  const connection = config?.mercadopago.connection;
  const account = config?.mercadopago.account;
  const dirty = paymentMethodsDirty(cash, config);
  const showForm = formOpen || connection === 'none';

  function applyConfig(updated: PaymentMethodsConfig) {
    setCash(updated.cash.active);
    setLoaded({ key, config: updated });
  }

  function clearFeedback() {
    setSaved(false);
    setMessage(null);
    setMpMessage(null);
  }

  function openCredentials() {
    clearFeedback();
    setAccessToken('');
    setWebhookSecret('');
    setShowToken(false);
    setFormOpen(true);
  }

  function closeCredentials() {
    setAccessToken('');
    setWebhookSecret('');
    setShowToken(false);
    setFormOpen(false);
  }

  async function copyWebhookUrl(url: string) {
    try {
      await Clipboard.setStringAsync(url);
      setWebhookCopied(true);
    } catch {
      setWebhookCopied(false);
    }
  }

  async function save() {
    if (!config || !dirty || saving || mpBusy) return;
    setSaving(true);
    setSaved(false);
    setMessage(null);
    setMpMessage(null);
    try {
      applyConfig(await updatePaymentMethods({ cash }));
      setSaved(true);
    } catch (e) {
      setMessage(paymentErrorMessage(e, 'No se pudieron guardar los medios de pago.'));
      // El servidor no aplicó el cambio: la vista vuelve a lo guardado.
      setCash(config.cash.active);
    } finally {
      setSaving(false);
    }
  }

  /** Desactivar borra la conexión y las credenciales (D11); el efectivo viaja con el valor elegido. */
  async function disableMercadoPago() {
    if (!config || saving || mpBusy) return;
    setMpBusy(true);
    clearFeedback();
    try {
      // El efectivo viaja con el valor ya guardado: no se persiste un cambio sin guardar.
      const updated = await updatePaymentMethods({ cash: config.cash.active, mercadopago: false });
      setLoaded({ key, config: updated });
      closeCredentials();
    } catch (e) {
      setMpMessage(paymentErrorMessage(e, 'No pudimos desactivar Mercado Pago.'));
    } finally {
      setMpBusy(false);
    }
  }

  /** Guarda o reemplaza las credenciales propias; el backend valida el token contra Mercado Pago. */
  async function saveCredentials() {
    if (saving || mpBusy) return;
    const token = accessToken.trim();
    if (token.length < 20) {
      setMpMessage(TOKEN_TOO_SHORT);
      return;
    }
    setMpBusy(true);
    setSaved(false);
    setMessage(null);
    setMpMessage(null);
    try {
      const secret = webhookSecret.trim();
      const updated = await putMercadoPagoCredentials({
        access_token: token,
        ...(secret ? { webhook_secret: secret } : {}),
      });
      setLoaded({ key, config: updated });
      closeCredentials();
    } catch (e) {
      setMpMessage(paymentErrorMessage(e, 'No pudimos guardar las credenciales de Mercado Pago.'));
    } finally {
      setMpBusy(false);
    }
  }

  let body;
  if (!canManage) {
    body = <AdminState type="error" title="Sin permiso" message="Tu usuario no puede configurar los medios de pago." />;
  } else if (!ready) {
    body = <AdminState type="loading" title="Cargando medios de pago..." message="Un momento." />;
  } else if (!config) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar los medios de pago"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else {
    body = (
      <>
        <FormSection
          wide={false}
          title="Efectivo"
          description="Se cobra en el local y el empleado lo confirma desde Órdenes. Tiene que quedar al menos un medio de pago activo."
        >
          <SwitchRow label="Aceptar efectivo" hint="Los clientes pueden elegir efectivo al confirmar el pedido.">
            <Toggle
              label="Aceptar efectivo"
              value={cash}
              onValueChange={(value) => {
                setCash(value);
                setSaved(false);
                setMessage(null);
                setMpMessage(null);
              }}
              disabled={saving || mpBusy}
            />
          </SwitchRow>
        </FormSection>

        <FormSection
          wide={false}
          title="Mercado Pago"
          description="Cobros online y con el QR del local, desde la cuenta del comercio."
        >
          <SwitchRow label="Aceptar Mercado Pago" hint="Activalo cargando las credenciales de tu cuenta.">
            <Toggle
              label="Aceptar Mercado Pago"
              value={config.mercadopago.active}
              onValueChange={(value) => {
                if (!value) void disableMercadoPago();
              }}
              disabled={saving || mpBusy || connection !== 'connected'}
            />
          </SwitchRow>
          <Text style={[styles.hint, connection === 'disconnected' && styles.warning]}>
            {mercadopagoConnectionMessage(config.mercadopago.connection)}
          </Text>

          {connection === 'connected' && account ? (
            <Text style={styles.account}>
              {account.nickname ? `Cuenta conectada: ${account.nickname}` : 'Cuenta conectada'}
            </Text>
          ) : null}

          {connection === 'connected' ? (
            <View style={styles.webhook}>
              <Text style={styles.label}>URL del webhook</Text>
              <Text selectable style={styles.webhookUrl}>
                {config.mercadopago.webhook_url}
              </Text>
              <View style={styles.actions}>
                <Button
                  title={webhookCopied ? 'URL copiada' : 'Copiar URL'}
                  variant="secondary"
                  size="compact"
                  onPress={() => void copyWebhookUrl(config.mercadopago.webhook_url)}
                />
              </View>
              <Text style={styles.hint}>
                Pegala en el panel de tu app de Mercado Pago (evento Order (Mercado Pago)) y cargá el secreto acá abajo.
              </Text>
            </View>
          ) : null}

          {connection === 'connected' && !config.mercadopago.webhook_secret_loaded ? (
            <Text accessibilityRole="alert" style={styles.warning}>
              Cargá el secreto del webhook para volver a ofrecer Mercado Pago.
            </Text>
          ) : null}

          {connection === 'connected' && !showForm ? (
            <View style={styles.actions}>
              <Button title="Recargar credenciales" size="compact" disabled={mpBusy} onPress={openCredentials} />
            </View>
          ) : null}

          {connection === 'disconnected' && !showForm ? (
            <View style={styles.actions}>
              <Button title="Recargar credenciales" size="compact" loading={mpBusy} onPress={openCredentials} />
              <Button title="Desactivar" variant="secondary" size="compact" disabled={mpBusy} onPress={() => void disableMercadoPago()} />
            </View>
          ) : null}

          {showForm ? (
            <View style={styles.form}>
              <TextField
                label="Access Token"
                value={accessToken}
                onChangeText={setAccessToken}
                secureTextEntry={!showToken}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="APP_USR-..."
                editable={!mpBusy}
              />
              <Button
                title={showToken ? 'Ocultar token' : 'Mostrar token'}
                variant="ghost"
                size="compact"
                onPress={() => setShowToken((value) => !value)}
              />
              <TextField
                label="Webhook secret"
                value={webhookSecret}
                onChangeText={setWebhookSecret}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!mpBusy}
              />
              <Text style={styles.hint}>{PRODUCTION_HINT}</Text>
              <View style={styles.actions}>
                <Button title="Guardar credenciales" size="compact" loading={mpBusy} onPress={() => void saveCredentials()} />
                {connection !== 'none' ? (
                  <Button title="Cancelar" variant="secondary" size="compact" disabled={mpBusy} onPress={closeCredentials} />
                ) : null}
                {connection === 'disconnected' ? (
                  <Button title="Desactivar" variant="secondary" size="compact" disabled={mpBusy} onPress={() => void disableMercadoPago()} />
                ) : null}
              </View>
            </View>
          ) : null}

          {mpMessage ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {mpMessage}
            </Text>
          ) : null}
        </FormSection>
      </>
    );
  }

  // Sin configuración (sin permiso, cargando o error) no hay formulario: solo el estado.
  if (!config || !canManage) {
    return (
      <View style={styles.screen}>
        <TopBar title="Medios de pago" store={store?.name} />
        <ScrollView contentContainerStyle={pageContent('narrow')}>{body}</ScrollView>
      </View>
    );
  }

  const header = (
    <EditorHeader
      summary={
        connection === 'disconnected'
          ? 'Mercado Pago desconectado'
          : config.cash.active
            ? 'Efectivo activo'
            : 'Efectivo desactivado'
      }
      dirty={dirty}
      error={message}
      success={!message && saved ? 'Cambios guardados.' : null}
    >
      <Button
        title="Guardar cambios"
        size="compact"
        disabled={!dirty || mpBusy}
        loading={saving}
        onPress={() => void save()}
      />
    </EditorHeader>
  );

  return (
    <EditorFrame title="Medios de pago" store={store?.name} maxWidth={Layout.page.form} header={header} onLayout={onLayout}>
      <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
        {body}
      </ScrollPane>
    </EditorFrame>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  warning: { color: Colors.danger },
  account: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  webhook: { gap: 4 },
  label: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.small },
  webhookUrl: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small, flexWrap: 'wrap' },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  form: { gap: 8 },
});
