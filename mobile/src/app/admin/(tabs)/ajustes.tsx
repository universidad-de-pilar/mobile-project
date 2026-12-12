import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { EditorFrame, ScrollPane } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FieldGrid } from '@/components/admin/field-grid';
import { FormSection } from '@/components/admin/form-section';
import { MenuQr } from '@/components/admin/menu-qr';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth, useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { getStore, updateStore, type Store } from '@/lib/admin-api';
import { deviceTimeZone } from '@/lib/metrics-rules';
import { SINGLE_COLUMN_MAX, formLayout } from '@/lib/layout-rules';
import { formatWhatsapp, parseWhatsapp, storeErrorMessage, storeSettingsDirty } from '@/lib/store-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { timeZoneOptions } from '@/lib/timezones';

type Loaded = { key: string; store?: Store };

export default function SettingsTab() {
  const { store: session, me, signOut, refresh, canSwitchTenant, switchTenant } = useSession();
  const canEdit = Boolean(me?.permissions.includes('stores:update'));
  const wide = useWide();
  const { width, onLayout } = useMeasuredWidth(Layout.page.form);
  const { columns } = formLayout(width);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [timezone, setTimezone] = useState('');
  const [url, setUrl] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [whatsappError, setWhatsappError] = useState<string | null>(null);
  const [timezoneError, setTimezoneError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;
  const storeId = session?.store_id;
  const key = `${storeId}:${attempt}`;

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    getStore(storeId)
      .then((s) => {
        if (!active) return;
        setName(s.name);
        setWhatsapp(formatWhatsapp(s.whatsapp_number));
        setTimezone(s.timezone ?? '');
        setUrl(s.self_order_url);
        setLoaded({ key, store: s });
      })
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [storeId, key]);

  async function save() {
    if (!session) return;
    const trimmed = name.trim();
    const parsed = parseWhatsapp(whatsapp);
    setNameError(!trimmed ? 'Ingresá el nombre del local.' : trimmed.length > 150 ? 'El nombre admite hasta 150 caracteres.' : null);
    setWhatsappError(parsed.error ?? null);
    setTimezoneError(!timezone ? 'Elegí la zona horaria del local.' : null);
    setFormError(null);
    setSaved(false);
    if (!trimmed || trimmed.length > 150 || parsed.error || !timezone) return;
    if (!lock.acquire()) return;
    setSending(true);
    try {
      const updated = await updateStore(session.store_id, { name: trimmed, whatsapp_number: parsed.value, timezone });
      setName(updated.name);
      setWhatsapp(formatWhatsapp(updated.whatsapp_number));
      setTimezone(updated.timezone);
      // Nueva base para los cambios sin guardar; la URL y el resto de la pantalla no la usan.
      setLoaded((l) => l && { ...l, store: updated });
      setSaved(true);
      await refresh();
    } catch (e) {
      setFormError(storeErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  const ready = loaded?.key === key ? loaded : null;
  let body;
  if (!ready) {
    body = <AdminState type="loading" title="Cargando ajustes..." message="Un momento." />;
  } else if (!ready.store) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar los ajustes"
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
          title="Datos del local"
          description={canEdit ? 'Nombre visible en el menú y número que recibe los pedidos.' : 'Tu usuario puede ver estos datos pero no editarlos.'}
        >
          <FieldGrid columns={columns}>
            <TextField label="Nombre del local" value={name} onChangeText={setName} editable={canEdit && !sending} error={nameError ?? undefined} maxLength={150} />
            <View style={styles.field}>
              <TextField
                label="WhatsApp del local"
                value={whatsapp}
                onChangeText={setWhatsapp}
                editable={canEdit && !sending}
                error={whatsappError ?? undefined}
                keyboardType="phone-pad"
                placeholder="+54 9 11 5555-0142"
              />
              <Text style={styles.helper}>Si lo dejás vacío, las órdenes se registran igual y las ves en Órdenes.</Text>
            </View>
          </FieldGrid>
        </FormSection>
        <FormSection
          wide={false}
          title="Zona horaria"
          description="Con ella se evalúa el horario de disponibilidad del menú."
        >
          <View style={styles.field}>
            <SearchSelect
              label="Zona horaria del local"
              value={timezone || null}
              options={timeZoneOptions(deviceTimeZone(), timezone)}
              onChange={(id) => {
                setTimezone(id ?? '');
                setTimezoneError(null);
              }}
              placeholder="Elegir zona"
              disabled={!canEdit || sending}
              error={timezoneError ?? undefined}
            />
            {timezone ? <Text style={styles.helper}>{timezone}</Text> : null}
            <Button
              title="Usar zona del dispositivo"
              variant="secondary"
              size="compact"
              onPress={() => {
                setTimezone(deviceTimeZone());
                setTimezoneError(null);
              }}
              disabled={!canEdit || sending}
              style={styles.deviceButton}
            />
          </View>
        </FormSection>
        <FormSection wide={false} title="Menú digital" description="Dirección de autopedido del local. Es la que va dentro del QR.">
          <View style={styles.field}>
            <Text style={styles.label}>URL de autopedido</Text>
            <Text selectable style={styles.url}>{url}</Text>
          </View>
          <MenuQr url={url} />
        </FormSection>
      </>
    );
  }

  // En pantalla ancha la sesión se cierra desde el menú lateral.
  const sessionSection = wide ? null : (
    <FormSection wide={false} title="Sesión" description={me?.user.email}>
      {canSwitchTenant ? (
        <Button title="Cambiar de comercio" variant="secondary" size="compact" onPress={() => void switchTenant()} style={styles.logout} />
      ) : null}
      <Button title="Cerrar sesión" variant="secondary" size="compact" onPress={() => void signOut()} style={styles.logout} />
    </FormSection>
  );

  // Cargando o con error: solo el estado (y la sesión, para poder salir igual).
  if (!ready?.store) {
    return (
      <View style={styles.screen}>
        <TopBar title="Ajustes" store={session?.name} />
        <ScrollView contentContainerStyle={pageContent('narrow')} keyboardShouldPersistTaps="handled">
          {body}
          {sessionSection}
        </ScrollView>
      </View>
    );
  }

  const header = canEdit ? (
    <EditorHeader
      dirty={storeSettingsDirty({ name, whatsapp, timezone }, ready.store)}
      error={formError}
      success={saved ? 'Cambios guardados.' : null}
    >
      <Button title="Guardar cambios" size="compact" onPress={() => void save()} loading={sending} />
    </EditorHeader>
  ) : (
    <EditorHeader />
  );

  return (
    <EditorFrame title="Ajustes" store={session?.name} maxWidth={Layout.page.form} header={header} onLayout={onLayout}>
      <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
        {body}
        {sessionSection}
      </ScrollPane>
    </EditorFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  logout: { alignSelf: 'flex-start' },
  field: { gap: 6 },
  label: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  helper: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  deviceButton: { alignSelf: 'flex-start' },
  url: {
    color: Colors.ink,
    fontFamily: Fonts.medium,
    fontSize: Typography.body,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
  },
});
