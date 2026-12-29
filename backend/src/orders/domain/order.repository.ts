import type { SqlExecutor } from 'src/db/unit-of-work';
import type { PaymentMethod, PaymentStatus } from 'src/payments/domain/payment-status';
import type { AvailabilitySlot } from 'src/shared/domain/schedule';
import type { DeliveryMode } from './order-delivery';
import type { OrderStatus } from './order-status';

export const ORDER_REPOSITORY = Symbol('ORDER_REPOSITORY')

export interface OrderStore {
    store_id: string;
    name: string;
    slug: string;
    whatsapp_number: string | null;
    // Zona IANA del local para evaluar las franjas del pedido.
    timezone: string;
    dine_in_enabled?: boolean;
    pickup_enabled?: boolean;
    delivery_enabled?: boolean;
    shipping_amount?: string | null;
    // Horarios de atencion en hora local; [] = siempre abierto.
    opening_hours?: AvailabilitySlot[];
}

export interface OrderProduct {
    product_id: string;
    category_id: string;
    name: string;
    price: string;
    // Estado por local: el producto esta en el menu pero agotado en ese local.
    sold_out: boolean;
}

export interface OrderProductSlot { product_id: string; days: number; start: string; end: string }
export interface OrderCategorySlot { category_id: string; days: number; start: string; end: string }
export interface OrderProductPrice { product_id: string; price_id: string; amount: string; from: string | null; to: string | null }
export interface OrderPriceSlot { price_id: string; days: number; start: string; end: string }

// Grupo asignado a un producto, en el orden del producto (F5-D-1/D-8).
export interface OrderProductOptionGroup {
    product_id: string;
    group_id: string;
    group_name: string;
    kind: 'variant' | 'modifier';
    selection_type: 'single' | 'multiple';
    min_select: number;
    max_select: number;
}

// Opcion de un grupo, en el orden canonico; el servidor lee el delta y el tope vigentes (RNF-001).
export interface OrderOption {
    option_id: string;
    group_id: string;
    name: string;
    price_delta: string;
    is_active: boolean;
    max_quantity: number;
}

// Estructura vigente de un combo del pedido, en orden canonico (F6).
export interface OrderComboSlotItem {
    slot_item_id: string;
    product_id: string;
    quantity: number;
    price_delta: string;
    is_default: boolean;
    sort_order: number;
}

export interface OrderComboSlot {
    slot_id: string;
    name: string;
    kind: 'fixed' | 'choice';
    min_select: number;
    max_select: number;
    sort_order: number;
    items: OrderComboSlotItem[];
}

export interface OrderCombo {
    combo_id: string;
    slots: OrderComboSlot[];
}

// Hijo por id con agotado del local, sin JOIN al menu (puede no venderse suelto, D1).
export interface OrderChildProduct {
    product_id: string;
    name: string;
    category_id: string;
    sold_out: boolean;
    product_type: 'simple' | 'combo';
}

// Asignacion de un slot item del tenant, para distinguir not_found de not_assigned.
export interface OrderSlotItemAssignment {
    slot_item_id: string;
    slot_id: string;
    combo_id: string;
}

export interface NewOrder {
    store_id: string;
    order_number: number;
    source_screen_id: string | null;
    customer_name: string | null;
    note: string | null;
    total: string;
    // NULL en el alta del backoffice con cobro posterior.
    payment_method: PaymentMethod | null;
    // Toda orden nueva arranca con el pago pendiente.
    payment_status: PaymentStatus;
    // Solo las ordenes cargadas desde el backoffice; las del autopedido no lo envian.
    created_by?: string;
    delivery_mode: DeliveryMode | null;
    table_number: string | null;
    delivery_address: string | null;
    delivery_floor: string | null;
    delivery_phone: string | null;
    shipping_amount: string | null;
}

export interface NewOrderItem {
    line_number: number;
    // product = padre, option = hija elegida, combo_child = hijo de combo (F6).
    line_type: 'product' | 'option' | 'combo_child';
    parent_line_number: number | null;
    group_id: string | null;
    group_name: string | null;
    option_id: string | null;
    product_id: string | null;
    product_name: string;
    unit_price: string;
    quantity: number;
}

