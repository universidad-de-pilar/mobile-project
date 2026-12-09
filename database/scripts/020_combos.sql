-- combos y sus hijos (F6); idempotente

-- F6-D-1: products.product_type ('simple'|'combo'); el tipo fijo/configurable se deriva de los slots.
-- F6-D-2: combo_slots (fixed/choice) + combo_slot_items (hijo, cantidad, recargo, is_default).
-- F6-D-3: el upgrade ("agrandar") es un slot choice con una opcion preseleccionada (is_default).
-- F6-D-4: hijos solo product_type='simple' (profundidad maxima 2), cantidad 1..10, recargo >= 0.
-- order_items NO cambia: line_type='combo_child' ya reservado en 019 (solo se actualiza su comentario).

-- products.product_type
alter table products add column if not exists product_type VARCHAR(10) NOT NULL DEFAULT 'simple';
alter table products drop constraint if exists ck_products_product_type;
alter table products add constraint ck_products_product_type check (product_type in ('simple', 'combo'));
comment on column products.product_type is 'simple = producto comun; combo = producto compuesto por hijos (combo_slots). El tipo fijo/configurable se deriva de los slots';

create table if not exists combo_slots (
    slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    combo_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    name VARCHAR(80) NOT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'choice',
    min_select SMALLINT NOT NULL DEFAULT 0,
    max_select SMALLINT NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_combo_slots_name CHECK (length(btrim(name)) >= 1),
    CONSTRAINT ck_combo_slots_kind CHECK (kind IN ('fixed', 'choice')),
    CONSTRAINT ck_combo_slots_min_select CHECK (min_select >= 0),
    CONSTRAINT ck_combo_slots_max_select CHECK (max_select >= 1),
    CONSTRAINT ck_combo_slots_min_le_max CHECK (min_select <= max_select),
    CONSTRAINT ck_combo_slots_fixed_rule CHECK (kind <> 'fixed' OR (min_select = 1 AND max_select = 1)),
    CONSTRAINT fk_combo_slots_combo FOREIGN KEY (combo_id) REFERENCES products(product_id) ON DELETE CASCADE
);

create index if not exists ix_combo_slots_combo on combo_slots (combo_id);

comment on table combo_slots is 'Slot de un combo: fixed (composicion cerrada, un item) o choice (el cliente elige items distintos entre min_select y max_select). El upgrade es un slot choice con item is_default (F6-D-3)';
comment on column combo_slots.combo_id is 'Combo al que pertenece el slot; el borrado del combo borra su estructura (ON DELETE CASCADE)';
comment on column combo_slots.tenant_id is 'Comercio dueno; aislar sin join a products (RNF-012)';
comment on column combo_slots.name is 'Nombre visible del slot; no es unico. En los fijos se autocompleta con el nombre del hijo';
comment on column combo_slots.kind is 'fixed = un unico item (composicion cerrada, min=max=1); choice = el cliente elige items distintos';
comment on column combo_slots.min_select is 'Minimo de items distintos a elegir (>= 0); cuenta items, no cantidades. fixed fuerza 1';
comment on column combo_slots.max_select is 'Maximo de items distintos (>= 1); fixed fuerza 1';
comment on column combo_slots.sort_order is 'Orden del slot dentro del combo; el orden del arreglo al guardar es el sort_order';
comment on index ix_combo_slots_combo is 'Sirve la lectura por lote combo_id = ANY(...) y la comprobacion CASCADE';

create table if not exists combo_slot_items (
    slot_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    product_id UUID NOT NULL,
    quantity SMALLINT NOT NULL DEFAULT 1,
    price_delta NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_combo_slot_items_quantity CHECK (quantity BETWEEN 1 AND 10),
    CONSTRAINT ck_combo_slot_items_price_delta CHECK (price_delta >= 0),
    CONSTRAINT fk_combo_slot_items_slot FOREIGN KEY (slot_id) REFERENCES combo_slots(slot_id) ON DELETE CASCADE,
    CONSTRAINT fk_combo_slot_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT
);

create index if not exists ix_combo_slot_items_slot on combo_slot_items (slot_id);
create index if not exists ix_combo_slot_items_product on combo_slot_items (product_id);

comment on table combo_slot_items is 'Item de un slot: referencia un producto hijo con cantidad y recargo propios. El precio base del hijo NO se cobra dentro del combo';
comment on column combo_slot_items.slot_id is 'Slot al que pertenece el item; el borrado del slot borra sus items (ON DELETE CASCADE)';
comment on column combo_slot_items.tenant_id is 'Comercio; siempre coincide con el tenant del combo y del producto (lo valida la aplicacion)';
comment on column combo_slot_items.product_id is 'Producto hijo (debe ser product_type=simple). ON DELETE RESTRICT: un producto en uso como hijo no se borra (409 PRODUCT_IN_COMBO_USE)';
comment on column combo_slot_items.quantity is 'Cantidad del hijo por unidad de combo (1..10). La cantidad de la linea combo_child es cantidad x cantidad del combo';
comment on column combo_slot_items.price_delta is 'Recargo del hijo (>= 0); 0 = incluido. Viaja como string de 2 decimales';
comment on column combo_slot_items.is_default is 'Opcion preseleccionada del slot choice (a lo sumo una por slot); es el mecanismo del upgrade (F6-D-3)';
comment on column combo_slot_items.sort_order is 'Orden del item dentro del slot; el orden del arreglo al guardar es el sort_order';
comment on index ix_combo_slot_items_slot is 'Sirve la lectura por lote slot_id = ANY(...) y la comprobacion CASCADE';
comment on index ix_combo_slot_items_product is 'Hace barata la comprobacion RESTRICT al borrar o cambiar un producto hijo';

-- order_items no cambia: actualizar solo el comentario (repetible).
comment on column order_items.line_type is 'Discrimina la linea: product (padre), option (hija) o combo_child (hijo de combo, F6). Las filas existentes quedan product por el default';
