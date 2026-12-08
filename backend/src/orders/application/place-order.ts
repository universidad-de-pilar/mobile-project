import type { PaymentMethod } from "src/payments/domain/payment-status";
import { isAvailableAtLocalParts } from "src/shared/domain/availability";
import { effectivePriceAmount, groupPricesByProduct } from "src/shared/domain/pricing";
import { toLocalDate, toLocalParts, type AvailabilitySlot } from "src/shared/domain/schedule";
import { MAX_ORDER_LINES } from "../domain/order-limits";
import {
    invalidOptions, productsUnavailable, type InvalidOptionDetail, type UnavailableProduct,
} from "../domain/order.errors";
import type {
    IOrderRepository, NewOrderItem, OrderOption, OrderProduct, OrderProductOptionGroup, OrderStore,
} from "../domain/order.repository";

export interface PlaceOrderOption {
    option_id: string;
    // Ausente equivale a 1.
    quantity?: number;
}

export interface PlaceOrderItem {
    product_id: string;
    quantity: number;
    // Ausente equivale a [].
    options?: PlaceOrderOption[];
}

export interface PlaceOrderInput {
    items: PlaceOrderItem[];
    customer_name?: string | null;
    note?: string | null;
    source_screen_id?: string | null;
    // Lo resuelve el alta publica; el backoffice crea con NULL y cobra despues.
    payment_method?: PaymentMethod | null;
}

type OrderLine = NewOrderItem & { line_total: string };
interface ChosenOption { option: OrderOption; group: OrderProductOptionGroup; quantity: number }

// Money is computed in integer cents to avoid float drift.
const toCents = (amount: string) => Math.round(Number(amount) * 100);
const fromCents = (cents: number) => (cents / 100).toFixed(2);

const addSlot = (byOwner: Map<string, AvailabilitySlot[]>, ownerId: string, slot: AvailabilitySlot) => {
    const slots = byOwner.get(ownerId) ?? [];
    slots.push(slot);
    byOwner.set(ownerId, slots);
};

// Clave canonica del duplicado exacto (F5-D-9): producto + conjunto ordenado de opciones y cantidades.
const canonicalLineKey = (item: PlaceOrderItem): string =>
    `${item.product_id}|${(item.options ?? []).map((option) => `${option.option_id}:${option.quantity ?? 1}`).sort().join(',')}`;

