import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { API, COMPACT_CAST, COMPACT_CONTEXT, DESKTOP, MENU, PHONE, STORE, TENANT, WEB, apiLogin, applyAuth, authStorage, hideSidebarFooter, pause, phone, publicCatalog, settle, startScreencast, type } from './shared.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scenes');
const filter = process.argv[2];

const WIDE = { viewport: DESKTOP };
const AMERICANO_ID = '0e4a2a6d-a365-4e9c-bc2a-80c21090daef';
// Pedido cobrado con Mercado Pago en scenes:pago y los intentos previos sin pagar.
const PAID_ORDER = 'Pedido 46';
const UNPAID_TESTS = ['Pedido 45', 'Pedido 44', 'Pedido 43'];
const CAFE_CON_LECHE_ID = '0377ba9e-c1f5-4ccb-adbc-3cfc7ad0f06f';
const PROMO_LIST = 'Promo del día';
const CODE = /^[A-Z0-9]{3}-[A-Z0-9]{3}$/;

const scroll = async (page, dy) => {
  const steps = Math.ceil(Math.abs(dy) / 35);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, Math.sign(dy) * 35);
    await page.waitForTimeout(24);
  }
};

const openMenu = async (page) => {
  await page.goto(MENU);
  await page.getByRole('button', { name: /^Agregar / }).first().waitFor();
  await settle(page);
  // Precarga todas las imágenes del catálogo (banner, logo, productos) para que los cambios de categoría no muestren huecos.
  const catalog = await publicCatalog();
  const urls = new Set();
  const add = (u) => { if (u) urls.add(/^https?:\/\//.test(u) ? u : `${API}${u}`); };
  add(catalog.theme?.images?.logo); add(catalog.theme?.images?.banner); add(catalog.theme?.images?.background);
  for (const c of catalog.categories) for (const p of c.products) add(p.image_url);
  await page.evaluate(async (list) => {
    await Promise.all(list.map((src) => new Promise((resolve) => {
      const img = new Image();
      img.onload = img.onerror = () => resolve();
      img.src = src;
    })));
  }, [...urls]);
  await settle(page);
};

// Pantalla de prueba "Vitrina": solo la usa t2-player (se conserva tal cual; no se vuelve a grabar para no tocar pantallas).
async function resetVitrina({ call, storeId }) {
  const [screens, lists] = await Promise.all([call(`/screens?store_id=${storeId}`), call('/playlists')]);
  const screen = screens.find((s) => s.name === 'Vitrina') ?? await call('/screens', { method: 'POST', body: JSON.stringify({ store_id: storeId, name: 'Vitrina' }) });
  const real = lists.find((l) => l.name !== PROMO_LIST);
  await call(`/screens/${screen.screen_id}/schedule`, { method: 'PUT', body: JSON.stringify({ default_playlist_id: real.playlist_id, slots: [] }) });
  for (const l of lists.filter((l) => l.name === PROMO_LIST)) await call(`/playlists/${l.playlist_id}`, { method: 'DELETE' });
  return `${WEB}/admin/pantallas/pantalla/${screen.screen_id}`;
}

const pairingCode = async (player) => {
  await player.goto(`${WEB}/admin/screen`);
  return (await player.getByText(CODE).textContent()).trim();
};

const linkTv = async (page, code) => {
  await page.getByText('Conectar al televisor').click();
  await type(page.getByLabel('Código del televisor'), code);
  await pause(page, 600);
  await page.getByRole('button', { name: 'Vincular' }).click();
};

const adminSetup = (path) => async (page) => {
  await page.goto(`${WEB}/admin${path}`);
  await settle(page);
};

// setup() gets the page to its settled starting screen (not recorded); run() is the recorded scene.
const scenes = {
  'm1-menu': {
    context: PHONE,
    setup: openMenu,
    async run(page) {
      await pause(page, 1100); // banner, logo y título del tema
      for (const cat of ['Pastelería', 'Opciones saladas', 'Combos de desayuno', 'Bebidas Calientes']) {
        await page.getByRole('tab', { name: cat }).click();
        await pause(page, 900);
      }
      await scroll(page, 140);
      await pause(page, 700);
    },
  },
  'm2-pedido': {
    context: PHONE,
    setup: openMenu,
    async run(page, { rec }) {
      await pause(page, 500);
      await page.getByRole('tab', { name: 'Combos de desayuno' }).click();
      await pause(page, 650);
      await page.getByRole('button', { name: /^Elegir opciones de Cafe Americano/ }).click();
      await page.getByText('Composición').waitFor();
      await pause(page, 900);
      await page.getByRole('radio', { name: /^Medialuna con jamón y queso/ }).click();
      await pause(page, 650);
      await page.getByRole('radio', { name: /^Mediano/ }).click();
      await pause(page, 900);
      await page.getByRole('button', { name: /^Agregar · / }).click();
      await page.getByRole('button', { name: /^Agregar · / }).waitFor({ state: 'hidden' });
      await pause(page, 850); // aparece la barra con el combo
      await page.getByRole('tab', { name: 'Pastelería' }).click();
      await pause(page, 600);
      await page.getByRole('button', { name: /^Agregar Porción de torta/ }).click();
      await pause(page, 750);
      await page.getByRole('button', { name: /^Ver carrito · / }).click();
      await page.getByRole('button', { name: 'Continuar' }).waitFor();
      await pause(page, 1200);
      await page.getByRole('button', { name: 'Continuar' }).click();
      await page.getByLabel('Tu nombre').waitFor();
      await pause(page, 900);
      await type(page.getByLabel('Tu nombre'), 'Sofía');
      await pause(page, 450);
      await page.getByRole('radio', { name: 'Efectivo' }).click();
      await pause(page, 550);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Confirmar pedido' }).click(); // pedido real en efectivo
        await page.getByText('Pedido registrado').waitFor();
        await settle(page);
      });
      await pause(page, 2400);
    },
  },
  // Se conserva la definición original de t2-player y se reutiliza su clip ya grabado.
  // No se ejecuta por defecto porque tocaría pantallas/listas del local compartido.
  't2-player': {
    context: WIDE,
    auth: true,
    manual: true,
    async setup(player, ctx, context) {
      const url = await resetVitrina(ctx);
      const code = await pairingCode(player);
      const admin = await context.newPage();
      await admin.goto(url);
      await admin.getByText('Conectar al televisor').waitFor();
      await linkTv(admin, code);
      await admin.waitForTimeout(2500);
      await admin.close();
      await player.bringToFront();
      await player.getByText('Ingresá este código en el panel').waitFor({ state: 'hidden' });
      await settle(player);
    },
    async run(player) {
      // Dos imágenes completas: el video la reproduce a 2x para mostrar el cambio.
      await pause(player, 15000);
    },
  },
  'b1-ordenes': {
    auth: true,
    context: COMPACT_CONTEXT,
    cast: COMPACT_CAST,
    async setup(page) {
      await page.goto(`${WEB}/admin/ordenes`);
      await page.getByRole('button', { name: /^Pedido \d+/ }).first().waitFor();
      await settle(page);
    },
    async run(page, { rec }) {
      await pause(page, 800);
      await page.getByRole('button', { name: /^Pedido \d+/ }).first().click();
      await page.getByRole('button', { name: 'Cobrado en efectivo' }).waitFor();
      await pause(page, 950);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Cobrado en efectivo' }).click();
        await page.getByText('Cobrado', { exact: true }).first().waitFor();
        await settle(page);
      });
      await pause(page, 1000);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Empezar preparación' }).click();
        await page.getByRole('button', { name: 'Marcar lista' }).waitFor();
        await settle(page);
      });
      await pause(page, 900);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Marcar lista' }).click();
        await page.getByRole('button', { name: 'Marcar entregada' }).waitFor();
        await settle(page);
      });
      await pause(page, 1100);
    },
  },
  'b2-precio': {
    auth: true,
    context: COMPACT_CONTEXT,
    cast: COMPACT_CAST,
    async setup(page) {
      await page.goto(`${WEB}/admin/catalogo/${AMERICANO_ID}`);
      const price = page.getByRole('button', { name: /^Precio 1/ });
      await price.waitFor();
      await settle(page);
      await price.scrollIntoViewIfNeeded();
      await pause(page, 300);
    },
    async run(page) {
      await pause(page, 650);
      await page.getByRole('button', { name: /^Precio 1/ }).click();
      await page.getByLabel('Monto del precio 1').waitFor();
      const hasta = page.locator('input[type="date"][aria-label="Hasta (opcional)"]');
      await hasta.waitFor();
      await pause(page, 1000);
      // Se completa el formulario en pantalla (fecha futura) para simular el alta de una promo vigente: el cartel "Vencido" desaparece.
      // Nunca se presiona "Guardar cambios": al cerrar el contexto se descarta el borrador.
      await hasta.fill('2027-01-31');
      await pause(page, 500);
      await scroll(page, 120);
      await pause(page, 1400);
    },
  },
  'b3-apariencia': {
    auth: true,
    context: COMPACT_CONTEXT,
    cast: COMPACT_CAST,
    async setup(page) {
      await page.goto(`${WEB}/admin/apariencia`);
      await page.getByText('Vista previa', { exact: true }).first().waitFor();
      await page.getByText('Colores', { exact: true }).first().waitFor();
      await settle(page);
      await page.waitForTimeout(800);
    },
    async run(page) {
      // Solo navegación y scroll: no se toca ninguna opción ni botón para no guardar cambios del tema.
      await page.mouse.move(400, 320);
      await pause(page, 1100);
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 32); await pause(page, 70); }
      await pause(page, 1100);
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 32); await pause(page, 70); }
      await pause(page, 1300);
    },
  },
  'b4-mostrador': {
    auth: true,
    context: COMPACT_CONTEXT,
    cast: COMPACT_CAST,
    async setup(page) {
      await page.goto(`${WEB}/admin/ordenes/nueva`);
      await page.getByRole('button', { name: 'Agregar uno de Café con leche' }).waitFor();
      await settle(page);
    },
    async run(page, { rec }) {
      await pause(page, 700);
      await page.getByRole('button', { name: 'Agregar uno de Café con leche' }).click();
      await pause(page, 450);
      await page.getByRole('button', { name: 'Agregar uno de Medialuna clásica' }).click();
      await pause(page, 450);
      await type(page.getByLabel('Nombre del cliente (opcional)'), 'Mateo');
      await pause(page, 750);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Confirmar orden' }).click(); // pedido real de mostrador (efectivo)
        await page.getByText('Orden creada').waitFor();
        await settle(page);
      });
      await pause(page, 800);
      await rec.skip(async () => {
        await page.getByRole('button', { name: 'Cobrado en efectivo' }).click();
        await page.getByText('Cobrado en efectivo.', { exact: true }).waitFor();
        await settle(page);
      });
      await pause(page, 1300);
    },
  },
  'b5-ventas': {
    auth: true,
    context: COMPACT_CONTEXT,
    cast: COMPACT_CAST,
    async setup(page) {
      await page.goto(`${WEB}/admin/ventas`);
      await page.getByText('Ingresos', { exact: true }).first().waitFor();
      await settle(page);
    },
    async run(page, { rec }) {
      await page.mouse.move(600, 400);
      await pause(page, 500);
      // Rango de 30 días: muestra totales, gráfico por día con varios días y el desglose por medio de pago.
      await rec.skip(async () => {
        await page.getByRole('tab', { name: '30 días' }).click();
        await page.getByText('Ventas por día', { exact: true }).waitFor();
        await settle(page);
      });
      await pause(page, 1300); // primero los totales (Ventas, Ingresos, Ticket promedio)
      await scroll(page, 840); // luego el desglose de Medios de pago
      await pause(page, 1900);
    },
  },
  // Backoffice en vista de celular para el reel vertical. Solo lectura.
  'r1-ordenes': {
    auth: true,
    context: PHONE,
    async setup(page) {
      await page.goto(`${WEB}/admin/ordenes`);
      await page.getByRole('tab', { name: 'Todas' }).click();
      await page.getByRole('button', { name: PAID_ORDER, exact: true }).waitFor();
      // Oculta en pantalla los pedidos de los ensayos del pago que quedaron sin cobrar.
      for (const name of UNPAID_TESTS) {
        await page.getByRole('button', { name, exact: true }).evaluate((el) => { el.parentElement.style.display = 'none'; });
      }
      await settle(page);
    },
    async run(page, { rec }) {
      await pause(page, 1000);
      await rec.skip(async () => {
        await page.getByRole('button', { name: PAID_ORDER, exact: true }).click();
        await page.getByText('Medialuna clásica').first().waitFor();
        await settle(page);
      });
      await pause(page, 2600);
    },
  },
  'r2-ventas': {
    auth: true,
    context: PHONE,
    async setup(page) {
      await page.goto(`${WEB}/admin/ventas`);
      await page.getByRole('tab', { name: '30 días' }).click();
      await page.getByText('Ventas por día', { exact: true }).waitFor();
      await settle(page);
      await page.mouse.move(200, 400);
    },
    async run(page) {
      await pause(page, 1500);
      await scroll(page, 420);
      await pause(page, 1600);
    },
  },
  'r3-precio': {
    auth: true,
    context: PHONE,
    async setup(page) {
      // Solo se escribe en pantalla: cualquier escritura del producto queda bloqueada.
      await page.route('**/products/**', (route) => (['GET', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort()));
      await page.goto(`${WEB}/admin/catalogo/${CAFE_CON_LECHE_ID}`);
      await page.getByLabel('Precio', { exact: true }).waitFor();
      await settle(page);
    },
    async run(page) {
      const price = page.getByLabel('Precio', { exact: true });
      await pause(page, 700);
      await price.click();
      await price.fill('');
      await pause(page, 150);
      await price.pressSequentially('5800', { delay: 170 });
      await pause(page, 2600);
    },
  },
};

