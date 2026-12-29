# Despliegue del backend en DigitalOcean App Platform

El backend (`backend/`) se despliega como contenedor en DigitalOcean App Platform, construido desde el repositorio de GitHub con `backend/Dockerfile`. Cada push a `main` despliega solo (`deploy_on_push: true` en `.do/app.yaml`). GitHub Actions (`.github/workflows/backend-ci.yml`) solo corre `tsc` y Jest en cada PR que toca `backend/` y en cada push a `main`; no tiene credenciales de nube. La imagen incluye `ffprobe` (paquete `ffmpeg`), que el backend usa para medir la duración de los videos.

Los medios (imágenes de productos y videos de pantallas) se guardan en Cloudinary; PostgreSQL es un Managed Database de DigitalOcean.

## Variables de entorno

| Variable | Origen |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | Variables enlazables del componente `databases` (ver `.do/app.yaml`) |
| `DB_CA_CERT` | CA del cluster (`${db.CA_CERT}`); activa TLS verificado, ver sección 2 |
| `JWT_SECRET` | Secreto largo, tipo `SECRET` |
| `JWT_EXPIRE_SECONDS` | `43200` |
| `WEB_ORIGIN_TEMPLATE` | `https://mostrador.io/{slug}` |
| `CLOUDINARY_URL` | `cloudinary://<api_key>:<api_secret>@<cloud_name>`, tipo `SECRET`; si falta, el backend guarda en disco local |
| `MP_TOKENS_KEY` | Clave de 32 bytes en base64 para AES-256-GCM, tipo `SECRET` (generar con `openssl rand -base64 32` o `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`); cifra el Access Token y el secreto del webhook de cada comercio |
| `PUBLIC_API_URL` | Origen público del API, `https://api.mostrador.io` en producción (en desarrollo `http://localhost:3000`). De ahí sale la URL del webhook que el comercio configura en su app de Mercado Pago. Si falta, el backend usa `http://localhost:<PORT>` y la URL mostrada en Medios de pago no sirve para producción |

`PORT` no se define: el backend usa 3000, igual que `http_port`. Opcionales: `LOG_MODE=json`, `DB_LOGGING=true`, `CORS_ORIGINS` (orígenes extra separados por comas; por defecto se permite `http://localhost:8081` y `https://mostrador.io`).

`JWT_EXPIRE_SECONDS=43200` equivale a 12 horas (un turno de trabajo). El trade-off es que el vencimiento aplica a todos los usuarios por igual y un token no se puede revocar antes de que expire: si se filtra o se quiere cerrar la sesión de un usuario, hay que esperar a su vencimiento o rotar `JWT_SECRET` (lo que invalida los tokens de todos).

La variable `MP_TOKENS_KEY` es opcional: sin ella el backend arranca igual y el efectivo funciona; solo el endpoint de credenciales de Mercado Pago responde 503 `MERCADOPAGO_NOT_CONFIGURED` (P6). La configuración se lee en cada request, no al arrancar.

Los nombres de las variables enlazables (`${db.HOSTNAME}`, `${db.PORT}`, `${db.USERNAME}`, `${db.PASSWORD}`, `${db.DATABASE}`, `${db.CA_CERT}`) y los campos del spec conviene validarlos contra la documentación vigente de App Platform al crear la app.

## Configuración única (consola de DigitalOcean)

### 1. Cloudinary

1. Crear una cuenta en Cloudinary y copiar el *API environment variable* del Dashboard (`cloudinary://...`). Ese valor es `CLOUDINARY_URL`.
2. Los archivos quedan como `<tenant>/products/<uuid>` (imagen) y `<tenant>/content/<uuid>` (video); `/media/*` redirige (302) a la URL de entrega de Cloudinary.

### 2. PostgreSQL administrado

