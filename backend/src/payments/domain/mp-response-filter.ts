const TOP_LEVEL_KEYS = [
    "id",
    "status",
    "status_detail",
    "external_reference",
    "total_amount",
    "total_paid_amount",
    "currency",
    "country_code",
    "expiration_time",
    "user_id",
    "live_mode",
    "application_id",
    "processing_mode",
    "date_created",
] as const;

const PAYMENT_KEYS = ["id", "status", "status_detail", "payment_method_id", "transaction_amount", "date_created"] as const;

const asRecord = (value: unknown): Record<string, unknown> | null =>
    typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const pick = (source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    for (const key of keys) {
        if (key in source && source[key] !== undefined) result[key] = source[key];
    }
    return result;
};

export interface FilteredMercadoPagoResponse {
    // Lista blanca: lo unico que se guarda en mercadopago_charge_events.mp_response_json.
    json: Record<string, unknown>;
    mp_status: string | null;
    mp_status_detail: string | null;
    mp_payment_id: string | null;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

// Filtro por lista blanca: descarta payer, client_token, items, config, additional_info, metadata y todo lo desconocido.
export const filterMercadoPagoResponse = (payload: unknown): FilteredMercadoPagoResponse => {
    const source = asRecord(payload);
    if (!source) return { json: {}, mp_status: null, mp_status_detail: null, mp_payment_id: null };

    const json = pick(source, TOP_LEVEL_KEYS);

    const transactions = asRecord(source.transactions);
    const rawPayments = transactions?.payments;
    const payments = Array.isArray(rawPayments) ? rawPayments.map(asRecord).filter((p): p is Record<string, unknown> => p !== null) : [];
    if (transactions && Array.isArray(rawPayments)) {
        json.transactions = { payments: payments.map((payment) => pick(payment, PAYMENT_KEYS)) };
    }

    return {
        json,
        mp_status: text(source.status),
        mp_status_detail: text(source.status_detail),
        mp_payment_id: text(payments[0]?.id) ?? (typeof payments[0]?.id === "number" ? String(payments[0].id) : null),
    };
};
