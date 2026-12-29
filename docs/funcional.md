# Mostrador: documento funcional

Los identificadores RF-xxx coinciden con `docs/requerimientos.xlsx` (hoja Requerimientos). Los requerimientos no funcionales están en `docs/no-funcional.md`.

## 1. Resumen del producto

Mostrador (mostrador.io) es una plataforma multi-tenant para comercios con atención al mostrador. Permite que cada comercio:

- cargue su catálogo de productos y el contenido (imágenes y videos) que se muestra en las pantallas del local;
- muestre ese contenido en una pantalla (reproductor de contenido; un QR puede formar parte del contenido, pero el reproductor no lo dibuja);
- reciba pedidos de clientes que escanean un QR (parte del contenido o descargado desde el backoffice), arman un carrito en una web sin instalar nada y envían el pedido por WhatsApp.

Componentes: backoffice (Expo / React Native, Android y web), backend (NestJS + PostgreSQL), reproductor de pantalla (web) y web de autopedido para el cliente.

## 2. Problema y propuesta de valor

**Problema.** Los comercios pequeños atienden pedidos de forma manual: el cliente pregunta qué hay y cuánto cuesta, el empleado responde y anota. Las pantallas del local, si existen, muestran contenido sin conexión con la venta. Las soluciones existentes exigen instalar una app, crear cuentas o contratar la API de WhatsApp Business.

**Propuesta de valor.**

| Para el comercio | Para el cliente |
| --- | --- |
| Pantalla que promociona y vende a la vez | Pedido sin instalar aplicación ni crear cuenta |
| Catálogo propio, cargable desde una foto del menú | Catálogo con fotos y precios en el celular |
| Pedidos ordenados con estado, además del mensaje de WhatsApp | Mensaje de WhatsApp ya armado, solo se envía |
| Costo bajo: sin pagos en línea ni WhatsApp Business API | Proceso en pocos toques |

## 3. Alcance del MVP

**Dentro del alcance:** login y roles; gestión de comercios y locales; catálogo (categorías, productos, imagen, disponibilidad); catálogo desde foto con IA; contenido y pantallas con reproductor de contenido; autopedido con carrito; registro de órdenes con estado; configuración de WhatsApp; administración de tenants.

**Releases.** El MVP se entrega en dos releases (detalle y fechas en `docs/planificacion.md`):

- **R1, demo del lunes 02/11/2026:** tenant con slug y ruta (`localhost:8081/local1` en local), login y roles, backoffice (categorías, productos, contenido de pantalla, pantallas con token, órdenes con cambio de estado, WhatsApp del local), reproductor de pantalla y consulta de cambios, autopedido (catálogo, carrito de 1 a 50 por producto, confirmación, orden guardada y enlace `wa.me` dividido en partes cuando el mensaje es largo) y local sin número de WhatsApp con la orden visible en el backoffice. En R1 el local es único por tenant (se ve y se edita) y el producto tiene imagen (RF-012). R1 incluye también la integridad del pedido y del mensaje (RNF-001) y el QR legible a distancia (RNF-009).
- **R2, desde el 03/11/2026:** catálogo desde una foto con IA, varios locales por tenant con empleados asignados, regeneración del token de pantalla, ubicación del local por GPS desde el backoffice, tenant suspendido, panel Root, métricas, despliegue de producción con certificado de dominio único y todo lo que no hace falta para la demostración de punta a punta de R1. El pedido solo dentro del local verificado por GPS (RF-037) quedó descartado por el usuario por ser incompatible con el envío (HU-45, entrega 2).

| Release | Historias de usuario |
| --- | --- |
| R1 | HU-02, HU-03, HU-04, HU-06, HU-07, HU-08, HU-09, HU-12, HU-13, HU-14, HU-15, HU-16, HU-17, HU-18, HU-19, HU-20, HU-21, HU-22, HU-23 |
| R2 | HU-10, HU-11, HU-24, HU-25, HU-26, HU-27, HU-28, HU-29, HU-30 |
| R1 y R2 (cada historia indica qué RF va en cada release) | HU-01, HU-05 |

**Dentro del alcance del MVP completo** (R1 más R2) está lo descrito arriba; la lista anterior de funciones del MVP se reparte entre los dos releases.

**Fuera del alcance del MVP:**

- pagos en línea (sigue fuera del MVP: la funcionalidad de pagos avanza por entregas y el checkout online con Mercado Pago recién llega en la entrega 3, ver `docs/pendientes/metodos-de-pago.md`);
- cuentas de clientes;
- control de stock;
- WhatsApp Business API (se usa el enlace `wa.me`);
- websockets (la pantalla consulta cambios periódicamente);
- promociones generadas por IA como diapositivas;
- sugerencias de productos adicionales en el carrito (upselling).

**Tareas pendientes (posteriores al MVP).** Registradas para planificar; todavía no tienen RF, estimación ni release asignado. Cada una tiene su documento en `docs/pendientes/` (`autenticacion-google.md`, `metodos-de-pago.md`, `personalizacion-catalogo.md` y `ordenes-desde-backoffice.md`):

1. **Autenticación con Google.** Iniciar sesión en el backoffice con una cuenta de Google, además del usuario y contraseña actuales.
2. **Métodos de pago: efectivo y Mercado Pago.** El cliente elige cómo paga y la orden registra el método y si el pago está confirmado:
   - efectivo: el pago queda confirmado cuando el empleado cobra en caja y lo marca en el backoffice;
   - Mercado Pago: el pago queda confirmado en el momento del cobro, cuando Mercado Pago lo informa.
   Reemplaza la exclusión "pagos en línea" de la lista anterior cuando se planifique.
3. **Personalización del catálogo público.** Componentes para que un admin del comercio arme su propio catálogo: estructura del menú, colores, fuentes, logos, diseño de la tarjeta de producto y demás elementos visuales, con vista previa antes de publicar.
4. **Creación de órdenes desde el backoffice.** Un cliente sin dispositivo digital no puede quedar excluido: el empleado debe poder crear la orden por él desde el backoffice, con una vista reducida del catálogo (elegir productos y cantidades y confirmar).

**Limitación conocida.** El enlace `wa.me` abre WhatsApp con el texto cargado, pero el sistema no puede confirmar que el cliente efectivamente lo envió. Por eso la orden se guarda en el backend antes de abrir WhatsApp. Un local sin número de WhatsApp igualmente recibe pedidos: se registran como "generada" y se ven en el backoffice; solo se omite el paso de `wa.me`. Cuando el mensaje es largo se divide en partes de hasta 1500 caracteres (valor propuesto y configurable); el cliente debe enviar cada parte y el sistema tampoco puede saber si las envió todas.

## 4. Actores y roles

| Actor | Descripción | Puede |
| --- | --- | --- |
| Administrador de plataforma (Root) | Opera Mostrador | Alta, suspensión y reactivación de tenants |
| Dueño del comercio (admin del tenant) | Responsable del comercio | Gestiona locales, empleados, catálogo, contenido, pantallas, WhatsApp y órdenes |
| Empleado / cajero | Atiende en el local | Ve y actualiza el estado de las órdenes de sus locales |
| Cliente anónimo | Persona en el local | Abre el autopedido desde el QR, arma el carrito y envía el pedido |

## 5. Visión de arquitectura

El backend es el centro: el backoffice, el reproductor de pantalla y la web del cliente se comunican solo con él. La web del cliente además abre WhatsApp mediante un enlace.

```mermaid
flowchart LR
    BO["Backoffice<br/>Expo (Android / web)"] -->|HTTPS + JWT| BE
    SC["Pantalla<br/>/{tenant}/screen/:token"] -->|consulta periódica| BE
    CW["Web del cliente<br/>(autopedido)"] -->|catálogo y pedido| BE
    BE["Backend NestJS<br/>(API)"] --> DB[("PostgreSQL")]
    BE -->|foto del menú| LLM["LLM de visión"]
    CW -->|enlace wa.me| WA["WhatsApp"]
    SC -. "QR abre" .-> CW
```

Notas de multi-tenancy:

- Cada tenant se resuelve por ruta en las **rutas públicas**: el primer segmento de la URL es su slug (`mostrador.io/local1`, en local `localhost:8081/local1`) y el cliente lo envía en el encabezado `X-Tenant-Slug` (RF-002). El backoffice es uno solo, en `/admin/*` con login en `/admin/login` para cualquier usuario: la URL no lleva slug y el comercio activo se elige después del login entre los comercios del usuario y viaja en el mismo encabezado. El `slug` del tenant es único y no puede ser `www`, `api`, `app`, `admin`, `screen`, `assets`, `inspector`, `manifest`, `public` ni `expo-dev-plugins` (RF-001).
- El local viaja en la ruta o en el QR: `mostrador.io/local1/palermo` (RF-004).
- Un certificado de dominio único sobre `mostrador.io` cubre la web completa; no se usan comodines (RNF-013).
- Todo acceso a datos se filtra por el tenant resuelto (RNF-012).
- Lo que ya existe: tenants, usuarios, autenticación JWT con guard global y `@Public`, roles y permisos desde la base, tabla `stores` y versionado SQL.

## 6. Flujos principales

### 6.1 El comercio carga catálogo y contenido
1. El dueño inicia sesión en el backoffice.
2. Crea categorías y productos (precio, imagen, disponibilidad).
3. Sube imágenes y videos, define orden y duración.
4. Registra una pantalla y obtiene su URL con token.
5. Opcionalmente, configura el número de WhatsApp del local (sin número, el local igual recibe pedidos en el backoffice).

### 6.2 La pantalla reproduce contenido
1. El televisor abre `/{tenant}/screen/:token`.
2. El reproductor descarga el contenido y lo muestra en bucle a pantalla completa; si el contenido incluye un QR, se ve como parte de la imagen o video, pero el reproductor no dibuja un QR propio.
3. Cada cierto tiempo consulta si hubo cambios y los aplica.
4. Si se cae la red, sigue con el último contenido.

### 6.3 El cliente escanea, pide y envía a WhatsApp
1. El cliente escanea el QR; se abre la web del local.
2. Navega por categorías y agrega productos al carrito.
3. Opcionalmente escribe nota y nombre.
4. Elige la modalidad que ofrece el local ("En el local" con mesa opcional, "Retiro" o "Envío"); en envío completa dirección, piso o referencia opcional y teléfono.
5. Confirma: el backend valida horario del local y modalidad; si está fuera de horario responde `STORE_CLOSED` y conserva el carrito. Si corresponde, guarda la orden en estado "generada" con su origen y el costo de envío como snapshot (el envío no se verifica por GPS: RF-037 fue descartado por el usuario).
6. Si el local tiene número de WhatsApp, se abre WhatsApp con el mensaje armado (incluye modalidad y datos de envío) y el cliente lo envía. Si el mensaje es largo, se divide en partes numeradas y el cliente envía cada una con su botón "Enviar parte N/M". Si el local no tiene número, la web muestra "Tu pedido fue registrado, el comercio lo verá en su panel" y no abre WhatsApp.

### 6.4 El comercio gestiona las órdenes
1. El empleado abre el listado de órdenes del local.
2. Selecciona una orden y cambia su estado (generada, en preparación, lista, entregada o cancelada).

### 6.5 Catálogo desde una foto
1. El dueño fotografía el menú o la góndola.
2. El backend envía la imagen al LLM de visión, que devuelve nombre, precio y categoría.
3. El dueño revisa, corrige o descarta ítems.
4. Al confirmar, los productos se guardan en el catálogo.

## 7. Storyboard