// Operations that must share the one transaction of the order.
export interface IOrderTransaction {
    findProducts(tenantId: string, storeId: string, productIds: string[]): Promise<OrderProduct[]>;
    // Franjas por lote (sin N+1) para validar la disponibilidad efectiva dentro de la transaccion.
    findProductSlots(tenantId: string, productIds: string[]): Promise<OrderProductSlot[]>;
    findCategorySlots(tenantId: string, categoryIds: string[]): Promise<OrderCategorySlot[]>;
    // Precios condicionados y sus franjas por lote, dentro de la transaccion del pedido.
    findProductPrices(tenantId: string, productIds: string[]): Promise<OrderProductPrice[]>;
    findProductPriceSlots(tenantId: string, priceIds: string[]): Promise<OrderPriceSlot[]>;
    // Grupos y opciones por lote, dentro de la transaccion del pedido (sin N+1).
    findProductOptionGroups(tenantId: string, productIds: string[]): Promise<OrderProductOptionGroup[]>;
    findOptions(tenantId: string, groupIds: string[]): Promise<OrderOption[]>;
    // Estructura de los combos del pedido (slots + items) y asignaciones para validar los children (F6).
    findComboStructures(tenantId: string, productIds: string[]): Promise<OrderCombo[]>;
    findComboSlotItems(tenantId: string, slotItemIds: string[]): Promise<OrderSlotItemAssignment[]>;
    // Hijos por id con agotado del local, sin JOIN al menu.
    findProductsByIds(tenantId: string, storeId: string, productIds: string[]): Promise<OrderChildProduct[]>;
    isActiveScreen(tenantId: string, storeId: string, screenId: string): Promise<boolean>;
    nextOrderNumber(tenantId: string): Promise<number>;
    insertOrder(tenantId: string, order: NewOrder): Promise<{ order_id: string; created_at: Date }>;
    insertItems(tenantId: string, orderId: string, items: NewOrderItem[]): Promise<void>;
}

export interface OrderPayment {
    method: PaymentMethod | null;
    status: PaymentStatus | null;
    confirmed_at: string | null;
    confirmed_by: string | null;
    refunded_at: string | null;
    refunded_by: string | null;
}

export interface OrderSummary {
    order_id: string;
    order_number: number;
    store_id: string;
    status: OrderStatus;
    customer_name: string | null;
    note: string | null;
    total: string;
    items_count: number;
    source_screen: { screen_id: string; name: string } | null;
    payment: OrderPayment;
    delivery_mode: DeliveryMode | null;
    table_number: string | null;
    shipping_amount: string | null;
    created_at: Date;
    status_changed_at: Date;
    status_changed_by: string | null;
}

export interface MercadoPagoChargeSummary {
    charge_id: string;
    mp_order_id: string | null;
    checkout_url: string | null;
    status: string;
    expires_at: Date | null;
    created_at: Date;
}

export interface OrderDetail extends OrderSummary {
    // Solo en pedidos con delivery_mode envio; null en los demas y en las ordenes anteriores.
    delivery: { address: string; floor: string | null; phone: string } | null;
    items: {
        line_number: number;
        line_type: 'product' | 'option' | 'combo_child';
        parent_line_number: number | null;
        group_name: string | null;
        option_id: string | null;
        product_id: string | null;
        product_name: string;
        unit_price: string;
        quantity: number;
        line_total: string;
    }[];
    // Solo el resumen del cobro (E3-9); el timeline de eventos queda diferido.
    mercadopago_charge: MercadoPagoChargeSummary | null;
}

export interface OrderListFilter {
    store_id: string;
    status?: OrderStatus;
    payment_status?: PaymentStatus;
    from?: string;
    to?: string;
    offset: number;
    limit: number;
}

export interface OrderBoardItem {
    line_number: number;
    line_type: 'product' | 'option' | 'combo_child';
    parent_line_number: number | null;
    group_name: string | null;
    product_name: string;
    quantity: number;
}

export interface OrderBoardRow {
    order_id: string;
    order_number: number;
    store_id: string;
    status: OrderStatus;
    customer_name: string | null;
    note: string | null;
    total: string;
    delivery_mode: DeliveryMode | null;
    table_number: string | null;
    payment: { method: PaymentMethod | null; status: PaymentStatus | null };
    created_at: Date;
    status_changed_at: Date;
    items: OrderBoardItem[];
}

export interface OrderTracking {
    order_number: number;
    status: OrderStatus;
    delivery_mode: DeliveryMode | null;
    table_number: string | null;
    store: { name: string; slug: string };
    tenant: { name: string };
}

export interface IOrderRepository {
    list(tenantId: string, filter: OrderListFilter): Promise<{ rows: OrderSummary[]; total: number }>;
    listBoard(tenantId: string, storeId: string): Promise<{ rows: OrderBoardRow[]; older_active_count: number }>;
    findTracking(tenantId: string, orderId: string): Promise<OrderTracking | null>;
    // `tx` permite leer la orden dentro de la transaccion de la cancelacion.
    findById(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<OrderDetail | null>;
    // false when the order is no longer in `from` (lost a race).
    changeStatus(tenantId: string, orderId: string, from: OrderStatus, to: OrderStatus, userId: string, tx?: SqlExecutor): Promise<boolean>;
    findStoreBySlug(tenantId: string, slug: string): Promise<OrderStore | null>;
    findStoreById(tenantId: string, storeId: string): Promise<OrderStore | null>;
    transaction<T>(work: (tx: IOrderTransaction) => Promise<T>): Promise<T>;
}
