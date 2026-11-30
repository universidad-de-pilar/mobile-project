# Pendiente: personalización del catálogo público

Estado: implementado, posterior al MVP. Backend y base de datos implementados. En la app: pestaña "Apariencia" en el backoffice con editor de variantes, recortador de proporción fija con `expo-image-manipulator` y vista previa con los productos reales; catálogo público temático en el autopedido. Sin RF, estimación ni release asignado. El contrato de datos y los endpoints están en `docs/api.md` (sección 6.1) y la tabla en `docs/modelo-datos.md` (sección 6.9).

## Objetivo

Que un admin del comercio arme el aspecto de su propio catálogo público con componentes configurables y lo vea en una vista previa antes de publicarlo.

## Situación actual

- El catálogo público (HU-09 y HU-17 en `docs/funcional.md`) tiene un diseño único para todos los comercios.
- No existe configuración visual por comercio.

- Imágenes existentes (producto): JPG, PNG o WebP hasta 5 MB, tipo validado por contenido; el backend redimensiona a 1280 px de ancho con `sharp` (`docs/api.md`). El presupuesto de Lighthouse móvil exige imágenes de hasta 600 KB y LCP de hasta 2,5 s (`perf/README.md`).

## Alcance propuesto

Tema configurable sobre la estructura fija del catálogo (encabezado, categorías, productos, carrito). Todo se elige entre **variantes predefinidas**; nada es libre (sin CSS, colores ni tipografías arbitrarias). Por defecto, el tema actual.

- Estructura del menú: estilo de categorías predefinido (por ejemplo, pestañas, lista o grilla).
- Colores: paletas predefinidas.
- Fuentes: lista cerrada.
- Logo.
- Banner: encabezado con imagen que sube el admin.
- Fondo: color sólido (de la paleta) o imagen que sube el admin.
- Tarjeta de producto: variantes predefinidas (por ejemplo, imagen grande, compacta o en lista).
- Imágenes subidas (logo, banner, fondo): deben respetar dimensiones pensadas para celular y se optimizan para rendimiento.

Flujo de edición:

1. El admin edita el borrador del tema en el backoffice; se guarda en el servidor.
2. Una vista previa muestra el catálogo con el borrador y los productos reales, sin afectar a los clientes.
3. "Publicar" copia el borrador al tema publicado, que es el único que lee el catálogo público.
4. "Descartar cambios" vuelve el borrador al tema publicado.
5. "Restablecer tema por defecto" vuelve al tema actual del catálogo.

## Decisiones

| Decisión | Estado | Detalle |
| --- | --- | --- |
| Nivel de libertad | APROBADA | Tema configurable sobre estructura fija, solo con variantes predefinidas (paletas, fuentes, estilos de categorías, tarjetas, banner y fondo). Se descartó el constructor de página por bloques por costo y riesgo de catálogos ilegibles; el tema puede reutilizarse si más adelante se agregan bloques. |
| Banner y fondo | APROBADA | Banner con imagen que sube el admin. Fondo de color sólido o con imagen que sube el admin. |
| Portada | APROBADA (eliminada) | Se quitó la portada porque duplicaba al banner; se conserva el banner (3:1, ≤160 dp) por ocupar menos alto y dejar los productos en la primera pantalla. |
| Tema por defecto | APROBADA | Un comercio sin configuración ve el tema actual. |
| Dimensiones y optimización de imágenes | APROBADA | Cada lugar (logo, banner, fondo) tiene una proporción fija pensada para celular (valores exactos en el diseño). Al subir, el admin encuadra la imagen con un recortador que ya tiene esa proporción y la ve en la vista previa. El servidor siempre la recorta al centro, la redimensiona a la medida exacta de ese lugar, la convierte a WebP y la comprime con `sharp` (procesamiento propio del tema, sin cambiar el de las imágenes de producto); se mantienen JPG, PNG o WebP de hasta 5 MB como entrada. Se descartaron rechazar imágenes fuera de medida (obliga a editarlas afuera) y la optimización opcional (puede romper el presupuesto de rendimiento). |
| Permiso de edición | APROBADA | Permiso nuevo `catalog_theme:update`, sembrado para `owner` y `root`. Los empleados no lo reciben. Para otorgarlo a un empleado como permiso directo habría que agregarlo a los permisos directos permitidos, que hoy solo admiten `metrics:read` (`docs/api.md`, sección 3). Se descartó darlo a empleados por defecto porque cambia la imagen de la marca. |
| Pantalla del local | APROBADA | El tema aplica solo al catálogo público; el reproductor no cambia. Se descartó aplicarlo a la pantalla por el alcance extra y el riesgo sobre la legibilidad del QR (RNF-009). |
| Alcance del tema | APROBADA | Por comercio: un único tema publicado para todos sus locales. Se descartó el tema por local con herencia por el costo de resolver valores propios contra heredados. |
| Borrador y publicación | APROBADA | Dos versiones del tema por comercio, borrador y publicado, guardadas en el servidor. Acciones: "Publicar", "Descartar cambios" y "Restablecer tema por defecto". Se descartó la vista previa sin borrador guardado porque se pierde el trabajo al cerrar el navegador y deja imágenes huérfanas. |
| Ampliación del tema | APROBADA | Se suman 3 paletas, 2 fuentes, la tarjeta en grilla, formas, alineación y tamaño del logo, y título editable (contrato en `docs/api.md`, sección 6.1). Todo sigue siendo lista cerrada y el tema por defecto se ve idéntico al de antes. |
| Paleta turquesa | APROBADA (descartada) | Se descartó turquesa por parecerse demasiado a Bosque; se reemplazó por Índigo. Las tres paletas nuevas cumplen contraste AA. |
| Eje único de forma | APROBADA | `buttonShape` controla botones y chips con un solo eje (en vez de uno por componente) para evitar combinaciones incoherentes; `cornerStyle` controla las superficies. |
| Título | APROBADA | Texto libre hasta 40 caracteres, opcional en el `PUT` (si no viaja se conserva el borrador). Más de 40 crudos responde 400; al leer se trunca. |
| Catálogo cerrado duplicado | APROBADA | El catálogo cerrado de variantes y `normalizeTitle` están duplicados a propósito en el backend (`catalog-theme/domain/theme.ts`) y en mobile (`lib/theme.ts`), para que el cliente no dependa del servidor al pintar. Deben cambiarse juntos, con los tests espejo de cada lado (`backend/test/catalog-theme/theme.spec.ts` y `mobile/src/lib/theme.test.ts`, mismos casos). |
| Carga con indicador | APROBADA | El catálogo se pide una sola vez desde el layout del local y comparte el dato. Solo la pantalla del catálogo (`index`) espera catálogo, tema y fuente con un indicador neutro (estático con "reducir movimiento"), para no mostrar el tema por defecto antes del publicado. Carrito, confirmación y pedido no se bloquean: pintan con colores neutros y toman el tema al llegar. La primera pintura usa colores grises fijos, nunca `DEFAULT_THEME`. |