| Flujo | Secuencia de pantallas |
| --- | --- |
| Carga de catálogo y contenido | Login → Inicio del local → Categorías → Lista de productos → Formulario de producto → Contenido de pantalla (subida, orden) → Pantallas (alta, URL) → Configuración de WhatsApp |
| Pantalla | Reproductor con imagen/video a pantalla completa (un QR solo si forma parte del contenido) → (sin red) mismo contenido sin interrupción → (cambio) nuevo contenido en el siguiente ciclo |
| Autopedido | Escaneo del QR → Catálogo por categorías → Detalle del carrito → Nota y nombre → Confirmar → WhatsApp con mensaje listo (o botones "Enviar parte N/M" si es largo; confirmación simple si el local no tiene número) |
| Órdenes | Login → Lista de órdenes (filtros) → Detalle de orden → Cambio de estado |
| Catálogo desde foto | Botón "Cargar desde foto" → Cámara/galería → Espera del procesamiento → Lista de ítems detectados (editar/descartar) → Confirmar → Catálogo actualizado |

## 8. Historias de usuario

### HU-01 Alta y administración de tenants
Como administrador de plataforma quiero dar de alta, suspender y reactivar comercios con un slug único para que cada uno tenga su propia ruta.

Requerimientos: RF-001, RF-035

Release: R1 (RF-001) y R2 (RF-035)

```gherkin
Escenario: Alta exitosa
  Dado que soy administrador de plataforma
  Cuando creo un tenant con slug "local1"
  Entonces el tenant queda activo y accesible en mostrador.io/local1

Escenario: Slug reservado
  Dado que soy administrador de plataforma
  Cuando intento crear un tenant con slug "admin"
  Entonces el sistema rechaza el alta indicando que el slug está reservado

Escenario: Slug duplicado
  Dado que existe un tenant con slug "local1"
  Cuando intento crear otro con slug "local1"
  Entonces el sistema rechaza el alta indicando que el slug ya existe

Escenario: Tenant suspendido
  Dado un tenant suspendido
  Cuando un cliente abre su autopedido
  Entonces ve un mensaje de mantenimiento y no puede confirmar pedidos
```

### HU-02 Resolución de tenant por ruta (primer segmento de la URL)
Como cliente quiero entrar por la dirección de mi comercio para ver solo su información.

Requerimientos: RF-002

Release: R1

```gherkin
Escenario: Tenant existente
  Dado un tenant con slug "local1"
  Cuando abro la ruta mostrador.io/local1
  Entonces el sistema carga los datos de ese tenant

Escenario: Tenant no encontrado
  Dado que no existe un tenant con slug "inexistente"
  Cuando abro la ruta mostrador.io/inexistente
  Entonces recibo un error 404 con un mensaje claro
```

### HU-03 Gestión de locales
Como dueño del comercio quiero crear y editar mis locales con un identificador en la URL para que cada uno tenga su propio QR.

Requerimientos: RF-003, RF-004

Release: R1

```gherkin
Escenario: Crear local
  Dado que soy dueño de un tenant
  Cuando creo el local "Palermo" con slug "palermo"
  Entonces el local queda accesible en mostrador.io/local1/palermo

Escenario: Slug de local duplicado
  Dado que el tenant ya tiene un local con slug "palermo"
  Cuando creo otro local con slug "palermo"
  Entonces el sistema rechaza el alta

Escenario: Local desactivado
  Dado un local desactivado
  Cuando un cliente abre su URL
  Entonces ve que el local no está disponible y no puede pedir
```

### HU-04 Inicio de sesión
Como usuario quiero iniciar sesión en el backoffice para acceder a las funciones de mi rol.

Requerimientos: RF-005, RF-006, RF-009

Release: R1

```gherkin
Escenario: Credenciales válidas
  Dado un usuario registrado
  Cuando ingresa su correo y contraseña correctos
  Entonces accede al backoffice con su sesión iniciada

Escenario: Credenciales inválidas
  Dado un usuario registrado
  Cuando ingresa una contraseña incorrecta
  Entonces ve un error genérico y no se le entrega ningún token

Escenario: Token vencido
  Dado un usuario con sesión vencida
  Cuando intenta abrir una pantalla del backoffice
  Entonces es redirigido al login

Escenario: Ruta pública sin sesión
  Dado un visitante sin sesión
  Cuando abre el autopedido o el reproductor
  Entonces el sistema responde sin pedir login
```

### HU-05 Roles y empleados
Como dueño del comercio quiero crear empleados con un rol y asignarles locales para que solo vean lo que les corresponde.

Requerimientos: RF-007, RF-008

Release: R1 (RF-007) y R2 (RF-008)

```gherkin
Escenario: Alta de empleado
  Dado que soy dueño del comercio
  Cuando creo un empleado con rol "Empleado" para el local "Palermo"
  Entonces el empleado puede ver las órdenes de "Palermo"

Escenario: Acción sin permiso
  Dado un empleado con rol "Empleado"
  Cuando intenta editar el catálogo
  Entonces el sistema responde con acceso denegado

Escenario: Local no asignado
  Dado un empleado asignado solo a "Palermo"
  Cuando consulta las órdenes de otro local
  Entonces no ve ninguna orden de ese local
```

### HU-06 Categorías
Como dueño del comercio quiero administrar categorías para organizar mi catálogo.

Requerimientos: RF-010

Release: R1

```gherkin
Escenario: Crear categoría
  Dado que estoy en el catálogo de mi local
  Cuando creo la categoría "Bebidas"
  Entonces aparece en la lista de categorías

Escenario: Eliminar categoría con productos
  Dado una categoría con productos asociados
  Cuando intento eliminarla
  Entonces el sistema lo impide e indica que tiene productos

Escenario: Nombre repetido
  Dado que existe la categoría "Bebidas"
  Cuando creo otra con el mismo nombre en el mismo local
  Entonces el sistema rechaza el alta
```

### HU-07 Productos e imágenes
Como dueño del comercio quiero cargar productos con precio e imagen para que los clientes los vean.

Requerimientos: RF-011, RF-012

Release: R1

```gherkin
Escenario: Producto válido
  Dado que existe la categoría "Bebidas"
  Cuando creo "Agua 500 ml" con precio 1500,00 y una imagen JPG de 1 MB
  Entonces el producto se guarda y se muestra con su imagen

Escenario: Precio inválido
  Dado el formulario de producto
  Cuando ingreso precio 0 o negativo
  Entonces el sistema rechaza el guardado indicando que el precio debe ser mayor que 0

Escenario: Imagen demasiado grande
  Dado el formulario de producto
  Cuando subo una imagen de 6 MB
  Entonces el sistema la rechaza indicando el límite de 5 MB

Escenario: Imagen en el límite
  Dado el formulario de producto
  Cuando subo una imagen de exactamente 5 MB
  Entonces el sistema la acepta
```

### HU-08 Disponibilidad de productos
Como dueño del comercio quiero marcar un producto como no disponible para que los clientes no lo pidan cuando se agotó.

Requerimientos: RF-013

Release: R1

```gherkin
Escenario: Desactivar producto
  Dado un producto disponible
  Cuando lo marco como no disponible
  Entonces deja de aparecer en el catálogo público

Escenario: Producto inactivo en un carrito abierto
  Dado un cliente con el producto en su carrito
  Cuando el comercio lo marca como no disponible y el cliente confirma
  Entonces el sistema informa que el producto ya no está disponible y no guarda la orden
```

### HU-09 Catálogo público
Como cliente quiero ver el catálogo del local sin registrarme para elegir qué pedir.

Requerimientos: RF-014

Release: R1

```gherkin
Escenario: Catálogo disponible
  Dado un local con productos disponibles
  Cuando consulto su catálogo
  Entonces veo categorías y productos disponibles con precio

Escenario: Catálogo vacío
  Dado un local sin productos disponibles
  Cuando consulto su catálogo
  Entonces veo un mensaje de que aún no hay productos

Escenario: Otro tenant
  Dado un producto que pertenece a otro tenant
  Cuando lo busco desde este local
  Entonces no aparece en el resultado
```

### HU-10 Catálogo desde foto: subida y extracción
Como dueño del comercio quiero fotografiar mi menú para que el sistema detecte los productos.

Requerimientos: RF-015, RF-016

Release: R2

```gherkin
Escenario: Foto legible
  Dado una foto de un menú con 10 productos
  Cuando la envío para procesar
  Entonces recibo una lista con nombre, precio y categoría de los productos detectados

Escenario: Foto sin productos
  Dado una foto que no contiene un menú
  Cuando la envío para procesar
  Entonces el sistema informa que no detectó productos y no guarda nada

Escenario: Respuesta inválida del modelo
  Dado que el modelo devuelve una respuesta que no se puede interpretar
  Cuando termina el procesamiento
  Entonces el sistema muestra un error y permite reintentar

Escenario: Foto demasiado grande
  Dado una foto de 9 MB
  Cuando intento enviarla
  Entonces el sistema la rechaza indicando el límite de 8 MB
```

### HU-11 Catálogo desde foto: revisión y confirmación
Como dueño del comercio quiero revisar y corregir lo detectado antes de guardar para evitar errores en el catálogo.

Requerimientos: RF-017

Release: R2

```gherkin
Escenario: Confirmar con correcciones
  Dado una lista de productos detectados
  Cuando corrijo un precio y confirmo
  Entonces se guardan los productos con el precio corregido

Escenario: Descartar ítems
  Dado una lista de productos detectados
  Cuando descarto dos ítems y confirmo
  Entonces esos dos ítems no se guardan

Escenario: Salir sin confirmar
  Dado una lista de productos detectados
  Cuando salgo sin confirmar
  Entonces no se guarda ningún producto
```

### HU-12 Contenido de pantalla
Como dueño del comercio quiero subir imágenes y videos y definir su orden y duración para controlar lo que se muestra.

Requerimientos: RF-018, RF-019

Release: R1

```gherkin
Escenario: Subir imagen
  Dado que estoy en Contenido de pantalla
  Cuando subo una imagen válida
  Entonces aparece al final de la lista de reproducción

Escenario: Formato no soportado
  Dado que estoy en Contenido de pantalla
  Cuando subo un archivo .exe
  Entonces el sistema lo rechaza indicando los formatos permitidos

Escenario: Video excede el límite
  Dado que estoy en Contenido de pantalla
  Cuando subo un video de 80 MB
  Entonces el sistema lo rechaza indicando el límite de 50 MB

Escenario: Duración fuera de rango
  Dado una imagen en la lista
  Cuando fijo su duración en 2 segundos
  Entonces el sistema indica que el mínimo es 3 segundos

Escenario: Reordenar
  Dado dos contenidos en la lista
  Cuando cambio su orden
  Entonces la pantalla los reproduce en el nuevo orden
```

### HU-13 Alta de pantallas
Como dueño del comercio quiero registrar una pantalla y obtener su URL para abrirla en el televisor.

Requerimientos: RF-020

Release: R1

```gherkin
Escenario: Crear pantalla
  Dado que estoy en Pantallas
  Cuando registro la pantalla "Entrada"
  Entonces obtengo una URL /{tenant}/screen/<token> única

Escenario: Regenerar token
  Dado una pantalla registrada
  Cuando regenero su token
  Entonces la URL anterior deja de funcionar
```

### HU-14 Reproductor de contenido
Como comercio quiero que la pantalla muestre mi contenido (imágenes y videos) para que los clientes lo vean.

Requerimientos: RF-021, RF-022

Release: R1

