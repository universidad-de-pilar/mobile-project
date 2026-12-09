import { BadRequestException } from '@nestjs/common';
import { invalidCombo, productNotFound } from './product.errors';

// Topes F6 (DTO, 400): acotan el payload del catalogo y las lineas por pedido.
export const MAX_COMBO_SLOTS = 8;
export const MAX_ITEMS_PER_SLOT = 20;
export const MAX_SLOT_ITEM_QUANTITY = 10;
export const MAX_SLOT_SELECT = 20;

// Misma regex que products.price; price_delta viaja como string de 2 decimales.
export const PRICE_PATTERN = /^[0-9]{1,7}(\.[0-9]{1,2})?$/;

export type ComboKind = 'fixed' | 'choice';
export type ProductType = 'simple' | 'combo';

// Estructura de escritura: ids opcionales para conservar la identidad (F6-N5).
export interface ComboSlotItemInput {
    slot_item_id?: string;
    product_id: string;
    quantity?: number;
    price_delta?: string;
    is_default?: boolean;
}

export interface ComboSlotInput {
    slot_id?: string;
    name?: string;
    kind: ComboKind;
    min_select?: number;
    max_select?: number;
    items: ComboSlotItemInput[];
}

export interface ComboStructureInput {
    slots: ComboSlotInput[];
}

export interface ComboSlotItem {
    slot_item_id?: string;
    product_id: string;
    quantity: number;
    price_delta: string;
    is_default: boolean;
}

export interface ComboSlot {
    slot_id?: string;
    name: string;
    kind: ComboKind;
    min_select: number;
    max_select: number;
    items: ComboSlotItem[];
}

export interface ComboStructure {
    slots: ComboSlot[];
}

// Forma de lectura embebida en Product: nombre del hijo y orden resueltos por lote.
export interface ProductSlotItem {
    slot_item_id: string;
    product_id: string;
    name: string;
    quantity: number;
    price_delta: string;
    is_default: boolean;
    sort_order: number;
}

export interface ProductSlot {
    slot_id: string;
    name: string;
    kind: ComboKind;
    min_select: number;
    max_select: number;
    sort_order: number;
    items: ProductSlotItem[];
}

export interface ProductCombo {
    slots: ProductSlot[];
}

// Fila plana de la lectura por lote (una por slot; LEFT JOIN para conservar slots sin items).
export interface ComboStructureRow {
    combo_id: string;
    slot_id: string;
    slot_name: string;
    kind: ComboKind;
    min_select: number;
    max_select: number;
    slot_sort_order: number;
    slot_item_id: string | null;
    product_id: string | null;
    item_name: string | null;
    quantity: number | null;
    price_delta: string | null;
    is_default: boolean | null;
    item_sort_order: number | null;
}

export type InvalidComboReason =
    | 'child_is_combo'
    | 'self_reference'
    | 'combo_without_slots'
    | 'fixed_slot_items'
    | 'fixed_slot_rules'
    | 'min_greater_than_max'
    | 'multiple_defaults';

export interface InvalidComboDetail {
    reason: InvalidComboReason;
    slot_index?: number;
    item_index?: number;
    product_id?: string;
}

// Producto hijo tal como lo devuelve la lectura por lote (sin el JOIN al menu).
export interface ComboChildProduct {
    product_id: string;
    name: string;
    product_type: ProductType;
}

const badRequest = (message: string) =>
    new BadRequestException({ statusCode: 400, message, error: 'Bad Request' });