// Nucleo compartido del alta publica y del alta desde el backoffice.
// createdBy es null cuando el pedido lo crea un cliente anonimo. `now` es inyectable para los tests.
export async function placeOrder(
    orderRepository: IOrderRepository, tenantId: string, store: OrderStore, input: PlaceOrderInput, createdBy: string | null, now: Date = new Date(),
){
    return orderRepository.transaction(async (tx) => {
        const products = await tx.findProducts(tenantId, store.store_id, input.items.map((i) => i.product_id));
        const byId = new Map(products.map((p) => [p.product_id, p]));

        const details: UnavailableProduct[] = [];
        for (const item of input.items){
            const product = byId.get(item.product_id);
            if (!product){
                details.push({ product_id: item.product_id, reason: 'not_found' });
            } else if (product.sold_out){
                details.push({ product_id: item.product_id, name: product.name, reason: 'unavailable' });
            }
        }
        if (details.length > 0){
            throw productsUnavailable(details);
        }

        // Todos existen y estan habilitados: cargar franjas, precios, grupos y opciones por lote.
        const productIds = [...new Set(input.items.map((i) => i.product_id))];
        const categoryIds = [...new Set(products.map((p) => p.category_id).filter((id): id is string => Boolean(id)))];
        const [productSlotRows, categorySlotRows, priceRows, groupRows] = await Promise.all([
            tx.findProductSlots(tenantId, productIds),
            tx.findCategorySlots(tenantId, categoryIds),
            tx.findProductPrices(tenantId, productIds),
            tx.findProductOptionGroups(tenantId, productIds),
        ]);
        const optionRows = await tx.findOptions(tenantId, [...new Set(groupRows.map((group) => group.group_id))]);
        const priceSlotRows = await tx.findProductPriceSlots(tenantId, priceRows.map((price) => price.price_id));

        const productSlots = new Map<string, AvailabilitySlot[]>();
        for (const row of productSlotRows) addSlot(productSlots, row.product_id, row);
        const categorySlots = new Map<string, AvailabilitySlot[]>();
        for (const row of categorySlotRows) addSlot(categorySlots, row.category_id, row);
        const pricesByProduct = groupPricesByProduct(priceRows, priceSlotRows);

        // El catalogo de opciones del pedido es la union de los grupos asignados a sus productos:
        // una opcion ausente no existe o es de otro tenant; una presente de un grupo no asignado a la
        // linea es option_not_assigned (F5-D-6).
        const groupsByProduct = new Map<string, OrderProductOptionGroup[]>();
        for (const group of groupRows){
            const groups = groupsByProduct.get(group.product_id) ?? [];
            groups.push(group);
            groupsByProduct.set(group.product_id, groups);
        }
        const optionById = new Map<string, OrderOption>();
        for (const option of optionRows){
            optionById.set(option.option_id, option);
        }

        // La fecha y la hora local del local se resuelven una sola vez por pedido y se reutilizan en cada item.
        const localDate = toLocalDate(now, store.timezone);
        const localNow = toLocalParts(now, store.timezone);

        // 1) Estructura de la seleccion: 400 INVALID_OPTIONS antes de evaluar carreras o precios.
        const invalid: InvalidOptionDetail[] = [];
        const totalLines = input.items.reduce((sum, item) => sum + 1 + (item.options?.length ?? 0), 0);
        if (totalLines > MAX_ORDER_LINES){
            invalid.push({ reason: 'lines_limit' });
        }

        const duplicateKeys = new Set<string>();
        const chosenByLine: ChosenOption[][] = [];
        input.items.forEach((item, lineIndex) => {
            const key = canonicalLineKey(item);
            if (duplicateKeys.has(key)){
                invalid.push({ line_index: lineIndex, reason: 'line_duplicated' });
            }
            duplicateKeys.add(key);

            const groups = groupsByProduct.get(item.product_id) ?? [];
            const groupById = new Map(groups.map((group) => [group.group_id, group]));
            const seen = new Set<string>();
            const chosen: ChosenOption[] = [];
            for (const selected of item.options ?? []){
                if (seen.has(selected.option_id)){
                    invalid.push({ line_index: lineIndex, option_id: selected.option_id, reason: 'option_duplicated' });
                    continue;
                }
                seen.add(selected.option_id);

                const option = optionById.get(selected.option_id);
                if (!option){
                    invalid.push({ line_index: lineIndex, option_id: selected.option_id, reason: 'option_not_found' });
                    continue;
                }
                const group = groupById.get(option.group_id);
                if (!group){
                    invalid.push({ line_index: lineIndex, option_id: selected.option_id, reason: 'option_not_assigned' });
                    continue;
                }
                const quantity = selected.quantity ?? 1;
                if (!Number.isInteger(quantity) || quantity < 1 || quantity > option.max_quantity){
                    invalid.push({ line_index: lineIndex, option_id: selected.option_id, reason: 'quantity_range' });
                    continue;
                }
                chosen.push({ option, group, quantity });
            }

            // Reglas por grupo asignado al producto: obligatorio (min_select), minimo y maximo.
            for (const group of groups){
                const count = chosen.filter((choice) => choice.group.group_id === group.group_id).length;
                if (count === 0 && group.min_select >= 1){
                    invalid.push({ line_index: lineIndex, group_id: group.group_id, reason: 'group_missing' });
                } else if (count < group.min_select){
                    invalid.push({ line_index: lineIndex, group_id: group.group_id, reason: 'selection_min' });
                } else if (count > group.max_select){
                    invalid.push({ line_index: lineIndex, group_id: group.group_id, reason: 'selection_max' });
                }
            }
            chosenByLine.push(chosen);
        });
        if (invalid.length > 0){
            throw invalidOptions(invalid);
        }

        // 2) Carreras 409: opcion desactivada, luego franjas de producto y categoria.
        input.items.forEach((item, lineIndex) => {
            const inactive = chosenByLine[lineIndex].find((choice) => !choice.option.is_active);
            if (inactive){
                const product = byId.get(item.product_id)!;
                details.push({
                    product_id: product.product_id, name: product.name, reason: 'option_unavailable', option_id: inactive.option.option_id,
                });
            }
        });
        for (const item of input.items){
            const product = byId.get(item.product_id)!;
            const available = isAvailableAtLocalParts({
                is_available: true,
                categorySlots: categorySlots.get(product.category_id) ?? [],
                productSlots: productSlots.get(product.product_id) ?? [],
            }, localNow);
            if (!available){
                details.push({ product_id: item.product_id, name: product.name, reason: 'out_of_schedule' });
            }
        }
        if (details.length > 0){
            throw productsUnavailable(details);
        }

        // 3) Precio: padre = vigente F3; hijas = delta snapshot x (cantidad opcion x cantidad padre).
        //    Numeracion depth-first: padre n, sus hijas n+1..n+k, siguiente padre n+k+1.
        const lines: OrderLine[] = [];
        let lineNumber = 1;
        input.items.forEach((item, lineIndex) => {
            const product = byId.get(item.product_id) as OrderProduct;
            const parentLineNumber = lineNumber++;
            const unitPrice = effectivePriceAmount(
                product.price,
                pricesByProduct.get(product.product_id) ?? [],
                localDate,
                localNow.dayBit,
                localNow.time,
            );
            lines.push({
                line_number: parentLineNumber,
                line_type: 'product',
                parent_line_number: null,
                group_id: null,
                group_name: null,
                option_id: null,
                product_id: item.product_id,
                product_name: product.name,
                unit_price: unitPrice,
                quantity: item.quantity,
                line_total: fromCents(toCents(unitPrice) * item.quantity),
            });
            for (const choice of chosenByLine[lineIndex]){
                const quantity = choice.quantity * item.quantity;
                lines.push({
                    line_number: lineNumber++,
                    line_type: 'option',
                    parent_line_number: parentLineNumber,
                    group_id: choice.group.group_id,
                    group_name: choice.group.group_name,
                    option_id: choice.option.option_id,
                    product_id: null,
                    product_name: choice.option.name,
                    unit_price: choice.option.price_delta,
                    quantity,
                    line_total: fromCents(toCents(choice.option.price_delta) * quantity),
                });
            }
        });
        const total = fromCents(lines.reduce((sum, line) => sum + toCents(line.line_total), 0));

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
        // line_total es columna generada: el INSERT solo lleva los campos de la linea.
        const newItems: NewOrderItem[] = lines.map((line) => ({
            line_number: line.line_number,
            line_type: line.line_type,
            parent_line_number: line.parent_line_number,
            group_id: line.group_id,
            group_name: line.group_name,
            option_id: line.option_id,
            product_id: line.product_id,
            product_name: line.product_name,
            unit_price: line.unit_price,
            quantity: line.quantity,
        }));
        await tx.insertItems(tenantId, order_id, newItems);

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
