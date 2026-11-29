# Herramientas de diseño

El workspace organiza las herramientas en tres grupos: `Recursos`, `Juego` y `Pantallas`. Todas las herramientas de diseño permiten añadir elementos al juego y guardarlos en `game.design.json`. La ROM de vista previa consume `Personaje`, `Físicas de movimiento`, `Nivel`, `Escena` y acciones de `Cuadro de texto`.

## Uso general del formulario

Cada herramienta muestra un formulario con sus campos y un botón `＋ Añadir <herramienta> al juego`. Al editar un elemento existente cambia a `EDITANDO ELEMENTO`, aparece `Cerrar edición` y el botón pasa a ser `Guardar cambios del elemento`.

Los elementos se listan al final del panel, se pueden seleccionar para editar y eliminar con `×`.

## Herramientas de Recursos

| Herramienta | Función |
| --- | --- |
| `Editor de sprites` | Dibujo, paletas, biblioteca, exportación PNG/C 2bpp y visualizador de animaciones con exportación a spritesheet/GIF. |
| `Extractor de sprite sheets` | Extracción de celdas desde imágenes. |
| `Convertir a pixel` | Conversión de imágenes a activos GB/GBC con previsualización, dithering, análisis VRAM y exportación PNG/C. |
| `Ejecutar juego` | Compilación, emulación y descarga de la ROM. |

## Herramientas de Juego

| Herramienta | Campos principales | Uso en ROM preview |
| --- | --- | --- |
| `Personaje` | `Nombre`, `Ancho (px)`, `Alto (px)`, `Posición inicial`, `Puntos de vida`, animaciones y controles. | Sí. Es el origen de sprites, animaciones y controles. |
| `Físicas de movimiento` | `Nombre de las físicas`, `Personaje` y grilla por animación con input, animación al soltar, modo, velocidad, aceleración, gravedad, peso y salto. | Sí. Ajusta velocidad, aceleración, gravedad, salto, modo y transición al soltar input. |
| `Elemento de acción / uso` | `Nombre del elemento`, `Acción`, `Botón de interacción`, `Distancia de uso (px)`, `Descripción del efecto`. | No. Se guarda en el diseño. |
| `Enemigo` | `Nombre`, `Sprite`, `Puntos de vida`, `Daño`, `Velocidad`, `Comportamiento`. | No. Se guarda en el diseño. |
| `Comportamiento (IA)` | `Nombre del comportamiento`, `Enemigo asociado`, `Estado inicial`, `Distancia de detección`, reacciones al detectar/perder al jugador. | No. Se guarda en el diseño. |

## Herramientas de Pantallas

| Herramienta | Campos principales | Uso en ROM preview |
| --- | --- | --- |
| `Escena` | `Nombre`, nivel asociado y una secuencia ordenada de movimiento, animación y diálogo. | Sí. Ejecuta las acciones en orden; los diálogos esperan el botón configurado. |
| `Cuadro de texto` | Voz, diseño editable del marco, fuente GB Studio importada desde ZIP y `Avanzar con`. | Sí, cuando se añade como acción a una escena. |
| `Pantalla de inicio` | `Nombre`, `Título del juego`, `Texto de acción`, `Botón para comenzar`, `Escena inicial`. | No. Se guarda en el diseño. |
| `Pantalla de pausa` | `Nombre`, `Título`, `Botón para pausar / continuar`, `Opciones`. | No. Se guarda en el diseño. |
| `Pantalla de selección` | `Nombre`, `Título`, `Elementos disponibles`, botones de apertura y confirmación. | No. Se guarda en el diseño. |
| `HUD` | `Nombre del HUD`, `Mostrar vida`, `Mostrar vidas`, `Mostrar puntuación`, `Ubicación`. | No. Se guarda en el diseño. |
| `Pantalla de créditos` | Lista editable de atribuciones, orden y fuentes importadas. | Datos del proyecto. Se completa con créditos detectados en README de fuentes ZIP; el renderizado en ROM no está verificado. |

## Herramienta de Niveles

`Nivel` crea un mapa independiente de las escenas. El editor permite pintar tiles vacíos, suelo, plataformas y paredes; una escena puede seleccionar el nivel donde transcurre. Las escenas permiten ocultar los actores hasta que una acción los active. Las acciones de movimiento definen inicio y destino X/Y en píxeles, incluidos inicios negativos para entradas desde fuera de pantalla. Las acciones de diálogo muestran una previsualización del cuadro; su contenido se escribe dentro de la escena y avanza con el botón seleccionado en el cuadro de texto.

## Fuentes GB Studio y créditos

`Cuadro de texto` permite importar un ZIP de fuente GB Studio mediante `studio:import-font-zip`.

- Formato aceptado: PNG de 128×112 px (cuadrícula 16×14 tiles). JSON opcional con `mapping`.
- El ZIP se valida antes de importar: rutas, tamaño, tipos de archivo y cifrado no admitido.
- Los archivos PNG/JSON se copian a `assets/fonts/` dentro del proyecto.
- Los tiles se convierten al formato interno de fuente y el mapping se guarda en el diseño para usarse al compilar diálogos.
- Los README/Markdown/TXT del ZIP se inspeccionan buscando secciones de créditos, atribuciones o licencias; las entradas detectadas se agregan a `Pantalla de créditos` sin duplicar.

## Convertir a pixel

`Convertir a pixel` es una herramienta client-side en **Recursos** para preparar imágenes antes de pasarlas al editor de sprites o a assets.

- Pipeline en Web Worker con cancelación por `requestId` y limpieza de `ImageBitmap`.
- Modos DMG/GBC, normalización 8×8, ajustes tonales, dithering, cuantización GBC, análisis VRAM y transparencia indexada.
- Exporta PNG 1x/3x y código C/H 2bpp compatible con GBDK-2020, incluyendo metadatos GBC y sprites 8×16 cuando aplica.
- No modifica `game.design.json`; su salida son archivos descargados o assets preparados por el usuario.

## Detalles relevantes

- Al añadir o editar un elemento se llama a `saveDesign` automáticamente.
- El `Personaje` no tiene campo `Sprite`; sus imágenes se seleccionan como frames dentro de animaciones.
- Los sprites disponibles en animaciones provienen de la biblioteca por proyecto.
- Las físicas requieren un personaje guardado con al menos una animación. Si no hay personajes, la herramienta muestra una ayuda indicando que primero debe añadirse uno.
- En físicas, la grilla se construye automáticamente con todas las animaciones del personaje seleccionado.
- Al cambiar el personaje en físicas se reinician las reglas de la grilla.

## Organización visual del formulario de personaje

El panel de `Personaje` está distribuido en grupos:

- Datos básicos en dos columnas.
- Animaciones a ancho completo con tarjetas distribuidas en columnas.
- Controles agrupados por separadores y selectores alineados.
- Selector de frames con su propio espacio y scroll para listas largas.
- Diseño responsive: en ventanas estrechas las tarjetas y columnas se reducen.

## Vista previa visual del diseño

El workspace muestra una vista simple del juego con hasta 8 elementos recientes. Para elementos `character`, usa el primer sprite de la primera animación como representación visual. Esta vista es orientativa; la ejecución real se obtiene en `Ejecutar juego`.

## Lectura relacionada

- [Proyectos y workspace](02-proyectos-y-workspace.md)
- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
- [Físicas y movimiento](07-fisicas-movimiento.md)
