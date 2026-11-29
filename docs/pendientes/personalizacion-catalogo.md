# Pendiente: personalización del catálogo público

Estado: pendiente, posterior al MVP. Decisiones aprobadas; sin RF, estimación ni release asignado.

## Objetivo

Que un admin del comercio arme el aspecto de su propio catálogo público con componentes configurables y lo vea en una vista previa antes de publicarlo.

## Situación actual

- El catálogo público (HU-09 y HU-17 en `docs/funcional.md`) tiene un diseño único para todos los comercios.
- No existe configuración visual por comercio.

- Imágenes existentes (producto): JPG, PNG o WebP hasta 5 MB, tipo validado por contenido; el backend redimensiona a 1280 px de ancho con `sharp` y guarda WebP (`docs/api.md`). El presupuesto de Lighthouse móvil exige imágenes de hasta 600 KB y LCP de hasta 2,5 s (`perf/README.md`).

## Alcance propuesto

Tema configurable sobre la estructura fija del catálogo (encabezado, categorías, productos, carrito). Todo se elige entre **variantes predefinidas**; nada es libre (sin CSS, colores ni tipografías arbitrarias). Por defecto, el tema actual.

- Estructura del menú: estilo de categorías predefinido (por ejemplo, pestañas, lista o grilla).
- Colores: paletas predefinidas.
- Fuentes: lista cerrada.
- Logo.
- Portada.
- Banner: encabezado con imagen que sube el admin.
- Fondo: color sólido (de la paleta) o imagen que sube el admin.
- Tarjeta de producto: variantes predefinidas (por ejemplo, imagen grande, compacta o en lista).
- Imágenes subidas (logo, portada, banner, fondo): deben respetar dimensiones pensadas para celular y se optimizan para rendimiento.

Flujo de edición:

1. El admin edita el borrador del tema en el backoffice; se guarda en el servidor.
2. Una vista previa muestra el catálogo con el borrador y los productos reales, sin afectar a los clientes.
3. "Publicar" copia el borrador al tema publicado, que es el único que lee el catálogo público.
4. "Descartar cambios" vuelve el borrador al tema publicado.
5. "Restablecer tema por defecto" vuelve al tema actual del catálogo.

## Decisiones

| Decisión | Estado | Detalle |
| --- | --- | --- |
| Nivel de libertad | APROBADA | Tema configurable sobre estructura fija, solo con variantes predefinidas (paletas, fuentes, estilos de categorías, tarjetas, portada, banner y fondo). Se descartó el constructor de página por bloques por costo y riesgo de catálogos ilegibles; el tema puede reutilizarse si más adelante se agregan bloques. |
| Banner y fondo | APROBADA | Banner con imagen que sube el admin. Fondo de color sólido o con imagen que sube el admin. |
| Tema por defecto | APROBADA | Un comercio sin configuración ve el tema actual. |
| Dimensiones y optimización de imágenes | APROBADA | Cada lugar (logo, portada, banner, fondo) tiene una proporción fija pensada para celular (valores exactos en el diseño). Al subir, el admin encuadra la imagen con un recortador que ya tiene esa proporción y la ve en la vista previa. El servidor siempre la redimensiona al máximo de ese lugar, la convierte a WebP y la comprime, reutilizando el procesamiento con `sharp` de las imágenes de producto; se mantienen JPG, PNG o WebP de hasta 5 MB como entrada. Se descartaron rechazar imágenes fuera de medida (obliga a editarlas afuera) y la optimización opcional (puede romper el presupuesto de rendimiento). |
| Permiso de edición | APROBADA | Permiso nuevo `catalog_theme:update`, sembrado para `owner` y `root`. Los empleados no lo reciben. Para otorgarlo a un empleado como permiso directo habría que agregarlo a los permisos directos permitidos, que hoy solo admiten `metrics:read` (`docs/api.md`, sección 3). Se descartó darlo a empleados por defecto porque cambia la imagen de la marca. |
| Pantalla del local | APROBADA | El tema aplica solo al catálogo público; el reproductor no cambia. Se descartó aplicarlo a la pantalla por el alcance extra y el riesgo sobre la legibilidad del QR (RNF-009). |
| Alcance del tema | APROBADA | Por comercio: un único tema publicado para todos sus locales. Se descartó el tema por local con herencia por el costo de resolver valores propios contra heredados. |
| Borrador y publicación | APROBADA | Dos versiones del tema por comercio, borrador y publicado, guardadas en el servidor. Acciones: "Publicar", "Descartar cambios" y "Restablecer tema por defecto". Se descartó la vista previa sin borrador guardado porque se pierde el trabajo al cerrar el navegador y deja imágenes huérfanas. |

## Impacto

- Modelo de datos: tema borrador y publicado por comercio, e imágenes del tema (script SQL nuevo y `docs/modelo-datos.md`).
- Permisos: semilla de `catalog_theme:update` para `owner` y `root` (`docs/api.md`, sección 12).
- Backend: lectura pública del tema publicado junto con el catálogo (respetando el `ETag`/`Cache-Control` actual del catálogo público); edición del borrador, publicación, descarte y restablecimiento; subida de imágenes del tema con redimensionado por lugar.
- Backoffice: editor con variantes predefinidas, recortador de imágenes con proporción fija y vista previa.
- Autopedido: los componentes del catálogo pasan a leer el tema (colores, fuente, estilo de categorías, tarjeta, banner, fondo) en lugar de valores fijos; sin tema, se ve el actual.
- Rendimiento: las imágenes del tema entran en el presupuesto de Lighthouse móvil (imágenes de hasta 600 KB, LCP de hasta 2,5 s).
- Dependencia posible: componente de recorte de imágenes en el backoffice (sujeto a aprobación).

## Pendiente de definir en el diseño

- Catálogo cerrado de variantes: paletas, fuentes, estilos de categorías y tarjetas.
- Proporciones y tamaños máximos de cada imagen (logo, portada, banner, fondo).
