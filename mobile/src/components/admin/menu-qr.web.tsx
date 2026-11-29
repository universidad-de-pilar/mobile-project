import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

// Nivel Q y zona de silencio de 4 módulos: resiste impresiones gastadas y se lee a distancia.
const OPTIONS = { errorCorrectionLevel: 'Q', margin: 4 } as const;
const PNG_SIZE = 2048;

function fileName(url: string, ext: string) {
  let slug = 'menu';
  try {
    slug = new URL(url).pathname.replace(/\//g, '') || slug;
  } catch {}
  return `qr-${slug}.${ext}`;
}

function download(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}

export function MenuQr({ url }: { url: string }) {
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toString(url, { ...OPTIONS, type: 'svg' })
      // Base64 y no utf8: react-native-web vuelve a codificar los data URI utf8 y la imagen queda ilegible.
      .then((markup) => active && setSvg(`data:image/svg+xml;base64,${btoa(markup)}`))
      .catch(() => active && setSvg(null));
    return () => {
      active = false;
    };
  }, [url]);

  async function downloadPng() {
    download(await QRCode.toDataURL(url, { ...OPTIONS, width: PNG_SIZE }), fileName(url, 'png'));
  }

  return (
    <View style={styles.box}>
      <View style={styles.qrFrame}>
        {svg ? <Image source={{ uri: svg }} accessibilityLabel={`Código QR hacia ${url}`} style={styles.qr} /> : <View style={styles.qr} />}
      </View>
      <View style={styles.side}>
        <Text style={styles.title}>QR del menú digital</Text>
        <Text style={styles.helper}>Imprimilo para mesas, mostrador o vidriera. El PNG sirve para redes y el SVG para imprenta.</Text>
        <View style={styles.actions}>
          <Button title="Descargar PNG" variant="secondary" size="compact" onPress={() => void downloadPng()} disabled={!svg} />
          <Button title="Descargar SVG" variant="secondary" size="compact" onPress={() => svg && download(svg, fileName(url, 'svg'))} disabled={!svg} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.lg },
  qrFrame: { padding: Spacing.xs, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface },
  qr: { width: 152, height: 152 },
  side: { flex: 1, minWidth: 220, gap: Spacing.sm },
  title: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  helper: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
});
