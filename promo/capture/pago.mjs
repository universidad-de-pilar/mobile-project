// Escena de pago (p1a, p1b y p2) desde el MISMO pedido, con el flujo real de la app en un navegador visible.
// - p1a: elegir Mercado Pago y llegar al botón Confirmar (se corta ANTES de salir a Mercado Pago).
// - p2:  backoffice ya logueado muestra el pedido pendiente y luego cobrado.
// - p1b: de vuelta en nuestro /done, con el pago cobrado.
// No graba, no hace capturas ni logs mientras la ventana está en Mercado Pago.
// No escribe credenciales de comprador ni datos de tarjeta: solo, opcionalmente, completa UNA vez el ingreso
// con PROMO_MP_BUYER_USER / PROMO_MP_BUYER_PASSWORD si la página es un dominio oficial de Mercado Pago por https.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  API,
  INVENTED_NAMES,
  MENU,
  STORE,
  TENANT,
  WEB,
  apiLogin,
  applyAuth,
  authStorage,
  blurForeignOrderRows,
  hideSidebarFooter,
  pause,
  phone,
  publicPaymentStatus,
  settle,
  startScreencast,
  type,
} from './shared.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCENES = join(HERE, '..', 'scenes');
const OUT_MP4 = join(SCENES, 'mp4');
const OUT_PNG = join(SCENES, 'png');

const args = process.argv.slice(2);
const ENSAYO = args.includes('--ensayo');
const NAME = args.find((a) => !a.startsWith('--')) ?? 'Sofía';

const WAIT_PAYMENT_MS = 15 * 60 * 1000;
const MP_HOST = /(^|\.)(mercadopago\.com(\.ar)?|mercadolibre\.com(\.ar))$/i;
const FAILED_CHARGE = new Set(['cancelado', 'vencido', 'fallido']);

const parseUrl = (value) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};
const isOfficialMp = (value) => {
  const u = parseUrl(value);
  return Boolean(u && u.protocol === 'https:' && MP_HOST.test(u.hostname));
};
const isOurOrigin = (value) => {
  const u = parseUrl(value);
  const base = parseUrl(WEB);
  return Boolean(u && base && u.origin === base.origin);
};
const isOurDone = (value) => {
  const u = parseUrl(value);
  return Boolean(u && isOurOrigin(value) && u.pathname.replace(/\/$/, '').endsWith('/done'));
};

// Completa UNA sola vez el ingreso en la página oficial de Mercado Pago con las variables opcionales de promo/.env.
// Nunca imprime valores ni contenido de la página. Devuelve 'filled' | 'not-found' | 'rejected'.
async function tryMpLogin(page, user, password) {
  const userLoc = () =>
    page
      .locator('input[type="email"]:visible, input[name="username"]:visible, input[name="user_id"]:visible, input[autocomplete="username"]:visible')
      .first();
  const textLoc = () => page.locator('input[type="text"]:visible').first();
  const passLoc = () => page.locator('input[type="password"]:visible').first();
  const submitLoc = () =>
    page
      .locator('button[type="submit"]:visible, input[type="submit"]:visible, button:has-text("Continuar"), button:has-text("Ingresar"), button:has-text("Iniciar sesión")')
      .first();

  try {
    let foundUser = false;
    let foundPass = false;
    const started = Date.now();
    while (Date.now() - started < 12_000) {
      if (!isOfficialMp(page.url())) return 'not-found';
      const hasPass = (await passLoc().count()) > 0;
      const hasUser = (await userLoc().count()) > 0;
      if (hasPass && (hasUser || foundUser)) {
        foundPass = true;
        break;
      }
      if (hasUser) {
        // Login en dos pasos: primero el usuario, luego la contraseña.
        await userLoc().fill(user);
        foundUser = true;
        const next = submitLoc();
        if ((await next.count()) > 0) await next.click().catch(() => {});
        const after = Date.now();
        while (Date.now() - after < 8_000) {
          if (!isOfficialMp(page.url())) break;
          if ((await passLoc().count()) > 0) {
            foundPass = true;
            break;
          }
          await page.waitForTimeout(400);
        }
        break;
      }
      await page.waitForTimeout(400);
    }
    if (!foundUser && (await passLoc().count()) > 0) {
      const fallback = textLoc();
      if ((await fallback.count()) > 0) {
        await fallback.fill(user);
        foundUser = true;
      }
    }
    if (!foundPass) return 'not-found';
    if (!foundUser) {
      const u = userLoc();
      if ((await u.count()) === 0) return 'not-found';
      await u.fill(user);
    }
    await passLoc().fill(password);
    const submit = submitLoc();
    if ((await submit.count()) > 0) {
      await submit.click().catch(async () => {
        await passLoc().press('Enter').catch(() => {});
      });
    } else {
      await passLoc().press('Enter').catch(() => {});
    }
    await page.waitForTimeout(5_000);
    if (!isOfficialMp(page.url())) return 'filled';
    if ((await passLoc().count()) > 0) return 'rejected';
    const alert = await page.locator('[role="alert"]:visible').count().catch(() => 0);
    return alert > 0 ? 'rejected' : 'filled';
  } catch {
    return 'not-found';
  }
}

