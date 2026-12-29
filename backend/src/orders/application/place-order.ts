import { BadRequestException } from "@nestjs/common";
import type { PaymentMethod } from "src/payments/domain/payment-status";
import { isAvailableAtLocalParts } from "src/shared/domain/availability";
import { effectivePriceAmount, groupPricesByProduct } from "src/shared/domain/pricing";
import { isWithinSlots, nextOpeningAt, toLocalDate, toLocalParts, type AvailabilitySlot } from "src/shared/domain/schedule";
import { resolveOrderDelivery, type DeliveryInput } from "../domain/order-delivery";
import { MAX_ORDER_LINES } from "../domain/order-limits";
import {
    invalidOptions, productsUnavailable, storeClosed, type InvalidOptionDetail, type UnavailableProduct,
} from "../domain/order.errors";
import type {
    IOrderRepository, NewOrderItem, OrderChildProduct, OrderCombo, OrderComboSlot, OrderComboSlotItem, OrderOption,
    OrderProduct, OrderProductOptionGroup, OrderStore,
} from "../domain/order.repository";

export interface PlaceOrderOption {
    option_id: string;
    // Ausente equivale a 1.
    quantity?: number;
}

// Hijo de un combo: item elegido de un slot ({ slot_item_id }) o entrada opcional de un hijo fijo ({ slot_id }).
export interface PlaceOrderChild {
    slot_item_id?: string;
    slot_id?: string;
    // Ausente equivale a []; modificadores del hijo (F5), no del combo.
    options?: PlaceOrderOption[];
}

export interface PlaceOrderItem {
    product_id: string;
    quantity: number;
    // Ausente equivale a [].
    options?: PlaceOrderOption[];
    // Ausente equivale a [].
    children?: PlaceOrderChild[];
}

export interface PlaceOrderInput extends DeliveryInput {
    items: PlaceOrderItem[];
    customer_name?: string | null;
    note?: string | null;
    source_screen_id?: string | null;
    // Lo resuelve el alta publica; el backoffice crea con NULL y cobra despues.
    payment_method?: PaymentMethod | null;
}

type OrderLine = NewOrderItem & { line_total: string };
interface ChosenOption { option: OrderOption; group: OrderProductOptionGroup; quantity: number }
// Hijo resuelto de una linea de combo, en el orden del slot y del item de la estructura.
interface ResolvedChild { slot: OrderComboSlot; item: OrderComboSlotItem; child: OrderChildProduct; chosen: ChosenOption[] }

// Money is computed in integer cents to avoid float drift.
const toCents = (amount: string) => Math.round(Number(amount) * 100);
const fromCents = (cents: number) => (cents / 100).toFixed(2);

const addSlot = (byOwner: Map<string, AvailabilitySlot[]>, ownerId: string, slot: AvailabilitySlot) => {
    const slots = byOwner.get(ownerId) ?? [];
    slots.push(slot);
    byOwner.set(ownerId, slots);
};

const optionsKey = (options: PlaceOrderOption[] | undefined) =>
    (options ?? []).map((option) => `${option.option_id}:${option.quantity ?? 1}`).sort().join(',');

const childKey = (child: PlaceOrderChild) =>
    `${child.slot_item_id !== undefined ? `i:${child.slot_item_id}` : `s:${child.slot_id}`}|${optionsKey(child.options)}`;

// Clave canonica del duplicado exacto (F5-D-9 extendida): producto + opciones + hijos, ordenados.
const canonicalLineKey = (item: PlaceOrderItem): string =>
    `${item.product_id}|${optionsKey(item.options)}|${(item.children ?? []).map(childKey).sort().join(';')}`;

const invalidChildEntry = () =>
    new BadRequestException({
        statusCode: 400,
        message: 'Cada hijo debe enviar slot_item_id o slot_id, pero no ambos',
        error: 'Bad Request',
    });

