# Extractor de sprite sheets

El extractor permite cargar una imagen, dividirla en celdas, seleccionar las útiles, asignar nombres y guardarlas en la misma biblioteca del editor de sprites.

## Carga de imagen

- Acepta archivos `image/*`.
- Valida que el archivo sea una imagen.
- Rechaza imágenes mayores de 4096 × 4096 px.
- Lee los píxeles RGBA con un canvas 2D.
- Libera la URL temporal al reemplazar la imagen o al desmontar el componente.

Mensajes de error habituales:

- `Selecciona un archivo de imagen válido.`
- `La imagen supera el límite de 4096 × 4096 px.`
- `No se pudo abrir esa imagen.`
- `No se pudo leer la imagen.`

## Modos de extracción

### Hoja completa

Divide la imagen según:

- Ancho de celda: 8, 16 o 32 px.
- Alto de celda: 8, 16 o 32 px.
- Separación X e Y: 0 a 64 px.
- Origen de grilla X e Y.

### Un solo sprite

Crea una única celda del tamaño seleccionado. La separación X/Y se deshabilita porque no aplica.

## Alineación de la grilla

Los campos `Origen grilla X/Y` definen el primer píxel de la celda superior izquierda. El overlay se dibuja sobre el contenido real de la imagen, por lo que funciona aunque el contenedor tenga scroll.

El control de alineación puede arrastrarse sobre la imagen para mover el origen; el movimiento del puntero se escala a píxeles de imagen.

## Celdas y selección

- Límite máximo: `MAX_CELLS = 4096`.
- Si la configuración produce más celdas, se muestra un error y no se generan.
- Las celdas vacías se detectan después de cuantizar los píxeles.
- Si hay 512 celdas o menos, se seleccionan automáticamente las no vacías.
- Si hay más de 512, ninguna queda seleccionada y se muestra un aviso.

Acciones:

- `Seleccionar todas`: disponible en modo hoja completa.
- `Limpiar selección`: disponible en modo hoja completa.
- Clic en una celda: alterna su selección.

## Cuantización

Los píxeles con alpha menor que 32 se consideran transparentes y se convierten al índice 0. Los demás se asignan al color de paleta más cercano usando distancia RGB cuadrada.

La paleta depende del target del proyecto, igual que en el editor de sprites.

## Nombres

Antes de guardar se pueden editar:

- `Clase / personaje predeterminado`, con placeholder `Ej. Héroe`.
- `Prefijo para nombres`, con placeholder `Ej. Idle Frame`.

En modo hoja completa aparece un panel de nombres paginado en bloques de 40 entradas (`NAME_PAGE_SIZE = 40`). Cada celda seleccionada permite editar clase y nombre individualmente.

## Guardado

El botón `＋ Guardar N en la biblioteca` guarda cada celda seleccionada como un `SpriteAsset`:

```text
id: sheet-<timestamp>-<cell.id>-<random>
className: personalizado o predeterminado
name: personalizado o generado
width, height: tamaño de celda
pixels: píxeles cuantizados
colors: copia de la paleta
```

Los assets se agregan a `gbfw-sprite-library:<ruta-del-proyecto>` y quedan disponibles para el editor, las animaciones del personaje y la ROM.

El pie de la herramienta muestra `Biblioteca actual` con el número de sprites guardados.

## Flujo recomendado

1. Cargar una hoja con frames del mismo tamaño.
2. Elegir tamaño de celda y separación.
3. Arrastrar el origen si la grilla no coincide.
4. Revisar las celdas seleccionadas.
5. Asignar clase y prefijo de nombres.
6. Guardar en la biblioteca.
7. Crear animaciones desde la herramienta `Personaje`.

## Lectura relacionada

- [Editor de sprites](03-editor-sprites.md)
- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
