# Catálogo avanzado, F3: diseño de precios con fechas y horario

Estado: implementado y revisado en las entregas 1 a 3, sin commitear; pendiente de validación del usuario. El análisis está en `docs/pendientes/catalogo-avanzado-f3-analisis.md` (decisiones F3-D-1 a F3-D-7 aprobadas, F3-N1 rechazada) y el plan general en `docs/pendientes/catalogo-avanzado.md`. Reutiliza la forma de franjas, helpers y componentes de F2 (`docs/pendientes/catalogo-avanzado-f2-diseno.md`), que ya está implementado y commiteado (backend `0e5abe2`, mobile `ce04c5a`).

## 1. Objetivo y alcance

Agregar precios condicionados a un producto: un precio base (que sigue viviendo en `products.price`) y una lista de precios condicionados por fechas y/o horario. Cada condicionado tiene monto, fechas inclusivas `[from, to]` (opcionales, `NULL` = abierto) y franjas horarias con la forma de F2 (opcionales, `[]` = todo el día). En cada momento se cobra el condicionado que aplica; si ninguno, el base. El servidor sigue siendo la única autoridad del cobro (RNF-001); el cliente evalúa el vigente con su reloj para mostrar.

### Incluido

- Tablas `product_prices` y `product_price_slots` (de `product_id` + `tenant_id`, nunca `store_id` por D2) en el script `016`.
- `prices` en el producto, en `POST`/`PATCH /products` y en el catálogo público.
- Pedido (alta pública y backoffice): `unit_price` es el precio vigente al crear el pedido; los precios del body se siguen descartando.
- Backoffice: sección "Precios" en el editor (base + condicionados con monto, fechas y franjas), validación local de solape, badge "Vencido"; listado con el base; alta de órdenes con el precio vigente.
- Autopedido: tarjeta, hoja, carrito y confirm muestran el vigente; el carrito reevalúa `priceCents` (incluido el persistido en `localStorage`); sin bloqueo de Confirmar por cambio de precio.
- Helpers puros compartidos (backend) y espejo (mobile), con tests cruzados.

### Excluido

- Migrar `products.price` a la tabla nueva: el base sigue en `products.price` (F3-D-1), sin backfill.
- Tipos de precio y varios precios visibles en la tarjeta (D3/D4, fuera de alcance).
- Filtros u orden por precio en el backoffice (no hay superficie que los pida).
- Cambios a `order_items`, WhatsApp, Mercado Pago o métricas: siguen usando el snapshot de `unit_price`/`orders.total` (`orders/domain/whatsapp-message.ts:53`, `payments/application/create-mercadopago-checkout.use-case.ts:73`, `metrics/infraestructure/postgre-metrics.repository.ts:49,54`). D8 se diseña en F5.
- Precio por canal, precio abierto, promociones (D9).

## 2. Decisiones

Las siete decisiones de fase están resueltas en el análisis (F3-D-1 a F3-D-7). En resumen: el base sigue en `products.price`; fechas inclusivas `[from, to]` en la zona IANA del local con `NULL` abierto; topes 20 precios y 10 franjas por precio (400); dos precios solapan si sus fechas se intersecan y sus ventanas de tiempo se cruzan; el cliente evalúa con su reloj (60 s y al enfocar); `price` base + `prices: []` con reemplazo de conjunto; 422 `INVALID_PRICE`/`PRICE_OVERLAP`/`INVALID_SLOT` y `SELECT ... FOR UPDATE`; sección "Precios" en el editor.

Las decisiones **nuevas** de este diseño (F3-N2 y F3-N3) están en la sección 10, con alternativas y recomendación.

## 3. Modelo de datos

### 3.1 `product_prices`

Precios condicionados. El base no se duplica: sigue en `products.price NUMERIC(12,2) NOT NULL CHECK (price > 0)` (`database/scripts/001_schema.sql:117`). "Sin condicionados = solo el base" se modela con ausencia de filas.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `price_id` | UUID | no | `gen_random_uuid()` | PK |
| `product_id` | UUID | no | | FK `products(product_id) ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `amount` | NUMERIC(12,2) | no | | CHECK `amount > 0` |
| `valid_from` | DATE | sí | | `NULL` = abierto desde siempre |
| `valid_to` | DATE | sí | | `NULL` = abierto hasta siempre |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

CHECKs nombrados: `ck_product_prices_amount` (`amount > 0`) y `ck_product_prices_dates` (`valid_from IS NULL OR valid_to IS NULL OR valid_from <= valid_to`). Índice `ix_product_prices_product (product_id)`.

### 3.2 `product_price_slots`

Espejo de `product_availability_slots` (`database/scripts/015_availability_slots.sql:10-31`), colgando de `price_id` en lugar de `product_id`. Sin filas = el precio aplica todo el día en sus fechas.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `price_slot_id` | UUID | no | `gen_random_uuid()` | PK |
| `price_id` | UUID | no | | FK `product_prices(price_id) ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `days` | SMALLINT | no | | CHECK `days BETWEEN 1 AND 127` |
| `start_time` | TIME | no | | CHECK combinado `end_time > start_time` |
| `end_time` | TIME | no | | ídem; admite `TIME '24:00:00'` |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

CHECK nombrado: `ck_product_price_slots_schedule` (`days BETWEEN 1 AND 127 AND end_time > start_time`). Índice `ix_product_price_slots_price (price_id)`.

`tenant_id` se repite en ambas tablas para cumplir RNF-012 (aislar sin join al dueño), no para seleccionar filas (`product_id`/`price_id` son UUID únicos por fila). No hay `store_id` (D2: no se tocan cuando el catálogo pase al tenant en F4).

### 3.3 Script `016`

