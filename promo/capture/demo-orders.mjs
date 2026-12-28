// Crea pedidos de demo variados en efectivo por la API pública y cobra varios en efectivo por la API autenticada.
// Imprime solo conteos. No usa nombres de clientes reales ni Mercado Pago.
import { API, INVENTED_NAMES, STORE, apiLogin, publicCatalog, publicHeaders } from './shared.mjs';

const ORDER_COUNT = 16;
const COLLECT_COUNT = 6;

const catalog = await publicCatalog();
const byName = new Map(catalog.categories.flatMap((c) => c.products.map((p) => [p.name, p])));

function must(name) {
  const p = byName.get(name);
  if (!p) throw new Error(`Producto no encontrado en el catálogo: ${name}`);
  return p;
}

const combo = must('Cafe Americano + 2 Medialunas');
const comboSlots = combo.combo?.slots ?? [];
const fixedSlot = comboSlots.find((s) => s.kind === 'fixed');
const choiceSlot = comboSlots.find((s) => s.kind === 'choice');
const fixedCoffee = fixedSlot?.items?.[0];
const sizeGroup = fixedCoffee?.option_groups?.find((g) => g.name === 'Tamaño');
const optChico = sizeGroup?.options?.find((o) => o.name === 'Chico');
const optMediano = sizeGroup?.options?.find((o) => o.name === 'Mediano');
const optGrande = sizeGroup?.options?.find((o) => o.name === 'Grande');
const choiceBase = choiceSlot?.items?.find((i) => i.is_default) ?? choiceSlot?.items?.[0];
const choicePremium = choiceSlot?.items?.find((i) => !i.is_default);

const americano = must('Americano');
const sizeAmerican = americano.option_groups?.find((g) => g.name === 'Tamaño');
const amerMediano = sizeAmerican?.options?.find((o) => o.name === 'Mediano');

const simple = (name, quantity = 1) => ({ product_id: must(name).product_id, quantity });
const americanoCon = (option) => ({
  product_id: americano.product_id,
  quantity: 1,
  ...(option ? { options: [{ option_id: option.option_id, quantity: 1 }] } : {}),
});
const comboCon = (sizeOption, premium) => ({
  product_id: combo.product_id,
  quantity: 1,
  ...(fixedSlot
    ? {
        children: [
          {
            slot_id: fixedSlot.slot_id,
            ...(sizeOption ? { options: [{ option_id: sizeOption.option_id, quantity: 1 }] } : {}),
          },
          ...(choiceSlot && (premium ?? choiceBase)
            ? [{ slot_item_id: (premium ?? choiceBase).slot_item_id }]
            : []),
        ],
      }
    : {}),
});

// Plantillas variadas: bebidas, pastelería, salados, combos y variantes con recargo.
const baskets = [
  [comboCon(optChico, choiceBase), simple('Medialuna clásica')],
  [americanoCon(amerMediano), simple('Porción de torta')],
  [simple('Cappuccino'), simple('Medialuna con jamón y queso')],
  [comboCon(optMediano, choicePremium), simple('Muffin')],
  [simple('Café con leche', 2), simple('Medialuna clásica', 2)],
  [simple('Tostado de jamón y queso'), simple('Cappuccino')],
  [americanoCon(optGrande), simple('Porción de chipá (4 unid.)')],
  [comboCon(optGrande, choiceBase), simple('Medialuna clásica')],
  [simple('Sándwich de milanesa'), simple('Café con leche')],
  [simple('Espresso'), simple('Medialuna con jamón y queso', 2)],
  [comboCon(optChico, choicePremium), simple('Cappuccino')],
  [simple('Muffin', 2), simple('Café con leche')],
  [simple('Porción de torta'), americanoCon(optChico)],
  [comboCon(optMediano, choiceBase), simple('Tostado de jamón y queso')],
  [simple('Medialuna clásica', 3), simple('Espresso')],
  [simple('Café con leche'), simple('Medialuna clásica'), simple('Porción de chipá (4 unid.)')],
];

const headers = publicHeaders();
const created = [];
let createFailed = 0;
for (let i = 0; i < ORDER_COUNT; i++) {
  const name = INVENTED_NAMES[i % INVENTED_NAMES.length];
  const res = await fetch(`${API}/public/stores/${encodeURIComponent(STORE)}/orders`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ items: baskets[i % baskets.length], customer_name: name, payment_method: 'cash' }),
  });
  if (!res.ok) {
    createFailed++;
    continue;
  }
  const order = await res.json();
  created.push(order.order_id);
}

const { call } = await apiLogin();
let collected = 0;
let collectFailed = 0;
for (const id of created.slice(0, COLLECT_COUNT)) {
  try {
    await call(`/orders/${id}/payment/cash`, { method: 'POST' });
    collected++;
  } catch {
    collectFailed++;
  }
}

console.log(`Pedidos creados: ${created.length} (fallidos: ${createFailed})`);
console.log(`Cobrados en efectivo: ${collected} (fallidos: ${collectFailed})`);
console.log(`Total de pedidos de demo: ${created.length}`);
