import { PERMISSIONS_KEY } from 'src/roles/api/require-permissions.decorator';
import { ProductsController } from 'src/products/api/products.controller';
import { TagsController } from 'src/products/api/tags.controller';
import { CategoriesController } from 'src/categories/api/categories.controller';
import { MenusController } from 'src/menus/api/menus.controller';
import { OptionGroupsController } from 'src/option-groups/api/option-groups.controller';
import { ContentController } from 'src/content/api/content.controller';
import { PlaylistsController } from 'src/content/api/playlists.controller';
import { ScreensController } from 'src/screens/api/screens.controller';
import { StoresController } from 'src/stores/api/stores.controller';
import { OrdersController } from 'src/orders/api/orders.controller';
import { PublicOrderTrackingController } from 'src/orders/api/public-order-tracking.controller';
import { TenantsController } from 'src/tenants/api/tenants.controller';
import { EmployeesController } from 'src/employees/api/employees.controller';
import { MetricsController } from 'src/metrics/api/metrics.controller';
import { TenantsAdminController } from 'src/platform/api/tenants-admin.controller';
import { UsersAdminController } from 'src/platform/api/users-admin.controller';
import { PlatformMetricsController } from 'src/platform/api/platform-metrics.controller';
import { AuditController } from 'src/audit/api/audit.controller';
import { CatalogThemeController } from 'src/catalog-theme/api/catalog-theme.controller';
import { PaymentMethodsController } from 'src/payments/api/payment-methods.controller';
import { PublicPaymentMethodsController } from 'src/payments/api/public-payment-methods.controller';
import { PublicOrderPaymentController } from 'src/payments/api/public-order-payment.controller';
import { WebhooksController } from 'src/payments/api/webhooks.controller';
import { IS_PUBLIC_KEY } from 'src/auth/api/public.decorator';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';

// Mirrors the employee grants in database/scripts/001_schema.sql and 017_menus.sql.
const EMPLOYEE = ['stores:read', 'categories:read', 'products:read', 'products:availability', 'orders:read', 'orders:update', 'orders:create'];

// Permisos que solo tiene root (database/scripts/008_root_audit.sql).
const ROOT_ONLY = ['users:read', 'users:update', 'platform:read'];

const requiredBy = (controller: any) =>
  Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => [name, Reflect.getMetadata(PERMISSIONS_KEY, controller.prototype[name]) as string[] | undefined] as const);