`database/scripts/016_product_prices.sql`: crea las dos tablas, sus índices y `COMMENT ON` repetibles. Usa `CREATE TABLE IF NOT EXISTS` y `CREATE INDEX IF NOT EXISTS`; no edita ningún script anterior (el runner compara checksum, `backend/scripts/db/plan-scripts.ts:9-25`) y no siembra datos. DDL completo en la sección 3.4. No toca `products`.

### 3.4 Script `016` completo

```sql
-- precios condicionados de producto + sus franjas; idempotente

-- F3-D-1: el precio base sigue en products.price; esta tabla guarda solo los condicionados.
-- F3-D-2: fechas calendario inclusivas [from, to] en la zona del local; NULL = abierto; from <= to.
create table if not exists product_prices (
    price_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    amount NUMERIC(12,2) NOT NULL,
    valid_from DATE,
    valid_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_product_prices_amount CHECK (amount > 0),
    CONSTRAINT ck_product_prices_dates CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_from <= valid_to),
    CONSTRAINT fk_product_prices_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE
);

create index if not exists ix_product_prices_product on product_prices (product_id);

comment on table product_prices is 'Precios condicionados de un producto (promocional por fechas, happy hour por horario). El precio base sigue en products.price; sin filas = solo el base';
comment on column product_prices.product_id is 'Producto al que aplica este precio; el borrado del producto borra sus precios (ON DELETE CASCADE)';
comment on column product_prices.tenant_id is 'Comercio del producto; aislar sin join a products (RNF-012). Siempre coincide con el tenant del producto (lo valida la aplicacion)';
comment on column product_prices.amount is 'Monto del precio condicionado; > 0; viaja como string de 2 decimales igual que products.price';
comment on column product_prices.valid_from is 'Primer dia incluido (YYYY-MM-DD) en la zona del local; NULL = abierto desde siempre';
comment on column product_prices.valid_to is 'Ultimo dia incluido (YYYY-MM-DD); NULL = abierto hasta siempre. Un precio vencido (valid_to en el pasado) se conserva y nunca aplica';
comment on index ix_product_prices_product is 'Sirve la lectura por lote product_id = ANY(...) y la comprobacion CASCADE';

-- Espejo de product_availability_slots, colgando del precio; sin filas = el precio aplica todo el dia.
create table if not exists product_price_slots (
    price_slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    price_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    days SMALLINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_product_price_slots_schedule CHECK (days BETWEEN 1 AND 127 AND end_time > start_time),
    CONSTRAINT fk_product_price_slots_price FOREIGN KEY (price_id) REFERENCES product_prices(price_id) ON DELETE CASCADE
);

create index if not exists ix_product_price_slots_price on product_price_slots (price_id);

comment on table product_price_slots is 'Franjas horarias de un precio condicionado; sin filas el precio aplica todo el dia en sus fechas';
comment on column product_price_slots.price_id is 'Precio condicionado al que pertenece la franja; el borrado del precio borra sus franjas (ON DELETE CASCADE)';
comment on column product_price_slots.tenant_id is 'Comercio; aislar sin join a product_prices (RNF-012)';
comment on column product_price_slots.days is 'Dias de la franja como mascara de bits (lunes=1 ... domingo=64)';
comment on column product_price_slots.start_time is 'Inicio de la franja en hora local del local; [start, end) con fin exclusivo';
comment on column product_price_slots.end_time is 'Fin exclusivo de la franja; siempre mayor que start_time (admite 24:00)';
comment on index ix_product_price_slots_price is 'Sirve la lectura por lote price_id = ANY(...) y la comprobacion CASCADE';
```

