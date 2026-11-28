# Herramientas de diseño

El workspace organiza las herramientas en tres grupos: `Recursos`, `Juego` y `Pantallas`. Todas las herramientas de diseño permiten añadir elementos al juego y guardarlos en `game.design.json`. La ROM de vista previa actualmente solo consume `Personaje` y `Físicas de movimiento`.

## Uso general del formulario

Cada herramienta muestra un formulario con sus campos y un botón `＋ Añadir <herramienta> al juego`. Al editar un elemento existente cambia a `EDITANDO ELEMENTO`, aparece `Cerrar edición` y el botón pasa a ser `Guardar cambios del elemento`.

Los elementos se listan al final del panel, se pueden seleccionar para editar y eliminar con `×`.

## Herramientas de Recursos

| Herramienta | Función |
| --- | --- |
| `Editor de sprites` | Dibujo, paletas, biblioteca y exportación de sprites. |
| `Extractor de sprite sheets` | Extracción de celdas desde imágenes. |
| `Ejecutar juego` | Compilación, emulación y descarga de la ROM. |

## Herramientas de Juego

| Herramienta | Campos principales | Uso en ROM preview |
| --- | --- | --- |
| `Personaje` | `Nombre`, `Ancho (px)`, `Alto (px)`, `Posición inicial`, `Puntos de vida`, animaciones y controles. | Sí. Es el origen de sprites, animaciones y controles. |
| `Físicas de movimiento` | `Nombre de las físicas`, `Personaje`, `Animación asociada`, `Input que activa la animación`, `Tipo de movimiento`, `Velocidad`, `Aceleración`, `Gravedad`, `Peso`, `Fuerza de salto`. | Sí. Ajusta velocidad, aceleración, gravedad, salto y modo. |
| `Elemento de acción / uso` | `Nombre del elemento`, `Acción`, `Botón de interacción`, `Distancia de uso (px)`, `Descripción del efecto`. | No. Se guarda en el diseño. |
| `Enemigo` | `Nombre`, `Sprite`, `Puntos de vida`, `Daño`, `Velocidad`, `Comportamiento`. | No. Se guarda en el diseño. |
| `Comportamiento (IA)` | `Nombre del comportamiento`, `Enemigo asociado`, `Estado inicial`, `Distancia de detección`, reacciones al detectar/perder al jugador. | No. Se guarda en el diseño. |

## Herramientas de Pantallas

| Herramienta | Campos principales | Uso en ROM preview |
| --- | --- | --- |
| `Escena` | `Nombre de la escena`, `Tamaño del mapa`, `Tileset`, `Música`, `Cámara`. | No. Se guarda en el diseño. |
| `Cuadro de texto` | `Nombre del diálogo`, `Personaje que habla`, `Texto`, `Avanzar con`. | No. Se guarda en el diseño. |
| `Pantalla de inicio` | `Nombre`, `Título del juego`, `Texto de acción`, `Botón para comenzar`, `Escena inicial`. | No. Se guarda en el diseño. |
| `Pantalla de pausa` | `Nombre`, `Título`, `Botón para pausar / continuar`, `Opciones`. | No. Se guarda en el diseño. |
| `Pantalla de selección` | `Nombre`, `Título`, `Elementos disponibles`, botones de apertura y confirmación. | No. Se guarda en el diseño. |
| `HUD` | `Nombre del HUD`, `Mostrar vida`, `Mostrar vidas`, `Mostrar puntuación`, `Ubicación`. | No. Se guarda en el diseño. |

## Detalles relevantes

- Al añadir o editar un elemento se llama a `saveDesign` automáticamente.
- El `Personaje` no tiene campo `Sprite`; sus imágenes se seleccionan como frames dentro de animaciones.
- Los sprites disponibles en animaciones provienen de la biblioteca por proyecto.
- Las físicas requieren un personaje guardado. Si no hay personajes, la herramienta muestra una ayuda indicando que primero debe añadirse uno.
- En físicas, el campo `Animación asociada` permite elegir `Físicas base del personaje` o una animación concreta del personaje seleccionado.
- Al cambiar el personaje en físicas se limpia la animación seleccionada.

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