const browser = await chromium.launch({ headless: false });
let phoneContext;
let backofficeContext;
let p1aRec;
let p1bRec;
let p2Rec;
let p1aTemp;
let p1bTemp;
let p2Temp;

const cleanup = async () => {
  for (const rec of [p1aRec, p1bRec, p2Rec]) await rec?.cancel().catch(() => {});
  for (const f of [p1aTemp, p1bTemp, p2Temp]) if (f) rmSync(f, { force: true });
  await phoneContext?.close().catch(() => {});
  await backofficeContext?.close().catch(() => {});
  await browser.close().catch(() => {});
};

const fail = async (message, exitCode = 1) => {
  console.error(message);
  await cleanup();
  process.exit(exitCode);
};

try {
  const ctx = await apiLogin();

  // --- Backoffice: contexto separado ya logueado ---
  backofficeContext = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  await applyAuth(backofficeContext, authStorage(ctx.jwt, ctx.storeId));
  backofficeContext.setDefaultTimeout(60_000);
  const admin = await backofficeContext.newPage();
  await admin.goto(`${WEB}/admin/ordenes`);
  await admin.getByRole('button', { name: /^Pedido \d+/ }).first().waitFor();
  await settle(admin);

  // --- Teléfono: contexto limpio, sin sesión previa de Mercado Pago ---
  phoneContext = await browser.newContext({ ...phone({ width: 405, height: 720 }, 3) });
  phoneContext.setDefaultTimeout(60_000);
  const page = await phoneContext.newPage();
  await page.goto(MENU);
  await page.getByRole('button', { name: /^Agregar / }).first().waitFor();
  await settle(page);
  await page.getByRole('button', { name: /^Agregar Café con leche$/ }).click();
  await pause(page, 450);
  await page.getByRole('button', { name: /^Agregar Medialuna clásica$/ }).click().catch(async () => {
    await page.getByRole('tab', { name: 'Pastelería' }).click();
    await pause(page, 300);
    await page.getByRole('button', { name: /^Agregar Medialuna clásica$/ }).click();
  });
  await pause(page, 450);
  await page.getByRole('button', { name: /^Ver carrito · / }).click();
  await page.getByRole('button', { name: 'Continuar' }).waitFor();
  await pause(page, 500);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Tu nombre').waitFor();
  await page.getByLabel('Tu nombre').fill(NAME);
  await page.getByRole('radio', { name: 'Mercado Pago' }).waitFor();
  await pause(page, 300);

  if (ENSAYO) {
    mkdirSync(OUT_PNG, { recursive: true });
    // Ensayo sin crear pedido: selectores del teléfono hasta el botón Confirmar (sin tocarlo) y lista del backoffice.
    await page.getByRole('radio', { name: 'Mercado Pago' }).click();
    const confirm = page.getByRole('button', { name: 'Confirmar pedido' });
    await confirm.waitFor();
    const enabled = await confirm.isEnabled();
    await page.screenshot({ path: join(OUT_PNG, 'ensayo-confirmar.png') });
    const row = admin.locator('[role="button"][aria-label^="Pedido "]').first();
    await row.click();
    const hasPending = await admin.getByText('Pago pendiente', { exact: true }).first().isVisible().catch(() => false);
    const hasPaid = await admin.getByText('Cobrado', { exact: true }).first().isVisible().catch(() => false);
    await hideSidebarFooter(admin);
    await admin.screenshot({ path: join(OUT_PNG, 'ensayo-backoffice.png') });
    console.log(`Ensayo OK: nombre "${NAME}", botón Confirmar habilitado: ${enabled ? 'sí' : 'no'}.`);
    console.log(`Ensayo del backoffice OK: lista de órdenes visible (pendiente: ${hasPending ? 'sí' : 'no'}, cobrado: ${hasPaid ? 'sí' : 'no'}).`);
    console.log('No se creó ningún pedido ni se abrió Mercado Pago.');
    await cleanup();
    process.exit(0);
  }

  mkdirSync(OUT_MP4, { recursive: true });
  mkdirSync(OUT_PNG, { recursive: true });
  const stamp = `${Date.now()}-${process.pid}`;
  p1aTemp = join(SCENES, `.p1a-${stamp}.mp4`);
  p1bTemp = join(SCENES, `.p1b-${stamp}.mp4`);
  p2Temp = join(SCENES, `.p2-${stamp}.mp4`);

  // --- p1a: elegir Mercado Pago y llegar al botón Confirmar. Se corta la grabación ANTES de salir a Mercado Pago. ---
  await page.bringToFront();
  await page.getByRole('radio', { name: 'Mercado Pago' }).scrollIntoViewIfNeeded();
  p1aRec = await startScreencast(page, { dsf: 3, out: [1080, 1920] });
  await pause(page, 500);
  await page.getByRole('radio', { name: 'Mercado Pago' }).click();
  await pause(page, 1400);
  await page.getByRole('button', { name: 'Confirmar pedido' }).scrollIntoViewIfNeeded();
  await pause(page, 900);
  await p1aRec.stop(p1aTemp);
  p1aRec = null;
  await page.screenshot({ path: join(OUT_PNG, 'p1a-elegir.png') });

  // Ventana más grande para que el usuario pueda iniciar sesión y pagar a mano en Mercado Pago.
  await page.setViewportSize({ width: 1280, height: 900 });
  await pause(page, 300);

  // La app navega a Mercado Pago apenas recibe la respuesta y el navegador descarta su contenido:
  // se lee antes de entregársela a la página.
  const orderResponse = new Promise((resolve, reject) => {
    page.route('**/public/stores/*/orders', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      try {
        const response = await route.fetch({ timeout: 60_000 });
        resolve({ status: response.status(), ok: response.ok(), order: response.ok() ? await response.json() : null });
        await route.fulfill({ response });
      } catch (error) {
        reject(error);
      }
    }).catch(reject);
    setTimeout(() => reject(new Error('sin respuesta de la API')), 90_000).unref();
  });
  orderResponse.catch(() => {}); // el error se informa abajo, en el await
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  let created;
  try {
    created = await orderResponse;
  } catch (error) {
    await fail(`No pudimos crear el pedido (${error.message.split('\n')[0]}). No se guardó ningún clip.`);
  }
  if (!created.ok) await fail(`No pudimos crear el pedido (HTTP ${created.status}). No se guardó ningún clip.`);
  const { order } = created;
  if (!order?.order_id || !order?.checkout_url) {
    await fail('El pedido se creó sin checkout de Mercado Pago. No se guardó ningún clip.');
  }
  const orderNumber = order.order_number;
  const orderId = order.order_id;

  // La app navega sola a Mercado Pago. No registramos ni evaluamos nada en ese sitio.
  const navigated = await page
    .waitForURL((u) => !isOurOrigin(u.href), { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (!navigated) await fail('La app no abrió Mercado Pago. No se guardó ningún clip.');

  // --- p2 (parte 1): el backoffice muestra el pedido pendiente ---
  await admin.bringToFront();
  await admin.reload();
  const rowSel = `[role="button"][aria-label="Pedido ${orderNumber}"]`;
  const row = admin.locator(rowSel).first();
  await row.waitFor();
  await row.getByText('Pago pendiente', { exact: true }).first().waitFor();
  await blurForeignOrderRows(admin, orderNumber, INVENTED_NAMES);
  await row.click();
  await admin.getByText('Cargando ítems...').waitFor({ state: 'hidden' }).catch(() => {});
  await pause(admin, 350);
  await settle(admin);
  await hideSidebarFooter(admin); // además de la máscara de la composición, el clip crudo de p2 no muestra nombre ni email

  p2Rec = await startScreencast(admin, { dsf: 2, out: [1920, 1080] });
  await pause(admin, 1400);

  // --- Espera del pago (hasta 15 minutos). p2 recorta la espera con rec.skip. ---
  let resolvePaid;
  const paidPromise = new Promise((resolve) => {
    resolvePaid = resolve;
  });
  let p2Error = null;
  const p2Skip = p2Rec.skip(async () => {
    await paidPromise;
    await admin.reload();
    const paidRow = admin.locator(rowSel).first();
    await paidRow.waitFor();
    await blurForeignOrderRows(admin, orderNumber, INVENTED_NAMES);
    await paidRow.click();
    await paidRow.getByText('Cobrado', { exact: true }).first().waitFor();
    await admin.getByText('Cargando ítems...').waitFor({ state: 'hidden' }).catch(() => {});
    await hideSidebarFooter(admin);
    await pause(admin, 250);
    await settle(admin);
  }).catch((e) => { p2Error = e; });

  // El usuario pasa a la ventana de Mercado Pago.
  await page.bringToFront();

  const hasBuyerCreds = Boolean(process.env.PROMO_MP_BUYER_USER && process.env.PROMO_MP_BUYER_PASSWORD);
  console.log('');
  console.log(`Pedido #${orderNumber} creado a nombre de "${NAME}" y visible como pendiente en el backoffice.`);
  console.log('En la ventana del navegador se abrió Mercado Pago. Iniciá sesión con la cuenta de PRUEBA y pagá A MANO.');
  console.log('- Mientras estés en Mercado Pago no se graba nada (ni video, ni capturas, ni logs).');
  console.log('- El pago vence a los 30 minutos; esperamos hasta 15 minutos.');
  console.log('- Al terminar, Mercado Pago debería volver solo a la página de Mostrador. Si no vuelve, tocá el enlace de volver.');
  if (hasBuyerCreds) {
    console.log('- Hay usuario de prueba en promo/.env: se intenta completar el ingreso una sola vez; si pide captcha, código o rechaza el ingreso, completalo vos a mano.');
  } else {
    console.log('- Ingresá a mano en la ventana (no hay usuario de prueba configurado en promo/.env).');
  }
  console.log('');

  let loginAttempted = false;
  let approved = false;
  let failure = null;
  let lastPoll = 0;
  const deadline = Date.now() + WAIT_PAYMENT_MS;

  while (Date.now() < deadline) {
    const currentUrl = page.url();
    if (hasBuyerCreds && !loginAttempted && isOfficialMp(currentUrl)) {
      loginAttempted = true;
      const outcome = await tryMpLogin(page, process.env.PROMO_MP_BUYER_USER, process.env.PROMO_MP_BUYER_PASSWORD);
      if (outcome === 'filled') {
        console.log('Ingreso automático con el usuario de prueba enviado una sola vez. Si Mercado Pago pide captcha o verificación, completalo vos; el pago lo hacés a mano.');
      } else if (outcome === 'rejected') {
        console.log('Mercado Pago no aceptó el ingreso automático (o pide verificación). Ingresá a mano en la ventana y seguimos esperando.');
      } else {
        console.log('No encontramos los campos de ingreso de Mercado Pago. Ingresá a mano en la ventana y seguimos esperando.');
      }
    }

    if (Date.now() - lastPoll >= 5_000) {
      lastPoll = Date.now();
      try {
        const status = await publicPaymentStatus(orderId);
        if (status.status === 'confirmado' || status.charge_status === 'pagado') {
          approved = true;
          break;
        }
        if (FAILED_CHARGE.has(status.charge_status)) {
          failure = status.charge_status;
          break;
        }
        if (status.status === 'a_reembolsar' || status.status === 'reembolsado') {
          failure = status.status;
          break;
        }
      } catch {
        // Sin red momentánea: seguimos esperando.
      }
    }

    // Si la app ya volvió a nuestro /done, nos fijamos si muestra el pago cobrado o el aviso de pago no completado.
    if (isOurDone(currentUrl)) {
      if (await page.getByText('Cobrado', { exact: true }).first().isVisible().catch(() => false)) {
        approved = true;
        break;
      }
      if (await page.getByText('El pago no se completó', { exact: true }).first().isVisible().catch(() => false)) {
        failure = 'no_completado';
        break;
      }
    }
    await page.waitForTimeout(1000);
  }

  if (!approved && !failure) failure = 'timeout';
  if (failure) {
    const detail =
      failure === 'timeout'
        ? 'Pasaron 15 minutos y el pago no se acreditó.'
        : failure === 'vencido'
          ? 'El checkout de Mercado Pago venció.'
          : failure === 'no_completado'
            ? 'Mercado Pago informó que el pago no se completó.'
            : `Mercado Pago informó el cobro como "${failure}".`;
    await fail(`${detail} No se guardó ningún clip. No se reintenta automáticamente.`);
  }

  resolvePaid();

  // --- Teléfono: volver a nuestra página /done y grabar p1b ---
  await page.bringToFront();
  await page.setViewportSize({ width: 405, height: 720 });
  if (!isOurDone(page.url())) {
    // La app restaura el pedido desde sessionStorage ("order:<tenant>:<store>", guardado antes de salir al checkout).
    await page.goto(`${MENU}/done`);
  }
  await page.getByText('Pedido registrado', { exact: true }).waitFor({ timeout: 60_000 });
  await page.getByText('Cobrado', { exact: true }).first().waitFor({ timeout: 90_000 });
  await settle(page);
  await pause(page, 500);

  p1bRec = await startScreencast(page, { dsf: 3, out: [1080, 1920] });
  await pause(page, 5600); // cubre los 164 cuadros (5,47 s) que la composición muestra p1b
  await p1bRec.stop(p1bTemp);
  p1bRec = null;
  await page.screenshot({ path: join(OUT_PNG, 'p1b-pagado.png') });

  // p2 termina de asentarse en cobrado y completa el tiempo en pantalla para la composición.
  await p2Skip;
  if (p2Error) throw p2Error;
  await pause(admin, 3200);
  await admin.bringToFront();
  await p2Rec.stop(p2Temp);
  p2Rec = null;
  await hideSidebarFooter(admin);
  await admin.screenshot({ path: join(OUT_PNG, 'p2-pago.png') });

  // Recién con todo OK se guardan los clips finales.
  renameSync(p1aTemp, join(OUT_MP4, 'p1a-elegir.mp4'));
  renameSync(p1bTemp, join(OUT_MP4, 'p1b-pagado.mp4'));
  renameSync(p2Temp, join(OUT_MP4, 'p2-pago.mp4'));
  p1aTemp = p1bTemp = p2Temp = null;

  console.log('');
  console.log(`Listo: pago acreditado para el pedido #${orderNumber}.`);
  console.log('Clips guardados: scenes/mp4/p1a-elegir.mp4, scenes/mp4/p1b-pagado.mp4 y scenes/mp4/p2-pago.mp4.');
} catch (error) {
  await fail(`La escena de pago falló: ${error?.message ?? 'error desconocido'}. No se guardó ningún clip.`);
} finally {
  await cleanup();
}
