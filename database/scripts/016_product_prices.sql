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