Calidad asociada (RNF-009): si el contenido incluye un QR, debe leerse a 1,5 m en al menos 95% de 20 intentos con 3 celulares distintos y su lado debe ser al menos 8% del alto de la pantalla. El reproductor (`player-stage.web.tsx`) solo reproduce el contenido cargado: no dibuja un QR propio ni usa `qr_url`.

```gherkin
Escenario: Reproducción en bucle
  Dado una pantalla con 3 contenidos
  Cuando abro /{tenant}/screen/<token> en el televisor
  Entonces se reproducen en orden y vuelven a empezar al terminar

Escenario: Contenido con QR
  Dado una pantalla con una imagen que incluye un QR como parte de su contenido
  Cuando se reproduce
  Entonces el QR se ve como parte de la imagen, sin que el reproductor agregue ni superponga otro

Escenario: Token inválido
  Dado un token inexistente
  Cuando abro /{tenant}/screen/<token>
  Entonces veo un mensaje de pantalla no válida

Escenario: Pantalla sin contenido
  Dado una pantalla sin contenidos
  Cuando abro su URL
  Entonces veo una imagen por defecto con el nombre del local, sin un QR dibujado por el reproductor
```

### HU-15 Actualización y continuidad de la pantalla
Como comercio quiero que la pantalla se actualice sola y no se corte si falla internet.

Requerimientos: RF-023, RF-024

Release: R1

```gherkin
Escenario: Contenido actualizado
  Dado el reproductor en ejecución
  Cuando el dueño cambia el contenido
  Entonces el reproductor lo muestra en el siguiente ciclo de consulta, sin recargar manualmente

Escenario: Pérdida de red
  Dado el reproductor con contenido descargado
  Cuando se pierde la conexión
  Entonces sigue reproduciendo el último contenido

Escenario: Red recuperada
  Dado el reproductor sin red
  Cuando vuelve la conexión
  Entonces sincroniza los cambios sin interrumpir la reproducción

Escenario: Sin red desde el inicio
  Dado un televisor que abre la URL sin conexión y sin contenido guardado
  Cuando carga la página
  Entonces muestra un mensaje de espera y reintenta
```

### HU-16 Abrir el autopedido desde el QR
Como cliente quiero escanear el QR y pedir sin instalar nada.

Requerimientos: RF-025

Release: R1

```gherkin
Escenario: QR válido
  Dado el QR de la pantalla "Entrada" del local "Palermo"
  Cuando lo escaneo
  Entonces se abre el catálogo de "Palermo" y el origen queda asociado a esa pantalla

Escenario: Local inexistente
  Dado un QR cuyo local fue eliminado
  Cuando lo escaneo
  Entonces veo una página de error que indica que el local no existe

Escenario: Tenant no encontrado
  Dado un QR con un tenant inexistente
  Cuando lo escaneo
  Entonces veo un error 404
```

### HU-17 Navegar el catálogo
Como cliente quiero recorrer el catálogo por categorías para encontrar lo que quiero.

Requerimientos: RF-026

Release: R1

```gherkin
Escenario: Menú continuo por secciones
  Dado el catálogo del local con varias categorías
  Cuando lo abro
  Entonces todas las categorías con productos se muestran como secciones consecutivas en un mismo scroll, cada una con su título
  Y la búsqueda y la navegación de categorías quedan fijas debajo de la portada

Escenario: Ver categoría
  Dado el catálogo del local
  Cuando elijo la categoría "Bebidas"
  Entonces la página se desplaza a su sección y veo sus productos con foto y precio
  Y al desplazarme por el menú la categoría activa se actualiza y queda visible en la navegación horizontal

Escenario: Categoría fuera de horario
  Dado una categoría con productos pero fuera de su horario
  Cuando abro el catálogo
  Entonces la categoría sigue visible en la navegación y en su sección, con el aviso de fuera de horario

Escenario: Buscar en la carta
  Dado el catálogo del local
  Cuando escribo en "Buscar en la carta" un texto, con o sin mayúsculas o tildes
  Entonces se muestran solo los productos cuyo nombre o descripción coinciden
  Y las categorías sin coincidencias se ocultan
  Y si no hay resultados veo "No encontramos productos para «x»" y puedo limpiar la búsqueda

Escenario: Categoría sin productos disponibles
  Dado una categoría cuyos productos están todos no disponibles
  Cuando abro el catálogo
  Entonces esa categoría no aparece

Escenario: Producto sin imagen
  Dado un producto sin imagen
  Cuando lo veo en el catálogo
  Entonces se muestra una imagen por defecto
```

### HU-18 Carrito
Como cliente quiero agregar, quitar y cambiar cantidades para ver cuánto voy a pagar.

Requerimientos: RF-027

Release: R1

```gherkin
Escenario: Agregar productos
  Dado el catálogo abierto
  Cuando agrego 2 unidades de "Agua 500 ml" a 1500,00 cada una
  Entonces el carrito muestra un total de 3000,00

Escenario: Quitar producto
  Dado un producto en el carrito
  Cuando lo quito
  Entonces desaparece y el total se recalcula

Escenario: Cantidad máxima
  Dado un producto con 50 unidades en el carrito
  Cuando intento agregar una más
  Entonces el sistema no permite superar 50

Escenario: Cantidad limitada por stock
  Dado un producto con stock disponible menor que 50
  Cuando intento agregar m?s unidades que el stock
  Entonces el carrito no permite superar las unidades disponibles

Escenario: Recarga de página
  Dado un carrito con productos
  Cuando recargo la página
  Entonces el carrito se conserva
```

### HU-19 Confirmar el pedido
Como cliente quiero confirmar mi pedido, con nota y nombre opcionales, y que se abra WhatsApp con el mensaje listo.

Requerimientos: RF-028, RF-029

Release: R1

```gherkin
Escenario: Confirmación exitosa
  Dado un carrito con productos
  Cuando escribo mi nombre y confirmo
  Entonces el sistema guarda la orden como "generada" y abre WhatsApp con el mensaje armado

Escenario: Carrito vacío
  Dado un carrito vacío
  Cuando intento confirmar
  Entonces el sistema lo impide e indica que agregue productos

Escenario: Producto que dejó de estar disponible
  Dado un carrito con un producto que el comercio desactivó
  Cuando confirmo
  Entonces el sistema informa qué producto no está disponible y pide revisar el carrito

Escenario: Nota en el límite
  Dado el campo de nota
  Cuando escribo 200 caracteres
  Entonces se acepta; con 201 el sistema indica el máximo

Escenario: Sin nota ni nombre
  Dado un carrito con productos
  Cuando confirmo sin completar nota ni nombre
  Entonces el pedido se registra igualmente

Escenario: Local sin número de WhatsApp
  Dado un local sin número de WhatsApp configurado
  Cuando confirmo el pedido
  Entonces el sistema guarda la orden como "generada" y no abre WhatsApp
  Y muestra "Tu pedido fue registrado, el comercio lo verá en su panel"
```

### HU-20 Registro de la orden
Como comercio quiero que cada pedido quede guardado con su origen para no depender solo de WhatsApp.

Requerimientos: RF-030

Release: R1

```gherkin
Escenario: Orden registrada
  Dado un pedido confirmado desde la pantalla "Entrada"
  Cuando el backend lo procesa
  Entonces guarda ítems, total, estado "generada" y origen "Entrada"

Escenario: Precio manipulado
  Dado un pedido cuyos precios no coinciden con el catálogo
  Cuando el backend lo recibe
  Entonces recalcula el total con los precios vigentes

Escenario: Local sin número de WhatsApp
  Dado un local sin número configurado
  Cuando un cliente confirma un pedido
  Entonces el backend registra la orden con estado "generada"
  Y la orden es visible en el backoffice
```

### HU-21 Gestión de órdenes
Como empleado quiero ver las órdenes del local y cambiar su estado para organizar la atención.

Requerimientos: RF-031, RF-032

Release: R1

```gherkin
Escenario: Listado
  Dado órdenes del local
  Cuando abro el listado
  Entonces veo primero las más recientes

Escenario: Sin órdenes
  Dado un local sin órdenes
  Cuando abro el listado
  Entonces veo un mensaje de que aún no hay órdenes

Escenario: Cambio de estado válido
  Dado una orden "generada"
  Cuando la paso a "en preparación"
  Entonces el estado se actualiza y queda registrado quién lo cambió

Escenario: Transición inválida
  Dado una orden "entregada"
  Cuando intento pasarla a "generada"
  Entonces el sistema lo rechaza
```

### HU-22 Número de WhatsApp del local
Como dueño del comercio quiero configurar el número de WhatsApp que recibe los pedidos, sabiendo que es opcional: sin número igual recibo los pedidos en el backoffice.

Requerimientos: RF-033

Release: R1

```gherkin
Escenario: Número válido
  Dado la configuración del local
  Cuando guardo +5491112345678
  Entonces el número queda configurado

Escenario: Número inválido
  Dado la configuración del local
  Cuando ingreso "12345" o letras
  Entonces el sistema rechaza el valor indicando el formato internacional

Escenario: Número vacío
  Dado la configuración del local
  Cuando borro el número y guardo
  Entonces el local sigue recibiendo pedidos en el backoffice y la web del cliente omite el paso de WhatsApp
```

### HU-23 Mensaje de WhatsApp
Como cliente quiero que el mensaje salga ya armado para enviarlo sin escribir.

Requerimientos: RF-034

Release: R1

```gherkin
Escenario: Mensaje completo
  Dado una orden con 2 ítems, nota y nombre
  Cuando se genera el enlace wa.me
  Entonces el texto incluye local, ítems, cantidades, total, nota y nombre, codificado para URL

Escenario: El mensaje cabe en una sola parte
  Dado una orden cuyo texto formateado tiene 1500 caracteres o menos
  Cuando se genera el enlace wa.me
  Entonces se genera una única parte con el encabezado "Pedido #123" y un solo botón para enviarla

Escenario: El mensaje necesita dos o más partes
  Dado una orden cuyo texto formateado supera 1500 caracteres
  Cuando se generan los enlaces
  Entonces el texto se divide en partes numeradas ("Pedido #123 — parte 1/2", "Pedido #123 — parte 2/2") de hasta 1500 caracteres cada una
  Y cada parte tiene su propio enlace wa.me y la pantalla muestra un botón "Enviar parte N/M" por parte

Escenario: Un ítem nunca se divide entre partes
  Dado una orden cuyo corte de 1500 caracteres cae en medio de la línea de un ítem
  Cuando se divide el mensaje
  Entonces la línea completa del ítem pasa a la parte siguiente
  Y cada ítem aparece completo en una sola parte

Escenario: Caracteres especiales
  Dado una nota con tildes, "&" y saltos de línea
  Cuando se genera el enlace
  Entonces el texto llega a WhatsApp sin alteraciones

Escenario: El cliente no envía el mensaje
  Dado que se abrió WhatsApp con el mensaje
  Cuando el cliente cierra sin enviar
  Entonces la orden permanece "generada" en el backoffice (el sistema no puede saber si se envió)

Nota: el mensaje partido se envía parte por parte; cada parte lleva el número de pedido y "parte N/M" para que el local pueda reconstruirlo aunque lleguen desordenadas o falte alguna.
```

### HU-24 Ubicación del local por GPS
Como dueño del comercio quiero guardar la ubicación de mi local con el GPS del celular para que mis clientes sepan cómo llegar.

Requerimientos: RF-036

Release: R2

