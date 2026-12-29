import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const script = readFileSync(
  resolve(__dirname, '../../../database/scripts/023_order_fulfillment.sql'),
  'utf8',
);
const normalized = script.replace(/\s+/g, ' ').toLowerCase();

// Verifica estaticamente el contenido del script 023. La ejecucion real contra Postgres es una prueba manual.
describe('script 023_order_fulfillment.sql', () => {
  it('agrega los modos y el envio en stores con default solo En el local y al menos un modo', () => {
    expect(normalized).toContain('alter table stores add column if not exists dine_in_enabled boolean not null default true;');
    expect(normalized).toContain('alter table stores add column if not exists pickup_enabled boolean not null default false;');
    expect(normalized).toContain('alter table stores add column if not exists delivery_enabled boolean not null default false;');
    expect(normalized).toContain('alter table stores add column if not exists shipping_amount numeric(12,2) null;');
    expect(normalized).toContain('check (shipping_amount is null or shipping_amount >= 0)');
    expect(normalized).toContain('check (dine_in_enabled or pickup_enabled or delivery_enabled)');
    expect(normalized).not.toContain('update stores');
  });

  it('agrega los campos de cumplimiento en orders con CHECK seguros frente a NULL', () => {
    for (const column of ['delivery_mode varchar(20)', 'table_number varchar(20)', 'delivery_address varchar(255)',
      'delivery_floor varchar(100)', 'delivery_phone varchar(30)', 'shipping_amount numeric(12,2)']) {
      expect(normalized).toContain(`alter table orders add column if not exists ${column} null;`);
    }
    expect(normalized).toContain("check (delivery_mode is null or delivery_mode in ('en_el_local', 'retiro', 'envio'))");
    expect(normalized).toContain('check (shipping_amount is null or (shipping_amount >= 0 and shipping_amount <= total))');
    expect(normalized).toContain('delivery_mode is distinct from \'envio\' or (delivery_address is not null and delivery_phone is not null)');
    expect(normalized).toContain('table_number is null or delivery_mode is not distinct from \'en_el_local\'');
    expect(normalized).toContain('delivery_mode is not distinct from \'envio\' or (delivery_address is null and delivery_floor is null and delivery_phone is null and shipping_amount is null)');
    expect(normalized).not.toContain('update orders');
  });

  it('crea store_hours con la forma de product_availability_slots, indice y comentarios', () => {
    expect(normalized).toContain('create table if not exists store_hours');
    expect(normalized).toContain('constraint ck_store_hours_schedule check (days between 1 and 127 and end_time > start_time)');
    expect(normalized).toContain('constraint fk_store_hours_store foreign key (store_id) references stores(store_id) on delete cascade');
    expect(normalized).toContain('tenant_id uuid not null references tenants(tenant_id)');
    expect(normalized).toContain('create index if not exists ix_store_hours_store on store_hours (store_id);');
    expect(normalized).toContain('comment on table store_hours is');
    expect(normalized).toContain('comment on index ix_store_hours_store is');
  });

  it('es idempotente y no usa BEGIN/COMMIT', () => {
    expect(normalized).not.toMatch(/\bbegin\b/);
    expect(normalized).not.toMatch(/\bcommit\b/);
    expect(normalized).toContain('drop constraint if exists');
    expect(normalized).toContain('comment on constraint ck_orders_shipping_amount on orders is');
    expect(normalized).toContain('comment on column orders.delivery_mode is');
  });
});
