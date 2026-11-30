# Pendiente: métodos de pago (efectivo y Mercado Pago)

Estado: en curso: entrega 1 implementada (2026-11-30). Entregas 2 a 4 pendientes. Decisiones aprobadas; sin RF, estimación ni release asignado.

## Objetivo

Que cada orden registre cómo paga el cliente (efectivo o Mercado Pago) y si el pago está confirmado.

## Situación actual

- "Pagos en línea" está **fuera del alcance** del MVP (`docs/funcional.md`, sección 3; `docs/planificacion.md`, "Alcance y exclusiones"). Esta tarea reemplaza esa exclusión cuando se planifique.
- La orden (`orders`, `docs/modelo-datos.md` 6.5) suma en la entrega 1 el medio y el estado del pago, separados de `status` (`generada`, `en_preparacion`, `lista`, `entregada`, `cancelada`). Antes de esa entrega solo tenía estado, total y datos del cliente.
- El cobro ocurre en el local, fuera del sistema; la entrega 1 registra el cobro en efectivo, quién lo confirmó y el reembolso manual.

## Alcance propuesto

- El cliente elige el método de pago al confirmar el pedido en el autopedido.
- La orden guarda el método y el estado del pago, separado del estado de preparación (`status`).
- Dos formas de cobrar con Mercado Pago:
  - **Checkout online**, para pedidos del catálogo público: el cliente paga desde su celular antes de volver al sitio.
  - **QR del local (cobro presencial)**, para pedidos cargados desde el backoffice (`docs/pendientes/ordenes-desde-backoffice.md`): el empleado genera el pedido de cobro y el cliente escanea el QR fijo de Mercado Pago del local; la app de Mercado Pago ya muestra el monto, el cliente no lo ingresa.

## Verificado en la documentación de Mercado Pago

- QR presencial: Mercado Pago modela sucursales (`stores`) y cajas (`pos`); cada caja tiene un QR. Con la API de órdenes (`POST /v1/orders`, `type: qr`, modo `static`) la orden de cobro se asigna al QR fijo de la caja y el cliente ve el monto al escanear. La orden de cobro vence (15 minutos por defecto, configurable) y se puede cancelar antes del pago. También existe un modo `dynamic` (un QR por cobro) y uno `hybrid` (ambos).
- OAuth: Mercado Pago ofrece el flujo `authorization_code` para que una aplicación opere en nombre de un vendedor. El vendedor inicia sesión en Mercado Pago y autoriza; la plataforma recibe un `access_token` (vigencia 180 días) y un `refresh_token` para renovarlo sin intervención del vendedor (requiere el alcance `offline_access`). Recomienda PKCE. El vendedor puede revocar la autorización desde su cuenta.
- Reembolsos: la API (`POST /v1/orders/{id}/refund`) resuelve el reembolso en el momento (la orden pasa a `refunded`) o responde error; lo que demora es la acreditación al cliente (resumen de tarjeta según el banco emisor, o su cuenta de Mercado Pago). Puede fallar si el comercio no tiene saldo disponible o si venció el plazo (180 días en general; la referencia del QR presencial indica 90).
- Fuentes: `mercadopago.com.ar/developers/es/docs/qr-code/payment-processing`, `.../qr-code/create-store-and-pos`, `.../security/oauth/creation`, `.../security/oauth/renewal`, `.../checkout-pro-orders/refunds-cancellations`, `.../reference/in-person-payments/point/orders/refund-order/post`.

## Decisiones

