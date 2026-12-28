# Video de presentacion v4

## Objetivo
Rehacer el video promocional (1080p, 30 fps, 71.37 s = 2141 cuadros, `promo/ai/musica.mp3`) para duenos de locales, con la misma grilla de beats y el mismo estilo visual (marcos de celular, notebook y TV, callouts y tema), grabado contra la app local (`http://localhost:8081`, API `http://localhost:3000`, `unpilar/cafeteria`).

## Alcance
- Capturas Playwright contra la app local con rutas por path: menu `/unpilar/cafeteria` y backoffice `/admin` (tenant por `X-Tenant-Slug`).
- Credenciales solo por `promo/.env` (git-ignored), cargado con `node --env-file-if-exists=.env`; nunca se imprimen ni se guardan en archivos.
- Se permite crear pedidos; no se modifican ni borran productos, precios, tema, medios de pago, pantallas ni empleados. En editores nunca se presiona guardar ni publicar.
- Composicion Remotion v4 anclada a los beats de la musica, con placeholders "FALTA CLIP" para clips ausentes y bloqueo del render final si queda alguno.
- QR de WhatsApp generado con la libreria `qrcode` ya instalada en `mobile/` (sin dependencias nuevas).

## Guion
1. Apertura IA: "¿Cuanto tiempo pasa tu cliente esperando?".
2. Giro: "Que no sea tiempo perdido.".
3. Menu digital (celular, ~16 s): "Tu menu, con tu marca" / "Combos y extras que suman al ticket" / "Pedi sin hacer fila".
4. Pagos (~8 s, celular a la izquierda y notebook a la derecha): "Paga desde el celular" -> "Vos lo ves al instante" -> "La plata va directo a tu cuenta". Nunca se muestra el checkout de Mercado Pago; transicion corta entre p1a y p1b.
5. Pantallas (~8 s): `ai/tv.mp4` breve + clip real `t2-player`: "Tus pantallas tambien venden".
6. Backoffice (~20 s, notebook): "Pedidos y cobros en un solo lugar" / "Promos que se activan solas por dia y horario" / "Cambia el look de tu menu en minutos" / "Toma pedidos tambien en el mostrador" / "Mira cuanto vendes y como te pagan".
7. Cierre: collage "Tu local vende mas, con menos espera." y outro con logo, boton "Pedi tu demo", "WhatsApp +54 9 11 6523-3919" y QR a `https://wa.me/5491165233919`. Sin `mostrador.io`.

## Restricciones
- No se modifica la app (`mobile/`, `backend/`).
- No se tocan `docs/bmc/`, ramas, commits ni servidores.
- No se lee ni imprime `.env`; solo lo carga Node.
- `npm run scenes:pago` requiere al usuario en el teclado y no se ejecuta por el agente.

## Tareas
- [x] T1 Capturas publicas y de backoffice (ruta: delegado, `promo/capture/`). `m1-menu`, `m2-pedido`, `b1-ordenes`, `b2-precio`, `b3-apariencia`, `b4-mostrador`, `b5-ventas` grabadas en `promo/scenes/mp4/`; `t2-player` se conserva y reutiliza su archivo existente. Escenas retiradas: `t1-vincular`, `b3-pantallas`, `b4-equipo`, `b5-qr`. `orders:demo` ejecutado una vez: 16 pedidos creados y 6 cobrados en efectivo.
- [x] T2 Composicion Remotion v4 (ruta: delegado, `promo/src/`). Grilla de beats v3; secciones apertura 0, giro 12, menu 18, pagos 48, pantallas 62, backoffice 77, cierre 114, outro 123; 2141 cuadros. Placeholders "FALTA CLIP" y chequeo previo al render. Mascara del pie de sesion (nombre/email) en clips de backoffice y collage.
- [x] T3 QR de WhatsApp y scripts de apoyo (ruta: inline). `ai/whatsapp-qr.svg` generado con `qrcode` de `mobile/`; `scripts/check-media.mjs` falla el render si faltan clips.
- [x] T4 Stills y revision visual (ruta: inline). Stills `promo/out/stills/v4-*.png` por seccion; `tsc --noEmit` OK; clips `m1`/`m2` sin spinners ni imagenes vacias.
- [x] T5 Escena de pago (ruta: usuario al teclado). `npm run scenes:pago` grabo `p1a-elegir`, `p1b-pagado` y `p2-pago` del pedido #46 con la cuenta de prueba de Mercado Pago.
- [x] T6 Render final. `npm run render`: 2141 cuadros (71.37 s), 1080p, revisado con hojas de cuadros.
- [x] T7 Version vertical para redes (ruta: inline, `promo/src/Reel.tsx`). `npm run render:reel`: 900 cuadros (30 s), 1080x1920, textos orientados a la venta y cierre sin QR.
- [x] T8 Reel con foco en el menu QR (ruta: inline, `promo/src/ReelQr.tsx`). `npm run render:reel-qr`: 900 cuadros (30 s), 1080x1920; escena nueva `r3-precio` con el guardado bloqueado.

## Progreso
- Rama `feat/video-presentacion-v4`.
- `promo/.env` existe (git-ignored) con credenciales del backoffice y, opcionalmente, usuario de prueba de Mercado Pago; nombres documentados en `promo/README.md`.
- `b2-precio` completa el formulario en pantalla con una fecha "Hasta" futura (31/01/2027) sin guardar: el cartel "Vencido" desaparece y queda el aviso "Cambios sin guardar"; se verifico por API que los precios del producto no cambiaron.
- `b5-ventas` usa el rango de 30 dias: totales primero y luego el desglose de Medios de pago (Efectivo y Mercado Pago); se vuelve a grabar despues de la corrida de pago.
- Contenido de `t2-player`: pantalla real de Cafeteria - Unpilar; no se volvio a grabar.
