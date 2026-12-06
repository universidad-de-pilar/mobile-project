-- zona horaria del local + franjas de disponibilidad de producto y categoria; idempotente

-- F2-D-6: zona horaria IANA por local; default America/Argentina/Buenos_Aires. NOT NULL completa las filas existentes.
alter table stores add column if not exists timezone VARCHAR(64) NOT NULL DEFAULT 'America/Argentina/Buenos_Aires';

comment on column stores.timezone is 'Zona horaria IANA del local para evaluar disponibilidad (y precios por horario en F3); se guarda el string tal cual y la valida la aplicacion con Intl';

-- F2-D-8: franjas de producto; cuelgan de product_id y tenant_id, nunca de store_id (D2: no se tocan cuando el catalogo pase al tenant en F4).
-- Espejo de screen_playlists, sin fila "default" (sin franjas = siempre disponible se modela con ausencia de filas).
create table if not exists product_availability_slots (
    slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    days SMALLINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_product_availability_slots_schedule CHECK (days BETWEEN 1 AND 127 AND end_time > start_time),
    CONSTRAINT fk_product_availability_slots_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE
);

create index if not exists ix_product_availability_slots_product on product_availability_slots (product_id);

comment on table product_availability_slots is 'Franjas de disponibilidad de un producto; sin filas significa siempre disponible. La franja no cruza la medianoche (20:00-02:00 son dos franjas)';
comment on column product_availability_slots.product_id is 'Producto disponible en esta franja; el borrado del producto borra sus franjas (ON DELETE CASCADE)';
comment on column product_availability_slots.tenant_id is 'Comercio del producto; aislar sin join a products (RNF-012). Siempre coincide con el tenant del producto (lo valida la aplicacion)';
comment on column product_availability_slots.days is 'Dias de la franja como mascara de bits (lunes=1, martes=2, ... domingo=64)';
comment on column product_availability_slots.start_time is 'Inicio de la franja en hora local del local; [start, end) con fin exclusivo';
comment on column product_availability_slots.end_time is 'Fin exclusivo de la franja; siempre mayor que start_time (admite 24:00)';
comment on index ix_product_availability_slots_product is 'Sirve la lectura por lote product_id = ANY(...) del catalogo publico y del pedido, y la comprobacion CASCADE';

create table if not exists category_availability_slots (
    slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    days SMALLINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_category_availability_slots_schedule CHECK (days BETWEEN 1 AND 127 AND end_time > start_time),
    CONSTRAINT fk_category_availability_slots_category FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE CASCADE
);

create index if not exists ix_category_availability_slots_category on category_availability_slots (category_id);

comment on table category_availability_slots is 'Franjas de disponibilidad de una categoria; aplican a todos sus productos (interseccion con las franjas del producto). Sin filas significa siempre disponible';
comment on column category_availability_slots.category_id is 'Categoria disponible en esta franja; el borrado de la categoria borra sus franjas (ON DELETE CASCADE)';
comment on column category_availability_slots.tenant_id is 'Comercio de la categoria; aislar sin join a categories (RNF-012)';
comment on column category_availability_slots.days is 'Dias de la franja como mascara de bits (lunes=1, martes=2, ... domingo=64)';
comment on column category_availability_slots.start_time is 'Inicio de la franja en hora local del local; [start, end) con fin exclusivo';
comment on column category_availability_slots.end_time is 'Fin exclusivo de la franja; siempre mayor que start_time (admite 24:00)';
comment on index ix_category_availability_slots_category is 'Sirve la lectura por lote category_id = ANY(...) del catalogo publico y del pedido, y la comprobacion CASCADE';