| Decisión | Estado | Detalle |
| --- | --- | --- |
| Momento de registro de la orden con Mercado Pago | APROBADA | La orden se registra antes del pago, en `generada` y con pago pendiente; se confirma cuando Mercado Pago notifica el pago aprobado. Mismo modelo para todos los métodos. Una orden abandonada queda con pago pendiente y el empleado puede cancelarla. Se descartó registrarla solo al aprobarse porque requiere guardar el carrito aparte y dos caminos de alta. |
| Cobro con QR del local para órdenes del backoffice | APROBADA | Pedido por el usuario. Detalle en las decisiones "QR por local", "Modo del QR" y "QR de locales nuevos". |
| Conexión de la cuenta de Mercado Pago | APROBADA | OAuth (`authorization_code`, con PKCE). La plataforma guarda los tokens del comercio cifrados y renueva el `access_token` antes de su vencimiento. Se descartó pegar la clave de API a mano: exige al comerciante usar el panel de desarrolladores y la clave da acceso total a su cuenta. |
| Activación de medios de pago | APROBADA | El admin del comercio tiene una vista para activar o desactivar cada medio de pago. Debe quedar al menos uno activo. Activar Mercado Pago inicia el flujo OAuth; el medio queda activo solo si la autorización termina bien. |
| Alcance de la configuración | APROBADA | Por comercio: un estado por medio de pago y una sola cuenta de Mercado Pago conectada para todos sus locales. Para el QR, cada local se registra como sucursal dentro de esa cuenta. Se descartó la configuración por local porque multiplica OAuth, tokens y la regla de al menos un medio activo. |
| Pérdida de conexión con Mercado Pago | APROBADA | Si la autorización se revoca o falla la renovación del token, Mercado Pago queda "desconectado": sigue activo en la configuración pero no se ofrece al cliente, y el backoffice muestra al admin un aviso para reconectar. Al reconectar vuelve a ofrecerse sin otro paso. Si era el único medio activo, el pedido se registra igual con pago pendiente y se cobra en el local. Se descartaron bloquear los pedidos (pérdida de ventas) y desactivarlo automáticamente (puede dejar al comercio sin medios activos). |
| QR por local | APROBADA | Una caja de Mercado Pago (un QR) por local. Al activar Mercado Pago se crean automáticamente una sucursal y una caja por cada local activo; el QR se descarga desde el backoffice para imprimirlo. Un solo cobro pendiente por local a la vez: el backoffice no permite generar otro hasta que se pague, venza o se cancele. Se descartó gestionar varias cajas por local por el alcance extra. A verificar en el entorno de pruebas: qué responde Mercado Pago si se asigna una segunda orden a una caja con una pendiente. |
| Modo del QR | APROBADA | Estático (`config.qr.mode = static`): la orden de cobro se asigna al QR impreso de la caja del local. Se descartaron híbrido (QR extra en pantalla como respaldo, no requerido) y dinámico (no usa el QR del local). |
| QR de locales nuevos | APROBADA | Con Mercado Pago conectado, al dar de alta un local se crean su sucursal y su caja automáticamente. Si Mercado Pago falla, el alta del local no falla: el local queda "sin QR" y el admin ve la acción "Generar QR" para reintentar. Se descartó la generación manual en cada local porque es fácil de olvidar. |
| Elección del medio de pago por el cliente | APROBADA | Al pagar, el cliente elige entre los medios activos. Si hay uno solo activo, no se muestra la pantalla de selección y se usa ese. |
| Cancelación de órdenes pagadas y reembolsos | APROBADA | Reembolso manual con registro interno. Una orden pagada siempre se puede cancelar; su pago pasa a "a reembolsar" y el diálogo informa el monto a devolver. El empleado devuelve el dinero (efectivo en mano; Mercado Pago desde su cuenta) y lo marca "Reembolsado" en el backoffice, que registra quién, cuándo y el monto. Métricas: total reembolsado y órdenes pendientes de reembolso. Se descartó el reembolso automático por ahora porque puede fallar por saldo insuficiente o plazo vencido y trabar al empleado; puede agregarse después sobre este mismo modelo. |
| Cobro de órdenes cargadas desde el backoffice | APROBADA | Primero se crea la orden y luego, en la misma pantalla, junto a "Pedido #123", se ofrecen los medios activos: "Cobrado en efectivo" (confirma el pago a nombre del empleado), "Cobrar con QR" (asigna el cobro al QR impreso del local; la pantalla muestra solo un estado de espera con el monto y cambia a "Pagado" cuando Mercado Pago confirma; se puede cancelar y se libera si vence) y "Cobrar después" (pago pendiente, se cobra desde el listado). No se muestra ningún QR en pantalla. Se descartó elegir el método antes de confirmar porque un cobro fallido dejaría la orden con un método no usado. |

## Decisiones de implementación (D1-D15)

Aprobadas el 2026-11-29/30 junto con el diseño de `diseno-mercado-pago.md` y el contrato de la entrega 1. Rigen la implementación por entregas.

