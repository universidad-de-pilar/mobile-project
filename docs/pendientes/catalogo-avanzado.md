# Pendiente: catálogo avanzado

Estado: planificación con decisiones transversales aprobadas. F1 implementada, revisada y commiteada (`9b2919d`); F2 implementada, revisada y commiteada en backend `0e5abe2`, mobile `ce04c5a` y docs `7344263`; F3 implementada, revisada y commiteada en backend `bb3d418`, mobile `6aa2a8f` y docs `0707dfd`; F4 implementada, revisada y commiteada en backend `514c5c8`, mobile `6567b7c`, `522f587` y docs `c7a0a8a`; F4.1 implementada, revisada y commiteada en backend `386e943`, mobile `5c0338f` y docs `0ad52f6`; F5 implementada y revisada en las cuatro entregas (E1 script `019` y backend; E2 backoffice mobile; E3 autopedido mobile; E4 documentación), sin commitear, pendiente de validación del usuario. F4.1 enmienda F4-D-1 (el orden de categorías del catálogo público es por menú) y F4-D-3 (la composición de categorías del menú vive en `menu_categories`). F5 implementa D8 completo (líneas jerárquicas en `order_items`) y deja `line_type = 'combo_child'` reservado para F6, sin enmendar decisiones transversales. Sin RF, estimación en horas ni release asignado. Este documento fija objetivo, alcance, fases y decisiones abiertas; cada fase pasa después por análisis, diseño y aprobación antes de tocar código.

## Objetivo

Que el catálogo modele lo que un comercio gastronómico necesita para vender: precios configurables y condicionales, variantes, modificadores, combos, disponibilidad por día y horario, etiquetas y menús compartidos entre locales.

## Situación actual (verificada antes de F1, F2 y F3)

- `products` (`backend/src/products/domain/product.entity.ts`): un solo `price`, un solo `category_id`, `is_available`, `sku` y `gluten_free`. Cuelga del local (`store_id`).
- `categories` (`backend/src/categories/domain/category.entity.ts`): plana, sin jerarquía ni horarios. Cuelga del local (`store_id`).
- El catálogo es por local por decisión de R1 (`docs/modelo-datos.md`, sección 3). El SKU, en cambio, ya es único por tenant (`docs/testing.md`).
- `order_items` es plano: `product_id`, `product_name`, `unit_price`, `quantity` (SMALLINT, de 1 a 50) y `line_total` generado. No admite opciones elegidas ni líneas hijas.
- Consumidores del precio y de la línea del pedido: `orders/application/place-order.ts` (recalcula precios en el servidor, RNF-001), el mensaje de WhatsApp (`orders/domain/whatsapp-message.ts`), el checkout de Mercado Pago (`payments/application/create-mercadopago-checkout.use-case.ts`), el carrito y la tarjeta del autopedido y el editor de productos del backoffice (`mobile/`).
- `stores` no tiene zona horaria.

Retrato previo a las fases: F1 eliminó `gluten_free` y agregó `tags`/`product_tags`; F2 agregó `stores.timezone`, `product_availability_slots` y `category_availability_slots`; F3 agregó `product_prices` y `product_price_slots` para los precios condicionados y dejó `products.price` como precio base; F4 movió `products`/`categories` al tenant (sin `store_id`, `is_available` ni `sort_order`) y agregó `menus`, `menu_stores`, `menu_items` y `product_store_sold_out`; F4.1 agregó `menu_categories` (orden y nombre propio de categoría por menú); F5 agregó `option_groups`, `options` y `product_option_groups` (variantes y modificadores reutilizables) y convirtió `order_items` en jerárquico con líneas padre e hijas, con `combo_child` reservado para F6. El resto de los puntos sigue siendo el punto de partida del plan.

## Alcance

Incluido (confirmado por el usuario):

| Bloque | Contenido |
| --- | --- |
| Etiquetas y alérgenos | Reemplazan y generalizan `gluten_free` (vegano, vegetariano, picante, sin TACC, nuevo, etc.). |
| Disponibilidad | Por producto y por categoría, según días de la semana y franjas horarias. |
| Precios | El precio **base** sigue en `products.price` (F3-D-1); los precios **condicionados** por fechas (desde y hasta) y horario (días y franja) viven en `product_prices`, con sus franjas en `product_price_slots`. Cubre el promocional (con fechas) y el de horario (happy hour). |
| Menús | Se crean a nivel tenant y se asocian a uno o más locales del tenant. |
| Variantes o tamaños | Chica, mediana, grande; cambian el precio base. |
| Modificadores | Grupos con mínimo, máximo, obligatorio, selección única o múltiple, recargo, opción por defecto, cantidad por opción y opción para quitar ingredientes. Reutilizables entre productos. |
| Combos | Fijo (cerrado, el precio lo lleva el combo), configurable (slots con opciones y recargo por opción premium) y upgrade (agrandar por un adicional). |
| Hijos de combo | Con cantidad, recargo y sus propios modificadores. |

Excluido:

- Modificadores anidados (una opción que abre otro grupo).
- Combo mitad y mitad.
- Tipos de precio (por ejemplo `PRECIO_FINAL` y `PRECIO_SIN_IVA`) y la configuración de varios precios visibles en la tarjeta. Quitado por el usuario; puede volver más adelante sobre la tabla de precios.
- Venta por peso o unidad de medida (cantidad no entera). Quitada por el usuario por el momento. Si vuelve, considerar primero presentaciones fijas como variantes (1/4 kg, 1/2 kg, 1 kg); el peso libre choca con el pago online anticipado, porque el peso real se conoce al pesar.
- Precio por canal y precio abierto.
- Subcategorías, producto en varias categorías.
- Estación de cocina, alícuota de IVA y costo del producto.
- Control de stock.
- Promociones (2x1, descuentos, combos automáticos): módulo propio, fuera de este documento.

## Fases (de menor a mayor esfuerzo)

El tamaño es relativo (S, M, L, XL) y preliminar; la estimación en horas sale del análisis de cada fase. El orden respeta el esfuerzo salvo donde una dependencia lo impide.

| Fase | Contenido | Tamaño | Depende de | Toca pedidos |
| --- | --- | --- | --- | --- |
| F1 | Etiquetas y alérgenos | S | | No |
| F2 | Disponibilidad por días y horarios (producto y categoría) | S-M | | Sí: validar disponibilidad al crear el pedido |
| F3 | Precios condicionados con fechas y horario (el base sigue en `products.price`) | M | F2 (misma forma de días y franja) | Sí: precio vigente al crear el pedido |
| F4 | Menús por tenant asociados a locales | L | Decisión D2 | Indirecto: catálogo público |
| F4.1 | Orden, nombre y composición de categorías por menú | S-M | F4 | No |
| F5 | Variantes y modificadores (grupos de opciones) | L-XL | F3 | Sí: líneas con opciones |
| F6 | Combos y sus hijos | XL | F5 | Sí: líneas jerárquicas |

Notas del orden:

- F2 va antes que F3 para que el horario del precio use la misma forma de días y franja que la disponibilidad.
- F3 agrega los precios condicionados en `product_prices` y deja el `price` actual como base, para que el catálogo y los pedidos sigan funcionando igual.
- F4 no es grande por pantallas sino porque obliga a mover el catálogo del local al tenant (D2). Con D2 aprobada, F1 a F3 se diseñan ya sobre productos y categorías del tenant, aunque la migración de datos se implemente en F4.
- F5 y F6 comparten el cambio de `order_items`; F6 reutiliza el modelo de F5.

## Diagrama de dependencias

```mermaid
flowchart LR
    F1[F1 Etiquetas]
    F2[F2 Disponibilidad] --> F3[F3 Precios con fechas y horario]
    F3 --> F5[F5 Variantes y modificadores]
    D2{{D2 Dueño del catálogo}} --> F4[F4 Menús]
    F5 --> F6[F6 Combos]
```

## Decisiones

| ID | Decisión | Estado | Recomendación y motivo |
| --- | --- | --- | --- |
| D1 | ¿Combos e hijos de combo son productos o entidades aparte? | APROBADA | Productos. El combo es un producto de tipo combo y sus hijos son productos existentes referenciados. Así comparten precios, disponibilidad, etiquetas, imagen, menús y carrito sin duplicar reglas. Un hijo que no se vende suelto simplemente no se incluye en el menú. Alternativa: entidad `combo` propia; más simple de leer al principio pero duplica precio, disponibilidad y etiquetas. |
| D2 | ¿Dónde vive el catálogo: local o tenant? | APROBADA | Productos y categorías pasan del local al tenant; el menú elige qué productos se ofrecen y se asocia a locales. Implica migrar datos de varios locales y cambiar el contrato del API. D10 lo resolvió: lo único que se conserva por local es "agotado" (F4-D-1). |
| D10 | ¿Qué se conserva por local con el catálogo en el tenant? | APROBADA | Resuelta por F4-D-1: lo único por local es "agotado" (`product_store_sold_out`; ausencia de fila = disponible). El catálogo pasa al tenant y se ofrece por menú; los productos y categorías repetidos se migran sin fusionar (mismo `product_id`/`sku`) y la migración aborta si dos categorías de un tenant comparten nombre (F4-D-2). |
| D3 | Precios en tabla aparte (solo los condicionados; el base sigue en `products.price`), sin tipos de precio | APROBADA | Un producto tiene un precio base y varios condicionados; cada condicionado con fechas y horario opcionales, simplificado. Se descartaron por ahora los tipos de precio y los varios precios visibles en la tarjeta. |
| D4 | ¿Qué precio se cobra cuando varios aplican al mismo momento? | APROBADA | Cada producto tiene un único precio base (sin fechas ni horario, obligatorio). Los precios con fechas u horario no pueden superponerse entre sí (se valida al guardar). En cada momento se cobra el condicionado que aplica; si ninguno aplica, el base. La tarjeta muestra ese mismo precio. Alternativa: un campo de prioridad; más flexible, pero menos predecible para el comercio. |
| D5 | Etiquetas: lista cerrada o definidas por cada tenant | APROBADA | Híbrida: lista cerrada de plataforma guardada en tabla, con códigos estables, metadatos enviados en el catálogo público y sin CRUD por tenant por ahora. Detalle y valores por defecto en `docs/pendientes/catalogo-avanzado-f1-analisis.md`. |
| D6 | Zona horaria para disponibilidad y precio por horario | APROBADA (implementada en F2) | Zona horaria IANA por local (columna nueva en `stores`, agregada por el script `015`), con `America/Argentina/Buenos_Aires` por defecto. Se descartó una zona única por tenant porque falla con locales en distintas zonas. |
| D7 | Cantidad decimal en el pedido para venta por peso | RECHAZADA | La venta por peso queda fuera de alcance por el momento; `order_items.quantity` sigue entera de 1 a 50. |
| D8 | Forma de `order_items` con opciones y combos | APROBADA | Líneas padre e hijas en la misma tabla: cada opción elegida y cada hijo de combo es una línea que apunta a su línea padre, con snapshot de nombre y precio. El total es la suma de todas las líneas; los pedidos viejos quedan como líneas sin hijas. Se diseña completo en F5 (opciones y combos) para cambiar `order_items` una sola vez. Afecta la inserción del pedido, el backoffice, WhatsApp, Mercado Pago y métricas. Se descartó guardar las opciones como JSON en la línea padre porque complica las métricas y oculta reglas de precio. |
| D9 | Promociones fuera del catálogo | APROBADA | Módulo propio posterior; no se mezcla con la tabla de precios. |