### 3.5 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ product_prices : "aisla"
    products ||--o{ product_prices : "precios condicionados"
    tenants ||--o{ product_price_slots : "aisla"
    product_prices ||--o{ product_price_slots : "franjas"

    product_prices {
        uuid price_id PK
        uuid product_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        numeric amount "> 0"
        date valid_from "NULL = abierto"
        date valid_to "NULL = abierto"
    }
    product_price_slots {
        uuid price_slot_id PK
        uuid price_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        smallint days "lunes=1 ... domingo=64"
        time start_time
        time end_time "fin exclusivo, admite 24:00"
    }
```

## 4. Backend

### 4.1 Módulo compartido (`backend/src/shared/domain/`)

`schedule.ts` gana una función (sin tocar `toLocalParts` ni sus consumidores):

```ts
// Fecha calendario local "YYYY-MM-DD" del instante en la zona del local, con Intl nativo.
export const toLocalDate = (now: Date, timeZone: string): string => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
};
```

Nuevo `pricing.ts` (helpers puros) y `pricing.errors.ts` (errores). Firma y regla exactas:

```ts
import { isWithinSlots, validateSlots, type AvailabilitySlot } from "./schedule";
import { invalidPrice, priceOverlap } from "./pricing.errors";

export const PRICE_RE = /^[0-9]{1,7}(\.[0-9]{1,2})?$/;   // idéntica a product.dto.ts:14
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PRICES_PER_PRODUCT = 20;
export const MAX_PRICE_SLOTS = 10;

// Precio condicionado: fechas inclusivas [from, to] (null = abierto) y franjas ([] = todo el dia).
export interface ConditionalPrice {
    amount: string;
    from: string | null;
    to: string | null;
    slots: AvailabilitySlot[];
}

// Validez de calendario real (rechaza 2026-02-30); espejo de la regla del DTO/mobile.
export const isValidCalendarDate = (value: string): boolean => {
    if (!DATE_RE.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

// maxStart: null = -infinito; minEnd: null = +infinito. YYYY-MM-DD compara correctamente como texto.
const maxStart = (a: string | null, b: string | null) => a === null ? b : b === null ? a : (a > b ? a : b);
const minEnd   = (a: string | null, b: string | null) => a === null ? b : b === null ? a : (a < b ? a : b);

// Dos rangos de fechas inclusivos se intersecan si [maxStart, minEnd] no es vacio.
export const dateRangesOverlap = (a: Pick<ConditionalPrice, 'from' | 'to'>, b: Pick<ConditionalPrice, 'from' | 'to'>): boolean => {
    const lo = maxStart(a.from, b.from);
    const hi = minEnd(a.to, b.to);
    if (lo === null || hi === null) return true; // un lado abierto por ambos extremos: siempre se cruzan
    return lo <= hi;
};

// Sin franjas = todo el dia (cruza con cualquier franja); con franjas, cualquier par solapado.
export const timeWindowsOverlap = (a: AvailabilitySlot[], b: AvailabilitySlot[]): boolean =>
    a.length === 0 || b.length === 0 || a.some((x) => b.some((y) => slotsOverlap(x, y)));

export const pricesOverlap = (a: ConditionalPrice, b: ConditionalPrice): boolean =>
    dateRangesOverlap(a, b) && timeWindowsOverlap(a.slots, b.slots);

// Primer par de indices de precios que se solapa, o null.
export const findPriceOverlap = (prices: ConditionalPrice[]): [number, number] | null => {
    for (let i = 0; i < prices.length; i++)
        for (let j = i + 1; j < prices.length; j++)
            if (pricesOverlap(prices[i], prices[j])) return [i, j];
    return null;
};

// Regla del conjunto: cada precio necesita fechas o franjas (from<=to); las franjas validan con F2;
// y no puede haber solape entre precios (PRICE_OVERLAP con los indices del par).
export const validatePrices = (prices: ConditionalPrice[]): void => {
    for (let i = 0; i < prices.length; i++) {
        const p = prices[i];
        if (p.from !== null && p.to !== null && p.from > p.to) throw invalidPrice(i);
        if (p.from === null && p.to === null && p.slots.length === 0) throw invalidPrice(i); // "sin fechas ni franjas"
        validateSlots(p.slots); // INVALID_SLOT / SLOT_OVERLAP (indices dentro de ese precio)
    }
    const overlap = findPriceOverlap(prices);
    if (overlap) throw priceOverlap(overlap);
};

// Aplica si la fecha local cae en [from, to] y la franja cubre el dia/hora. [] = todo el dia.
export const priceApplies = (p: ConditionalPrice, date: string, dayBit: number, time: string): boolean => {
    if (p.from !== null && date < p.from) return false;
    if (p.to !== null && date > p.to) return false;
    return p.slots.length === 0 || isWithinSlots(p.slots, dayBit, time);
};

// Vigente: el condicionado que aplica (los validos no se solapan, asi que a lo sumo uno), o null.
export const selectActivePrice = (prices: ConditionalPrice[], date: string, dayBit: number, time: string): ConditionalPrice | null =>
    prices.find((p) => priceApplies(p, date, dayBit, time)) ?? null;

// Monto a cobrar/mostrar: el condicionado que aplica o el base.
export const effectivePriceAmount = (basePrice: string, prices: ConditionalPrice[], date: string, dayBit: number, time: string): string =>
    selectActivePrice(prices, date, dayBit, time)?.amount ?? basePrice;

// Orden canonico del contrato: from asc (null primero), to asc (null ultimo), amount asc, franjas.
const slotKey = (slots: AvailabilitySlot[]) => slots.map((s) => `${s.days}:${s.start}:${s.end}`).join('|');
// '9999-12-31' representa "sin fin" para que el null quede ultimo en orden ascendente.
export const comparePrices = (a: ConditionalPrice, b: ConditionalPrice) =>
    (a.from ?? '').localeCompare(b.from ?? '') ||
    (a.to ?? '9999-12-31').localeCompare(b.to ?? '9999-12-31') ||
    Number(a.amount) - Number(b.amount) ||
    slotKey(a.slots).localeCompare(slotKey(b.slots));
```

`pricing.errors.ts`:

```ts
import { UnprocessableEntityException } from "@nestjs/common";

// 422: un condicionado sin fechas ni franjas, o con from > to. details.price_index apunta al precio (F3-N4).
export const invalidPrice = (index: number) =>
    new UnprocessableEntityException({
        statusCode: 422, message: 'A conditional price needs dates or time slots and from <= to',
        error: 'Unprocessable Entity', code: 'INVALID_PRICE', details: { price_index: index },
    });

// 422: dos condicionados se solapan. details.prices son los indices del par.
export const priceOverlap = (prices: [number, number]) =>
    new UnprocessableEntityException({
        statusCode: 422, message: 'Conditional prices cannot overlap',
        error: 'Unprocessable Entity', code: 'PRICE_OVERLAP', details: { prices },
    });
```

Reglas precisas que quedan definidas por esta firma:

- **Fechas sin franjas**: `from`/`to` con `slots: []` aplica **todo el día** en esas fechas (inclusivas).
- **Franjas sin fechas**: `slots` con `from: null, to: null` aplica **esos horarios todos los días**.
- **Ni fechas ni franjas**: `INVALID_PRICE` (siempre aplicaría y duplicaría al base, D4).
- **`from > to`**: `INVALID_PRICE`.
- **Vencido** (`to < fecha local`): `priceApplies` devuelve `false`, nunca aplica; se conserva.
- **`slots: []` = todo el día**: `timeWindowsOverlap` devuelve `true` contra cualquier otra lista, por lo que un precio full-day solapa con cualquier otro cuyas fechas se crucen (D4: a lo sumo uno vigente).
- **`24:00`, nocturna en dos tramos, DST**: se heredan de `isWithinSlots`/`validateSlots` de F2 sin lógica nueva (`schedule.ts:56-57`).

`pricing.ts` no toca `metrics/domain/time-zone.ts` ni `screen-schedule.ts`; no hay reexports nuevos (F2 los hizo para sus helpers, acá no hace falta).

### 4.2 `products`

- `Product` gana `prices: ConditionalPrice[]`; `toProductResponse` lo devuelve normalizado (`prices: prices ?? []`, cada precio con `from`/`to` a `null` y `slots` a `[]` cuando faltan) (`product.entity.ts:22-26`).
- `CreateProductData`/`UpdateProductData` ganan `prices?: ConditionalPrice[]` (`undefined` = sin cambios en `PATCH`; `[]` = quitar todas; ausente en `POST` = `[]`).
- `IProductRepository` gana `findPricesByProductIds` y `findPriceSlotsByPriceIds` (dos lecturas por lote, sin N+1, espejo de `findSlotsByProductIds`, `product.repository.ts:86`):

```ts
export interface ProductPriceLink { product_id: string; price_id: string; amount: string; from: string | null; to: string | null }
export interface ProductPriceSlotLink { price_id: string; days: number; start: string; end: string }
```

- `create` y `update` reemplazan el conjunto de precios en la misma transacción del producto con `DELETE` de `product_prices` (el `CASCADE` borra sus franjas) + `INSERT` por precio, con `unnest` para las franjas (espejo de `replaceSlots`, `postgre-product.repository.ts:200-208`). Tope 20 precios → a lo sumo 20 `INSERT` de precio + 20 de franjas, acotado.
- **`SELECT ... FOR UPDATE`** (F3-D-6): `update` arranca su transacción bloqueando la fila del producto:

```sql
SELECT product_id FROM products WHERE product_id = $1 AND tenant_id = $2 FOR UPDATE
```

  Si no hay fila → 404. El lock se mantiene hasta el commit, serializando dos `PATCH` concurrentes y corrigiendo la carrera de F2 sobre franjas y etiquetas (hoy el reemplazo `DELETE` + `INSERT` sin lock puede dejar la unión de ambos conjuntos, `create-product.use-case.ts:46`, `update-product.use-case.ts:61-63`). `create` inserta una fila nueva: no hay fila previa que bloquear; la unicidad del SKU y el tope `MAX_PRODUCTS_PER_STORE = 200` siguen como red (`create-product.use-case.ts:9,49-51`).
- `withDetails` carga precios en un lote más (junto a etiquetas y franjas, `postgre-product.repository.ts:211-244`) y los ordena con `comparePrices`. `findAll`/`findOne` devuelven el producto con `prices`.
- Los casos de uso validan: `CreateProductUseCase` con `validatePrices(data.prices ?? [])` tras `assertPositivePrice` (`create-product.use-case.ts:30,46`); `UpdateProductUseCase` con `validatePrices(changes.prices)` si viaja (`update-product.use-case.ts:61-63`). El monto de cada precio se valida `> 0` reutilizando `assertPositivePrice` (400).

### 4.3 `orders`

- `placeOrder` ya calcula la hora local una vez (`place-order.ts:61`). Se suma la fecha local una vez y la carga de precios por lote dentro de la transacción:

```ts
const localDate = toLocalDate(now, store.timezone);
const localNow = toLocalParts(now, store.timezone);
// ... cargar findProductPrices + findProductPriceSlots y agrupar por producto ...
// por linea:
unit_price: effectivePriceAmount(product.price, pricesByProduct.get(product.product_id) ?? [], localDate, localNow.dayBit, localNow.time),
```

- `IOrderTransaction` gana `findProductPrices` y `findProductPriceSlots` (por lote `ANY`, dentro de la transacción, espejo de `findProductSlots`/`findCategorySlots`, `order.repository.ts:54-55`); `findProducts` ya devuelve `price` (base) e `is_available` (`postgre-order.repository.ts:14-20`).
- `CreateOrderUseCase` y `CreateBackofficeOrderUseCase` no cambian: comparten el núcleo `placeOrder` (`create-order.use-case.ts:47`, `create-backoffice-order.use-case.ts:33`).
- Los precios del body se descartan como hoy (RNF-001, `docs/api.md:1267`). `order_items.unit_price` es el vigente; `orders.total` es la suma en centavos enteros (`place-order.ts:17,83-88`).

### 4.4 Catálogo público

- `PublicProduct` gana `prices` (`get-public-catalog.use-case.ts:10-12`); el caso de uso carga precios por lote (método nuevo del repositorio de producto, igual que `slotsByProduct` en `get-public-catalog.use-case.ts:112-127`) y los ordena con `comparePrices`.
- El payload **no filtra vencidos ni futuros**: filtrar por "hoy" haría el cuerpo dependiente del reloj y rompería el ETag estable. El cliente evalúa (un vencido nunca aplica, `priceApplies`). El ETag SHA-1 sobre el JSON (`public-catalog.controller.ts:26`) queda estable en el tiempo y cambia al editar precios.

## 5. Contrato de API

La forma de `slots` (F2) está en `docs/api.md` 1.7. F3 suma `prices`. Resumen:

- **`prices` en `Product`** (GET/POST/PATCH): array de `{ amount, from, to, slots }`. `amount` string de 2 decimales (regex de `price`); `from`/`to` `YYYY-MM-DD` o `null`; `slots` lista de `{ days, start, end }` (misma forma de F2). En la **respuesta** cada precio se normaliza con las 4 claves siempre presentes (`from`/`to` a `null`, `slots` a `[]`). Orden de devolución canónico (sección 4.1 `comparePrices`): `from` asc (null primero), `to` asc (null último), `amount` asc, franjas.
- **Reemplazo de conjunto**: en `POST` ausente = `[]`; en `PATCH` ausente = sin cambios, `[]` = quitar todas, `null` = 400 (patrón `IsDefinedIfSent` de `product.dto.ts:9`). Dentro de un precio, `from`/`to` ausentes o `null` = abierto; `slots` ausente o `null` = `[]`.
- **Topes** (400): 20 precios por producto y 10 franjas por precio.
- **Errores**:
  - 400 (forma/monto/tope): `amount` malformado o `≤ 0`, `from`/`to` sin formato `YYYY-MM-DD` o calendario inválido (`2026-02-30`), franja malformada, más de 20 precios o 10 franjas, `prices: null` en `PATCH`.
  - 422 `INVALID_PRICE` (`details.price_index`): condicionado sin fechas ni franjas, o `from > to`. Los `INVALID_SLOT`/`SLOT_OVERLAP` de las franjas de un precio también llevan `details.price_index` (F3-N4).
  - 422 `PRICE_OVERLAP` (`details.prices: [i, j]`): dos condicionados se solapan.
  - 422 `INVALID_SLOT`/`SLOT_OVERLAP` (reutilizados): forma/semántica de franjas dentro de un precio.
- **Catálogo público**: `products[].prices` (payload sin campos de tiempo); `Cache-Control: public, max-age=5`, `Vary` y 304 intactos.
- **Pedido**: no cambia de forma y no gana `reason` de precio; `unit_price` es el vigente.

### Ejemplos JSON

`PATCH /products/:id` con base + dos condicionados que no se solapan (promo de diciembre al mediodía de lunes a viernes y happy hour de domingo sin fechas). Un condicionado de todo el día por fechas sí se solaparía con cualquier happy hour sin fechas (D4):

```json
{
  "price": "1500.00",
  "prices": [
    { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31", "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ] },
    { "amount": "900.00", "from": null, "to": null, "slots": [ { "days": 64, "start": "18:00", "end": "20:00" } ] }
  ]
}
```

Respuesta `GET /products/:id` (normalizada, orden canónico):

```json
{
  "product_id": "…",
  "price": "1500.00",
  "prices": [
    { "amount": "900.00", "from": null, "to": null, "slots": [ { "days": 64, "start": "18:00", "end": "20:00" } ] },
    { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31", "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ] }
  ]
}
```

Catálogo público `GET /public/stores/:storeSlug/catalog`, `products[].prices`:

```json
{ "product_id": "…", "price": "1500.00", "prices": [ { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31", "slots": [] } ], "slots": [], "tags": [] }
```

Error de solape:

```json
{ "statusCode": 422, "message": "Conditional prices cannot overlap", "error": "Unprocessable Entity", "code": "PRICE_OVERLAP", "details": { "prices": [0, 1] } }
```

### DTO (`backend/src/shared/api/price.dto.ts`)

```ts
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsDateString, IsOptional, Matches, ValidateNested } from "class-validator";
import { AvailabilitySlotDto } from "./availability-slot.dto";
import { DATE_RE, MAX_PRICE_SLOTS, PRICE_RE } from "src/shared/domain/pricing";

// Forma del precio condicionado; la semantica (from <= to, sin fechas ni franjas, solape) la valida el caso de uso.
export class PriceDto {
    @Matches(PRICE_RE)
    amount: string;

    @IsOptional()
    @Matches(DATE_RE)
    @IsDateString({ strict: true })
    from?: string | null;

    @IsOptional()
    @Matches(DATE_RE)
    @IsDateString({ strict: true })
    to?: string | null;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(MAX_PRICE_SLOTS)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots?: AvailabilitySlotDto[];
}
```

`CreateProductDto` suma (`product.dto.ts:68-73` es el patrón):

```ts
@IsOptional()
@IsArray()
@ArrayMaxSize(MAX_PRICES_PER_PRODUCT)
@ValidateNested({ each: true })
@Type(() => PriceDto)
prices?: PriceDto[];
```

`UpdateProductDto` suma lo mismo con `@IsDefinedIfSent()` en lugar de `@IsOptional()` (para que `null` dé 400).

Nota de implementación: verificar con un test que `@IsDateString({ strict: true })` rechaza fechas de calendario inexistentes (`2026-02-30`); si no lo hace, reemplazarlo por un validador que use `isValidCalendarDate`. Un `SLOT_OVERLAP` dentro de un precio debe indicar también el índice del precio en `details` para que el editor pueda señalarlo.

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas: `Intl.DateTimeFormat` nativo para fechas y zona.

### 6.1 Tipos y normalización

- `mobile/src/lib/api.ts`: `Price` (desde `price-rules.ts`), `PublicProduct.prices`; `getPublicCatalog` normaliza precios (descarta malformados, `from`/`to` inválidos a `null`, `slots` con `normalizeSlots`, ordena con `comparePrices`), igual que hoy normaliza `slots` (`api.ts:257-269`).
- `mobile/src/lib/admin-api.ts`: `Product`/`ProductInput` ganan `prices`; un `withPrices` normaliza `prices ?? []` (espejo de `withSlots`, `admin-api.ts:55-58`); `createProduct`/`updateProduct` lo pasan.

### 6.2 Helper espejo

`mobile/src/lib/price-rules.ts` es el espejo puro de `pricing.ts` (y de `toLocalDate` de `schedule.ts`): `PRICE_RE`, `DATE_RE`, `MAX_PRICES_PER_PRODUCT`, `MAX_PRICE_SLOTS`, `isValidCalendarDate`, `dateRangesOverlap`, `timeWindowsOverlap`, `pricesOverlap`, `findPriceOverlap`, `validatePrices` (devuelve `{ type: 'invalid_price' | 'price_overlap' | 'slot', index?, pair? } | null` para el aviso local del editor), `priceApplies`, `selectActivePrice`, `effectivePriceAmount`, `comparePrices`, `sortPrices`, más `isExpiredPrice(p, todayLocalDate) = p.to !== null && p.to < todayLocalDate` para el badge. Comentario cruzado a `backend/src/shared/domain/pricing.ts` y test espejo.

`mobile/src/lib/availability-rules.ts` gana `toLocalDate` (espejo de `schedule.ts`).

### 6.3 Reevaluación y precio vigente

- `mobile/src/lib/catalog-availability.ts`: `catalogHasPrices(catalog)` (algún producto con `prices.length > 0`) y `catalogHasDynamicAvailability(catalog) = catalogHasSlots(catalog) || catalogHasPrices(catalog)`. `catalogAvailability` calcula en una sola conversión local (`toLocalDate` + `toLocalParts`) tanto el estado de disponibilidad como el **precio vigente** por producto (mapa `prices: Record<product_id, string>` con `effectivePriceAmount`). El reloj `useAvailabilityNow` se habilita con `catalogHasDynamicAvailability` (hoy solo con `catalogHasSlots`, `confirm.tsx:36-37`).
- Tarjeta y hoja: `catalog-view.tsx` pasa el precio vigente a `product-card.tsx` (`price` prop, `product-card.tsx:186-188`) y a `product-detail-sheet.tsx` (`price`, `product-detail-sheet.tsx:116`); la hoja no reinicia la cantidad cuando solo cambia el precio (identidad por `productId`, ya implementado).
- Carrito: `cart-rules.ts` gana `reevaluatePrices(lines, catalog, now)` que reescribe `priceCents` de cada línea con el precio vigente de su producto (si el producto ya no está en el catálogo, conserva el congelado: el servidor lo rechazará con 409). `CartContext` expone `syncPrices(catalog, now)` que aplica `reevaluatePrices` y persiste por el efecto existente (`CartContext.tsx:72-74`); el layout del local lo llama al cargar el catálogo y en cada tick del reloj. Esto cubre también el carrito persistido en `localStorage` con precios viejos.
- Confirm: muestra el total con precios reevaluados y mantiene el aviso "El precio final lo calcula el local al registrar la orden." (`confirm.tsx:187-189`); **no** se bloquea por cambio de precio (F3-D-4). Ante un 409 `PRODUCTS_UNAVAILABLE` el manejo queda como en F2 (carrito intacto).

### 6.4 Editor de producto: sección "Precios"

`product-editor.tsx` gana una sección "Precios" debajo del campo base "Precio" existente (`product-editor.tsx:222-230`):

- Lista de condicionados (máx. 20), cada uno con: campo monto (reutiliza `parsePrice`/`priceToInput`, `product-rules.ts:11-27`), `from`, `to` y franjas (reutiliza `AvailabilitySlotList`/`SlotSheet` con `maxSlots = MAX_PRICE_SLOTS`, `availability-slots.tsx:50-79`).
- Badge **"Vencido"** cuando `isExpiredPrice(p, todayLocalDate)` con `todayLocalDate = toLocalDate(new Date(), store.timezone)` (la zona del local de `useSession().store`, default `DEFAULT_STORE_TIME_ZONE` como F2).
- Botón "Agregar precio" (máx. 20) y quitar por precio.
- **Validación local** con `validatePrices` (espejo): bloquea el guardado y muestra el mensaje ("Este precio no tiene fechas ni horario", "La fecha de inicio es posterior a la de fin", "Dos precios se superponen"). Los mensajes de error nuevos de `productErrorMessage` (`product-rules.ts:77-93`) cubren `INVALID_PRICE`/`PRICE_OVERLAP`.
- Las fechas se editan **sin dependencias nuevas** (decisión PENDING F3-N2, sección 10).

### 6.5 Alta de órdenes (backoffice)

`admin-order-rules.ts` gana `activePrice(product, { timeZone, now })` (con `toLocalDate` + `toLocalParts` una vez por lote) y `createPriceCheck` análogo a `createAvailabilityCheck` (`admin-order-rules.ts:64-76`). `buildOrderableCatalog`/`new-order-reducer` usan el **precio vigente** para congelar `priceCents` al agregar (hoy `addLine` congela `product.price`, `new-order-reducer.ts:35`, `cart-rules.ts:42`). El servidor recalcula igual; el backoffice solo muestra. La depuración ante 409 queda por disponibilidad (sin cambios).

## 7. Flujos

### 7.1 Evaluación del precio vigente (compartida por pedido y autopedido)

```mermaid
flowchart TD
    A[now: Date] --> B[toLocalDate now, store.timezone → date YYYY-MM-DD]
    A --> C[toLocalParts now, store.timezone → dayBit + HH:MM]
    B --> D[precios condicionados del producto]
    C --> D
    D --> E{priceApplies? fecha en [from, to] y franja cubre dia/hora}
    E -- ninguno aplica --> F[amount = products.price base]
    E -- uno aplica --> G[amount = condicionado.amount]
    F --> H[unit_price + line_total]
    G --> H
    H --> I[total en centavos enteros]
```

### 7.2 Guardado de precios (POST/PATCH /products)

```mermaid
flowchart TD
    A[POST/PATCH con prices] --> B[DTO: forma, monto > 0, topes 20/10 → 400]
    B --> C{validatePrices}
    C -- from > to o sin fechas ni franjas --> D[422 INVALID_PRICE]
    C -- franja invalida o solapada --> E[422 INVALID_SLOT / SLOT_OVERLAP]
    C -- solape entre precios --> F[422 PRICE_OVERLAP details.prices]
    C -- ok --> G[transaccion: SELECT ... FOR UPDATE fila del producto]
    G --> H[DELETE product_prices CASCADE + INSERT precios y franjas]
    H --> I[commit: reemplazo atomico]
```

### 7.3 Casos borde y errores

- `prices` ausente en `POST` = `[]`; ausente en `PATCH` = sin cambios; `[]` quita todas; `null` en `PATCH` = 400. Dentro de un precio, `from`/`to` ausente o `null` = abierto; `slots` ausente o `null` = `[]`.
- Fecha `YYYY-MM-DD` inválida o de calendario inexistente (`2026-02-30`) → 400; `from > to` → 422 `INVALID_PRICE`.
- Precio vencido (`to` pasado): se conserva, nunca aplica, el editor lo marca "Vencido". Precio con `from` futuro: simplemente no aplica todavía (sin badge).
- Borde de día local distinto del UTC: `toLocalDate` usa la zona del local, igual que `toLocalParts`; un pedido justo antes/después de medianoche local cobra el precio correcto.
- `24:00`, franja nocturna en dos tramos, DST: heredados de F2 sin lógica nueva.
- Dos precios full-day con fechas que se cruzan → `PRICE_OVERLAP` (a lo sumo uno vigente, D4).
- Cliente con reloj desviado: muestra un precio distinto del cobrado; el servidor es la autoridad y el aviso de confirm + el total de "¡Listo!" son la red (igual que F2, sin 409 de precio).
- Borrar producto borra sus precios y franjas por `CASCADE`; dueño de otro tenant → 404 (RNF-012, las lecturas filtran `tenant_id`).

## 8. Pruebas

### Backend

- `backend/test/shared/pricing.spec.ts` (nuevo): `toLocalDate` (cambio de día en zona ≠ UTC, DST), `isValidCalendarDate` (bordes, `2026-02-30`), `dateRangesOverlap` (abiertos, `from == to`, nulos), `timeWindowsOverlap` (full-day vs franjas), `pricesOverlap`/`findPriceOverlap`/`validatePrices` (índices, orden de error), `priceApplies`/`selectActivePrice`/`effectivePriceAmount` (fechas sin franjas, franjas sin fechas, vencido, `24:00`, nocturna), `comparePrices` (determinismo/ETag).
- `backend/test/products/{create-product,update-product}.use-case.spec.ts`: `prices` válido, 422 `INVALID_PRICE`/`PRICE_OVERLAP`/`INVALID_SLOT`, 400 por forma/monto/tope/`null` en PATCH, `from > to`.
- `backend/test/products/postgre-product.repository.spec.ts`: reemplazo atómico de precios+franjas, lecturas por lote sin N+1, `FOR UPDATE` en `update` (404 si no hay fila), orden canónico.
- `backend/test/products/public-catalog-cache.spec.ts` + caso de uso: `prices` en el payload, ETag estable al avanzar el reloj y cambiante al editar, sin filtrar vencidos.
- `backend/test/orders/place-order.spec.ts`: `unit_price` con reloj fijo (base si no aplica, fechas inclusivas en zona ≠ UTC, abiertas, vencido nunca, `24:00`, nocturna, DST), concurrencia de `FOR UPDATE`.

### Mobile

- `price-rules.test.ts` (espejo de `pricing.spec.ts`), `catalog-availability.test.ts` (precio vigente por producto y `catalogHasDynamicAvailability`), `cart-rules.test.ts` (`reevaluatePrices` incl. carrito persistido), `api.test.ts`/`api-catalog-availability.test.ts` (`normalizePrices`), `admin-order-rules.test.ts` (precio vigente en el alta), `product-rules.test.ts` (mensajes de `INVALID_PRICE`/`PRICE_OVERLAP`).

### `docs/testing.md`

Proponer `HU-36` (precios condicionados) y los TC-322 a TC-333. Manuales: script `016` dos veces sobre base limpia y con datos (TC-331), contrato con backend y base real, UI del editor de precios y del autopedido a 360 px, widget de fecha (TC-333), concurrencia `FOR UPDATE` (verificación manual), k6 de bordes.

## 9. Archivos

- **Database**: `database/scripts/016_product_prices.sql`.
- **Backend nuevos**: `src/shared/domain/pricing.ts`, `src/shared/domain/pricing.errors.ts`, `src/shared/api/price.dto.ts`; tests `test/shared/pricing.spec.ts`.
- **Backend modificados**: `shared/domain/schedule.ts` (`toLocalDate`), `products/domain/{product.entity,product.repository,product.errors}.ts`, `products/infraestructure/postgre-product.repository.ts`, `products/api/dto/product.dto.ts`, `products/application/{create-product,update-product,get-public-catalog}.use-case.ts`, `orders/domain/order.repository.ts`, `orders/infraestructure/postgre-order.repository.ts`, `orders/application/place-order.ts`.
- **Mobile nuevos**: `src/lib/price-rules.ts`; tests `src/lib/price-rules.test.ts`.
- **Mobile modificados**: `lib/api.ts`, `lib/admin-api.ts`, `lib/availability-rules.ts` (`toLocalDate`), `lib/catalog-availability.ts`, `lib/cart-rules.ts`, `lib/product-rules.ts`, `lib/admin-order-rules.ts`, `lib/new-order-reducer.ts`, `context/CartContext.tsx`, `components/product-editor.tsx`, `components/ui/mostrador/{product-card,product-detail-sheet}.tsx`, `components/catalog/catalog-view.tsx`, `components/admin/new-order-form.tsx`, `app/[tenantSlug]/[storeSlug]/{cart,confirm}.tsx`.

### Docs a actualizar

- `docs/api.md`: nueva sección `1.8 Precios condicionados (prices)`, `Product` en 6 (POST/PATCH) y 11 (catálogo público), resumen de errores en 1.4 y 13.
- `docs/modelo-datos.md`: secciones 6.16 `product_prices` y 6.17 `product_price_slots`, actualizar 7 (índices) y 8 (scripts).
- `docs/testing.md`: HU-36 y TC-322+.
- `docs/pendientes/catalogo-avanzado.md`: enmendar la línea de alcance "El precio sale de `products` a una tabla propia" → el **base** sigue en `products.price`; los condicionados viven en `product_prices` (F3-D-1).

### Entregas sugeridas (patrón F2)

1. **Backend + DB**: script `016`, helpers compartidos, DTO, entidad/repositorio/casos de uso, catálogo público, `place-order` + repositorio de órdenes, tests backend.
2. **Backoffice mobile**: `price-rules` espejo, tipos y normalización de `admin-api`, sección "Precios" del editor, `admin-order-rules` + `new-order-reducer` con precio vigente.
3. **Autopedido mobile**: `api.ts` + `catalog-availability` + reloj, tarjeta/hoja/carrito/confirm con precio vigente y reevaluación del carrito persistido.

## 10. Riesgos, alternativas descartadas y decisiones nuevas

### Decisiones nuevas (PENDING)

| ID | Decisión | Estado | Alternativas y recomendación |
| --- | --- | --- | --- |
| F3-N2 | Widget de fecha sin dependencias nuevas | APROBADA (a) | (a) **web `<input type="date">` + nativo 3 campos numéricos DD/MM/AAAA con validación** — recomendado: cero dependencias, forma exacta `YYYY-MM-DD`; (b) campo de texto `YYYY-MM-DD` con máscara; (c) `@react-native-community/datetimepicker` — nueva dependencia, no aprobada. Recomiendo (a). |
| F3-N3 | Orden canónico de devolución de `prices` | APROBADA (a) | (a) **`from` asc (null primero), `to` asc (null último), `amount` asc, franjas** — recomendado: determinista y estable para el ETag; (b) por `amount` (intuitivo de mostrar, pero ambiguo ante empates); (c) orden de creación (obliga a exponer `price_id`/`created_at` en el JSON). Recomiendo (a). |

| F3-N4 | Clave del índice del precio en los errores 422 | APROBADA | `details.price_index` en `INVALID_PRICE` y en `INVALID_SLOT`/`SLOT_OVERLAP` de las franjas de un precio; `PRICE_OVERLAP` sigue con `details.prices: [i, j]`. Se descartó `details.index` porque en los errores de franja se confunde con el índice de la franja. |

Notas de diseño (no PENDIENTE, consecuencias de decisiones ya aprobadas):

- El catálogo público **envía todos** los condicionados, incluidos vencidos: filtrar por "hoy" haría el payload dependiente del reloj y rompería el ETag estable (F3-D-4). El cliente descarta los vencidos al evaluar.
- La respuesta normaliza cada precio con las 4 claves (`from`/`to` a `null`, `slots` a `[]`): payload canónico, más simple para el cliente y estable para el ETag.
- El badge "Vencido" del editor usa la zona del local (no la del dispositivo), igual que el alta de órdenes de F2.

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Dos `PATCH` concurrentes dejan la unión de conjuntos (carrera de F2) | Precios/franjas/etiquetas corruptos | `SELECT ... FOR UPDATE` de la fila del producto al inicio de la transacción de edición (F3-D-6) |
| Payload del catálogo crece (hasta 20 precios × 10 franjas por producto) | Latencia y peso | Lecturas por lote sin N+1; 20×10 acotado; ETag/`max-age=5` sin cambios; vigilar `perf/README.md` |
| Desvío de reloj del cliente muestra precio distinto al cobrado | Confusión, no cobro erróneo | El servidor es la autoridad; aviso de confirm y total de "¡Listo!" como red (sin 409 de precio) |
| ETag inestable si el orden de `prices` no es determinista | Revalidación inútil | `comparePrices` determinista (F3-N3) |

### Alternativas descartadas

- Migrar `products.price` a la tabla nueva: rechazado (F3-D-1), el base sigue en `products`.
- Campo de prioridad entre precios: rechazado (D4), menos predecible que "a lo sumo uno aplica".
- Filtro de vencidos en el servidor: descartado (rompería el ETag estable).
- Date picker nativo: descartado (nueva dependencia, no aprobada).

## 11. Criterios de aceptación

1. Script `016` idempotente: crea `product_prices` y `product_price_slots` con CHECKs, FK `ON DELETE CASCADE` al dueño, FK de tenant sin cascade, índices y comentarios; correrlo dos veces no cambia nada; checksums de `001`–`015` intactos; `products.price` intacto.
2. `POST`/`PATCH /products` aceptan y devuelven `prices`; reemplazo atómico; 422 `INVALID_PRICE`/`PRICE_OVERLAP`/`INVALID_SLOT`; 400 por forma, monto, `null` en `PATCH` o topes; producto de otro tenant → 404 (RNF-012).
3. Concurrencia: la transacción de edición bloquea la fila del producto (`FOR UPDATE`) antes de reemplazar precios, franjas y etiquetas.
4. Regla de precio vigente con reloj fijo: sin condicionado aplicable → base; fechas inclusivas en la zona del local (cambio de día local ≠ UTC); fechas abiertas; vencidos nunca; `[start,end)`, `24:00`, nocturna en dos tramos, DST; fechas sin franjas = todo el día; franjas sin fechas = todos los días.
5. Pedido (pública y backoffice): `unit_price` es el vigente al crear el pedido; los precios del body se descartan; WhatsApp, Mercado Pago y métricas sin cambios.
6. Catálogo público: `prices` por producto; payload sin campos de tiempo; ETag estable al avanzar el reloj y cambiante al editar; lecturas por lote sin N+1.
7. Autopedido: tarjeta, hoja y carrito muestran el vigente y se reevalúan cada 60 s y al enfocar (incluido el carrito persistido); Confirmar no se bloquea por cambio de precio.
8. Backoffice: sección "Precios" con validación local de solape y badge "Vencido"; listado con el base; alta de órdenes con el vigente.
9. Tests unit backend y espejo mobile, casos de uso con reloj fijo, y `docs/testing.md` con HU-36 y TC-322+; lo que requiere base real o revisión visual queda marcado como manual.