```gherkin
Escenario: Guardar la ubicación actual
  Dado que estoy en la configuración del local desde la app Android
  Y otorgué el permiso de ubicación
  Cuando toco "Usar mi ubicación actual" y guardo
  Entonces el local queda con su latitud, longitud y precisión

Escenario: Permiso denegado
  Dado que rechacé el permiso de ubicación
  Cuando toco "Usar mi ubicación actual"
  Entonces la app informa que necesita el permiso
  Y puedo guardar el local sin ubicación

Escenario: Precisión insuficiente
  Dado que el GPS informa una precisión peor que 100 m
  Cuando intento guardar la ubicación
  Entonces la app me pide reintentar o confirmar igual

Escenario: Cómo llegar desde el autopedido
  Dado un local con ubicación guardada
  Cuando un cliente abre el autopedido
  Entonces ve un enlace "Cómo llegar" que abre el mapa en esa ubicación

Escenario: Local sin ubicación
  Dado un local sin ubicación guardada
  Cuando un cliente abre el autopedido
  Entonces no se muestra el enlace "Cómo llegar"
```

### HU-25 Pedir solo desde el local
Como comercio quiero que los pedidos solo se puedan hacer desde el local para evitar pedidos de personas que no están presentes.

Requerimientos: RF-037 (depende de RF-036, RF-028 y RF-030; deseable RF-025)

Release: R2

**Estado: descartado por el usuario.** El pedido solo dentro del local verificado por GPS (RF-037) es incompatible con el envío a domicilio: los pedidos pueden hacerse desde el local, para retiro o con envío, y no se verifica la ubicación del cliente. Se conserva esta historia solo como registro de la decisión; los escenarios siguientes no se implementan.

```gherkin
Escenario: Pedido dentro del radio
  Dado un local con ubicación guardada
  Y un cliente a 100 m o menos del local, con precisión de 100 m o mejor
  Cuando confirma el pedido y acepta el permiso de ubicación
  Entonces el sistema guarda la orden como "generada"

Escenario: Pedido fuera del radio
  Dado un local con ubicación guardada
  Y un cliente a más de 100 m del local
  Cuando confirma el pedido
  Entonces el sistema no guarda la orden
  Y muestra "Para hacer el pedido tenés que estar en el local"
  Y el carrito se conserva para reintentar

Escenario: Permiso de ubicación denegado
  Dado que el cliente rechazó el permiso de ubicación o su dispositivo no la ofrece
  Cuando confirma el pedido
  Entonces el sistema no confirma el pedido
  Y explica que necesita la ubicación para pedir desde el local
  Y el carrito se conserva

Escenario: Precisión insuficiente
  Dado que el GPS informa una precisión peor que 100 m
  Cuando el cliente confirma el pedido
  Entonces el sistema no guarda la orden
  Y le pide reintentar acercándose a una ventana o activando la ubicación precisa

Escenario: Local sin ubicación guardada
  Dado un local sin ubicación guardada
  Cuando un cliente confirma el pedido
  Entonces el sistema registra la orden sin verificar la ubicación
  Y el backoffice avisa al dueño que los pedidos no están restringidos por ubicación hasta guardarla

Escenario: Coordenadas manipuladas o ausentes
  Dado un local con ubicación guardada
  Cuando el backend recibe un pedido sin coordenadas, o con coordenadas que lo ubican fuera del radio
  Entonces rechaza el pedido y no lo registra

Escenario: Distancia justo en el límite
  Dado un cliente a exactamente 100 m del local
  Cuando confirma el pedido
  Entonces el sistema lo acepta; a más de 100 m lo rechaza

Nota: el radio (100 m) es una constante configurable del servidor; valor propuesto. Las coordenadas se usan solo para la verificación y no se guardan en la orden. Limitación conocida: el GPS del cliente puede falsearse; el control disuade pedidos remotos, no garantiza presencia.
```

### HU-26 Métricas de ventas

Como dueño del comercio quiero ver las ventas del local por período para entender cuánto vendí, a qué hora se vende más y qué productos salen más, sin revisar pedido por pedido.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`; ver la regla de control en `docs/planificacion.md`, línea 263).

Release: R2

```gherkin
Escenario: Dueño abre Ventas
  Dado un dueño con locales y pedidos registrados
  Cuando abre la pestaña Ventas
  Entonces ve las ventas, los ingresos, el ticket promedio, la tasa de cancelación y el tiempo de entrega del período
  Y ve las ventas por hora, por día, por origen (QR o sin QR) y los productos más vendidos

Escenario: Comparación con el período anterior
  Dado que consulto "Hoy" a las 11:00
  Cuando se muestra la comparación
  Entonces se compara contra ayer hasta las 11:00, no contra el día completo de ayer

Escenario: Empleado sin habilitación
  Dado un empleado sin el permiso individual "Ver métricas"
  Cuando inicia sesión en el backoffice
  Entonces no ve la pestaña Ventas
  Y la API responde 403 si la consulta igual

Escenario: Dueño habilita a un empleado
  Dado un empleado en la pestaña Equipo
  Cuando el dueño activa "Ver métricas"
  Entonces el permiso queda registrado para esa persona en ese comercio
  Y el empleado ve la pestaña Ventas cuando vuelve a iniciar sesión

Escenario: Dueño revoca el permiso
  Dado un empleado con "Ver métricas" habilitado
  Cuando el dueño lo desactiva
  Entonces la API rechaza la consulta de métricas con 403 en la siguiente solicitud
  Y el empleado deja de ver la pestaña al volver a iniciar sesión

Escenario: Período sin ventas
  Dado un local sin pedidos en el período elegido
  Cuando abro Ventas
  Entonces veo "Aún no hay ventas en este período"
  Y los totales quedan en cero, sin importes inventados

Escenario: Rango o zona horaria inválidos
  Dado una consulta de métricas con un rango mayor a 366 días, un rango invertido o una zona horaria desconocida
  Cuando se envía a la API
  Entonces el sistema la rechaza con 400 y no calcula nada

Escenario: Local ajeno o no asignado
  Dado un empleado asignado a un solo local
  Cuando consulta las métricas de un local de otro comercio o de un local que no tiene asignado
  Entonces el sistema responde 404, igual que si el local no existiera

Nota: el permiso se aplica en el servidor de inmediato, pero el backoffice arma sus pestañas con los permisos leídos al iniciar sesión: un cambio de habilitación se refleja en el cliente de esa persona recién al volver a iniciar sesión (limitación conocida, ver `docs/api.md`, sección 15).
```

### HU-27 Detalle y edición de un comercio desde el panel root

Como administrador de la plataforma quiero ver un comercio completo y editarlo desde el panel para resolver soporte sin depender de que el dueño me pase los datos.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`; ver la regla de control en `docs/planificacion.md`, línea 263).

Release: R2

```gherkin
Escenario: Ver el detalle de un comercio
  Dado un comercio con locales, pantallas y miembros
  Cuando abro su detalle desde el listado de comercios
  Entonces veo nombre, slug, estado y fecha de alta
  Y veo cada local con su dirección, WhatsApp y cantidad de pantallas activas
  Y veo cada miembro con su rol en ese comercio y el último pedido recibido

Escenario: Editar el nombre
  Dado el detalle de un comercio
  Cuando cambio el nombre y guardo
  Entonces el nombre nuevo se ve en el listado y en el detalle
  Y la acción queda registrada en la auditoría como tenant.update

Escenario: Suspender o reactivar desde el detalle
  Dado un comercio activo
  Cuando lo suspendo desde el detalle
  Entonces sus usuarios reciben 503 TENANT_SUSPENDED, igual que desde el listado
  Y la acción queda registrada como tenant.suspend (o tenant.reactivate al volver)

Escenario: Comercio inexistente
  Dado un identificador que no corresponde a ningún comercio
  Cuando abro el detalle o la API recibe ese id
  Entonces el panel muestra "comercio no encontrado" y la API responde 404 TENANT_NOT_FOUND
```

### HU-28 Entrar como soporte a un comercio

Como administrador de la plataforma quiero entrar al backoffice de un comercio para reproducir un problema con los mismos datos y permisos que ve el dueño.

Requerimientos: sin RF asignado todavía (solicitud de cambio aprobada, igual que HU-27).

Release: R2

```gherkin
Escenario: Entrar como soporte
  Dado el detalle de un comercio activo
  Cuando elijo "Entrar como soporte"
  Entonces el panel abre el backoffice de ese comercio con mi sesión de root
  Y veo un banner "Modo soporte" con el nombre del comercio
  Y la entrada queda registrada en la auditoría como support_session_started

Escenario: Volver al panel
  Dado que estoy en modo soporte
  Cuando elijo "Volver al panel"
  Entonces vuelvo al panel de plataforma
  Y el backoffice de ese comercio deja de usar mi sesión de root

Escenario: Comercio suspendido
  Dado un comercio suspendido
  Cuando abro su detalle
  Entonces la acción "Entrar como soporte" está deshabilitada con el aviso de reactivarlo primero
  Y la API responde 503 TENANT_SUSPENDED si se llama igual

Escenario: Toda escritura en modo soporte queda auditada
  Dado que estoy en modo soporte
  Cuando creo, edito o borro datos del comercio
  Entonces cada escritura queda registrada en la auditoría como "<MÉTODO> <ruta>"
  Y una lectura no genera registros
```

### HU-29 Usuarios de la plataforma y contraseña temporal

Como administrador de la plataforma quiero ver todas las personas registradas y fijarles una contraseña temporal para destrabar a alguien que perdió el acceso.

Requerimientos: sin RF asignado todavía (solicitud de cambio aprobada, igual que HU-27).

Release: R2

```gherkin
Escenario: Ver todos los usuarios
  Dado el panel de usuarios
  Cuando lo abro
  Entonces veo cada persona con su email, estado y si es root
  Y veo los comercios a los que pertenece, con su rol y si la pertenencia está activa

Escenario: Reset de contraseña
  Dado un usuario que no es root
  Cuando el root le fija una contraseña temporal con las reglas del registro
  Entonces la persona puede iniciar sesión con esa contraseña
  Y el sistema no la devuelve, no la muestra y no la guarda en la auditoría
  Y la acción queda registrada como user.reset_password

Escenario: Contraseña débil
  Dado un reset con una contraseña corta o sin mayúscula, minúscula, número o carácter especial
  Cuando se envía a la API
  Entonces el sistema la rechaza con 400 y no cambia nada

Escenario: No se resetea la contraseña de otro root
  Dado un usuario con rol root distinto del que opera
  Cuando se intenta fijarle una contraseña
  Entonces el sistema responde 403 USER_IS_ROOT

Escenario: Usuario inexistente
  Dado un identificador que no corresponde a ningún usuario
  Cuando se intenta el reset
  Entonces el sistema responde 404 USER_NOT_FOUND
```

### HU-30 Métricas de plataforma y auditoría de acciones root

Como administrador de la plataforma quiero ver la salud de todos los comercios y qué acciones se hicieron desde el panel para detectar comercios abandonados y tener trazabilidad del soporte.

Requerimientos: sin RF asignado todavía (solicitud de cambio aprobada, igual que HU-27).

Release: R2

