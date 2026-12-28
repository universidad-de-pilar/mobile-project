import { devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Por defecto, la app local (web y API). Las credenciales solo se leen del entorno (.env cargado con --env-file-if-exists).
export const WEB = (process.env.PROMO_WEB ?? 'http://localhost:8081').replace(/\/$/, '');
export const API = (process.env.PROMO_API ?? 'http://localhost:3000').replace(/\/$/, '');
export const TENANT = process.env.PROMO_TENANT ?? 'unpilar';
export const STORE = process.env.PROMO_STORE ?? 'cafeteria';

export const DESKTOP = { width: 1920, height: 1080 };
export const phone = (viewport, deviceScaleFactor = 3) => ({ ...devices['iPhone 13'], viewport, deviceScaleFactor, isMobile: true, hasTouch: true });
// Phone: 405x720 @3x = 1215x2160 source, downscaled a 1080x1920. Backoffice: 960x540 @2x = 1920x1080 (layout ancho).
export const PHONE = phone({ width: 405, height: 720 });
export const COMPACT_CONTEXT = { viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 };
export const COMPACT_CAST = { dsf: 2, out: [1920, 1080] };
export const MENU = `${WEB}/${TENANT}/${STORE}`;

// Nombres inventados para pedidos de demo y capturas: nunca se usan nombres de clientes reales.
export const INVENTED_NAMES = [
  'Sofía',
  'Mateo',
  'Lucía',
  'Valentina',
  'Tomás',
  'Camila',
  'Martín',
  'Julieta',
  'Nicolás',
  'Agustina',
  'Joaquín',
  'Micaela',
  'Federico',
  'Rocío',
  'Santiago',
  'Emilia',
];

export const pause = (page, ms = 900) => page.waitForTimeout(ms);
export const type = (loc, text) => loc.pressSequentially(text, { delay: 60 });

export const publicHeaders = () => ({ 'X-Tenant-Slug': TENANT, 'content-type': 'application/json' });

// Las credenciales solo se leen del entorno; nunca se guardan en archivos.
export async function apiLogin() {
  const { PROMO_EMAIL: email, PROMO_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Definí PROMO_EMAIL y PROMO_PASSWORD en promo/.env (o en el entorno).');
  const headers = publicHeaders();
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error(`Login falló (${res.status}).`);
  const { access_token: jwt } = await res.json();
  const authed = { ...headers, Authorization: `Bearer ${jwt}` };
  const call = async (path, init = {}) => {
    const r = await fetch(`${API}${path}`, { ...init, headers: authed });
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${r.status}`);
    return r.status === 204 ? null : r.json();
  };
  const me = await call('/me');
  const store = me.stores.find((s) => s.slug === STORE) ?? me.stores[0];
  return { jwt, storeId: store.store_id, storeSlug: store.slug, call };
}

// En web la sesión del backoffice vive en localStorage: token, comercio activo y local activo por comercio.
export const authStorage = (jwt, storeId) => ({
  token: jwt,
  tenant: TENANT,
  storeId,
});

export async function applyAuth(context, { token, tenant, storeId }) {
  await context.addInitScript(({ token, tenant, storeId }) => {
    window.localStorage.setItem('mostrador.token', token);
    window.localStorage.setItem('mostrador.active-tenant', tenant);
    if (storeId) window.localStorage.setItem('mostrador.active-store', JSON.stringify({ [tenant]: storeId }));
  }, { token, tenant, storeId });
}

// Espera contenido real: red quieta, fuentes y cada <img>/<video> cargados (sin imágenes rotas o vacías).
export async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () =>
      [...document.images].every((i) => i.complete && (!i.getAttribute('src') || i.naturalWidth > 0)) &&
      [...document.querySelectorAll('video')].every((v) => v.readyState >= 3),
    null,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(400);
}

// Catálogo público al día (para pedidos de demo y utilidades de captura).
export async function publicCatalog() {
  const res = await fetch(`${API}/public/stores/${encodeURIComponent(STORE)}/catalog`, { headers: publicHeaders() });
  if (!res.ok) throw new Error(`Catálogo público -> ${res.status}`);
  return res.json();
}

// Registra un pedido real por la API pública (efectivo por defecto: nunca Mercado Pago desde las capturas salvo el flujo de pago).
export async function placeOrder(customer_name, { items, payment_method = 'cash', note } = {}) {
  const headers = publicHeaders();
  let orderItems = items;
  if (!orderItems) {
    const catalog = await publicCatalog();
    const products = catalog.categories.flatMap((c) => c.products).filter((p) => p.option_groups.length === 0 && !p.combo);
    const pick = (name) => products.find((p) => p.name === name);
    orderItems = [pick('Café con leche') ?? products[0], pick('Medialuna clásica') ?? products[1]]
      .filter(Boolean)
      .map((p) => ({ product_id: p.product_id, quantity: 1 }));
  }
  const res = await fetch(`${API}/public/stores/${encodeURIComponent(STORE)}/orders`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ items: orderItems, customer_name, payment_method, ...(note ? { note } : {}) }),
  });
  if (!res.ok) throw new Error(`POST /public/stores/${STORE}/orders -> ${res.status}`);
  return res.json();
}

// Estado público de pago de una orden (sin datos personales).
export async function publicPaymentStatus(orderId) {
  const res = await fetch(`${API}/public/orders/${encodeURIComponent(orderId)}/payment`, { headers: publicHeaders() });
  if (!res.ok) throw new Error(`GET /public/orders/${orderId}/payment -> ${res.status}`);
  return res.json();
}

// CDP screencast at real device pixels (Playwright's recordVideo is capped at the CSS viewport size, so it looks soft).
// Chrome only emits frames when the page changes, so the MP4 is built from per-frame durations (concat demuxer).
// Start it once the screen is settled; stop() encodes to H.264 at `out` (default: viewport size x dsf).
export async function startScreencast(page, { dsf = 1, out } = {}) {
  const { width, height } = page.viewportSize();
  const [outW, outH] = out ?? [width * dsf, height * dsf];
  const dir = mkdtempSync(join(tmpdir(), 'promo-cast-'));
  const frames = []; // { file, ts } in seconds
  const writes = [];
  const cdp = await page.context().newCDPSession(page);
  let stopped = false; // frames still in flight after stop() must not write into the removed temp dir
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    if (stopped) return;
    const file = `f${String(frames.length).padStart(6, '0')}.jpg`;
    frames.push({ file, ts: metadata.timestamp });
    writes.push(writeFile(join(dir, file), Buffer.from(data, 'base64')));
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: width * dsf, maxHeight: height * dsf, everyNthFrame: 1 });
  const started = Date.now();
  while (!frames.length) {
    if (Date.now() - started > 3000) throw new Error('Screencast produced no initial frame.');
    await page.waitForTimeout(50);
  }

  // Time spent in skip() (spinners, real network latency) is cut out: the last frame before it is held until the first one after it.
  const cuts = []; // [from, to] in seconds
  const adj = (ts) => ts - cuts.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(ts, b) - a), 0);

  return {
    async skip(fn) {
      const from = Date.now() / 1000;
      await fn();
      cuts.push([from, Date.now() / 1000]);
    },
    async cancel() {
      if (stopped) return;
      await cdp.send('Page.stopScreencast').catch(() => {});
      stopped = true;
      await Promise.all(writes).catch(() => {});
      rmSync(dir, { recursive: true, force: true });
    },
    async stop(file) {
      const end = Date.now() / 1000;
      await cdp.send('Page.stopScreencast');
      stopped = true;
      await Promise.all(writes);
      // Frames inside a cut are dropped, except the last one of each cut: it is the settled state the page reached.
      const lastIn = cuts.map(([a, b]) => frames.findLast((f) => f.ts > a && f.ts < b)).filter(Boolean);
      const kept = frames.filter((f) => lastIn.includes(f) || !cuts.some(([a, b]) => f.ts > a && f.ts < b));
      const lines = kept.map((f, i) => {
        const next = i + 1 < kept.length ? kept[i + 1].ts : end;
        return `file '${f.file}'\nduration ${Math.max(adj(next) - adj(f.ts), 0.001).toFixed(4)}`;
      });
      lines.push(`file '${kept.at(-1).file}'`); // concat demuxer ignores the last duration unless the file is repeated
      writeFileSync(join(dir, 'list.txt'), lines.join('\n'));
      mkdirSync(join(file, '..'), { recursive: true });
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-i', join(dir, 'list.txt'),
        '-vf', `scale=${outW}:${outH}:flags=lanczos,format=yuv420p`, '-r', '30', '-fps_mode', 'cfr',
        '-c:v', 'libx264', '-crf', '14', '-an', file], { cwd: dir });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Une dos o más MP4 (mismo tamaño y fps) en uno solo, sin audio.
export function concatClips(parts, out) {
  mkdirSync(join(out, '..'), { recursive: true });
  const args = ['-loglevel', 'error', '-y'];
  for (const p of parts) args.push('-i', p);
  const inputs = parts.map((_, i) => `[${i}:v]`).join('');
  args.push(
    '-filter_complex', `${inputs}concat=n=${parts.length}:v=1:a=0[v]`,
    '-map', '[v]',
    '-r', '30', '-c:v', 'libx264', '-crf', '14', '-an', out,
  );
  execFileSync('ffmpeg', args);
}

// Oculta el pie de sesión del menú lateral (nombre del dueño y email) antes de una captura PNG.
export async function hideSidebarFooter(page) {
  await page.evaluate(() => {
    const btn = document.querySelector('[aria-label="Cerrar sesión"]');
    const footer = btn?.parentElement?.parentElement;
    if (footer) footer.style.visibility = 'hidden';
  }).catch(() => {});
}

// Difumina en captura las filas de la lista de órdenes que no son la orden objetivo y muestran nombres ajenos
// a los inventados (defensa extra además de las máscaras de la composición).
export async function blurForeignOrderRows(page, targetOrderNumber, inventedNames) {
  const allowed = new Set(inventedNames.map((n) => n.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()));
  await page.evaluate(({ target, allowedList }) => {
    const allowedSet = new Set(allowedList);
    const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const rows = [...document.querySelectorAll('[role="button"][aria-label^="Pedido "]')];
    for (const row of rows) {
      const label = row.getAttribute('aria-label') ?? '';
      if (label === `Pedido #${target}` || label === `Pedido ${target}`) continue;
      const text = row.innerText ?? '';
      const tokens = text.split(/\n+/).map((t) => fold(t.trim())).filter(Boolean);
      const hasInvented = tokens.some((t) => allowedSet.has(t));
      if (!hasInvented) {
        const parent = row.parentElement;
        if (parent) parent.style.filter = 'blur(7px)';
      }
    }
  }, { target: targetOrderNumber, allowedList: [...allowed] });
}