// Nucleo compartido del alta publica y del alta desde el backoffice.
// createdBy es null cuando el pedido lo crea un cliente anonimo. `now` es inyectable para los tests.
// enforceOpeningHours solo lo usa el alta publica; el personal puede cargar pedidos fuera de horario.
export async function placeOrder(
    orderRepository: IOrderRepository, tenantId: string, store: OrderStore, input: PlaceOrderInput, createdBy: string | null,
    now: Date = new Date(), enforceOpeningHours = false,
){
    const delivery = resolveOrderDelivery(store, input);
    const localDate = toLocalDate(now, store.timezone);
    const localNow = toLocalParts(now, store.timezone);
    if (enforceOpeningHours){
        const hours = store.opening_hours ?? [];
        if (!isWithinSlots(hours, localNow.dayBit, localNow.time)){
            throw storeClosed(nextOpeningAt(hours, now, store.timezone)?.toISOString() ?? null);
        }
    }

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

        // Combos y slots de los hijos; las asignaciones distinguen item inexistente de item de otro slot/combo.
        const inputProductIds = [...new Set(input.items.map((i) => i.product_id))];
        const childSlotItemIds = [...new Set(input.items.flatMap((item) =>
            (item.children ?? []).map((child) => child.slot_item_id).filter((id): id is string => Boolean(id))))];
        const [comboStructures, slotItemAssignments] = await Promise.all([
            tx.findComboStructures(tenantId, inputProductIds),
            tx.findComboSlotItems(tenantId, childSlotItemIds),
        ]);
        const comboByProduct = new Map<string, OrderCombo>(comboStructures.map((combo) => [combo.combo_id, combo]));
        const assignmentById = new Map(slotItemAssignments.map((assignment) => [assignment.slot_item_id, assignment]));

        const childIds = [...new Set(comboStructures.flatMap((combo) =>
            combo.slots.flatMap((slot) => slot.items.map((item) => item.product_id))))];
        const children = childIds.length === 0 ? [] : await tx.findProductsByIds(tenantId, store.store_id, childIds);
        const childById = new Map(children.map((child) => [child.product_id, child]));

        // Todos existen y estan habilitados: cargar franjas, precios, grupos y opciones por lote.
        // Las franjas y los grupos de los hijos se suman a las consultas por lote (F6).
        const categoryIds = [...new Set([
            ...products.map((p) => p.category_id).filter((id): id is string => Boolean(id)),
            ...children.map((child) => child.category_id),
        ])];
        const availabilityProductIds = [...new Set([...inputProductIds, ...childIds])];
        const [productSlotRows, categorySlotRows, priceRows, groupRows] = await Promise.all([
            tx.findProductSlots(tenantId, availabilityProductIds),
            tx.findCategorySlots(tenantId, categoryIds),
            tx.findProductPrices(tenantId, inputProductIds),
            tx.findProductOptionGroups(tenantId, availabilityProductIds),
        ]);
        const optionRows = await tx.findOptions(tenantId, [...new Set(groupRows.map((group) => group.group_id))]);
        const priceSlotRows = await tx.findProductPriceSlots(tenantId, priceRows.map((price) => price.price_id));

        const productSlots = new Map<string, AvailabilitySlot[]>();
        for (const row of productSlotRows) addSlot(productSlots, row.product_id, row);
        const categorySlots = new Map<string, AvailabilitySlot[]>();
        for (const row of categorySlotRows) addSlot(categorySlots, row.category_id, row);
        const pricesByProduct = groupPricesByProduct(priceRows, priceSlotRows);

        // El catalogo de opciones del pedido es la union de los grupos asignados a sus productos y a sus hijos:
        // una opcion ausente no existe o es de otro tenant; una presente de un grupo no asignado es option_not_assigned.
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

        // 1) Estructura de la seleccion: 400 INVALID_OPTIONS antes de evaluar carreras o precios.
        const invalid: InvalidOptionDetail[] = [];
        const duplicateKeys = new Set<string>();
        const chosenByLine: ChosenOption[][] = [];
        const resolvedByLine: ResolvedChild[][] = [];

        const validateOptions = (
            selections: PlaceOrderOption[] | undefined,
            groups: OrderProductOptionGroup[],
            detail: Pick<InvalidOptionDetail, 'line_index' | 'child_index' | 'slot_id' | 'slot_item_id'>,
        ): ChosenOption[] => {
            const groupById = new Map(groups.map((group) => [group.group_id, group]));
            const seen = new Set<string>();
            const chosen: ChosenOption[] = [];
            for (const selected of selections ?? []){
                if (seen.has(selected.option_id)){
                    invalid.push({ ...detail, option_id: selected.option_id, reason: 'option_duplicated' });
                    continue;
                }
                seen.add(selected.option_id);

                const option = optionById.get(selected.option_id);
                if (!option){
                    invalid.push({ ...detail, option_id: selected.option_id, reason: 'option_not_found' });
                    continue;
                }
                const group = groupById.get(option.group_id);
                if (!group){
                    invalid.push({ ...detail, option_id: selected.option_id, reason: 'option_not_assigned' });
                    continue;
                }
                const quantity = selected.quantity ?? 1;
                if (!Number.isInteger(quantity) || quantity < 1 || quantity > option.max_quantity){
                    invalid.push({ ...detail, option_id: selected.option_id, reason: 'quantity_range' });
                    continue;
                }
                chosen.push({ option, group, quantity });
            }

            // Reglas por grupo asignado: obligatorio (min_select), minimo y maximo.
            for (const group of groups){
                const count = chosen.filter((choice) => choice.group.group_id === group.group_id).length;
                if (count === 0 && group.min_select >= 1){
                    invalid.push({ ...detail, group_id: group.group_id, reason: 'group_missing' });
                } else if (count < group.min_select){
                    invalid.push({ ...detail, group_id: group.group_id, reason: 'selection_min' });
                } else if (count > group.max_select){
                    invalid.push({ ...detail, group_id: group.group_id, reason: 'selection_max' });
                }
            }
            return chosen;
        };

        input.items.forEach((item, lineIndex) => {
            const key = canonicalLineKey(item);
            if (duplicateKeys.has(key)){
                invalid.push({ line_index: lineIndex, reason: 'line_duplicated' });
            }
            duplicateKeys.add(key);

            const combo = comboByProduct.get(item.product_id);
            // Opciones propias del combo (modificadores genericos): como cualquier producto.
            chosenByLine.push(validateOptions(item.options, groupsByProduct.get(item.product_id) ?? [], { line_index: lineIndex }));

            if (!combo){
                // Un producto simple no admite hijos.
                for (const [childIndex, entry] of (item.children ?? []).entries()){
                    if ((entry.slot_item_id !== undefined) === (entry.slot_id !== undefined)) throw invalidChildEntry();
                    invalid.push(entry.slot_item_id !== undefined
                        ? { line_index: lineIndex, child_index: childIndex, slot_item_id: entry.slot_item_id, reason: 'slot_item_not_assigned' }
                        : { line_index: lineIndex, child_index: childIndex, slot_id: entry.slot_id, reason: 'slot_not_found' });
                }
                resolvedByLine.push([]);
                return;
            }

            // Un hijo de combo referenciado por la estructura debe ser simple (defensivo: se valida al guardar).
            for (const slot of combo.slots){
                for (const structureItem of slot.items){
                    const child = childById.get(structureItem.product_id);
                    if (!child || child.product_type === 'combo'){
                        invalid.push({ line_index: lineIndex, slot_id: slot.slot_id, reason: 'slot_item_not_assigned' });
                    }
                }
            }

            const choiceSelections = new Map<string, { item: OrderComboSlotItem; childIndex: number }[]>();
            const fixedEntries = new Map<string, { slot: OrderComboSlot; childIndex: number }>();
            const chosenByChildIndex = new Map<number, ChosenOption[]>();
            const seenChoiceItems = new Set<string>();
            const seenFixedSlots = new Set<string>();

            for (const [childIndex, entry] of (item.children ?? []).entries()){
                if ((entry.slot_item_id !== undefined) === (entry.slot_id !== undefined)) throw invalidChildEntry();

                if (entry.slot_item_id !== undefined){
                    const ownerSlot = combo.slots.find((slot) => slot.items.some((it) => it.slot_item_id === entry.slot_item_id));
                    const structureItem = ownerSlot?.items.find((it) => it.slot_item_id === entry.slot_item_id);
                    if (!ownerSlot || !structureItem){
                        const assignment = assignmentById.get(entry.slot_item_id);
                        invalid.push({
                            line_index: lineIndex, child_index: childIndex, slot_item_id: entry.slot_item_id,
                            reason: assignment ? 'slot_item_not_assigned' : 'slot_item_not_found',
                        });
                        continue;
                    }
                    if (ownerSlot.kind !== 'choice' || seenChoiceItems.has(entry.slot_item_id)){
                        invalid.push({
                            line_index: lineIndex, child_index: childIndex, slot_id: ownerSlot.slot_id, slot_item_id: entry.slot_item_id,
                            reason: ownerSlot.kind !== 'choice' ? 'slot_item_not_assigned' : 'slot_item_duplicated',
                        });
                        continue;
                    }
                    seenChoiceItems.add(entry.slot_item_id);
                    const child = childById.get(structureItem.product_id);
                    if (!child || child.product_type === 'combo'){
                        invalid.push({ line_index: lineIndex, child_index: childIndex, slot_id: ownerSlot.slot_id, slot_item_id: entry.slot_item_id, reason: 'slot_item_not_assigned' });
                        continue;
                    }
                    chosenByChildIndex.set(childIndex, validateOptions(entry.options, groupsByProduct.get(child.product_id) ?? [], {
                        line_index: lineIndex, child_index: childIndex, slot_id: ownerSlot.slot_id, slot_item_id: entry.slot_item_id,
                    }));
                    const selections = choiceSelections.get(ownerSlot.slot_id) ?? [];
                    selections.push({ item: structureItem, childIndex });
                    choiceSelections.set(ownerSlot.slot_id, selections);
                    continue;
                }

                // Entrada de hijo fijo: solo aporta las opciones; el servidor expande el hijo de la estructura.
                const slot = combo.slots.find((it) => it.slot_id === entry.slot_id);
                if (!slot || slot.kind !== 'fixed'){
                    invalid.push({ line_index: lineIndex, child_index: childIndex, slot_id: entry.slot_id, reason: 'slot_not_found' });
                    continue;
                }
                if (seenFixedSlots.has(slot.slot_id)){
                    invalid.push({ line_index: lineIndex, child_index: childIndex, slot_id: slot.slot_id, reason: 'slot_duplicated' });
                    continue;
                }
                seenFixedSlots.add(slot.slot_id);
                const structureItem = slot.items[0];
                const child = structureItem ? childById.get(structureItem.product_id) : undefined;
                if (!structureItem || !child || child.product_type === 'combo'){
                    invalid.push({ line_index: lineIndex, child_index: childIndex, slot_id: slot.slot_id, reason: 'slot_not_found' });
                    continue;
                }
                chosenByChildIndex.set(childIndex, validateOptions(entry.options, groupsByProduct.get(child.product_id) ?? [], {
                    line_index: lineIndex, child_index: childIndex, slot_id: slot.slot_id,
                }));
                fixedEntries.set(slot.slot_id, { slot, childIndex });
            }

            // Un hijo fijo con grupo obligatorio exige su entrada (F6-N7).
            for (const slot of combo.slots){
                if (slot.kind !== 'fixed' || fixedEntries.has(slot.slot_id)) continue;
                const structureItem = slot.items[0];
                const child = structureItem ? childById.get(structureItem.product_id) : undefined;
                if (!child) continue;
                if ((groupsByProduct.get(child.product_id) ?? []).some((group) => group.min_select >= 1)){
                    invalid.push({ line_index: lineIndex, slot_id: slot.slot_id, reason: 'group_missing' });
                }
            }

            // Reglas por slot de eleccion: cuenta items distintos, no cantidades.
            for (const slot of combo.slots){
                if (slot.kind !== 'choice') continue;
                const count = (choiceSelections.get(slot.slot_id) ?? []).length;
                if (count === 0 && slot.min_select >= 1){
                    invalid.push({ line_index: lineIndex, slot_id: slot.slot_id, reason: 'slot_missing' });
                } else if (count < slot.min_select){
                    invalid.push({ line_index: lineIndex, slot_id: slot.slot_id, reason: 'slot_selection_min' });
                } else if (count > slot.max_select){
                    invalid.push({ line_index: lineIndex, slot_id: slot.slot_id, reason: 'slot_selection_max' });
                }
            }

            // Hijos en el orden de la estructura (slots por sort_order; items por sort_order).
            const resolved: ResolvedChild[] = [];
            for (const slot of combo.slots){
                if (slot.kind === 'fixed'){
                    const entry = fixedEntries.get(slot.slot_id);
                    for (const structureItem of slot.items){
                        const child = childById.get(structureItem.product_id);
                        if (!child) continue;
                        resolved.push({ slot, item: structureItem, child, chosen: entry ? chosenByChildIndex.get(entry.childIndex) ?? [] : [] });
                    }
                } else {
                    const selections = choiceSelections.get(slot.slot_id) ?? [];
                    for (const structureItem of slot.items){
                        const selection = selections.find((it) => it.item.slot_item_id === structureItem.slot_item_id);
                        if (!selection) continue;
                        const child = childById.get(structureItem.product_id);
                        if (!child) continue;
                        resolved.push({ slot, item: structureItem, child, chosen: chosenByChildIndex.get(selection.childIndex) ?? [] });
                    }
                }
            }
            resolvedByLine.push(resolved);
        });

        // Tope de 500 lineas contando la expansion real: combo + hijos fijos/elegidos + opciones de hijos + propias.
        const totalLines = input.items.reduce((sum, item, lineIndex) => {
            const ownOptions = item.options?.length ?? 0;
            const childrenOfLine = resolvedByLine[lineIndex] ?? [];
            return sum + 1 + ownOptions + childrenOfLine.reduce((count, child) => count + 1 + child.chosen.length, 0);
        }, 0);
        if (totalLines > MAX_ORDER_LINES){
            invalid.push({ reason: 'lines_limit' });
        }

        if (invalid.length > 0){
            throw invalidOptions(invalid);
        }

        // 2) Carreras 409: opcion desactivada, franjas del combo, disponibilidad de los hijos.
        input.items.forEach((item, lineIndex) => {
            const product = byId.get(item.product_id)!;
            const inactive = chosenByLine[lineIndex].find((choice) => !choice.option.is_active);
            if (inactive){
                details.push({
                    product_id: product.product_id, name: product.name, reason: 'option_unavailable', option_id: inactive.option.option_id,
                });
            }
            for (const child of resolvedByLine[lineIndex] ?? []){
                const inactiveChild = child.chosen.find((choice) => !choice.option.is_active);
                if (inactiveChild){
                    details.push({
                        product_id: product.product_id, name: product.name, reason: 'option_unavailable', option_id: inactiveChild.option.option_id,
                    });
                }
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
        // F6-D-5: un hijo agotado o fuera de sus franjas deja el combo no disponible; un slot choice bajo min_select tambien.
        const childAvailable = (child: OrderChildProduct) => !child.sold_out && isAvailableAtLocalParts({
            is_available: true,
            categorySlots: categorySlots.get(child.category_id) ?? [],
            productSlots: productSlots.get(child.product_id) ?? [],
        }, localNow);
        input.items.forEach((item, lineIndex) => {
            const combo = comboByProduct.get(item.product_id);
            if (!combo) return;
            const product = byId.get(item.product_id)!;
            const blockers = new Map<string, OrderChildProduct>();
            let lackingSlot = false;
            for (const slot of combo.slots){
                if (slot.kind === 'fixed'){
                    for (const structureItem of slot.items){
                        const child = childById.get(structureItem.product_id);
                        if (child && !childAvailable(child)) blockers.set(child.product_id, child);
                    }
                } else {
                    const availableItems = slot.items.filter((structureItem) => {
                        const child = childById.get(structureItem.product_id);
                        return child ? childAvailable(child) : false;
                    });
                    if (availableItems.length < slot.min_select){
                        lackingSlot = true;
                        const unavailable = slot.items
                            .map((structureItem) => childById.get(structureItem.product_id))
                            .find((child): child is OrderChildProduct => Boolean(child) && !childAvailable(child!));
                        if (unavailable) blockers.set(unavailable.product_id, unavailable);
                    }
                    // El item elegido tiene que estar disponible aunque el slot alcance el minimo con otros.
                    for (const resolved of resolvedByLine[lineIndex] ?? []){
                        if (resolved.slot.slot_id === slot.slot_id && !childAvailable(resolved.child)){
                            blockers.set(resolved.child.product_id, resolved.child);
                        }
                    }
                }
            }
            for (const child of blockers.values()){
                details.push({
                    product_id: item.product_id, name: product.name, reason: 'child_unavailable',
                    child_product_id: child.product_id, child_name: child.name,
                });
            }
            if (blockers.size === 0 && lackingSlot){
                details.push({ product_id: item.product_id, name: product.name, reason: 'child_unavailable' });
            }
        });
        if (details.length > 0){
            throw productsUnavailable(details);
        }

        // 3) Precio: combo = vigente F3; hijo = price_delta x (item x combo); opcion = delta x cantidad del padre inmediato.
        //    Numeracion depth-first: combo n, sus hijos y las opciones de cada hijo a continuacion, opciones propias despues.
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
            for (const child of resolvedByLine[lineIndex] ?? []){
                const childQuantity = child.item.quantity * item.quantity;
                const childLineNumber = lineNumber++;
                lines.push({
                    line_number: childLineNumber,
                    line_type: 'combo_child',
                    parent_line_number: parentLineNumber,
                    group_id: null,
                    group_name: null,
                    option_id: null,
                    product_id: child.child.product_id,
                    product_name: child.child.name,
                    unit_price: child.item.price_delta,
                    quantity: childQuantity,
                    line_total: fromCents(toCents(child.item.price_delta) * childQuantity),
                });
                for (const choice of child.chosen){
                    const quantity = choice.quantity * childQuantity;
                    lines.push({
                        line_number: lineNumber++,
                        line_type: 'option',
                        parent_line_number: childLineNumber,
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
            }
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
        const productsTotal = fromCents(lines.reduce((sum, line) => sum + toCents(line.line_total), 0));
        const shippingCents = delivery.shipping_amount !== null && toCents(delivery.shipping_amount) > 0
            ? toCents(delivery.shipping_amount)
            : 0;
        const total = fromCents(toCents(productsTotal) + shippingCents);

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
            delivery_mode: delivery.delivery_mode, table_number: delivery.table_number,
            delivery_address: delivery.delivery_address, delivery_floor: delivery.delivery_floor,
            delivery_phone: delivery.delivery_phone, shipping_amount: delivery.shipping_amount,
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
            delivery_mode: delivery.delivery_mode,
            table_number: delivery.table_number,
            shipping_amount: delivery.shipping_amount,
            total,
            payment: { method: paymentMethod, status: 'pendiente' as const },
            created_at,
            items: lines,
        };
    });
}