## Impacto

- Modelo de datos: tema borrador y publicado por comercio, e imágenes del tema (script SQL nuevo y `docs/modelo-datos.md`).
- Permisos: semilla de `catalog_theme:update` para `owner` y `root` (`docs/api.md`, sección 12).
- Backend: lectura pública del tema publicado junto con el catálogo (respetando el `ETag`/`Cache-Control` actual del catálogo público); edición del borrador, publicación, descarte y restablecimiento; subida de imágenes del tema con redimensionado por lugar.
- Backoffice: editor con variantes predefinidas, recortador de imágenes con proporción fija y vista previa.
- Autopedido: los componentes del catálogo pasan a leer el tema (colores, fuente, estilo de categorías, tarjeta, banner, fondo) en lugar de valores fijos; sin tema, se ve el actual.
- Rendimiento: las imágenes del tema entran en el presupuesto de Lighthouse móvil (imágenes de hasta 600 KB, LCP de hasta 2,5 s). Las fuentes Lora y Nunito se descargan solo si el comercio las eligió, así que no afectan a los demás; el indicador de carga se pinta sin depender de fuente ni tema.
- Dependencias aprobadas de la ampliación: `@expo-google-fonts/lora` y `@expo-google-fonts/nunito`.
- Dependencia aprobada: `expo-image-manipulator` para el recorte de proporción fija en el cliente (web y Android); el servidor vuelve a recortar y redimensionar.

## Valores definidos en el diseño

### Catálogo cerrado de variantes

- **Paletas** (`palette`), nueve tokens cada una (`ink`, `accent`, `accentText`, `accentSoft`, `bg`, `surface`, `muted`, `border`, `subtle`):
  - `classic` (default): `#1C1917`, `#EA580C`, `#C2410C`, `#FFEDD5`, `#FAF7F2`, `#FFFFFF`, `#6B6560`, `#E7E5E4`, `#F5F5F4`.
  - `ocean`: `#0F172A`, `#2563EB`, `#1D4ED8`, `#DBEAFE`, `#F6F8FB`, `#FFFFFF`, `#475569`, `#E2E8F0`, `#F1F5F9`.
  - `berry`: `#1F1A24`, `#E11D48`, `#BE123C`, `#FFE4E6`, `#FBF6F8`, `#FFFFFF`, `#5F5468`, `#EFE6EB`, `#F6EFF3`.
  - `violet`: `#1E1B2E`, `#7C3AED`, `#6D28D9`, `#EDE9FE`, `#F8F7FC`, `#FFFFFF`, `#5B5670`, `#E6E3F0`, `#F1EFFA`.
  - `sand`: `#292524`, `#B45309`, `#92400E`, `#FEF3C7`, `#FBF7F0`, `#FFFFFF`, `#57534E`, `#E7E3DC`, `#F5F1EA`.
  - `forest` (Bosque): `#1A2E1F`, `#059669`, `#047857`, `#D1FAE5`, `#F6FBF7`, `#FFFFFF`, `#4B5D52`, `#E3ECE6`, `#EFF5F1`.
  - `indigo` (Índigo): `#1E1B4B`, `#4F46E5`, `#4338CA`, `#E0E7FF`, `#F7F7FD`, `#FFFFFF`, `#4B4F6B`, `#E3E4F3`, `#EEEFFB`.
  - `slate` (Grafito): `#1E293B`, `#64748B`, `#334155`, `#E2E8F0`, `#F8FAFC`, `#FFFFFF`, `#475569`, `#E2E8F0`, `#F1F5F9`.
  - Tokens de estado globales, iguales en todas las paletas: `success #16A34A`, `successSoft #DCFCE7`, `successText #15803D`, `danger #DC2626`, `dangerSoft #FEE2E2`, `dangerText #B91C1C`, `whatsapp #25D366`, `whatsappStrong #1B7A3D`.
