import type { SqlExecutor } from "src/db/unit-of-work";
import type { OrderStatus } from "src/orders/domain/order-status";
import type { PaymentMethod, PaymentStatus } from "./payment-status";
import type { PaymentMethodsConfig } from "./payment-methods";

export const PAYMENT_REPOSITORY = Symbol("PAYMENT_REPOSITORY");

export interface OrderPaymentState {
    store_id: string;
    // Estado de preparacion de la orden: decide si un pago aprobado se confirma o queda a reembolsar (D6).
    status: OrderStatus;
    payment_method: PaymentMethod | null;
    payment_status: PaymentStatus | null;
}

// payments es dueño de las columnas de pago de orders: las lee y actualiza con SQL propio.
export interface IPaymentRepository {
    getConfig(tenantId: string): Promise<PaymentMethodsConfig>;
    updateCash(tenantId: string, cash: boolean): Promise<PaymentMethodsConfig>;
    // Desactivar Mercado Pago borra la conexion y las credenciales en la misma sentencia (D11).
    disableMercadoPago(tenantId: string, cash: boolean): Promise<PaymentMethodsConfig>;
    findOrderPayment(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<OrderPaymentState | null>;
    // false cuando la orden ya no estaba en el estado de origen (carrera perdida).
    confirmCash(tenantId: string, orderId: string, userId: string): Promise<boolean>;
    markRefunded(tenantId: string, orderId: string, userId: string): Promise<boolean>;
    // La ejecuta la cancelacion de la orden dentro de su transaccion.
    markToRefund(tenantId: string, orderId: string, tx: SqlExecutor): Promise<boolean>;
    // Webhook/estado publico: UPDATE condicional, idempotente y resistente a la carrera con la cancelacion.
    confirmMercadoPago(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<boolean>;
    markLateToRefund(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<boolean>;
}