```gherkin
Escenario: Tablero de plataforma
  Dado el panel de métricas
  Cuando elijo un período de hasta 366 días
  Entonces veo comercios activos y suspendidos, cantidad de locales, pedidos, ingresos y ticket promedio
  Y veo por comercio sus locales, sus ventas del período y los días sin pedidos

Escenario: Comercio sin pedidos
  Dado un comercio que nunca recibió pedidos
  Cuando aparece en el tablero
  Entonces sus ventas quedan en cero y los días sin pedidos en "sin datos"

Escenario: Rango inválido
  Dado un rango invertido o de más de 366 días
  Cuando se envía a la API
  Entonces el sistema responde 400 INVALID_RANGE y no calcula nada

Escenario: Consultar la auditoría
  Dado que hubo acciones del root sobre distintos comercios
  Cuando abro la auditoría
  Entonces veo las acciones más recientes primero, con autor, comercio, acción, detalle y fecha
  Y puedo filtrar por comercio y paginar de a 20

Escenario: La auditoría de plataforma es parte del cambio
  Dado un alta, una edición, una suspensión, un reset de contraseña o un modo soporte
  Cuando la auditoría no se puede escribir
  Entonces el cambio no se aplica y la API responde 500

Escenario: Falla de auditoría dentro de un comercio
  Dado un root editando datos dentro de un comercio
  Cuando el registro de auditoría falla después de aplicar el cambio
  Entonces la API responde 500 y el error queda en el log
  Y el cambio ya aplicado no se revierte (limitación conocida, ver docs/api.md sección 15)
```

### HU-31 Personalización del catálogo público

Como dueño del comercio quiero elegir la apariencia de mi catálogo público y verla antes de publicarla para que se parezca a mi marca sin romper la legibilidad.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`; ver la regla de control en `docs/planificacion.md`, línea 263). El detalle de las decisiones está en `docs/pendientes/personalizacion-catalogo.md`.

Release: R2

```gherkin
Escenario: Editar y publicar el tema
  Dado un dueño con el permiso catalog_theme:update
  Cuando elige título, paleta (8), fuente (4), forma de botones y chips, esquinas, alineación del encabezado, tamaño del logo, estilo de encabezado (portada integrada o separado), estilo de categorías (chips o pestañas), tarjeta (fila, imagen grande, compacta o grilla), precio anterior tachado y tipo de fondo y publica
  Entonces el catálogo público del comercio usa el tema publicado en todos sus locales

Escenario: Portada integrada
  Dado un tema con banner y headerStyle "integrated"
  Cuando el cliente abre el catálogo
  Entonces el banner ocupa la portada con el logo, el título y el subtítulo superpuestos al pie sobre un velo oscuro ponderado hacia abajo (la parte superior de la imagen queda casi intacta) con texto claro que cumple WCAG AA sobre cualquier imagen
  Y con headerStyle "separate" se ve el banner y debajo el encabezado
  Y sin banner ambos estilos muestran el encabezado simple
  Y el carrito, la confirmación y el final mantienen el encabezado simple

Escenario: Portada sin banner en el editor
  Dado un borrador sin imagen de banner
  Cuando el dueño abre Apariencia
  Entonces la opción "Portada" queda deshabilitada y se explica que hace falta subir un banner

Escenario: Estilos de categoría
  Dado un tema con categoryStyle "chips" o "tabs"
  Cuando el cliente abre el catálogo
  Entonces la navegación de categorías es horizontal y queda fija debajo de la portada
  Y "tabs" usa texto con subrayado
  Y un tema viejo guardado con "list" o "grid" se muestra con "chips"

Escenario: Precio anterior tachado
  Dado un tema con showPreviousPrice activo
  Cuando el precio vigente de un producto es estrictamente menor que su precio base
  Entonces la tarjeta y la ficha muestran el precio base tachado junto al vigente, con la etiqueta accesible "Antes $X, ahora $Y"
  Y nunca se muestra si el precio vigente es igual o mayor
  Y en productos con variantes el prefijo "Desde" se mantiene coherente en ambos precios

Escenario: Carrito vacío sin barra inferior
  Dado un catálogo abierto con el carrito vacío
  Cuando recorro el final de la carta
  Entonces la barra "Ver carrito" no se muestra y el último producto queda visible
  Y la barra aparece recién cuando el carrito tiene al menos una unidad

Escenario: Título del catálogo
  Dado un dueño que escribe un título en el editor
  Cuando el texto supera los 40 caracteres, está vacío o tiene espacios y saltos de línea de más
  Entonces el editor no deja pasar de 40 caracteres, un título vacío vuelve a "¿Qué vas a pedir?" y los espacios se colapsan
  Y el catálogo público muestra el título publicado como texto

Escenario: Fuentes con carga diferida
  Dado un tema con fuente serif (Lora) o rounded (Nunito)
  Cuando el cliente abre el catálogo
  Entonces la fuente se descarga recién ahí y la pantalla muestra un indicador de carga neutro hasta que catálogo, tema y fuente están listos
  Y si la fuente tarda más de 3,5 segundos se usa la fuente clásica

Escenario: Carga del catálogo sin parpadeo
  Dado un comercio con un tema publicado distinto del default
  Cuando el cliente abre el catálogo
  Entonces nunca ve el tema por defecto antes del publicado: ve un indicador neutro y luego el catálogo ya con su tema
  Y con "reducir movimiento" activo el indicador es estático

Escenario: Vista previa sin afectar a los clientes
  Dado un borrador con cambios sin publicar
  Cuando el dueño abre la vista previa
  Entonces ve los productos reales del local con el borrador, incluidos la portada, el estilo de categorías, la búsqueda y el precio anterior tachado
  Y los clientes siguen viendo el tema publicado

Escenario: Descartar cambios
  Dado un borrador distinto de lo publicado
  Cuando el dueño descarta los cambios
  Entonces el borrador vuelve al tema publicado y no quedan cambios pendientes

Escenario: Restablecer el tema por defecto
  Dado un comercio con un tema publicado
  Cuando el dueño restablece el tema por defecto
  Entonces el catálogo vuelve al diseño actual y se borran las imágenes del tema que ya no se usan

Escenario: Legibilidad en cualquier combinación
  Dado cualquier combinación de paleta, fuente, formas, encabezado, estilo de categorías, tarjeta y fondo
  Cuando se muestra el catálogo en un celular
  Entonces el texto cumple contraste WCAG AA en las 8 paletas
  Y el nombre, el precio, la descripción, la categoría activa y el botón de carrito se distinguen sin depender solo del color
  Y las áreas táctiles miden al menos 44 dp
  Y el texto va sobre superficies sólidas, salvo en la portada integrada, donde va sobre el velo oscuro ponderado hacia abajo del banner con contraste AA sobre cualquier imagen
  Y un borrador y un publicado viejos sin los campos nuevos se leen con sus defaults y no aparecen como cambios sin publicar

Escenario: Imágenes del tema
  Dado un archivo JPG, PNG o WebP de hasta 5 MB
  Cuando se sube como logo, banner o fondo
  Entonces el servidor lo recorta a la proporción del lugar, lo redimensiona a la medida exacta y lo guarda en WebP
  Y la imagen se ve en la vista previa antes de publicar

Escenario: Empleado sin permiso
  Dado un empleado sin catalog_theme:update
  Cuando intenta editar la apariencia
  Entonces la API responde 403 y la pestaña de apariencia no aparece

Escenario: Tema sin publicar
  Dado un comercio que nunca publicó un tema
  Cuando un cliente abre el catálogo
  Entonces ve el tema actual por defecto
```

### HU-32 Crear órdenes desde el backoffice

Como empleado quiero cargar una orden por un cliente que no tiene dispositivo digital para que no quede excluido del pedido.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`; ver la regla de control en `docs/planificacion.md`, línea 263). El detalle de las decisiones está en `docs/pendientes/ordenes-desde-backoffice.md`.

Release: R2

```gherkin
Escenario: Empleado crea una orden en su local
  Dado un empleado con el permiso orders:create y el local asignado
  Cuando carga productos disponibles con sus cantidades, y opcionalmente nombre y nota del cliente
  Entonces la API responde 201 con el número consecutivo del comercio y el estado generada
  Y el total se calcula en el servidor con los precios de la base
  Y la orden registra al usuario que la cargó en created_by
  Y aparece en el listado de órdenes del local

Escenario: Local no asignado al empleado
  Dado un empleado con orders:create que no tiene asignado el local
  Cuando intenta crear una orden en ese local
  Entonces la API responde 404 STORE_NOT_FOUND y no se registra nada

Escenario: Local inexistente, inactivo o de otro comercio
  Dado un store_id que no existe, está inactivo o es de otro comercio
  Cuando se intenta crear la orden
  Entonces la API responde 404 STORE_NOT_FOUND

Escenario: Usuario sin permiso
  Dado un usuario sin orders:create
  Cuando intenta crear una orden
  Entonces la API responde 403 y no se registra nada

Escenario: Producto no disponible
  Dado un producto no disponible o que no es del local
  Cuando se confirma la orden
  Entonces la API responde 409 PRODUCTS_UNAVAILABLE con el detalle
  Y no se consume un número de orden ni se guarda nada

Escenario: Mismas validaciones del autopedido
  Dado una orden con cantidades fuera de 1 a 50, productos repetidos, más de 50 líneas o sin store_id
  Cuando se envía
  Entonces la API responde 400 y no se registra nada

Escenario: Sin enlace de WhatsApp ni verificación de ubicación
  Dado una orden cargada desde el backoffice
  Cuando se crea
  Entonces la respuesta no incluye whatsapp_parts
  Y no se verifica la ubicación del cliente (HU-25), porque quien carga la orden ya está en el local

Escenario: Origen backoffice en las métricas
  Dado una orden con created_by
  Cuando se consultan las métricas de ventas
  Entonces se cuenta en el origen backoffice, aunque la orden no tenga pantalla de origen
```

### HU-33 Medios de pago y estado del pago de la orden

Como dueño quiero configurar qué medios de pago ofrece el comercio y como empleado quiero cobrar y reembolsar una orden para saber siempre si el pedido está pago.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`). El detalle de las decisiones y las entregas está en `docs/pendientes/metodos-de-pago.md`; esta historia describe las entregas 1, 2 y 3 implementadas: efectivo y estado del pago, la conexión de la cuenta de Mercado Pago con su selector en el autopedido, y el checkout online con webhook firmado y estado público del pago. El QR del local llega en la entrega 4.

Release: posterior al MVP; se implementa por entregas.

```gherkin
Escenario: Configurar los medios de pago del comercio
  Dado un dueño con el permiso payments:manage
  Cuando activa o desactiva el efectivo
  Entonces la API responde 200 con los medios activos
  Y el autopedido solo ofrece los medios activos y conectados

Escenario: Conectar la cuenta de Mercado Pago
  Dado un dueño con el permiso payments:manage en el backoffice (web o nativo)
  Cuando carga el Access Token de producción de su app de Mercado Pago
  Entonces el backend valida el token, la conexión queda "connected" y el comercio ofrece Mercado Pago
  Y las credenciales quedan cifradas y nunca se muestran

Escenario: Credenciales de Mercado Pago inválidas
  Dado un dueño con el permiso payments:manage
  Cuando carga un Access Token inválido o revocado
  Entonces la API responde 400 MP_INVALID_CREDENTIALS y no cambia la conexión

Escenario: Cuenta conectada con credenciales propias
  Dado un comercio con Mercado Pago conectado
  Entonces el backoffice muestra "Cuenta conectada: <nickname>" con el nombre de la cuenta

Escenario: Cuenta de Mercado Pago ya vinculada
  Dado una cuenta de Mercado Pago conectada a otro comercio
  Cuando otro comercio intenta conectarla
  Entonces la API responde 409 MP_ACCOUNT_ALREADY_LINKED y no cambia la conexión

Escenario: Desactivar Mercado Pago
  Dado un comercio con Mercado Pago conectado
  Cuando el dueño lo desactiva desde Medios de pago
  Entonces se borran la conexión y las credenciales
  Y el comercio sigue con al menos un medio activo

