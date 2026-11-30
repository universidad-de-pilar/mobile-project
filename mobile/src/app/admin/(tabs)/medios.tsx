import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { Colors, Fonts, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { getPaymentMethods, updatePaymentMethods, type PaymentMethodsConfig } from '@/lib/admin-api';
import { paymentErrorMessage } from '@/lib/payment-rules';

type Loaded = { key: string; config?: PaymentMethodsConfig };

export default function PaymentMethodsTab() {
  const { store, me } = useSession();
  const canManage = Boolean(me?.permissions.includes('payments:manage'));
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
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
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
  const dirty = config ? cash !== config.cash.active : false;

  async function save() {
    if (!config || !dirty || saving) return;
    setSaving(true);
    setSaved(false);
    setMessage(null);
    try {
      const updated = await updatePaymentMethods({ cash });
      setCash(updated.cash.active);
      setLoaded({ key, config: updated });
      setSaved(true);
    } catch (e) {
      setMessage(paymentErrorMessage(e, 'No se pudieron guardar los medios de pago.'));
      // El servidor no aplicó el cambio: la vista vuelve a lo guardado.
      setCash(config.cash.active);
    } finally {
      setSaving(false);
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
              }}
              disabled={saving}
            />
          </SwitchRow>
        </FormSection>

        <FormSection
          wide={false}
          title="Mercado Pago"
          description="Cobros online y con el QR del local, desde la cuenta del comercio."
        >
          <SwitchRow label="Aceptar Mercado Pago" hint="Disponible próximamente.">
            <Toggle label="Aceptar Mercado Pago" value={false} onValueChange={() => {}} disabled />
          </SwitchRow>
          <Text style={styles.hint}>Todavía no se puede conectar la cuenta. Llega en la próxima entrega.</Text>
        </FormSection>
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Medios de pago" store={store?.name} />
      <ScrollView contentContainerStyle={formContent}>
        <PageHeader
          summary={
            !config ? undefined : dirty ? 'Hay cambios sin guardar' : config.cash.active ? 'Efectivo activo' : 'Efectivo desactivado'
          }
        />
        {body}
      </ScrollView>
      {config && canManage ? (
        <SaveBar
          message={message ?? (saved ? 'Cambios guardados.' : null)}
          tone={message ? 'error' : 'success'}
        >
          <Button title="Guardar cambios" size="compact" disabled={!dirty} loading={saving} onPress={() => void save()} />
        </SaveBar>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
});
