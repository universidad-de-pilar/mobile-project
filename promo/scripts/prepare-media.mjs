// Copies the (gitignored) media into public/ so Remotion can serve it via staticFile(),
// and writes public/media-manifest.json so the composition knows which clips exist.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { REQUIRED_MEDIA } from './media-list.mjs';

const files = {};
for (const f of REQUIRED_MEDIA) {
  const present = existsSync(f);
  files[f] = present;
  if (!present) {
    console.log(`skip (missing): ${f}`);
    continue;
  }
  mkdirSync(`public/${f.slice(0, f.lastIndexOf('/'))}`, { recursive: true });
  cpSync(f, `public/${f}`);
}

mkdirSync('public', { recursive: true });
writeFileSync('public/media-manifest.json', JSON.stringify({ files }, null, 2));
const missing = REQUIRED_MEDIA.filter((f) => !files[f]);
console.log(`Medios copiados a public/: ${REQUIRED_MEDIA.length - missing.length}/${REQUIRED_MEDIA.length}`);
if (missing.length) console.log(`Faltan (se verán como FALTA CLIP): ${missing.join(', ')}`);