Escenario: Reconectar tras perder la conexión
  Dado un comercio cuyo token de Mercado Pago fue revocado
  Cuando el dueño recarga las credenciales de la cuenta
  Entonces la conexión vuelve a "connected" y Mercado Pago se ofrece de nuevo

Escenario: Quedarse sin ningún medio activo
  Dado un comercio que solo tiene efectivo activo
  Cuando el dueño intenta desactivarlo
  Entonces la API responde 409 AT_LEAST_ONE_PAYMENT_METHOD
  Y la configuración no cambia

Escenario: Elegir el medio en el autopedido
  Dado un comercio que ofrece un solo medio
  Cuando el cliente confirma el pedido sin enviar payment_method
  Entonces la orden se guarda con ese medio y el pago pendiente
  Y la respuesta y el mensaje de WhatsApp muestran el medio guardado

Escenario: Varios medios y ninguno elegido
  Dado un comercio que ofrece más de un medio
  Cuando el pedido se envía sin payment_method
  Entonces la API responde 400 PAYMENT_METHOD_REQUIRED y no se registra nada

Escenario: Selector con varios medios
  Dado un comercio que ofrece efectivo y Mercado Pago conectado y con secreto
  Cuando el cliente confirma el pedido
  Entonces elige entre ambos medios y la orden guarda el elegido con pago pendiente
  Y elegir Mercado Pago redirige al checkout online en la misma pestaña

Escenario: Sin medios ofrecidos
  Dado un comercio con Mercado Pago desconectado y el efectivo apagado
  Cuando el cliente confirma el pedido
  Entonces la orden se registra sin medio y con pago pendiente

Escenario: Medio no ofrecido
  Dado un comercio que no ofrece Mercado Pago
  Cuando el pedido envía payment_method mercadopago
  Entonces la API responde 400 PAYMENT_METHOD_NOT_OFFERED y no se registra nada

Escenario: Cobrar en efectivo
  Dado un empleado con orders:update y el local asignado
  Y una orden con el pago pendiente y no cancelada
  Cuando marca "Cobrado en efectivo"
  Entonces el pago pasa a confirmado con el medio efectivo, el usuario y la fecha
  Y la respuesta trae la orden completa con el pago actualizado

Escenario: Cobrar una orden cancelada
  Dado una orden cancelada con el pago pendiente
  Cuando el empleado intenta marcarla "Cobrado en efectivo"
  Entonces la API responde 409 INVALID_PAYMENT_TRANSITION
  Y el pago queda pendiente

Escenario: Cancelar una orden cobrada
  Dado una orden con el pago confirmado
  Cuando el empleado la cancela
  Entonces el estado de la orden y el paso del pago a a_reembolsar se guardan en la misma transacción
  Y la respuesta informa refund_amount con el monto a devolver
  Y la orden queda pendiente de reembolso en las métricas

Escenario: Cancelar una orden con el pago pendiente
  Dado una orden con el pago pendiente
  Cuando el empleado la cancela
  Entonces el pago queda pendiente, sin monto a devolver

Escenario: Marcar un reembolso
  Dado una orden cancelada con el pago a_reembolsar
  Cuando el empleado marca "Reembolsado"
  Entonces el pago pasa a reembolsado con el usuario y la fecha
  Y la métrica de total reembolsado lo incluye por su fecha de reembolso

Escenario: Órdenes anteriores a la funcionalidad
  Dado una orden creada antes de esta funcionalidad, sin datos de pago
  Cuando se consulta o se cancela
  Entonces no se ofrece ninguna acción de pago
  Y no se modifica su pago ni entra en las métricas de pago

Escenario: Transición de pago repetida
  Dado una orden cuyo pago ya está confirmado
  Cuando se vuelve a marcar "Cobrado en efectivo"
  Entonces la API responde 409 INVALID_PAYMENT_TRANSITION
  Y el pago no se confirma dos veces

Escenario: Métricas por medio de pago
  Dado un período y un local con ventas cobradas en efectivo y desde el backoffice sin cobrar
  Cuando se consultan las métricas de ventas
  Entonces el desglose distingue efectivo y sin_definir
  Y agrega el total reembolsado y las órdenes pendientes de reembolso

Escenario: Iniciar el checkout online
  Dado un comercio con Mercado Pago conectado y el secreto del webhook cargado
  Cuando el cliente confirma un pedido con Mercado Pago
  Entonces la orden se registra en generada con el pago pendiente
  Y la respuesta trae una checkout_url de Mercado Pago con vencimiento a 30 minutos
  Y la web redirige al checkout en la misma pestaña

Escenario: Mercado Pago no puede iniciar el cobro
  Dado un comercio con Mercado Pago conectado
  Cuando Mercado Pago está caído, rechaza el token o responde un error de configuración
  Entonces la orden queda generada con pago pendiente y checkout_url nulo
  Y el cliente puede pagar en el local

Escenario: Pago online aprobado
  Dado un checkout de Mercado Pago pendiente
  Cuando Mercado Pago notifica la orden aprobada con una firma válida
  Entonces el backend re-consulta la orden, valida que sea del comercio y del pedido
  Y el pago pasa a confirmado y el cobro a pagado una sola vez
  Y cada respuesta queda auditada sin datos personales

Escenario: Notificación de pago con firma inválida
  Dado el webhook de Mercado Pago configurado para el comercio
  Cuando llega una notificación con la firma alterada
  Entonces la API responde 401 y no modifica el cobro ni el pago

Escenario: Pago online pendiente
  Dado un checkout de Mercado Pago pendiente
  Cuando el cliente vuelve al local sin pagar
  Entonces la pantalla de retorno muestra "Pago pendiente"
  Y consulta el estado cada 3 segundos durante 1 minuto
  Y los botones de WhatsApp siguen visibles

Escenario: Pago aprobado sobre una orden cancelada
  Dado una orden cancelada con el checkout de Mercado Pago todavía pendiente
  Cuando Mercado Pago aprueba el pago
  Entonces el pago pasa a a_reembolsar para que el empleado lo devuelva
  Y no se confirma como cobrado

Escenario: Cancelar una orden con checkout pendiente
  Dado una orden con un cobro de Mercado Pago pendiente
  Cuando el empleado cancela la orden
  Entonces la cancelación local se guarda primero
  Y después se pide a Mercado Pago que cancele el cobro
  Y un fallo de Mercado Pago no revierte la cancelación

Escenario: Comercio conectado sin secreto de webhook
  Dado un comercio con Mercado Pago conectado pero sin secreto cargado
  Cuando el cliente consulta los medios de pago
  Entonces Mercado Pago no se ofrece
  Y el backoffice muestra el aviso para cargar el secreto del webhook
```

### HU-44 Licencias manuales desde el panel root

Como administrador de la plataforma quiero registrar y corregir a mano la licencia de cada comercio y ver su vencimiento por color en la lista de Comercios, para saber qué comercios están por vencer o vencidos sin bloquear su operación.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos, así que requiere una solicitud de cambio aprobada (issue con etiqueta `cambio`).

Release: posterior al MVP.

```gherkin
Escenario: Iniciar una demo sin licencia
  Dado un comercio sin licencia
  Cuando el root inicia una demo de 14 días
  Entonces la licencia queda con tipo demo y vence a los 14 días desde ese momento
  Y la acción queda auditada como tenant.license en la misma transacción

Escenario: Iniciar una demo con licencia existente
  Dado un comercio que ya tiene licencia
  Cuando el root intenta iniciar una demo
  Entonces la API responde 409 LICENSE_ALREADY_ASSIGNED
  Y la licencia no cambia

Escenario: Extender una licencia
  Dado un comercio con licencia vigente de 10 días restantes
  Cuando el root extiende 15 días
  Entonces el vencimiento se corre 15 días desde el vencimiento actual
  Y el tipo de licencia se conserva

Escenario: Extender una licencia vencida
  Dado un comercio con licencia vencida
  Cuando el root extiende 15 días
  Entonces el vencimiento se calcula desde ahora y no desde la fecha vencida
  Y el tipo de licencia se conserva

Escenario: Extender o corregir sin licencia
  Dado un comercio sin licencia
  Cuando el root intenta extender o corregir la fecha
  Entonces la API responde 409 LICENSE_NOT_ASSIGNED
  Y la licencia sigue vacía

Escenario: Registrar un mes pagado
  Dado un comercio sin licencia o con licencia vencida
  Cuando el root registra un mes pagado
  Entonces la licencia pasa a tipo monthly y vence un mes calendario después de ahora

Escenario: Registrar un mes pagado con días restantes
  Dado un comercio con una demo que vence en 20 días
  Cuando el root registra un mes pagado
  Entonces la licencia pasa a tipo monthly y vence un mes calendario después del vencimiento de la demo
  Y conserva los días restantes

Escenario: El mes calendario se recorta al último día
  Dado un comercio cuyo vencimiento es el 31 de enero
  Cuando el root registra un mes pagado
  Entonces el vencimiento queda el 28 de febrero, o el 29 en año bisiesto
  Y conserva la hora del vencimiento anterior

Escenario: Corregir la fecha de vencimiento
  Dado un comercio con licencia
  Cuando el root elige una fecha y confirma Corregir fecha
  Entonces la API recibe el final de ese día local como instante ISO
  Y la licencia conserva su tipo y muestra la nueva fecha
  Y una fecha pasada se acepta como corrección

Escenario: Confirmación y doble envío en el detalle
  Dado el detalle de un comercio en el panel root
  Cuando el root toca una acción de licencia
  Entonces el panel pide confirmación antes de enviar
  Y dos toques rápidos en confirmar generan una sola petición
  Y el tipo, vencimiento, estado y mensajes se actualizan con la respuesta

Escenario: Estado de licencia en la lista de Comercios
  Dado un root en la pantalla Comercios con comercios sin licencia, activos, por vencer y vencidos
  Cuando se muestra la lista
  Entonces cada fila muestra una insignia con color y texto: verde Vigente, amarillo Por vencer, rojo Vencida y gris Sin licencia
  Y las vencidas van primero, luego las que están por vencer dentro de 7 días, luego las activas y al final las que no tienen licencia
  Y el encabezado agrega el resumen de por vencer y vencidas, con singular y plural correctos, omitido si no hay ninguno
  Y el interruptor de suspender o reactivar no reordena las filas

Escenario: Renovar no reactiva un comercio suspendido
  Dado un comercio suspendido con licencia vencida
  Cuando el root extiende o registra un mes pagado
  Entonces la licencia se actualiza pero el comercio sigue suspendido
  Y el interruptor de estado sigue siendo la única forma de reactivarlo

Escenario: El vencimiento no bloquea el acceso
  Dado un comercio activo con una licencia vencida
  Cuando un dueño o empleado usa el backoffice o el autopedido
  Entonces no ve avisos de licencia y su acceso sigue funcionando igual
  Y los datos de licencia solo viajan en los endpoints del panel root

Escenario: Datos de licencia validados
  Dado un root autenticado
  Cuando envía días fuera de 1 a 365, una fecha inválida o una acción desconocida
  Entonces la API responde 400 sin cambiar la licencia
```

### HU-45 Modalidades de entrega, envío y horarios del local

Como dueño del comercio quiero elegir qué modalidades ofrezco (en el local, retiro o envío), configurar el costo de envío y mis horarios de atención, y como cliente quiero elegir cómo recibo mi pedido y que el local reciba los datos de envío en el mensaje de WhatsApp.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos (solicitud de cambio de la entrega 2) e incorpora la decisión del usuario de descartar RF-037 (pedido solo dentro del local por GPS), incompatible con el envío.

Release: posterior al MVP (entrega 2, E2).

```gherkin
Escenario: Un local nuevo o existente arranca solo con En el local
  Dado un local existente sin modos configurados
  Cuando se actualiza el esquema con el script 023
  Entonces el local ofrece solo "En el local" y no ofrece retiro ni envío
  Y su costo de envío es nulo y su horario está vacío (siempre abierto)