## Impacto esperado (a confirmar en el análisis)

- Base de datos: tablas nuevas de etiquetas, franjas, precios por producto (con fechas y horario), menús, grupos de opciones y componentes de combo; cambios en `products`, `categories`, `order_items` y posiblemente `stores`. Scripts SQL idempotentes como el resto (`docs/modelo-datos.md`, sección 8).
- API: cambia la forma del producto (`docs/api.md`), el catálogo público y el body de creación del pedido. Es un cambio de contrato con consumidores en web y backoffice.
- Pedidos: recálculo de precios en el servidor (RNF-001) con opciones, combos, precio vigente y disponibilidad; mensaje de WhatsApp y checkout de Mercado Pago.
- Autopedido: tarjeta con el precio vigente, hoja de detalle con opciones y combos, carrito con líneas compuestas.
- Backoffice: editor de producto, editor de precios del producto, etiquetas, franjas, grupos de opciones, combos y menús.
- Rendimiento: el catálogo público suma joins; vigilar el presupuesto de `perf/README.md` y el `ETag` actual.

## Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Diseñar F1 a F3 sobre el catálogo por local y migrarlo en F4 | Retrabajo de datos y contrato | D2 aprobada antes del diseño; las tablas nuevas de F1 a F3 cuelgan de `product_id` y `category_id`, no de `store_id`, para que la migración de F4 no las toque |
| Cambiar `order_items` dos veces (F5 y F6) | Dos migraciones y dos cambios de contrato | Diseñar D8 completo (opciones y combos) en F5 aunque los combos se implementen en F6 |
| Pérdida de integridad del total con precios condicionales | Cobro incorrecto | El servidor sigue siendo la única fuente del precio; pruebas de precio vigente en bordes de franja y vigencia |
| Pedidos históricos ilegibles tras el cambio | Reportes y métricas rotos | Las líneas guardan snapshot completo; los pedidos viejos quedan como líneas simples |

## Próximo paso

Análisis de F6 (combos y sus hijos). F1 está implementada, revisada y commiteada (`9b2919d`); F2 está implementada, revisada y commiteada en backend `0e5abe2`, mobile `ce04c5a` y docs `7344263`; F3 está implementada, revisada y commiteada en backend `bb3d418`, mobile `6aa2a8f` y docs `0707dfd`; F4 está implementada, revisada y commiteada en backend `514c5c8`, mobile `6567b7c`, `522f587` y docs `c7a0a8a`; F4.1 está implementada, revisada y commiteada en backend `386e943`, mobile `5c0338f` y docs `0ad52f6`; F5 está implementada y revisada en las cuatro entregas (E1 script `019` y backend; E2 backoffice mobile; E3 autopedido mobile; E4 documentación), sin commitear, pendiente de validación del usuario. Las decisiones transversales (D1, D2, D3, D4, D6, D8) están aprobadas; D5 se aprobó en F1, D6 se implementó en F2, D8 se completó en F5 y D10 se resolvió en F4. El análisis de F6 debe partir de la sección "Temas a evaluar en el análisis de F6" de este documento (agotado y disponibilidad de los hijos, estación de cocina, alícuota de IVA por producto, nota libre por línea, modalidad de entrega, productos sugeridos, IDs externos y restricción de edad o tiempo de preparación), resolver o descartar cada tema de forma explícita y cubrir los combos fijo, configurable y upgrade con hijos que reutilizan `line_type = 'combo_child'`, `product_id`, recargo, cantidad y profundidad 2 sin otra migración de `order_items`.