const names = Object.keys(scenes).filter((n) => (!filter ? !scenes[n].manual : n.includes(filter)));
if (!names.length) throw new Error(`No scene matches "${filter}". Options: ${Object.keys(scenes).join(', ')}`);

mkdirSync(join(OUT, 'mp4'), { recursive: true });
mkdirSync(join(OUT, 'png'), { recursive: true });
const browser = await chromium.launch();
let failed = 0;

for (const name of names) {
  const scene = scenes[name];
  const ctx = scene.auth ? await apiLogin() : null; // el token dura 20 min: uno nuevo por escena
  const context = await browser.newContext(scene.context);
  if (ctx) await applyAuth(context, authStorage(ctx.jwt, ctx.storeId));
  context.setDefaultTimeout(60_000);
  const page = await context.newPage();
  try {
    await scene.setup(page, ctx, context);
    await page.bringToFront();
    const rec = await startScreencast(page, scene.cast ?? (scene.context === PHONE ? { dsf: 3, out: [1080, 1920] } : {}));
    await scene.run(page, { ...(ctx ?? {}), rec });
    await pause(page, 500);
    await rec.stop(join(OUT, 'mp4', `${name}.mp4`));
    if (ctx) await hideSidebarFooter(page);
    await page.screenshot({ path: join(OUT, 'png', `${name}.png`) });
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
}

await browser.close();
process.exit(failed ? 1 : 0);
