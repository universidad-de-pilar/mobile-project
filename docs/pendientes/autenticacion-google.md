# Pendiente: autenticación con Google

Estado: pendiente, posterior al MVP. Sin RF, estimación ni release asignado.

## Objetivo

Que un usuario del backoffice pueda iniciar sesión con su cuenta de Google, además del usuario y contraseña actuales.

## Situación actual

- El login es solo con email y contraseña: `POST /auth/login` (`docs/api.md`, sección 2; HU-04 en `docs/funcional.md`).
- El JWT (`{ sub, email }`) no lleva tenant ni permisos: el tenant sale de `X-Tenant-Slug` y los permisos se leen de la base en cada solicitud.
- Las cuentas las crea el root (alta del comercio con su dueño) o el dueño (equipo). No hay registro abierto para clientes.

## Alcance propuesto

- Botón "Continuar con Google" en la pantalla de login del backoffice.
- El backend valida el token de Google y emite el mismo JWT que el login actual, de modo que guards, `/me` y permisos no cambian.
- Solo pueden entrar con Google cuentas que **ya existen** en la plataforma (mismo email verificado por Google). Google no crea usuarios ni da acceso a comercios.
- El login con contraseña sigue disponible.

## Reglas a definir

- Coincidencia por email: el email de Google debe estar verificado y coincidir con un usuario activo; si no, el mismo error genérico que el login actual.
- Usuario inactivo: rechazado igual que con contraseña.
- Si se guarda el identificador de Google (`sub`) en el usuario para no depender solo del email.

## Impacto

- Backend: nuevo endpoint de login con Google; posible columna nueva en `users` (requiere script SQL y actualizar `docs/modelo-datos.md`).
- Backoffice: pantalla de login.
- Configuración: credenciales OAuth de Google por entorno (`client_id`, orígenes autorizados), sin exponerlas en el repositorio.
- Nueva dependencia para validar el token de Google (requiere aprobación).

## Preguntas abiertas

1. ¿Aplica también al root o solo a dueños y empleados?
2. ¿Un usuario creado con Google puede no tener contraseña?
3. ¿Se permite vincular y desvincular la cuenta de Google desde el perfil?