- **Fuentes** (`font`): `classic` (títulos Plus Jakarta Sans 800/700 y cuerpo DM Sans), `sans` (todo DM Sans, títulos 700), `serif` (Lora: título 700, subtítulo 600, cuerpo 400, medium 500, bold 700) y `rounded` (Nunito: título 800, subtítulo 700, cuerpo 400, medium 600, bold 700). `serif` y `rounded` se cargan de forma diferida (`@expo-google-fonts/lora` y `@expo-google-fonts/nunito`, dependencias aprobadas) solo cuando el catálogo las usa, con tope de 3,5 s y retroceso a `classic`; la carga inicial de la app no cambia.
- **Formas**: `buttonShape` (`rounded` default, `pill`, `square`) es un único eje para botones, chips, stepper, botón `+` y cierre del sheet (radios 14 / 999 / 8 en botones, 999 / 999 / 8 en el resto). `cornerStyle` (`soft` default, `marked`, `square`) aplica a tarjetas, imagen de producto, logo, filas de categoría y estados (tarjeta 18 / 24 / 8, imagen 12 / 14 / 6, logo 12 / 16 / 8, categoría 12 / 16 / 8, estado 14 / 20 / 8). Banner y barra fija sin radio. El botón compacto del backoffice no es temático.
- **Encabezado**: `headerAlign` (`left` default: fila con logo a la derecha; `center`: columna con logo, título y subtítulo centrados) y `logoSize` (`small` 40 dp default, `large` 64 dp, mismo recorte 1:1). El título admite hasta 3 líneas. La alineación y el logo grande rigen solo en el encabezado del catálogo; el carrito, la confirmación y el pedido siguen alineados a la izquierda con el logo de 40 dp.
- **Título** (`title`): texto libre del encabezado, hasta 40 caracteres, default "¿Qué vas a pedir?". Se recorta, se colapsan espacios y saltos y se quitan caracteres de control; vacío vuelve al default. Es el único texto libre del tema y se pinta siempre como texto.
- **Categorías** (`categoryStyle`): `chips` (default), `list` (vertical, activa con `accentSoft` y borde/texto `accentText`) y `grid` (dos columnas). La categoría activa nunca se distingue solo por color.
- **Tarjetas** (`cardVariant`): `row` (default), `large` (imagen arriba a ancho completo 4:3), `compact` (sin descripción, imagen de 64 px, nombre en una línea) y `grid` (imagen cuadrada, nombre y precio en una línea, sin descripción; 2 columnas en celular y en la vista previa, 4 en web ancho). El botón `+` mide al menos 44 dp en las cuatro.
- **Fondo** (`backgroundType`): `color` (de la paleta) o `image`. Sin `images.background`, el cliente usa el color de la paleta; no es un error. El fondo con imagen se muestra **solo en la pantalla del catálogo**: el carrito, la confirmación y el pedido registrado usan el color de fondo de la paleta.

### Imágenes por lugar

| `place` | Proporción | Medida exacta | WebP | Uso |
| --- | --- | --- | --- | --- |
| `logo` | 1:1 | 256 × 256 | q80 | Encabezado, 40 dp (64 dp con `logoSize: large`) |
| `banner` | 3:1 | 1500 × 500 | q78 | Encabezado, alto ≤ 160 dp |
| `background` | 9:16 | 720 × 1280 | q70 | Fondo, solo detrás de superficies sólidas |

Entrada JPG, PNG o WebP de hasta 5 MB, validada por contenido. El servidor recorta en el centro a la proporción del lugar, redimensiona a la medida exacta y guarda WebP; el recortador del backoffice es una ayuda, la garantía es del servidor.

### Regla de legibilidad

Toda combinación de variantes debe ser legible: contraste WCAG AA (texto ≥ 4,5:1; íconos y controles ≥ 3:1), jerarquía clara de nombre, precio, descripción y badges, categoría activa evidente más allá del color, affordances y CTA de carrito siempre visibles, áreas táctiles ≥ 44 dp, alturas máximas de imagen, estados coherentes (sin imagen, sin logo/banner, vacío, cargando, error), escalado de fuente del sistema y foco visible en web. Nunca hay texto directamente sobre una imagen subida: el banner usa un scrim fijo (`ink` al 55%) o el título va en una banda sólida `surface`. El texto de precio y el fondo del botón primario usan `accentText` con etiqueta `surface`; WhatsApp usa `whatsappStrong`; `accent` queda para íconos y rellenos no textuales.