| ID | Decisión | Estado | Detalle |
| --- | --- | --- | --- |
| D1 | Orders API de Mercado Pago para checkout online y QR | APROBADA | Se usa la Orders API (`POST /v1/orders`) para el checkout online y el cobro por QR; no la Preferences API. |
| D2 | Sin SDK de Mercado Pago | APROBADA | Las llamadas se hacen con `fetch` y el cifrado con `node:crypto`; no se agrega la dependencia del SDK. |
| D3 | `POST /webhooks/mercadopago` sin `X-Tenant-Slug` | APROBADA | La ruta queda exenta en el middleware; el tenant se resuelve por `user_id` y la firma es obligatoria. |
| D4 | Vuelta del OAuth en el backoffice web | APROBADA | La página de vuelta del backoffice envía `code` y `state` autenticados al backend. |
| D5 | Mercado Pago caído al confirmar un pedido online | APROBADA | La orden queda con pago pendiente y se cobra en el local; no se pierde la venta. |
| D6 | Vencimiento del checkout y cancelación | APROBADA | El checkout vence a los 30 minutos; cancelar la orden cancela el cobro de Mercado Pago; un pago aprobado sobre una orden cancelada pasa a "a reembolsar". |
| D7 | WhatsApp y estado público del pago | APROBADA | El WhatsApp se ofrece al volver del checkout con el estado del pago; hay un endpoint público de estado de pago por `order_id`. |
| D8 | Renovación del token al usarlo | APROBADA | Se renueva al usar el token, sin tareas programadas; si falla, Mercado Pago queda desconectado. |
| D9 | Clave de cifrado de tokens | APROBADA | `MP_TOKENS_KEY` en variable de entorno y cifrado AES-256-GCM. |
| D10 | Órdenes anteriores a la funcionalidad | APROBADA | Quedan con `payment_status` `NULL`, fuera de las métricas de pago y sin acciones de pago; se confirmó que son de desarrollo. |
| D11 | Desactivar Mercado Pago | APROBADA | Borra la conexión y los tokens; reactivar repite OAuth. |
| D12 | Permisos de pagos | APROBADA | `payments:manage` (root, owner); efectivo, QR y reembolso con `orders:update`. |
| D13 | Medios activos como columnas del comercio | APROBADA | `tenants.cash_enabled` (default `true`) y `tenants.mercadopago_enabled` (default `false`), con al menos uno activo. |
| D14 | `payment_method` opcional en el alta pública | APROBADA | Si falta y hay un solo medio ofrecido, se usa ese; si hay varios, 400. |
| D15 | "Cobrar después" en el backoffice | APROBADA | Deja `payment_method` en `NULL` hasta que se cobra. |

## Regla de pago confirmado

| Método | Cuándo queda confirmado | Quién lo confirma |
| --- | --- | --- |
| Efectivo | Cuando el empleado cobra en caja | El empleado, marcándolo en el backoffice |
| Mercado Pago | En el momento del cobro | Mercado Pago, al notificar el pago aprobado al backend |

- Un pago confirmado no se vuelve a confirmar (la notificación de Mercado Pago puede llegar repetida: el proceso debe ser idempotente).
- Se registra cuándo se confirmó y, en efectivo, qué usuario lo confirmó.

## Impacto

- Modelo de datos (script SQL nuevo y `docs/modelo-datos.md`): medios de pago activos por comercio; conexión de Mercado Pago por comercio (tokens cifrados, vencimiento, estado conectado/desconectado); sucursal y caja de Mercado Pago por local; datos de pago de la orden (método, estado pendiente/confirmado/a reembolsar/reembolsado, quién y cuándo confirmó o reembolsó, referencias de Mercado Pago).
- Backend: alta de orden con método de pago; OAuth con Mercado Pago (inicio, callback, renovación); alta de sucursales y cajas; checkout online y orden de cobro QR; notificaciones de Mercado Pago con validación de firma e idempotentes; endpoints del backoffice para configurar medios, confirmar cobro en efectivo, cancelar con reembolso pendiente y marcar reembolsado, con sus permisos.
- Autopedido: selección del método (omitida si hay uno solo) y, con Mercado Pago, redirección al checkout y regreso.
- Backoffice: vista de medios de pago con aviso de desconexión; descarga del QR por local y acción "Generar QR"; estado del pago en el listado y detalle de órdenes; acciones "Cobrado", "Cobrar con QR" y "Reembolsado".
- Mensaje de WhatsApp: incluir el método de pago.
- Métricas: desglose por método de pago, total reembolsado y órdenes pendientes de reembolso.
- Configuración: credenciales de la aplicación de Mercado Pago de la plataforma (`client_id`, `client_secret`) por entorno, fuera del repositorio.
- Nueva dependencia (SDK de Mercado Pago) sujeta a aprobación; alternativa: llamadas HTTP directas.

## Pendiente de verificar en el entorno de pruebas

- Qué responde Mercado Pago si se asigna una segunda orden de cobro a una caja con una pendiente.

