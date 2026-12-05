export const webOrigin = (tenantSlug: string) =>
    (process.env.WEB_ORIGIN_TEMPLATE ?? 'http://localhost:8081/{slug}').replace('{slug}', tenantSlug);

// Origen publico del API: lo usa la URL del webhook que el comercio pega en el panel de Mercado Pago.
export const publicApiUrl = () =>
    (process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/+$/, '');

export const webhookUrl = () => `${publicApiUrl()}/webhooks/mercadopago`;