describe('Permisos requeridos por ruta', () => {
  it.each([
    ProductsController, CategoriesController, MenusController, OptionGroupsController, ContentController, PlaylistsController, ScreensController, StoresController, OrdersController, TenantsController, EmployeesController, MetricsController,
    TenantsAdminController, UsersAdminController, PlatformMetricsController, AuditController, CatalogThemeController, PaymentMethodsController, TagsController,
  ])('%p exige permisos en todas sus rutas privadas', (controller) => {
    for (const [name, codes] of requiredBy(controller)) {
      expect({ name, codes: codes?.length }).toEqual({ name, codes: expect.any(Number) });
      expect(codes!.length).toBeGreaterThan(0);
    }
  });

  it.each([ProductsController, CategoriesController, MenusController, ContentController, PlaylistsController, ScreensController, StoresController])(
    '%p: el empleado no puede editar catalogo, menus, contenido, pantallas ni locales',
    (controller) => {
      for (const [name, codes] of requiredBy(controller)) {
        // F4-N1: el agotado por local es la unica escritura de producto del empleado.
        if (name === 'setStoreAvailability') continue;
        const isRead = codes!.every((c) => c.endsWith(':read'));
        if (!isRead) expect({ name, allowed: codes!.every((c) => EMPLOYEE.includes(c)) }).toEqual({ name, allowed: false });
      }
    },
  );

  it('el empleado puede leer y cambiar el estado de las ordenes', () => {
    for (const [, codes] of requiredBy(OrdersController)) {
      expect(codes!.every((c) => EMPLOYEE.includes(c))).toBe(true);
    }
  });

  it('OrdersController.create exige exactamente orders:create', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OrdersController.prototype.create)).toEqual(['orders:create']);
  });

  it('el empleado no puede leer contenido ni pantallas', () => {
    for (const controller of [ContentController, PlaylistsController, ScreensController]) {
      for (const [, codes] of requiredBy(controller)) {
        expect(codes!.every((c) => EMPLOYEE.includes(c))).toBe(false);
      }
    }
  });

  it('solo root administra tenants: ni owner ni employee tienen tenants:*', () => {
    for (const [, codes] of requiredBy(TenantsController)) {
      expect(codes!.every((c) => c.startsWith('tenants:'))).toBe(true);
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
  });

  it('el empleado no alcanza ninguna ruta de /employees (solo employees:*, que no tiene)', () => {
    for (const [, codes] of requiredBy(EmployeesController)) {
      expect(codes!.every((c) => c.startsWith('employees:'))).toBe(true);
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
  });

  it('EmployeesController.setRole exige employees:update (owner y root)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, EmployeesController.prototype.setRole)).toEqual(['employees:update']);
  });

  it.each(['suspend', 'reactivate', 'setLicense'])('TenantsController.%s exige tenants:update (solo root)', (name) => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, TenantsController.prototype[name as 'suspend'])).toEqual(['tenants:update']);
  });

  it('POST /tenants/:id/license responde 200', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, TenantsController.prototype.setLicense)).toBe(200);
  });

  it('CatalogThemeController exige catalog_theme:update (owner y root, no employee) en todas sus rutas', () => {
    for (const [, codes] of requiredBy(CatalogThemeController)) {
      expect(codes).toEqual(['catalog_theme:update']);
    }
    expect(EMPLOYEE).not.toContain('catalog_theme:update');
  });

  it('PaymentMethodsController: GET exige orders:read y PATCH payments:manage (root y owner, no employee)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PaymentMethodsController.prototype.get)).toEqual(['orders:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PaymentMethodsController.prototype.update)).toEqual(['payments:manage']);
    expect(EMPLOYEE).not.toContain('payments:manage');
  });

  it('PUT credentials de Mercado Pago exige payments:manage (root y owner, no employee)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PaymentMethodsController.prototype.saveCredentials)).toEqual(['payments:manage']);
    expect(EMPLOYEE).not.toContain('payments:manage');
  });

  it('cobrar en efectivo y marcar reembolsado exigen orders:update', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OrdersController.prototype.cash)).toEqual(['orders:update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OrdersController.prototype.refund)).toEqual(['orders:update']);
  });

  it('cobrar en efectivo y marcar reembolsado responden 200', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, OrdersController.prototype.cash)).toBe(200);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, OrdersController.prototype.refund)).toBe(200);
  });

  it('la lista pública de medios no exige sesión ni permisos', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicPaymentMethodsController.prototype.get)).toBe(true);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PublicPaymentMethodsController.prototype.get)).toBeUndefined();
  });

  it('el webhook de Mercado Pago es público, sin permisos y responde 200', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, WebhooksController.prototype.receive)).toBe(true);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, WebhooksController.prototype.receive)).toBeUndefined();
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, WebhooksController.prototype.receive)).toBe(200);
  });

  it('el estado público de pago no exige sesión ni permisos', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicOrderPaymentController.prototype.get)).toBe(true);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PublicOrderPaymentController.prototype.get)).toBeUndefined();
  });

  it('el seguimiento público del pedido no exige sesión ni permisos', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicOrderTrackingController.prototype.get)).toBe(true);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PublicOrderTrackingController.prototype.get)).toBeUndefined();
  });

  it('GET /tags exige products:read (el empleado lo tiene; no crea permiso nuevo)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, TagsController.prototype.list)).toEqual(['products:read']);
    expect(EMPLOYEE).toContain('products:read');
  });

  it('las rutas de /menus exigen menus:read/create/update/delete (root y owner, no employee)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.list)).toEqual(['menus:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.get)).toEqual(['menus:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.create)).toEqual(['menus:create']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.update)).toEqual(['menus:update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.setItems)).toEqual(['menus:update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.setStores)).toEqual(['menus:update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MenusController.prototype.remove)).toEqual(['menus:delete']);
    for (const [, codes] of requiredBy(MenusController)) {
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
  });

  it('las rutas de /option-groups exigen option_groups:read/create/update/delete (root y owner, no employee)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OptionGroupsController.prototype.list)).toEqual(['option_groups:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OptionGroupsController.prototype.get)).toEqual(['option_groups:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OptionGroupsController.prototype.create)).toEqual(['option_groups:create']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OptionGroupsController.prototype.update)).toEqual(['option_groups:update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OptionGroupsController.prototype.remove)).toEqual(['option_groups:delete']);
    for (const [, codes] of requiredBy(OptionGroupsController)) {
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
  });

  it('el agotado por local exige products:availability (F4-N1: el empleado lo tiene)', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ProductsController.prototype.setStoreAvailability)).toEqual(['products:availability']);
    expect(EMPLOYEE).toContain('products:availability');
    expect(EMPLOYEE).not.toContain('products:update');
  });

  it('MetricsController exige metrics:read en todas sus rutas', () => {
    for (const [, codes] of requiredBy(MetricsController)) {
      expect(codes).toEqual(['metrics:read']);
    }
  });

  it('el empleado no tiene metrics:read: ninguna ruta de /metrics le abre el acceso', () => {
    expect(EMPLOYEE).not.toContain('metrics:read');
    for (const [, codes] of requiredBy(MetricsController)) {
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
  });

  it('el panel de plataforma solo exige permisos de root (users:*, platform:read)', () => {
    for (const controller of [UsersAdminController, PlatformMetricsController, AuditController]) {
      for (const [, codes] of requiredBy(controller)) {
        expect(codes!.every((c) => ROOT_ONLY.includes(c))).toBe(true);
        expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
      }
    }
  });

  it('el detalle y el modo soporte se quedan en tenants:*', () => {
    for (const [, codes] of requiredBy(TenantsAdminController)) {
      expect(codes!.every((c) => c.startsWith('tenants:'))).toBe(true);
      expect(codes!.some((c) => EMPLOYEE.includes(c))).toBe(false);
    }
    expect(Reflect.getMetadata(PERMISSIONS_KEY, TenantsAdminController.prototype.summary as any)).toEqual(['tenants:read']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, TenantsAdminController.prototype.support as any)).toEqual(['tenants:update']);
  });

  it('los permisos nuevos no se otorgan a owner ni employee: quedan fuera de los codigos de negocio', () => {
    for (const code of ROOT_ONLY) expect(EMPLOYEE).not.toContain(code);
    for (const [, codes] of requiredBy(UsersAdminController)) expect(codes).not.toContain('metrics:read');
  });
});