Escenario: El dueño configura los modos y el costo de envío
  Dado un dueño con permiso stores:update
  Cuando habilita en el local, retiro y envío con shipping_amount "500.00"
  Entonces el local los expone en GET /stores/:storeId
  Y los campos omitidos conservan su valor

Escenario: El costo de envío tiene tres estados
  Dado un local con envío habilitado
  Cuando el costo de envío es mayor a 0
  Entonces ese monto se suma al total del pedido de envío
  Cuando el costo es 0
  Entonces el envío es gratis y no se suma
  Cuando el costo es nulo
  Entonces el mensaje indica "Envío: a coordinar con el local" y no se suma

Escenario: No se puede dejar el local sin modalidades
  Dado un local que solo ofrece "En el local"
  Cuando el dueño intenta deshabilitar "En el local"
  Entonces la API responde 409 AT_LEAST_ONE_DELIVERY_MODE y no guarda cambios

Escenario: Horario de atención inválido o solapado
  Dado un local con horarios configurados
  Cuando el dueño envía una franja con fin anterior al inicio o dos franjas que se solapan
  Entonces la API responde 422 INVALID_SLOT o SLOT_OVERLAP y no guarda nada

Escenario: El dueño configura horarios de atención
  Dado un local con horario vacío
  Cuando el dueño guarda opening_hours con una franja de 08:00 a 20:00 de lunes a viernes
  Entonces el local queda con esa franja y los datos del local y sus horarios se guardan juntos en una sola transacción
  Cuando guarda opening_hours []
  Entonces el local vuelve a estar siempre abierto

Escenario: El catálogo público expone las modalidades y el horario
  Dado un local con envío y horarios configurados
  Cuando un cliente pide GET /public/stores/:storeSlug/catalog
  Entonces store incluye delivery_modes, shipping_amount y opening_hours
  Y el ETag cambia si cambia cualquiera de esos datos
  Y el menú sigue visible aunque el local esté fuera de horario

Escenario: Pedido en el local con mesa opcional
  Dado un local que ofrece "En el local"
  Cuando el cliente confirma un pedido con delivery_mode en_el_local y table_number "Mesa 5"
  Entonces la orden guarda delivery_mode en_el_local y table_number "Mesa 5"
  Y la respuesta pública incluye delivery_mode, table_number, shipping_amount y total

Escenario: Pedido de envío con costo fijo
  Dado un local con envío habilitado y shipping_amount "500.00"
  Cuando el cliente confirma un pedido con delivery_mode envio, delivery_address, delivery_floor y delivery_phone válidos
  Entonces el servidor suma 500.00 al total de los productos y guarda el snapshot del envío en la orden
  Y el cliente nunca envía el costo de envío (si lo envía, se descarta)
  Y la respuesta pública no expone delivery_address, delivery_floor ni delivery_phone como campos estructurados
  Y el mensaje de WhatsApp incluye modalidad, dirección, piso/referencia, teléfono y el desglose Productos, Envío y Total

Escenario: Pedido de envío sin costo o a coordinar en WhatsApp
  Dado un pedido de envío con shipping_amount 0
  Cuando se arma el mensaje de WhatsApp
  Entonces el cierre muestra "Envío gratis", seguido de Total
  Dado un pedido de envío con shipping_amount nulo
  Cuando se arma el mensaje de WhatsApp
  Entonces el cierre muestra "Envío: a coordinar con el local", seguido de Total

Escenario: Modalidad no ofrecida
  Dado un local que no ofrece envío
  Cuando el cliente envía un pedido con delivery_mode envio
  Entonces la API responde 409 DELIVERY_MODE_NOT_OFFERED y no guarda nada

Escenario: Datos de entrega inválidos
  Dado un pedido con delivery_mode retiro y table_number, o con delivery_mode envio sin dirección o teléfono o con teléfono inválido
  Cuando se envía el pedido
  Entonces la API responde 400 INVALID_DELIVERY con el detalle por campo y sin repetir los valores personales
  Y no se guarda nada

Escenario: Compatibilidad con clientes que no envían modalidad
  Dado un local que solo ofrece retiro
  Cuando un cliente antiguo confirma un pedido sin delivery_mode
  Entonces la orden se registra con delivery_mode retiro
  Dado un local que solo ofrece envío
  Cuando falta delivery_mode
  Entonces la API responde 400 INVALID_DELIVERY pidiendo el modo

Escenario: Pedido público fuera de horario
  Dado un local con horario de 08:00 a 12:00
  Cuando un cliente intenta confirmar un pedido a las 12:00
  Entonces la API responde 409 STORE_CLOSED con la próxima apertura en details.opens_at
  Y no guarda la orden ni consume número de orden
  Y el catálogo público sigue visible

Escenario: El personal carga una orden fuera de horario
  Dado un empleado con permiso orders:create para el local
  Cuando crea una orden desde POST /orders fuera del horario de atención
  Entonces la orden se registra igual con los mismos campos de entrega que el autopedido

Escenario: Próxima apertura con medianoche, DST y vuelta de semana
  Dado un local con franjas que cruzan la medianoche guardadas en dos filas contiguas
  Cuando se calcula la próxima apertura
  Entonces las filas 20:00-24:00 y 00:00-02:00 no se interpretan como cerrado a las 00:00
  Y el cálculo respeta el cambio de horario de verano y la vuelta de semana

Escenario: El listado del backoffice no muestra datos personales de envío
  Dado una orden de envío con dirección y teléfono
  Cuando un empleado consulta GET /orders
  Entonces el listado incluye delivery_mode, table_number y shipping_amount
  Pero no incluye delivery_address, delivery_floor ni delivery_phone
  Cuando consulta GET /orders/:orderId
  Entonces el detalle incluye delivery con address, floor y phone

Escenario: Datos personales fuera de logs y auditoría
  Dado un pedido de envío con dirección, piso y teléfono
  Cuando se registra la orden y se consultan logs y auditoría
  Entonces los logs y los metadatos de auditoría no contienen esos datos
  Y los errores de validación tampoco repiten sus valores

Escenario: El envío no cuenta como venta en las métricas
  Dado un pedido entregado de envío con productos por 3000.00 y envío por 500.00
  Cuando se consultan las métricas de ventas del local o de la plataforma
  Entonces revenue, avg_ticket y los desgloses cuentan 3000.00 (total menos envío)
  Y si el pedido se reembolsa, refunded_total cuenta el total completo de 3500.00
  Y top_products no cambia

Escenario: El checkout de Mercado Pago cobra el total con envío
  Dado un pedido de envío con total que incluye el costo de envío
  Cuando el cliente elige Mercado Pago
  Entonces el checkout envía un único ítem por ese total, con el envío incluido

Escenario: RF-037 descartado
  Dado un pedido con envío a domicilio
  Cuando el cliente confirma el pedido
  Entonces el sistema no verifica la ubicación por GPS ni requiere el campo location

Escenario: Catálogo y confirmación fuera de horario
  Dado un local con horario de atención y el reloj fuera de las franjas
  Cuando el cliente abre el catálogo público
  Entonces ve un aviso compacto "Cerrado ahora · Abre hoy 11:30" con la próxima apertura en la zona del local
  Y puede recorrer el menú y el carrito, pero la confirmación queda deshabilitada con el motivo visible
  Y las filas contiguas de medianoche no se muestran como cerradas a las 00:00

Escenario: El cliente elige cómo recibe el pedido
  Dado un local con dos o más modalidades habilitadas
  Cuando el cliente llega a confirmar
  Entonces elige en "¿Cómo lo querés recibir?" entre las modalidades que ofrece el local
  Y según la modalidad ve mesa opcional (En el local) o dirección, piso o referencia y teléfono (Envío)
  Y el desglose muestra Productos, Envío (monto, "Envío gratis" o "El envío se coordina con el local") y Total
  Y los errores por campo se anuncian y conserva lo cargado al cambiar de modalidad o reintentar
  Y con una sola modalidad no hay selector
  Y si el local cambió modalidades o envío con la página abierta, al reintentar ve los valores actualizados

Escenario: Cambian el envío o las modalidades antes de confirmar
  Dado un cliente en la confirmación con un total visible
  Cuando el dueño cambia el costo de envío, quita la modalidad elegida o cierra el local antes de que confirme
  Y el cliente toca confirmar
  Entonces el sistema relee el catálogo antes de crear la orden
  Y si el envío o la modalidad cambiaron, no crea la orden, actualiza los valores en pantalla y pide reconfirmar
  Y si el local está cerrado, muestra el motivo y bloquea la confirmación
  Y si la relectura falla, no crea la orden y permite reintentar
  Y el alta del personal hace la misma verificación de envío y modalidades, sin bloqueo por horario

Escenario: Controles de entrega accesibles y táctiles en web
  Dado un cliente o empleado que usa la app web con teclado o lector de pantalla
  Cuando recorre los radios y switches de entrega
  Entonces exponen su estado marcado y se activan con Espacio o Enter una sola vez
  Y los switches tienen un área táctil real de 44x44 sin mover el diseño
  Y cada error por campo se anuncia una vez y el pie muestra un aviso cuando el campo queda fuera de vista

Escenario: El dueño configura entrega y horario de atención en Ajustes
  Dado un dueño con permiso stores:update
  Cuando edita la sección Entrega
  Entonces activa o desactiva En el local, Retiro y Envío con al menos una modalidad
  Y con Envío habilitado carga el costo (vacío = a coordinar, 0 = gratis) aceptando los formatos de monto de precios
  Y en Horario de atención agrega o quita franjas con el editor existente, incluidos los horarios que cruzan medianoche
  Y sin franjas ve que el local está siempre abierto
  Y los cambios sin guardar, los errores y los permisos funcionan como el resto de Ajustes

Escenario: El personal ve y carga pedidos con modalidad y envío
  Dado un empleado con permiso orders:create y una orden de envío
  Cuando mira el listado de órdenes
  Entonces cada orden nueva muestra una etiqueta compacta (Mesa 4, Retiro o Envío) y las anteriores se ven igual que antes
  Y al expandir una orden de envío ve dirección, piso o referencia y teléfono con llamada directa, más el desglose Productos, Envío y Total
  Cuando crea una orden nueva
  Entonces elige la misma modalidad y campos que el autopedido, sin bloqueo por horario, y el total incluye el envío
```

Nota: el envío se coordina fuera del sistema (no hay zonas, distancias ni repartidores). Los horarios usan la misma forma de franjas semanales que la disponibilidad de productos: sin franjas el local está siempre abierto y una franja no cruza la medianoche (se guarda en dos filas). El mensaje de WhatsApp de un pedido sin modalidad (anterior a esta historia) conserva exactamente el texto anterior.

### HU-46 Tablero de pedidos, cocina y seguimiento

Como empleado quiero ver los pedidos activos en un tablero por estado y en una pantalla de cocina para prepararlos más rápido, y como cliente quiero seguir mi pedido con un enlace para saber cuándo está listo.

Requerimientos: sin RF asignado todavía. Agrega funcionalidad fuera de la tabla de requerimientos (solicitud de cambio de la entrega 3).

Release: posterior al MVP (entrega 3, E3).

```gherkin
Escenario: El tablero muestra los pedidos activos de las últimas 24 horas
  Dado un empleado con permiso orders:read y un local con pedidos en generada, en_preparacion, lista, entregada y cancelada
  Cuando consulta GET /orders?store_id&view=board
  Entonces recibe solo las órdenes activas (generada, en_preparacion, lista) creadas en las últimas 24 horas, de la más vieja a la más nueva
  Y cada orden trae order_id, order_number, store_id, status, customer_name, note, total, delivery_mode, table_number, payment {method, status}, created_at, status_changed_at e items con line_number, line_type, parent_line_number, group_name, product_name y quantity
  Y meta.total cuenta las órdenes activas de las últimas 24 horas y meta.older_active_count cuenta las activas más viejas
  Y no incluye direcciones ni teléfonos de envío