1. En la consola: *Databases > Create > PostgreSQL*. Anotar el nombre del cluster, la base (`mobile_project`) y el usuario; si difieren de `.do/app.yaml`, ajustar `cluster_name`, `db_name` y `db_user`.
2. El cluster exige TLS con una CA propia de DigitalOcean que no es de confianza pública. Con solo `PGSSLMODE=require`, `pg` verifica contra el almacén público y falla con `self-signed certificate in certificate chain`. Por eso el backend lee `DB_CA_CERT` (contenido PEM) y conecta con `ssl: { ca, rejectUnauthorized: true }`, tanto la app como `db:apply`. Sin `DB_CA_CERT` todo funciona como antes (base local, `PGSSLMODE`).
3. En *Trusted sources* del cluster agregar la app (una vez creada) y, para `db:apply`, la IP de la máquina desde la que se corre.

### 3. App

1. *Apps > Create App > GitHub*, autorizar la integración con GitHub y elegir `universidad-de-pilar/mobile-project`, rama `main`. Alternativa: crear la app importando `.do/app.yaml` (`doctl apps create --spec .do/app.yaml`, o *Edit app spec* en la consola).
2. Verificar que el servicio usa `backend/Dockerfile` con contexto `backend`, puerto 3000, y que el componente de base de datos apunta al cluster existente.
3. Cargar los secretos `JWT_SECRET`, `CLOUDINARY_URL` y `MP_TOKENS_KEY` como variables de entorno cifradas (tipo *Encrypt*). No van en el repositorio.
4. Crear el despliegue. Después, agregar la app como *Trusted source* del cluster (paso 2.3).

### 4. Mercado Pago (credenciales propias del comercio)

1. Cada comercio crea su propia aplicación en el panel de desarrolladores de Mercado Pago. En *Tus integraciones > Credenciales* copia el **Access Token de producción** de esa aplicación; es lo único que se carga en el backoffice (Medios de pago).
2. Generar `MP_TOKENS_KEY` con 32 bytes aleatorios en base64. No rotarla sin volver a cargar las credenciales de todos los comercios: los tokens guardados dejarían de descifrarse.
3. El backend valida el token contra `GET https://api.mercadopago.com/users/me` al guardarlo y muestra el `nickname`/`site_id` de la cuenta conectada. El Access Token propio da acceso total a la cuenta del comercio: se recomienda una app de Mercado Pago dedicada solo a Mostrador.
4. `webhook_secret` se guarda por comercio y desde la entrega 3 es **obligatorio para ofrecer Mercado Pago**: sin él, el comercio conectado deja de ofrecerlo al cliente hasta cargarlo (E3-1; el admin ve el aviso en Medios de pago). El secreto es por aplicación de Mercado Pago, no global.
5. El token y el secreto se guardan cifrados y nunca se muestran en logs ni en respuestas. El host `api.mercadopago.com` de `users/me` está verificado (2026-12-05); los códigos de error de `users/me` siguen siendo supuesto. Para probar sin dinero real se usan cuentas de prueba de Mercado Pago (vendedor y comprador) con el Access Token de producción de la app de la cuenta vendedor de prueba; ver `docs/testing.md`, entrega 3, paso 0.

### 5. Webhook de Mercado Pago (configuración en el panel del comercio)

Cada comercio configura el webhook en **su propia app** de Mercado Pago; no hay URL de plataforma compartida. Pasos para el dueño del comercio:

1. En el panel de Mercado Pago, entrar a *Tus integraciones* y abrir la aplicación cuya *Access Token* se cargó en Mostrador.
2. Ir a *Webhooks > Configuración*. En el selector **Test/Producción** elegir el ambiente que corresponda. La URL es la misma en ambos para Mostrador; el secreto puede ser distinto por ambiente.
3. En *Eventos*, marcar **Order (Mercado Pago)** (`order`). No hace falta marcar pagos sueltos: el backend re-consulta la orden completa.
4. Pegar la URL que muestra **Medios de pago > Mercado Pago > URL del webhook** (se arma con `PUBLIC_API_URL`; en producción es `https://api.mostrador.io/webhooks/mercadopago`). Usar el botón *Copiar URL* para evitar errores.
5. Guardar. Mercado Pago genera una **clave secreta** para esa app. Copiarla y cargarla en Medios de pago, campo *Webhook secret*, junto con el Access Token (o con *Recargar credenciales* si la cuenta ya estaba conectada). Sin ese secreto el comercio no ofrece Mercado Pago (E3-1).
6. Probar con *Simulate notification* de la sección Test o con una compra de prueba; el estado del pedido se actualiza por el webhook y por el polling de la pantalla de retorno.