// Forma y topes (400) mas las reglas que no dependen del producto hijo (422 INVALID_COMBO).
// El nombre de los slots fijos se autocompleta en resolveComboChildren con el del hijo.
export const normalizeComboStructure = (
    productId: string | null,
    combo: ComboStructureInput,
): ComboStructure => {
    if (combo.slots.length > MAX_COMBO_SLOTS) {
        throw badRequest(`At most ${MAX_COMBO_SLOTS} slots per combo`);
    }

    const details: InvalidComboDetail[] = [];
    const slotIds = new Set<string>();
    const itemIds = new Set<string>();

    const slots = combo.slots.map((slot, slotIndex): ComboSlot => {
        if (slot.kind !== 'fixed' && slot.kind !== 'choice') {
            throw badRequest('Slot kind must be fixed or choice');
        }
        if (slot.items.length > MAX_ITEMS_PER_SLOT) {
            throw badRequest(`At most ${MAX_ITEMS_PER_SLOT} items per slot`);
        }
        if (slot.slot_id !== undefined) {
            if (slotIds.has(slot.slot_id)) throw badRequest('A slot_id is repeated');
            slotIds.add(slot.slot_id);
        }

        const name = (slot.name ?? '').trim();
        let minSelect = slot.min_select ?? (slot.kind === 'fixed' ? 1 : 0);
        let maxSelect = slot.max_select ?? 1;
        if (!Number.isInteger(minSelect) || !Number.isInteger(maxSelect)) {
            throw badRequest('Slot min_select and max_select must be integers');
        }

        if (slot.kind === 'fixed') {
            if (slot.items.length !== 1) {
                details.push({ reason: 'fixed_slot_items', slot_index: slotIndex });
            }
            if (minSelect !== 1 || maxSelect !== 1) {
                details.push({ reason: 'fixed_slot_rules', slot_index: slotIndex });
            }
            minSelect = 1;
            maxSelect = 1;
        } else {
            if (minSelect < 0 || maxSelect < 1 || minSelect > MAX_SLOT_SELECT || maxSelect > MAX_SLOT_SELECT) {
                throw badRequest(`Slot min_select must be 0..${MAX_SLOT_SELECT} and max_select 1..${MAX_SLOT_SELECT}`);
            }
            if (minSelect > maxSelect) {
                details.push({ reason: 'min_greater_than_max', slot_index: slotIndex });
            }
            // En los fijos el nombre se fija al del hijo; en los de eleccion es obligatorio.
            if (name.length === 0 || name.length > 80) {
                throw badRequest('Slot name must be 1..80 characters');
            }
        }

        let defaults = 0;
        const items = slot.items.map((item, itemIndex): ComboSlotItem => {
            if (!item.product_id) throw badRequest('product_id is required in a slot item');
            if (productId !== null && item.product_id === productId) {
                details.push({ reason: 'self_reference', slot_index: slotIndex, item_index: itemIndex, product_id: item.product_id });
            }
            if (item.slot_item_id !== undefined) {
                if (itemIds.has(item.slot_item_id)) throw badRequest('A slot_item_id is repeated');
                itemIds.add(item.slot_item_id);
            }

            const quantity = item.quantity ?? 1;
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_SLOT_ITEM_QUANTITY) {
                throw badRequest(`Slot item quantity must be 1..${MAX_SLOT_ITEM_QUANTITY}`);
            }
            const priceDelta = item.price_delta ?? '0.00';
            if (!PRICE_PATTERN.test(priceDelta)) throw badRequest('Slot item price_delta is invalid');
            const isDefault = item.is_default ?? false;
            if (isDefault) defaults++;

            return {
                ...(item.slot_item_id !== undefined ? { slot_item_id: item.slot_item_id } : {}),
                product_id: item.product_id,
                quantity,
                price_delta: priceDelta,
                is_default: isDefault,
            };
        });

        if (defaults > 1) details.push({ reason: 'multiple_defaults', slot_index: slotIndex });

        return {
            ...(slot.slot_id !== undefined ? { slot_id: slot.slot_id } : {}),
            name,
            kind: slot.kind,
            min_select: minSelect,
            max_select: maxSelect,
            items,
        };
    });

    if (slots.length === 0) details.push({ reason: 'combo_without_slots' });
    if (details.length > 0) throw invalidCombo(details);
    return { slots };
};

// Existencia y tipo de los hijos (404/422) y nombre del slot fijo tomado del hijo.
export const resolveComboChildren = (
    combo: ComboStructure,
    products: ComboChildProduct[],
): ComboStructure => {
    const byId = new Map(products.map((product) => [product.product_id, product]));
    const details: InvalidComboDetail[] = [];

    const slots = combo.slots.map((slot, slotIndex): ComboSlot => {
        const items = slot.items.map((item, itemIndex): ComboSlotItem => {
            const child = byId.get(item.product_id);
            // El repositorio devuelve solo los hijos del tenant: faltante = inexistente o ajeno.
            if (!child) throw productNotFound();
            if (child.product_type === 'combo') {
                details.push({ reason: 'child_is_combo', slot_index: slotIndex, item_index: itemIndex, product_id: item.product_id });
            }
            return item;
        });
        const firstChild = items[0] ? byId.get(items[0].product_id) : undefined;
        const name = slot.kind === 'fixed' && firstChild ? firstChild.name.trim() : slot.name;
        return { ...slot, name, items };
    });

    if (details.length > 0) throw invalidCombo(details);
    return { slots };
};

// Agrupa las filas planas por combo conservando el orden de la consulta (slots e items).
export const groupComboStructures = (rows: ComboStructureRow[]): Map<string, ProductCombo> => {
    const byCombo = new Map<string, ProductCombo>();
    for (const row of rows) {
        let combo = byCombo.get(row.combo_id);
        if (!combo) {
            combo = { slots: [] };
            byCombo.set(row.combo_id, combo);
        }
        let slot = combo.slots[combo.slots.length - 1];
        if (!slot || slot.slot_id !== row.slot_id) {
            slot = {
                slot_id: row.slot_id,
                name: row.slot_name,
                kind: row.kind,
                min_select: row.min_select,
                max_select: row.max_select,
                sort_order: row.slot_sort_order,
                items: [],
            };
            combo.slots.push(slot);
        }
        if (row.slot_item_id !== null && row.product_id !== null) {
            slot.items.push({
                slot_item_id: row.slot_item_id,
                product_id: row.product_id,
                name: row.item_name ?? '',
                quantity: row.quantity ?? 1,
                price_delta: row.price_delta ?? '0.00',
                is_default: row.is_default ?? false,
                sort_order: row.item_sort_order ?? 0,
            });
        }
    }
    return byCombo;
};