Escenario: La pestaña Órdenes abre en Tablero con Historial al lado
  Dado un empleado que abre la pestaña Órdenes
  Entonces ve el selector "Tablero" (elegido por defecto) e "Historial"
  Cuando elige "Historial"
  Entonces ve la lista de siempre (Hoy, Generadas, Todas, paginación, detalle, cobros y reembolsos) sin cambios
  Y solo hay un sondeador activo por pantalla

Escenario: El tablero muestra columnas, contadores y tarjetas completas
  Dado un tablero con pedidos en los tres estados activos
  Cuando se ve en pantalla ancha (web)
  Entonces muestra las columnas Nuevos, En preparación y Listos lado a lado con sus contadores
  Y en un teléfono las secciones se apilan sin scroll horizontal
  Y cada tarjeta muestra número, tiempo transcurrido desde created_at ("Recién" debajo de un minuto; si no "hace 32 min" o "hace 1 h 10 min"), modalidad y mesa, nombre del cliente, estado del pago, ítems con opciones y combos indentados, nota y total
  Y el botón del siguiente estado va primero a todo el ancho de la tarjeta y Cancelar y "Cobrado en efectivo" van en una fila debajo con menos peso visual, sin saltar de línea ni envolver texto a 360 px
  Y Cancelar pide confirmación dentro de la tarjeta, en una fila que tampoco se parte a 360 px
  Y muestra "Cobrado en efectivo" cuando el pago está pendiente
  Y un botón principal del siguiente estado avanza la orden y una entregada o cancelada desaparece del tablero después de la respuesta
  Y "Cobrado en efectivo" confirma el pago sin recargar la página
  Y el tablero vacío muestra "No hay pedidos activos"

Escenario: Sin permiso de actualización el tablero es de solo lectura
  Dado un empleado sin orders:update
  Cuando abre el tablero o la cocina
  Entonces ve los pedidos y el aviso de solo lectura, sin botones de acción ni Cancelar
  Y si la API responde 403 ve el estado "No tenés permiso para ver los pedidos"

Escenario: Hay pedidos activos de hace más de 24 horas
  Dado un tablero con older_active_count mayor a cero
  Entonces ve el aviso "Hay N pedidos activos de hace más de 24 horas." con un enlace "Ver en Historial · Todas"
  Cuando lo toca
  Entonces se abre Historial con el filtro Todas seleccionado

Escenario: Una acción no bloquea a las demás tarjetas y un 409 explica y relee
  Dado un tablero con dos pedidos activos
  Cuando se inicia una acción lenta en una tarjeta
  Entonces la acción de la otra tarjeta se completa sin esperar a la primera
  Y si el servidor responde 409 INVALID_STATUS_TRANSITION o INVALID_PAYMENT_TRANSITION la tarjeta explica que la orden o el pago ya cambió y el tablero se vuelve a pedir
  Y si falla la red con tarjetas ya cargadas se conservan las tarjetas y aparece "Sin conexión · datos de hace X"
  Y al volver la conexión el aviso desaparece

Escenario: Una respuesta vieja de un sondeo no revive un estado ya cambiado
  Dado un tablero con un sondeo en curso que traerá datos viejos
  Cuando se completa una acción sobre un pedido antes de que llegue esa respuesta
  Entonces la respuesta vieja se descarta y la tarjeta conserva el estado nuevo
  Y si se cambia de local A→B→A con una respuesta vieja de A todavía en vuelo, esa respuesta se descarta y tampoco reinicia los contadores de secuencia: el siguiente refresco inmediato se aplica

Escenario: El sondeo corre cada 15 s con la pantalla enfocada; oculto según el sonido
  Dado el tablero o la cocina abiertos
  Cuando pasan 15 segundos con la pantalla enfocada y la pestaña visible
  Entonces se pide una actualización
  Y si la pestaña queda oculta con el sonido apagado o bloqueado (o en nativo la app pasa a segundo plano) no hay sondeos
  Y en web, mientras la pantalla sigue enfocada y el sonido está realmente encendido (estado "Sonido activado"), se sigue sondeando y el AudioContext sigue vivo con la pestaña oculta para avisar pedidos nuevos
  Y al volver a visible se actualiza de inmediato, sin doble beep
  Y los navegadores pueden demorar los temporizadores de una pestaña oculta hasta cerca de un minuto; no se compensa con workarounds

Escenario: Cocina es el mismo tablero en pantalla completa
  Dado un empleado con permiso orders:read
  Cuando abre /admin/cocina
  Entonces ve la misma pantalla de tablero sin barra de pestañas
  Y en cualquier plataforma desde 720 dp de ancho ve tres columnas lado a lado; si no, secciones apiladas
  Y ve número, tiempo sin "hace" ("32 min", "1 h 10 min", "Recién") en una sola línea sin envolver, modalidad y mesa, ítems, nota y el botón del siguiente estado con texto grande legible a 2 metros
  Y con tres columnas los títulos Nuevos, En preparación y Listos quedan en una sola línea y alineados, también a 800 dp
  Y no ve nombre del cliente, total, estado del pago ni Cancelar
  Y tiene botones de sonido, pantalla completa (solo web) y Salir con el mismo tamaño legible del resto de la pantalla
  Y si el usuario tiene varios locales puede cambiar de local
  Y la pantalla se mantiene encendida mientras está abierta, sin fallar si la plataforma no lo soporta, se vuelve a pedir en web cuando la pestaña vuelve a visible (el navegador libera el wake lock al ocultarla) y se libera al salir

Escenario: Aviso sonoro de pedidos nuevos
  Dado el tablero o la cocina abiertos con el sonido encendido
  Cuando llega el primer sondeo con pedidos de un local
  Entonces no suena
  Cuando llegan varios pedidos nuevos en estado generada en un mismo sondeo
  Entonces suena una sola vez un beep de dos tonos (Web Audio en web, wav corto con expo-audio en Android)
  Y una orden nueva que otra caja ya pasó a preparación o listo no suena y queda marcada como vista
  Y los pedidos creados en este dispositivo no suenan
  Y cambiar de local reinicia lo visto y la primera carga del nuevo local no suena
  Y tras una falla de red los pedidos nuevos suenan una única vez al volver
  Y en web, con la pestaña oculta y el sonido encendido, el sondeo y el AudioContext siguen activos y los pedidos nuevos suenan; al volver se refresca de inmediato sin repetir el beep
  Y con el sonido apagado o bloqueado la pestaña oculta pausa el sondeo como siempre
  Y el botón de sonido tiene estados "Sonido activado", "Sonido apagado" y "Activar sonido" cuando el navegador bloquea el audio
  Y si el AudioContext pasa de suspendido a running por su cuenta (statechange), la etiqueta se actualiza sin tocar nada y el oyente se quita al liberar
  Y la preferencia web se guarda en localStorage
  Y al encender el sonido suena una vez como confirmación
  Y al salir de la pantalla se liberan los recursos de audio

Escenario: El cliente sigue su pedido con un enlace público
  Dado un pedido creado desde el autopedido
  Cuando la respuesta pública incluye tracking_url
  Entonces la pantalla final muestra el bloque "Seguí tu pedido" con "Abrir seguimiento" y "Copiar enlace", también si el local no tiene WhatsApp
  Y las órdenes guardadas antes de esta entrega, sin tracking_url, no muestran el bloque
  Y el retorno de Mercado Pago no cambia

Escenario: La página de seguimiento muestra número, estado, pasos, modalidad y local
  Dado un cliente que abre /[tenantSlug]/[storeSlug]/pedido/[orderId]
  Cuando consulta GET /public/orders/:orderId/tracking con X-Tenant-Slug
  Entonces ve el número del pedido, el estado y el paso Recibido → En preparación → Listo → Entregado
  Y para envío el tercer paso y el estado dicen "Listo para enviar"
  Y ve la modalidad y mesa si corresponde y el nombre del local
  Y no ve nombre del cliente, total ni datos personales
  Y un pedido cancelado no muestra stepper y dice "Cancelado"
  Y si el catálogo publicado existe usa su tema; si no, tokens neutros
  Y cada cambio de estado se anuncia con cortesía (aria-live polite) para lectores de pantalla

Escenario: Seguimiento con sondeo, estados especiales y errores
  Dado un seguimiento cargado
  Cuando pasan 15 segundos con la página visible y el pedido no está entregado ni cancelado
  Entonces se vuelve a consultar el estado y se actualiza la pantalla
  Y si la pestaña queda oculta o el pedido ya está entregado o cancelado no se sondea más
  Y al volver a visible se actualiza de inmediato
  Y si el enlace no existe, es de otro comercio o pasó el plazo de 7 días, la API responde 404 ORDER_NOT_FOUND y se ve "No encontramos este pedido"
  Y después de un 404 no se vuelve a sondear
  Y si el comercio está suspendido, la API responde 503 TENANT_SUSPENDED y se ve "Estamos en mantenimiento"
  Y si falla la primera carga se ve un error con Reintentar
  Y si falla un sondeo con datos cargados se conservan los datos y aparece "Sin conexión · datos de hace X"
  Y la página funciona aunque falle el catálogo o el local esté inactivo

Escenario: La pantalla del televisor no muestra pedidos listos
  Dado el reproductor de pantalla del local reproduciendo su contenido
  Cuando un pedido pasa a listo o entregado
  Entonces el televisor sigue mostrando solo la lista de contenido configurada y no anuncia pedidos listos
```

Nota: el tablero, la cocina y el seguimiento no reemplazan al reproductor de pantalla: el televisor no muestra pedidos listos ni avisos de cocina. La API de tablero y seguimiento es de la entrega 3 y se documenta en `docs/api.md`. En web, con el sonido encendido el aviso de pedidos nuevos sigue activo con la pestaña oculta; los navegadores pueden demorar los temporizadores de una pestaña oculta hasta cerca de un minuto (se documenta, no se compensa con workarounds). En nativo el sondeo se pausa en segundo plano. "Recién" aplica debajo de un minuto; el tablero usa "hace X" y la cocina omite "hace".

## 9. Trazabilidad

Todos los RF (RF-001 a RF-037) están cubiertos por al menos una historia (HU-01 a HU-25), salvo RF-037, que fue **descartado por el usuario** por ser incompatible con el envío. Cada historia lleva su release (R1 o R2) y coincide con la columna Release de `docs/requerimientos.xlsx`. HU-26 (métricas de ventas), HU-27 a HU-30 (panel root), HU-31 (personalización del catálogo público), HU-32 (crear órdenes desde el backoffice), HU-33 (medios y estado del pago), HU-44 (licencias manuales), HU-45 (modalidades de entrega, envío y horarios del local) y HU-46 (tablero de pedidos, cocina y seguimiento) todavía no tienen RF asignado y se registran como solicitudes de cambio. Los casos de prueba se vinculan en la matriz de trazabilidad de `docs/testing.md`.
