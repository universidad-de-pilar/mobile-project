import type { PaymentMethod } from "src/payments/domain/payment-status";
import { productsUnavailable, type UnavailableProduct } from "../domain/order.errors";
import type { IOrderRepository, OrderStore } from "../domain/order.repository";

export interface PlaceOrderInput {
    items: { product_id: string; quantity: number }[];
    customer_name?: string | null;
    note?: string | null;
    source_screen_id?: string | null;
    // Lo resuelve el alta publica; el backoffice crea con NULL y cobra despues.
    payment_method?: PaymentMethod | null;
}

// Money is computed in integer cents to avoid float drift.
const toCents = (amount: string) => Math.round(Number(amount) * 100);
const fromCents = (cents: number) => (cents / 100).toFixed(2);

// Nucleo compartido del alta publica y del alta desde el backoffice.
// createdBy es null cuando el pedido lo crea un cliente anonimo.
export async function placeOrder(
    orderRepository: IOrderRepository, tenantId: string, store: OrderStore, input: PlaceOrderInput, createdBy: string | null,
){
    return orderRepository.transaction(async (tx) => {
        const products = await tx.findProducts(tenantId, store.store_id, input.items.map((i) => i.product_id));
        const byId = new Map(products.map((p) => [p.product_id, p]));

        const details: UnavailableProduct[] = [];
        for (const item of input.items){
            const product = byId.get(item.product_id);
            if (!product){
                details.push({ product_id: item.product_id, reason: 'not_found' });
            } else if (!product.is_available){
                details.push({ product_id: item.product_id, name: product.name, reason: 'unavailable' });
            }
        }
        if (details.length > 0){
            throw productsUnavailable(details);
        }

        const lines = input.items.map((item, index) => {
            const product = byId.get(item.product_id)!;
            return {
                line_number: index + 1,
                product_id: item.product_id,
                product_name: product.name,
                unit_price: product.price,
                quantity: item.quantity,
                line_total: fromCents(toCents(product.price) * item.quantity),
            };
        });
        const total = fromCents(lines.reduce((sum, l) => sum + toCents(l.line_total), 0));

        const sourceScreenId = input.source_screen_id && await tx.isActiveScreen(tenantId, store.store_id, input.source_screen_id)
            ? input.source_screen_id
            : null;
        const customerName = input.customer_name || null;
        const note = input.note || null;
        const paymentMethod = input.payment_method ?? null;

        const orderNumber = await tx.nextOrderNumber(tenantId);
        const { order_id, created_at } = await tx.insertOrder(tenantId, {
            store_id: store.store_id, order_number: orderNumber, source_screen_id: sourceScreenId,
            customer_name: customerName, note, total, payment_method: paymentMethod, payment_status: 'pendiente',
            ...(createdBy ? { created_by: createdBy } : {}),
        });
        await tx.insertItems(tenantId, order_id, lines.map(({ line_total, ...item }) => item));

        return {
            order_id,
            order_number: orderNumber,
            status: 'generada' as const,
            store: { name: store.name, slug: store.slug },
            customer_name: customerName,
            note,
            total,
            payment: { method: paymentMethod, status: 'pendiente' as const },
            created_at,
            items: lines,
        };
    });
}
