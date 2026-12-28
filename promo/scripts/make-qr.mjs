// Genera el SVG estático del QR de WhatsApp reutilizando la librería `qrcode` ya instalada en mobile/ (sin dependencias nuevas).
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const QRCode = require(join(here, '..', '..', 'mobile', 'node_modules', 'qrcode'));

const URL = 'https://wa.me/5491165233919';
const svg = await QRCode.toString(URL, { type: 'svg', errorCorrectionLevel: 'Q', margin: 4 });
const out = join(here, '..', 'ai', 'whatsapp-qr.svg');
writeFileSync(out, svg);
console.log(`QR generado: ai/whatsapp-qr.svg (${svg.length} bytes)`);
