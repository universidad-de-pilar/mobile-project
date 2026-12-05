import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { TENANT_REPOSITORY, type ITenantRepository } from '../domain/tenant.repository';
import { tenantNotFound, tenantSuspended } from '../domain/tenant.errors';
import { ADMIN_SLUG, isValidSlug } from '../domain/tenant-slug';

// The platform admin context only reaches these routes; /metrics/orders stays tenant-scoped.
const ADMIN_ROUTES = /^\/(auth|me|tenants|users|audit)(\/|\?|$)|^\/metrics\/platform(\/|\?|$)/;
const AUTH_ROUTES = /^\/auth(\/|\?|$)/;
// Rutas propias del usuario que no dependen de un tenant.
const SELF_ROUTES = /^\/me\/tenants(\/|\?|$)/;
// Webhook de Mercado Pago: server-to-server, sin X-Tenant-Slug; el tenant se resuelve por la orden MP.
const WEBHOOK_ROUTES = /^\/webhooks\/mercadopago(\/|\?|$)/;

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(
    @Inject(TENANT_REPOSITORY)
    private readonly tenantRepository: ITenantRepository,
  ) {}

  async use(req: Request & { tenant?: unknown; platformAdmin?: boolean }, _res: Response, next: NextFunction) {
    const header = req.headers['x-tenant-slug'];
    const slug = typeof header === 'string' ? header : null;

    if (slug === ADMIN_SLUG) {
      if (!ADMIN_ROUTES.test(req.originalUrl)) throw tenantNotFound();
      req.platformAdmin = true;
      return next();
    }

    const tenant = slug && isValidSlug(slug) ? await this.tenantRepository.findBySlug(slug) : null;
    // A suspended tenant is known but offline, including its login.
    if (tenant && !tenant.is_active) throw tenantSuspended();
    if (!tenant) {
      // Login, register, las rutas propias del usuario y el webhook de MP no necesitan un tenant.
      if (AUTH_ROUTES.test(req.originalUrl) || SELF_ROUTES.test(req.originalUrl) || WEBHOOK_ROUTES.test(req.originalUrl)) return next();
      throw tenantNotFound();
    }

    req.tenant = tenant;
    next();
  }
}
