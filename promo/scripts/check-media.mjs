// Falla el render final si queda algún clip o QR sin grabar (placeholder "FALTA CLIP").
import { existsSync } from 'node:fs';
import { PLACEHOLDER_MEDIA, REQUIRED_MEDIA } from './media-list.mjs';

const missing = PLACEHOLDER_MEDIA.filter((f) => !existsSync(f));
if (missing.length) {
  console.error('No se puede renderizar el video final: faltan medios que se verían como "FALTA CLIP":');
  for (const f of missing) console.error(`- ${f}`);
  if (missing.some((f) => f.includes('/p1a-') || f.includes('/p1b-') || f.includes('/p2-'))) {
    console.error('Los clips de pago se generan con: npm run scenes:pago');
  }
  process.exit(1);
}
const music = existsSync('ai/musica.mp3');
console.log(`Medios completos: ${PLACEHOLDER_MEDIA.length}/${PLACEHOLDER_MEDIA.length}${music ? '' : ' (sin música: el video sale mudo)'}.`);
if (!REQUIRED_MEDIA.every((f) => existsSync(f))) console.log('Aviso: falta ai/musica.mp3; el video se renderiza sin música.');