Si Mercado Pago responde 401 al usar el token, la conexión pasa a `disconnected`, el medio deja de ofrecerse y el backoffice pide recargar credenciales. El token viejo sigue activo hasta 12 h después de regenerarlo.

**Migración de la entrega 2 a la 3:** los comercios que ya estaban `connected` sin `webhook_secret` guardado dejan de ofrecer Mercado Pago hasta que el dueño copie el secreto del panel. Los pedidos existentes no cambian; si el comercio no tiene otro medio activo, los pedidos nuevos se registran con pago pendiente y se cobran en el local.

## Base de datos

Los scripts de `database/scripts/*.sql` son idempotentes y se aplican con `db:apply` (lleva el registro en `schema_versions`). Desde `backend/`, con un `.env` apuntando al cluster (`DB_HOST` público, `DB_PORT`, credenciales y `DB_CA_CERT` con el PEM; la CA se descarga desde la consola del cluster) y la IP de la máquina como *Trusted source*:

```bash
npm run db:apply
```

El despliegue no aplica scripts; se corre a mano antes de desplegar una versión que los cambie.

**Licencias manuales (script 022):** aplicar `database/scripts/022_tenant_licenses.sql` **antes** de desplegar el backend de esta entrega. El backend nuevo lee `tenants.license_type` y `tenants.license_expires_at` en el listado, el detalle y la actualización de licencia; si el backend arranca contra una base sin el 022, esas consultas fallan por columna inexistente. El script solo agrega columnas nulables y sus CHECK: no reescribe datos, deja a los comercios existentes sin licencia y se puede repetir sin cambios. Validar la ejecución con `select license_type, license_expires_at from tenants limit 5;` antes del despliegue.

**Modalidades de entrega, envío y horarios (script 023, entrega 2):** aplicar `database/scripts/023_order_fulfillment.sql` **antes** de desplegar el backend que usa modalidades de entrega, envío y horarios. El backend lee `stores.dine_in_enabled`, `pickup_enabled`, `delivery_enabled`, `shipping_amount`, las columnas de cumplimiento de `orders` y la tabla `store_hours`; sin el 023 el catálogo público, los locales y el alta de pedidos fallan por columnas o tabla inexistentes. El script solo agrega columnas con default o nulables, sus CHECK y `store_hours`: no reescribe datos, deja a los locales existentes solo con "En el local", envía `NULL` en las órdenes anteriores y se puede repetir sin cambios. Validar antes del despliegue con `select count(*) from store_hours;` y `select dine_in_enabled, pickup_enabled, delivery_enabled, shipping_amount from stores limit 5;`.

## Brechas conocidas

- **Front y API en orígenes distintos.** La web (autopedido, reproductor y backoffice) se sirve en `https://mostrador.io` con fallback SPA: el servidor estático responde `index.html` a cualquier ruta que no sea un archivo, y el ruteo por ruta (`/local1/palermo`, `/local1/screen/:token`, `/admin` y `/admin/login`) ocurre en el cliente. El backoffice no lleva slug: solo las rutas públicas usan el primer segmento como tenant. El API vive en su propio origen (`https://api.mostrador.io`) y el cliente le envía siempre `X-Tenant-Slug`; no hace falta wildcard ni certificado comodín, solo el certificado del dominio `mostrador.io` (y el del origen del API). El CORS de `main.ts` permite `http://localhost:8081` y `https://mostrador.io`, más lo que se agregue en `CORS_ORIGINS`.
- **Límites de Cloudinary.** La app limita imágenes a 5 MB y videos a 50 MB; los topes del plan gratuito de Cloudinary (imagen 10 MB, video 100 MB, según la documentación conocida al escribir esto) están por encima, pero hay que confirmarlos en el plan contratado, junto con el almacenamiento y el ancho de banda.
- **Health check.** No hay ruta pública sin tenant, por lo que el servicio usa el check TCP por defecto.
- **App móvil (Expo)** y web de autopedido: no se despliegan con este flujo.
- **Migraciones de base de datos**: manuales (sección anterior).
- **Backups y escalado** de PostgreSQL: valores por defecto del plan elegido.
