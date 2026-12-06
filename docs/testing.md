# Testing

Testware del proyecto Mostrador: plan de pruebas, casos de prueba, matriz de trazabilidad, gestión de defectos y checklists. Los identificadores RF-xxx, RNF-xxx y HU-xx coinciden con `docs/requerimientos.xlsx`, `docs/funcional.md` y `docs/no-funcional.md`. Las métricas de calidad están en `docs/indicadores.md` y la planificación en `docs/planificacion.md`.

Flujo del testware: storyboard → historia de usuario → criterios de aceptación en Gherkin (Dado / Cuando / Entonces) → casos de prueba (camino feliz, negativos, de estrés y límites) → ejecución → defectos → trazabilidad.

## Plan de pruebas

### Objetivo y alcance

**Objetivo.** Verificar que cada RF y RNF cumple su criterio de aceptación y su meta medible, y validar con un comercio real que el flujo "pantalla con QR, pedido y WhatsApp" resuelve la necesidad.

**Dentro del alcance:** backend (NestJS), backoffice (Expo, Android y web), reproductor de pantalla, web de autopedido, generación del enlace `wa.me`, aislamiento entre tenants y los RNF de `docs/no-funcional.md`.

**Fuera del alcance:** el comportamiento interno de WhatsApp (que el mensaje llegue o se envíe), pagos (no existen en el MVP) y la calidad de reconocimiento del modelo de visión más allá de una muestra manual; en CI el modelo se reemplaza por un simulado.

### Niveles de prueba

| Nivel | Qué se prueba | Herramienta | Cuándo se ejecuta |
| --- | --- | --- | --- |
| Unitario | Casos de uso, guards, validadores y cálculos del backend | Jest (`backend/test`) | En cada commit y PR |
| Integración / API | Endpoints con base de datos de prueba, contratos de la API | supertest en CI; colecciones de Postman para contrato y pruebas exploratorias | En cada PR |
| E2E web | Autopedido y reproductor de pantalla (incluye modo sin red) | Playwright (Chromium, WebKit, Edge) | En cada PR y antes de cada entrega |
| Móvil | Flujos del backoffice en Android | Maestro sobre emulador Android 10+ | Antes de cada entrega |
| Performance | API bajo carga nominal (50 usuarios); carga del autopedido | k6; Lighthouse | Semanal en staging y antes de cada entrega |
| Estrés | Cada requerimiento bajo concurrencia, volumen, duración o ráfagas (por ejemplo 200 clientes en el catálogo, 100 pantallas consultando cada 30 s, 20 videos de 50 MB seguidos, 10 importaciones en paralelo contra la API de visión) | k6 (JMeter como alternativa); Playwright para ciclos prolongados; scripts de CI | Antes de cada entrega y semanal los de la API; en staging, nunca en producción (en R1, en local a escala reducida; ver "Releases y criterio de salida de R1") |
| Seguridad | Aislamiento entre tenants, autenticación, secretos, HTTPS | Jest e2e (batería de autorización), gitleaks, SSL Labs | En cada PR (autorización y secretos) y antes de la entrega |
| Usabilidad / UAT | Comprensión del flujo y utilidad real | Prueba con un comercio piloto; cuestionario SUS | Una vez, con el MVP completo |
| Regresión | Toda la suite automatizada | Pipeline de CI | En cada PR; completa antes de cada entrega |

Los casos automatizados se escriben cuando se implementa cada RF (no por adelantado), de acuerdo con el avance del cronograma de `docs/planificacion.md`.

**Regla de cobertura mínima.** Cada requerimiento tiene como mínimo 3 casos: feliz, negativo y de estrés. Un requerimiento sin alguno de los tres tipos es un hueco de cobertura y no se da por probado. En los RNF que no son funcionales por naturaleza (por ejemplo, mantenibilidad o cobertura) el caso feliz verifica que la meta se cumple, el negativo verifica que un incumplimiento se detecta y el de estrés ejercita el atributo bajo carga o en un extremo. La RTM lista los casos de cada tipo por requerimiento.

### Entornos y datos de prueba

| Entorno | Uso | Datos |
| --- | --- | --- |
| Local | Desarrollo y pruebas unitarias, de integración y E2E | PostgreSQL local; web en `localhost:8081` con ruteo por ruta (por ejemplo `localhost:8081/local1/palermo`) |
| CI | Suite automatizada en cada PR | Base efímera creada y poblada en cada ejecución; modelo de visión simulado |
| Staging | Performance, estrés, compatibilidad, UAT y ensayo de restauración | Réplica de producción con un solo dominio `mostrador.io` (front con fallback SPA) y el API en su propio origen (a definir en el paquete Despliegue) |
| Producción | Solo pruebas de humo tras cada despliegue | Sin datos de prueba masivos |

Los datos se cargan con un script SQL idempotente de semilla (sin migraciones), que se puede ejecutar varias veces sin duplicar datos.

| Tenant | Locales | Usuarios de prueba | Catálogo |
| --- | --- | --- | --- |
| `local1` | `palermo` (activo), `belgrano` (activo, sin productos) | `dueno@local1.test` (Dueño), `empleado@local1.test` (Empleado, local palermo) | Bebidas: "Agua 500 ml" 1500,00, "Gaseosa 500 ml" 1800,00; Comidas: "Hamburguesa" 5500,00. Pantalla "Entrada" con 3 contenidos |
| `local2` | `centro` (activo) | `dueno@local2.test` (Dueño) | Un producto propio, para probar el aislamiento |
| Plataforma | | `root@mostrador.test` (Root) | |

Las contraseñas de prueba están definidas solo en el script de semilla y no se repiten en la documentación.

### Releases y criterio de salida de R1

Cada requerimiento lleva su release en `docs/requerimientos.xlsx` y en la columna Release de la RTM: **R1** (38 requerimientos: 30 RF y 8 RNF) se entrega en la demo del **02/11/2026** y **R2** (15 requerimientos) es la hoja de ruta posterior (ver `docs/planificacion.md`).

**Criterio de salida de R1 (demo del 02/11/2026).** Los casos de prueba **feliz, negativa y de estrés** de cada requerimiento R1 son el criterio de salida: todos deben estar ejecutados y aprobados para dar por entregada la demo. Los casos de los requerimientos R2 no bloquean la demo; se ejecutan al terminar cada requerimiento en R2. Si un requerimiento R1 se recorta por capacidad (orden de recorte en `docs/planificacion.md`), pasa a R2 y sus casos salen del criterio de salida en el mismo cambio. RF-012, RNF-001 y RNF-009 están en R1 por decisión del usuario y no figuran en ese orden de recorte.

**Límites de tamaño (RNF-005).** RNF-005 sigue en R2. En R1 los límites (imagen hasta 5 MB, video hasta 50 MB y 60 s) se validan como validación simple del contrato de API dentro de RF-012 y RF-018: los casos TC-033, TC-034, TC-054, TC-055 y TC-056, compartidos con esos RF, se ejecutan en R1. Los casos formales de RNF-005 (TC-114, TC-191 y TC-192, estrés incluido) son R2.

**Estrés de R1 a escala reducida.** En R1 los casos de estrés se corren **en local** (una sola máquina, `localhost:8081/local1`, base de datos de desarrollo con la semilla de la demo), no en staging: no existe un entorno de staging antes del 02/11. Por eso se reducen la concurrencia, la duración y el volumen. Se mantienen sin cambios las condiciones de aprobación (p95 < 500 ms, errores < 1%, 0 fugas entre tenants, sin duplicados ni pérdidas), pero medidas en la máquina local: es una prueba de humo de carga, no una validación de capacidad. **Las metas originales de cada caso (200 VUs, 5 min, 10 000 registros, 24 h, etc.) se conservan en la tabla de casos y son las que se exigen en R2**, en staging.

| Caso | Requerimiento | Escala original (tabla de casos, meta de R2) | Escala reducida de R1 (local) |
| --- | --- | --- | --- |
| TC-129 | RF-001 | k6: 20 VUs, 200 altas en 2 min; 10 altas simultáneas con el slug "carrera1" | 5 VUs, 50 altas en 1 min; 5 altas simultáneas con el slug "carrera1" (un 201 y cuatro 409) |
| TC-130 | RF-002 | k6: 200 VUs durante 5 min, `X-Tenant-Slug` rotando entre 50 tenants | 20 VUs durante 1 min, `X-Tenant-Slug` rotando entre 5 tenants |
| TC-131 | RF-003 | k6: 50 VUs durante 5 min listando y editando locales | Local único (R1): 10 VUs durante 1 min editando el mismo local. La prueba de 500 locales se hace en R2, cuando existan varios locales por tenant |
| TC-132 | RF-004 | 20 POST /stores en paralelo con el slug "carrera"; 200 VUs resolviendo 100 slugs de local durante 5 min | 5 POST /stores en paralelo con el mismo slug; 20 VUs resolviendo 20 slugs durante 1 min |
| TC-133 | RF-005 | k6: 50 VUs con login válido durante 5 min más 1000 intentos con contraseña incorrecta desde una misma IP | 10 VUs con login válido durante 1 min y 100 intentos con contraseña incorrecta |
| TC-135 | RF-006 | k6: 500 VUs durante 2 min con tokens inválidos o ausentes en rutas privadas, más 50 VUs en rutas públicas | 50 VUs durante 1 min con tokens inválidos o ausentes, más 5 VUs en rutas públicas |
| TC-137 | RF-007 | k6: 100 VUs durante 5 min alternando tokens de Dueño y Empleado sobre rutas de edición y de lectura | 20 VUs durante 1 min alternando tokens de Dueño y Empleado |
| TC-139 | RF-009 | k6: 50 VUs con login y lectura de órdenes durante 5 min; Maestro: 30 ciclos seguidos de login y logout | 10 VUs durante 1 min; 10 ciclos seguidos de login y logout |
| TC-140 | RF-010 | k6: 50 VUs listan categorías durante 5 min; 2 usuarios reordenan a la vez 50 veces | 20 categorías; 10 VUs durante 1 min; 2 usuarios reordenan 10 veces |
| TC-141 | RF-011 | k6: 10 VUs crean 1000 productos con nombres únicos en 5 min | 5 VUs crean 100 productos en 1 min |
| TC-142 | RF-012 | k6: 10 VUs suben 100 imágenes JPG de 5 242 880 bytes | 3 VUs suben 20 imágenes JPG de 5 242 880 bytes seguidas, en local (misma condición: 100% aceptadas y ancho menor o igual a 1280 px; p95 < 3 s) |
| TC-143 | RF-013 | k6: 200 VUs leen el catálogo durante 5 min mientras otro proceso alterna la disponibilidad de 100 productos cada 5 s | 20 VUs durante 1 min; 20 productos alternando disponibilidad cada 5 s |
| TC-144 | RF-014 | k6: 200 VUs concurrentes durante 5 min en GET catálogo público | 20 VUs durante 1 min sobre un catálogo de 50 productos |
| TC-148 | RF-018 | 20 videos MP4 de 50 MB y 60 s, subidos uno tras otro; luego 5 en paralelo | 3 videos de 10 MB seguidos y luego 2 en paralelo (los 50 MB quedan como meta de R2) |
| TC-150 | RF-019 | 50 reordenamientos consecutivos y 20 VUs consultando la lista durante 5 min | Lista de 20 contenidos; 10 reordenamientos seguidos y 5 VUs durante 1 min |
| TC-151 | RF-020 | Generar 10 000 tokens; 50 regeneraciones simultáneas de pantallas distintas | 1000 tokens sin colisión (la regeneración del token es R2 y se prueba allí) |
| TC-152 | RF-021 | k6: 100 VUs abren /{tenant}/screen/<token> y descargan el contenido inicial al mismo tiempo (arranque tras un corte de luz) | 10 pantallas abren el reproductor a la vez, 1 min |
| TC-154 | RF-022 | 2 h de bucle con cambios de contenido cada 30 s | 15 min de bucle con cambios de contenido cada 30 s |
| TC-155 | RF-023 | k6: 100 VUs consultando con If-None-Match cada 30 s durante 30 min; un cambio de contenido a los 10 min | 10 VUs consultando cada 30 s durante 5 min; un cambio de contenido en el minuto 2 |
| TC-158 | RF-024 | 50 ciclos de 10 s sin red y 10 s con red durante 20 min | 10 ciclos de 10 s sin red y 10 s con red (3,5 min) |
| TC-159 | RF-025 | k6: 200 VUs abren la URL del QR durante 5 min | 20 VUs durante 1 min |
| TC-161 | RF-026 | k6: 200 VUs navegan categorías durante 5 min | 20 VUs durante 1 min; 5 categorías y 50 productos |
| TC-163 | RF-027 | k6: 200 VUs durante 5 min agregan productos, cambian cantidades (1 a 50) y quitan | 20 VUs durante 1 min (cantidades de 1 a 50) |
| TC-165 | RF-028 | k6: 50 VUs envían 1000 pedidos con notas de 200 caracteres con tildes, emojis y comillas | 5 VUs envían 100 pedidos con notas de 200 caracteres especiales |
| TC-167 | RF-029 | k6: 50 VUs confirman pedidos al mismo tiempo durante 5 min | 10 VUs durante 1 min |
| TC-169 | RF-030 | k6: 100 VUs durante 5 min, con 20% de los pedidos con precios manipulados | 20 VUs durante 1 min, con 20% de pedidos con precios manipulados |
| TC-171 | RF-031 | k6: 30 VUs durante 5 min con filtros por estado y fecha, paginado | 1000 órdenes; 5 VUs durante 1 min con filtros y paginado |
| TC-172 | RF-032 | 10 empleados cambian la misma orden a la vez (en preparación, lista, cancelada); se repite en 100 órdenes | 5 empleados cambian la misma orden a la vez; se repite en 20 órdenes |
| TC-173 | RF-033 | 20 cambios del número del local en 2 min con 50 VUs creando pedidos | 5 cambios del número en 1 min con 10 VUs creando pedidos |
| TC-179 | RF-034 | 10 000 pedidos con 1 a 100 ítems y notas de hasta 200 caracteres | 1000 pedidos aleatorios de 1 a 100 ítems (se mantiene el rango de ítems) |
| TC-182 | RNF-001 | k6: 50 VUs crean 1000 pedidos aleatorios de 1 a 100 ítems | 10 VUs crean 200 pedidos aleatorios de 1 a 100 ítems, en local (mismas condiciones: 100% de coincidencia, 0 diferencias de total, partes de 1500 caracteres o menos) |
| TC-190 | RNF-004 | k6: 100 VUs durante 45 min; un cambio de contenido cada 2 min (20 cambios) | 10 pantallas durante 10 min; un cambio de contenido cada 2 min (5 cambios) |
| TC-198 | RNF-007 | viewport de 360 px; zoom de texto 200% | Catálogo de 50 productos, viewport de 360 px, zoom de texto 200% (el zoom no es de carga, no se reduce) |
| TC-204 | RNF-009 | 3 celulares, 60 intentos a 1,5 m durante la reproducción; ensayo adicional a 3 m | Televisor de la demo (la resolución que haya disponible); 3 celulares, 20 intentos a 1,5 m durante la reproducción, al menos 19 de 20; el ensayo a 3 m se documenta igual |
| TC-206 | RNF-010 | 24 h sin red; 50 cambios de contenido en el servidor durante ese tiempo | 30 min sin red con 5 cambios de contenido en el servidor (las 24 h quedan como meta de R2) |
| TC-211 | RNF-012 | k6: 100 VUs durante 5 min; 50% de las solicitudes con IDs de otro tenant | 20 VUs durante 1 min; 50% de las solicitudes con IDs de otro tenant (misma proporción) |
| TC-216 | RNF-014 | k6: 50 registros y logins por segundo durante 2 min | 10 registros y logins por segundo durante 1 min |
| TC-219 | RNF-015 | 10 tipos de secretos falsos repartidos en 50 commits | 10 secretos falsos en 10 commits (misma detección esperada: 10 de 10) |

Total: 38 casos de estrés de R1 con escala reducida. Los casos de estrés de los requerimientos R2 mantienen su escala original.

### Criterios de entrada y salida

| Criterio | Entrada (empezar a probar un RF) | Salida (cerrar la fase de pruebas) |
| --- | --- | --- |
| Requisito | Tiene historia de usuario y criterios Gherkin aprobados | RTM con el 100% de los RF y RNF vinculados a casos ejecutados, y cada uno con al menos un caso feliz, uno negativo y uno de estrés aprobados. Para R1 (demo del 02/11/2026) basta con los requerimientos R1; los de R2 se cierran al terminar R2 |
| Código | Compila, pasan lint y pruebas unitarias | Cobertura de líneas en casos de uso ≥ 70% (RNF-016) |
| Casos | Revisados con la checklist de revisión por pares | 100% de los casos de prioridad Alta aprobados; al menos 95% del total |
| Defectos | Entorno y semilla disponibles | 0 defectos abiertos de severidad Crítica o Alta; los de severidad Media tienen plan |
| RNF | | Cada RNF alcanza su meta medible (`docs/no-funcional.md`) |
| Validación | | UAT con el comercio piloto realizada y sin observaciones bloqueantes |

### Roles

| Rol | Responsabilidad |
| --- | --- |
| Líder de pruebas | Mantiene este plan y la RTM; reporta métricas (cobertura, DDP, NOEL) |
| Desarrollador | Escribe las pruebas unitarias y de integración de su RF, corrige defectos y completa la causa raíz |
| Analista de pruebas | Diseña y revisa casos, ejecuta pruebas exploratorias y registra defectos |
| Dueño de producto / comercio piloto | Aprueba criterios de aceptación y ejecuta la UAT |

En un equipo chico una persona puede cumplir varios roles, salvo que quien revisa un caso no debería ser quien lo escribió.

### Riesgos de las pruebas

| Riesgo | Probabilidad | Impacto | Mitigación |
| --- | --- | --- | --- |
| El modelo de visión no es determinista | Alta | Medio | Simulado en CI; muestra manual de fotos reales para estimar precisión |
| `wa.me` no confirma el envío del mensaje | Cierta | Medio | Se documenta como limitación; se prueba que la orden queda registrada antes de abrir WhatsApp |
| Fuga de datos entre tenants | Baja | Crítico | Batería de autorización en CI sobre todos los endpoints (RNF-012) |
| QR no legible en televisores reales | Media | Alto | Prueba con televisor y tres celulares (RNF-009) |
| Safari y Android reales no disponibles en CI | Media | Medio | Matriz manual antes de cada entrega (RNF-006) |
| Pruebas E2E inestables (flaky) | Media | Medio | Esperas por condición y no por tiempo; trazas de Playwright; reintento limitado a 1 |
| Retraso en el camino crítico acorta el tiempo de pruebas | Media | Alto | Pruebas automatizadas en paralelo con el desarrollo (ver `docs/planificacion.md`) |
| Las pruebas de estrés consumen cuota o costo del proveedor de visión y saturan staging | Media | Medio | Repeticiones acotadas (10 solicitudes en paralelo, 5 veces), proveedor simulado salvo en la corrida semanal con tope de costo; ventana de ejecución fuera del horario de otras pruebas |
| Las cifras de carga de staging no representan producción | Media | Medio | Los umbrales se toman de los RNF; las cantidades de VUs se recalibran con el uso real del comercio piloto |

### Verificación y validación

- **Verificación** ("¿construimos el producto correctamente?"): los casos de este documento comprueban que el sistema cumple la especificación (RF y RNF).
- **Validación** ("¿construimos el producto correcto?"): la UAT con un comercio piloto comprueba que resuelve la necesidad real. La UAT no reemplaza las mediciones de los RNF.

## Casos de prueba

Se definieron **333 casos**: cada escenario Gherkin de `docs/funcional.md` tiene su caso (en el mismo orden dentro de cada historia), más casos de reglas de negocio, casos para los RNF y, desde la revisión de cobertura, los casos que completan el mínimo de tres por requerimiento (feliz, negativa y estrés). Los casos TC-129 en adelante se agregaron sin renumerar los anteriores. TC-228 a TC-237 cubren RF-037 (pedido solo dentro del local, GPS). TC-245 a TC-251 cubren las métricas de ventas (HU-26), que todavía no tienen RF asignado. TC-252 a TC-263 cubren la personalización del catálogo público (HU-31), también sin RF; TC-260 a TC-267 cubren su ampliación (paletas, fuentes, grilla, formas, encabezado y título, más la primera pintura neutra, las columnas de la grilla, la carga diferida de fuentes y la normalización del título). TC-268 a TC-275 cubren la creación de órdenes desde el backoffice (HU-32), también sin RF. TC-276 a TC-292 cubren la base de pagos (HU-33): medios activos, elección en el autopedido, cobro en efectivo, cancelación con reembolso pendiente, reembolso manual y métricas de pago. TC-293 a TC-305 cubren la conexión con Mercado Pago (entrega 2 de HU-33): carga de credenciales propias, validación contra Mercado Pago, cifrado, estado de la conexión, recarga sin perder el secreto y selector del autopedido. TC-306 a TC-310 cubren las etiquetas y alérgenos del catálogo avanzado F1 (HU-34), sin RF. TC-311 a TC-321 cubren la disponibilidad por días y horarios del catálogo avanzado F2 (HU-35), también sin RF. TC-322 a TC-333 cubren los precios con fechas y horario del catálogo avanzado F3 (HU-36), también sin RF.

Convenciones: los pasos se numeran; "Automatizado" indica herramienta; "No (manual)" se usa cuando se necesita hardware real o juicio humano. Los datos de la semilla están en la sección Plan de pruebas. Los casos de tipo Límite prueban el valor exacto y el siguiente fuera del límite.

**Tipos de caso (leyenda de la columna Tipo).**

| Tipo | Qué verifica |
| --- | --- |
| Funcional feliz | El camino principal cumple la regla. En un RNF verifica que la meta medible se cumple |
| Negativa | Un dato, estado o acción inválida se rechaza o se maneja bien. En un RNF verifica que el incumplimiento se detecta (por ejemplo, el pipeline falla con cobertura menor a 70%) |
| Estrés | El requerimiento bajo carga o en un extremo: concurrencia, volumen, duración o ráfagas, con cifras y umbral (k6; JMeter como alternativa). Se ejecuta en staging (en R1, en local a escala reducida; ver "Releases y criterio de salida de R1") |
| Límite | El valor exacto del límite y el siguiente fuera de él |
| Seguridad | Autorización, aislamiento entre tenants, inyección y secretos |
| Performance | Medición de la meta de desempeño en condiciones normales (Lighthouse, k6 con carga nominal) |
| UI | Interfaz, compatibilidad, accesibilidad y legibilidad en dispositivos reales |

Los casos de estrés usan, salvo que se indique "meta propuesta", las metas de `docs/no-funcional.md`: p95 < 500 ms y errores < 1% (RNF-003). Las cantidades de usuarios virtuales (VUs), duraciones y volúmenes de cada caso son el escenario de prueba y se ajustan en la primera corrida en staging.

**Scripts k6 de RNF-003 (R2).** Están en `perf/k6/` y se corren con `k6 run -e BASE_URL=... perf/k6/<script>.js` (detalle en `perf/README.md`): TC-112 en `catalog-orders.js`; la carga de 200 VUs en catálogo con 100 pantallas consultando cada 30 s en `stress.js`; TC-188 en `stress.js` con `-e SCENARIO=breakpoint`; TC-180 en `tenant-suspend.js` (requiere credenciales de Root por variables de entorno). Los umbrales (p95 < 500 ms, errores < 1%) hacen fallar k6 si no se cumplen. El estado de estos casos sigue **pendiente de ejecución**: no hay staging ni base local en el entorno de desarrollo, así que ninguna meta está medida. La palanca de código es la compresión gzip de las respuestas (`backend/src/http/setup-compression.ts`, probada en `backend/test/http/compression.spec.ts`: gzip, el 304 del player con su ETag y un evento de log por petición).

**Lighthouse de RNF-002 (R2).** TC-111, TC-184 y TC-185 usan `perf/lighthouse/lighthouserc.json` (móvil, 4G simulada, 5 corridas; aserciones: performance ≥ 0,8, LCP ≤ 2,5 s, TTI ≤ 3 s, imágenes ≤ 600 KB, peso total ≤ 2 MB). Se corre con `npx @lhci/cli autorun --config=perf/lighthouse/lighthouserc.json` (detalle en `perf/README.md`); para TC-185 se lanza `perf/k6/stress.js` en paralelo. Palancas ya implementadas: `ETag` y `Cache-Control` del catálogo público (prueba automatizada `backend/test/products/public-catalog-cache.spec.ts`) e imágenes de producto redimensionadas a 1280 px al subirlas. Estado: pendiente de ejecución, no hay staging ni la web publicada; TC-183 es manual.

| ID | HU | RF/RNF | Título | Precondiciones | Datos | Pasos | Resultado esperado | Tipo | Prioridad | Automatizado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC-001 | HU-01 | RF-001, RF-035 | Alta de tenant válido | Sesión Root | slug "local3" | 1. POST /tenants con el slug<br>2. Abrir mostrador.io/local3 | 201; tenant activo; la ruta resuelve el tenant | Funcional feliz | Alta | Sí (supertest) |
| TC-002 | HU-01 | RF-001 | Slug reservado | Sesión Root | slugs "admin", "www", "api", "app", "screen", "assets", "inspector", "manifest", "public", "expo-dev-plugins" | 1. POST /tenants con cada slug | 400 por cada uno, con mensaje "slug reservado"; no se crea el tenant | Negativa | Alta | Sí (Jest) |
| TC-003 | HU-01 | RF-001 | Slug duplicado | Sesión Root; existe local1 | slug "local1" | 1. POST /tenants con slug existente | 409 con mensaje "el slug ya existe" | Negativa | Alta | Sí (supertest) |
| TC-004 | HU-01 | RF-001 | Formato y longitud del slug | Sesión Root | "ab" (2), "abc" (3), 30 y 31 caracteres, "Local1", "local_1" | 1. Crear un tenant con cada valor | Aceptados: 3 y 30 caracteres en minúsculas; rechazados: 2, 31, mayúsculas y guion bajo | Límite | Media | Sí (Jest) |
| TC-005 | HU-01 | RF-035 | Suspender tenant bloquea login y pedidos | Sesión Root; tenant local2 activo | tenant local2 | 1. Suspender local2<br>2. Intentar login de dueno@local2.test<br>3. Abrir autopedido de local2 | Login rechazado; el autopedido muestra mantenimiento y no permite confirmar | Negativa | Alta | Sí (Playwright) |
| TC-006 | HU-01 | RF-035 | Reactivar tenant | Sesión Root; local2 suspendido | tenant local2 | 1. Reactivar local2<br>2. Login de dueno@local2.test | Login correcto y autopedido operativo | Funcional feliz | Media | Sí (supertest) |
| TC-007 | HU-01 | RF-035, RNF-012 | Solo Root administra tenants | Sesión del dueño de local1 | token de dueno@local1.test | 1. POST /tenants<br>2. PATCH suspender local2 | 403 en ambos casos | Seguridad | Alta | Sí (supertest) |
| TC-008 | HU-02 | RF-002 | Ruta existente | Seed cargado | `X-Tenant-Slug: local1` | 1. GET /api/stores con ese encabezado | 200 con los locales de local1 solamente | Funcional feliz | Alta | Sí (supertest) |
| TC-009 | HU-02 | RF-002 | Tenant inexistente | Seed cargado | `X-Tenant-Slug: inexistente` | 1. GET /api/stores con ese encabezado | 404 con mensaje claro; sin datos de otro tenant | Negativa | Alta | Sí (supertest) |
| TC-010 | HU-02 | RF-002 | Slug reservado no es tenant | Seed cargado | `X-Tenant-Slug`: www, api, app, admin, screen, assets, inspector, manifest, public, expo-dev-plugins | 1. GET con cada encabezado | 404 en cada caso; no se resuelve como tenant | Negativa | Media | Sí (Jest) |
| TC-011 | HU-03 | RF-003, RF-004 | Crear local con slug | Sesión del dueño de local1 | nombre "Belgrano", slug "belgrano" | 1. POST /stores<br>2. Abrir mostrador.io/local1/belgrano | 201; el local queda accesible en la URL | Funcional feliz | Alta | Sí (supertest) |
| TC-012 | HU-03 | RF-004 | Slug de local duplicado en el tenant | Existe local palermo en local1 | slug "palermo" | 1. POST /stores con slug repetido | 409; no se crea el local | Negativa | Alta | Sí (supertest) |
| TC-013 | HU-03 | RF-004 | Mismo slug en otro tenant | Existe palermo en local1 | slug "palermo" en local2 | 1. Crear local con ese slug en local2 | Permitido: el slug es único dentro del tenant | Funcional feliz | Media | Sí (supertest) |
| TC-014 | HU-03 | RF-003 | Local desactivado no acepta pedidos | Local palermo desactivado | URL mostrador.io/local1/palermo | 1. Abrir la URL como cliente<br>2. Intentar confirmar un pedido | Mensaje "local no disponible"; el pedido no se registra | Negativa | Alta | Sí (Playwright) |
| TC-015 | HU-03 | RF-003 | Editar y desactivar local desde el backoffice | Sesión del dueño en Android | local palermo | 1. Abrir Locales<br>2. Editar el nombre<br>3. Desactivar el local | Cambios persistidos y visibles; local marcado inactivo | Funcional feliz | Media | Sí (Maestro) |
| TC-016 | HU-04 | RF-005 | Login con credenciales válidas | Usuario dueno@local1.test | correo y contraseña del seed | 1. POST /auth/login | 200 con JWT válido y expiración configurada | Funcional feliz | Alta | Sí (supertest) |
| TC-017 | HU-04 | RF-005, RNF-014 | Credenciales inválidas con error uniforme | Usuario dueno@local1.test | contraseña incorrecta; correo inexistente | 1. POST /auth/login con cada combinación | 401 con el mismo mensaje genérico en ambos casos; sin token | Negativa | Alta | Sí (supertest) |
| TC-018 | HU-04 | RF-005, RF-009 | Token vencido | Token expirado emitido para el seed | JWT con exp en el pasado | 1. Llamar a un endpoint protegido<br>2. Abrir una pantalla del backoffice | API responde 401 sin detalle interno; el backoffice redirige al login | Negativa | Alta | Sí (Jest, Maestro) |
| TC-019 | HU-04 | RF-006 | Rutas públicas sin sesión | Sin token | rutas autopedido, catálogo público y /{tenant}/screen/:token | 1. GET a cada ruta pública sin Authorization<br>2. GET a una ruta privada sin Authorization | Públicas responden 200; privadas responden 401 | Funcional feliz | Alta | Sí (supertest) |
| TC-020 | HU-04 | RF-006 | Ruta protegida sin token o con token alterado | Sin token / token modificado | header ausente; esquema no Bearer; firma alterada | 1. GET a un endpoint protegido en cada caso | 401 sin detalle interno en el cuerpo | Seguridad | Alta | Sí (Jest) |
| TC-021 | HU-04 | RF-009 | Login y cierre de sesión en el backoffice | App Android y web | dueno@local1.test | 1. Iniciar sesión<br>2. Cerrar sesión<br>3. Reabrir la app | Sesión iniciada; al cerrar se borra el token y se pide login | Funcional feliz | Media | Sí (Maestro) |
| TC-022 | HU-05 | RF-008 | Alta de empleado con local asignado | Sesión del dueño de local1 | empleado, rol Empleado, local palermo | 1. Crear empleado<br>2. Login como empleado<br>3. Listar órdenes | El empleado ve las órdenes de palermo | Funcional feliz | Alta | Sí (supertest) |
| TC-023 | HU-05 | RF-007 | Empleado no puede editar el catálogo | Sesión de empleado@local1.test | token de Empleado | 1. POST /categories<br>2. PATCH /products/:id | 403 en ambos | Negativa | Alta | Sí (supertest) |
| TC-024 | HU-05 | RF-008 | Empleado solo ve órdenes de sus locales | Empleado asignado a palermo; hay órdenes en belgrano | ID de orden de belgrano | 1. GET /orders<br>2. GET /orders/:id de belgrano | Lista sin órdenes de belgrano; el detalle responde 403 o 404 | Negativa | Alta | Sí (supertest) |
| TC-025 | HU-05 | RF-007 | Permiso revocado rige sin re-login | Empleado con permiso; token vigente | rol con permiso quitado en la base | 1. Quitar el permiso en la base<br>2. Repetir la llamada con el mismo token | 403 en la siguiente solicitud | Seguridad | Media | Sí (Jest) |
| TC-026 | HU-06 | RF-010 | Crear categoría | Sesión del dueño de local1 | nombre "Bebidas" | 1. POST /categories | 201; aparece en el listado | Funcional feliz | Alta | Sí (supertest) |
| TC-027 | HU-06 | RF-010 | Eliminar categoría con productos | Bebidas con "Agua 500 ml" | categoría Bebidas | 1. DELETE /categories/:id | 409 indicando que tiene productos; la categoría persiste | Negativa | Alta | Sí (supertest) |
| TC-028 | HU-06 | RF-010 | Nombre de categoría repetido | Existe Bebidas en palermo | nombre "Bebidas" | 1. POST /categories con el mismo nombre en el mismo local | 409; no se crea | Negativa | Media | Sí (supertest) |
| TC-029 | HU-06 | RF-010 | Ordenar categorías | Dos categorías creadas | nuevo orden | 1. Cambiar el orden<br>2. Recargar el listado | El orden persiste | Funcional feliz | Baja | Sí (supertest) |
| TC-030 | HU-07 | RF-011, RF-012 | Producto válido con imagen | Existe Bebidas | "Agua 500 ml", 1500,00, JPG de 1 MB | 1. POST /products con imagen | 201; producto con imagen visible | Funcional feliz | Alta | Sí (supertest) |
| TC-031 | HU-07 | RF-011 | Precio inválido | Existe Bebidas | precio 0, -1, vacío, 10,999 | 1. Crear producto con cada precio | Rechazado: precio mayor que 0 con dos decimales | Negativa | Alta | Sí (Jest) |
| TC-032 | HU-07 | RF-011 | Límites de precio y nombre | Existe Bebidas | precio 0,01; nombre de 80 y 81 caracteres | 1. Crear producto con cada valor | Aceptados: 0,01 y 80 caracteres; rechazado: 81 | Límite | Media | Sí (Jest) |
| TC-033 | HU-07 | RF-012, RNF-005 | Imagen de 6 MB | Formulario de producto | JPG de 6 MB | 1. Subir la imagen | 413 indicando el límite de 5 MB | Negativa | Alta | Sí (supertest) |
| TC-034 | HU-07 | RF-012, RNF-005 | Imagen de exactamente 5 MB | Formulario de producto | JPG de 5 242 880 bytes y de 5 242 881 bytes | 1. Subir cada imagen | 5 242 880 bytes aceptada; 5 242 881 rechazada con 413 | Límite | Alta | Sí (supertest) |
| TC-035 | HU-07 | RF-012 | Formato de imagen no permitido | Formulario de producto | GIF y .exe renombrado a .jpg | 1. Subir cada archivo | Rechazados (solo JPG, PNG y WebP; se valida el contenido real) | Negativa | Media | Sí (supertest) |
| TC-036 | HU-07 | RF-012 | Redimensionado a 1280 px | Formulario de producto | PNG de 4000 px de ancho | 1. Subir la imagen<br>2. Descargar el archivo guardado | Ancho guardado menor o igual a 1280 px | Funcional feliz | Media | Sí (Jest) |
| TC-037 | HU-07 | RF-012 | Imagen desde la cámara del celular | Backoffice en Android físico | foto tomada en el momento | 1. Editar producto<br>2. Elegir cámara<br>3. Guardar | La foto se asocia y se muestra | Funcional feliz | Media | No (manual) |
| TC-038 | HU-08 | RF-013 | Desactivar producto lo oculta | Producto disponible | Agua 500 ml | 1. Marcar no disponible<br>2. GET catálogo público | El producto no aparece en el catálogo público | Funcional feliz | Alta | Sí (supertest) |
| TC-039 | HU-08 | RF-013, RF-029 | Producto desactivado con carrito abierto | Cliente con Agua en el carrito | carrito con Agua 500 ml | 1. Desactivar el producto<br>2. El cliente confirma | Se informa que no está disponible; la orden no se guarda | Negativa | Alta | Sí (Playwright) |
| TC-040 | HU-09 | RF-014 | Catálogo con productos | Local con productos disponibles | local palermo | 1. GET catálogo público | Categorías y productos disponibles con precio | Funcional feliz | Alta | Sí (supertest) |
| TC-041 | HU-09 | RF-014 | Catálogo vacío | Local sin productos disponibles | local belgrano | 1. Abrir el catálogo | Mensaje "aún no hay productos" | Negativa | Media | Sí (Playwright) |
| TC-042 | HU-09 | RF-014, RNF-012 | Producto de otro tenant no aparece | Productos en local1 y local2 | ID de producto de local2 | 1. Pedirlo desde el tenant local1 | 404; no aparece en ningún listado de local1 | Seguridad | Alta | Sí (supertest) |
| TC-043 | HU-10 | RF-015, RF-016 | Foto legible devuelve productos | Dueño con sesión; LLM simulado en CI | foto de menú con 10 productos | 1. Subir la foto<br>2. Esperar el resultado | Lista con nombre, precio y categoría de los productos detectados | Funcional feliz | Alta | Sí (Jest, LLM simulado); precisión manual |
| TC-044 | HU-10 | RF-016 | Foto sin productos | Dueño con sesión | foto de un paisaje | 1. Enviar la foto | Informa que no detectó productos; no guarda nada | Negativa | Alta | Sí (Jest) |
| TC-045 | HU-10 | RF-016 | Respuesta inválida del modelo | LLM simulado devuelve JSON roto | respuesta no interpretable | 1. Enviar la foto | Error controlado y botón de reintento; sin productos guardados | Negativa | Alta | Sí (Jest) |
| TC-046 | HU-10 | RF-016 | Proveedor del modelo no disponible | LLM simulado con timeout | timeout o error 5xx | 1. Enviar la foto | Error claro, sin quedar colgado; permite reintentar | Negativa | Media | Sí (Jest) |
| TC-047 | HU-10 | RF-015 | Foto de 9 MB | Dueño con sesión | imagen de 9 MB | 1. Enviar la foto | Rechazada indicando el límite de 8 MB | Negativa | Media | Sí (supertest) |
| TC-048 | HU-10 | RF-015 | Foto de exactamente 8 MB | Dueño con sesión | imagen de 8 388 608 bytes | 1. Enviar la foto | Aceptada | Límite | Media | Sí (supertest) |
| TC-049 | HU-11 | RF-017 | Confirmar con precio corregido | Lista de detectados | precio 1200 corregido a 1500,00 | 1. Corregir el precio<br>2. Confirmar | Se guardan los productos con el precio corregido | Funcional feliz | Alta | Sí (Maestro) |
| TC-050 | HU-11 | RF-017 | Descartar ítems | Lista de detectados | descartar 2 de 10 | 1. Descartar dos ítems<br>2. Confirmar | Se guardan 8 productos; los descartados no | Funcional feliz | Media | Sí (Maestro) |
| TC-051 | HU-11 | RF-017 | Salir sin confirmar | Lista de detectados | 10 detectados | 1. Salir de la pantalla sin confirmar | No se guarda ningún producto | Negativa | Media | Sí (Maestro) |
| TC-052 | HU-12 | RF-018 | Subir imagen de contenido | Contenido de pantalla abierto | PNG de 1 MB | 1. Subir la imagen | Queda en la biblioteca del tenant, lista para usarse en una playlist | Funcional feliz | Alta | Sí (supertest) |
| TC-053 | HU-12 | RF-018 | Formato no soportado | Contenido de pantalla abierto | archivo .exe | 1. Subir el archivo | Rechazado indicando los formatos permitidos | Negativa | Alta | Sí (supertest) |
| TC-054 | HU-12 | RF-018, RNF-005 | Video de 80 MB | Contenido de pantalla abierto | video de 80 MB | 1. Subir el video | 413 indicando el límite de 50 MB | Negativa | Alta | Sí (supertest) |
| TC-055 | HU-12 | RF-018, RNF-005 | Video en el límite de tamaño y duración | Contenido de pantalla abierto | video de 50 MB y 60 s | 1. Subir el video | Aceptado | Límite | Media | Sí (supertest) |
| TC-056 | HU-12 | RF-018, RNF-005 | Video de 61 segundos | Contenido de pantalla abierto | video de 61 s y menos de 50 MB | 1. Subir el video | Rechazado por duración | Límite | Media | Sí (supertest) |
| TC-057 | HU-12 | RF-019 | Duración mínima de una imagen | Imagen en una playlist (duración del item) | duración 2 s y 3 s | 1. Fijar 2 s<br>2. Fijar 3 s | 2 s rechazado (mínimo 3 s); 3 s aceptado | Límite | Alta | Sí (Jest) |
| TC-058 | HU-12 | RF-019 | Reordenar items de una playlist | Dos items en una playlist asignada a la pantalla | orden A, B a B, A | 1. Cambiar el orden (`PUT /playlists/:id/items`)<br>2. Abrir el reproductor | El reproductor muestra B y luego A | Funcional feliz | Alta | Sí (Playwright) |
| TC-059 | HU-13 | RF-020 | Crear pantalla y obtener URL | Sesión del dueño | pantalla "Entrada" | 1. Registrar la pantalla | URL /{tenant}/screen/<token> única; la URL abre el reproductor. Jest: `screens.use-cases.spec.ts` cubre token de 43 caracteres, `player_url` y unicidad entre altas; que la URL abra el reproductor queda para el reproductor | Funcional feliz | Alta | Sí (Jest + supertest) |
| TC-060 | HU-13 | RF-020 | Regenerar token | Pantalla Entrada registrada | token anterior | 1. Regenerar el token<br>2. Abrir la URL anterior | La URL anterior responde 404; la nueva funciona | Negativa | Alta | Sí (supertest) |
| TC-061 | HU-14 | RF-021 | Reproducción en bucle | Pantalla con 3 contenidos | URL /{tenant}/screen/<token> | 1. Abrir la URL en pantalla completa<br>2. Esperar un ciclo | Se reproducen en orden y vuelve a empezar | Funcional feliz | Alta | Sí (Playwright) |
| TC-062 | HU-14 | RF-022 | QR descargable del menú (la vista de TV ya no muestra QR) | Sesión de admin en web | local con `self_order_url` | 1. Abrir Ajustes<br>2. Descargar PNG y SVG<br>3. Escanear ambos con un teléfono | Se ve el QR del local; el PNG mide 2048 px, el SVG escala sin pérdida; ambos abren el autopedido del local. En Android la sección no aparece | Funcional feliz | Alta | Manual |
| TC-063 | HU-14 | RF-022 | El QR codifica la URL correcta | Pantalla Entrada de palermo | imagen del QR | 1. Decodificar el QR | Contiene mostrador.io/local1/palermo con el origen de la pantalla | Funcional feliz | Alta | Sí (Jest) |
| TC-064 | HU-14 | RF-021 | Token inexistente | Ninguna | token inventado | 1. Abrir /{tenant}/screen/<token> | Mensaje de pantalla no válida | Negativa | Alta | Sí (Playwright) |
| TC-065 | HU-14 | RF-021 | Pantalla sin contenido | Pantalla sin contenidos | URL de la pantalla | 1. Abrir la URL | Imagen por defecto con el QR visible | Límite | Media | Sí (Playwright) |
| TC-066 | HU-14 | RF-021 | Pantalla completa en televisor | Televisor con navegador | URL de la pantalla | 1. Abrir en el televisor | Sin barras ni cursor; el contenido ocupa toda la pantalla | UI | Media | No (manual) |
| TC-067 | HU-15 | RF-023, RNF-004 | Contenido actualizado sin recargar | Reproductor en ejecución | cambio de orden por el dueño | 1. Cambiar el contenido<br>2. Cronometrar hasta verlo en pantalla | Se aplica en la siguiente consulta (30 s) sin recarga manual | Funcional feliz | Alta | Sí (Playwright) |
| TC-068 | HU-15 | RF-023 | Consulta sin cambios no descarga | Reproductor en ejecución | ETag vigente | 1. Repetir la consulta con If-None-Match | 304 sin cuerpo | Funcional feliz | Media | Sí (supertest) |
| TC-069 | HU-15 | RF-024, RNF-010 | Pérdida de red | Reproductor con contenido descargado | red desactivada | 1. Cortar la red<br>2. Observar 5 minutos | Sigue reproduciendo sin cortes | Negativa | Alta | Sí (Playwright) |
| TC-070 | HU-15 | RF-024, RNF-010 | Red recuperada | Reproductor sin red; hubo cambios | red reactivada | 1. Reactivar la red<br>2. Medir el tiempo | Sincroniza en 60 s o menos sin interrumpir la reproducción | Negativa | Alta | Sí (Playwright) |
| TC-071 | HU-15 | RF-024 | Sin red desde el inicio | Sin caché ni red | navegador sin conexión | 1. Abrir la URL | Mensaje de espera y reintentos automáticos | Negativa | Media | Sí (Playwright) |
| TC-072 | HU-16 | RF-025 | QR válido abre el catálogo | Pantalla Entrada de palermo | URL del QR | 1. Abrir la URL del QR en un celular | Se abre el catálogo de palermo; el origen queda asociado a Entrada | Funcional feliz | Alta | Sí (Playwright) |
| TC-073 | HU-16 | RF-025 | Local inexistente o eliminado | QR de un local eliminado | slug inexistente | 1. Abrir la URL | Página de error indicando que el local no existe | Negativa | Alta | Sí (Playwright) |
| TC-074 | HU-16 | RF-025 | Ruta inexistente | Ninguna | mostrador.io/inexistente | 1. Abrir la URL | Error 404 | Negativa | Alta | Sí (Playwright) |
| TC-075 | HU-16 | RF-025, RF-035 | Tenant suspendido | local2 suspendido | URL de local2 | 1. Abrir el autopedido | Página de mantenimiento | Negativa | Media | Sí (Playwright) |
| TC-076 | HU-17 | RF-026 | Ver productos de una categoría | Catálogo con Bebidas | categoría Bebidas | 1. Elegir Bebidas | Productos con foto y precio | Funcional feliz | Alta | Sí (Playwright) |
| TC-077 | HU-17 | RF-026 | Categoría sin productos disponibles | Todos los productos de una categoría desactivados | categoría Postres | 1. Abrir el catálogo | La categoría no aparece | Límite | Media | Sí (Playwright) |
| TC-078 | HU-17 | RF-026 | Producto sin imagen | Producto sin imagen | producto sin foto | 1. Verlo en el catálogo | Se muestra la imagen por defecto | Límite | Baja | Sí (Playwright) |
| TC-079 | HU-18 | RF-027 | Agregar productos y total | Catálogo abierto | 2 × Agua 500 ml a 1500,00 | 1. Agregar 2 unidades | Carrito con total 3000,00 | Funcional feliz | Alta | Sí (Playwright, Jest) |
| TC-080 | HU-18 | RF-027 | Quitar producto | Carrito con 2 productos | quitar uno | 1. Quitar el producto | Desaparece y el total se recalcula | Funcional feliz | Alta | Sí (Playwright) |
| TC-081 | HU-18 | RF-027 | Cantidades mínima y máxima | Carrito con un producto | cantidades 1, 50 y 51 | 1. Ajustar a 50 y agregar una más<br>2. Tocar "-" con cantidad 1 | No supera 50; "-" con cantidad 1 quita el producto | Límite | Alta | Sí (Playwright) |
| TC-082 | HU-18 | RF-027 | Total sin errores de redondeo | Carrito | 3 × 1800,00 + 7 × 1500,00 | 1. Armar el carrito | Total 15900,00 exacto | Límite | Media | Sí (Jest) |
| TC-083 | HU-18 | RF-027 | El carrito sobrevive a la recarga | Carrito con productos | recarga de página | 1. Recargar | El carrito se conserva | Funcional feliz | Media | Sí (Playwright) |
| TC-084 | HU-19 | RF-028, RF-029 | Confirmación exitosa | Carrito con productos; local con WhatsApp | nombre "Ana" | 1. Escribir el nombre<br>2. Confirmar | Orden "generada" guardada y se abre WhatsApp con el mensaje armado | Funcional feliz | Alta | Sí (Playwright) |
| TC-085 | HU-19 | RF-029 | Carrito vacío | Carrito vacío | ninguno | 1. Intentar confirmar | No se puede; indica que agregue productos | Negativa | Alta | Sí (Playwright) |
| TC-086 | HU-19 | RF-029 | Producto que dejó de estar disponible | Producto desactivado tras agregarse | carrito con producto inactivo | 1. Confirmar | Informa cuál producto no está disponible y pide revisar el carrito | Negativa | Alta | Sí (Playwright) |
| TC-087 | HU-19 | RF-028 | Nota de 200 y 201 caracteres | Carrito con productos | notas de 200 y 201 caracteres | 1. Escribir cada nota | 200 se acepta; 201 indica el máximo | Límite | Alta | Sí (Playwright) |
| TC-088 | HU-19 | RF-028 | Nombre de 50 y 51 caracteres | Carrito con productos | nombres de 50 y 51 caracteres | 1. Escribir cada nombre | 50 se acepta; 51 indica el máximo | Límite | Media | Sí (Playwright) |
| TC-089 | HU-19 | RF-029 | Pedido sin nota ni nombre | Carrito con productos | campos vacíos | 1. Confirmar | El pedido se registra | Funcional feliz | Alta | Sí (Playwright) |
| TC-090 | HU-19 | RF-028 | Caracteres especiales en la nota | Carrito con productos | nota con `<script>`, comillas y emoji | 1. Confirmar<br>2. Ver la orden en el backoffice | Se guarda como texto; no se ejecuta ningún script | Seguridad | Alta | Sí (Playwright, Jest) |
| TC-091 | HU-19 | RF-029 | Doble clic en confirmar | Carrito con productos | dos clics seguidos | 1. Hacer doble clic en Confirmar | Se registra una sola orden | Negativa | Media | Sí (Playwright) |
| TC-092 | HU-20 | RF-030 | Orden registrada con origen | Pedido desde la pantalla Entrada | 2 ítems | 1. Confirmar el pedido<br>2. GET /orders/:id | Ítems, total, estado "generada" y origen "Entrada" | Funcional feliz | Alta | Sí (supertest) |
| TC-093 | HU-20 | RF-030 | Precio manipulado | Catálogo vigente | cuerpo con precio 1,00 para un producto de 1500,00 | 1. POST /orders con precios alterados | El total se recalcula con precios vigentes (el descarte de `price`/`total` del body lo hace el ValidationPipe con whitelist). Unit Jest: `create-order.use-case.spec.ts` verifica el recálculo con precios de la base | Seguridad | Alta | Sí (supertest) |
| TC-094 | HU-20 | RF-030, RF-033 | Local sin número de WhatsApp registra la orden | Local sin número | pedido válido | 1. Confirmar el pedido<br>2. GET /orders/:id | 201; orden "generada" registrada y visible en el backoffice; la respuesta no incluye enlace wa.me (`whatsapp_parts: []`). Unit Jest cubre el registro sin número | Funcional feliz | Alta | Sí (supertest) |
| TC-095 | HU-20 | RF-030, RNF-012 | Producto de otro tenant en el pedido | Productos de local2 | ID de producto de local2 en un pedido de local1 | 1. POST /orders | 409 `PRODUCTS_UNAVAILABLE` con `details` (`reason: not_found`, sin `name`); no se registra. Unit Jest cubre el caso "no existe en el local" (`create-order.use-case.spec.ts`); el aislamiento por tenant en SQL queda para supertest | Seguridad | Alta | Sí (supertest) |
| TC-096 | HU-21 | RF-031 | Listado más reciente primero | Órdenes del local | 3 órdenes con fechas distintas | 1. Abrir el listado | Orden descendente por fecha (`ORDER BY created_at DESC` en SQL; sin Jest, queda para supertest) | Funcional feliz | Alta | Sí (supertest) |
| TC-097 | HU-21 | RF-031 | Filtros por estado y fecha | Órdenes en varios estados | estado "en preparación"; rango de fechas | 1. Aplicar cada filtro | Solo se listan las que cumplen. Unit Jest (`orders-admin.use-cases.spec.ts`): el caso de uso pasa `status`, `from`, `to` y el offset al repositorio; el filtrado en SQL queda para supertest | Funcional feliz | Media | Sí (supertest) |
| TC-098 | HU-21 | RF-031 | Listado vacío | Local sin órdenes | local belgrano | 1. Abrir el listado | Mensaje "aún no hay órdenes" | Límite | Baja | Sí (Maestro) |
| TC-099 | HU-21 | RF-032 | Cambio de estado válido | Orden "generada" | estado "en preparación" | 1. Cambiar el estado | Estado actualizado; se registra quién y cuándo. Unit Jest: el caso de uso llama al repositorio con el `sub` y devuelve la orden actualizada; el `UPDATE` real queda para supertest | Funcional feliz | Alta | Sí (supertest) |
| TC-100 | HU-21 | RF-032 | Transición inválida | Orden "entregada" | estado "generada" | 1. Intentar el cambio | Rechazado con 409 `INVALID_STATUS_TRANSITION` y `details {from, to, allowed}`; el estado no cambia. Jest: `order-status.spec.ts` y `orders-admin.use-cases.spec.ts` (incluye misma transición y carrera perdida) | Negativa | Alta | Sí (Jest) |
| TC-101 | HU-21 | RF-031, RF-032, RF-009 | Flujo del empleado en Android | Empleado con sesión en emulador | una orden generada | 1. Login<br>2. Abrir la orden<br>3. Pasarla a lista | Estado actualizado y visible en el listado | Funcional feliz | Media | Sí (Maestro) |
| TC-102 | HU-22 | RF-033 | Número válido | Configuración del local | +5491112345678 | 1. Guardar el número | Queda configurado | Funcional feliz | Alta | Sí (supertest) |
| TC-103 | HU-22 | RF-033 | Número inválido | Configuración del local | "12345", "abc", "5491112345678" sin + | 1. Guardar cada valor | Rechazado indicando el formato internacional | Negativa | Alta | Sí (Jest) |
| TC-104 | HU-22 | RF-033 | Borrar el número | Local con número | campo vacío | 1. Borrar y guardar<br>2. Confirmar un pedido | El número queda vacío; el local sigue recibiendo pedidos y la web del cliente omite el paso de wa.me. Jest: `stores.use-cases.spec.ts` cubre que `null` llega al repositorio para borrarlo | Funcional feliz | Alta | Sí (Jest + supertest) |
| TC-105 | HU-22 | RF-033 | Longitud máxima E.164 | Configuración del local | números de 15 y 16 dígitos | 1. Guardar cada valor | 15 dígitos aceptado; 16 rechazado | Límite | Media | Sí (Jest) |
| TC-106 | HU-23 | RF-034 | Mensaje completo | Orden con 2 ítems, nota y nombre | orden de prueba | 1. Generar el enlace wa.me | El texto incluye local, ítems, cantidades, total, nota y nombre, codificado para URL | Funcional feliz | Alta | Sí (Jest) |
| TC-107 | HU-23 | RF-034 | Caracteres especiales | Orden con nota especial | tildes, "&" y saltos de línea | 1. Generar el enlace<br>2. Decodificar el texto | El texto decodificado es idéntico a la nota original | Límite | Alta | Sí (Jest) |
| TC-108 | HU-23 | RF-034, RNF-001 | Mensaje de más de 1500 caracteres se divide en partes | Orden con muchos ítems | pedido que genera 2300 caracteres | 1. Generar los enlaces | Se generan 2 partes de hasta 1500 caracteres, numeradas "Pedido #N — parte 1/2" y "parte 2/2"; el total está en la última parte. Unit Jest: `whatsapp-message.spec.ts` | Límite | Media | Sí (Jest) |
| TC-109 | HU-23 | RF-034 | El cliente cierra WhatsApp sin enviar | Orden recién confirmada | cierre sin enviar | 1. Cerrar WhatsApp sin enviar<br>2. Ver el listado de órdenes | La orden sigue "generada" (limitación documentada: no se sabe si se envió) | Negativa | Media | No (manual) |
| TC-110 | — | RNF-001 | Integridad del pedido y del mensaje en 50 pedidos | Generador de pedidos aleatorios | 50 pedidos | 1. Crear cada pedido<br>2. Comparar carrito, orden guardada y mensaje | 100% de coincidencia en ítems, cantidades y total; 0 diferencias de total | Funcional feliz | Alta | Sí (Jest) |
| TC-111 | — | RNF-002 | Tiempo de carga del autopedido | Staging con catálogo de 50 productos | Lighthouse móvil, 4G simulada | 1. Medir 5 corridas | Carga < 3 s; LCP ≤ 2,5 s; performance ≥ 80 | Performance | Alta | Sí (Lighthouse CI) |
| TC-112 | — | RNF-003 | Carga sobre catálogo y órdenes | Staging con seed | 50 usuarios virtuales, 5 minutos | 1. Ejecutar el script k6 de catálogo y creación de órdenes | p95 < 500 ms; errores < 1% | Performance | Alta | Sí (k6) |
| TC-113 | — | RNF-004 | Latencia de actualización de la pantalla | Reproductor en ejecución | 20 cambios de contenido | 1. Cambiar contenido<br>2. Cronometrar hasta verlo | Visible en 60 s o menos en al menos 19 de 20 (95%) | Performance | Media | Sí (Playwright) |
| TC-114 | — | RNF-005 | Batería de límites de contenido | Contenido de pantalla abierto | imagen 5 MB y 5 MB + 1 byte; video 50 MB y 50 MB + 1 byte | 1. Subir cada archivo | Los que exceden responden 413 en el 100% de los casos | Límite | Alta | Sí (supertest) |
| TC-115 | — | RNF-006 | Matriz de navegadores y sistemas | Build en staging | Chrome, Edge y Safari (últimas 2 versiones); Android 10+ | 1. Ejecutar el flujo QR a confirmación en cada combinación | 0 defectos bloqueantes en la matriz | UI | Alta | Sí (Playwright); Android 10 y Safari reales manual |
| TC-116 | — | RNF-007 | Responsive sin scroll horizontal | Autopedido cargado | viewports 360, 768 y 1280 px | 1. Abrir cada pantalla del autopedido en cada viewport | Sin scroll horizontal en ninguna | UI | Alta | Sí (Playwright) |
| TC-117 | — | RNF-008 | Accesibilidad básica del autopedido | Autopedido cargado | axe, contraste, teclado | 1. Ejecutar axe en cada pantalla<br>2. Recorrer con Tab | 0 violaciones críticas; contraste ≥ 4,5:1; flujo completo por teclado | UI | Media | Sí (Playwright con axe); teclado manual |
| TC-118 | — | RNF-009 | QR legible a 1,5 m | Televisor real con el reproductor | 3 celulares, 20 intentos | 1. Escanear desde 1,5 m con cada celular | Lectura exitosa en al menos 19 de 20 intentos (95%); lado del QR ≥ 8% del alto | UI | Alta | No (manual) |
| TC-119 | — | RNF-010 | Reproducción 24 h sin red | Reproductor con contenido descargado | red cortada 24 h | 1. Cortar la red<br>2. Dejar reproduciendo 24 h<br>3. Reactivar la red | Sin interrupciones; resincroniza en 60 s o menos | Negativa | Alta | Sí (Playwright, 10 min); 24 h manual |
| TC-120 | — | RNF-011 | Backup diario y restauración | Base de staging con datos | respaldo del día anterior | 1. Verificar la tarea programada<br>2. Restaurar en un entorno limpio y cronometrar | Backup diario con retención de 7 días; restauración en 1 h o menos | Funcional feliz | Media | No (manual) |
| TC-121 | — | RNF-012 | Batería de autorización entre tenants | Tokens de local1 y local2; datos en ambos | IDs de recursos de local2 con token de local1 | 1. Llamar a cada endpoint con el ID ajeno | 0 accesos: todo responde 403 o 404 | Seguridad | Alta | Sí (Jest e2e) |
| TC-122 | — | RNF-012 | Tenant del encabezado con token de otro | Token de local1 | `X-Tenant-Slug: local2` con token de local1 | 1. GET /orders con ese encabezado y token | Rechazado (403/404); no hay datos de local2 | Seguridad | Alta | Sí (supertest) |
| TC-123 | — | RNF-013 | HTTPS y certificado de dominio único | Staging con dominio | mostrador.io | 1. Escanear con SSL Labs<br>2. Pedir http:// en 5 rutas | Calificación ≥ A; TLS 1.2+; 100% de HTTP redirigido a HTTPS | Seguridad | Alta | Sí (script curl); SSL Labs manual |
| TC-124 | — | RNF-014 | Contraseñas con bcrypt | Base con usuarios del seed | tabla users y logs | 1. Inspeccionar el hash guardado<br>2. Buscar contraseñas en logs | 100% con bcrypt de costo ≥ 10; 0 contraseñas en logs | Seguridad | Alta | Sí (Jest) |
| TC-125 | — | RNF-015 | Secretos fuera del repositorio | Repositorio y su historial | gitleaks | 1. Ejecutar gitleaks sobre el historial completo | 0 secretos detectados | Seguridad | Alta | Sí (gitleaks en CI) |
| TC-126 | — | RNF-016 | Cobertura del backend | Suite Jest completa | umbral 70% | 1. Ejecutar jest --coverage<br>2. Bajar artificialmente la cobertura | Cobertura de líneas en casos de uso ≥ 70%; el pipeline falla por debajo | Límite | Media | Sí (Jest) |
| TC-127 | — | RNF-017 | Logs estructurados | Backend en ejecución | 10 solicitudes variadas | 1. Ejecutar solicitudes<br>2. Revisar los logs | 100% en JSON con requestId y tenantId; sin contraseñas ni tokens. Automatizado en `backend/test/logging/request-logging.spec.ts` (`npm test` en `backend/`): 10 solicitudes variadas (con y sin tenant, login con contraseña, token en la query, `Authorization`, `Cookie`, 404 y 500); cada línea es JSON con `events.request_id` y `events.tenant_id` (`null` sin tenant) y ninguna contiene los valores sensibles. También verifica que `x-request-id` se reutiliza si es válido, se genera si no y se devuelve en la respuesta, y que un error 500 completa `error.type`, `error.message` y `error.stack_trace` | Funcional feliz | Media | Sí (Jest) |
| TC-128 | — | RNF-018 | Backoffice multiplataforma | Repositorio y CI | builds APK y web | 1. Medir código compartido (`npm run shared-code` en `mobile`; falla bajo 90%)<br>2. Ejecutar ambos builds en CI (`.github/workflows/mobile-build.yml`, `timeout-minutes: 30`). Estado: pendiente de la primera corrida en CI; medición local 95,04% y export web local OK | ≥ 90% de código compartido; ambos builds en 30 min o menos | Performance | Media | Sí (script CI) |
| TC-129 | HU-01 | RF-001 | Altas concurrentes con slugs repetidos | Staging; sesión Root | k6: 20 VUs, 200 altas en 2 min; 10 altas simultáneas con el slug "carrera1" | 1. Ejecutar el script k6<br>2. Contar los tenants con slug "carrera1" en la base | Un solo 201 y nueve 409 para "carrera1"; 0 slugs duplicados en la base; p95 < 500 ms; 0 errores 5xx | Estrés | Media | Sí (k6) |
| TC-130 | HU-02 | RF-002 | Resolución de tenant bajo carga | Staging con 50 tenants de prueba | k6: 200 VUs durante 5 min, `X-Tenant-Slug` rotando entre 50 tenants | 1. Pedir GET /api/stores con cada encabezado<br>2. Verificar que cada respuesta contiene solo datos del tenant del encabezado | p95 < 500 ms; errores < 1%; 0 respuestas con datos de otro tenant | Estrés | Alta | Sí (k6) |
| TC-131 | HU-03 | RF-003 | Tenant con 500 locales | Staging; tenant local1 con 500 locales | k6: 50 VUs durante 5 min listando y editando locales | 1. Listar locales<br>2. Editar el nombre de un local al azar | p95 < 500 ms; errores < 1%; cada edición queda persistida | Estrés | Baja | Sí (k6) |
| TC-132 | HU-03 | RF-004 | Altas simultáneas con el mismo slug de local | Staging; tenant local1 | 20 POST /stores en paralelo con el slug "carrera"; 200 VUs resolviendo 100 slugs de local durante 5 min | 1. Disparar las 20 altas a la vez<br>2. Resolver las URL mostrador.io/local1/<slug> bajo carga | Un 201 y diecinueve 409 (el slug es único dentro del tenant); resolución con p95 < 500 ms y errores < 1% | Estrés | Media | Sí (k6) |
| TC-133 | HU-04 | RF-005 | Login concurrente y ráfaga de intentos fallidos | Staging con 50 usuarios del seed | k6: 50 VUs con login válido durante 5 min más 1000 intentos con contraseña incorrecta desde una misma IP | 1. Ejecutar ambos escenarios a la vez<br>2. Medir /auth/login y un endpoint de catálogo | Login válido con p95 < 500 ms; los fallidos devuelven 401 uniforme; el catálogo mantiene p95 < 500 ms; 0 errores 5xx | Estrés | Alta | Sí (k6) |
| TC-134 | HU-04 | RF-006 | Token firmado con otra clave o con algoritmo none | Sin sesión | JWT firmado con una clave distinta; JWT con alg "none" | 1. Llamar a un endpoint protegido con cada token | 401 en ambos casos, sin detalle interno; no se ejecuta el handler | Negativa | Alta | Sí (Jest) |
| TC-135 | HU-04 | RF-006 | Ráfaga de solicitudes rechazadas por el guard | Staging | k6: 500 VUs durante 2 min con tokens inválidos o ausentes en rutas privadas, más 50 VUs en rutas públicas | 1. Ejecutar el script<br>2. Medir las rutas públicas durante la ráfaga | Todas las privadas responden 401; las rutas públicas mantienen p95 < 500 ms y errores < 1% | Estrés | Media | Sí (k6) |
| TC-136 | HU-05 | RF-007 | Cada rol ejecuta lo que su permiso habilita | Seed con Dueño y Empleado | dueno@local1.test y empleado@local1.test | 1. Dueño: POST /categories<br>2. Empleado: GET /orders de su local | El Dueño recibe 201; el Empleado recibe 200 con las órdenes de su local | Funcional feliz | Alta | Sí (supertest) |
| TC-137 | HU-05 | RF-007 | Permisos desde la base con alternancia de roles | Staging; Dueño y Empleado | k6: 100 VUs durante 5 min alternando tokens de Dueño y Empleado sobre rutas de edición y de lectura | 1. Ejecutar el script<br>2. Contar las respuestas con permiso erróneo | 0 respuestas 2xx del Empleado en rutas de edición; 0 respuestas 403 del Dueño en rutas permitidas; p95 < 500 ms | Estrés | Alta | Sí (k6) |
| TC-138 | HU-05 | RF-008 | Altas de empleados con correos repetidos en paralelo | Staging; sesión del dueño de local1 | k6: 10 VUs crean 200 empleados en 2 min; 20 solicitudes simultáneas con el mismo correo | 1. Ejecutar el script k6<br>2. Contar los empleados con el correo repetido | Un solo empleado por correo (el resto 409); p95 < 500 ms; 0 errores 5xx | Estrés | Media | Sí (k6) |
| TC-139 | HU-04 | RF-009 | Sesiones simultáneas y ciclos de login y logout | Staging; backoffice web y emulador Android | k6: 50 VUs con login y lectura de órdenes durante 5 min; Maestro: 30 ciclos seguidos de login y logout | 1. Ejecutar el escenario k6<br>2. Ejecutar los 30 ciclos en Android | p95 < 500 ms; errores < 1%; en los 30 ciclos el tiempo de login no crece más de 20% y no queda token tras cada logout | Estrés | Media | Sí (k6, Maestro) |
| TC-140 | HU-06 | RF-010 | Local con 200 categorías y reordenamiento simultáneo | Staging; local con 200 categorías | k6: 50 VUs listan categorías durante 5 min; 2 usuarios reordenan a la vez 50 veces | 1. Ejecutar el script k6<br>2. Revisar las posiciones al final | p95 < 500 ms; errores < 1%; posiciones sin duplicados ni huecos | Estrés | Baja | Sí (k6) |
| TC-141 | HU-07 | RF-011 | Alta de 1000 productos | Staging; categoría Bebidas | k6: 10 VUs crean 1000 productos con nombres únicos en 5 min | 1. Ejecutar el script<br>2. Listar los productos | Se crean 1000 productos válidos y ninguno se duplica; p95 < 500 ms; errores < 1% | Estrés | Media | Sí (k6) |
| TC-142 | HU-07 | RF-012 | Subida de 100 imágenes de 5 MB con concurrencia | Staging; producto existente | k6: 10 VUs suben 100 imágenes JPG de 5 242 880 bytes | 1. Ejecutar el script<br>2. Descargar las imágenes guardadas | 100% aceptadas; todas con ancho menor o igual a 1280 px; p95 < 3 s por subida (meta propuesta); memoria del backend sin crecimiento sostenido | Estrés | Media | Sí (k6) |
| TC-143 | HU-08 | RF-013 | Cambios de disponibilidad mientras se consulta el catálogo | Staging; 100 productos | k6: 200 VUs leen el catálogo durante 5 min mientras otro proceso alterna la disponibilidad de 100 productos cada 5 s | 1. Ejecutar ambos procesos<br>2. Comparar cada respuesta con el último estado guardado | Un producto desactivado no aparece en la consulta siguiente; p95 < 500 ms; errores < 1% | Estrés | Media | Sí (k6) |
| TC-144 | HU-09 | RF-014 | 200 clientes consultando un catálogo de 200 productos | Staging; local con 200 productos disponibles | k6: 200 VUs concurrentes durante 5 min en GET catálogo público | 1. Ejecutar el script | p95 < 500 ms; errores < 1%; todas las respuestas con los 200 productos del local | Estrés | Alta | Sí (k6) |
| TC-145 | HU-10 | RF-015 | 20 fotos de 8 MB seguidas | Dueño con sesión; LLM simulado | 20 fotos de 8 388 608 bytes, una tras otra | 1. Subir las 20 fotos en serie<br>2. Revisar el almacenamiento temporal y la memoria | Las 20 se aceptan; 0 archivos residuales tras el procesamiento; memoria sin crecimiento sostenido | Estrés | Media | Sí (k6, Jest) |
| TC-146 | HU-10 | RF-016 | 10 importaciones simultáneas contra la API de visión | Staging con el proveedor real; timeout de 30 s | k6: 10 solicitudes en paralelo con fotos de menú, repetidas 5 veces; respuestas 429 y timeouts forzados con un proxy | 1. Enviar las 10 solicitudes a la vez<br>2. Forzar 429 y timeouts del proveedor | Ninguna queda colgada: cada una responde en 60 s o menos; ante 429 se reintenta con espera creciente o se informa el error; 0 productos guardados por solicitudes fallidas; costo por llamada dentro del límite | Estrés | Alta | Sí (k6) |
| TC-147 | HU-11 | RF-017 | Confirmar 300 ítems detectados y doble confirmación | Lista de 300 detectados | 300 ítems; doble clic en Confirmar | 1. Confirmar los 300 con doble clic | Se guardan 300 productos (no 600) en menos de 5 s | Estrés | Media | Sí (Jest, k6) |
| TC-148 | HU-12 | RF-018 | 20 videos de 50 MB seguidos | Contenido de pantalla abierto; staging | 20 videos MP4 de 50 MB y 60 s, subidos uno tras otro; luego 5 en paralelo | 1. Subir los 20 en serie<br>2. Subir 5 en paralelo<br>3. Medir memoria y disco | 100% aceptados y reproducibles; p95 < 30 s por video (meta propuesta); memoria del backend sin crecimiento sostenido; sin archivos parciales | Estrés | Media | Sí (k6) |
| TC-149 | HU-12 | RF-019 | Duración inválida | Imagen en la lista | vacío, "abc", 0, -5 y 61 s | 1. Fijar cada duración | Todas se rechazan con mensaje (rango válido de 3 a 60 s) | Negativa | Alta | Sí (Jest) |
| TC-150 | HU-12 | RF-019 | Lista de 100 contenidos y reordenamientos seguidos | Staging; pantalla con 100 contenidos | 50 reordenamientos consecutivos y 20 VUs consultando la lista durante 5 min | 1. Reordenar 50 veces<br>2. Abrir el reproductor | El orden final persiste; p95 < 500 ms; errores < 1% | Estrés | Baja | Sí (k6) |
| TC-151 | HU-13 | RF-020 | 10 000 tokens de pantalla sin colisión | Staging | Generar 10 000 tokens; 50 regeneraciones simultáneas de pantallas distintas | 1. Generar los tokens<br>2. Regenerar 50 a la vez | 0 colisiones; cada token anterior responde 404 tras regenerarse; p95 < 500 ms | Estrés | Media | Sí (Jest, k6) |
| TC-152 | HU-14 | RF-021 | 100 pantallas arrancan el reproductor a la vez | Staging; 100 pantallas con token; 3 contenidos (2 imágenes de 5 MB y 1 video de 50 MB) | k6: 100 VUs abren /{tenant}/screen/<token> y descargan el contenido inicial al mismo tiempo (arranque tras un corte de luz) | 1. Ejecutar el script<br>2. Medir el tiempo hasta tener el contenido | 100% cargan en 60 s o menos; errores < 1%; sin saturación de CPU del backend | Estrés | Alta | Sí (k6) |
| TC-153 | HU-14 | RF-022 | El QR deja de ser válido con un token revocado | Pantalla con token activo | token anterior a la regeneración | 1. Regenerar el token<br>2. Abrir la URL anterior | La URL anterior responde pantalla no válida y no muestra ningún QR hacia el local | Negativa | Media | Sí (Playwright) |
| TC-154 | HU-14 | RF-022 | QR estable durante 2 h de reproducción continua | Navegador en pantalla completa; 3 contenidos | 2 h de bucle con cambios de contenido cada 30 s | 1. Reproducir 2 h<br>2. Muestrear y decodificar el QR cada minuto | El QR está presente en 100% de las muestras y decodifica siempre la misma URL; sin bloqueos del navegador | Estrés | Media | Sí (Playwright, 2 h) |
| TC-155 | HU-15 | RF-023 | 100 pantallas consultando cada 30 s | Staging; 100 pantallas con token | k6: 100 VUs consultando con If-None-Match cada 30 s durante 30 min; un cambio de contenido a los 10 min | 1. Ejecutar el script<br>2. Medir los 304 y la llegada del cambio | p95 < 500 ms; errores < 1%; la gran mayoría de respuestas son 304 sin cuerpo; el cambio llega a las 100 pantallas en 60 s o menos | Estrés | Alta | Sí (k6) |
| TC-156 | HU-15 | RF-023 | Consulta con ETag desconocido o token inexistente | Reproductor en ejecución | If-None-Match con valor inventado; token inexistente | 1. Consultar con el ETag inventado<br>2. Consultar con el token inexistente | ETag desconocido: 200 con el contenido completo (no 304); token inexistente: 404 | Negativa | Media | Sí (supertest) |
| TC-157 | HU-15 | RF-024 | Reproducción sin red y resincronización al volver | Reproductor con contenido descargado | corte de red de 2 min y cambio de contenido durante el corte | 1. Cortar la red<br>2. Cambiar el contenido en el backoffice<br>3. Reactivar la red | Reproduce sin cortes con la red caída; al volver, aplica el cambio sin reiniciar la reproducción | Funcional feliz | Alta | Sí (Playwright) |
| TC-158 | HU-15 | RF-024 | 50 cortes de red consecutivos | Reproductor con contenido descargado | 50 ciclos de 10 s sin red y 10 s con red durante 20 min | 1. Alternar la red 50 veces | Sin interrupciones de reproducción; caché sin corrupción; tras la última reconexión sincroniza en 60 s o menos | Estrés | Alta | Sí (Playwright) |
| TC-159 | HU-16 | RF-025 | 200 escaneos simultáneos del QR | Staging; pantalla Entrada | k6: 200 VUs abren la URL del QR durante 5 min | 1. Ejecutar el script | p95 < 500 ms; errores < 1%; 100% con el origen "Entrada" asociado | Estrés | Alta | Sí (k6) |
| TC-160 | HU-17 | RF-026 | Categoría inexistente o de otro local | Catálogo abierto | categoría inexistente; categoría de otro local | 1. Abrir la URL de cada categoría | Mensaje de categoría no encontrada; no se muestran productos de otro local | Negativa | Media | Sí (Playwright) |
| TC-161 | HU-17 | RF-026 | Navegar 20 categorías con 200 productos | Staging; catálogo de 200 productos en 20 categorías | k6: 200 VUs navegan categorías durante 5 min | 1. Recorrer las categorías<br>2. Medir cada consulta | p95 < 500 ms por consulta; errores < 1% | Estrés | Media | Sí (k6) |
| TC-162 | HU-18 | RF-027 | Cantidades inválidas | Carrito con un producto | 0, -1, 51, 2,5 y "abc" | 1. Escribir cada cantidad | Todas se rechazan; el carrito conserva la cantidad anterior | Negativa | Alta | Sí (Playwright) |
| TC-163 | HU-18 | RF-027 | 200 clientes armando carritos | Staging | k6: 200 VUs durante 5 min agregan productos, cambian cantidades (1 a 50) y quitan | 1. Ejecutar el script | p95 < 500 ms; errores < 1%; el total se recalcula exacto en el 100% de los casos | Estrés | Alta | Sí (k6) |
| TC-164 | HU-19 | RF-028 | Nota de 5000 caracteres enviada directo a la API | Sin pasar por la web | POST /orders con nota de 5000 caracteres | 1. Enviar la solicitud | 400 indicando el máximo de 200 caracteres; no se registra la orden | Negativa | Alta | Sí (supertest) |
| TC-165 | HU-19 | RF-028 | 1000 pedidos con notas de 200 caracteres especiales | Staging | k6: 50 VUs envían 1000 pedidos con notas de 200 caracteres con tildes, emojis y comillas | 1. Ejecutar el script<br>2. Comparar la nota guardada con la enviada | 1000 notas guardadas idénticas al texto enviado, sin script ejecutable; p95 < 500 ms | Estrés | Media | Sí (k6) |
| TC-166 | HU-19 | RF-029, RF-030 | Confirmación en un local sin número de WhatsApp | Carrito con productos; local sin número | nombre "Ana" | 1. Confirmar el pedido<br>2. Ver la pantalla de resultado<br>3. Abrir el listado de órdenes en el backoffice | Se registra la orden "generada"; la web muestra "Tu pedido fue registrado, el comercio lo verá en su panel" y no abre wa.me; la orden aparece en el backoffice | Funcional feliz | Alta | Sí (Playwright) |
| TC-167 | HU-19 | RF-029 | 50 pedidos simultáneos en un mismo tenant | Staging; tenant local1 | k6: 50 VUs confirman pedidos al mismo tiempo durante 5 min | 1. Ejecutar el script<br>2. Contar las órdenes en la base | Una orden por confirmación (sin duplicados ni pérdidas); p95 < 500 ms; errores < 1% | Estrés | Alta | Sí (k6) |
| TC-168 | HU-20 | RF-030 | Pedido con ítems inválidos | Catálogo vigente | producto inexistente; cantidad 51; lista de ítems vacía | 1. POST /orders con cada cuerpo | Producto inexistente: 409 `PRODUCTS_UNAVAILABLE` (`not_found`); cantidad 51 y lista vacía: 400; no se registra ninguna orden. Unit Jest cubre el 409 sin inserts; los 400 dependen del DTO y quedan para supertest | Negativa | Alta | Sí (supertest) |
| TC-169 | HU-20 | RF-030 | Registro concurrente con precios alterados | Staging | k6: 100 VUs durante 5 min, con 20% de los pedidos con precios manipulados | 1. Ejecutar el script<br>2. Comparar los totales guardados con el catálogo vigente | 100% de los totales recalculados con precios vigentes; sin órdenes duplicadas; p95 < 500 ms; errores < 1% | Estrés | Alta | Sí (k6) |
| TC-170 | HU-21 | RF-031 | Filtros inválidos y órdenes de otro local | Empleado de palermo | fecha 31/02/2027; rango con fin anterior al inicio; estado inexistente; órdenes de belgrano | 1. Aplicar cada filtro<br>2. Pedir las órdenes de belgrano | Los filtros inválidos responden 400; belgrano responde 403 o 404 | Negativa | Media | Sí (supertest) |
| TC-171 | HU-21 | RF-031 | Listado con 10 000 órdenes | Staging; local con 10 000 órdenes | k6: 30 VUs durante 5 min con filtros por estado y fecha, paginado | 1. Ejecutar el script | p95 < 500 ms; errores < 1%; orden descendente por fecha en todas las páginas | Estrés | Media | Sí (k6) |
| TC-172 | HU-21 | RF-032 | Cambios de estado simultáneos sobre una misma orden | Staging; 100 órdenes generadas | 10 empleados cambian la misma orden a la vez (en preparación, lista, cancelada); se repite en 100 órdenes | 1. Disparar los cambios en paralelo<br>2. Revisar el historial | Siempre queda un estado válido; solo se aplican transiciones permitidas; cada cambio registra quién y cuándo; p95 < 500 ms | Estrés | Media | Sí (k6) |
| TC-173 | HU-22 | RF-033 | Cambios de número de WhatsApp mientras se reciben pedidos | Staging | 20 cambios del número del local en 2 min con 50 VUs creando pedidos | 1. Ejecutar ambos procesos | No se pierde ningún pedido (con o sin número); cada mensaje usa el número vigente al confirmar; 0 errores 5xx | Estrés | Media | Sí (k6) |
| TC-174 | HU-23 | RF-034 | Mensaje que cabe en una sola parte | Orden con 3 ítems (menos de 500 caracteres) | orden de prueba | 1. Generar el mensaje y el enlace | Una sola parte con el encabezado "Pedido #N", sin "parte N/M"; un solo botón de envío; incluye el total | Funcional feliz | Alta | Sí (Jest) |
| TC-175 | HU-23 | RF-034 | Mensaje dividido en dos partes | Orden de unos 2300 caracteres | orden con 60 ítems | 1. Generar las partes<br>2. Abrir la web de confirmación | 2 partes numeradas "Pedido #N — parte 1/2" y "parte 2/2", cada una de hasta 1500 caracteres y con su propio enlace wa.me; botones "Enviar parte 1/2" y "Enviar parte 2/2"; datos del cliente y nota en la parte 1 y total en la parte 2 | Funcional feliz | Alta | Sí (Jest, Playwright) |
| TC-176 | HU-23 | RF-034 | Frontera de 1500 y 1501 caracteres | Orden armada a medida | texto formateado de exactamente 1500 caracteres y de 1501 | 1. Generar el mensaje de cada orden | 1500 caracteres: una sola parte; 1501: dos partes, ambas de 1500 caracteres o menos | Límite | Alta | Sí (Jest) |
| TC-177 | HU-23 | RF-034 | Un ítem nunca se divide entre partes | Orden donde el corte de 1500 cae dentro de la línea de un ítem | orden con 40 ítems de nombre largo | 1. Generar las partes<br>2. Verificar cada línea de ítem | La línea completa pasa a la parte siguiente; cada ítem aparece completo en una sola parte; la suma de ítems de todas las partes es igual a la del pedido | Límite | Alta | Sí (Jest) |
| TC-178 | HU-23 | RF-034 | Partes enviadas fuera de orden o incompletas | Orden de 3 partes; WhatsApp del local | el cliente envía primero la parte 2/3 y nunca envía la 3/3 | 1. Enviar la parte 2/3<br>2. Enviar la parte 1/3<br>3. Revisar el chat del local | Cada mensaje muestra el número de pedido y "parte N/M", por lo que el local detecta que falta la parte 3/3; la orden completa está en el backoffice | Negativa | Media | No (manual) |
| TC-179 | HU-23 | RF-034 | 10 000 pedidos aleatorios de hasta 100 ítems | Generador de pedidos aleatorios | 10 000 pedidos con 1 a 100 ítems y notas de hasta 200 caracteres | 1. Generar el mensaje de cada pedido<br>2. Verificar partes, ítems y tiempo | Cada parte tiene 1500 caracteres o menos; ningún ítem queda partido; la suma de ítems de las partes iguala al pedido; la generación toma menos de 10 ms por pedido (meta propuesta) | Estrés | Media | Sí (Jest) |
| TC-180 | HU-01 | RF-035 | Suspensión de un tenant bajo carga | Staging; local2 con 100 VUs activos | 100 VUs hacen pedidos en local2 durante 5 min; a los 2 min Root suspende local2 | 1. Ejecutar la carga<br>2. Suspender local2 a los 2 min | Desde la solicitud siguiente a la suspensión no se acepta ningún pedido ni login nuevo de local2; local1 mantiene p95 < 500 ms | Estrés | Media | Sí (k6) |
| TC-181 | — | RNF-001 | Una diferencia de un centavo se detecta | Verificador de integridad de la suite | pedido de prueba con el total del mensaje alterado en 0,01 | 1. Alterar el total del mensaje<br>2. Ejecutar la comparación carrito, orden y mensaje | La comparación informa la diferencia y la prueba falla (el verificador no deja pasar un total alterado) | Negativa | Alta | Sí (Jest) |
| TC-182 | — | RNF-001 | 1000 pedidos concurrentes con comparación completa | Staging | k6: 50 VUs crean 1000 pedidos aleatorios de 1 a 100 ítems | 1. Ejecutar el script<br>2. Comparar carrito, orden guardada y partes del mensaje | 100% de coincidencia en ítems, cantidades y total; 0 diferencias de total; cada parte con 1500 caracteres o menos | Estrés | Alta | Sí (k6, Jest) |
| TC-183 | — | RNF-002 | Carga en un celular real de gama media | Celular Android 10 de gama media; 4G; catálogo de 200 productos | QR escaneado desde la pantalla de prueba | 1. Escanear el QR<br>2. Cronometrar hasta ver el catálogo utilizable (5 repeticiones) | Carga en menos de 3 s en las 5 repeticiones | Funcional feliz | Media | No (manual) |
| TC-184 | — | RNF-002 | Una imagen sin optimizar rompe el presupuesto | Lighthouse CI con presupuesto (performance ≥ 80, LCP ≤ 2,5 s) | imagen de 3 MB sin redimensionar en el catálogo | 1. Agregar la imagen en una rama de prueba<br>2. Ejecutar Lighthouse CI | El pipeline falla indicando performance < 80 o LCP > 2,5 s | Negativa | Media | Sí (Lighthouse CI) |
| TC-185 | — | RNF-002 | Autopedido bajo carga simultánea | Staging; catálogo de 200 productos | k6: 200 VUs cargan el autopedido durante 5 min mientras corre Lighthouse en paralelo | 1. Ejecutar k6<br>2. Ejecutar 5 corridas de Lighthouse durante la carga | Carga menor a 3 s y LCP de 2,5 s o menos en las 5 corridas; errores < 1% | Estrés | Alta | Sí (k6, Lighthouse CI) |
| TC-186 | — | RNF-003 | Latencia de referencia con un solo usuario | Staging con seed | k6: 1 VU, 100 iteraciones sobre 6 endpoints críticos (catálogo, crear orden, listado de órdenes, login, contenido de pantalla, estado de orden) | 1. Ejecutar el script | p95 < 500 ms en cada uno de los 6 endpoints | Funcional feliz | Alta | Sí (k6) |
| TC-187 | — | RNF-003 | Un umbral incumplido hace fallar el pipeline | Script k6 con umbrales p95 < 500 ms y errores < 1% | latencia inyectada de 700 ms en un endpoint de prueba | 1. Ejecutar el script contra el endpoint lento | k6 termina con código distinto de cero y el pipeline falla indicando el umbral violado | Negativa | Alta | Sí (k6) |
| TC-188 | — | RNF-003 | Escalada de 50 a 400 usuarios y recuperación | Staging con seed | k6: etapas de 3 min con 50, 100, 200 y 400 VUs; luego baja a 50 | 1. Ejecutar el script<br>2. Observar CPU, memoria y errores<br>3. Medir la recuperación | Hasta 200 VUs: p95 < 500 ms y errores < 1%; a 400 VUs la degradación es gradual (429 o 503 controlados, sin caída del proceso); al bajar a 50 VUs vuelve a p95 < 500 ms en menos de 2 min | Estrés | Alta | Sí (k6) |
| TC-189 | — | RNF-004 | Intervalo de consulta mal configurado | Reproductor con intervalo forzado a 90 s | 20 cambios de contenido | 1. Cambiar el contenido 20 veces<br>2. Cronometrar hasta verlo en pantalla | Menos de 19 de 20 cambios dentro de 60 s: la prueba informa el incumplimiento | Negativa | Media | Sí (Playwright) |
| TC-190 | — | RNF-004 | 100 pantallas y 20 cambios de contenido | Staging; 100 pantallas consultando cada 30 s | k6: 100 VUs durante 45 min; un cambio de contenido cada 2 min (20 cambios) | 1. Ejecutar el script<br>2. Medir cuándo cada pantalla recibe cada cambio | Al menos 95% de los pares (pantalla, cambio) visibles en 60 s o menos; errores < 1% | Estrés | Alta | Sí (k6) |
| TC-191 | — | RNF-005 | Archivos dentro de los límites se aceptan | Contenido de pantalla abierto | 10 imágenes de 1 a 5 MB y 5 videos de hasta 50 MB y 60 s | 1. Subir cada archivo | 100% aceptados | Funcional feliz | Alta | Sí (supertest) |
| TC-192 | — | RNF-005 | 20 cargas simultáneas de 200 MB | Staging | k6: 20 solicitudes en paralelo con archivos de 200 MB | 1. Enviar las 20 cargas a la vez<br>2. Medir memoria y disco del backend | Las 20 responden 413 sin almacenar el archivo completo; memoria y disco sin crecimiento sostenido; el resto de la API mantiene p95 < 500 ms | Estrés | Media | Sí (k6) |
| TC-193 | — | RNF-006 | Flujo completo en Chrome sobre Android 10 | Celular Android 10 real; Chrome última versión | pedido de 2 productos | 1. Escanear el QR<br>2. Armar el carrito<br>3. Confirmar | Pedido registrado sin errores visuales ni de consola | Funcional feliz | Alta | No (manual) |
| TC-194 | — | RNF-006 | Navegador fuera de la matriz soportada | Navegador con más de 2 versiones de antigüedad o sin soporte | Internet Explorer 11; Chrome de 3 versiones atrás | 1. Abrir el autopedido | Mensaje de navegador no soportado (comportamiento propuesto); nunca una pantalla en blanco | Negativa | Media | Sí (Playwright) |
| TC-195 | — | RNF-006 | 100 ejecuciones del flujo en cada navegador en paralelo | CI con Playwright (Chromium, WebKit, Edge) | 10 workers; 100 ejecuciones del flujo QR a confirmación por navegador | 1. Ejecutar la suite en paralelo | Tasa de fallo menor a 1%; sin diferencias de resultado entre navegadores | Estrés | Media | Sí (Playwright) |
| TC-196 | — | RNF-007 | Pedido completo en 360 px | Autopedido cargado | viewport de 360 px | 1. Recorrer catálogo, carrito, nota y confirmación | Sin scroll horizontal en ninguna pantalla del flujo | Funcional feliz | Alta | Sí (Playwright) |
| TC-197 | — | RNF-007 | Nombre largo sin espacios en 360 px | Producto de prueba | nombre de 80 caracteres sin espacios | 1. Abrir el catálogo y el carrito en 360 px | El texto se ajusta o se corta; el ancho del documento no supera el del viewport | Negativa | Media | Sí (Playwright) |
| TC-198 | — | RNF-007 | Catálogo de 200 productos con zoom de texto al 200% | Staging; nombres de 80 caracteres | viewport de 360 px; zoom de texto 200% | 1. Abrir el catálogo<br>2. Recorrerlo completo | Sin scroll horizontal; ningún texto se superpone | Estrés | Baja | Sí (Playwright) |
| TC-199 | — | RNF-008 | Pedido completo solo con teclado | Autopedido cargado | Tab, Enter y Espacio | 1. Armar el carrito y confirmar sin mouse | El flujo completo se logra; el foco es visible en todo momento | Funcional feliz | Media | Sí (Playwright); lector de pantalla manual |
| TC-200 | — | RNF-008 | Contraste insuficiente detectado | Rama de prueba | botón con contraste 2,3:1 (#AAAAAA sobre blanco) | 1. Ejecutar axe sobre la pantalla | axe informa la violación y el pipeline falla | Negativa | Media | Sí (Playwright con axe) |
| TC-201 | — | RNF-008 | Catálogo de 200 productos sin trampas de foco | Staging; catálogo de 200 productos | recorrido con Tab de punta a punta | 1. Recorrer el catálogo con Tab<br>2. Ejecutar axe | El foco recorre todos los elementos sin trampas; 0 violaciones críticas | Estrés | Baja | Sí (Playwright con axe) |
| TC-202 | — | RNF-009 | Tamaño del QR en tres resoluciones | Reproductor en pantallas de 720p, 1080p y 4K | captura de cada resolución | 1. Medir el lado del QR respecto del alto | Lado del QR de al menos 8% del alto en las tres resoluciones | Funcional feliz | Alta | Sí (Playwright) |
| TC-203 | — | RNF-009 | QR demasiado pequeño no cumple | Reproductor con QR configurado al 5% del alto | 20 intentos a 1,5 m | 1. Medir el tamaño<br>2. Escanear desde 1,5 m | La medición automatizada falla y la lectura queda por debajo del 95%; el defecto se detecta | Negativa | Media | Sí (Playwright); lectura manual |
| TC-204 | — | RNF-009 | Escaneo mientras cambia un video 4K | Televisor 4K real; video de 60 s | 3 celulares, 60 intentos a 1,5 m durante la reproducción; ensayo adicional a 3 m | 1. Escanear durante el video y en transiciones<br>2. Repetir a 3 m y registrar el resultado | Al menos 95% de lectura a 1,5 m; a 3 m se documenta el resultado como límite conocido | Estrés | Media | No (manual) |
| TC-205 | — | RNF-010 | Resincronización tras 1 hora sin red | Reproductor con contenido descargado | 1 h sin red y un cambio de contenido | 1. Cortar la red 1 h<br>2. Cambiar el contenido<br>3. Reactivar la red | Reproduce sin interrupciones; resincroniza en 60 s o menos | Funcional feliz | Alta | Sí (Playwright) |
| TC-206 | — | RNF-010 | 24 h sin red con 50 cambios acumulados | Reproductor con 3 videos de 50 MB en bucle | 24 h sin red; 50 cambios de contenido en el servidor durante ese tiempo | 1. Cortar la red 24 h<br>2. Reactivarla | Sin reinicios del navegador ni cortes; resincroniza en 60 s o menos y muestra la última versión | Estrés | Alta | No (manual); Playwright en versión acelerada |
| TC-207 | — | RNF-011 | Backup faltante o corrupto | Staging con la tarea de backup | backup del día eliminado; backup truncado | 1. Eliminar el backup<br>2. Esperar la verificación diaria<br>3. Intentar restaurar el backup truncado | La verificación alerta que falta el backup; la restauración del truncado falla con error claro sin modificar la base | Negativa | Media | No (manual) |
| TC-208 | — | RNF-011 | Backup y restauración con 1 000 000 de órdenes | Staging con 1 000 000 de órdenes; 50 VUs activos | k6: 50 VUs durante el backup | 1. Ejecutar el backup con carga<br>2. Restaurar en un entorno limpio y cronometrar | Restauración en 1 h o menos; p95 < 500 ms durante el backup; RPO de 24 h o menos | Estrés | Media | No (manual); k6 para la carga |
| TC-209 | — | RNF-012 | Cada tenant solo ve sus propios datos | Datos en local1 y local2 | tokens de cada tenant | 1. Listar recursos con cada token | Cada token recibe 200 solo con datos de su tenant | Funcional feliz | Alta | Sí (supertest) |
| TC-210 | — | RNF-012 | Modificar o eliminar recursos de otro tenant | Token de local1; recursos de local2 | PUT y DELETE sobre IDs de local2 | 1. Enviar PUT y DELETE con el token de local1 | 403 o 404 en todos; los datos de local2 no cambian | Negativa | Alta | Sí (supertest) |
| TC-211 | — | RNF-012 | Batería de autorización bajo carga | Staging con local1 y local2 | k6: 100 VUs durante 5 min; 50% de las solicitudes con IDs de otro tenant | 1. Ejecutar el script<br>2. Contar respuestas 2xx con datos ajenos | 0 respuestas con datos de otro tenant; p95 < 500 ms | Estrés | Alta | Sí (k6) |
| TC-212 | — | RNF-013 | Ruta nueva cubierta por el certificado | Staging; tenant local3 recién creado | https://mostrador.io/local3 | 1. Abrir la ruta nueva<br>2. Revisar el certificado | Certificado de mostrador.io válido sin advertencias | Funcional feliz | Alta | Sí (script curl) |
| TC-213 | — | RNF-013 | TLS antiguo rechazado y certificado por vencer | Staging | conexiones con TLS 1.0 y 1.1; certificado de prueba con 10 días de vigencia | 1. Conectar con TLS 1.0 y 1.1<br>2. Ejecutar el chequeo de vencimiento | TLS 1.0 y 1.1 rechazados; el chequeo alerta con menos de 14 días de vigencia (umbral propuesto) | Negativa | Media | Sí (script) |
| TC-214 | — | RNF-013 | Conexiones nuevas en 20 tenants | Staging con 20 tenants | k6: 200 VUs con conexión nueva en cada solicitud durante 5 min, HTTPS y HTTP mezclados | 1. Ejecutar el script | p95 < 500 ms; 0 errores de certificado; 100% de HTTP redirigido a HTTPS | Estrés | Media | Sí (k6) |
| TC-215 | — | RNF-014 | Registro y login verifican la contraseña con bcrypt | Entorno local | usuario nuevo con contraseña válida | 1. Registrar el usuario<br>2. Revisar el hash en la base<br>3. Iniciar sesión | Hash bcrypt con costo 10 o mayor; el login con la contraseña correcta funciona | Funcional feliz | Alta | Sí (Jest) |
| TC-216 | — | RNF-014 | El costo del hash se mantiene bajo carga | Staging | k6: 50 registros y logins por segundo durante 2 min | 1. Ejecutar el script<br>2. Revisar el costo de todos los hashes creados | 100% con costo 10 o mayor (no se baja el costo por rendimiento); login con p95 < 500 ms | Estrés | Media | Sí (k6) |
| TC-217 | — | RNF-015 | Repositorio sin secretos en el último commit | Repositorio actual | gitleaks sobre el último commit | 1. Ejecutar gitleaks<br>2. Verificar que .env está ignorado | 0 hallazgos; archivos .env fuera del control de versiones | Funcional feliz | Alta | Sí (gitleaks en CI) |
| TC-218 | — | RNF-015 | Secreto plantado en una rama de prueba | Rama de prueba | clave falsa con formato de clave de API | 1. Commitear la clave<br>2. Abrir un PR | gitleaks falla en CI y bloquea el PR | Negativa | Alta | Sí (gitleaks en CI) |
| TC-219 | — | RNF-015 | 50 secretos falsos en 50 commits | Rama de prueba | 10 tipos de secretos falsos repartidos en 50 commits | 1. Ejecutar gitleaks sobre el historial completo<br>2. Cronometrar | Detecta 50 de 50; el historial se escanea en 5 min o menos (meta propuesta) | Estrés | Media | Sí (gitleaks) |
| TC-220 | — | RNF-016 | Pipeline en verde con cobertura de 70% o más | Suite Jest completa | umbral de cobertura en 70% | 1. Ejecutar jest --coverage en CI | Cobertura de líneas en casos de uso de 70% o más y pipeline en verde | Funcional feliz | Media | Sí (Jest) |
| TC-221 | — | RNF-016 | Un caso de uso sin pruebas hace fallar el pipeline | Rama de prueba | caso de uso nuevo sin ninguna prueba | 1. Agregar el caso de uso<br>2. Ejecutar el pipeline | La cobertura baja de 70%, el pipeline falla y el reporte señala el archivo | Negativa | Media | Sí (Jest) |
| TC-222 | — | RNF-016 | 20 ejecuciones seguidas de la suite | CI | 20 ejecuciones completas de la suite | 1. Ejecutar la suite 20 veces seguidas | 20 de 20 en verde (0 pruebas inestables); cobertura estable con variación de 0,5 puntos o menos; cada ejecución en menos de 10 minutos (meta propuesta) | Estrés | Media | Sí (CI) |
| TC-223 | — | RNF-017 | Log sin formato o con dato sensible | Backend de prueba | línea console.log con "password=1234" | 1. Emitir la línea<br>2. Ejecutar la verificación de logs | La verificación falla por log no JSON o por dato sensible | Negativa | Media | Sí (Jest) |
| TC-224 | — | RNF-017 | 10 000 solicitudes con errores forzados | Staging | k6: 100 VUs, 10 000 solicitudes en 2 min, 5% con errores 500 forzados | 1. Ejecutar el script<br>2. Contar las líneas de log | 100% de las líneas son JSON con requestId y tenantId; el conteo de logs es igual al de solicitudes; 0 contraseñas o tokens | Estrés | Media | Sí (k6, Jest) |
| TC-225 | — | RNF-018 | Misma pantalla de órdenes en Android y web | Builds de APK y web | flujo de listar órdenes | 1. Ejecutar el flujo con Maestro en Android<br>2. Ejecutar el mismo flujo en web con Playwright | Mismo comportamiento y mismos textos en ambas plataformas | Funcional feliz | Media | Sí (Maestro, Playwright) |
| TC-226 | — | RNF-018 | Código compartido bajo 90% hace fallar el chequeo | Rama de prueba | módulos duplicados por plataforma hasta quedar en 85% compartido | 1. Ejecutar el script de medición en CI | El job falla informando 85% < 90% | Negativa | Media | Sí (script CI) |
| TC-227 | — | RNF-018 | 10 builds consecutivos con caché limpia | CI | 10 builds de APK y 10 de web, con caché limpia | 1. Ejecutar los 20 builds seguidos<br>2. Medir cada tiempo | Todos terminan en 30 min o menos; 0 builds fallidos | Estrés | Media | Sí (CI) |
| TC-228 | HU-25 | RF-037 | Pedido dentro del radio | Local con ubicación guardada (RF-036); carrito con productos; permiso de ubicación concedido | ubicación simulada a 20 m del local, precisión 15 m | 1. Confirmar el pedido | 201; orden "generada" guardada; se abre WhatsApp con el mensaje armado | Funcional feliz | Alta | Sí (Playwright con geolocalización simulada; supertest) |
| TC-229 | HU-25 | RF-037 | Pedido fuera del radio | Local con ubicación guardada; carrito con productos | ubicación simulada a 340 m del local, precisión 15 m | 1. Confirmar el pedido<br>2. Ver el mensaje<br>3. Listar órdenes en el backoffice | 403 `OUT_OF_RANGE`; la web muestra "Para hacer el pedido tenés que estar en el local"; no se guarda ninguna orden; el carrito se conserva y se puede reintentar | Negativa | Alta | Sí (Playwright; supertest) |
| TC-230 | HU-25 | RF-037 | Permiso de ubicación denegado o geolocalización no disponible | Local con ubicación guardada; carrito con productos | permiso rechazado; navegador sin Geolocation API | 1. Confirmar el pedido en cada caso | No se envía el pedido; la web explica que necesita la ubicación para pedir desde el local; el carrito se conserva; sin orden guardada | Negativa | Alta | Sí (Playwright) |
| TC-231 | HU-25 | RF-037 | Precisión en el límite: 100 m y 101 m | Local con ubicación guardada; cliente en el local | `accuracy` de 100 y de 101 | 1. POST /public/stores/:slug/orders con cada valor | 100 m se acepta (201); 101 m da 422 `LOCATION_INACCURATE` y no se guarda; la web pide reintentar | Límite | Alta | Sí (supertest; Jest) |
| TC-232 | HU-25 | RF-037 | Distancia en el límite del radio: 100 m y 101 m | Local con ubicación guardada | coordenadas a 100 m y a 101 m del local, precisión 10 m (calculadas con Haversine) | 1. POST con cada coordenada | A 100 m se acepta (201); a 101 m da 403 `OUT_OF_RANGE` y no se guarda | Límite | Alta | Sí (Jest: use case; supertest) |
| TC-233 | HU-25 | RF-037 | Local sin ubicación guardada | Local sin ubicación; carrito con productos | pedido válido con y sin `location` | 1. Confirmar el pedido<br>2. Abrir la configuración del local en el backoffice | 201 en ambos casos (no se verifica ubicación); el backoffice avisa al dueño que los pedidos no están restringidos por ubicación hasta guardarla | Funcional feliz | Media | Sí (supertest; Playwright) |
| TC-234 | HU-25 | RF-037 | Coordenadas ausentes o manipuladas enviadas directo a la API | Local con ubicación guardada; sin pasar por la web | sin `location`; `location` incompleta; latitud 91; coordenadas lejanas | 1. POST con cada cuerpo | Sin `location` o incompleta: 422 `LOCATION_REQUIRED`; latitud fuera de rango: 400; coordenadas lejanas: 403 `OUT_OF_RANGE`; ninguna orden registrada. Limitación conocida: coordenadas falsas que caen dentro del radio se aceptan (el control disuade, no garantiza presencia) | Seguridad | Alta | Sí (supertest) |
| TC-235 | HU-25 | RF-037 | Privacidad: las coordenadas no se guardan ni se registran en logs | Local con ubicación guardada; logs estructurados activos | pedido válido con `location` | 1. Confirmar el pedido<br>2. Revisar `orders` y `order_items` en la base<br>3. Buscar latitud y longitud en los logs | Ninguna columna de la orden contiene las coordenadas; los logs no incluyen latitud, longitud ni precisión del cliente | Seguridad | Alta | Sí (supertest; revisión de logs) |
| TC-236 | HU-25 | RF-037 | Pedidos concurrentes dentro y fuera del radio | Staging; local con ubicación guardada | k6: 100 VUs durante 5 min, 50% con coordenadas fuera del radio | 1. Ejecutar el script<br>2. Contar órdenes guardadas y respuestas 403 | 100% de los pedidos fuera del radio rechazados con 403 y sin orden; 100% de los de dentro guardados; p95 < 500 ms; errores inesperados < 1% | Estrés | Media | Sí (k6) |
| TC-237 | HU-25 | RF-037 | Prueba con GPS real dentro y fuera del local | Celular Android real con GPS; local con ubicación guardada desde el mismo celular (RF-036) | pedido desde el local, desde la vereda a más de 100 m y con ubicación aproximada | 1. Confirmar el pedido en cada lugar<br>2. Repetir con ubicación aproximada (sin precisión alta) | Dentro: orden guardada; a más de 100 m: rechazo con el mensaje de estar en el local; con ubicación aproximada y precisión peor que 100 m: pide reintentar | Funcional feliz | Media | No (manual) |
| TC-238 | HU-09 | RF-014 | Encabezado del menú muestra comercio y local | Tenant UNPILAR con local Cafeteria | menú público del local cafeteria | 1. Abrir el menú<br>2. Ver el subtítulo del encabezado (también en carrito y confirmación) | Subtítulo "UNPILAR · Cafeteria", sin el dominio; el catálogo devuelve `tenant: { name, slug }` (caso de uso cubierto con Jest) | Funcional feliz | Media | Parcial (Jest en caso de uso); encabezado manual |
| TC-239 | HU-13 | RF-020 | Vincular un televisor con código | Sesión del dueño; pantalla Entrada registrada; televisor en `/{tenant}/screen` sin token | código mostrado en el televisor | 1. El televisor pide el código (`POST /player/pairings`)<br>2. El dueño lo tipea en "Vincular TV" (`POST /screens/:id/pair`)<br>3. El televisor consulta su estado | El televisor pasa de `pending` a `paired` con el token de Entrada y empieza a reproducir; recargar `/{tenant}/screen` sigue reproduciendo; la fila se borra al entregar el token. Jest: `screen-pairing.spec.ts` (casos de uso con mocks); el flujo completo queda para supertest/Playwright | Funcional feliz | Alta | Sí (Jest; Playwright pendiente) |
| TC-240 | HU-13 | RF-020 | Código inválido, vencido, ajeno o ya usado | Sesión del dueño; código generado | código inexistente; código de hace más de 10 minutos; código de otro tenant; código ya vinculado | 1. `POST /screens/:id/pair` con cada código | 404 `PAIRING_CODE_INVALID` en todos los casos (mismo mensaje, no revela cuál) y no se vincula nada; se acepta con o sin guion y en minúsculas | Negativa | Alta | Sí (Jest; supertest pendiente) |
| TC-241 | HU-13 | RF-020 | El código solo no entrega el token | Código vinculado a una pantalla | código mostrado en el televisor usado como `claim_secret`; `claim_secret` inventado; `claim_secret` de otro tenant | 1. `GET /player/pairings/:claimSecret` con cada valor<br>2. Repetir con el secreto correcto tras recibir el token | 404 `PAIRING_NOT_FOUND` con el código, el inventado y el de otro tenant; con el secreto correcto el primer pedido da el token y el segundo da 404 (la fila se borró) | Negativa (seguridad) | Alta | Sí (Jest; supertest pendiente) |
| TC-242 | HU-13 | RF-020 | Vencimiento del código a los 10 minutos | Código generado; reloj controlado | código con `expires_at` en el pasado | 1. `GET /player/pairings/:claimSecret`<br>2. `POST /screens/:id/pair` con el código<br>3. Generar un código nuevo | Los dos primeros dan 404; al generar uno nuevo se borran los vencidos del tenant. Manual contra la base: la consulta SQL compara con `now()` | Límite | Media | No (manual); Jest cubre solo el mapeo a 404 |
| TC-243 | HU-13 | RF-020 | Pantalla desactivada no recibe el token | Código vinculado a una pantalla con `is_active = false` | `claim_secret` del televisor | 1. `GET /player/pairings/:claimSecret` | Respuesta `pending` sin token y la fila se conserva; al reactivar la pantalla el televisor recibe el token | Negativa (seguridad) | Media | Sí (Jest; supertest pendiente) |
| TC-244 | HU-13 | RF-020 | Fuerza bruta y secreto no adivinable | Staging | `claim_secret` de 43 caracteres (256 bits); códigos de 6 caracteres (32^6, cerca de 1.07e9) con vigencia de 10 minutos | 1. Generar 10 000 códigos y secretos<br>2. Probar 1 000 códigos al azar contra `POST /screens/:id/pair` | 0 colisiones de `claim_secret`; los códigos al azar no vinculan nada. Pendiente: limitar la tasa de intentos de vinculación (R2) | Estrés (seguridad) | Media | Sí (Jest para generación; k6 pendiente) |
| TC-245 | HU-26 | Sin RF (métricas de ventas) | Ventas del período y comparación con el anterior | Sesión del dueño; script 007 aplicado; hoy en palermo 2 pedidos entregados y 1 cancelado; ayer 1 pedido entregado | rango de hoy, `tz=America/Argentina/Buenos_Aires` | 1. `GET /metrics/orders` con `store_id`, `from`/`to` del día y `tz` | 200; `orders` 2, `revenue` es la suma de los entregados como cadena con dos decimales, `cancelled` 1, `total_orders` 3, `cancellation_rate` "0.3333", `delivery_seconds_avg` solo de los entregados; `previous` mide ayer hasta la misma hora; `by_day`/`by_hour`/`by_origin`/`top_products` solo cuentan ventas. Jest: `get-sales-metrics.use-case.spec.ts` y `postgre-metrics.repository.spec.ts`; los agregados contra base quedan para supertest | Funcional feliz | Alta | Sí (Jest); supertest con base pendiente |
| TC-246 | HU-26 | Sin RF | Zona horaria inválida | Sesión del dueño | `tz` con error de tipeo y `tz` inexistente (`Mars/Olympus`) | 1. `GET /metrics/orders` con cada `tz` | 400 `INVALID_TIME_ZONE` sin consultar la base; un alias IANA válido se acepta. Jest: `get-sales-metrics.use-case.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-247 | HU-26 | Sin RF | Rango inválido y fecha sin offset | Sesión del dueño | `from` igual a `to`; `from` posterior a `to`; rango de 367 días; 366 días exactos; `from` sin hora ni offset (`2026-11-29`); `+hh:mm` sin codificar | 1. `GET /metrics/orders` con cada combinación | 400 `INVALID_RANGE` para los tres primeros; 366 días se acepta; la fecha sin instante completo da 400 de validación; el offset con `+` sin codificar también da 400 (debe viajar como `%2B`). Jest: caso de uso y DTO | Negativa | Alta | Sí (Jest) |
| TC-248 | HU-26 | Sin RF, RNF-012 | Local de otro tenant o no asignado | Empleado de local1 asignado solo a palermo; local1 tiene belgrano; local2 tiene un local | `store_id` de belgrano (no asignado) y de local2 | 1. `GET /metrics/orders` con cada `store_id` | 404 `STORE_NOT_FOUND` en ambos casos, sin cifras de otro local ni de un local no asignado. Jest: caso de uso (`isStoreOfTenant` y `canAccessStore`); el aislamiento en SQL queda para supertest | Seguridad | Alta | Sí (Jest); supertest con base pendiente |
| TC-249 | HU-26 | Sin RF, RNF-012 | Empleado sin `metrics:read` | Empleado sin habilitación individual; dueño habilitado por rol | token de cada uno | 1. `GET /metrics/orders`<br>2. Abrir el backoffice | Empleado: 403 y sin pestaña Ventas; dueño: 200. Jest: `roles/route-permissions.spec.ts` | Seguridad | Alta | Sí (Jest) |
| TC-250 | HU-26 | Sin RF | Habilitar y revocar "Ver métricas" | Dueño; empleado Ana con un local | `enabled` true, repetido, false, repetido | 1. `PUT /employees/:id/metrics` con `true`<br>2. Repetir `true`<br>3. `GET /employees`<br>4. `PUT` con `false`<br>5. Login de Ana | 200 en todas; `permissions` de Ana incluye `metrics:read` y luego queda vacío; no se duplican filas (PK compuesta); Ana ve la pestaña solo con el permiso y al volver a iniciar sesión. Jest: `employees/set-metrics.use-case.spec.ts`; la UI queda manual | Funcional feliz | Media | Sí (Jest); UI manual |
| TC-251 | HU-26 | Sin RF, RNF-003 | Agregados bajo carga | Staging con un local y 100 000 pedidos repartidos en 366 días | k6: 100 VUs durante 5 min sobre `GET /metrics/orders` con una ventana de 30 días | 1. Ejecutar el script<br>2. Revisar las respuestas | p95 < 500 ms y errores < 1%; ninguna respuesta con datos de otro tenant. k6 pendiente: no hay staging | Estrés | Media | No (k6 pendiente) |
| TC-252 | HU-31 | Sin RF | Tema por defecto sin fila | Comercio sin tema guardado | `GET /catalog-theme` | 1. Pedir el tema como dueño | 200 con `draft` igual a `DEFAULT_THEME`, `published: null` y `dirty: false`. Jest: `catalog-theme/theme.spec.ts` y caso de uso con repositorio simulado | Funcional feliz | Alta | Sí (Jest) |
| TC-253 | HU-31 | Sin RF | Editar el borrador y publicar | Sesión del dueño; permiso `catalog_theme:update`; local con productos | paleta "ocean", fuente "sans", categorías "list", tarjeta "compact", fondo "color" | 1. `PUT /catalog-theme/draft`<br>2. `POST /catalog-theme/publish`<br>3. `GET /public/stores/:slug/catalog` | 200; `dirty` pasa de true a false; el catálogo público devuelve `theme` con esos valores y el `ETag` cambia. Jest: casos de uso y caché del catálogo con tema | Funcional feliz | Alta | Sí (Jest; supertest pendiente) |
| TC-254 | HU-31 | Sin RF | Descartar cambios y restablecer el tema | Comercio con tema publicado y borrador distinto | borrador con otra paleta e imagen de banner | 1. `POST /catalog-theme/discard`<br>2. `PUT /catalog-theme/draft` con otra paleta<br>3. `POST /catalog-theme/reset` | El descarte deja `draft` igual a `published` y `dirty: false`; el restablecimiento deja ambas versiones en `NULL`, el catálogo vuelve al tema por defecto y se borran las imágenes del tema que ya no se usan. Jest: casos de uso | Funcional feliz | Media | Sí (Jest) |
| TC-255 | HU-31 | Sin RF | Valores fuera del catálogo cerrado | Sesión del dueño | `palette: "neon"`, `font: "comic"`, `categoryStyle: "tabs"`, `cardVariant: "huge"`, `backgroundType: "video"`; lugar "favicon" | 1. `PUT /catalog-theme/draft` con cada valor<br>2. `PUT` y `DELETE /catalog-theme/draft/images/:place` con un lugar inválido | 400 en todos; el cuerpo de variantes indica el campo rechazado y el lugar inválido responde `INVALID_THEME_PLACE`; no se guarda nada. Jest: `catalog-theme.controller.spec.ts` y DTO | Negativa | Alta | Sí (Jest, supertest) |
| TC-256 | HU-31 | Sin RF, RNF-005 | Imagen del tema inválida, corrupta o demasiado grande | Sesión del dueño | GIF; PNG corrupto; JPG de 5 242 881 bytes; JPG de 5 242 880 bytes | 1. Subir cada archivo a `PUT /catalog-theme/draft/images/:place` | GIF: 415 `UNSUPPORTED_MEDIA_TYPE`; corrupto: 422 `MEDIA_UNREADABLE`; 5 242 881 bytes: 413 `MEDIA_TOO_LARGE`; 5 242 880 bytes: 200. En los errores no cambia el borrador. Jest: controlador con supertest y storage real/simulado | Negativa | Alta | Sí (Jest, supertest) |
| TC-257 | HU-31 | Sin RF, RNF-002 | Medidas exactas por lugar | Sesión del dueño | entrada de 40 × 90 px para cada lugar y de 1000 × 200 px para el banner | 1. Subir una imagen por lugar<br>2. Leer el archivo guardado | logo 256 × 256, banner 1500 × 500, background 720 × 1280; siempre WebP, recorte centrado, ruta `<tenant>/themes/<uuid>.webp` y peso ≤ 600 KB. Jest con `sharp` real | Límite | Media | Sí (Jest) |
| TC-258 | HU-31 | Sin RF, RNF-012 | Autorización y aislamiento del tema | Usuario con `catalog_theme:update` en t1 y sin ese permiso en t2; empleado sin el permiso | endpoints `/catalog-theme`, `X-Tenant-Slug` de t1 y t2 | 1. Llamar sin token<br>2. Llamar con el empleado<br>3. Llamar con el usuario y `X-Tenant-Slug: t2`<br>4. Repetir con permiso en t2 | 401 sin token; 403 con el empleado y con el usuario sin permiso en t2, sin consultar la fila; con permiso en t2 la consulta usa `tenant_id` t2. Jest: `PermissionsGuard`, `route-permissions.spec.ts` y controlador con supertest con guards reales | Seguridad | Alta | Sí (Jest, supertest) |
| TC-259 | HU-31 | Sin RF | Reemplazar una imagen sin romper lo publicado | Comercio con imagen de logo publicada y el mismo logo en el borrador | logo nuevo en el borrador; luego publicar y reemplazar otra vez | 1. Subir un logo al borrador<br>2. Revisar el archivo publicado<br>3. Publicar<br>4. Subir otro logo | El reemplazo del borrador no borra el archivo que usa el publicado; al publicar y volver a reemplazar, el archivo que ya no referencia ninguna versión se borra; si falla la escritura en la base, se borra el archivo nuevo. Jest: casos de uso con storage simulado | Funcional feliz | Media | Sí (Jest) |
| TC-260 | HU-31 | Sin RF | Opciones nuevas del tema: guardar, publicar y ver en el catálogo | Sesión del dueño; permiso `catalog_theme:update` | `palette: "forest"`, `font: "rounded"`, `cardVariant: "grid"`, `buttonShape: "pill"`, `cornerStyle: "marked"`, `headerAlign: "center"`, `logoSize: "large"`, `title: "Pedí en el mostrador"` | 1. `PUT /catalog-theme/draft`<br>2. `POST /catalog-theme/publish`<br>3. `GET /public/stores/:slug/catalog` | 200; el catálogo público devuelve `theme` con los ocho valores y el `ETag` cambia; `Cache-Control: public, max-age=5` no cambia. Jest: controlador, casos de uso y caché del catálogo | Funcional feliz | Alta | Sí (Jest, supertest) |
| TC-261 | HU-31 | Sin RF | Valores nuevos fuera del catálogo y título demasiado largo | Sesión del dueño | `buttonShape: "capsule"`, `cornerStyle: "sharp"`, `headerAlign: "right"`, `logoSize: "huge"`, `title` de 41 caracteres, `title: 42` | `PUT /catalog-theme/draft` con cada valor | 400 en todos; no se guarda nada. Un `title` de exactamente 40 caracteres responde 200. Jest: `catalog-theme.controller.spec.ts` | Negativa | Alta | Sí (Jest, supertest) |
| TC-262 | HU-31 | Sin RF | Normalización del título | Ninguna | `"  Pedí \t\t dos \n pizzas "`; `""`; `"   "`; control U+0000 y U+007F; 40 y 41 caracteres; un emoji en el límite | `normalizeTitle` y `normalizeTheme` | Recorta, colapsa espacios, tabs y saltos a un espacio, quita los caracteres de control; vacío o solo espacios devuelve `¿Qué vas a pedir?`; 40 caracteres se conservan y el resto se trunca sin partir un par sustituto. Jest: `theme.spec.ts` | Límite | Media | Sí (Jest) |
| TC-263 | HU-31 | Sin RF | Retrocompatibilidad: cliente viejo y tema guardado sin campos nuevos | Borrador con `buttonShape: "pill"`, `logoSize: "large"` y `title` propio; tema publicado guardado antes de los campos nuevos | `PUT /catalog-theme/draft` solo con los cinco campos obligatorios; `GET` del tema viejo | 1. Guardar sin los campos nuevos<br>2. Leer el borrador<br>3. Leer el tema viejo | El borrador conserva `buttonShape`, `logoSize` y `title` (con borrador vacío, los defaults); el tema viejo se resuelve con `rounded`, `soft`, `left`, `small` y el título por defecto, sin migración. Jest: casos de uso y `theme.spec.ts` | Funcional feliz | Media | Sí (Jest) |
| TC-264 | HU-31 | Sin RF, RNF-002 | Primera pintura neutra con un solo fetch del catálogo | App móvil/web; comercio con tema publicado distinto del default | abrir el catálogo del local con red lenta | 1. Abrir `/{tenant}/{local}`<br>2. Observar hasta que llegan catálogo, tema y fuente<br>3. Contar los pedidos de catálogo | Hasta que llegan catálogo, tema y fuente se ve el indicador gris neutro (nunca `DEFAULT_THEME`), con `progressbar` y estado ocupado; con "reducir movimiento" queda quieto; se hace un solo pedido de catálogo compartido con el layout. Jest: `spinner-rules.test.ts`, `catalog-load.test.ts`; la primera pintura queda para Playwright/manual | Funcional feliz | Alta | Sí (Jest, reglas puras) |
| TC-265 | HU-31 | Sin RF | Columnas de la grilla según el ancho | Tarjeta `grid` | celular, vista previa del backoffice y web ancho | 1. Calcular las columnas con `catalogColumns` | 2 columnas en celular y en la vista previa; 4 en web ancho; las otras variantes no cambian. Jest: `catalog-rules.test.ts` | Funcional feliz | Media | Sí (Jest) |
| TC-266 | HU-31 | Sin RF, RNF-002 | Carga diferida de fuentes con tope de tiempo | Comercio con fuente `serif` o `rounded`; red lenta o sin red | descarga de Lora o Nunito que tarda más de 3,5 s o falla | 1. Abrir el catálogo con la fuente elegida<br>2. Cortar la red | La fuente se descarga solo si el comercio la eligió; pasado el tope de 3,5 s o ante un error el catálogo se muestra con `classic`; el tema por defecto no descarga fuentes nuevas. Jest: `font-load.test.ts` | Negativa | Media | Sí (Jest) |
| TC-267 | HU-31 | Sin RF | Normalización del título: control, invisibles y espacios | Ninguna | `"a \u0001 b"`; `"Hol​a﻿"`; solo `U+200B` a `U+200D` y `U+FEFF`; `" ​ \u0001 "` | `normalizeTitle` en backend y en mobile | `"a b"` (se quitan los controles antes de colapsar, sin espacios dobles); `"Hola"`; los títulos solo de invisibles o controles devuelven `¿Qué vas a pedir?`. Jest: `theme.spec.ts` (backend) y `theme.test.ts` (mobile), mismos casos | Límite | Media | Sí (Jest) |
| TC-268 | HU-32 | Sin RF | Empleado crea una orden en su local asignado | Empleado con `orders:create` y el local asignado; productos disponibles de precio 1500,00 y 8500,00 | `store_id` del local, 2 × agua y 1 × sándwich, nombre "Ana", nota "Sin hielo" | 1. `POST /orders`<br>2. `GET /orders?store_id=...` | 201 con el siguiente `order_number` del comercio, estado `generada` y total 11500.00 calculado en el servidor; `orders.created_by` = id del empleado y `source_screen_id` nulo; la orden aparece en el listado. Jest: `create-backoffice-order.use-case.spec.ts`; la persistencia real queda para supertest con base | Funcional feliz | Alta | Parcial (Jest con repositorio simulado) |
| TC-269 | HU-32 | Sin RF, RNF-012 | Local inexistente, inactivo, de otro comercio o no asignado | Empleado con `orders:create` sin el local asignado; local de otro tenant; local inactivo | `store_id` de cada caso | 1. `POST /orders` con cada `store_id` | 404 `STORE_NOT_FOUND` uniforme en todos; no se abre la transacción ni se consume un número de orden. Jest: `create-backoffice-order.use-case.spec.ts` | Seguridad | Alta | Sí (Jest) |
| TC-270 | HU-32 | Sin RF, RNF-012 | Usuario sin permiso o sin sesión | Usuario sin `orders:create`; sin token | cuerpo válido | 1. `POST /orders` sin token<br>2. `POST /orders` con un usuario sin el permiso | 401 sin token; 403 sin permiso; no se registra nada. La ruta exige exactamente `orders:create`. Jest: `route-permissions.spec.ts` y `PermissionsGuard` | Seguridad | Alta | Sí (Jest) |
| TC-271 | HU-32 | Sin RF, RNF-001 | Producto no disponible o que no es del local | Un producto con `is_available = false` y otro id inexistente en el local | `items` con ambos productos | 1. `POST /orders` | 409 `PRODUCTS_UNAVAILABLE` con `details` (`unavailable` con nombre, `not_found` sin nombre); no se consume `last_order_number` ni se guarda nada. Jest: `create-backoffice-order.use-case.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-272 | HU-32 | Sin RF | Validación del cuerpo | Empleado con `orders:create` | sin `store_id`; `store_id` no UUID; `items` vacío; cantidad 51; mismo producto repetido; 51 líneas (50 es válido); `source_screen_id` y `total` enviados | 1. `POST /orders` con cada cuerpo | 400 en los seis primeros casos; `source_screen_id` y `total` se descartan y la orden queda con origen nulo y total del servidor. Jest: `create-order.dto.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-273 | HU-32 | Sin RF | Origen `backoffice` en las métricas | Una orden con `created_by`, otra con `source_screen_id` y otra sin ninguno; sesión con `metrics:read` | período con las tres ventas | 1. `GET /metrics/orders` | `by_origin` agrupa `backoffice`, `qr` y `no_qr`; una orden con `created_by` y `source_screen_id` cuenta como `backoffice` (prioridad de `created_by`). Jest: `postgre-metrics.repository.spec.ts` verifica el `CASE` de la consulta; los totales con datos reales quedan para verificación contra la base | Funcional feliz | Media | Parcial (Jest, SQL) |
| TC-274 | HU-32 | Sin RF, RNF-001 | El autopedido público no cambia | Local con número de WhatsApp | cuerpo del autopedido con `source_screen_id` | 1. `POST /public/stores/:storeSlug/orders` | Misma respuesta 201 de siempre, con `whatsapp_parts`; `created_by` queda nulo (el `INSERT` lo recibe como `NULL`). Jest: `create-order.use-case.spec.ts` sin modificaciones y `postgre-order.repository.spec.ts` (parámetro `created_by` nulo) | Funcional feliz | Alta | Sí (Jest) |
| TC-275 | HU-32 | Sin RF | Script 010 idempotente | Base con los scripts 001 a 009 aplicados | `database/scripts/010_orders_created_by.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución del script<br>3. Verificar permiso, otorgamientos y columna | La segunda corrida no cambia nada; `orders:create` existe una sola vez y está otorgado a `root`, `owner` y `employee`; `orders.created_by` es UUID nulo con FK a `users`. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-276 | HU-33 | Sin RF | Leer y cambiar los medios de pago | Sesión del dueño con `payments:manage`; comercio con efectivo activo | `GET /payment-methods`; `PATCH /payment-methods` con `{ "cash": true }` | 1. `GET /payment-methods`<br>2. `PATCH /payment-methods` | `GET` responde `{ cash: { active: true }, mercadopago: { active: false, connection: "none" } }`; el `PATCH` responde 200 con el mismo cuerpo y persiste la configuración. Jest: casos de uso y `postgre-payment.repository.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-277 | HU-33 | Sin RF | No dejar al comercio sin medios | Comercio con efectivo activo y Mercado Pago inactivo | `PATCH /payment-methods` con `{ "cash": false }` | 1. `PATCH /payment-methods` | 409 `AT_LEAST_ONE_PAYMENT_METHOD`; no se actualiza la configuración. Jest: `payment-use-cases.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-278 | HU-33 | Sin RF, RNF-012 | Permisos de los medios de pago | Dueño, root, empleado; comercio de otro tenant | rutas `GET` y `PATCH /payment-methods` | 1. `GET` con el empleado<br>2. `PATCH` con el empleado<br>3. `PATCH` con el dueño y con root<br>4. Repetir con `X-Tenant-Slug` de otro comercio | `GET` exige `orders:read`; `PATCH` exige `payments:manage` (root y owner, no employee); los datos se leen y escriben con el `tenant_id` resuelto. Jest: `route-permissions.spec.ts` y `postgre-payment.repository.spec.ts` | Seguridad | Alta | Sí (Jest); supertest con base pendiente |
| TC-279 | HU-33 | Sin RF | Autopedido con un solo medio ofrecido | Comercio que solo ofrece efectivo | pedido sin `payment_method` | 1. `POST /public/stores/:storeSlug/orders`<br>2. `GET /public/payment-methods` | 201 con `payment: { method: "cash", status: "pendiente" }`; la orden guarda `payment_method = cash` y `payment_status = pendiente`; `offered` es `["cash"]`. Jest: `create-order.use-case.spec.ts` | Funcional feliz | Alta | Sí (Jest); supertest pendiente |
| TC-280 | HU-33 | Sin RF | Varios medios y ninguno elegido | Comercio que ofrece efectivo y Mercado Pago | pedido sin `payment_method` | 1. `POST /public/stores/:storeSlug/orders` | 400 `PAYMENT_METHOD_REQUIRED`; no se registra nada. Jest: `create-order.use-case.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-281 | HU-33 | Sin RF | Medio no ofrecido | Comercio que solo ofrece efectivo | `payment_method: "mercadopago"` | 1. `POST /public/stores/:storeSlug/orders` | 400 `PAYMENT_METHOD_NOT_OFFERED` con `details.payment_method`; no se registra nada. Jest: DTO y caso de uso | Negativa | Alta | Sí (Jest) |
| TC-282 | HU-33 | Sin RF | Cobrar en efectivo | Empleado con `orders:update` y el local asignado; orden con pago pendiente | `POST /orders/:id/payment/cash` | 1. Llamar al endpoint<br>2. `GET /orders/:id` | 200 con la orden completa; `payment.method = cash`, `payment.status = confirmado`, `confirmed_at` y `confirmed_by` con el empleado; el `UPDATE` exige el estado de origen `pendiente`. Jest: caso de uso, repositorio y SQL | Funcional feliz | Alta | Sí (Jest); supertest pendiente |
| TC-283 | HU-33 | Sin RF | Transición de pago repetida o inexistente | Orden ya confirmada; orden anterior con pago `null` | `POST /orders/:id/payment/cash` en cada caso | 1. Confirmar dos veces la primera<br>2. Cobrar la orden anterior | 409 `INVALID_PAYMENT_TRANSITION` con `details.from` (`confirmado` y `null`); el pago no se confirma dos veces. Jest: `payment-status.spec.ts` y `payment-use-cases.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-284 | HU-33 | Sin RF | Cancelar una orden cobrada | Orden con pago `confirmado` | `PATCH /orders/:id/status` con `{ "status": "cancelada" }` | 1. Cancelar<br>2. Revisar el pago y la respuesta | 200; la orden queda `cancelada` y el pago `a_reembolsar`; `refund_amount` trae el total; ambos cambios comparten una transacción (si el pago no se actualiza, se revierte el estado). Jest: `orders-admin.use-cases.spec.ts` con `UNIT_OF_WORK` simulado; la transacción real con base queda pendiente | Funcional feliz | Alta | Parcial (Jest, transacción simulada) |
| TC-285 | HU-33 | Sin RF | Cancelar sin nada que devolver | Orden con pago `pendiente`; orden anterior con pago `null` | `PATCH /orders/:id/status` con `{ "status": "cancelada" }` | 1. Cancelar cada orden | La orden se cancela; el pago queda `pendiente` o `null`, no se marca `a_reembolsar` y `refund_amount` es `null`. Jest: `orders-admin.use-cases.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-286 | HU-33 | Sin RF | Marcar el reembolso | Empleado con `orders:update`; orden cancelada con pago `a_reembolsar` | `POST /orders/:id/payment/refund` | 1. Llamar al endpoint<br>2. `GET /orders/:id` | 200 con la orden completa; `payment.status = reembolsado`, `refunded_at` y `refunded_by` con el empleado. Jest: caso de uso y SQL | Funcional feliz | Alta | Sí (Jest) |
| TC-287 | HU-33 | Sin RF | Reembolso inválido o repetido | Orden con pago `pendiente`; orden ya reembolsada | `POST /orders/:id/payment/refund` | 1. Reembolsar desde `pendiente`<br>2. Reembolsar dos veces | 409 `INVALID_PAYMENT_TRANSITION` con `details.from` correspondiente; no se escribe nada. Jest: `payment-use-cases.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-288 | HU-33 | Sin RF | Órdenes anteriores y filtro por estado de pago | Órdenes con pago `null`, `pendiente` y `a_reembolsar` | `GET /orders` y `GET /orders/:id` | 1. Listar sin filtro<br>2. Listar con `payment_status=a_reembolsar` | Cada orden trae `payment` con los seis campos (o `null` en las anteriores); el filtro agrega `o.payment_status` al `WHERE`. Jest: `postgre-order.repository.spec.ts` | Funcional feliz | Media | Sí (Jest) |
| TC-289 | HU-33 | Sin RF | Métricas de pago | Local con ventas en efectivo, ventas del backoffice sin cobrar, una reembolsada y una a_reembolsar | período con esas órdenes | 1. `GET /metrics/orders` | `by_payment_method` distingue `cash` y `sin_definir` y excluye canceladas y pagos `null`; `refunded_total` suma por `refunded_at` en el período; `pending_refunds` cuenta las `a_reembolsar` del local sin filtro de período; `previous` no cambia. Jest: casos de uso y SQL | Funcional feliz | Media | Parcial (Jest, SQL; totales con base pendientes) |
| TC-290 | HU-33 | Sin RF | Lista pública de medios y WhatsApp | Comercio con efectivo activo y Mercado Pago activo pero sin conexión | `GET /public/payment-methods`; pedido con `cash` | 1. Pedir los medios<br>2. Confirmar el pedido<br>3. Revisar `whatsapp_parts` | `offered` es `["cash"]` (Mercado Pago no conectado no se ofrece); el mensaje agrega `Pago: Efectivo` después de Cliente y Nota, y `Pago: Mercado Pago` con ese medio. Jest: `whatsapp-message.spec.ts` y casos de uso | Funcional feliz | Media | Sí (Jest) |
| TC-291 | HU-33 | Sin RF | Script 011 idempotente | Base con los scripts 001 a 010 aplicados | `database/scripts/011_payments_base.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución<br>3. Verificar columnas, CHECK, índice y permiso | La segunda corrida no cambia nada; `tenants` tiene `cash_enabled` y `mercadopago_enabled` con el CHECK de al menos uno; `orders` tiene los seis campos de pago con sus CHECK y FK; existe `ix_orders_store_payment_status`; `payments:manage` está otorgado a `root` y `owner`. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-292 | HU-33 | Sin RF | Cobrar una orden cancelada | Orden cancelada con el pago pendiente | `POST /orders/:id/payment/cash` | 1. Intentar marcar "Cobrado en efectivo" | 409 `INVALID_PAYMENT_TRANSITION` con `details.from = pendiente`; el `UPDATE` exige `payment_status = 'pendiente' AND status <> 'cancelada'` y el pago queda pendiente. Jest: `postgre-payment.repository.spec.ts` y `payment-use-cases.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-293 | HU-33 | Sin RF | Guardar credenciales sin `MP_TOKENS_KEY` | Backend sin `MP_TOKENS_KEY` válida | `PUT /payment-methods/mercadopago/credentials` | 1. Llamar al endpoint con sesión de dueño | 503 `MERCADOPAGO_NOT_CONFIGURED`; no se persiste nada y el backend sigue atendiendo efectivo. Jest: `save-mercadopago-credentials.use-case.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-294 | HU-33 | Sin RF | Guardar credenciales propias y activar Mercado Pago | `MP_TOKENS_KEY` válida; Mercado Pago responde `users/me` con `id`, `nickname` y `site_id` | `{ "access_token": "APP_USR-..." }` con sesión de dueño (`payments:manage`) | 1. `PUT /payment-methods/mercadopago/credentials` | 200 con `connection: "connected"` y `account: { nickname, site_id }`; el token queda cifrado AES-256-GCM y `mercadopago_enabled = true`; nunca se devuelve ni se loguea. Jest: `save-mercadopago-credentials.use-case.spec.ts`, `mercadopago-client.spec.ts` y `token-cipher.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-295 | HU-33 | Sin RF | Token inválido o revocado | `users/me` responde 400, 401, 403 u otro 4xx (salvo 429) | `{ "access_token": "..." }` inválido | 1. `PUT /payment-methods/mercadopago/credentials` | 400 `MP_INVALID_CREDENTIALS`; no se persiste nada. Jest: `save-mercadopago-credentials.use-case.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-296 | HU-33 | Sin RF | Mercado Pago caído al guardar | `users/me` responde 429, 5xx o error de red | `{ "access_token": "..." }` | 1. `PUT /payment-methods/mercadopago/credentials` | 502 `MERCADOPAGO_UNAVAILABLE`; no se persiste nada. Jest: `save-mercadopago-credentials.use-case.spec.ts` y `mercadopago-client.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-297 | HU-33 | Sin RF | Cuenta ya vinculada a otro comercio | `user_id` de Mercado Pago ya presente en otro tenant | `{ "access_token": "..." }` del comercio B | 1. `PUT /payment-methods/mercadopago/credentials` | 409 `MP_ACCOUNT_ALREADY_LINKED` por pre-chequeo y por unique `uq_mercadopago_mp_user_id` (23505); no se modifica ninguna conexión. Jest: `save-mercadopago-credentials.use-case.spec.ts` | Negativa | Alta | Sí (Jest) |
| TC-298 | HU-33 | Sin RF | Recargar credenciales y conservar el webhook secret | Conexión existente con `webhook_secret_enc` guardado | Re-`PUT` sin `webhook_secret`; re-`PUT` con `webhook_secret` | 1. Recargar sin secreto<br>2. Recargar con secreto | Sin secreto se conserva el guardado (PP9); con secreto se reemplaza; en ambos casos la conexión sigue `connected` y el token se reemplaza. Jest: `save-mercadopago-credentials.use-case.spec.ts` y `postgre-mercadopago-connection.repository.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-299 | HU-33 | Sin RF | Activar o desactivar Mercado Pago desde la configuración | Dueño con `payments:manage`; Mercado Pago conectado | `PATCH {cash:true,mercadopago:true}`, `{cash:true,mercadopago:false}` y `{cash:false,mercadopago:false}` | 1. `PATCH /payment-methods` con cada cuerpo | `true` → 400 `MERCADOPAGO_REQUIRES_CREDENTIALS`; `false` borra conexión y credenciales y deja `connection: "none"` con `account: null` (D11); apagar ambos medios → 409 `AT_LEAST_ONE_PAYMENT_METHOD`. Jest: `payment-use-cases.spec.ts`, `payment-methods.dto.spec.ts` y `postgre-payment.repository.spec.ts` | Negativa | Media | Sí (Jest) |
| TC-300 | HU-33 | Sin RF | Estado de la conexión y cuenta mostrada | Comercios sin credenciales, conectado y desconectado; Mercado Pago activo | `GET /payment-methods` y `GET /public/payment-methods` | 1. Leer la configuración de cada comercio<br>2. Leer los medios públicos | `connection` distingue `none`, `connected` y `disconnected`; `account` es `null` en `none` y trae `nickname`/`site_id` en los demás; nunca devuelve `access_token` ni `webhook_secret`; el público ofrece `mercadopago` solo si está activo y conectado. Jest: `payment-use-cases.spec.ts` y `postgre-payment.repository.spec.ts` | Funcional feliz | Media | Sí (Jest) |
| TC-301 | HU-33 | Sin RF | Usar el token sin refresh | Conexión conectada, desconectada y sin fila | `getAccessToken`; `markDisconnected` | 1. Pedir el token en cada estado<br>2. Marcar desconectada | Descifra y devuelve si está `connected`; 409 `MERCADOPAGO_NOT_CONNECTED` sin fila y `MP_DISCONNECTED` si está desconectada; `markDisconnected` persiste el estado en una transacción; no hay renovación por tiempo. Jest: `mercadopago-token-provider.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-302 | HU-33 | Sin RF | Formulario de credenciales en web y nativo | Dueño en el backoffice web y en la app Android | Pantalla Medios de pago con `connection: "none"` | 1. Abrir Medios en web<br>2. Abrir Medios en Android<br>3. Guardar credenciales | Ambos muestran el formulario con Access Token enmascarado, webhook secret opcional, el aviso de usar credenciales de producción y **Guardar credenciales**; al guardar queda "Cuenta conectada: `<nickname>`". No automatizado: requiere dos plataformas | UI | Media | No (manual) |
| TC-303 | HU-33 | Sin RF | Autopedido sin medios ofrecidos | Mercado Pago activo pero desconectado y efectivo apagado | Pedido sin `payment_method` y pedido con `payment_method` | 1. `POST /public/stores/:storeSlug/orders` en cada caso | 201 con `payment: { "method": null, "status": "pendiente" }`; se guarda `payment_method` NULL y se ignora el enviado (P1); el WhatsApp omite la línea `Pago`. Jest: `create-order.use-case.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-304 | HU-33 | Sin RF | Script 012 idempotente | Base con los scripts 001 a 011 aplicados | `database/scripts/012_mercadopago_connection.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución<br>3. Verificar tabla, unique y CHECK | La segunda corrida no cambia nada; existe `mercadopago_connections` con la constraint `uq_mercadopago_mp_user_id`, la unique sola sobre `mp_user_id`, el CHECK de `status` y las columnas `webhook_secret_enc`, `mp_nickname` y `mp_site_id`, todo comentado; no existe una tabla auxiliar de estados de autorización. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-305 | HU-33 | Sin RF | Recargar y desactivar desde el backoffice | Comercio `connected` y comercio `disconnected` | Pantalla Medios de pago | 1. Abrir Medios<br>2. Recargar credenciales<br>3. Desactivar | `connected` muestra **Recargar credenciales**; `disconnected` muestra el aviso, **Recargar credenciales** y **Desactivar**; desactivar borra la conexión y el medio deja de ofrecerse. No automatizado: requiere UI | UI | Media | No (manual) |
| TC-306 | HU-34 | Sin RF | Asignar y reemplazar las etiquetas de un producto | Dueño con `products:update`; producto con `sin_tacc`; lista cerrada de seis etiquetas | `PATCH /products/:id` con `tags: ["vegano", "sin_tacc"]` y luego con `tags: []` | 200 con `tags` ordenado por `sort_order` (`["sin_tacc", "vegano"]`); el segundo PATCH deja el producto sin etiquetas; el conjunto se reemplaza completo dentro de la transacción del producto. Jest: casos de uso con repositorio simulado; la transacción real queda para supertest con base | Funcional feliz | Alta | Parcial (Jest con repositorio simulado) |
| TC-307 | HU-34 | Sin RF | Etiquetas inválidas en el alta y la edición | Lista cerrada de etiquetas con una inactiva (`retirada`); producto con `retirada` asignada en otro caso | código desconocido, inactivo nuevo, repetido y seis etiquetas | 1. `POST`/`PATCH` con cada conjunto | 400 `TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED` y `TOO_MANY_TAGS` con `details`; no se escribe nada; una etiqueta inactiva ya asignada se conserva y se puede quitar, pero no volver a agregar. Jest: `product-tag.spec.ts` y casos de uso | Negativa | Alta | Sí (Jest) |
| TC-308 | HU-34 | Sin RF, RNF-012 | Límite y concurrencia del conjunto de etiquetas | Producto con 5 etiquetas; dos ediciones simultáneas del mismo producto | 6 etiquetas; dos reemplazos a la vez | 5 se acepta y la sexta responde 400 `TOO_MANY_TAGS`; la PK compuesta y la transacción impiden duplicados y el último escritor deja el conjunto completo (verificación manual). Jest: límite en `validateTagCodes` | Estrés | Media | Parcial (Jest para el límite; concurrencia manual) |
| TC-309 | HU-34 | Sin RF, RNF-002 | Mapa de etiquetas y ETag del catálogo público | Producto con `sin_tacc` y `vegano`; etiquetas de la lista sin usar | `GET /public/stores/:storeSlug/catalog` antes y después de cambiar las etiquetas | `tags` por producto ordenado por `sort_order` y mapa raíz solo con los códigos usados (`label`, `icon`, `color`); `{}` y `[]` sin etiquetas; el `ETag` cambia y `Cache-Control: public, max-age=5`, `Vary` y el 304 se mantienen. Jest: caso de uso y caché del catálogo | Funcional feliz | Alta | Sí (Jest) |
| TC-310 | HU-34 | Sin RF | Script 014 idempotente y migración de Sin TACC | Base con los scripts 001 a 013 aplicados y productos con `gluten_free` | `database/scripts/014_product_tags.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución del script<br>3. Revisar `tags`, `product_tags` y `products` | La segunda corrida no cambia nada; existen `tags` con las seis etiquetas y `product_tags` con PK compuesta e `ix_product_tags_tag`; los productos con `gluten_free = true` quedan con `sin_tacc`; la columna `gluten_free` ya no existe. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-311 | HU-35 | Sin RF | Franjas válidas de producto y categoría | Dueño con `products:update` y `categories:update`; producto y categoría sin franjas | `PATCH /products/:id` con dos franjas y luego otras; `PATCH /categories/:id` con franjas y luego `[]` | 1. `POST /products` con `slots`<br>2. `PATCH` con otro conjunto<br>3. `PATCH /categories/:id` con franjas<br>4. `PATCH` con `[]` | 201/200 con `slots` ordenadas por `days`, `start`, `end`; `POST` sin `slots` equivale a `[]`; en `PATCH` ausente deja las actuales y `[]` las quita; el conjunto se reemplaza en la misma transacción del dueño; `24:00` se devuelve como `"24:00"`. Jest: casos de uso y repositorios con manager simulado; la transacción real queda para supertest con base | Funcional feliz | Alta | Parcial (Jest con repositorios simulados) |
| TC-312 | HU-35 | Sin RF | Franjas inválidas, solape y tope | Producto y categoría existentes; lista de franjas de prueba | `days` 0 y 128; `"8:00"`; campo faltante; `end` igual o anterior a `start`; 20:00–02:00 en un solo tramo; dos franjas solapadas; 51 franjas; `slots: null` en `PATCH` | 1. Enviar cada conjunto en `POST`/`PATCH /products` y `PATCH /categories/:id` | Forma inválida (`days` 0 o 128, `"8:00"`, campo faltante, 51 franjas) → 400 de validación sin `code`; con forma válida, `end` igual o anterior a `start` o nocturna en un solo tramo → 422 `INVALID_SLOT`; solape → 422 `SLOT_OVERLAP` con `details.slots: [i, j]`; `slots: null` en `PATCH` → 400. No se escribe nada. Jest: `shared/schedule.spec.ts` y casos de uso | Negativa | Alta | Sí (Jest) |
| TC-313 | HU-35 | Sin RF | `24:00` y bordes `[start, end)` | Reloj fijo y zona fija; franja 08:00–12:00 y franja 20:00–24:00; par nocturno | 07:59, 08:00, 11:59, 12:00; 23:59 y 00:00 del día siguiente; cambio de día; franja nocturna en dos tramos | 1. Evaluar cada instante con la regla de disponibilidad | 08:00 está dentro y 12:00 fuera (fin exclusivo); una franja 20:00–24:00 cubre 23:59 y no el 00:00 siguiente; la franja de un día no aplica al día siguiente; el par nocturno cubre 23:30 y 01:00 con días rotados; `24:00` se rechaza como `start`. Jest: `shared/schedule.spec.ts`, `availability.spec.ts` y el espejo mobile | Límite | Alta | Sí (Jest) |
| TC-314 | HU-35 | Sin RF | Combinación categoría ∩ producto, zona y DST | Reloj fijo; matriz de franjas de categoría y producto; zona distinta a la del servidor; zona con DST | instantes dentro, fuera y en los bordes; `America/New_York` en el cambio de hora | 1. Evaluar la matriz con la regla de combinación | `is_available = false` bloquea siempre; sin franjas en ninguna capa es siempre disponible; la categoría restringe a sus productos; con ambas capas se exige la intersección; el mismo instante cae distinto en otra zona IANA (se evalúa con la zona del local, no con la del servidor); el cambio de DST de primavera/otoño se resuelve con `Intl` sin lógica propia. Jest: `shared/availability.spec.ts` y espejo mobile | Funcional feliz | Alta | Sí (Jest) |
| TC-315 | HU-35 | Sin RF | Pedido fuera de horario (pública y backoffice) | Reloj fijo; producto habilitado fuera de su franja; producto dentro de franja | `POST /public/stores/:storeSlug/orders` y `POST /orders` con y sin franja vigente | 1. Confirmar fuera de la franja<br>2. Confirmar dentro de la franja | 409 `PRODUCTS_UNAVAILABLE` con `details[].reason: "out_of_schedule"` y `name`; no se guarda nada ni se consume número; dentro de franja 201 con total recalculado; el autopedido deja el carrito intacto y el mensaje nombra el horario; el backoffice depura por disponibilidad efectiva. Jest: `place-order.spec.ts`, `create-order.use-case.spec.ts` y `create-backoffice-order.use-case.spec.ts`; el carrito intacto en UI queda manual | Negativa | Alta | Parcial (Jest + manual) |
| TC-316 | HU-35 | Sin RF, RNF-002 | Catálogo público estable en el tiempo | Producto y categoría con franjas; local con zona; tema publicado | dos llamadas con relojes distintos; luego cambiar una franja | 1. `GET /public/stores/:storeSlug/catalog`<br>2. Repetir con otro reloj<br>3. Cambiar `slots` y repetir | Incluye `store.timezone`, `slots` por categoría y producto y ningún campo de tiempo; dos llamadas con el mismo cuerpo devuelven el mismo `ETag` (el payload no depende del reloj); el `ETag` cambia cuando cambia el cuerpo; `Cache-Control: public, max-age=5`, `Vary` y el 304 se mantienen; las franjas se leen en dos consultas por lote (sin N+1). Jest: caso de uso y `public-catalog-cache.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-317 | HU-35 | Sin RF | Zona horaria del local | Dueño con `stores:update`; empleado del local | `timezone` válida y `"Invalid/Zone"` | 1. `PATCH /stores/:id` con cada valor<br>2. `GET /stores/:id`<br>3. Editar desde Ajustes | 200 con `timezone`; 400 `INVALID_TIME_ZONE` sin tocar la base; `GET` la devuelve; empleado 403; Ajustes ofrece el selector con búsqueda y "Usar zona del dispositivo"; si `GET /stores/:id` falla, el backoffice evalúa con `America/Argentina/Buenos_Aires`. Jest: caso de uso; UI manual | Funcional feliz | Media | Parcial (Jest + manual) |
| TC-318 | HU-35 | Sin RF | Backoffice: horarios, badge y keepOrderable | Dueño; producto con franjas vigentes y fuera de ellas; categoría con franjas | tab Catálogo y editor de producto | 1. Abrir el producto y cargar horarios<br>2. Abrir el editor de categoría<br>3. Mirar el listado y el alta de órdenes | Sección "Horarios" con alta/quita, atajo "Termina al día siguiente" y aviso de solape; editor de categoría (nombre + franjas) desde el tab; badge "Fuera de horario" solo informativo, recalculado cada 60 s y al volver a la app, con el toggle y el filtro "Solo disponibles" conservando su significado manual; `keepOrderable` y el catálogo del alta de órdenes usan disponibilidad efectiva. Jest: `admin-order-rules.test.ts`; UI manual | UI | Media | Parcial (Jest + manual) |
| TC-319 | HU-35 | Sin RF | Autopedido: deshabilitado, carrito y aviso de intersección | Catálogo con franjas; producto que sale de horario con el carrito armado; producto con intersección vacía | abrir catálogo, hoja de detalle y carrito | 1. Abrir el catálogo fuera de horario<br>2. Abrir la hoja del producto<br>3. Ir al carrito | Tarjeta y hoja deshabilitadas con "Disponible de X a Y" (ventana efectiva producto ∩ categoría; "No disponible por ahora" si la intersección es vacía); la categoría fuera de horario se ve atenuada pero es navegable; "Continuar"/"Confirmar" se bloquean hasta quitar las líneas fuera de horario; la vista previa del tema hereda el estado; el editor de producto avisa (no bloquea) cuando las franjas no intersectan las de la categoría. Jest: `catalog-availability.test.ts`, `cart-availability.test.ts` y `availability-rules.test.ts`; visual a 360 px manual | UI | Media | Parcial (Jest + manual) |
| TC-320 | HU-35 | Sin RF, RNF-003 | Estrés de franjas y bordes de horario | 200 productos con franjas; pedidos en los bordes de apertura y cierre | k6 con TC-143 extendido a catálogo con franjas y pedidos en el borde | 1. Correr el escenario con 50 VUs<br>2. Revisar p95 y errores | p95 < 500 ms y errores < 1% en catálogo y pedidos; el catálogo mantiene las consultas por lote sin N+1; 50 franjas por dueño es el máximo probado. Pendiente de ejecución: no hay staging ni base local | Estrés | Media | No (manual/k6 pendiente) |
| TC-321 | HU-35 | Sin RF | Script 015 idempotente | Base con los scripts 001 a 014 aplicados; productos y categorías con y sin franjas; semilla de desarrollo | `database/scripts/015_availability_slots.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución<br>3. Revisar `stores`, las dos tablas de franjas, índices y comentarios | La segunda corrida no cambia nada; `stores.timezone` queda con el default en las filas existentes; las tablas tienen el CHECK de `days`/`end > start`, FK `ON DELETE CASCADE`, índice por dueño y comentarios; los checksums de `001`–`014` quedan intactos; la semilla sigue funcionando. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-322 | HU-36 | Sin RF, RNF-012 | Precios condicionados válidos y reemplazo del conjunto | Dueño con `products:create` y `products:update`; producto con solo el base | `POST`/`PATCH /products` con base + condicionados y luego `prices: []` | 1. `POST` con un condicionado por fechas y otro por horario<br>2. `PATCH` con otro conjunto<br>3. `PATCH` con `[]`<br>4. Intentar editar un producto de otro tenant | 201/200 con `prices` normalizado (las cuatro claves) y en orden canónico; `POST` sin `prices` o con `null` equivale a `[]`; en `PATCH` ausente no cambia y `[]` deja solo el base; el reemplazo de precios y franjas es atómico dentro de la transacción del producto; un producto de otro tenant responde 404. Jest: `price-dto.spec.ts`, casos de uso y repositorio con manager simulado; la transacción real queda para supertest con base | Funcional feliz | Alta | Parcial (Jest + repositorio simulado) |
| TC-323 | HU-36 | Sin RF | Forma, monto, fechas y topes de `prices` | Producto existente; precios de prueba | `amount` `"abc"`, `"1.234"`, `"0"`; `from` `"2026-02-30"`, `"30/02/2026"`, `"2026-2-3"`; 21 precios; 11 franjas en un precio; franja con `days` 0 o hora `"8:00"`; `prices: null` en `PATCH` | 1. Enviar cada cuerpo en `POST`/`PATCH /products` | Forma, fecha inexistente, monto malformado y topes → 400 de validación sin `code`; monto `0` → 400 por `assertPositivePrice`; `prices: null` en `PATCH` → 400; `prices: null` en `POST` se acepta como `[]`; no se escribe nada. Jest: `price-dto.spec.ts` y casos de uso | Negativa | Alta | Parcial (Jest; el monto 0 se verifica por código) |
| TC-324 | HU-36 | Sin RF | Condicionado sin fechas ni franjas o `from > to` | Lista de precios de prueba | `{ amount }` sin fechas ni franjas; `from` posterior a `to`; `from == to` | 1. Enviar cada conjunto en `POST`/`PATCH /products` | 422 `INVALID_PRICE` con `details.price_index` apuntando al precio; `from == to` se acepta como un solo día inclusivo; no se escribe nada. Jest: `shared/pricing.spec.ts`, `products.use-cases.spec.ts` y el espejo `price-rules.test.ts` | Negativa | Alta | Sí (Jest) |
| TC-325 | HU-36 | Sin RF | Solape entre precios condicionados | Dos precios con fechas que se cruzan; un precio de todo el día y un happy hour; franjas contiguas | `PRICE_OVERLAP` y casos que no deben solapar | 1. Enviar el par que se cruza<br>2. Enviar fechas disjuntas<br>3. Enviar franjas contiguas 12:00–15:00 y 15:00–18:00 | 422 `PRICE_OVERLAP` con `details.prices: [i, j]` del primer par; un precio `slots: []` cuyas fechas se cruzan con otro solapa siempre; fechas disjuntas no solapan; franjas contiguas no solapan. Jest: `pricing.spec.ts`, casos de uso y espejo mobile | Negativa | Alta | Sí (Jest) |
| TC-326 | HU-36 | Sin RF | Límite de precios, franjas por precio y solape interno | Producto existente; listas en el borde y fuera del borde | 20 vs 21 precios; 10 vs 11 franjas; dos franjas solapadas dentro de un precio; `end <= start` | 1. Enviar cada conjunto en `POST`/`PATCH /products` | 20 precios y 10 franjas se aceptan; 21 y 11 responden 400 de validación; dos franjas solapadas dentro de un precio → 422 `SLOT_OVERLAP` con `details.slots` y `details.price_index`; `end <= start` → 422 `INVALID_SLOT` con `details.price_index`. Jest: `price-dto.spec.ts`, `pricing.spec.ts` y casos de uso | Límite | Alta | Sí (Jest) |
| TC-327 | HU-36 | Sin RF | Regla de precio vigente en los bordes | Reloj fijo; zona del local distinta de UTC y con DST; precios abiertos, vencidos y futuros; franjas `24:00` y nocturnas | instantes antes, en y después de cada borde | 1. Evaluar el vigente con cada instante | Sin condicionado aplicable se cobra el base; fechas inclusivas `[from, to]`, incluido `from == to`; abiertos por un lado; un vencido nunca aplica y uno futuro todavía no; el cambio de día local distinto de UTC elige el precio correcto; `[start, end)` con `24:00` y la franja nocturna en dos tramos; DST resuelto con `Intl`. Jest: `shared/pricing.spec.ts`, `place-order.spec.ts` y el espejo mobile | Límite | Alta | Sí (Jest) |
| TC-328 | HU-36 | Sin RF, RNF-001 | Pedido con el precio vigente (pública y backoffice) | Reloj fijo; producto con condicionado vigente y producto sin condicionado; body con precios | `POST /public/stores/:storeSlug/orders` y `POST /orders` | 1. Confirmar con un condicionado vigente<br>2. Confirmar sin condicionado aplicable<br>3. Enviar `price`/`total` en el body | 201 con `unit_price` igual al condicionado vigente o al base; el `line_total` y el `total` se recalculan en centavos enteros; los precios del body se descartan; un cambio de precio no bloquea el alta (no hay 409 de precio); WhatsApp, Mercado Pago y métricas siguen usando el snapshot. Jest: `place-order.spec.ts`, `create-order.use-case.spec.ts` y `create-backoffice-order.use-case.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-329 | HU-36 | Sin RF, RNF-002 | Catálogo público con precios y ETag | Producto con precios vencidos, vigentes y futuros; tema publicado | dos llamadas con relojes distintos; luego editar un precio | 1. `GET /public/stores/:storeSlug/catalog`<br>2. Repetir con otro reloj<br>3. Cambiar un precio y repetir | Cada producto incluye `prices` normalizados y en orden canónico, **sin** filtrar vencidos ni futuros y sin campos de tiempo; el mismo cuerpo devuelve el mismo `ETag` al avanzar el reloj; el `ETag` cambia al editar un precio; `Cache-Control: public, max-age=5`, `Vary` y el 304 se mantienen; los precios se leen en dos consultas por lote (sin N+1). Jest: `get-public-catalog.use-case.spec.ts` y `public-catalog-cache.spec.ts` | Funcional feliz | Alta | Sí (Jest) |
| TC-330 | HU-36 | Sin RF, RNF-012 | Concurrencia de la edición con `FOR UPDATE` | Producto con precios, franjas y etiquetas; dos sesiones de edición | dos `PATCH` simultáneos del mismo producto; un `PATCH` que solo cambia etiquetas; producto de otro tenant | 1. Abrir dos transacciones de edición<br>2. Confirmar ambas<br>3. Repetir con un solo cambio de etiquetas | `update` bloquea la fila del producto con `SELECT ... FOR UPDATE` antes de reemplazar; la segunda edición espera y deja su conjunto completo, sin unión de ambos; el lock cubre también franjas y etiquetas de F2; si la fila no existe o es de otro tenant no escribe y responde 404. Jest: `postgre-product.repository.spec.ts` (manager simulado); la concurrencia real queda manual | Estrés | Media | Parcial (Jest + manual) |
| TC-331 | HU-36 | Sin RF | Script 016 idempotente | Base con los scripts 001 a 015 aplicados; productos con y sin precios condicionados; semilla de desarrollo | `database/scripts/016_product_prices.sql` | 1. `npm run db:apply`<br>2. Repetir la ejecución<br>3. Revisar las dos tablas, índices, CHECKs y comentarios | La segunda corrida no cambia nada; existen `product_prices` y `product_price_slots` con sus CHECK, FK `ON DELETE CASCADE`, FK de tenant sin cascade, índice por dueño y comentarios; los checksums de `001`–`015` y `products.price` quedan intactos; la semilla sigue funcionando. No ejecutado todavía: requiere base | Funcional feliz | Media | No (manual) |
| TC-332 | HU-36 | Sin RF | Contrato con backend y base reales | Backend levantado sobre base migrada; producto de otro tenant; pedido con condicionado vigente | endpoints reales de productos, catálogo y pedidos | 1. `POST`/`PATCH /products` con `prices`<br>2. `GET /products/:id`<br>3. `GET /public/.../catalog`<br>4. `POST` de pedido<br>5. Borrar el producto | Respuestas reales con `prices` y `unit_price` vigente; errores 400/422 con los `code` y `details` documentados; producto de otro tenant 404 (RNF-012); borrar el producto borra sus precios y franjas por `CASCADE`; supertest con base sigue pendiente. No ejecutado todavía: requiere base | Funcional feliz | Alta | No (manual) |
| TC-333 | HU-36 | Sin RF, RNF-007 | Editor de precios, widget de fecha y autopedido | Dueño en web y Android; producto con precios vencidos, vigentes y futuros; carrito persistido | editor de producto, autopedido a 360 px, widget de fecha en dispositivo | 1. Cargar precios, fechas y franjas en el editor<br>2. Revisar el badge "Vencido" y los avisos locales<br>3. Abrir el autopedido a 360 px con precios que cambian<br>4. Reabrir con carrito persistido | Sección "Precios" con alta/quita, monto, fechas y franjas; validación local bloquea "Guardar" con "Dos precios se superponen", "cada precio necesita fechas u horarios" y "la fecha de inicio es posterior a la de fin"; badge "Vencido" con la zona del local; en web usa `<input type="date">` y en nativo tres campos DD/MM/AAAA con fecha parcial inválida; tarjeta, hoja, carrito y confirm muestran el vigente, el carrito persistido reevalúa `priceCents` y Confirmar no se bloquea por cambio de precio; a 360 px no hay scroll horizontal. Jest: `date-field.test.ts`, `product-rules.test.ts`, `price-rules.test.ts` y `cart-rules.test.ts`; visual y widget nativo manuales | UI | Media | Parcial (Jest + manual) |

### Resumen

| Tipo | Casos |
| --- | --- |
| Funcional feliz | 114 |
| Negativa | 96 |
| Estrés | 59 |
| Límite | 31 |
| Seguridad | 20 |
| Performance | 4 |
| UI | 9 |
| **Total** | **333** |

Casos por release (según el requerimiento al que pertenece cada caso; un caso que cubre requerimientos de ambos releases cuenta como R1):

| Release | Casos | Funcional feliz | Negativa | Estrés | Límite | Seguridad | Performance | UI |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | 172 | 51 | 49 | 38 | 19 | 11 | 1 | 3 |
| R2 | 103 | 34 | 29 | 18 | 9 | 8 | 3 | 2 |
| Posterior al MVP (HU-33) | 30 | 16 | 12 | 0 | 0 | 1 | 0 | 1 |
| Catálogo avanzado F1 (HU-34) | 5 | 3 | 1 | 1 | 0 | 0 | 0 | 0 |
| Catálogo avanzado F2 (HU-35) | 11 | 5 | 2 | 1 | 1 | 0 | 0 | 2 |
| Catálogo avanzado F3 (HU-36) | 12 | 5 | 3 | 1 | 2 | 0 | 0 | 1 |
| **Total** | **333** | **114** | **96** | **59** | **31** | **20** | **4** | **9** |

- Prioridad: Alta 190, Media 135, Baja 8 (incluye TC-260 a TC-267 de HU-31, TC-268 a TC-275 de HU-32, TC-276 a TC-305 de HU-33, TC-306 a TC-310 de HU-34, TC-311 a TC-321 de HU-35 y TC-322 a TC-333 de HU-36).
- Automatizados (total o parcialmente): 307 de 333; manuales: 26.
- Casos por historia: hasta 30 (ver la RTM para el detalle).
- Cada uno de los 35 RF (RF-001 a RF-035) y los 18 RNF tiene al menos un caso Funcional feliz, uno Negativa y uno Estrés (53 requerimientos, 159 combinaciones mínimas). Ver "Cobertura mínima de tres casos por requerimiento" en la RTM. Los 7 casos de HU-26, los 16 de HU-31, los 8 de HU-32, los 30 de HU-33, los 5 de HU-34, los 11 de HU-35 y los 12 de HU-36 quedan fuera de ese conteo porque esas historias todavía no tienen RF.


## Matriz de trazabilidad de requisitos (RTM)

La matriz es bidireccional:

- **Hacia adelante** (historia o requisito → caso de prueba): mide cobertura. Un requisito sin caso es un hueco de cobertura.
- **Hacia atrás** (defecto → caso → requisito): sirve para el análisis de causa raíz. Dado un defecto se sabe qué caso lo encontró y qué requisito incumple.

La columna Release (R1 o R2) coincide con la del xlsx de requerimientos. Nota: RNF-005 sigue en R2, pero los límites de tamaño se validan en R1 como parte de RF-012 y RF-018 (casos compartidos TC-033, TC-034, TC-054, TC-055 y TC-056); sus casos formales propios, estrés incluido, son R2. Las columnas Feliz, Negativa y Estrés listan los casos de cada tipo; cada requerimiento debe tener al menos uno en las tres. Estado de ejecución inicial: "Pendiente" (todavía no se ejecutó ningún caso nuevo). El ID de defecto se completa al registrar un defecto (ver Gestión de defectos y depuración).

| ID historia/requisito | Descripción | Release | Criterio de aceptación | ID caso de prueba | Tipo de prueba | Feliz | Negativa | Estrés | Estado de ejecución | ID defecto | Estado defecto |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HU-01 / RF-001 | Tenant con slug único | R1 | Alta exitosa; slug reservado; slug duplicado (HU-01) | TC-001, TC-002, TC-003, TC-004, TC-129 | Funcional feliz, Negativa, Estrés, Límite | TC-001 | TC-002, TC-003 | TC-129 | Pendiente | — | — |
| HU-02 / RF-002 | Resolución de tenant por ruta | R1 | Ruta existente; tenant no encontrado (HU-02) | TC-008, TC-009, TC-010, TC-130 | Funcional feliz, Negativa, Estrés | TC-008 | TC-009, TC-010 | TC-130 | Pendiente | — | — |
| HU-03 / RF-003 | Gestión de locales | R1 | Crear local; local desactivado (HU-03) | TC-011, TC-014, TC-015, TC-131 | Funcional feliz, Negativa, Estrés | TC-011, TC-015 | TC-014 | TC-131 | Parcial: lectura y edición de locales (#79) cubiertas con Jest en caso de uso (mocks); supertest pendiente | — | — |
| HU-03 / RF-004 | Slug de local y URL de self-order | R1 | Local accesible por slug; slug de local duplicado (HU-03) | TC-011, TC-012, TC-013, TC-132 | Funcional feliz, Negativa, Estrés | TC-011, TC-013 | TC-012 | TC-132 | Pendiente | — | — |
| HU-04 / RF-005 | Autenticación con JWT | R1 | Credenciales válidas; credenciales inválidas; token vencido (HU-04) | TC-016, TC-017, TC-018, TC-133 | Funcional feliz, Negativa, Estrés | TC-016 | TC-017, TC-018 | TC-133 | Pendiente | — | — |
| HU-04 / RF-006 | Guard global y rutas públicas | R1 | Ruta pública sin sesión (HU-04) | TC-019, TC-020, TC-134, TC-135 | Funcional feliz, Negativa, Estrés, Seguridad | TC-019 | TC-134 | TC-135 | Pendiente | — | — |
| HU-05 / RF-007 | Roles y permisos desde la base | R1 | Acción sin permiso (HU-05) | TC-023, TC-025, TC-136, TC-137 | Funcional feliz, Negativa, Estrés, Seguridad | TC-136 | TC-023 | TC-137 | Pendiente | — | — |
| HU-05 / RF-008 | Gestión de empleados | R2 | Alta de empleado; local no asignado (HU-05) | TC-022, TC-024, TC-138 | Funcional feliz, Negativa, Estrés | TC-022 | TC-024 | TC-138 | Pendiente | — | — |
| HU-04 / RF-009 | Login del backoffice | R1 | Credenciales válidas; token vencido redirige al login (HU-04) | TC-018, TC-021, TC-101, TC-139 | Funcional feliz, Negativa, Estrés | TC-021, TC-101 | TC-018 | TC-139 | Pendiente | — | — |
| HU-06 / RF-010 | Categorías del catálogo | R1 | Crear categoría; eliminar con productos; nombre repetido (HU-06) | TC-026, TC-027, TC-028, TC-029, TC-140 | Funcional feliz, Negativa, Estrés | TC-026, TC-029 | TC-027, TC-028 | TC-140 | Parcial: lógica de casos de uso cubierta con Jest (mocks); supertest pendiente | — | — |
| HU-07 / RF-011 | Alta y edición de productos | R1 | Producto válido; precio inválido (HU-07) | TC-030, TC-031, TC-032, TC-141 | Funcional feliz, Negativa, Estrés, Límite | TC-030 | TC-031 | TC-141 | Parcial: TC-031 y TC-032 (precio) cubiertos con Jest en casos de uso (mocks); supertest pendiente | — | — |
| HU-07 / RF-012 | Imagen de producto | R1 | Imagen demasiado grande; imagen en el límite (HU-07) | TC-030, TC-033, TC-034, TC-035, TC-036, TC-037, TC-142 | Funcional feliz, Negativa, Estrés, Límite | TC-030, TC-036, TC-037 | TC-033, TC-035 | TC-142 | Parcial: TC-033, TC-034 (límite exacto de 5 MB con supertest sobre un controlador de prueba), TC-035 (magic bytes) y TC-036 (sharp real) cubiertos con Jest; el endpoint completo con base y supertest sigue pendiente; TC-037 (cámara) manual; TC-142 (k6) pendiente | — | — |
| HU-08 / RF-013 | Disponibilidad de producto | R1 | Desactivar producto; producto inactivo en carrito abierto (HU-08) | TC-038, TC-039, TC-143 | Funcional feliz, Negativa, Estrés | TC-038 | TC-039 | TC-143 | Parcial: PATCH de disponibilidad y filtro is_available cubiertos con Jest (mocks); catálogo público cubierto con Jest en caso de uso (mocks, TC-038 parcial); supertest pendiente | — | — |
| HU-09 / RF-014 | Catálogo público por local | R1 | Catálogo disponible; catálogo vacío; otro tenant (HU-09) | TC-040, TC-041, TC-042, TC-144 | Funcional feliz, Negativa, Estrés, Seguridad | TC-040 | TC-041 | TC-144 | Pendiente | — | — |
| HU-10 / RF-015 | Subida de foto del menú | R2 | Foto legible; foto demasiado grande (HU-10) | TC-043, TC-047, TC-048, TC-145 | Funcional feliz, Negativa, Estrés, Límite | TC-043 | TC-047 | TC-145 | Pendiente | — | — |
| HU-10 / RF-016 | Extracción de productos con LLM | R2 | Foto sin productos; respuesta inválida del modelo (HU-10) | TC-043, TC-044, TC-045, TC-046, TC-146 | Funcional feliz, Negativa, Estrés | TC-043 | TC-044, TC-045, TC-046 | TC-146 | Pendiente | — | — |
| HU-11 / RF-017 | Revisión y confirmación de lo detectado | R2 | Confirmar con correcciones; descartar ítems; salir sin confirmar (HU-11) | TC-049, TC-050, TC-051, TC-147 | Funcional feliz, Negativa, Estrés | TC-049, TC-050 | TC-051 | TC-147 | Pendiente | — | — |
| HU-12 / RF-018 | Carga de imágenes y videos | R1 | Subir imagen; formato no soportado; video excede el límite (HU-12) | TC-052, TC-053, TC-054, TC-055, TC-056, TC-148 | Funcional feliz, Negativa, Estrés, Límite | TC-052 | TC-053, TC-054 | TC-148 | Pendiente | — | — |
| HU-12 / RF-019 | Orden y duración del contenido | R1 | Duración fuera de rango; reordenar (HU-12) | TC-057, TC-058, TC-149, TC-150 | Funcional feliz, Negativa, Estrés, Límite | TC-058 | TC-149 | TC-150 | Pendiente | — | — |
| HU-13 / RF-020 | Alta de pantalla con token | R1 | Crear pantalla; regenerar token (HU-13) | TC-059, TC-060, TC-151 | Funcional feliz, Negativa, Estrés | TC-059 | TC-060 | TC-151 | Parcial: TC-059 cubierto con Jest en caso de uso (mocks); supertest pendiente | — | — |
| HU-14 / RF-021 | Reproductor web en pantalla completa | R1 | Reproducción en bucle; token inválido; pantalla sin contenido (HU-14) | TC-061, TC-064, TC-065, TC-066, TC-152 | Funcional feliz, Negativa, Estrés, Límite, UI | TC-061 | TC-064 | TC-152 | Pendiente | — | — |
| HU-14 / RF-022 | QR permanente en pantalla | R1 | QR permanente (HU-14) | TC-062, TC-063, TC-153, TC-154 | Funcional feliz, Negativa, Estrés | TC-062, TC-063 | TC-153 | TC-154 | Pendiente | — | — |
| HU-15 / RF-023 | Actualización de contenido por consulta periódica | R1 | Contenido actualizado (HU-15) | TC-067, TC-068, TC-155, TC-156 | Funcional feliz, Negativa, Estrés | TC-067, TC-068 | TC-156 | TC-155 | Pendiente | — | — |
| HU-15 / RF-024 | Reproducción sin red | R1 | Pérdida de red; red recuperada; sin red desde el inicio (HU-15) | TC-069, TC-070, TC-071, TC-157, TC-158 | Funcional feliz, Negativa, Estrés | TC-157 | TC-069, TC-070, TC-071 | TC-158 | Pendiente | — | — |
| HU-16 / RF-025 | Apertura del self-order desde el QR | R1 | QR válido; local inexistente; tenant no encontrado (HU-16) | TC-072, TC-073, TC-074, TC-075, TC-159 | Funcional feliz, Negativa, Estrés | TC-072 | TC-073, TC-074, TC-075 | TC-159 | Pendiente | — | — |
| HU-17 / RF-026 | Navegación del catálogo por categoría | R1 | Ver categoría; categoría sin productos; producto sin imagen (HU-17) | TC-076, TC-077, TC-078, TC-160, TC-161 | Funcional feliz, Negativa, Estrés, Límite | TC-076 | TC-160 | TC-161 | Pendiente | — | — |
| HU-18 / RF-027 | Carrito de compras | R1 | Agregar productos; quitar; cantidad máxima; recarga de página (HU-18) | TC-079, TC-080, TC-081, TC-082, TC-083, TC-162, TC-163 | Funcional feliz, Negativa, Estrés, Límite | TC-079, TC-080, TC-083 | TC-162 | TC-163 | Pendiente | — | — |
| HU-19 / RF-028 | Nota y nombre del cliente | R1 | Nota en el límite; sin nota ni nombre (HU-19) | TC-084, TC-087, TC-088, TC-090, TC-164, TC-165 | Funcional feliz, Negativa, Estrés, Límite, Seguridad | TC-084 | TC-164 | TC-165 | Pendiente | — | — |
| HU-19 / RF-029 | Confirmación del pedido | R1 | Confirmación exitosa; carrito vacío; producto no disponible (HU-19) | TC-039, TC-084, TC-085, TC-086, TC-089, TC-091, TC-166, TC-167 | Funcional feliz, Negativa, Estrés | TC-084, TC-089, TC-166 | TC-039, TC-085, TC-086, TC-091 | TC-167 | Pendiente | — | — |
| HU-20 / RF-030 | Registro de la orden con origen | R1 | Orden registrada; precio manipulado; local sin WhatsApp (HU-20) | TC-092, TC-093, TC-094, TC-095, TC-166, TC-168, TC-169 | Funcional feliz, Negativa, Estrés, Seguridad | TC-092, TC-094, TC-166 | TC-168 | TC-169 | Pendiente | — | — |
| HU-21 / RF-031 | Listado de órdenes en el backoffice | R1 | Listado; sin órdenes (HU-21) | TC-096, TC-097, TC-098, TC-101, TC-170, TC-171 | Funcional feliz, Negativa, Estrés, Límite | TC-096, TC-097, TC-101 | TC-170 | TC-171 | Parcial: filtros, paginación y STORE_NOT_FOUND cubiertos con Jest en caso de uso (mocks); supertest pendiente | — | — |
| HU-21 / RF-032 | Cambio de estado de una orden | R1 | Cambio de estado válido; transición inválida (HU-21) | TC-099, TC-100, TC-101, TC-172 | Funcional feliz, Negativa, Estrés | TC-099, TC-101 | TC-100 | TC-172 | Parcial: TC-100 y la lógica de TC-099 cubiertos con Jest (tabla de transiciones y casos de uso, mocks); supertest pendiente | — | — |
| HU-22 / RF-033 | Configuración del número de WhatsApp del local | R1 | Número válido; número inválido; número vacío (HU-22) | TC-094, TC-102, TC-103, TC-104, TC-105, TC-173 | Funcional feliz, Negativa, Estrés, Límite | TC-094, TC-102, TC-104 | TC-103 | TC-173 | Parcial: TC-104 cubierto con Jest en caso de uso (mocks); validación del formato y supertest pendientes | — | — |
| HU-23 / RF-034 | Mensaje del pedido y enlace wa.me | R1 | Mensaje completo; caracteres especiales; cliente no envía (HU-23) | TC-106, TC-107, TC-108, TC-109, TC-174, TC-175, TC-176, TC-177, TC-178, TC-179 | Funcional feliz, Negativa, Estrés, Límite | TC-106, TC-174, TC-175 | TC-109, TC-178 | TC-179 | Pendiente | — | — |
| HU-01 / RF-035 | Administración de tenants por el Root | R2 | Alta exitosa; tenant suspendido (HU-01) | TC-001, TC-005, TC-006, TC-007, TC-075, TC-180 | Funcional feliz, Negativa, Estrés, Seguridad | TC-001, TC-006 | TC-005, TC-075 | TC-180 | Pendiente | — | — |
| HU-25 / RF-037 | Pedido solo dentro del local (GPS) | R2 | Pedido dentro del radio; fuera del radio; permiso denegado; precisión insuficiente; local sin ubicación; coordenadas manipuladas (HU-25) | TC-228, TC-229, TC-230, TC-231, TC-232, TC-233, TC-234, TC-235, TC-236, TC-237 | Funcional feliz, Negativa, Estrés, Límite, Seguridad | TC-228, TC-233, TC-237 | TC-229, TC-230 | TC-236 | Pendiente | — | — |
| HU-26 (sin RF) | Métricas de ventas | R2 | Totales y comparación; período vacío; zona y rango inválidos; local ajeno o no asignado; permiso individual (HU-26) | TC-245, TC-246, TC-247, TC-248, TC-249, TC-250, TC-251 | Funcional feliz, Negativa, Estrés, Seguridad | TC-245, TC-250 | TC-246, TC-247 | TC-251 | Parcial: casos de uso, SQL y reglas de UI cubiertos con Jest; supertest con base y verificación contra Neon pendientes | — | — |
| HU-31 (sin RF) | Personalización del catálogo público | R2 | Tema por defecto; borrador y publicado; variantes cerradas; imágenes por lugar; permiso `catalog_theme:update` (HU-31) | TC-252, TC-253, TC-254, TC-255, TC-256, TC-257, TC-258, TC-259, TC-260, TC-261, TC-262, TC-263, TC-264, TC-265, TC-266, TC-267 | Funcional feliz, Negativa, Límite, Seguridad | TC-252, TC-253, TC-254, TC-259, TC-260, TC-263, TC-264, TC-265 | TC-255, TC-256, TC-261, TC-266 | — | Parcial: casos de uso, controlador con supertest, contrato de tema y `sharp` real cubiertos con Jest; la vista previa y el recorrido visual de la app quedan para Playwright/manual | — | — |
| HU-32 (sin RF) | Crear órdenes desde el backoffice | R2 | Alta en local asignado; local ajeno o no asignado; permiso `orders:create`; producto no disponible; validación; origen `backoffice` en métricas; autopedido sin cambios; script 010 (HU-32) | TC-268, TC-269, TC-270, TC-271, TC-272, TC-273, TC-274, TC-275 | Funcional feliz, Negativa, Seguridad | TC-268, TC-273, TC-274, TC-275 | TC-271, TC-272 | — | Parcial: caso de uso, DTO, permisos y SQL de métricas cubiertos con Jest y repositorios simulados; supertest con base y la ejecución del script 010 pendientes | — | — |
| HU-33 (sin RF) | Medios de pago y estado del pago | Posterior al MVP | Medios activos y al menos uno; elección en el autopedido; cobro en efectivo y reembolso; cancelación con reembolso pendiente; orden cancelada no se cobra; órdenes anteriores; métricas de pago; script 011; credenciales propias de Mercado Pago; validación del token y cifrado; script 012 (HU-33) | TC-276, TC-277, TC-278, TC-279, TC-280, TC-281, TC-282, TC-283, TC-284, TC-285, TC-286, TC-287, TC-288, TC-289, TC-290, TC-291, TC-292, TC-293, TC-294, TC-295, TC-296, TC-297, TC-298, TC-299, TC-300, TC-301, TC-302, TC-303, TC-304, TC-305 | Funcional feliz, Negativa, Seguridad, UI | TC-276, TC-279, TC-282, TC-284, TC-286, TC-288, TC-289, TC-290, TC-291, TC-294, TC-296, TC-300, TC-301, TC-302, TC-303, TC-304 | TC-277, TC-280, TC-281, TC-283, TC-285, TC-287, TC-292, TC-293, TC-295, TC-297, TC-298, TC-299 | — | Parcial: casos de uso, DTO, permisos, SQL, cifrado y repositorios simulados cubiertos con Jest; transacción real, supertest con base, UI de carga de credenciales y la ejecución de los scripts 011 y 012 pendientes | — | — |
| HU-34 (sin RF) | Etiquetas y alérgenos del producto | Catálogo avanzado F1 | Asignar y reemplazar etiquetas; código desconocido, inactivo o repetido; 5 vs 6; mapa del catálogo y ETag; script 014 (HU-34) | TC-306, TC-307, TC-308, TC-309, TC-310 | Funcional feliz, Negativa, Estrés | TC-306, TC-309, TC-310 | TC-307 | TC-308 | Parcial: lógica de etiquetas, mapa del catálogo público y ETag cubiertos con Jest; transacción real, supertest con base y la ejecución del script 014 pendientes | — | — |
| HU-35 (sin RF) | Disponibilidad por días y horarios | Catálogo avanzado F2 | Franjas válidas, inválidas, solape y tope; `24:00` y bordes; intersección categoría∩producto; zona inválida; pedido fuera de horario; ETag estable; script 015 (HU-35) | TC-311, TC-312, TC-313, TC-314, TC-315, TC-316, TC-317, TC-318, TC-319, TC-320, TC-321 | Funcional feliz, Negativa, Límite, Estrés, UI | TC-311, TC-314, TC-316, TC-317, TC-321 | TC-312, TC-315 | TC-320 | Parcial: reglas, casos de uso, repositorios con manager simulado, catálogo y ETag cubiertos con Jest; transacción real, supertest con base, UI visual a 360 px, k6 y la ejecución del script 015 pendientes | — | — |
| HU-36 (sin RF) | Precios con fechas y horario | Catálogo avanzado F3 | Precios válidos y reemplazo de conjunto; forma, monto, fechas y topes; `INVALID_PRICE`, `PRICE_OVERLAP` y franjas con `price_index`; precio vigente en bordes, zona y DST; pedido con `unit_price` vigente; catálogo y ETag; concurrencia `FOR UPDATE`; script 016 (HU-36) | TC-322, TC-323, TC-324, TC-325, TC-326, TC-327, TC-328, TC-329, TC-330, TC-331, TC-332, TC-333 | Funcional feliz, Negativa, Límite, Estrés, UI | TC-322, TC-328, TC-329, TC-331, TC-332 | TC-323, TC-324, TC-325 | TC-330 | Parcial: DTO, helpers, casos de uso, repositorios con manager simulado, pedido con reloj fijo y ETag cubiertos con Jest; transacción real, concurrencia real, supertest con base, UI a 360 px, widget nativo y la ejecución del script 016 pendientes | — | — |
| RNF-001 | Integridad del pedido y del mensaje | R1 | 100% de coincidencia en ítems, cantidades y total en 50 pedidos de prueba automatizados; 0 diferencias de total. Cada parte del mensaje de hasta 1500 caracteres; los pedidos más largos se dividen en partes numeradas sin cortar ítems. | TC-108, TC-110, TC-181, TC-182 | Funcional feliz, Negativa, Estrés, Límite | TC-110 | TC-181 | TC-182 | Pendiente | — | — |
| RNF-002 | Tiempo de carga del self-order | R2 | carga < 3 s en 4G simulada (Lighthouse); LCP ≤ 2,5 s; puntaje Lighthouse de performance ≥ 80. | TC-111, TC-183, TC-184, TC-185 | Funcional feliz, Negativa, Estrés, Performance | TC-183 | TC-184 | TC-185 | Pendiente | — | — |
| RNF-003 | Tiempo de respuesta de la API | R2 | p95 < 500 ms con 50 usuarios concurrentes en catálogo y creación de órdenes (k6); tasa de error < 1%. | TC-112, TC-186, TC-187, TC-188, TC-251 | Funcional feliz, Negativa, Estrés, Performance | TC-186 | TC-187 | TC-188, TC-251 | Pendiente | — | — |
| RNF-004 | Latencia de actualización de la pantalla | R1 | consulta cada 30 s; un cambio se refleja en ≤ 60 s en el 95% de las pruebas. | TC-067, TC-113, TC-189, TC-190 | Funcional feliz, Negativa, Estrés, Performance | TC-067 | TC-189 | TC-190 | Pendiente | — | — |
| RNF-005 | Límites de tamaño del contenido | R2 | imagen ≤ 5 MB, video ≤ 50 MB y ≤ 60 s; archivos mayores se rechazan con error 413 en el 100% de los casos probados. | TC-033, TC-034, TC-054, TC-055, TC-056, TC-114, TC-191, TC-192 | Funcional feliz, Negativa, Estrés, Límite | TC-191 | TC-033, TC-054 | TC-192 | Pendiente | — | — |
| RNF-006 | Navegadores y sistemas operativos soportados | R2 | Android 10+ y las últimas 2 versiones de Chrome, Edge y Safari; 0 defectos bloqueantes en la matriz de pruebas. | TC-115, TC-193, TC-194, TC-195 | Funcional feliz, Negativa, Estrés, UI | TC-193 | TC-194 | TC-195 | Pendiente | — | — |
| RNF-007 | Diseño responsive desde 360 px | R1 | sin scroll horizontal desde 360 px de ancho; verificado en 360, 768 y 1280 px. | TC-116, TC-196, TC-197, TC-198 | Funcional feliz, Negativa, Estrés, UI | TC-196 | TC-197 | TC-198 | Pendiente | — | — |
| RNF-008 | Accesibilidad WCAG 2.1 AA básica | R2 | contraste ≥ 4,5:1; 0 violaciones críticas en axe en las pantallas del self-order; navegación por teclado completa. | TC-117, TC-199, TC-200, TC-201 | Funcional feliz, Negativa, Estrés, UI | TC-199 | TC-200 | TC-201 | Pendiente | — | — |
| RNF-009 | QR legible a distancia | R1 | lectura a 1,5 m con ≥ 95% de éxito en 20 intentos con 3 celulares distintos; lado del QR ≥ 8% del alto de la pantalla. | TC-118, TC-202, TC-203, TC-204 | Funcional feliz, Negativa, Estrés, UI | TC-202 | TC-203 | TC-204 | Pendiente | — | — |
| RNF-010 | Reproducción sin conexión | R1 | reproduce el último contenido sin interrupciones durante 24 h sin red; recupera la sincronización en ≤ 60 s al volver la red. | TC-069, TC-070, TC-119, TC-205, TC-206 | Funcional feliz, Negativa, Estrés | TC-205 | TC-069, TC-070, TC-119 | TC-206 | Pendiente | — | — |
| RNF-011 | Copias de seguridad diarias | R2 | backup diario automático, retención de 7 días; RPO ≤ 24 h; restauración probada en ≤ 1 h. | TC-120, TC-207, TC-208 | Funcional feliz, Negativa, Estrés | TC-120 | TC-207 | TC-208 | Pendiente | — | — |
| RNF-012 | Aislamiento entre tenants | R1 | 0 accesos entre tenants en la batería de pruebas de autorización (todos los endpoints con datos de otro tenant devuelven 403/404). | TC-007, TC-042, TC-095, TC-121, TC-122, TC-209, TC-210, TC-211, TC-248, TC-249 | Funcional feliz, Negativa, Estrés, Seguridad | TC-209 | TC-210 | TC-211 | Pendiente | — | — |
| RNF-013 | HTTPS con certificado de dominio único | R2 | certificado de mostrador.io vigente, TLS 1.2 o superior; 100% de las solicitudes HTTP redirigidas a HTTPS (SSL Labs ≥ A). | TC-123, TC-212, TC-213, TC-214 | Funcional feliz, Negativa, Estrés, Seguridad | TC-212 | TC-213 | TC-214 | Pendiente | — | — |
| RNF-014 | Contraseñas con hash bcrypt | R1 | 100% de las contraseñas con hash bcrypt de costo ≥ 10; 0 contraseñas en logs. Ya implementado en autenticación (BU-021). | TC-017, TC-124, TC-215, TC-216 | Funcional feliz, Negativa, Estrés, Seguridad | TC-215 | TC-017 | TC-216 | Pendiente | — | — |
| RNF-015 | Secretos fuera del repositorio | R1 | 0 secretos detectados por gitleaks en el repositorio y su historial; configuración por variables de entorno. | TC-125, TC-217, TC-218, TC-219 | Funcional feliz, Negativa, Estrés, Seguridad | TC-217 | TC-218 | TC-219 | Pendiente | — | — |
| RNF-016 | Cobertura de pruebas del backend | R2 | cobertura de líneas ≥ 70% en casos de uso (Jest); el pipeline falla por debajo de ese valor. | TC-126, TC-220, TC-221, TC-222 | Funcional feliz, Negativa, Estrés, Límite | TC-220 | TC-221 | TC-222 | Pendiente | — | — |
| RNF-017 | Logging estructurado | R2 | 100% de los logs en JSON con requestId y tenantId; 0 datos sensibles (contraseñas, tokens) en logs. | TC-127, TC-223, TC-224 | Funcional feliz, Negativa, Estrés | TC-127 | TC-223 | TC-224 | Pendiente | — | — |
| RNF-018 | Backoffice multiplataforma | R2 | ≥ 90% del código compartido entre Android y web; build de APK y de web generados en ≤ 30 min en CI. | TC-128, TC-225, TC-226, TC-227 | Funcional feliz, Negativa, Estrés, Performance | TC-225 | TC-226 | TC-227 | Pendiente | — | — |

### Ejemplo ilustrativo de trazabilidad hacia atrás

Fila de **ejemplo** (no es un resultado real): muestra cómo queda la RTM cuando un caso falla y se registra un defecto.

| ID historia/requisito | Descripción | Criterio de aceptación | ID caso de prueba | Tipo de prueba | Estado de ejecución | ID defecto | Estado defecto |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HU-07 / RF-012 (EJEMPLO) | Imagen de producto | Imagen en el límite: exactamente 5 MB se acepta | TC-034 | Límite | FALLÓ | BUG-001 | En corrección |

Lectura hacia atrás: BUG-001 → TC-034 → RF-012 → HU-07. Con eso se identifica que el defecto afecta al requisito de imagen de producto y a su escenario "Imagen en el límite". Supuesta causa raíz de ejemplo: comparación `>=` en lugar de `>` en el validador de tamaño; se corrige el validador y se agrega una prueba de regresión.

### Cobertura por historia

| Historia | Título | Release | Requerimientos | Casos |
| --- | --- | --- | --- | --- |
| HU-01 | Alta y administración de tenants | R1 y R2 | RF-001, RF-035 | TC-001, TC-002, TC-003, TC-004, TC-005, TC-006, TC-007, TC-129, TC-180 |
| HU-02 | Resolución de tenant por ruta | R1 | RF-002 | TC-008, TC-009, TC-010, TC-130 |
| HU-03 | Gestión de locales | R1 | RF-003, RF-004 | TC-011, TC-012, TC-013, TC-014, TC-015, TC-131, TC-132 |
| HU-04 | Inicio de sesión | R1 | RF-005, RF-006, RF-009 | TC-016, TC-017, TC-018, TC-019, TC-020, TC-021, TC-133, TC-134, TC-135, TC-139 |
| HU-05 | Roles y empleados | R1 y R2 | RF-007, RF-008 | TC-022, TC-023, TC-024, TC-025, TC-136, TC-137, TC-138 |
| HU-06 | Categorías | R1 | RF-010 | TC-026, TC-027, TC-028, TC-029, TC-140 |
| HU-07 | Productos e imágenes | R1 | RF-011, RF-012 | TC-030, TC-031, TC-032, TC-033, TC-034, TC-035, TC-036, TC-037, TC-141, TC-142 |
| HU-08 | Disponibilidad de productos | R1 | RF-013 | TC-038, TC-039, TC-143 |
| HU-09 | Catálogo público | R1 | RF-014 | TC-040, TC-041, TC-042, TC-144 |
| HU-10 | Catálogo desde foto: subida y extracción | R2 | RF-015, RF-016 | TC-043, TC-044, TC-045, TC-046, TC-047, TC-048, TC-145, TC-146 |
| HU-11 | Catálogo desde foto: revisión y confirmación | R2 | RF-017 | TC-049, TC-050, TC-051, TC-147 |
| HU-12 | Contenido de pantalla | R1 | RF-018, RF-019 | TC-052, TC-053, TC-054, TC-055, TC-056, TC-057, TC-058, TC-148, TC-149, TC-150 |
| HU-13 | Alta de pantallas | R1 | RF-020 | TC-059, TC-060, TC-151 |
| HU-14 | Reproductor y QR | R1 | RF-021, RF-022 | TC-061, TC-062, TC-063, TC-064, TC-065, TC-066, TC-152, TC-153, TC-154 |
| HU-15 | Actualización y continuidad de la pantalla | R1 | RF-023, RF-024 | TC-067, TC-068, TC-069, TC-070, TC-071, TC-155, TC-156, TC-157, TC-158 |
| HU-16 | Abrir el autopedido desde el QR | R1 | RF-025 | TC-072, TC-073, TC-074, TC-075, TC-159 |
| HU-17 | Navegar el catálogo | R1 | RF-026 | TC-076, TC-077, TC-078, TC-160, TC-161 |
| HU-18 | Carrito | R1 | RF-027 | TC-079, TC-080, TC-081, TC-082, TC-083, TC-162, TC-163 |
| HU-19 | Confirmar el pedido | R1 | RF-028, RF-029 | TC-084, TC-085, TC-086, TC-087, TC-088, TC-089, TC-090, TC-091, TC-164, TC-165, TC-166, TC-167 |
| HU-20 | Registro de la orden | R1 | RF-030 | TC-092, TC-093, TC-094, TC-095, TC-168, TC-169 |
| HU-21 | Gestión de órdenes | R1 | RF-031, RF-032 | TC-096, TC-097, TC-098, TC-099, TC-100, TC-101, TC-170, TC-171, TC-172 |
| HU-22 | Número de WhatsApp del local | R1 | RF-033 | TC-102, TC-103, TC-104, TC-105, TC-173 |
| HU-23 | Mensaje de WhatsApp | R1 | RF-034 | TC-106, TC-107, TC-108, TC-109, TC-174, TC-175, TC-176, TC-177, TC-178, TC-179 |
| HU-25 | Pedir solo desde el local | R2 | RF-037 | TC-228, TC-229, TC-230, TC-231, TC-232, TC-233, TC-234, TC-235, TC-236, TC-237 |
| HU-26 | Métricas de ventas | R2 | Sin RF (solicitud de cambio) | TC-245, TC-246, TC-247, TC-248, TC-249, TC-250, TC-251 |
| HU-31 | Personalización del catálogo público | R2 | Sin RF (solicitud de cambio) | TC-252, TC-253, TC-254, TC-255, TC-256, TC-257, TC-258, TC-259, TC-260, TC-261, TC-262, TC-263, TC-264, TC-265, TC-266, TC-267 |
| HU-32 | Crear órdenes desde el backoffice | R2 | Sin RF (solicitud de cambio) | TC-268, TC-269, TC-270, TC-271, TC-272, TC-273, TC-274, TC-275 |
| HU-33 | Medios de pago y estado del pago | Posterior al MVP | Sin RF (solicitud de cambio) | TC-276, TC-277, TC-278, TC-279, TC-280, TC-281, TC-282, TC-283, TC-284, TC-285, TC-286, TC-287, TC-288, TC-289, TC-290, TC-291, TC-292, TC-293, TC-294, TC-295, TC-296, TC-297, TC-298, TC-299, TC-300, TC-301, TC-302, TC-303, TC-304, TC-305 |
| HU-34 | Etiquetas y alérgenos del producto | Catálogo avanzado F1 | Sin RF (solicitud de cambio) | TC-306, TC-307, TC-308, TC-309, TC-310 |
| HU-35 | Disponibilidad por días y horarios | Catálogo avanzado F2 | Sin RF (solicitud de cambio) | TC-311, TC-312, TC-313, TC-314, TC-315, TC-316, TC-317, TC-318, TC-319, TC-320, TC-321 |
| HU-36 | Precios con fechas y horario | Catálogo avanzado F3 | Sin RF (solicitud de cambio) | TC-322, TC-323, TC-324, TC-325, TC-326, TC-327, TC-328, TC-329, TC-330, TC-331, TC-332, TC-333 |

### Cobertura mínima de tres casos por requerimiento

Regla del plan: cada requerimiento tiene como mínimo 3 casos (feliz, negativo y de estrés). Esta tabla muestra la cantidad de casos de cada tipo; el script de verificación falla si alguna celda queda en 0.

| Requerimiento | Release | Feliz | Negativa | Estrés |
| --- | --- | --- | --- | --- |
| RF-001 | R1 | 1 | 2 | 1 |
| RF-002 | R1 | 1 | 2 | 1 |
| RF-003 | R1 | 2 | 1 | 1 |
| RF-004 | R1 | 2 | 1 | 1 |
| RF-005 | R1 | 1 | 2 | 1 |
| RF-006 | R1 | 1 | 1 | 1 |
| RF-007 | R1 | 1 | 1 | 1 |
| RF-008 | R2 | 1 | 1 | 1 |
| RF-009 | R1 | 2 | 1 | 1 |
| RF-010 | R1 | 2 | 2 | 1 |
| RF-011 | R1 | 1 | 1 | 1 |
| RF-012 | R1 | 3 | 2 | 1 |
| RF-013 | R1 | 1 | 1 | 1 |
| RF-014 | R1 | 1 | 1 | 1 |
| RF-015 | R2 | 1 | 1 | 1 |
| RF-016 | R2 | 1 | 3 | 1 |
| RF-017 | R2 | 2 | 1 | 1 |
| RF-018 | R1 | 1 | 2 | 1 |
| RF-019 | R1 | 1 | 1 | 1 |
| RF-020 | R1 | 1 | 1 | 1 |
| RF-021 | R1 | 1 | 1 | 1 |
| RF-022 | R1 | 2 | 1 | 1 |
| RF-023 | R1 | 2 | 1 | 1 |
| RF-024 | R1 | 1 | 3 | 1 |
| RF-025 | R1 | 1 | 3 | 1 |
| RF-026 | R1 | 1 | 1 | 1 |
| RF-027 | R1 | 3 | 1 | 1 |
| RF-028 | R1 | 1 | 1 | 1 |
| RF-029 | R1 | 3 | 4 | 1 |
| RF-030 | R1 | 3 | 1 | 1 |
| RF-031 | R1 | 3 | 1 | 1 |
| RF-032 | R1 | 2 | 1 | 1 |
| RF-033 | R1 | 3 | 1 | 1 |
| RF-034 | R1 | 3 | 2 | 1 |
| RF-035 | R2 | 2 | 2 | 1 |
| RF-037 | R2 | 3 | 2 | 1 |
| RNF-001 | R1 | 1 | 1 | 1 |
| RNF-002 | R2 | 1 | 1 | 1 |
| RNF-003 | R2 | 1 | 1 | 1 |
| RNF-004 | R1 | 1 | 1 | 1 |
| RNF-005 | R2 | 1 | 2 | 1 |
| RNF-006 | R2 | 1 | 1 | 1 |
| RNF-007 | R1 | 1 | 1 | 1 |
| RNF-008 | R2 | 1 | 1 | 1 |
| RNF-009 | R1 | 1 | 1 | 1 |
| RNF-010 | R1 | 1 | 3 | 1 |
| RNF-011 | R2 | 1 | 1 | 1 |
| RNF-012 | R1 | 1 | 1 | 1 |
| RNF-013 | R2 | 1 | 1 | 1 |
| RNF-014 | R1 | 1 | 1 | 1 |
| RNF-015 | R1 | 1 | 1 | 1 |
| RNF-016 | R2 | 1 | 1 | 1 |
| RNF-017 | R2 | 1 | 1 | 1 |
| RNF-018 | R2 | 1 | 1 | 1 |

## Gestión de defectos y depuración

**Pruebas y depuración no son lo mismo.** Las pruebas detectan fallas (un caso no da el resultado esperado). La depuración encuentra y elimina la causa raíz de esa falla.

### Ciclo de vida de un defecto

```mermaid
stateDiagram-v2
    state "En corrección" as EnCorreccion
    state "Re-test" as Retest
    [*] --> Nuevo
    Nuevo --> Asignado
    Asignado --> EnCorreccion
    EnCorreccion --> Corregido
    Corregido --> Retest
    Retest --> Cerrado: pasa el caso y la regresión
    Retest --> Reabierto: vuelve a fallar
    Reabierto --> Asignado
    Cerrado --> [*]
```

| Estado | Significado | Responsable |
| --- | --- | --- |
| Nuevo | Registrado con la plantilla de defecto y evidencia | Quien lo encuentra |
| Asignado | Un desarrollador lo tomó | Líder de pruebas |
| En corrección | Se investiga y corrige la causa | Desarrollador |
| Corregido | Solución integrada en la rama; se completó la causa raíz | Desarrollador |
| Re-test | Se repite el caso que falló y los de regresión relacionados | Analista de pruebas |
| Cerrado | El caso pasa y no hay regresiones | Analista de pruebas |
| Reabierto | El caso vuelve a fallar tras la corrección | Analista de pruebas |

En GitHub Projects cada estado es una columna del tablero de defectos; la tasa de reapertura se calcula con los defectos que pasaron por "Reabierto".

### Severidad y prioridad

- **Severidad:** impacto del defecto en el sistema. La asigna quien lo encuentra.
- **Prioridad:** urgencia de corregirlo. La decide el dueño de producto según el negocio y el camino crítico.

| Severidad | Criterio | Ejemplo en Mostrador |
| --- | --- | --- |
| Crítica | Pérdida o fuga de datos; el flujo principal no funciona | Un tenant ve pedidos de otro; no se puede confirmar ningún pedido |
| Alta | Una función importante falla sin alternativa | El mensaje de WhatsApp no incluye el total |
| Media | Falla con alternativa o en un caso poco frecuente | El filtro de órdenes por fecha ignora el día final |
| Baja | Cosmético o de redacción | Texto desalineado en el carrito |

| Prioridad | Plazo objetivo |
| --- | --- |
| P1 | Se corrige antes de continuar con otros defectos |
| P2 | Se corrige en la iteración actual |
| P3 | Se planifica; puede diferirse |

Severidad y prioridad pueden diferir: una severidad Baja con P1 es un error de ortografía en el nombre de la marca el día de la demo; una severidad Alta con P3 es un fallo grave en una ruta que el MVP todavía no expone.

### Depuración en cuatro pasos aplicada al proyecto

| Paso | Qué se hace en Mostrador |
| --- | --- |
| 1. Reproducir | Se repite el caso con el mismo tenant, usuario y datos de la semilla; se anota la versión. Si no se reproduce, se pide evidencia (captura, traza de Playwright, `requestId`) |
| 2. Diagnosticar | Se sigue el `requestId` y el `tenantId` en los logs estructurados (RNF-017); se usa el depurador de NestJS, `git bisect` para encontrar el commit que introdujo la falla y la traza de Playwright para los errores de interfaz |
| 3. Corregir la causa, no el síntoma | Ejemplo: si un total llega mal al mensaje de WhatsApp, no se "arregla" el texto: se corrige el cálculo del total en el servidor (RF-030), de donde sale el mensaje |
| 4. Confirmar con re-test | Se repite el caso que falló y los de regresión relacionados. Se agrega una prueba automatizada que falla antes de la corrección y pasa después |

### Métricas de depuración

| Métrica | Definición | Cómo se mide en el proyecto |
| --- | --- | --- |
| NOEL (errores estimados que quedan) | Modelo de siembra de defectos: se siembran S defectos conocidos (por ejemplo, mutaciones en los casos de uso); el equipo encuentra s de ellos y n defectos nativos. Total nativo estimado = n × S / s; NOEL = total estimado − n | Se hace una vez por entrega mayor, en el entorno de CI, y se informa en el cierre |
| ETTF (tiempo estimado de corrección) | Tiempo esperado para corregir un defecto, por severidad, con estimación de tres puntos (a + 4b + c) / 6 a partir de los defectos ya cerrados | Se calcula con las fechas "En corrección" y "Corregido" de GitHub Projects |
| RCA (análisis de causa raíz) | Identificar por qué se introdujo el defecto, no solo qué falló | El campo "Causa raíz" de la plantilla se completa al cerrar; los 5 porqués para defectos simples y el diagrama de Ishikawa para los repetitivos (ver `docs/indicadores.md`) |

Ejemplo ilustrativo de NOEL (datos inventados): se siembran S = 10 defectos y se encuentran s = 8; además se encuentran n = 24 defectos nativos. Total nativo estimado = 24 × 10 / 8 = 30; NOEL ≈ 6 defectos todavía sin detectar.

Categorías de causa raíz para clasificar: requisito ambiguo, diseño, código, datos de prueba, entorno o configuración, integración externa (LLM, `wa.me`), prueba mal diseñada.

### Herramientas por tipo de prueba

| Tipo | Herramientas de referencia | Elegida | Motivo |
| --- | --- | --- | --- |
| E2E web | Selenium, Playwright, Cypress | Playwright | Multinavegador (incluye WebKit para Safari), modo sin red y trazas |
| Móvil | Appium, Maestro | Maestro | Flujos en YAML, simple de mantener para el backoffice Android |
| API | Postman, REST Assured | supertest y Postman | Misma pila TypeScript del backend; Postman para contrato y exploración |
| Carga y estrés | JMeter, Gatling, k6 | k6 (JMeter como alternativa) | Scripts en JavaScript, fácil de correr en CI; escenarios por etapas (rampa, pico, recuperación) para las pruebas de estrés |
| Seguimiento de defectos | Jira, Mantis, GitHub Issues | GitHub Issues | Integrado con el repositorio y con GitHub Projects |
| Unitarias | | Jest | Ya usado en `backend/test` |
| Otras | | Lighthouse, axe, gitleaks, SSL Labs | Rendimiento web, accesibilidad, secretos y HTTPS |

Pruebas manuales de API: `backend/http/` tiene un archivo `.http` por recurso con los 35 endpoints de R1 y sus errores documentados (extensión REST Client de VS Code). `01-admin/admin.http` no necesita seed: solo `db:apply`, registra al administrador y crea un tenant con su dueño (#76). El resto usa el tenant `local3`, el local `centro` y el dueño `dueno@local3.test` creados por `admin.http` (no requiere seed); cada archivo hace su propio login y encadena los ids. Las carpetas están numeradas en el orden de ejecución (`01-admin` a `12-player`): sin catálogo previo, `products` necesita una categoría, `public` y `orders` un producto, y `player` una pantalla. Las muestras para subir archivos están en `backend/http/samples/`. No hay empleado en el seed: para probar 403 hay que crearlo a mano.

Referencias de madurez: ISO/IEC 25000 (SQuaRE) como marco de calidad, CMMI niveles 3 a 5 como horizonte de madurez de procesos y automatización eficiente como práctica de base.

### Plantilla de defectos

Los defectos se registran como issues de GitHub con la plantilla `.github/ISSUE_TEMPLATE/defecto.md` (título con prefijo "BUG: " y etiqueta `bug`). Campos: ID del caso de prueba, RF/HU, entorno, pasos para reproducir, resultado esperado y obtenido, severidad, prioridad, evidencia y causa raíz (se completa al cerrar).

## Checklists

### Revisión por pares de casos de prueba

- [ ] ¿Está vinculado a un criterio de aceptación (escenario Gherkin) o a una meta de un RNF?
- [ ] ¿Las precondiciones y los datos están definidos (tenant, usuario, valores)?
- [ ] ¿Los pasos son reproducibles por otra persona sin preguntar?
- [ ] ¿Hay casos negativos y de límite para cada regla (valor exacto y el siguiente fuera del límite)?
- [ ] ¿El requerimiento tiene como mínimo un caso feliz, uno negativo y uno de estrés, y el de estrés indica cantidades, duración y umbral?
- [ ] ¿El resultado esperado es medible y verificable (código de respuesta, mensaje, valor)?
- [ ] ¿Es independiente de otros casos y deja el entorno como lo encontró?
- [ ] ¿El tipo, la prioridad y la herramienta de automatización están indicados?
- [ ] ¿Figura en la RTM?

### Calidad de producto antes de cada entrega (ISO/IEC 25010)

El curso lista siete atributos; se agrega Compatibilidad porque el proyecto tiene un RNF propio (RNF-006).

- [ ] **Adecuación funcional:** todos los casos de prioridad Alta pasan; RTM al 100% (RNF-001).
- [ ] **Eficiencia de desempeño:** Lighthouse y k6 cumplen sus metas (RNF-002, RNF-003, RNF-004, RNF-005).
- [ ] **Compatibilidad:** matriz de navegadores y sistemas sin defectos bloqueantes (RNF-006).
- [ ] **Usabilidad:** responsive sin scroll horizontal, accesibilidad sin violaciones críticas y QR legible (RNF-007, RNF-008, RNF-009); UAT realizada.
- [ ] **Fiabilidad:** reproducción sin red verificada y restauración de backup probada (RNF-010, RNF-011).
- [ ] **Seguridad:** batería de autorización sin accesos cruzados, HTTPS vigente, bcrypt y sin secretos en el repositorio (RNF-012 a RNF-015).
- [ ] **Mantenibilidad:** cobertura ≥ 70% y logs estructurados (RNF-016, RNF-017).
- [ ] **Portabilidad:** builds de APK y web generados en el tiempo objetivo (RNF-018).

## Casos automatizados existentes

Contenido previo de este documento (pruebas del backend ya escritas para roles, guard JWT y guard de permisos), conservado tal cual; solo se bajó un nivel de encabezado.

### Gestión de órdenes (#43, RF-031, RF-032)

Automated (`backend/test/orders`):
- `order-status.spec.ts`: tabla de transiciones (9.4); entregada y cancelada son finales; rechazo con 409 `INVALID_STATUS_TRANSITION` y `details {from, to, allowed}` (incluye misma transición, saltar estados y volver atrás) (TC-100).
- `orders-admin.use-cases.spec.ts`: listado con `STORE_NOT_FOUND`, page 1 y limit 20 por defecto, filtros y offset, `meta`; detalle 404 `ORDER_NOT_FOUND`; cambio de estado: 404, transición inválida sin tocar la orden, éxito registrando el `sub` y devolviendo la orden, y 409 con el estado actual si otro cambio ganó la carrera.

Pending: supertest con base para el orden por fecha, los filtros en SQL, la paginación, el aislamiento por tenant (404 de otra orden, TC-170), los 400 de validación y el 403 sin permiso; TC-098 (Maestro) y TC-171 (k6).

### Checkout online con Mercado Pago (HU-33, entrega 3)

Automated (`backend/test/payments` y `backend/test/orders`):
- `webhook-signature.spec.ts`: manifest con `id`/`request-id`/`ts` y separadores exactos; `data.id` en mayúsculas pasa a minúsculas; pares ausentes omitidos; firma válida; firma vieja aceptada (sin tolerancia de `ts`, C2); data.id o secreto distintos rechazados; longitud distinta rechazada sin lanzar; cabecera malformada o ausente.
- `mp-response-filter.spec.ts`: conserva solo la lista blanca; descarta `payer`, email, `client_token`, tarjeta, `additional_info`, `metadata` y claves desconocidas; filtra `transactions.payments` y extrae `mp_payment_id`; payload nulo/vacío.
- `postgre-mercadopago-charge.repository.spec.ts`: insert con estado `pendiente` y campos MP en NULL (C1); complete; markFailed; updateStatus; `last_checked_at` (C3); búsqueda por `mp_order_id` case-insensitive; búsqueda por orden; evento con JSON serializado.
- `create-mercadopago-checkout.use-case.spec.ts`: 201 → cobro completo + evento `create` + `checkout_url`; un único ítem con el total (C4); 401 → `markDisconnected` y cobro fallido; 4xx de configuración; 429/5xx/red → fallido; respuesta sin id/URL → fallido; fallo de insert no llama a MP; sin conexión → fallido. Cada fallo deja evento `create` con `{ error: <kind> }` sin secretos.
- `process-mercadopago-webhook.use-case.spec.ts`: tipo distinto de `order` ignorado; orden desconocida 200; sin secreto 500; firma inválida 401; fallo de re-consulta 500; 401 de MP → `markDisconnected` + 500; `external_reference`/`user_id` que no coinciden 200; aprobado confirma idempotente; aprobado sobre cancelada → `a_reembolsar`; `canceled`/`expired`/`failed` actualizan el cobro; `created` lo deja pendiente; re-consulta con el id original.
- `get-public-payment-status.use-case.spec.ts`: 404; `{ method, status, charge_status }` sin PII; cooldown de 5 s respeta `last_checked_at` (C3); re-consulta y confirma; aprobado sobre cancelada; estados terminales; error de MP devuelve el estado actual; 401 desconecta; orden re-consultada que no es nuestra no se toca; efectivo no re-consulta.
- `payment-status.spec.ts`: `mercadopagoPaymentTransition` confirma, pasa a `a_reembolsar` sobre cancelada y no cambia sin aprobación; `TRANSITIONS` intacto.
- `mercadopago-client.spec.ts`: create/get/cancel con Bearer y `X-Idempotency-Key`; mapeo 401 → `invalid_credentials`, otro 4xx → `configuration`, 429/5xx/red → `unavailable`; nunca ecoa el token.
- `payment-use-cases.spec.ts`: `offeredPaymentMethods` exige `connected` **y** secreto cargado (E3-1); la respuesta de medios suma `webhook_secret_loaded` y `webhook_url`.
- `orders/create-order.use-case.spec.ts`: `checkout_url` en la respuesta; MP solo se llama con `mercadopago` y slug; null si MP falla o con efectivo.
- `orders/orders-admin.use-cases.spec.ts`: cancelar con cobro `pendiente` llama a `POST /cancel` después del commit; un fallo de MP no revierte la cancelación.
- `roles/route-permissions.spec.ts`: webhook público, sin permisos y con `@HttpCode(200)`; estado público sin sesión.
- `tenants/tenant.middleware.spec.ts`: `/webhooks/mercadopago` exento de `X-Tenant-Slug`; una ruta parecida no.

Automated (`mobile/src/lib`):
- `checkout-rules.test.ts`: `shouldRedirectToCheckout` (solo MP con URL), `nextDonePaymentUi` (pendiente, cobrado, a reembolsar, reembolsado, vencido/cancelado/fallido) y `shouldStopPaymentPolling`.
- `payment-rules.test.ts`: etiqueta de `charge_status`.

Manual (sandbox con cuentas de prueba; verificado el 2026-12-05):
0. Preparación: las credenciales de prueba de la app con un comprador invitado fallan en el checkout con "Una de las partes con la que intentás hacer el pago es de prueba". Lo que funciona: en el panel de Mercado Pago, *Cuentas de prueba*, crear una cuenta vendedor y otra comprador; con la cuenta vendedor de prueba crear la app (Checkout Pro con API Orders), cargar en Medios de pago su Access Token **de producción** y la clave secreta de su webhook, y en el checkout iniciar sesión con la cuenta comprador de prueba (navegador en incógnito, sin sesiones reales de Mercado Pago o Mercado Libre).
1. Con la cuenta conectada y el secreto cargado, confirmar un pedido con Mercado Pago. Se abre el checkout en la misma pestaña; la orden queda `generada`/`pendiente` hasta pagar.
2. Pagar con las tarjetas de prueba (`APRO` aprueba, `CONT` queda pendiente, `OTHE` rechaza). Al volver a `done`, el polling debe mostrar "Cobrado" o "Pago pendiente" en ≤ 1 min.
3. Repetir la notificación desde el panel (Simulate notification) y verificar que el pago no se confirma dos veces (un evento `webhook` nuevo, sin cambio de estado).
4. Cancelar una orden con checkout pendiente: la orden queda cancelada y el cobro se cancela en Mercado Pago (o queda vencido si la cancelación falla).
5. Con Mercado Pago conectado pero sin secreto: `GET /public/payment-methods` no ofrece `mercadopago` y Medios de pago muestra el aviso; al cargar el secreto vuelve a ofrecerse.

**Cómo simular el webhook**
- En el panel de Mercado Pago de la app: *Webhooks > Configuración > Test*, URL `https://<tu-api-publica>/webhooks/mercadopago` y evento **Order (Mercado Pago)**. Usar *Simulate notification*: Mercado Pago envía un POST real firmado con la clave Test. La respuesta debe ser 200 vacío; 401 indica que el `webhook_secret` cargado no es el de ese ambiente.
- Local: exponer el backend con un túnel (por ejemplo `ngrok http 3000`) y poner esa URL pública en `PUBLIC_API_URL` o directamente en el panel Test. El manifest usa `data.id` del query y `x-request-id`/`x-signature`, así que también se puede reproducir con `curl` calculando el HMAC:

```bash
# Windows PowerShell: calcula ts y v1 con node y hace el POST firmado
node -e "const c=require('node:crypto');const s='<webhook_secret>';const id='ORDTST...';const req='req-manual';const ts=Date.now().toString();const m='id:'+id.toLowerCase()+';request-id:'+req+';ts:'+ts+';';console.log(JSON.stringify({ts,sig:c.createHmac('sha256',s).update(m).digest('hex')}))"
# luego: POST /webhooks/mercadopago?data.id=<ORDTST...>&type=order con x-request-id: req-manual y x-signature: ts=<ts>,v1=<sig>
```

- Una firma inválida debe responder 401 y no tocar el cobro; una orden que no existe en `mercadopago_charges` responde 200 sin cambios.

### Pantallas (#80, RF-020)

Automated (`backend/test/screens/screens.use-cases.spec.ts`):
- Alta: `STORE_NOT_FOUND` si el local no es del tenant (sin insertar); token base64url de 43 caracteres y `player_url` con el slug del tenant (`WEB_ORIGIN_TEMPLATE`); dos altas generan tokens distintos; el nombre se guarda sin espacios en los extremos (TC-059).
- Listado: `STORE_NOT_FOUND`; consulta al repositorio con `tenant_id` y `store_id`; cada pantalla incluye `player_url` e incluye las inactivas.
- Edición: 400 `EMPTY_UPDATE` sin campos (sin tocar el repositorio); 404 `SCREEN_NOT_FOUND` si la pantalla no es del tenant; guarda solo los campos enviados con el nombre sin espacios; desactivar con `is_active: false`; la respuesta incluye `player_url`.

Manual (contra la base): `PATCH /screens/:id` con `{"is_active": false}` da 200 y luego `GET /player/:token/playlist` da 404 `SCREEN_NOT_FOUND`; reactivarla vuelve a dar 200; `{}` da 400 `EMPTY_UPDATE`; el id de una pantalla de `local1` con el token de `local2` da 404; `updated_at` cambia tras la edición.

Player (automated, `mobile/src/lib/playlist-rules.test.ts`):
- PL-37 `activeItems(payload, now)`: inicio de franja inclusivo y fin exclusivo, franjas contiguas (a las 12:00 manda la segunda), conversión de día (lunes=1, domingo=64 con `getDay()` domingo=0), máscara de varios días, franja activa sin items cae al por defecto, sin franja ni por defecto da lista vacía.
- PL-38 `advance`/`receivePlaylist`: la selección se reevalúa al terminar el elemento en curso (cambio de franja sin nueva consulta); una franja distinta reinicia desde el primer item; una playlist nueva espera al fin del elemento; el caché y la validación (`parsePlaylist`) aceptan el payload `default` + `slots` y rechazan franjas o items inválidos.
- PL-39 (manual, reproductor web) Con una franja que empieza en 2 minutos y la pantalla reproduciendo el por defecto, el cambio ocurre al terminar el elemento en curso; sin por defecto ni franja activa, la franja arranca dentro de 15 s; con la red cortada el cambio ocurre igual.

Backoffice UI, sección Pantallas (automated: `mobile/src/lib/schedule-rules.test.ts` y `content-rules.test.ts`; el resto es manual):
- PL-40 (automatizado) `daysLabel` ("Lun a Vie", "Fin de semana", "Todos los días", rangos y listas), `DAY_SHORTCUTS`, `startOptions`/`endOptions` (pasos de 30 min, fin hasta 23:59), `formatTime`, `slotLabel` ("Lun a Vie · 8:00 a 12:00"), `activePlaylistId` (franja por día y hora local, fin exclusivo, sin nada = null, lista vacía cae al por defecto), `updateSlot`/`removeSlotAt`, `setDefault`/`addSlot`/`removeAssignment`, `toInput`, `itemsPayload` (los videos no envían duración) y los mensajes de error (`SLOT_OVERLAP` = "Ese horario se superpone con otro de esta pantalla.", `MEDIA_IN_USE`).
- PL-41 (manual) Pestañas Pantallas / Listas / Imágenes y videos. Cada tarjeta de pantalla muestra miniaturas y "Ahora: <lista>" según el día y la hora actuales; "Sin contenido" si no hay nada. Cambiar el horario de una pantalla y volver a la pestaña actualiza la tarjeta.
- PL-42 (manual) Primer uso: en una pantalla sin nada asignada, "Subir imagen o video" sube el archivo, crea una lista con el nombre de la pantalla y la deja en "Siempre muestra" (3 toques); un archivo inválido o demasiado grande muestra el error sin crear nada.
- PL-43 (manual) Detalle de pantalla: cambiar "Siempre muestra" (incluida "Nada") guarda al instante y muestra "Guardado"; agregar/editar un horario especial con días rápidos, días sueltos y horas de lista (sin texto libre); un horario superpuesto vuelve al estado anterior y muestra el mensaje de superposición; quitar un horario pide confirmación; "Conectar al televisor" está plegado, copia el enlace y no habla de "token".
- PL-44 (manual) Editor de lista: "+ Agregar" con "Subir nuevo" y "Elegir de los ya subidos"; duración de imagen con +/− (3 a 60); reordenar y quitar; los cambios se guardan solos (recargar conserva orden y duraciones; salir enseguida no pierde el último cambio); renombrar guarda al salir del campo. "Se muestra en": tildar una pantalla de cualquier local la deja en su "Siempre muestra", destildar la deja en "Nada"; los horarios especiales aparecen como "También en horario especial" y solo se editan desde la pantalla. Eliminar lista pide confirmación.
- PL-45 (manual) Imágenes y videos: grilla con miniaturas, subir, eliminar con confirmación; borrar uno usado en una lista muestra "Está en uso en una lista; quitalo de la lista primero." y el archivo sigue.
- PL-46 (manual, permisos) Sin `content:*` solo se ve la pestaña Pantallas (sin miniaturas) y no hay creación de listas ni subidas; sin `screens:update` el detalle de pantalla, los horarios y "Se muestra en" son de solo lectura (sin botones que no hagan nada).

Pending: supertest con base para el aislamiento por tenant, el orden por `created_at`, el `UPDATE` parcial en SQL, los 400 de `name` (vacío o de más de 80) e `is_active` no booleano, `screenId` no UUID, los 400 de validación (`store_id` no UUID, nombre vacío o de más de 80) y el 403 sin permiso; que la URL abra el reproductor (TC-059, depende del reproductor); TC-060 y TC-151 (R2).

### Biblioteca de medios y playlists (RF-018, RF-019; feature `playlists-pantallas`)

La biblioteca (`/content`) y las playlists (`/playlists`) son del tenant. Los casos de esta sección usan los ids `PL-xx` y no están contados en la tabla formal de TC (que conserva su numeración); cuando un TC existente cambia de comportamiento, se anota cuál.

Automated (`backend/test/content/content.use-cases.spec.ts`; la duración de video va detrás del puerto `IVideoProbe`, sin ffprobe en los tests):
- PL-01 Tipo por contenido real: JPG y MP4 reconocidos por magic bytes; un `.exe` renombrado da 415 `UNSUPPORTED_MEDIA_TYPE` sin guardar archivo (TC-053).
- PL-02 Alta de imagen: 5 242 880 bytes aceptado y 5 242 881 da 413 `MEDIA_TOO_LARGE`; se guarda en el tenant con `duration_seconds: null` (la duración es del item de playlist) y la `url` bajo `/media` (TC-052, ya no se agrega "al final de una lista").
- PL-03 Alta de video: la duración se mide antes de guardar (un video inválido nunca se sube); 60 s aceptado y 61 s da 422 `VIDEO_TOO_LONG` sin llamar a `storage.save` (TC-055, TC-056); 52 428 800 bytes aceptado y 52 428 801 da 413 (TC-054); lectura fallida da 422 `MEDIA_UNREADABLE` sin guardar; si falla el insert se borra el archivo.
- PL-04 Listado: consulta solo con `tenant_id` (biblioteca del tenant, sin `store_id`); sin `file_path` en la respuesta.
- PL-05 Borrado: 404 `MEDIA_NOT_FOUND` si no existe en el tenant (otro tenant incluido); **409 `MEDIA_IN_USE`** cuando la FK `ON DELETE RESTRICT` rechaza el borrado (error 23503) y el archivo se conserva; otros errores de base se propagan; sin conflicto, borra la fila y después el archivo.

Automated (`backend/test/content/playlists.use-cases.spec.ts`):
- PL-06 Playlists: listado y alta con `tenant_id`; renombrar y borrar dan 404 `PLAYLIST_NOT_FOUND` si la playlist es de otro tenant.
- PL-07 Detalle: 404 sin leer items si no es del tenant; items en orden con `url` y duración efectiva (la del item en imágenes, la real en videos).
- PL-08 `PUT /playlists/:id/items`: 404 `PLAYLIST_NOT_FOUND`; 404 `MEDIA_NOT_FOUND` si algún medio es de otro tenant (nada se guarda); 422 `DURATION_REQUIRED` (imagen sin duración); 422 `DURATION_NOT_ALLOWED` (video con duración); el mismo medio repetido con duraciones distintas (5 s y 20 s) y el video guardado con duración `null`; lista vacía vacía la playlist.
- PL-09 Pantallas de la playlist: 404 si no es del tenant; devuelve pantallas de cualquier local con `days/start/end` y hora como `HH:MM` (`null` = por defecto).
- Permisos (`backend/test/roles/route-permissions.spec.ts`): todas las rutas de `PlaylistsController` exigen permisos y el empleado no puede leerlas ni editarlas.

Manual (contra la base; la base se recrea con `001_schema.sql`):
- PL-10 Subir una imagen y un video, crear dos playlists y poner el mismo medio en ambas: `DELETE /content/:id` da 409 `MEDIA_IN_USE` y el archivo sigue en `UPLOADS_DIR`; vaciar ambas playlists (`PUT items` con `[]`) y repetir el borrado da 204 y el archivo desaparece.
- PL-11 `PUT /playlists/:id/items` con la misma imagen dos veces (5 s y 20 s) y un video: `GET /playlists/:id` devuelve 3 items con posiciones 1 a 3 y duraciones 5, real del video y 20; con `duration_seconds: 2` o `61` da 400 (límite 3 a 60: probar 2 y 3, 60 y 61; TC-057 ahora se aplica al item de playlist).
- PL-12 Aislamiento (RNF-012): con el token de `local2`, `GET /playlists/:id`, `PUT items`, `DELETE` y `GET /playlists/:id/screens` de una playlist de `local1` dan 404; poner en `PUT items` un `media_id` de `local1` da 404 `MEDIA_NOT_FOUND`; `GET /content` solo lista los medios del propio tenant.
- PL-13 Borrar una playlist borra sus items y sus asignaciones a pantallas, y los medios siguen en la biblioteca.
- PL-14 (esquema) Aplicar `001_schema.sql` dos veces sobre una base limpia: la segunda corrida no cambia nada; `playlist_items` rechaza duración 2 y posición repetida; `media_items` rechaza una imagen con duración y un video sin ella.
- PL-15 (no funcional, rendimiento) `GET /playlists/:id` y `PUT items` con 100 items (el máximo) responden en menos de 500 ms (meta propuesta; pendiente de medir).

Pending: supertest con base para el aislamiento por tenant, el `unnest ... WITH ORDINALITY` de `replaceItems` y la transacción, el 403 sin permiso, los 400 de validación (`playlistId` no UUID, nombre vacío o de más de 80, más de 100 items, `duration_seconds` fuera de 3 a 60) y el 413 real del video de 50 MB; TC-148 y TC-150 (k6); TC-058 (Playwright, el reordenamiento ahora es de items de playlist y depende del reproductor).

### Agenda de pantalla (feature `playlists-pantallas`, RF-019, RF-020, RF-021)

Automated (`backend/test/screens/screen-schedule.spec.ts`):
- PL-20 Solape (función de dominio pura `slotsOverlap` / `findOverlap`): comparten un día y los intervalos se cruzan; un intervalo contiene al otro; mismo horario con un solo día en común; **no** se solapan si solo se tocan en el borde (`08:00-12:00` y `12:00-14:00`) ni si no comparten ningún día aunque el horario coincida; `findOverlap` devuelve los índices del primer par o `null`.
- PL-21 Franja válida (`isValidSlot`): `end` posterior a `start` (iguales o invertidos son inválidos, una franja no cruza la medianoche) y `days` entre 1 y 127 (0 y 128 inválidos).
- PL-22 `GET /screens/:id/schedule`: 404 `SCREEN_NOT_FOUND` si la pantalla es de otro tenant; sin asignaciones devuelve `default_playlist_id: null` y `slots: []`; separa el por defecto de las franjas con hora `HH:MM`.
- PL-23 `PUT /screens/:id/schedule`: 404 `SCREEN_NOT_FOUND` sin guardar; 422 `INVALID_SLOT`; 422 `SLOT_OVERLAP` con `details.slots` = índices de las franjas que chocan; acepta franjas contiguas, la misma playlist en varias franjas y días distintos a la misma hora; 404 `PLAYLIST_NOT_FOUND` si alguna playlist es de otro tenant (consulta con el `tenant_id` y no guarda); sin por defecto guarda `null`; agenda vacía quita todo sin consultar playlists.

Automated (`backend/test/screens/get-playlist.use-case.spec.ts`):
- PL-24 Token inexistente, de pantalla o local inactivo, o de otro tenant: 404 `SCREEN_NOT_FOUND`, sin leer la agenda (la consulta filtra por `tenant_id`, token y ambos `is_active`).
- PL-25 Respuesta con claves en el orden del contrato (`version`, `poll_interval_seconds`, `store`, `qr_url`, `default`, `slots`), `poll_interval_seconds` 30, `qr_url` = origen del tenant + `/` + slug del local + `?src=` + `screen_id`.
- PL-26 `default` con los items de su playlist (`media_id`, `type`, `url`, `duration_seconds` efectiva) o `null`; cada franja con `days`, `start`/`end` `HH:MM` e items de su playlist; una playlist vacía da `items: []`; los items de todas las playlists se leen en una sola consulta con el `tenant_id`.
- PL-27 Sin asignaciones: `default: null`, `slots: []`, sin consultar items y versión de 16 hex.
- PL-28 `version` estable con los mismos datos y distinta al cambiar la duración de un item, agregar o reordenar items, el nombre o slug del local, la playlist por defecto, quitar el por defecto, agregar una franja, o los días, el inicio o el fin de una franja (RF-023).

Manual (contra la base):
- PL-29 `GET /player/:token/playlist` con el `X-Tenant-Slug` del tenant da 200 con `ETag: "<version>"` y `Cache-Control: no-cache`; repetirlo con `If-None-Match` igual da 304 sin cuerpo; tras `PUT /screens/:id/schedule` o `PUT /playlists/:id/items` pasa a 200 con otra versión; desactivar la pantalla o el local da 404; el token de `local1` con el `X-Tenant-Slug` de `local2` da el mismo 404.
- PL-30 Asignar la misma playlist a pantallas de dos locales del tenant (`PUT schedule` en cada una): `GET /playlists/:id/screens` lista ambas con su local; con un `screenId` o `playlist_id` de otro tenant `PUT` da 404 y no cambia nada.
- PL-31 Dos franjas solapadas (`days` 31 `08:00-12:00` y `days` 4 `11:00-13:00`) dan 422 `SLOT_OVERLAP`; `08:00-12:00` y `12:00-14:00` se aceptan; `end` igual a `start` da 422 `INVALID_SLOT`; `days: 0`, `"7:00"` o `"24:00"` dan 400.
- PL-32 Borrar una playlist asignada: `GET /screens/:id/schedule` ya no la muestra y el player la omite en la siguiente consulta.
- PL-33 (esquema) La base rechaza una segunda playlist por defecto para la misma pantalla (`uq_screen_playlists_default`), una franja con `end_time <= start_time` y una fila con `days` pero sin horas (`ck_screen_playlists_schedule`).
- PL-34 (no funcional, rendimiento) `GET /player/:token/playlist` de una pantalla con por defecto y 10 franjas de 100 items cada una responde en menos de 500 ms p95 con 100 pantallas consultando cada 30 s (meta propuesta, pendiente de medir con k6; reutiliza `perf/k6/stress.js`).
- PL-35 (no funcional, sin red) El reproductor con la última respuesta guardada cambia de por defecto a franja y viceversa por su reloj local aunque no haya red (cubierto en `mobile`, ver `playlist-rules.test.ts`).
- PL-36 (no funcional, seguridad) Con el token de `local2`, `GET`/`PUT /screens/:id/schedule` de una pantalla de `local1` dan 404 (RNF-012); un empleado recibe 403 en ambos.

Pending: supertest con base para el aislamiento por tenant, el reemplazo transaccional (`DELETE` + `unnest` con `JOIN playlists`), el 403 sin permiso y los 400 de validación (`days`, `HH:MM`, UUID, más de 50 franjas); PL-34 con k6.

### Vinculación de TV con código (feature `pantallas-vinculacion`, RF-020, HU-13)

Automated (`backend/test/screens/screen-pairing.spec.ts`):
- Dominio: el código tiene 6 caracteres del alfabeto sin 0/O/1/I; `claim_secret` base64url de 43 caracteres y distinto en cada llamada; `normalizePairingCode` acepta guion, minúsculas y espacios (TC-239, TC-240).
- Crear: devuelve código, `claim_secret` y vencimiento a 10 minutos; borra los vencidos del tenant; reintenta con otro código si el primero ya existe.
- Consultar (`claim_secret`): 404 `PAIRING_NOT_FOUND` si no existe, venció o es de otro tenant; `pending` mientras nadie vincule; `paired` con el token y borra la fila; con la pantalla inactiva no entrega token ni borra (TC-241, TC-243).
- Vincular: 404 `SCREEN_NOT_FOUND` si la pantalla no es del tenant (sin vincular); normaliza el código; 404 `PAIRING_CODE_INVALID` si el repositorio no vincula nada (inexistente, vencido, ajeno o ya vinculado; TC-240).

Manual (contra la base, `database/scripts/005_screen_pairings.sql` aplicado): `POST /player/pairings` da 201 con `code`, `claim_secret` y `expires_at` a 10 minutos; `GET /player/pairings/:claim_secret` da `pending`; `POST /screens/:id/pair` con el código da 204 y el `GET` siguiente da `paired` con el token, y el `GET` posterior 404; con `expires_at` en el pasado ambos dan 404 (TC-242); `X-Tenant-Slug` de otro tenant da 404 en el `GET` y en el `pair`; el mismo `code` no se puede vincular dos veces; desactivar la pantalla antes del `GET` deja `pending`.

Automated frontend (`mobile/src/lib/pairing-rules.test.ts`): formato `XXX-XXX`; normalización de lo que tipea el dueño (minúsculas, guion, espacios, tope de 6); decisión del sondeo (`paired`, `pending`, 404 o vencido local pide código nuevo, error de red sigue esperando); mensaje "Código inválido o vencido" ante `PAIRING_CODE_INVALID` (TC-239, TC-240, TC-242).

Manual frontend (web, TC-239 a TC-243; requiere el script 005 aplicado):
1. Abrir `/local1/screen` sin token guardado: se ve el código grande `XXX-XXX` con la instrucción "Pantallas → tu pantalla → Vincular TV".
2. En el panel, Pantallas → la pantalla → "Conectar al televisor": tipear el código en minúsculas o con guion y tocar "Vincular": aparece "TV vinculada" y en menos de ~4 s el televisor empieza a reproducir.
3. Recargar `/local1/screen`: sigue reproduciendo sin pedir código (token en `localStorage`, la URL no lo contiene). `/local1/screen/<token>` sigue funcionando igual.
4. Tipear un código inexistente, vencido o ya usado: "Código inválido o vencido" y no se vincula nada.
5. Dejar `/local1/screen` más de 10 minutos sin vincular: el código se renueva solo; el anterior ya no sirve.
6. Cortar la red mientras el televisor espera: no se rompe y retoma el sondeo al volver.
7. Desactivar la pantalla vinculada: el reproductor recibe 404, borra el token guardado y `/local1/screen` vuelve al modo vinculación con un código nuevo.
8. Usuario sin `screens:update`: no ve el campo de código, solo el enlace.
9. Pantalla completa: en `/local1/screen` (código o reproductor) y en `/local1/screen/<token>`, presionar OK en el control (o cualquier tecla / un toque) pasa a pantalla completa. Tras recargar hay que volver a presionar OK (el navegador exige un gesto del usuario).

Pending: supertest con base para el aislamiento por tenant, la expiración en SQL (`now()`), el `UPDATE ... RETURNING` atómico y el 403 sin `screens:update`; limitar la tasa de intentos contra `/screens/:id/pair` (TC-244).

### Reproductor: playlist (#71, RF-021 a RF-024)

Las pruebas del payload (token, claves, versión) están en "Agenda de pantalla" arriba (PL-24 a PL-29). El contrato anterior (`items` planos por local, contenido visible y `sort_order`) ya no existe: el payload es `default` + `slots`.

### Sesión: `GET /me` (#21, RF-007, RF-009)

Automated (`backend/test/auth/get-me.use-case.spec.ts`):
- Devuelve `user`, `tenant`, `stores` y `permissions` con el formato del contrato; los locales se consultan por `tenant_id`, solo se listan los activos y los permisos salen de `getPermissionCodesByUserId` con el `tenant_id` de la solicitud (la misma consulta de `PermissionsGuard`; `null` en el contexto admin).

Manual (contra la base): con el JWT del `owner` de `local1` y el `X-Tenant-Slug` de `local1`, `GET /me` da 200 con todos los permisos y sus locales activos; con el `employee` solo los permisos de lectura de órdenes, productos y categorías; sin JWT da 401; con el JWT de `local1` y el `X-Tenant-Slug` de `local2` da 403 `NOT_A_MEMBER`; desactivar un local lo quita de `stores`.

Pending: supertest con base para el aislamiento por tenant y el 401/403.

### Configuración del local (#79, RF-003, RF-004, RF-033)

Automated (`backend/test/stores/stores.use-cases.spec.ts`):
- Listado: consulta al repositorio con `tenant_id`; cada local incluye `self_order_url` (slug del tenant en `WEB_ORIGIN_TEMPLATE` + `/` + slug del local).
- Detalle: devuelve el local con `self_order_url`; `STORE_NOT_FOUND` si no es del tenant.
- Edición: guarda solo los campos enviados con el nombre sin espacios en los extremos; `whatsapp_number: null` llega al repositorio para borrarlo (TC-104); `EMPTY_UPDATE` (400) sin campos, sin tocar el repositorio; `STORE_NOT_FOUND` si el local no es del tenant.

Pending: supertest con base para el aislamiento por tenant (404 de un local de otro tenant), el `UPDATE` parcial en SQL, los 400 de validación (nombre vacío o de más de 150, `address` de más de 255, `phone` de más de 50, `slug`/`is_active` ignorados), el 403 sin permiso, `storeId` no UUID y el número inválido con mensaje de formato internacional (TC-103, TC-105); TC-102; TC-131 y TC-173 (k6). La UI del backoffice (360 px, RNF-007) depende de #20 y #14.

### Imagen de producto (#51, RF-012)

Automated (`backend/test/products`):
- `image-type.spec.ts`: magic bytes JPG, PNG y WebP; GIF, exe renombrado, RIFF no WebP y buffers cortos devuelven null; límite 5 242 880 (TC-035).
- `product-image.use-cases.spec.ts`: 415 `UNSUPPORTED_MEDIA_TYPE`, 422 `MEDIA_UNREADABLE`, 404; orden escribir nuevo, actualizar base, borrar viejo; el archivo nuevo se borra si falla la base; quitar imagen; borrar producto borra el archivo.
- `local-image-storage.spec.ts`: sharp real en un directorio temporal; PNG de 4000 px queda en 1280 px o menos (TC-036), una imagen de 200 px no se agranda, bytes corruptos dan 422 sin dejar archivos.
- `media-http.spec.ts`: supertest con app Nest mínima; 5 242 880 bytes aceptado y 5 242 881 da 413 con `code: MEDIA_TOO_LARGE` (TC-033, TC-034); `GET /media/*` responde con `Cache-Control: public, max-age=31536000, immutable` aunque un middleware rechace toda ruta (sin tenant), 404 si no existe, sin listado de directorios ni path traversal. Con Cloudinary activo (`serveMedia` con un resolver ruta → URL) responde 302 con `Location` = URL que devuelve el resolver, sin pasar por el middleware de tenant, y 404 ante traversal (`..`, `%2e%2e`, `%2f`, `%5c`), ruta vacía o `%` inválido.
- `test/media/cloudinary-media.spec.ts` (SDK `cloudinary` simulado): `cloudinaryEnabled` depende solo de `CLOUDINARY_URL`; `cloudinaryUrl` arma la URL con el helper del SDK (`image` para jpg/png/webp, `video` para mp4, `public_id` sin extensión, `secure: true`); `uploadMedia` usa `upload_stream` con `public_id`, `resource_type` y `overwrite: false`, y rechaza si Cloudinary falla; `removeMedia` llama a `destroy` con `resource_type` e `invalidate: true`.
- `test/media/cloudinary-storage.spec.ts`: `CloudinaryImageStorage` sube la imagen reducida a 1280 px con nombre `<tenant>/products/<uuid>.<ext>` y con bytes corruptos da 422 sin subir; `CloudinaryContentStorage` sube los bytes intactos a `<tenant>/content/<uuid>.<ext>`; en ambos `remove` no lanza si Cloudinary falla (solo `warn`).

Manual (almacenamiento en Cloudinary; cuenta real con `CLOUDINARY_URL` definida): subir una imagen de producto y un video de pantalla y comprobar en la Media Library que aparecen como `<tenant>/products/<uuid>` (tipo Image) y `<tenant>/content/<uuid>` (tipo Video); `GET /media/<tenant>/products/<uuid>.<ext>` sin `X-Tenant-Slug` da 302 a `https://res.cloudinary.com/<cloud>/image/upload/...` y la imagen se descarga; `GET /media/<tenant>/content/<uuid>.mp4` da 302 a `.../video/upload/...` y el video se reproduce; `GET /media/..%2f..%2fx` da 404; quitar la imagen elimina el recurso `image`, y borrar un contenido de video elimina el recurso `video` (si el `destroy` no usara `resource_type: video` el video quedaría huérfano); subir un MP4 corrupto da 422 `MEDIA_UNREADABLE` y no deja ningún recurso; sin `CLOUDINARY_URL` los archivos siguen en `UPLOADS_DIR` y `/media` los sirve con 200; límites de la app (imagen 5 MB, video 50 MB) por debajo de los del plan de Cloudinary.

Pending: supertest del endpoint real `PUT/DELETE /products/:id/image` con base (403 sin permiso, 404 de otro tenant, 400 sin `file`); TC-037 manual en Android físico; TC-142 (k6).

### Roles (BU-021)

Automated (`backend/test/roles`; from `backend/` run `npx jest --rootDir . --modulePaths "<rootDir>"`):
- `get-roles.spec.ts`: lists roles from the repository.
- `get-role-by-id.spec.ts`: returns a role; `NotFoundException` when missing.
- `get-role-permissions.spec.ts`: returns role permissions, `[]` when none, `NotFoundException` for an unknown role (without querying permissions), deduplicates by `permission_id`.

Manual:
- Apply `database/scripts/001_schema.sql` twice (on a DB that already has it, and on a fresh one): no errors (idempotent), comments re-applied.
- Role with no rows in `roles_permissions` returns `[]` from `getPermissionsByRoleId`.
- Unknown role id returns 404 once an HTTP controller exposes the use cases.
- Duplicate `permissions.code` or duplicate `(role_id, permission_id)` is rejected.

### Login uniform 401 (BU-021, TC-017)

Automated (`backend/test/auth/login-user.spec.ts`):
- Unknown email, inactive user and wrong password all throw 401 `Las credenciales no son correctas`.

### JWT auth guard (BU-021)

Automated (`backend/test/auth/jwt-auth.guard.spec.ts`):
- `@Public()` route is allowed without token (`verify` not called).
- Missing `Authorization` header, non-Bearer scheme, or `verify` rejection (expired/invalid) throw `UnauthorizedException`.
- Valid token returns true, sets `request.user` to the payload, and calls `verify` with the raw token.

Manual:
- Protected endpoint without token: 401.
- Protected endpoint with expired or tampered token: 401, no internal error detail in the body.
- Protected endpoint with valid token from `/auth/login`: reaches the handler.
- `/auth/register` and `/auth/login` still reachable without token.

### Permissions guard (BU-021)

Automated (`backend/test/roles/permissions.guard.spec.ts`):
- `@Public()` route is allowed without querying the DB.
- No `@RequirePermissions` (or empty list) is allowed without querying the DB.
- Missing `request.user` throws `ForbiddenException`.
- User lacking one of the required codes throws `ForbiddenException`.
- User holding all required codes returns true; repository called with `request.user.sub` and the request tenant id.
- Owner in tenant A and employee in tenant B: in B only the employee codes count (403 on `employees:create`).
- Without a tenant (admin context) a non-root user gets 403 without querying the codes.
- `roles/postgre-role.repository.spec.ts`: role codes come from the active `users_tenants` row of the tenant (`users_roles` only contributes `root`), direct codes are filtered by `tenant_id`, `null` tenant is passed through, and both queries run in parallel.

Manual:
- User without the required permission: 403.
- User with the required permission: 200.
- Permission revoked in DB takes effect on the next request without re-login.
- Route without `@RequirePermissions` only needs a valid token.

### Membership guard (BU-021, RNF-012)

Automated (`backend/test/tenants/membership.guard.spec.ts`):
- `@Public()` route is allowed without querying the DB.
- Missing `request.user` throws `ForbiddenException` with code `NOT_A_MEMBER`.
- Missing `request.tenant` throws `ForbiddenException` with code `NOT_A_MEMBER`.
- Non-member (repository returns false) throws `NOT_A_MEMBER`; repository called with `(tenant_id, sub)`.
- Active member returns true.

Manual:
- Token of a `local1` user sent with `X-Tenant-Slug: local2`: 403 `NOT_A_MEMBER` (TC-122).
- `users_tenants` row with `is_active = false`: 403 `NOT_A_MEMBER`.
- Active member: request reaches the handler.
- Public routes are unaffected.

### Categories (#51, RF-010)

Automated (`backend/test/categories/categories.use-cases.spec.ts`, mocked repositories):
- List and create: 404 `STORE_NOT_FOUND` when the store is not in the tenant (no repository call); queries are scoped by `tenant_id`.
- Create: `sort_order` defaults to 0, the name is trimmed, a duplicate name gives 409 `CATEGORY_NAME_TAKEN` (TC-028 logic).
- Update: scoped by tenant, trims the name, 404 `CATEGORY_NOT_FOUND` for a missing or other-tenant id, 409 `CATEGORY_NAME_TAKEN`.
- Delete: 404 `CATEGORY_NOT_FOUND`, 409 `CATEGORY_HAS_PRODUCTS` (TC-027 logic).

Manual (backend running with the dev seed, owner token of `local1`):
- `POST /categories` with name `"  Bebidas "` and no `sort_order`: 201, `name` trimmed, `sort_order` 0.
- Same name in another case in the same store: 409 `CATEGORY_NAME_TAKEN`; same name in another store: 201.
- `GET /categories?store_id=<uuid>`: ordered by `sort_order`, `name`; store of another tenant: 404 `STORE_NOT_FOUND`; missing or non-UUID `store_id`: 400.
- `PATCH`/`DELETE` with a category id of another tenant: 404; non-UUID id: 400; delete with products: 409 `CATEGORY_HAS_PRODUCTS`.
- Employee token: 403 on POST, PATCH and DELETE.
- SKU: `POST` without `sku`: 400. Same SKU twice in the same tenant, in two stores and with different case (`ab-1` / `AB-1`): second returns 409 `SKU_ALREADY_EXISTS`. Same SKU in another tenant: 201. `PATCH` of a legacy product (null `sku`) without `sku`: 400 `SKU_REQUIRED`; with `sku`: 200. A concurrent duplicate hits the unique index and also returns 409.
- Mobile (`product-rules.test.ts`): SKU required, max 64, 409/400 messages in Spanish. Backoffice editor: SKU field and the "Etiquetas" multi-select (active tags only; an inactive tag already assigned can be removed but not re-added); editing a legacy product requires filling the SKU.
- Supertest cases TC-026..TC-029 stay pending (no e2e harness with a test DB yet); the pg error mapping (23505, 23503) is only verified manually.

### Products (#51, RF-011/RF-013)

Automated (`backend/test/products/products.use-cases.spec.ts`, mocked repositories):
- List: 404 `STORE_NOT_FOUND` (no repository call); filters passed scoped by tenant; `is_available` query transform maps `"false"` to `false` and `"true"` to `true`.
- Get: 404 `PRODUCT_NOT_FOUND` for a missing or other-tenant id.
- Create: 404 `STORE_NOT_FOUND`; 404 `CATEGORY_NOT_FOUND` when the category belongs to another store; price `0`, `0.00`, `0.0`, `-1` rejected with 400, `0.01` accepted (TC-031/TC-032 price logic); defaults (`is_available` true, `sort_order` 0, `description` null, name trimmed); 422 `PRODUCT_LIMIT_REACHED` at 200 products, 199 accepted.
- Update: 400 with no fields; price 0 rejected; undefined keys are not forwarded; `description: null` is forwarded; 404 `PRODUCT_NOT_FOUND`; changing `category_id` validates the category against the product's store.
- SKU: create requires `sku` (DTO) and trims it; duplicate in the tenant (checked through the repository, any store or case) returns 409 `SKU_ALREADY_EXISTS`; `tags` defaults to `[]` and is validated against the closed list (the four tag errors are in the tags section); update of a product without stored SKU and no `sku` in the body returns 400 `SKU_REQUIRED`; update with a taken `sku` (excluding the product itself) returns 409; PATCH DTO rejects `null`, blank and over-64 `sku`.
- Delete: 404 `PRODUCT_NOT_FOUND`; returns `image_path` for later file cleanup (T4).
- Response: `image_path` maps to `image_url` (`/media/<path>` or `null`) and is not exposed.

Manual (backend running with the dev seed, owner token of `local1`):
- `POST /products` with `price: "1500"`: 201, `price` returned as `"1500.00"`, `image_url` null, `is_available` true.
- `price` `"0"`, `"0.00"`, `"10.999"`, `""`: 400. Category of another store or tenant: 404 `CATEGORY_NOT_FOUND`.
- `GET /products?store_id=<uuid>&is_available=false`: only unavailable products, ordered by `sort_order`, `name`; missing `store_id`: 400.
- `PATCH` with `{}`: 400; `{ "is_available": false }` updates only that field and `updated_at`; `{ "description": null }` clears it.
- `DELETE` returns 204; a second `DELETE` returns 404; product ids of another tenant: 404.
- 201st product in a store: 422 `PRODUCT_LIMIT_REACHED`.
- Employee token: 403 on POST, PATCH and DELETE.
- Admin catalog filters, automated (`mobile/src/lib/product-rules.test.ts`, `filterAdminProducts`): category, name match, SKU match, null SKU, case and accent insensitive, trimmed and blank query (no filter), `onlyAvailable`, combined filters.
- Admin catalog filters, manual (mobile admin, Catálogo tab): typing in "Buscar por nombre o SKU" narrows the list by name or SKU ("cafe" finds "Café"); the "Disponibles" chip hides unavailable products and combines with category and search; "Vista compacta" switches to dense rows (name, price; SKU and Disponible/No disponible on wide screens) and back, rows still open the editor with `products:update`; a search or filter with no matches shows "Sin resultados", while an empty category still shows "No hay productos".
- Supertest cases (TC-030, TC-038) stay pending (no e2e harness with a test DB yet); NUMERIC to string formatting and the count-then-insert limit race are only verified manually.

### Public catalog (#51, RF-013/RF-014)

Automated (`backend/test/products/get-public-catalog.use-case.spec.ts`, mocked repositories):
- 404 `STORE_NOT_FOUND` when the store lookup by slug returns `null` (missing, inactive or other-tenant store); no catalog query is made.
- Store and catalog are looked up with the tenant id; `is_available = true` filtering, ordering and omission of empty categories are done in SQL (not covered by Jest).
- Empty catalog returns `categories: []`.
- Lines are grouped by category keeping the received order.
- Product shape: `product_id`, `name`, `description` (null kept), `price`, `image_url` (`/media/<path>` or `null`), `tags` (array of codes ordered by `sort_order`, `[]` when the product has none); no `store_id`, `is_available` or `sku`. The root `tags` map carries `label`/`icon`/`color` only for the codes used in the catalog (`{}` when none).

Manual (backend running with the dev seed, `X-Tenant-Slug: local1`, no token):
- `GET /public/stores/<slug>/catalog`: 200; only available products; categories by `sort_order`, `name`; a category with all products unavailable is absent.
- Unknown slug, deactivated store, or slug of another tenant: 404 `STORE_NOT_FOUND`. Unknown tenant: 404 `TENANT_NOT_FOUND`.
- Set a product `is_available=false` via PATCH, then repeat the GET: it is gone (TC-038).
- Menu: each product renders its `tags` resolved with the catalog `tags` map; the card shows at most 2 (the `sin_tacc` PNG counts as one) and the detail sheet shows all (up to 5), each chip with its own `accessibilityLabel`; a product without tags shows none.
- Supertest cases (TC-038, TC-040..TC-042) stay pending (no e2e harness with a test DB yet); the SQL ordering and filtering are only verified manually.

### Etiquetas y alérgenos del producto (catálogo avanzado F1, sin RF)

Automated (`cd backend && npm test`):
- `products/product-tag.spec.ts`: `validateTagCodes` trims and drops blank codes, accepts empty input, rejects an unknown code with `TAG_NOT_FOUND`, a new inactive code with `TAG_INACTIVE`, a repeated code with `TAG_DUPLICATED` (all with `details.code`), accepts an inactive code the product already had, accepts up to 5 and rejects the sixth with `TOO_MANY_TAGS` (`details.limit` 5, `details.count` 6). Mirror of the closed presentation allowlists: `TAG_ICONS` and `TAG_COLORS` without duplicates and every icon token used by the script `014` seed belongs to the allowlist.
- `products/products.use-cases.spec.ts`: create defaults `tag_codes: []`, passes the trimmed/validated codes, and the four tag errors stop the write; update replaces the whole set (`tag_codes` forwarded), allows a PATCH with only `tags` (and `[]` clears them), does not touch tags when they are absent, and keeps an inactive tag already assigned.
- `products/get-public-catalog.use-case.spec.ts`: `tags: string[]` per product ordered by `sort_order` (links arrive unordered), root `tags` map with `label`/`icon`/`color` only for the used codes (inactive used tags included), `{}` and `[]` without tags, and one `findTagsByProductIds` call with the catalog product ids (no N+1).
- `products/public-catalog-cache.spec.ts`: the `ETag` changes when only the tag metadata of the catalog changes; `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug` and the 304 stay.
- `products/update-dto-null.spec.ts`: PATCH rejects `tags: null` and non-array or non-string values; POST accepts an optional string array (and treats `null` as absent); neither DTO exposes `gluten_free`.
- `roles/route-permissions.spec.ts`: `GET /tags` declares exactly `products:read` (the employee has it).
- `products/list-tags.use-case.spec.ts`: `GET /tags` maps `label_es` to `label`, keeps `icon`, `color`, `sort_order` and `is_active`, includes inactive tags and preserves the repository order.

Automated (`cd mobile && npm test`):
- `src/lib/product-tags.test.ts`: mirror of `TAG_ICONS` and `TAG_COLORS` against the backend allowlist, inherited keys (`toString`, `constructor`) resolve to no glyph, tag resolution keeps order and drops codes without metadata, the card shows at most 2 tags (`sin_tacc` included) and the card accessibility label includes the tag labels.
- `src/lib/api-catalog-tags.test.ts`: `getPublicCatalog` without `tags` returns `{}` and `[]` per product, ignores invalid entries and non-string codes, and an unknown color falls back to `accent`.

Manual (requires a database and a running backend):
- `POST`/`PATCH /products` with `tags`; a tag of another product or a code of another tenant's catalog never leaks (RNF-012); a product of another tenant returns 404 on `POST`/`PATCH`.
- `GET /tags` with the owner, root and employee tokens: 200 with the six tags ordered by `sort_order`; without a token: 401; a user that is not a member: 403.
- Apply `database/scripts/014_product_tags.sql` twice over a clean database and over one with data: the second run changes nothing; a product with `gluten_free = true` ends with the `sin_tacc` tag and the `gluten_free` column no longer exists.
- Supertest with a test database stays pending (same gap as the rest of the backend); the real transaction and `unnest` replacement are only verified manually.

### Disponibilidad por días y horarios (catálogo avanzado F2, sin RF)

Automated (`cd backend && npm test`):
- `shared/schedule.spec.ts`: `isValidSlot` (the screens rule, unchanged), `isValidAvailabilitySlot` (days 1 to 127, `HH:MM`, `24:00` only as `end`, `end` after `start`), `slotsOverlap` (shared day and crossing intervals; touching slots do not overlap; `24:00` as end of day), `findOverlap`, `compareSlots`, `toLocalParts` (weekday 1 to 64, local midnight `00:00`, both DST transitions of `America/New_York`) and `isWithinSlots` (start inclusive, end exclusive, empty list always inside, `20:00–24:00` covers `23:59`).
- `shared/availability.spec.ts`: `isAvailableNow` matrix — `is_available = false` wins, no slots anywhere is always available, the category restricts, category AND product intersect, minute borders, day change, a night pair split across the day change, `20:00–24:00` covers `23:59` but not the next `00:00`, and the same instant in another IANA zone.
- `products/products.use-cases.spec.ts`: create defaults `slots: []`; a PATCH with `slots` forwards the set and `[]` clears it; absent leaves them untouched; calling the use case directly (skipping the DTO), `validateSlots` returns 422 `INVALID_SLOT` for `end <= start` and for a malformed `HH:MM` (over HTTP the malformed shape is a 400 at the DTO); 422 `SLOT_OVERLAP` with the indices; `24:00` accepted.
- `categories/categories.use-cases.spec.ts`: PATCH with `slots` replaces the set and `[]` clears it; absent leaves it untouched; 422 `INVALID_SLOT` (`end <= start`; a malformed time only when the DTO is skipped) and 422 `SLOT_OVERLAP`.
- `stores/stores.use-cases.spec.ts`: PATCH validates and saves a valid IANA zone; the default zone is returned; an invalid zone returns 400 `INVALID_TIME_ZONE` and no write happens.
- `orders/place-order.spec.ts` (fixed clock): no slots records the order with the recalculated total; outside the window throws 409 `out_of_schedule` without saving or consuming a number; start border inside, end border outside; `is_available = false` wins; category ∩ product; a night pair split across the day; `20:00–24:00` at `23:59` accepted and at the next `00:00` rejected; evaluated in the store zone, not the server zone.
- `orders/create-order.use-case.spec.ts` and `orders/create-backoffice-order.use-case.spec.ts`: the shared rule applies to both order entry points (`out_of_schedule` outside, 201 inside at `11:59` local), no order is saved and no number consumed on 409.
- `orders/postgre-order.repository.spec.ts`: product and category slots are read per batch with `tenant_id` and `ANY`, time mapped to `HH:MM`, and no query runs without ids.
- `products/get-public-catalog.use-case.spec.ts`: `store.timezone`, category and product slots sorted by `days`/`start`/`end`, no time field in the body, no slot query with an empty catalog.
- `products/public-catalog-cache.spec.ts`: the same body produces the same `ETag` across requests (the payload has no time fields); `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug` and the 304 stay.
- `products/update-dto-null.spec.ts`: PATCH rejects `slots: null` and malformed shapes for products and categories; POST accepts `slots` as optional (including `null`); the 50-slot cap is `@ArrayMaxSize` (400 validation, no code).
- `products/postgre-product.repository.spec.ts` and `categories/postgre-category.repository.spec.ts`: `findSlotsBy*Ids` filters by tenant and batch and maps `TIME` to `HH:MM` including `24:00`; no query without ids; `replaceSlots` deletes and inserts on the same manager with the tenant filter and no `end` alias; `[]` still deletes and inserts no rows.
- `screens/screen-schedule.spec.ts` and the metrics time-zone tests stay green: the shared helpers are re-exported and screens keep their own validation (no `24:00`, device clock).

Automated (`cd mobile && npm test`):
- `src/lib/availability-rules.test.ts`: mirror of the backend format, `isValidAvailabilitySlot`, overlap, sorting, `toLocalParts` (weekday mask, h23, DST), `isWithinSlots` (borders, `24:00`), the availability matrix, `availabilityText` (all days, partial days, first slot plus "y N horarios más"), `nightSlots` (bit rotation, Sunday to Monday), `nightEndOptions`, `slotsFromSelection`, `slotsIntersect` (F2-N1), `effectiveSlots`, `effectiveAvailabilityText` (including "No disponible por ahora") and `slotLimitMessage`.
- `src/lib/catalog-availability.test.ts`: a product outside its window is disabled with the short label; category window applied to products without their own slots; effective window when both restrict; empty intersection explained; store timezone instead of the device one; night pair across the day change; `productIndex`; `scheduleLabels`.
- `src/lib/cart-availability.test.ts`: a line outside its schedule is marked and blocked; a line inside is untouched; a product absent from the catalog is not marked (the 409 covers it); no catalog blocks nothing; the 409 message names the schedule only when every reason is `out_of_schedule`, keeps the historic text for manual unavailability and mixes both.
- `src/lib/api-catalog-availability.test.ts`: missing `slots` defaults to `[]`, a missing or invalid `timezone` falls back to `America/Argentina/Buenos_Aires`, a valid zone is kept, malformed slots are dropped and the rest sorted, a non-array becomes `[]`, and `ApiError` dedupes the `details[].reason` values.
- `src/lib/timezones.test.ts`: the curated list is unique and IANA-valid, includes the default zone, labels known zones and falls back to the identifier; the selector adds the device and current zones once.
- `src/lib/admin-order-rules.test.ts`: `keepOrderable` and `buildOrderableCatalog` now use effective availability (manual toggle + slots + zone); a product outside its window is dropped, a product inside is kept.
- `src/lib/product-rules.test.ts` and `store-rules.test.ts`: the new error messages (`INVALID_SLOT`, `SLOT_OVERLAP`, `INVALID_TIME_ZONE`).

Manual (requires a database and a running backend):
- `POST`/`PATCH /products` and `PATCH /categories/:id` with `slots`: the set is replaced inside the owner transaction; a product or category of another tenant returns 404 (RNF-012); an employee gets 403 on `PATCH /stores/:id` (timezone) and `PATCH /categories/:id` (slots).
- `PATCH /stores/:id` with a valid IANA zone returns 200 and `GET /stores/:id` returns it; `"Invalid/Zone"` returns 400 `INVALID_TIME_ZONE` and the row is unchanged; existing rows read `America/Argentina/Buenos_Aires`.
- `GET /public/stores/<slug>/catalog`: `store.timezone`, `categories[].slots` and `products[].slots`; categories with products outside their schedule are still present; the body has no time field; two calls at different clocks return the same `ETag`, and editing a slot changes it; 304 and `Cache-Control: public, max-age=5` still work.
- `POST` (public and backoffice) with a product outside its schedule: 409 `PRODUCTS_UNAVAILABLE` with `reason: "out_of_schedule"` and no order or order number; the self-order cart stays intact and the message names the schedule; the backoffice removes the line through `keepOrderable`.
- Backoffice UI (manual): "Horarios" section in the product editor with add/remove, the "Termina al día siguiente" shortcut and the overlap alert; category editor (name + slots) from the Catálogo tab; "Fuera de horario" badge on the list, refreshed every 60 s and on app focus, with the toggle and "Solo disponibles" filter keeping their manual meaning; timezone selector in Ajustes with "Usar zona del dispositivo"; if `GET /stores/:id` fails, the backoffice evaluates with `America/Argentina/Buenos_Aires`; the product editor shows the non-blocking warning when product and category slots do not intersect (F2-N1).
- Self-order UI (manual, 360 px and desktop): card and detail sheet disabled with "Disponible de X a Y" (effective product ∩ category window; "No disponible por ahora" when empty); category outside its schedule attenuated but navigable; "Continuar" and "Confirmar" blocked until the out-of-schedule lines are removed; preview of the theme inherits the state; a night pair and `24:00` render correctly; re-evaluation every 60 s and when the app returns to the foreground.
- Apply `database/scripts/015_availability_slots.sql` twice over a clean database and over one with data: the second run changes nothing; `stores.timezone` gets the default on existing rows; checksums of `001`–`014` stay intact; the dev seed still loads.
- Supertest with a test database stays pending (same gap as the rest of the backend); the real transaction and `unnest` replacement are only verified manually. TC-320 (k6) and the 360 px visual pass are pending execution.

### Precios con fechas y horario (catálogo avanzado F3, sin RF)

The effective price is the conditional price that applies at the store's local date and time, or the base `products.price` when none applies. Dates are inclusive `[from, to]`; `slots: []` means all day; a conditional price without dates or slots is invalid; expired prices never apply. The server is the only authority for the charge; the client only shows the same rule with its own clock.

Automated (`cd backend && npm test`):
- `shared/pricing.spec.ts`: `toLocalDate` (local date different from UTC, DST), `isValidCalendarDate` (leap year, `2026-02-30`, month and format), `dateRangesOverlap` (open ends, inclusive borders, `from == to`), `timeWindowsOverlap` (empty list is all day, touching slots do not overlap, different days), `pricesOverlap`/`findPriceOverlap` (first pair or `null`), `validatePrices` (`INVALID_PRICE` with `price_index` for no dates/slots and `from > to`; `from == to` accepted; `PRICE_OVERLAP` with `prices: [i, j]`; `INVALID_SLOT`/`SLOT_OVERLAP` keep `details.slots` and add `price_index`; product-slot errors keep their shape), `groupPricesByProduct` (group by product, attach slots by `price_id`, canonical order, orphan slots ignored) and `comparePrices` (deterministic ETag order).
- `products/price-dto.spec.ts`: accepts dates, `null` and slots; rejects invalid calendar dates (`2026-02-30`, `2026-2-3`, `30/02/2026`), malformed amounts, more than 10 slots per price and more than 20 prices, and malformed slots inside a price; in `POST`, absent or `null` prices mean `[]`; in `PATCH`, `null` is rejected, `[]` clears and absent changes nothing.
- `products/products.use-cases.spec.ts`: create normalizes and stores prices; 422 `INVALID_PRICE` (no dates/slots, `from > to`), `PRICE_OVERLAP` with the pair and `INVALID_SLOT` with the price index; update replaces the set, `[]` leaves only the base, absent does not touch it and invalid sets are rejected; `toProductResponse` returns the four keys per price.
- `products/postgre-product.repository.spec.ts`: `findPricesByProductIds` filters by tenant and batch and maps dates to `YYYY-MM-DD` with `NULL` as open; `findPriceSlotsByPriceIds` batches by price; `replacePrices` deletes the set and reinserts each price with its slots through `unnest`; `[]` deletes and inserts nothing; `update` takes `SELECT ... FOR UPDATE` first, returns `null` without writing when the row is missing or belongs to another tenant, and also locks a PATCH that only changes tags or slots; `withDetails` loads prices and slots per batch in canonical order.
- `orders/place-order.spec.ts` (fixed clock): the conditional applies and the total is recalculated; the base is used when none applies; inclusive dates in the store zone; an expired price never applies; slots without dates apply every day with an exclusive end; dates without slots apply all day; a night pair split across the day change; several conditional prices select the one that applies.
- `orders/postgre-order.repository.spec.ts`: `findProductPrices` and `findProductPriceSlots` read per batch with `tenant_id` and `ANY`, and no query runs without ids.
- `products/get-public-catalog.use-case.spec.ts`: `prices` per product in canonical order, including expired ones, and no time field in the body.
- `products/public-catalog-cache.spec.ts`: the same body keeps the same `ETag` across clocks with conditional prices; the `ETag` changes when only a conditional price changes; `Cache-Control`, `Vary` and the 304 stay.

Automated (`cd mobile && npm test`):
- `src/lib/price-rules.test.ts`: mirror of `pricing.spec.ts` — `toLocalDate`, `isValidCalendarDate`, overlaps, `validatePrices` returning the local issue (`invalid_price`, `price_overlap`, `slot`) with price index and pair, effective price in borders, DST and night pair, `comparePrices`/`sortPrices` and `isExpiredPrice` for the badge.
- `src/lib/catalog-availability.test.ts`: `prices` map with the effective amount per product; `catalogHasPrices` counts only conditional prices; `catalogHasDynamicAvailability` combines slots and prices; a price by date and a price by local time are evaluated with the store zone.
- `src/lib/cart-rules.test.ts`: `reevaluatePrices` rewrites `priceCents` with the current conditional or base, keeps the frozen price when the product left the catalog, returns the same reference when nothing changes and fixes a persisted cart with old prices.
- `src/lib/api-catalog-availability.test.ts`: missing or non-array `prices` become `[]`; a malformed amount, an invalid calendar date or a non-object drops the whole price; open dates become `null`, missing slots become `[]`, slots are normalized and prices sorted.
- `src/lib/admin-order-rules.test.ts`: `activePrice`/`createPriceCheck` use the current conditional or base with the store zone and clock computed once per batch; an expired or not-yet-started price never applies.
- `src/lib/product-rules.test.ts`: the new messages for `INVALID_PRICE` and `PRICE_OVERLAP`.
- `src/components/admin/date-field.test.ts`: `parseDateInput` — three empty fields are an open date, a partial date is invalid (not open), the partial marker is never a calendar date, complete dates pad with zeros and impossible dates are invalid.
- `src/lib/new-order-reducer.test.ts` and `new-order-form` wiring: `addLine` freezes `priceCents` with the current price it receives.

Manual (requires a database and a running backend):
- Apply `database/scripts/016_product_prices.sql` twice over a clean database and over one with data: the second run changes nothing; both tables exist with named CHECKs, owner FK `ON DELETE CASCADE`, tenant FK without cascade, index per owner and comments; checksums of `001`–`015` and `products.price` stay intact; the dev seed still loads.
- Contract with the real backend and database: `POST`/`PATCH /products` with `prices` returns normalized prices in canonical order and replaces the set atomically; `GET /products/:id` and the public catalog expose them; a product of another tenant returns 404 (RNF-012); 400/422 responses carry the documented `code` and `details`; deleting a product cascades to its prices and slots; `POST` orders store the current `unit_price`.
- Real concurrency: two simultaneous `PATCH` of the same product wait on `SELECT ... FOR UPDATE` and the second leaves its complete set, without a union of both; the lock also covers slots and tags.
- Backoffice UI (manual): "Precios" section in the product editor with add/remove, amount, dates and slots; local validation blocks saving with the documented messages; "Vencido" badge computed with the store zone; the date widget renders as `<input type="date">` on web and as three DD/MM/AAAA fields on native, and a partial date blocks saving.
- Self-order UI (manual, 360 px and desktop): card, detail sheet, cart and confirm show the current price; the persisted cart is re-evaluated; "Confirmar" is not blocked by a price change; no horizontal scroll at 360 px; re-evaluation every 60 s and on app focus.
- Performance with 20 prices × 10 slots per product and k6 on catalog and orders stays pending; supertest with a test database stays pending (same gap as the rest of the backend).

### Personalización del catálogo público (HU-31, sin RF)

Automated (`backend/test/catalog-theme/`):
- `theme.spec.ts`: `normalizeTheme` resolves `null`, an empty object, a string and unknown values to `DEFAULT_THEME`; keeps valid values and completes only the missing ones; ignores images that are not non-empty strings; `themeEquals` compares every field and image; `themeImagePaths` lists only present paths; `dirty` is false with both versions `NULL` and true when the draft differs; responses expose `/media/<path>` and the public theme is `null` without publishing; `parseThemePlace` accepts the three places and rejects the rest, including a legacy `cover`, with 400 `INVALID_THEME_PLACE`. Expansion: the new palettes (`forest`, `indigo`, `slate`), fonts (`serif`, `rounded`) and `grid` card are accepted; `buttonShape`, `cornerStyle`, `headerAlign`, `logoSize` and `title` complete per field with the default and invalid values fall back without throwing; a legacy stored theme without the new fields resolves to the defaults; `themeEquals` marks `dirty` on any new-field difference; `normalizeTitle` collapses whitespace, strips control characters, returns the default for empty or non-string input, keeps exactly 40 characters, truncates the rest without trailing space or a split surrogate pair.
- Expansion in `catalog-theme.controller.spec.ts` and `catalog-theme.use-cases.spec.ts`: invalid `buttonShape`/`logoSize`/`title` (41 characters, non-string) give 400, a 40-character title is accepted, the new fields are optional and kept from the current draft when missing, and a long title with extra spaces is normalized when saved. The public catalog specs include the new fields in `theme`.
- `catalog-theme.use-cases.spec.ts` (mocked repository and storage): default theme without a row; dirty; **draft `NULL` is always `DEFAULT_THEME`, even when `published` is not `NULL`** (GET returns the default draft with `dirty: true`; update-draft starts from the default and never deletes the published files; set-image starts from the default without carrying the published images; remove-image is a no-op on the default draft; publish replaces the published theme with the default and deletes its old files); style update preserves draft images and writes no files; unsupported bytes fail with 415 before writing; `MEDIA_UNREADABLE` propagates without updating the row; order save file → save row → remove leftover; **replacing a draft image never deletes the file the published theme still uses**; a failed DB write deletes the new file; remove-image deletes only unreferenced files; publish copies the draft and removes the old published file; discard returns the draft to the published version; reset nulls both versions and deletes every theme file.
- `theme-image-storage.spec.ts` (real `sharp`, temporary `UPLOADS_DIR`): logo 256 × 256, banner 1500 × 500, background 720 × 1280, always WebP with `<tenant>/themes/<uuid>.webp`; a small image is upscaled and a 1000 × 200 input is center-cropped; corrupt bytes give 422 `MEDIA_UNREADABLE` with no files left; `remove` tolerates a missing file.
- `catalog-theme.controller.spec.ts` (supertest with the real `JwtAuthGuard`/`PermissionsGuard` over mocked services): 401 without a token on the seven endpoints, 403 without `catalog_theme:update`, 403 when the user has the permission in t1 but not in t2 (and the row is not queried), the row always queried with the `tenant_id` of the request (`t2` when `X-Tenant-Slug: t2`), 200 with the default theme, 400 for every out-of-catalog value, invalid place and missing file, extra body fields (`images`, `published`, unknown keys) silently discarded without touching the draft images, 413 `MEDIA_TOO_LARGE`, exactly 5 242 880 bytes accepted, 415 `UNSUPPORTED_MEDIA_TYPE`, 422 `MEDIA_UNREADABLE`, and a successful image upload returning the draft with the public URL.
- `products/get-public-catalog.use-case.spec.ts` and `products/public-catalog-cache.spec.ts`: the catalog includes `theme` only when there is a published version (URLs for images), `theme: null` otherwise, and the ETag changes when the published theme changes while `Cache-Control: public, max-age=5` stays the same.
- `roles/route-permissions.spec.ts`: every `/catalog-theme` method requires exactly `catalog_theme:update`, which `employee` does not have.
- `database/scripts/009_catalog_theme.sql` is idempotent by inspection: `INSERT ... ON CONFLICT DO NOTHING` for the permission and the role grants, `CREATE TABLE IF NOT EXISTS` and `COMMENT ON` statements that can run again. It is not executed in CI (there is no test database); applying it twice is a manual check.

Manual (backend running with the dev seed, owner token of `local1`):
- `GET /catalog-theme` returns the default draft, `published: null` and `dirty: false` on a fresh database; after `PUT /catalog-theme/draft` and `POST /catalog-theme/publish`, `GET /public/stores/palermo/catalog` returns the published theme with image URLs and the browser gets a new ETag.
- Replace the logo in the draft while the published theme uses another logo: the published URL still serves the old file until publishing. After publishing and replacing again, the orphan file is gone from `UPLOADS_DIR/<tenant>/themes/`.
- Employee token: 403 on every `/catalog-theme` route; owner and root: 200.
- The mobile editor, preview and WCAG contrast checks are covered by the app's Jest tests (`mobile/src/lib/theme.test.ts`, `theme-contrast.test.ts`, `wcag.test.ts` and `mobile/src/context/CatalogThemeContext.test.ts`); a full visual pass over all palette/card combinations stays manual, with these extremes at 360 dp: square + grid + large logo + 40-character title + serif/rounded; pill + marked + centered header + compact card; and the default theme unchanged.

### SQL versioning (BU-018)

Automated (`backend/test/db/plan-scripts.spec.ts`):
- Nothing applied: all versions, ascending (unsorted input).
- Some applied: only pending ones; all applied: `[]`.
- Checksum mismatch throws naming the version; applied version without a file throws.
- `checksum()` returns a stable 64-char hex.
- `backend/test/db/db-ssl.spec.ts`: `dbSsl(ca)` returns `{ ca, rejectUnauthorized: true }` with a CA and `undefined` without it (so `PGSSLMODE` keeps applying).

Manual (`npm run db:apply` from `backend/`):
- Fresh DB: applies `001_schema`, creates `schema_versions`.
- Run twice: second run applies 0 and skips all.
- Edit an applied script: run fails naming it, nothing applied.
- Failing script: rolled back, no `schema_versions` row for it.
- TLS (DigitalOcean Managed PostgreSQL): with `DB_CA_CERT` set to the cluster CA PEM, both the app and `db:apply` connect and verify the certificate; with `PGSSLMODE=require` and no `DB_CA_CERT` against that cluster the connection fails with "self-signed certificate in certificate chain"; with neither variable, a local non-TLS database still works.

### R1 schema and dev seed (#78)

Manual (`npm run db:apply` from `backend/`; seed run by hand):
- Fresh DB + `db:apply`: applies `001_schema` and creates the full schema (identity, tenants, stores, catalog, playlist, screens, orders), all indexes, comments and seeded roles/permissions (roles 3, permissions 22, roles_permissions root 22 / owner 19 / employee 5).
- Run twice: second run applies 0 and skips all; no row counts change (roles 3, permissions 22, roles_permissions 46).
- Every new table, important column and index has a `COMMENT` (query `obj_description` for indexes and tables).
- Constraints reject: invalid or reserved slug, malformed `whatsapp_number`, `price <= 0`, `quantity` outside 1 to 50, oversized `content_items.size_bytes`, duplicate category name per store (case-insensitive), duplicate `order_number` per tenant.
- `order_items.line_total` equals `unit_price * quantity`; deleting a product sets `order_items.product_id` to NULL; deleting a category with products fails.
- Seed (`psql -f database/seeds/dev_local1.sql`, or any SQL client): creates tenant `local1`, store `palermo`, owner `owner@local1.test`, 3 categories and 5 products; running it twice creates no duplicates.
- Seeded owner logs in with the documented dev password.
- `synchronize` is `false` in `backend/src/app.module.ts`.

### Tenant resolution (#69, RF-001, RF-002)

Automated (`backend/test/tenants`):
- `tenant-slug.spec.ts`: `isValidSlug` accepts 3 to 30 chars in lowercase, digits and hyphen; rejects 2 and 31 chars, uppercase, `_`, leading or trailing hyphen, and the reserved slugs `www`, `api`, `app`, `admin`, `screen`, `assets`, `inspector`, `manifest`, `public`, `expo-dev-plugins` (TC-004, TC-010).
- `tenant.middleware.spec.ts` (mocked repository): resolves the tenant from `X-Tenant-Slug` and sets `req.tenant` (TC-008); a Host such as `local1.localhost` without the header no longer resolves a tenant; 404 `TENANT_NOT_FOUND` without a lookup for a missing, invalid or reserved slug other than `admin` (TC-010; `admin` is the platform context, see #76); 404 for an unknown tenant and 503 `TENANT_SUSPENDED` for a suspended one (TC-009, TC-005); un comercio suspendido da 503 también en `/auth/login` y `/auth/register`, y el contexto `admin` no se ve afectado; `/me/tenants` (con y sin query) pasa sin encabezado y sin consultar la base, mientras `/me` sin encabezado da 404.
- `auth/list-my-tenants.use-case.spec.ts`: una fila por comercio con `{ tenant_id, name, slug, role, is_active, tenant_active }`, `is_root` según el rol global y `tenants: []` como respuesta válida.

Manual (backend running with the dev seed):
- `curl -H "X-Tenant-Slug: local1" http://127.0.0.1:3000/products`: reaches the handler.
- `curl -H "X-Tenant-Slug: nope" http://127.0.0.1:3000/products`: 404 with `code: "TENANT_NOT_FOUND"` in the default Nest error format.
- `curl -H "Host: local1.localhost:3000" http://127.0.0.1:3000/products` without the header: 404; the Host is not read.
- Tenant with `is_active = false`: 503 `TENANT_SUSPENDED`.
- `POST /auth/login` without a tenant: not gated (the middleware lets `/auth/*` through when no tenant resolves).
- CORS preflight (`OPTIONS` with `Origin: http://localhost:8081` and `https://mostrador.io`): allowed, with `X-Tenant-Slug` in the allowed headers; `Origin: http://local1.localhost:8081` and `Origin: https://evil.com` get no `Access-Control-Allow-Origin`; `ETag` is exposed.
- Non-functional: with the unique index `uq_tenants_slug` the lookup is one indexed query per request; load case TC-130 (k6) stays pending until the stores endpoints exist.
- Tenant creation (with `slug`) is covered by #76 below.


### Reglas críticas del backend (#45, RF-007, RF-029, RF-030, RF-032, RNF-012)

Automated (`backend/test`):
- `orders/order-status.spec.ts`: recorre los 25 pares de estados y acepta solo las 6 transiciones del contrato 9.4 (TC-100).
- `orders/create-order.dto.spec.ts` (con el `ValidationPipe` de `main.ts`): cantidad 1 y 50 válidas; 0, 51, negativa, decimal y texto rechazadas con 400; `items` de 1 a 50 líneas; producto repetido y `product_id` no uuid rechazados; `price`, `unit_price` y `total` del cliente se descartan (TC-093). El recálculo con los precios de la base está en `create-order.use-case.spec.ts`.
- `roles/route-permissions.spec.ts`: toda ruta privada de productos, categorías, contenido, pantallas, locales y órdenes declara permisos; con los permisos del empleado del seed no puede editar catálogo, contenido, pantallas ni locales, ni leer contenido/pantallas, y sí leer y cambiar el estado de órdenes (RF-007, RNF-012).
- Ya cubiertos antes: login uniforme 401 (`login-user.spec.ts`), `NOT_A_MEMBER` (`membership.guard.spec.ts`), 403 por permiso (`permissions.guard.spec.ts`), 404 por recurso de otro tenant en cada caso de uso (`*.use-cases.spec.ts`, `get-playlist.use-case.spec.ts`).

Pending: supertest con base para el aislamiento en SQL (TC-121, TC-122, TC-209, TC-210), la concurrencia (TC-172) y las pruebas k6 de carga.

### Administrador de la plataforma (#76, RF-001, RF-035, RNF-012)

Automated (`backend/test`):
- `tenants/tenant.middleware.spec.ts`: el slug `admin` (`X-Tenant-Slug: admin`) marca `req.platformAdmin`, no adjunta tenant y no consulta la base; en ese contexto pasan `/auth/*`, `/me`, `/tenants` y `/tenants/:id?x=1`, y `/stores`, `/orders`, `/public/...`, `/media/...` y `/tenantsx` dan 404 `TENANT_NOT_FOUND` (sin fuga de rutas con tenant); `/auth/*` pasa sin tenant cuando el encabezado no resuelve ninguno (TC-007, TC-010).
- `auth/register-user.spec.ts`: en el contexto admin el primer registro usa `createRoot` (rol `root`); si ya hay `root` responde 403 `ADMIN_ALREADY_EXISTS` sin crear; un email repetido sigue dando 409; fuera del contexto admin se usa `create` como antes.
- `tenants/membership.guard.spec.ts` y `roles/permissions.guard.spec.ts`: `root` pasa ambos guards en cualquier tenant sin ser miembro ni tener el permiso; en el contexto admin (sin tenant) solo `root` pasa y los demas reciben `NOT_A_MEMBER` (TC-007).
- `tenants/tenants.use-cases.spec.ts`: listado; alta con dueno registrado (tenant + local + vinculo, devuelve `web_origin` y `self_order_url`); 404 `USER_NOT_FOUND`; 400 `INVALID_SLUG` con `admin`, `www`, `api`, `app`, `screen`, `assets`, `inspector`, `manifest`, `public`, `expo-dev-plugins` y un slug con formato invalido sin crear nada (TC-002, TC-004); PATCH de `name` e `is_active`, 400 `EMPTY_UPDATE`, 404 `TENANT_NOT_FOUND`. Alta con `owner`: hashea la contrasena, crea el usuario con el ejecutor de la transaccion (`createIfEmailFree(..., tx)`) y lo vincula como dueno; sin `owner` no hashea ni crea usuarios; 409 `EMAIL_TAKEN` si el email ya existe (sin hashear ni abrir la transaccion) o si otra alta lo toma antes del insert (carrera: `createIfEmailFree` devuelve `null`); un fallo del alta del tenant o de la auditoria se propaga desde la transaccion (no queda el usuario); la auditoria `tenant.create` lleva `owner_created` `true` o `false`.
- `tenants/tenant.dto.spec.ts`: `owner` es opcional; con `owner`, `owner_email` sigue siendo obligatorio; `owner.first_name` y `owner.last_name` exigen 3 caracteres y `owner.password` la misma regla que el registro (largo, mayuscula, caracter especial).
- `users/postgre-user.repository.spec.ts`: `createIfEmailFree` inserta con el ejecutor de la transaccion usando `ON CONFLICT (email) DO NOTHING` (no aborta la transaccion ni se confunde con `SLUG_TAKEN`) y devuelve `null` si no hubo fila.
- `auth/get-me.use-case.spec.ts`: en el contexto admin `tenant: null`, `stores: []`, permisos de `root` e `is_root: true`; en un tenant, `is_root: false` para el dueno.
- `roles/route-permissions.spec.ts`: toda ruta de `/tenants` exige `tenants:*` y ningun permiso del dueno o del empleado alcanza (TC-007).

Manual (backend corriendo, base con `db:apply` sin la semilla de desarrollo; archivo `backend/http/01-admin/admin.http`):
- `POST /auth/register` con `X-Tenant-Slug: admin`: 201; el usuario queda con rol `root` (`select * from users_roles` con el rol `root`). Un segundo registro con otro email: 403 `ADMIN_ALREADY_EXISTS` y no se crea el usuario. El mismo email: 409.
- Registro sin `admin` (por ejemplo `X-Tenant-Slug: local1` o sin encabezado): crea un usuario comun sin rol.
- Login del `root` y `GET /me` con `X-Tenant-Slug: admin`: `tenant: null`, `stores: []`, `permissions` con los tres `tenants:*`, `is_root: true`. Con `X-Tenant-Slug: <tenant>`: devuelve ese tenant y sus locales, `is_root: true`.
- `GET /stores`, `GET /orders` y `GET /public/stores/x/catalog` con `X-Tenant-Slug: admin`: 404 `TENANT_NOT_FOUND`.
- Registrar al dueno (`POST /auth/register` sin `admin`), luego `POST /tenants` con `owner_email`: 201 con tenant, local y URLs; el dueno hace login y `GET /me` con el slug nuevo devuelve el tenant y su local, sin la semilla. `owner_email` no registrado: 404 `USER_NOT_FOUND`. Slug repetido: 409 `SLUG_TAKEN`. Slug `admin`: 400 `INVALID_SLUG`; slug de local `screen`: 400 `INVALID_SLUG` (restriccion de la base) y no queda ningun tenant creado (transaccion).
- `POST /tenants` con `owner` y un email no registrado: 201 con la misma respuesta; el dueno hace login con esa contrasena y `GET /me` con el slug nuevo devuelve el tenant. Con `owner` y un email ya registrado: 409 `EMAIL_TAKEN`. Con `owner` y un slug repetido: 409 `SLUG_TAKEN` y el usuario no queda creado (`select * from users where email = ...` vacio). `GET /audit` muestra `tenant.create` con `metadata.owner_created` `true` (o `false` sin `owner`).
- `GET /tenants` lista los tenants con `created_at`; `PATCH /tenants/:id` con `{ "is_active": false }` hace que el `X-Tenant-Slug` del tenant responda 503 `TENANT_SUSPENDED`; con `{}` da 400 `EMPTY_UPDATE`; `slug` en el body se descarta.
- Con el token del dueno: `GET /tenants` y `POST /tenants` en `admin` dan 403 `NOT_A_MEMBER`; en su propio tenant dan 403 por permiso (TC-007).
- `root` con `X-Tenant-Slug: <tenant>`: `GET /stores` y las rutas con permisos responden sin ser miembro.
- Concurrencia: dos `POST /auth/register` simultaneos en `admin` con emails distintos y sin `root`: un solo 201 y un 403; `select count(*)` de usuarios con rol `root` es 1 (candado `pg_advisory_xact_lock`).
- Idempotencia del script: ejecutar `npm run db:apply` dos veces; la segunda aplica 0 y no duplica permisos.
- No funcional: `PermissionsGuard` y `MembershipGuard` agregan una consulta indexada (`users_roles` por clave primaria) por solicitud protegida; medir en la corrida k6 de R2 (TC-112).

Pending: supertest con base para la concurrencia del primer registro y el alta transaccional (TC-001, TC-003, TC-129).

### Gestión de empleados (R2, RF-008, HU-05)

Automated (`backend/test`):
- `employees/employees.use-cases.spec.ts` (T2): alta (email repetido `EMAIL_TAKEN`, locales vacíos o de otro tenant `INVALID_STORES`, contraseña con hash), edición (`EMPLOYEE_NOT_FOUND`, `EMPLOYEE_NOT_EDITABLE`, `CANNOT_DEACTIVATE_SELF`) y reemplazo de locales validado contra el tenant.
- `roles/route-permissions.spec.ts`: `EmployeesController` exige `employees:*` en todas sus rutas y el empleado no tiene ninguno, por lo que recibe 403 en `/employees` (seguridad); `PUT /employees/:id/role` exige `employees:update`.
- `employees/employees.use-cases.spec.ts` (roles de dueño): alta con `role: "owner"` sin locales; `PUT /employees/:id/role` promueve sin tocar locales y baja a empleado con locales validados y deduplicados; `CANNOT_CHANGE_OWN_ROLE` sin consultar la base; `EMPLOYEE_NOT_FOUND` fuera del tenant; `INVALID_STORES` al bajar sin locales o con locales inválidos; `LAST_OWNER` sin escribir ni auditar (bajar a un dueño inactivo no consulta el conteo ni da `LAST_OWNER`); mismo rol devuelve el miembro sin transacción ni auditoría (también si otro request ya aplicó el cambio dentro del lock); la auditoría `member.role_change` con `{ from, to }` se registra en la misma transacción y el lock por tenant se toma antes de releer el rol.
- `employees/employee.dto.spec.ts` (con las mismas opciones de `ValidationPipe` que `main.ts`): con `employee` (por defecto) `store_ids` es obligatorio y deben ser uuids; con `owner` no se exige y se ignora aunque traiga valores inválidos; `role` fuera de `employee`/`owner` da 400; `SetEmployeeRoleDto` valida `role` y los uuids de `store_ids`.
- `employees/postgre-employee.repository.spec.ts` (roles): el alta de un dueño inserta `users_tenants` con rol `owner` y `users_roles` con `ON CONFLICT DO NOTHING` sin asignar locales; el lock es `pg_advisory_xact_lock` por tenant; el conteo de dueños activos excluye al usuario; `setRole` reemplaza la fila de `users_tenants` conservando `is_active` y solo reemplaza locales al pasar a `employee`.

Manual (backend corriendo, archivo `backend/http/13-employees/employees.http`):
- Dueño: `POST /employees` con un local del tenant devuelve 201; el empleado inicia sesión y solo ve las pestañas que su rol permite. `GET /employees` lo lista con `store_ids`.
- Dueño: `POST /employees` con un email existente da 409 `EMAIL_TAKEN`; con `store_ids` vacío o de otro tenant, 400 `INVALID_STORES` (aislamiento entre tenants); contraseña débil o nombre de menos de 3 caracteres, 400.
- Dueño: `PATCH /employees/:id` con `is_active: false` devuelve 200 y la siguiente solicitud del empleado (mismo token) es bloqueada por `MembershipGuard`; con `is_active: true` recupera el acceso. Sobre sí mismo da 409 `CANNOT_DEACTIVATE_SELF`; sobre el dueño, 403 `EMPLOYEE_NOT_EDITABLE`; uuid inexistente, 404.
- Empleado: `GET /employees` y `POST /employees` responden 403.
- Dueño: `PUT /employees/:id/stores` reemplaza los locales; un local de otro tenant da 400 `INVALID_STORES`.
- Dueño (pendiente, requiere BD): `POST /employees` con `role: "owner"` y sin `store_ids` da 201; el nuevo dueño inicia sesión y ve la pestaña Equipo y todos los locales. `PUT /employees/:id/role` con `owner` sobre un empleado da 200 y su `GET /me` siguiente incluye `employees:*`; con `employee` y un local da 200 y pierde `employees:*` en la siguiente solicitud; sobre sí mismo, 409 `CANNOT_CHANGE_OWN_ROLE`; sobre el único dueño activo (actuando como root en modo soporte), 409 `LAST_OWNER`; dos bajas cruzadas simultáneas entre los dos únicos dueños dejan uno solo con 409 `LAST_OWNER`; un usuario de otro comercio, 404 `EMPLOYEE_NOT_FOUND`. `GET /audit` muestra `member.role_change` con `{ from, to }`.
- Permisos por comercio (pendiente, requiere BD): una persona `owner` en A y `employee` en B recibe en B solo los permisos de `employee` (`GET /me` y 403 en `/employees`), y en A los de `owner`.

Filtro por locales asignados (`allowedStoreIds`, T5). Automatizado en `auth/get-me`, `stores`, `categories`, `products` y `orders-admin` (use cases con el repositorio simulado):
- Empleado: `GET /me` y `GET /stores` devuelven solo los locales asignados; `GET /stores/:id`, `GET /categories?store_id`, `GET /products?store_id` y `GET /orders?store_id` de un local no asignado dan 404 `STORE_NOT_FOUND`.
- Empleado: `GET /orders/:id` y `PATCH /orders/:id/status` de una orden de un local no asignado dan 404 `ORDER_NOT_FOUND` y no cambian la orden.
- Dueño y root: sin restricción, ven todos los locales del tenant (aislamiento, seguridad).
- Manual (pendiente, requiere BD): con un empleado asignado a un solo local de un tenant con dos locales, repetir los casos anteriores; un empleado sin locales asignados ve `stores: []`.

Mobile, pestaña Equipo (`mobile/src/lib/employee-rules.test.ts`, automatizado): `validateEmployee` exige email válido, nombres de al menos 3 caracteres, contraseña de 8 o más con mayúscula, minúscula, número y especial, y al menos un local, y devuelve el cuerpo recortado; `toggleStore` agrega y quita sin mutar; `storesSummary` lista los nombres o "Sin locales"; `employeeErrorMessage` mapea `EMAIL_TAKEN`, `INVALID_STORES`, `CANNOT_DEACTIVATE_SELF`, `EMPLOYEE_NOT_EDITABLE`, `EMPLOYEE_NOT_FOUND`, 403 y sin conexión.

Mobile, pestaña Equipo (manual, app web):
- El dueño ve la pestaña Equipo; un empleado (sin `employees:read`) no la ve; el Root en `/admin` (contexto de plataforma) solo ve Comercios.
- El listado muestra al dueño (sin edición, interruptor deshabilitado) y a cada empleado con email, locales e interruptor; el dueño no puede desactivarse a sí mismo.
- Crear con email, nombre, apellido, contraseña y un local: aparece en la lista y puede iniciar sesión. Con email repetido muestra "Ese email ya está registrado."; sin local, con contraseña débil o nombre corto, muestra el error del campo sin llamar a la API.
- Desactivar con el interruptor bloquea al empleado; reactivar le devuelve el acceso.
- Tocar un empleado abre la edición (nombre, apellido, locales); guardar reasigna los locales y se refleja en el listado.
- Un usuario con solo `employees:read` ve el listado sin formulario ni edición.
- Pantalla pequeña (390 px): sin scroll horizontal, los locales se acomodan en varias líneas y los botones ocupan todo el ancho. Pendiente: Android y probar contra una base real.

Pending: supertest con base para los casos anteriores (el repositorio ejecuta SQL y no se probó contra una base en esta etapa); no funcionales de volumen (listado con muchos empleados) y bloqueo del token del empleado desactivado bajo carga (k6).

### Métricas de ventas (R2, HU-26, sin RF)

Automatizado (`backend/test` y `mobile/src/lib`):
- `metrics/get-sales-metrics.use-case.spec.ts`: zona inválida rechazada antes de consultar la base, alias IANA aceptados, `INVALID_RANGE` (`from` igual o posterior a `to`, y más de 366 días), 366 días exactos permitidos, fechas que no son instantes, `STORE_NOT_FOUND` para un local de otro tenant y para un local no asignado al empleado, y la porción anterior (misma duración, recorte con `now` inyectado, sin invertirse en un rango futuro).
- `metrics/postgre-metrics.repository.spec.ts`: el SQL filtra tenant y local, agrupa los detalles con `AT TIME ZONE`, cuenta solo ventas en los detalles, aplica el `FILTER` del promedio de entrega sobre `AVG` y desempata `top_products` de forma determinista por nombre.
- `metrics/sales-metrics-query.dto.spec.ts`: exige UUID, ISO 8601 estricto con offset explícito y `tz` no vacío.
- `employees/set-metrics.use-case.spec.ts`: `EMPLOYEE_NOT_FOUND`, `EMPLOYEE_NOT_EDITABLE`, alta y baja del permiso y resolución dentro del tenant del actor.
- `employees/postgre-employee.repository.spec.ts`: los permisos se leen como subconsulta correlacionada por tenant (sin multiplicar filas por los locales), la habilitación no duplica filas y la revocación borra solo el permiso de esa persona en ese tenant.
- `roles/merge-permission-codes.spec.ts` y `roles/postgre-role.repository.spec.ts`: unión de permisos de rol y directos, sin duplicados.
- `roles/route-permissions.spec.ts`: `GET /metrics/orders` exige `metrics:read`; `PUT /employees/:id/metrics` exige `employees:update`.
- `mobile/src/lib/metrics-rules.test.ts`: zona del dispositivo con reserva `UTC`, rangos Hoy/7/30 días con cambio de hora, `fillDays`/`fillHours` con ceros, `scaleBars`, `formatPercent`, `formatDuration` y `delta`/`formatDelta` (nulo cuando no hay base).

Manual (pendiente: requiere una base con el script 007 aplicado y datos de varios días). Verificar contra Neon en solo lectura, con autorización del usuario:
- Totales y comparación: pedidos, ingresos, ticket promedio, cancelación y tiempo de entrega coinciden con una consulta SQL directa sobre `orders` para el mismo rango y zona; la comparación usa la misma porción transcurrida del período anterior.
- Detalles: barras por hora y por día, origen QR/sin QR y hasta diez productos, solo con ventas y sin rellenar ceros desde el servidor.
- Habilitar y revocar "Ver métricas" en Equipo: el permiso aparece y desaparece en `permissions` de `GET /employees`; la PK compuesta evita duplicados; el empleado ve la pestaña solo tras volver a iniciar sesión, y la API responde 403 en cuanto se revoca.
- Aislamiento: un local de otro tenant y un local no asignado responden 404; el empleado sin `metrics:read` recibe 403.

Manual (app web): Hoy/7 días/30 días cambian el rango; "Actualizar" recarga; las tarjetas muestran la variación (o "—"); el período vacío muestra "Aún no hay ventas en este período"; en escritorio las cinco tarjetas van en una fila y los gráficos y las tablas en dos columnas, y en mobile todo va en una columna.

Pending: supertest con base para los agregados SQL, el aislamiento por tenant y la idempotencia del permiso; TC-251 (carga) con k6 en staging.

### Comercios suspendidos (R2, RF-035)

Automated (`backend/test`):
- `tenants/tenant.middleware.spec.ts`: tenant existente con `is_active = false` responde 503 `TENANT_SUSPENDED` en `/stores`, `/public/...`, `/orders`, `/auth/login` y `/auth/register`; slug inexistente sigue en 404 `TENANT_NOT_FOUND` y el contexto `admin` no se ve afectado (TC-005, TC-075).
- `tenants/tenants.use-cases.spec.ts`: `SetTenantActiveUseCase` pone `is_active` en `false` o `true` y da 404 `TENANT_NOT_FOUND` si no existe (TC-005, TC-006).
- `roles/route-permissions.spec.ts`: `suspend` y `reactivate` exigen `tenants:update`, que el dueño y el empleado no tienen; `root` pasa el guard sin permisos (TC-007).

Manual (backend corriendo, archivo `backend/http/01-admin/admin.http`):
- Root: `POST /tenants/:id/suspend` devuelve 200 con `is_active: false`; luego `GET /stores` con `X-Tenant-Slug: <tenant>` y `POST /auth/login` con ese slug dan 503 `TENANT_SUSPENDED`; con `X-Tenant-Slug: admin` el Root sigue operando (TC-005).
- Root: `POST /tenants/:id/reactivate` devuelve 200 con `is_active: true` y el login del dueño vuelve a funcionar (TC-006).
- Dueño: `POST /tenants/:id/suspend` y `POST /tenants` responden 403 (TC-007). Un uuid inválido da 400; uno inexistente, 404.

Mobile (`mobile/src/lib/tenant-rules.test.ts`): `isTenantSuspended` solo reconoce 503 `TENANT_SUSPENDED`; `validateNewTenant` exige los cinco campos, rechaza slugs inválidos o reservados, email inválido y nombre de más de 150 caracteres, y devuelve el cuerpo recortado; `tenantErrorMessage` mapea `SLUG_TAKEN`, `INVALID_SLUG`, `USER_NOT_FOUND`, 403 y sin conexión.

Manual (app web): con el Root en `/admin` el login muestra solo la pestaña Comercios (un usuario no Root nunca la ve): el listado muestra cada comercio; el interruptor suspende y reactiva (TC-005, TC-006); crear con slug repetido o reservado muestra el error de la API; un dueño sin registrar muestra "El dueño debe registrarse antes". Con el comercio suspendido, abrir `http://<base>/<slug>/<local>` muestra "Estamos en mantenimiento" (TC-075) y, si se suspende con el pedido armado, confirmar muestra la misma pantalla y no envía el pedido (TC-005). El login de ese comercio responde 503 y la pantalla muestra el error genérico de ingreso. Automatización Playwright de TC-005 y TC-075: pendiente.

Pending: TC-180 (suspensión bajo carga) necesita k6 y staging; supertest con base para el efecto sobre pedidos en curso.

### Despliegue en DigitalOcean App Platform (`docs/deploy.md`)

Manual / no funcional:
- Imagen: `docker build -t mobile-backend backend` termina sin error y `docker run --rm --entrypoint ffprobe mobile-backend -version` imprime la versión (sin `ffprobe` la subida de videos falla). La imagen corre como usuario `node` y `require('sharp')` y `require('./dist/app.module')` dentro de ella no fallan.
- Arranque: con las variables de `docs/deploy.md` (`DB_CA_CERT` del cluster y `CLOUDINARY_URL`), el contenedor escucha en el puerto 3000 y `GET /media/<tenant>/products/<archivo>` responde 302 hacia `res.cloudinary.com/.../image/upload/...`; una ruta con `..%2f` responde 404; la app conecta a PostgreSQL con TLS verificado.
- Pipeline: un PR que toca `backend/` ejecuta solo el job `test` (`tsc` y Jest) de `backend-ci`; un push a `main` ejecuta `test` y App Platform despliega la rama `main` por su integración con GitHub (`deploy_on_push`), visible en el historial de despliegues de la consola.
- Pipeline negativo: con un test roto en el PR el job `test` falla y `deploy` no corre.
- Seguridad: el workflow no contiene secretos ni credenciales de nube; `JWT_SECRET` y `CLOUDINARY_URL` son de tipo `SECRET` y no aparecen en `.do/app.yaml`.

### Tema y componentes compartidos del autopedido (`mobile/src/components/ui/mostrador`)

Automatizado: `cd mobile && npm test` (jest-expo) ejecuta `clamp.test.ts`, que cubre el límite del contador de cantidad (Stepper): un valor dentro del rango se conserva y uno fuera del rango queda en el mínimo o el máximo.

Manual / no funcional:
- Fuentes en web: `npx expo start --web` carga la app sin texto en la fuente del sistema; en DevTools los títulos usan Plus Jakarta Sans y los textos, precios y formularios usan DM Sans.
- Fuentes en Android: en emulador o celular con Expo Go o development build, el splash se mantiene hasta que las fuentes cargan y luego no hay un parpadeo de fuente del sistema.
- Paleta: botones primario (naranja `#EA580C`), secundario (blanco con borde y texto oscuro) y WhatsApp (`#25D366`), campo de texto, chips, contador y tarjeta de producto usan los colores y radios del Figma (fondo `#FAF7F2`, borde `#E7E5E4`, texto `#1C1917`), sin restos del verde anterior.
- Accesibilidad: cada botón, chip y control del contador tiene rol y etiqueta, y un área táctil de al menos 44 px; el botón "+" de la tarjeta de producto y los botones del contador se activan con un toque en los 44 px; el campo de texto con foco de teclado se distingue visualmente; los errores de un campo se anuncian como alerta.

### Catálogo del autopedido (SO-01, HU-16, HU-17, RF-025, RF-026)

Automatizado: `cd mobile && npm test` ejecuta `catalog-rules.test.ts`: las categorías sin productos no se muestran, el filtro devuelve los productos de la categoría activa y un id desconocido o vacío cae en la primera categoría visible.

Manual / no funcional:
- Ruta: `localhost:8081/local1/palermo` abre el catálogo de palermo; `/local1` sola muestra la página de "No encontramos esta página".
- Categorías: hay un chip por categoría con productos y el primero está activo; al tocar otro se ven solo sus productos con foto y precio; una categoría sin productos disponibles no aparece.
- Sin imagen: un producto con `image_url` nulo muestra la imagen por defecto (ícono de imagen naranja sobre fondo naranja suave) y no una tarjeta rota.
- Agregar: el botón "+" suma el producto, el botón inferior dice "Ver carrito · N productos · $X" ("1 producto" en singular) y se actualiza; con el carrito vacío dice "Ver carrito" y está deshabilitado.
- Límite: al agregar un producto distinto número 51 aparece el mensaje en línea "El pedido admite hasta 50 productos distintos." (sin `Alert`, visible en web).
- Estados: cargando muestra "Cargando catálogo..."; con la API apagada, "No pudimos cargar el catálogo" y "Reintentar" recarga; `belgrano` (sin productos) muestra "Todavía no hay productos disponibles"; `/local1/inexistente` muestra "No encontramos este local" sin botón de reintento.
- Layout web: a 360 px de ancho no hay scroll horizontal de la página (solo la fila de chips se desplaza); en escritorio el contenido queda centrado con un ancho máximo de 480 px.
- Detalle de producto: tocar la card (fuera del "+") abre el detalle con imagen grande, descripción completa y precio; en mobile es un panel inferior y en escritorio (≥ 900 px) un diálogo centrado de 520 px.
- Detalle, agregar: la cantidad arranca en 1; con el stepper en 3, el botón dice "Agregar · $3×precio" y al tocarlo se cierra el detalle y "Ver carrito" suma 3 unidades.
- Detalle, "+" directo: el "+" de la card suma 1 sin abrir el detalle.
- Detalle, cierre: la X, tocar el fondo y Esc (web) o atrás (Android) cierran sin agregar nada. En web el "atrás" del navegador no cierra el detalle (limitación aceptada).
- Detalle, tope: con 48 unidades del producto en el carrito el stepper no pasa de 2; con 50, el botón está deshabilitado y aparece "Ya tenés el máximo de este producto (50)."
- Detalle, tope de distintos: con 50 productos distintos, agregar uno nuevo desde el detalle cierra el panel y muestra "El pedido admite hasta 50 productos distintos."
- Detalle sin imagen ni descripción: se ve el ícono de imagen naranja y no queda un bloque vacío.
- Pendiente: la pantalla no se contrastó contra el Figma SO-01 (límite de llamadas de la API de Figma).

### Carrito, confirmación y pedido registrado (SO-02, SO-03, SO-04, HU-18, HU-19, RF-027 a RF-029, RF-034)

Automatizado: `cd mobile && npm test` ejecuta `order-rules.test.ts`: los campos se recortan y los vacíos se omiten; el nombre acepta 50 caracteres y rechaza 51; la nota acepta 200 y rechaza 201; el texto y los botones de WhatsApp para 0, 1 y N partes.

Manual / no funcional:
- Carrito: en `/local1/palermo/cart` cada producto muestra nombre, total de la línea y contador (1 a 50, "+" deshabilitado en 50); cambiar la cantidad recalcula Subtotal y Total; "-" con cantidad 1 quita el producto (etiqueta "Quitar <nombre>", HU-18) y no hay botón "Quitar" aparte; "Seguir pidiendo" vuelve al catálogo.
- Carrito vacío: muestra "Tu pedido está vacío" con "Volver al catálogo" y no hay botón "Continuar"; abrir `/local1/palermo/confirm` con el carrito vacío redirige al carrito.
- Confirmar: "Tu nombre" y "Nota para el local (opcional)" sin contadores de caracteres; nota de 200 caracteres se envía; con 201 aparece en línea "La nota admite hasta 200 caracteres." y no se envía; con nombre de 51, el mensaje del máximo de 50.
- Envío: campos vacíos no viajan en el cuerpo de la petición (DevTools, Network); no se envía `source_screen_id`.
- Doble envío: dos toques rápidos en "Confirmar pedido" (o Enter repetido) crean una sola orden; el botón queda en estado de carga hasta la respuesta.
- Éxito: el carrito se vacía solo tras la respuesta, se llega a "¡Listo!" con `#número` y `Total` del servidor; "Atrás" del navegador no vuelve a Confirmar.
- Local sin número: muestra "Tu pedido fue registrado, el comercio lo verá en su panel" y ningún botón de WhatsApp.
- Una parte: "Enviá el pedido al WhatsApp del local." y un botón "Enviar por WhatsApp".
- Varias partes: pedido con muchos productos muestra "Es largo, así que va en N partes: tocá cada botón en orden." y botones "Enviar parte i/N"; cada botón abre `wa.me` en una pestaña sin que el navegador bloquee la ventana; el botón tocado queda marcado "enviado" y sigue activo.
- Error al abrir WhatsApp: si `Linking.openURL` falla aparece "No pudimos abrir WhatsApp. Intentá nuevamente." en línea.
- Recarga en "¡Listo!": F5 mantiene número, total y botones (sessionStorage por tenant y local); en una pestaña nueva sin pedido, redirige al catálogo. En Android el pedido solo vive en memoria (límite conocido).
- 409 producto no disponible: desactivar un producto del carrito en el backoffice y confirmar; aparece en línea "Algunos productos ya no están disponibles: <nombres>. Revisá tu pedido." con el enlace "Volver al pedido", el carrito intacto y los campos conservados.
- 404 / 400: el mensaje del servidor se muestra en línea; ninguna pantalla usa `Alert`.
- Sin conexión: con la API apagada aparece "No pudimos enviar el pedido. Revisá la conexión e intentá nuevamente.", se conservan nombre, nota y carrito, y volver a tocar "Confirmar pedido" reintenta.
- Contraste visual: SO-01 a SO-04 y los componentes se compararon a 390x844 contra las exportaciones PNG de `docs/mostrador_figma/` (no contra el Figma en vivo), con la API interceptada (datos simulados, sin backend); se verificó "-" con cantidad 1 quita la línea y "+" deshabilitado en 50.

### Demo del autopedido (T5, 2026-11-01)

- Automatizado: `formatCents` cubierto en `mobile/src/lib/format-price.test.ts` (sin RED posible: la función ya existía) y `submit-lock.test.ts` (RED observado). `npx tsc --noEmit` 0, `npm test` 37 pasados, `npx expo lint` 0.
- Corrección: los encabezados de carrito y confirmación muestran el nombre real del local (el layout lo carga del catálogo); mientras carga o si falla, muestran el slug.
- Ejecución en navegador (Chromium, 390x844 y 1280x800, 2026-11-01) **con la API interceptada** (`page.route` sobre `localhost:3000/public/stores/**`, cuerpos armados a mano desde `docs/api.md`, con CORS y preflight; `wa.me` apuntó a un stub). **No verifica** el backend real, la semilla, CORS real ni la base de datos: ninguno corrió en esta máquina (sin Postgres ni Docker).
- Pasaron: catálogo con datos simulados, Plus Jakarta Sans y DM Sans cargadas y aplicadas, chips que filtran, imagen nula con "Sin foto", sin errores de consola salvo los de red provocados a propósito; la petición lleva `X-Tenant-Slug: local1`; carrito (stepper en 1 y 50, quitar, total, sobrevive a la recarga, `localStorage` corrupto o con forma inválida no rompe y deja el carrito vacío); confirmar con nombre y nota recortados, cuerpo sin precios, total de "¡Listo!" tomado de la respuesta (no del carrito) y carrito vaciado; recarga en "¡Listo!" conserva número, total y botones; "Atrás" no genera otro POST; 3 partes (`Enviar parte i/3`, abre la URL simulada y marca `· enviado`) y 1 parte (`Enviar por WhatsApp`); `whatsapp_parts: []` con el texto exacto y sin botones; 409 `PRODUCTS_UNAVAILABLE` nombra el producto, enlaza al carrito y lo deja intacto; petición abortada muestra el mensaje de conexión, conserva los campos y el reintento funciona; 404 `STORE_NOT_FOUND` en el catálogo; `/` redirige a `/admin`; carrito vacío bloquea "Continuar" y `/confirm` redirige al carrito; nota de 200 se envía y la de 201 no genera POST; sin scroll horizontal a 390 px en las cuatro pantallas; a 1280 px el contenido queda centrado en 480 px; colores computados iguales a `tokens.ts`.
- Falló y se corrigió: tres clics en el mismo tick sobre "Confirmar pedido" creaban 3 pedidos (el guard era estado de React); ahora `createSubmitLock` (un ref) deja pasar uno. El doble clic real ya creaba uno solo.
- Observaciones sin corregir: la marca "enviado" de las partes se pierde al recargar "¡Listo!"; tras el 409, "Volver al pedido" apila el carrito sobre la confirmación y un nuevo "Continuar" apila otra confirmación (el historial crece, sin efecto funcional); `/` con la API apagada no se probó.
- Sin ejecutar (requieren backend y base reales): semilla con WhatsApp ficticio y `local2/centro` sin número, CORS real desde `*.localhost`, TC-079, TC-080, TC-083, TC-084, TC-085, TC-086 contra la API, y el Figma SO-01 a SO-04.
- Límite: `WHATSAPP_MAX_PART_CHARS` es una constante de `backend/src/orders/domain/whatsapp-message.ts`, no se lee del entorno; probar varias partes requiere un pedido de unos 30 productos distintos o hacerla configurable.

### Backoffice: sesión, login y shell (BO-01, HU-04, RF-005, RF-009, T8)

Automatizado: `cd mobile && npm test` ejecuta `session-token.test.ts` (vencimiento por `exp`; token vacío, sin `exp`, mal formado o no JSON cuenta como vencido), `api-auth.test.ts` (`authRequest` envía `Authorization` y `Content-Type` JSON, no fija `Content-Type` con `FormData`, llama una vez al manejador de 401 y no lo hace con 403; el 401 del login no lo dispara), `login-rules.test.ts` (email obligatorio y con formato, contraseña de al menos 8; mensajes para 401, sin conexión y 403), `session-storage.test.ts` (una sola clave `mostrador.token`; `SecureStore` en nativo) y `active-tenant.test.ts` (el comercio activo se guarda en memoria y en la clave única `mostrador.active-tenant`; en web hidrata al cargar el módulo; en nativo usa `SecureStore`; limpiarlo borra el valor persistido). `tenant-context.test.ts` cubre la decisión después del login: root sin comercio entra como `admin` y retoma el soporte guardado; un no root con un único comercio activo lo abre solo, con varios o ninguno pide elegir, descarta un guardado suspendido o inactivo y conserva el guardado si sigue activo.

Manual / no funcional (Chromium, 390x844, `localhost:8081/admin`, **API interceptada con `page.route`**, no el backend real):
- `/admin` sin sesión redirige a `/admin/login`. Es un solo login para root, dueño y empleado y no muestra ningún slug.
- Validación: "Ingresar" vacío muestra "Ingresá tu email." y "La contraseña tiene al menos 8 caracteres." sin llamar a la API.
- Credenciales malas: error en línea "Email o contraseña incorrectos."; API caída: "No se pudo conectar con el servidor."
- Login válido: doble clic envía un solo `POST /auth/login`; luego `GET /me/tenants` **sin** `X-Tenant-Slug`; con un único comercio activo sigue `GET /me` con `Authorization: Bearer` y `X-Tenant-Slug: local1`, y llega a `/admin/catalogo` con el local activo (primer local de `/me`) en la píldora.
- Varios comercios: el login lleva a `/admin/tenants` ("Elegí un comercio"); elegir uno carga `/me` con ese comercio y entra; los suspendidos o inactivos se ven deshabilitados con "Suspendido" o "Inactivo"; sin comercios activos muestra "No tenés comercios activos" y "Cerrar sesión".
- Root: sin comercio guardado entra al panel de plataforma (header `admin`) con la pestaña Comercios; con un comercio guardado retoma el modo soporte con el banner; "Entrar como soporte" cambia el comercio activo, pide `/me` con ese slug (sin recargar la página) y deja la entrada en la auditoría; "Volver al panel" vuelve a `admin`.
- Recarga conserva la sesión, la pestaña (`/admin/ordenes`) y el comercio guardado; `/me` con 401, token vencido (sin llamar a `/me`) o token mal formado vuelven al login y borran el token y el comercio activo.
- Cambiar de comercio: con más de un comercio activo, "Cambiar de comercio" (pie del menú lateral en escritorio, Ajustes en mobile) vuelve a `/admin/tenants` sin cerrar sesión ni cambiar el token.
- Permisos: sin `screens:read` la pestaña "Pantallas" no aparece.
- Rutas: `/admin/*` no lo captura `[tenantSlug]/[storeSlug]`; `/local1/admin` ya no existe y cae en la ruta pública del local ("No encontramos este local"); `/local1/palermo` sigue mostrando el catálogo.
- Pendiente: un 401 a mitad de sesión en una llamada autenticada solo está cubierto por la prueba unitaria; 403 `NOT_A_MEMBER` real y Android (`expo-secure-store`) sin probar; `web.output: single` exige que el hosting redirija toda ruta a `index.html`.

### Backoffice: catálogo y edición de producto (BO-02, BO-03, HU-06, HU-07, HU-08, RF-010 a RF-013, T9)

Automatizado: `cd mobile && npm test` ejecuta `product-rules.test.ts` (precio `8500`, `8.500`, `8500,50`, `8.500,5` a la cadena de la API; rechaza vacío, negativo, 0, malformado, más de 2 decimales y más de `9999999.99`; validación de nombre 1 a 80, descripción hasta 500, categoría y precio mayor que 0; imagen JPG o PNG hasta exactamente 5 MB, el tamaño desconocido pasa; mensajes para 413, 415, 422 `MEDIA_UNREADABLE`, `PRODUCT_LIMIT_REACHED`, `PRODUCT_NOT_FOUND`, 403, sin conexión y `CATEGORY_NAME_TAKEN`).

Manual / no funcional (Chromium, 390x844, `localhost:8081/admin`, **API interceptada con `page.route`** desde `docs/api.md`, no el backend real):
- Lista: filtra por categoría con los chips ("Todas" primero), cada fila con miniatura, "Disponible" o "No disponible" y precio; estados de carga, error con "Reintentar" y vacío.
- Rol: sin `products:create` no hay "+ Nuevo producto", sin `products:update` las filas no abren el editor, sin `categories:create` no hay "+ Categoría".
- Editar: `/admin/catalogo/:id` mantiene activa la pestaña Catálogo; cambiar precio a `9.000,50` y disponibilidad envía un único `PATCH` con `price: "9000.50"` y `is_available`; al guardar vuelve a la lista y la refresca.
- Crear: validación en línea con el formulario vacío; doble clic en "Crear producto" envía un solo `POST /products`; con imagen, luego `PUT /products/:id/image` multipart con el campo `file`.
- Imagen: un archivo de más de 5 MB o de otro tipo muestra el mensaje en línea y no se sube; si el `PUT` falla (422) el producto queda guardado, se avisa que la imagen falló y "Guardar" reintenta con `PATCH` + `PUT`, sin crear otro producto.
- Categorías: "+ Categoría" abre el campo; un nombre repetido muestra "Ya existe una categoría con ese nombre."; uno nuevo aparece como chip y queda seleccionado.
- Un 401 a mitad de sesión (al abrir el editor) vuelve a `/admin/login`.
- Pendiente: backend real, Android (`expo-image-picker` nativo, `FormData` con `{uri, name, type}`), `PRODUCT_LIMIT_REACHED` y el 413 del servidor solo por pruebas unitarias; en web el selector lanza un error de desarrollo (`removeChild`) cuando Playwright resuelve el diálogo de archivos, propio de la librería.

### Backoffice: órdenes y ajustes (BO-06, BO-07, HU-21, HU-22, RF-031, RF-032, RF-033, T10)

Automatizado: `cd mobile && npm test` ejecuta `admin-order-rules.test.ts` (rango de "Hoy" como día calendario local convertido a `from` inclusive y `to` exclusivo, también a las 23:30 y en fin de mes; acciones por estado y ninguna en estados finales; resumen "Juan · 3 ítems · QR", singular y sin nombre; mensajes para 409 `INVALID_STATUS_TRANSITION`, 403 y sin conexión) y `store-rules.test.ts` (`+54 9 11 5555-0142` a `+5491155550142`; vacío a `null`; rechaza sin `+`, letras, corto y cero inicial; formato legible; mensajes de error).

Manual / no funcional (Chromium, 390x844, `localhost:8081/admin`, **API interceptada con `page.route`** desde `docs/api.md`, no el backend real):
- Órdenes: "Hoy" activo por defecto envía `from` y `to` del día local (con UTC-3, `03:00Z` a `03:00Z` del día siguiente); "Generadas" envía `status=generada`; "Todas" no envía filtros. Más recientes primero, `limit=20`.
- "Ver más" pide `page=2`, agrega las filas y desaparece al llegar al total. Estados de carga, error con "Reintentar" y vacío "Aún no hay órdenes".
- Actualización: al volver a la pestaña, al deslizar hacia abajo (nativo) y por sondeo cada 15 s mientras la pestaña está enfocada: una orden nueva aparece sin recargar (en la prueba, a los 13 s, con un `GET /orders` cada 15 s) y al cambiar de pestaña no hay más `GET /orders`. El sondeo es una decisión de T10 (en web no hay otra forma de ver órdenes nuevas); HU-21 y RF-031 no lo piden.
- Cambio de estado: tocar la tarjeta muestra ítems (`GET /orders/:id`), nota y acciones; "Empezar preparación", "Marcar lista" y "Marcar entregada" envían un único `PATCH` y refrescan la lista; en estados finales no hay acciones; mientras se envía los botones están deshabilitados.
- "Cancelar" pide una segunda confirmación en línea ("Sí, cancelar orden" / "No, volver") y no envía nada hasta confirmar. Un 409 muestra "La orden ya cambió de estado. Actualizamos la lista." y refresca.
- Rol: sin `orders:update` no hay acciones.
- Ajustes: guardar con `+54 9 11 4444-1234` envía `whatsapp_number: "+5491144441234"` y el nombre; la barra superior muestra el nombre nuevo; vacío envía `null`; un número inválido muestra el mensaje en línea y no envía; sin `stores:update` los campos son de solo lectura y no hay "Guardar"; "Cerrar sesión" borra el token y vuelve a `/admin/login`. Un 401 vuelve a `/admin/login`.
- Pendiente: backend real, Android, deslizar para actualizar en web (sin efecto), `Mesa` del diseño (la API no tiene ese dato), y "Ver más" tras un cambio de estado vuelve a la primera página.

### Backoffice: pantallas y contenido (BO-04, BO-05, HU-12, HU-13, RF-018 a RF-020, T11)

Automatizado: `cd mobile && npm test` ejecuta `content-rules.test.ts` (imagen JPG, PNG o WebP hasta exactamente 5 MB y video MP4 hasta exactamente 50 MB; rechaza lo que supera cada límite, otros tipos y tipo desconocido; el tamaño desconocido pasa; duración entera de 3 a 60; `moveItem` sube y baja devolviendo la lista completa, sin mutar y sin efecto en los extremos; título "1 · nombre sin extensión" y subtítulo "Imagen · 10 s" o "Video · 30 s"; mensajes para `VIDEO_TOO_LONG`, 413, 415, `MEDIA_UNREADABLE`, `CONTENT_LIST_MISMATCH`, `CONTENT_NOT_FOUND`, 403 y sin conexión; nombre de pantalla de 1 a 80 caracteres).

Manual / no funcional (Chromium, 390x844, `localhost:8081/admin/pantallas`, **API interceptada con `page.route`** desde `docs/api.md`, no el backend real):
- Pantallas: la primera pantalla queda seleccionada y su enlace aparece en el recuadro oscuro; tocar otra cambia el enlace; "Copiar enlace" escribe `player_url` en el portapapeles y muestra "Enlace copiado". Cada fila muestra "Activa" o "Inactiva" según `is_active` (la API no entrega última conexión, por eso no hay "En línea · hace 12 s").
- "+ Nueva pantalla": nombre vacío muestra "Ingresá el nombre."; con nombre, doble clic envía un solo `POST /screens` con `store_id` y `name`, la pantalla nueva queda seleccionada. Estados de carga, error con "Reintentar" y vacío.
- Contenido ("Contenido de pantalla", `/admin/pantallas/contenido`, la pestaña Pantallas sigue activa): lista en orden con "1 · nombre", "Imagen · 10 s" o "Video · 30 s". Subir una imagen y un video envía `POST /content` multipart con `file` y `store_id` y los agrega al final; un archivo de más de 5 MB (imagen), de más de 50 MB (video) o de otro tipo muestra el mensaje y no envía; un 422 `VIDEO_TOO_LONG` muestra "El video dura más de 60 segundos."; mientras sube el botón queda en carga y no admite un segundo envío.
- Orden: las flechas suben y bajan, envían `PUT /content/order` con todos los ids (también los ocultos) y actualizan en el acto; si el `PUT` falla (500) la lista vuelve al orden anterior con el error en línea. Los extremos tienen la flecha deshabilitada.
- Tocar una fila muestra "Eliminar" con una segunda confirmación ("Sí, eliminar" / "No, volver") y envía `DELETE /content/:id` solo al confirmar; en imágenes, "Segundos en pantalla" valida 3 a 60 en línea y envía `PATCH` con `duration_seconds`. Roles: sin `content:update` no hay flechas ni duración, sin `content:delete` no hay eliminar, sin `content:create` no hay subir, sin `screens:create` no hay "+ Nueva pantalla".
- Un 401 al abrir el contenido vuelve a `/admin/login` y borra el token.
- Pendiente: backend real (`ffprobe`, límite de 50 MB de Multer, 413 y 415 reales); Android (`expo-image-picker` con video, `FormData` con `{uri, name, type}`, `expo-clipboard`); elegir un video real en un navegador real; la duración de un video se valida solo en el servidor; arrastrar para ordenar (el diseño lo muestra, se reemplazó por flechas); regenerar token y borrar pantalla (fuera de alcance).

### Reproductor de pantalla y origen QR (PL-01, HU-14, HU-15, HU-16, RF-021 a RF-025, RNF-009, T12)

Automatizado: `cd mobile && npm test` ejecuta `playlist-rules.test.ts` (índice siguiente con vuelta al inicio y listas vacías; índice acotado cuando la lista se achica; una playlist nueva espera al fin del elemento en curso y arranca desde su primer elemento; misma versión descarta lo pendiente; una lista vacía se reemplaza al instante; un solo elemento sigue en bucle; decisión de sondeo para 200, 304, 404 y falla de red; serializar y leer la caché, tolerando nulo, vacío, no JSON, sin `items`, item inválido, sin `qr_url` y duración 0; tiempo máximo del video con gracia; host y ruta del QR sin query) y `source-screen.test.ts` (`src` UUID válido en minúsculas, vacío, `abc`, truncado y repetido se ignoran o se toma el primero; `source_screen_id` solo se envía si hay uno).

Manual / no funcional (Chromium, 1280x720, `localhost:8081/local1/screen/tokA`, **API interceptada con `page.route`** desde `docs/api.md`, no el backend real; el reproductor usa `poll_interval_seconds: 2` y duraciones de 3 s para acortar):
- Rotación en el orden recibido y vuelta al inicio; la petición no lleva `Authorization`, lleva `X-Tenant-Slug: local1`; la primera sin `If-None-Match` y las siguientes con `"<version>"`; el 304 no cambia nada.
- Versión nueva: no corta el elemento en curso, se aplica al terminar y arranca por su primer elemento. Sin red (petición abortada) sigue rotando; al volver la red sincroniza en la siguiente rotación sin recargar.
- Recarga sin red con caché (`localStorage` `player:<tenant>:<token>`): reproduce lo guardado. Sin caché y sin red: "Esperando conexión para cargar el contenido…" y se recupera sola al siguiente ciclo de 30 s.
- 404 al inicio: "Pantalla no válida", sin imágenes ni video. 404 durante la reproducción: lo mismo y se borra la caché. Playlist vacía: panel naranja con el nombre del local y el QR visible.
- Medio roto (404 en una imagen): se omite tras 1 s y sigue. Video WebM real (VP9, 2 s) con `autoplay muted playsInline`: reproduce y avanza al terminar (`ended`), antes del respaldo por tiempo. MP4 H.264 no se probó con éxito: el Chromium de Playwright lo rechazó y se saltó como medio roto.
- QR: el SVG (corrección Q, margen de 4 módulos) se decodificó desde la captura con `jsqr` y devolvió exactamente `qr_url`; lado de 28% del alto (RNF-009 pide al menos 8%); bajo el QR, host y ruta sin `?src`.
- Origen: `/local1/palermo?src=<uuid>` guarda `src:<tenant>:<local>` en `sessionStorage` y el `POST /orders` lleva `source_screen_id`; con `?src=abc` o sin `src` el campo no está. `/admin` sigue yendo a `/admin/login`.
- Pendiente: backend real y CORS real con `If-None-Match`; escaneo con celulares reales a 1,5 m (RNF-009, solo inferido por la decodificación por software); televisor real; pérdida de red real (se simuló abortando la petición); Android (el reproductor muestra "El reproductor se abre desde un navegador web."); la fila `QR` del backoffice solo está cubierta por la prueba unitaria de `orderSummary`; no hay service worker, así que los archivos se cachean solo con el caché HTTP del navegador (`immutable`) y offline desde cero no se ven hasta haberlos visto una vez; la marca "Pantalla no válida" va con mayúscula inicial.

### Pagos base (HU-33, sin RF)

Automatizado: `cd backend && npm test` ejecuta `payments/payment-status.spec.ts` (transiciones permitidas, pago `null` sin acciones, error `INVALID_PAYMENT_TRANSITION` con `details.from/to` y etiquetas de los medios), `payments/payment-use-cases.spec.ts` (configuración de medios, `AT_LEAST_ONE_PAYMENT_METHOD`, medios ofrecidos, cobro en efectivo y reembolso con sus 404 y 409), `payments/postgre-payment.repository.spec.ts` (SQL y parámetros de configuración y de los `UPDATE` condicionales por estado de origen), `payments/payment-methods.dto.spec.ts` y `orders/order-admin.dto.spec.ts` (validación de `cash` y de `payment_status`), `orders/create-order.use-case.spec.ts` (medio único, requerido y no ofrecido; pago pendiente; WhatsApp con `Pago`) y `orders/orders-admin.use-cases.spec.ts` (cancelación con `UNIT_OF_WORK` simulado: cobrada pasa a `a_reembolsar` y devuelve `refund_amount`; pendiente y `null` no). También `metrics/get-sales-metrics.use-case.spec.ts` y `metrics/postgre-metrics.repository.spec.ts` (desglose por medio, total reembolsado por `refunded_at`, pendientes sin período) y `roles/route-permissions.spec.ts` (permisos de medios y de cobro/reembolso).

Pendiente: supertest con base, la transacción real de la cancelación y la ejecución manual del script 011 (TC-291).

### Conexión con Mercado Pago (entrega 2 de HU-33, sin RF)

Automatizado: `cd backend && npm test` ejecuta además `payments/token-cipher.spec.ts` (AES-256-GCM de ida y vuelta, tamper, otra clave y validación de `MP_TOKENS_KEY`), `payments/mercadopago-client.spec.ts` (`GET users/me` con Bearer, parseo de `id`/`nickname`/`site_id`, 4xx (salvo 429) → `invalid_credentials`, 429/5xx/red → `unavailable`, sin eco del token), `payments/save-mercadopago-credentials.use-case.spec.ts` (503 sin configuración, token válido con cifrado y `nickname`/`site_id`, 400 `MP_INVALID_CREDENTIALS`, 502, 409 de cuenta vinculada por pre-chequeo y por 23505, re-`PUT` idempotente y conservación del `webhook_secret`), `payments/mercadopago-token-provider.spec.ts` (descifrado si `connected`, `MERCADOPAGO_NOT_CONNECTED`, `MP_DISCONNECTED`, `markDisconnected` persistido y sin refresh) y `payments/update-payment-methods.use-case.spec.ts` dentro de `payment-use-cases.spec.ts` (400 `MERCADOPAGO_REQUIRES_CREDENTIALS`, baja que borra la conexión y regla de al menos un medio). `payments/payment-methods.dto.spec.ts` valida `PutMercadoPagoCredentialsDto` y `mercadopago` opcional; `postgre-payment.repository.spec.ts` verifica el `LEFT JOIN` con `mp_nickname`/`mp_site_id` y el `DELETE` atómico. `payments/postgre-mercadopago-connection.repository.spec.ts` verifica el SQL de la conexión: lectura sin lock, upsert con token/secreto/nickname/site_id, `COALESCE` que conserva el secreto (PP9), desconexión y activación. `orders/create-order.use-case.spec.ts` cubre el alta con `offered=[]` (P1) y sigue rechazando con 400 cuando hay dos medios y no se eligió ninguno. `roles/route-permissions.spec.ts` exige `payments:manage` en `PUT credentials`. En mobile, `src/lib/payment-choice.test.ts` cubre el selector y `src/lib/payment-rules.test.ts` los mensajes y los estados de conexión.

Pendiente: la validación real contra el sandbox de Mercado Pago (host `api.mercadopago.com/users/me` y contrato de error 4xx/429), Playwright/manual del formulario de credenciales en web y nativo (TC-302 y TC-305) y la ejecución manual del script 012 (TC-304).

### Layout de escritorio en web (T13)

Sin pruebas automatizadas: es solo layout. Regla: en web, desde 900 px de ancho. El diseño no tiene pantallas de escritorio, así que no hay referencia contra la cual comparar.

Manual / no funcional (Chromium, 390x844, 1280x800 y 1920x1080; backoffice con login real contra el backend local en catálogo, ajustes y nuevo producto; listas de pantallas, contenido y órdenes con GET interceptados; autopedido con catálogo real y `POST /orders` interceptado):
- Sin scroll horizontal en catálogo, pantallas, contenido, órdenes, ajustes y nuevo producto en los tres tamaños (`scrollWidth` igual a `innerWidth`).
- 1280 y 1920: menú lateral de 220 px pegado al borde izquierdo y barra superior hasta el borde derecho. Catálogo, pantallas y contenido en grilla (5 columnas de catálogo en 1920, 2 de contenido en 1280). Editor y ajustes hasta 560 px, órdenes hasta 760 px, botones de acción y recuadro del enlace hasta 560 px.
- 1280 y 1920, autopedido: catálogo hasta 960 px en grilla; carrito, confirmación y pedido registrado en columna centrada de 520 px, con el botón inferior alineado a la columna.
- 390: barra inferior y botones a todo el ancho, igual que antes del cambio.
- Pendiente: Android (`useWide` es falso fuera de web); cruzar 900 px redimensionando con un formulario a medio llenar; contenido con un elemento expandido dentro de la grilla. En la grilla del autopedido, las tarjetas de una fila pueden diferir unos píxeles de alto si la descripción ocupa dos líneas.
