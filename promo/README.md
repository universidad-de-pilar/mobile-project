# Promo video assets

Records real-app clips with Playwright against the local app and builds the v4 presentation video with Remotion.

## Setup

```
npm install
npx playwright install chromium
```

Requires `ffmpeg` on PATH. Credentials and optional overrides live in `promo/.env` (git-ignored) and are loaded by the npm scripts with `node --env-file-if-exists=.env`; nothing is stored in source files. Only variable names are listed here:

- `PROMO_EMAIL`, `PROMO_PASSWORD`: backoffice login (required by authenticated scenes).
- Optional overrides: `PROMO_WEB` (default `http://localhost:8081`), `PROMO_API` (default `http://localhost:3000`), `PROMO_TENANT` (`unpilar`), `PROMO_STORE` (`cafeteria`).
- Optional `PROMO_MP_BUYER_USER`, `PROMO_MP_BUYER_PASSWORD`: Mercado Pago **test buyer** login used only by `npm run scenes:pago` to fill the official Mercado Pago login form once (see below). Never printed, logged or written to clips. Without them the login is manual.

The app uses path-based URLs: menu at `/unpilar/cafeteria`, single backoffice at `/admin` (tenant via `X-Tenant-Slug` header on the API).

## Capture scenes

```
npm run scenes [filter]        # one .mp4 per scene -> scenes/mp4/ (+ final-state .png in scenes/png/)
```

Phone scenes are recorded at 405x720 @3x -> 1080x1920; backoffice scenes at 960x540 @2x -> 1920x1080. All H.264, 30 fps.

Scenes:

- `m1-menu` (phone): public menu with the published theme (banner, logo, categories and products).
- `m2-pedido` (phone): combo with options, extra, cart and confirmation with **cash** (creates a real order with the invented name "Sofía").
- `b1-ordenes` (backoffice): order list, cash collection ("Cobrado en efectivo") and status advance to "Lista".
- `b2-precio` (backoffice): product editor with the conditional price expanded; changes the "Hasta" date to a future date on screen (badge "Vencido" disappears) and leaves without saving (no save/publish pressed; API prices unchanged).
- `b3-apariencia` (backoffice): appearance editor with live preview; only scrolls, never clicks theme options, discards, resets or publishes.
- `b4-mostrador` (backoffice): new counter order for "Mateo", confirmed and collected in cash (creates a real order).
- `b5-ventas` (backoffice): sales in the 30-day range (totals first, then scrolled to "Medios de pago" breakdown).
- `t2-player`: kept as-is from v3 and not re-recorded because it pairs a test screen and edits playlists; its existing file `scenes/mp4/t2-player.mp4` is reused by the composition. `npm run scenes` without a filter skips it; it only runs if named explicitly.

Scenes act on the real shared store: `m2-pedido` and `b4-mostrador` create orders; nothing in products, prices, theme, payment methods, screens or employees is saved or published. Order rows showing names outside the invented list are blurred at capture time, and the owner's name/email in the sidebar footer is hidden from saved PNGs (and masked in the composition for videos).

`npm run orders:demo` creates 16 varied cash orders with invented first names through the public API and collects 6 of them as cash through the authenticated API, printing only counts. It creates real orders in the shared database; run it once before recording `b1-ordenes`/`b5-ventas`.

Scenes use CDP screencasts started once the screen is settled and stopped 0.5 s after the last action; `rec.skip()` cuts spinner/network waits out of a clip.

## Payment scene (`npm run scenes:pago`)

One command records `p1a`, `p1b` and `p2` from the **same order** with the real app flow in a headed browser (needs the user at the keyboard; the Mercado Pago account connected to the store must be a test seller account):

```
npm run scenes:pago                 # customer name "Sofía" by default
npm run scenes:pago -- "Mateo"      # optional invented customer name
npm run scenes:pago -- --ensayo     # rehearsal: selectors up to Confirmar without creating an order
```

What happens:

