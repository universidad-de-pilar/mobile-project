import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { login } from '@/lib/api';
import { loginErrorMessage, validateLogin } from '@/lib/login-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { resolveTenantSlug } from '@/lib/tenant';

export default function LoginScreen() {
  const { status, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  if (status === 'loading') return null;
  if (status === 'in') return <Redirect href="/admin/catalogo" />;

  const host = Platform.OS === 'web' ? window.location.hostname : (resolveTenantSlug() ?? '');

  async function submit() {
    const errors = validateLogin(email, password);
    setFieldErrors(errors);
    setError(null);
    if (errors.email || errors.password || !lock.acquire()) return;
    setSending(true);
    try {
      await signIn(await login(email.trim(), password));
    } catch (e) {
      setError(loginErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.form}>
        <View style={styles.brandRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.logo}>
            <Ionicons name="storefront" size={18} color={Colors.surface} />
          </View>
          <Text accessibilityRole="header" style={styles.brand}>mostrador</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.intro}>
            <Text style={styles.title}>Ingresar</Text>
            <Text style={styles.subtitle}>Ingresá para administrar tu local</Text>
          </View>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={fieldErrors.email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            editable={!sending}
          />
          <TextField
            label="Contraseña"
            value={password}
            onChangeText={setPassword}
            error={fieldErrors.password}
            secureTextEntry
            autoComplete="current-password"
            editable={!sending}
            onSubmitEditing={submit}
          />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button title="Ingresar" size="compact" onPress={submit} loading={sending} fullWidth style={styles.submit} />
        </View>
        {host ? <Text style={styles.host}>{host}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { flexGrow: 1, justifyContent: 'center', padding: Layout.screenPadding },
  form: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: Spacing.lg },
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
  submit: { minHeight: 44, marginTop: Spacing.xs },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  host: { textAlign: 'center', color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
});
