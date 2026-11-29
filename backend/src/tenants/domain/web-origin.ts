export const webOrigin = (tenantSlug: string) =>
    (process.env.WEB_ORIGIN_TEMPLATE ?? 'http://localhost:8081/{slug}').replace('{slug}', tenantSlug);
