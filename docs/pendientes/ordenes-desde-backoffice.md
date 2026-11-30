# Pendiente: creación de órdenes desde el backoffice

Estado: implementada en backend, base de datos y app (HU-32 en `docs/funcional.md`), pendiente de validación final. Decisiones aprobadas; sin RF asignado.

## Objetivo

Que un cliente sin dispositivo digital no quede excluido: el empleado crea la orden por él desde el backoffice, con una vista reducida del catálogo.

## Situación actual

- Las órdenes solo nacen del autopedido del cliente (HU-19 y HU-20 en `docs/funcional.md`).
- `orders.status_changed_by` es `NULL` al crear porque el pedido lo crea un cliente anónimo (`docs/modelo-datos.md` 6.5).
- `source_screen_id` distingue el origen `qr` de `no_qr` en las métricas; hoy no hay forma de saber si una orden la cargó un empleado.
- El pedido solo dentro del local (HU-25) se valida con la ubicación del cliente.

## Alcance propuesto

- En el backoffice, acción "Nueva orden" para el local activo.
- Vista reducida del catálogo: categorías y productos disponibles en lista compacta, con búsqueda, cantidades y total; sin imágenes grandes ni pasos de navegación del autopedido.
- Datos opcionales del cliente (nombre y nota), igual que en el autopedido.
- Al confirmar se registra la orden con el mismo número consecutivo, las mismas reglas de precios y total calculado en el servidor (RNF-001), y aparece en el listado de órdenes.

## Reglas de alta (aprobadas)

- Mismas validaciones del autopedido: solo productos disponibles del local, de 1 a 50 unidades por producto, total calculado en el servidor. Se reutiliza la lógica existente.
- No aplica la verificación de ubicación de HU-25: quien carga la orden es el empleado, que ya está en el local.
- No se genera enlace de WhatsApp.

## Dependencia con métodos de pago

El cobro de estas órdenes se definió en `docs/pendientes/metodos-de-pago.md` (decisión "Cobro de órdenes cargadas desde el backoffice"): tras crear la orden, la misma pantalla ofrece "Cobrado en efectivo", "Cobrar con QR" (QR impreso del local) o "Cobrar después". Si esta tarea se implementa antes que pagos, la pantalla termina en el número de pedido y el cobro se agrega con pagos.

## Impacto

- Modelo de datos: columna `orders.created_by` (script SQL nuevo y `docs/modelo-datos.md`).
- Permisos: semilla de `orders:create` para `owner`, `employee` y `root` (`docs/api.md`, sección 12).
- Backend: endpoint autenticado de alta de orden que reutiliza la lógica del alta pública.
- Backoffice: pantalla de nueva orden con catálogo reducido y número de pedido destacado al confirmar.
- Métricas: origen `backoffice` derivado de `created_by`, para no mezclarlo con `no_qr`.

## Decisiones

| Decisión | Estado | Detalle |
| --- | --- | --- |
| Estado inicial de la orden | APROBADA | Nace en `generada`, igual que las del autopedido. No cambian las transiciones ni el listado. Se descartó `en_preparacion` porque haría depender el estado inicial del origen. |
| Identificación del pedido para el cliente | APROBADA | Al confirmar, el backoffice muestra el número de pedido en grande ("Pedido #123") y el empleado se lo comunica al cliente. Se descartó imprimir un comprobante porque requiere impresora en el local y más alcance. |
| Permiso para crear órdenes | APROBADA | Permiso nuevo `orders:create`, sembrado para `owner`, `employee` y `root` (regla vigente: todo permiso nuevo se otorga también a `root`). El empleado solo crea órdenes en sus locales asignados. Se descartó reutilizar el permiso de cambio de estado porque impediría otorgar uno sin el otro. |
| Registro del origen | APROBADA | Columna nueva `orders.created_by` (UUID, nula, FK `users`). Con valor, la orden se cargó desde el backoffice; nula, la creó un cliente anónimo. En métricas el origen se deriva: `backoffice` si `created_by` no es nulo, si no `qr` o `no_qr` según `source_screen_id`. Se descartó una columna `origin` explícita porque duplica el dato y puede contradecirse. |