1. A clean phone-emulated context (no previous Mercado Pago session) opens `/unpilar/cafeteria`, adds products, goes to the confirmation page, types the invented name, selects Mercado Pago and records `p1a` up to the Confirm button. Recording stops **before** clicking confirm; then the app creates the order and navigates normally to Mercado Pago in a larger usable window.
2. A separate, already logged-in backoffice context shows that order as pending (`Pago pendiente`) and starts recording `p2`.
3. The terminal prints Spanish instructions and waits up to 15 minutes while the user logs in with the test buyer and pays by hand. Nothing is recorded, screenshotted, traced, logged or typed by the script on Mercado Pago pages, except one single optional attempt to fill the login fields when both `PROMO_MP_BUYER_USER` and `PROMO_MP_BUYER_PASSWORD` are set **and** the page host is an official `mercadopago.com(.ar)` / `mercadolibre.com(.ar)` domain over https. Captcha, verification codes, card data and the payment itself are always completed by the user by hand; the login is never retried.
4. When Mercado Pago returns to our `/done` page (or, once the public status endpoint says the payment is approved, by reopening our `/done` page in the same context, which restores the order from `sessionStorage` saved before the redirect), the script records `p1b` (collected state) and the backoffice order changing to `Cobrado` in `p2`.
5. On rejection, expiry or timeout (15 min) it prints a clear Spanish message, saves no clip and does not retry.

Outputs: `scenes/mp4/p1a-elegir.mp4`, `scenes/mp4/p1b-pagado.mp4`, `scenes/mp4/p2-pago.mp4` (+ `scenes/png/p1a-elegir.png`, `p1b-pagado.png`, `p2-pago.png`).

## Presentation video (Remotion v4)

1080p / 30 fps, exactly 71.37 s (2141 frames), built from `ai/apertura.mp4`, `ai/tv.mp4` (audio muted), the real clips in `scenes/mp4/*.mp4`, `ai/musica.mp3` and `ai/whatsapp-qr.svg`.

```
npm run studio   # preview in Remotion Studio
npm run render   # -> out/mostrador-presentacion.mp4 (refuses to run while any FALTA CLIP placeholder remains)
npm run qr       # regenerates ai/whatsapp-qr.svg with the qrcode library already installed in mobile/
```

`prepare-media.mjs` copies available media into `public/` (git-ignored) and writes `public/media-manifest.json`; the composition shows a labelled `FALTA CLIP` placeholder for any missing clip, so Studio and stills work before all recordings exist. `check-media.mjs` (run by `npm run render`) fails the final render if any clip or the QR is still missing. `scripts/media-list.mjs` is the single list of required media.

Section cuts and total length are anchored to the beats of `ai/musica.mp3` (grid `BEAT=16.36`, `BEAT0=5`, `cut(beat)` at the top of `src/Presentacion.tsx`). Current cuts: apertura beat 0, giro 12, menú 18, pagos 48, pantallas 62, backoffice 77, cierre 114, outro 123. The music plays under the whole video with fades.

Stills for review (one per section):

```
npx --no-install remotion still src/index.ts Presentacion out/stills/v4-01-apertura.png --frame=100
```

Privacy masks in the composition: the sidebar footer of every backoffice clip (owner name and email) is covered by a white mask at clip coordinates x 0..464, y 962..1080 of 1920x1080 (`FOOTER_MASK` in `Presentacion.tsx`) on `b1`–`b5`, `p2` and the `Cierre` laptop; in `p2` any order rows with names outside the invented list are also blurred at capture. The Mercado Pago checkout page is never recorded; the payment section uses a short transition between `p1a` and `p1b`.

The WhatsApp QR (`https://wa.me/5491165233919`) is generated once with `qrcode` (already in `mobile/node_modules`, no new dependency) with error correction Q and margin 4.

## Vertical reel (Instagram, TikTok, Stories)

`npm run render:reel-qr` renders `ReelQr` (`src/ReelQr.tsx`, focused on the QR menu; adds scene `r3-precio`) to `out/mostrador-reel-qr.mp4`, with the same format.

`npm run render:reel` renders the `Reel` composition (`src/Reel.tsx`) to `out/mostrador-reel.mp4`: 1080x1920, 30 s, H.264. It reuses the clips of the presentation video, shows the backoffice in its phone layout (scenes `r1-ordenes` and `r2-ventas`), keeps the top and bottom areas free for the app's own buttons, and has no QR because viewers are already on their phone.
