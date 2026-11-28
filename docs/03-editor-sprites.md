# Editor de sprites

El `Editor de sprites` es la herramienta para crear frames de 4 colores, guardarlos en la biblioteca del proyecto y prepararlos para animaciones y ROMs.

## Estado inicial

Al abrir la herramienta:

- Lienzo: 16 × 16 px.
- Herramienta: lápiz.
- Grilla visible.
- Color seleccionado: índice 3.
- Clase: `Héroe`.
- Nombre: `Idle Frame 1`.
- Sprite inicial de ejemplo cargado en el lienzo.

## Tamaños de lienzo

Los tamaños disponibles son:

- `8 × 8 px`
- `8 × 16 px`
- `16 × 16 px`
- `32 × 32 px`

Al cambiar el tamaño se conserva la intersección superior izquierda y el resto se rellena con el índice 0. El generador de ROM admite estos mismos tamaños porque todos son múltiplos de 8.

## Herramientas de dibujo

- `Lápiz`: pinta con el color seleccionado mientras se arrastra el puntero.
- `Borrador`: aplica el índice 0.
- `Relleno`: flood-fill de 4 direcciones sobre píxeles contiguos del mismo color.

No hay atajos de teclado implementados en el editor; la interacción se hace con puntero y controles de la interfaz.

## Acciones del lienzo

- `Deshacer` y `Rehacer`.
- Volteo horizontal y vertical.
- Rotación de 90°, disponible solo cuando el lienzo es cuadrado.
- Desplazar el sprite izquierda, arriba, abajo y derecha.
- Mostrar u ocultar grilla.
- Limpiar el lienzo.

El historial guarda instantáneas de píxeles y dimensiones, con un límite cercano a 30 estados. Cualquier edición nueva descarta el historial de rehacer.

## Paletas

Cada sprite usa 4 colores.

### Game Boy

- Seis paletas monocromáticas predefinidas.
- No se pueden editar colores individuales.
- En la ROM se usa la paleta hardware por defecto mediante `BGP_REG` y `OBP0_REG`.

### Game Boy Color

- Ocho paletas predefinidas.
- Opción `Personalizada`.
- Color picker por cada uno de los 4 tonos.
- Los colores se cuantizan a RGB555 en pasos de 8 por canal antes de generar la ROM.

La interfaz indica `RGB 15 bits · editable` para GBC y `4 tonos · preestablecidos` para GB.

## Biblioteca de sprites

La biblioteca se guarda en:

```text
gbfw-sprite-library:<ruta-del-proyecto>
```

Cada asset guardado incluye:

```text
id, className, name, width, height, pixels, colors
```

Acciones:

- `Añadir a biblioteca`: guarda el lienzo actual.
- Clic en una tarjeta: carga ese sprite en el editor.
- Botón de eliminar: quita el sprite de la biblioteca.

La biblioteca es usada también por el extractor y por la compilación de ROM. Si se elimina un sprite referenciado por una animación, la animación lo mostrará como `Sprite eliminado` y la compilación fallará hasta corregir los frames.

## Visualizador de animaciones

El panel inferior permite:

- Seleccionar frames desde la biblioteca.
- `＋ Agregar frame`.
- Reordenar frames con flechas arriba/abajo.
- Quitar frames.
- Ajustar FPS entre 1 y 24.
- `▶ Reproducir` / `Ⅱ Pausar`.

La vista muestra el frame actual, el nombre `clase · nombre` y el contador `actual / total`. La reproducción se detiene si hay menos de dos frames.

## Exportación

- `↓ Descargar PNG`: exporta el lienzo a tamaño original.
- `Exportar datos C · 2bpp`: descarga un array C con los bytes 2bpp del sprite, organizados en tiles de 8 × 8.

La exportación C es manual. La ROM de Studio no la exige: usa directamente los sprites guardados en la biblioteca y los convierte al generar `studio-preview.c`.

## Límites de la ROM

El generador de vista previa valida:

- Cada frame debe medir 8, 16 o 32 px en ambos ejes.
- El número de píxeles debe coincidir con `width × height`.
- Un frame no puede superar 40 tiles de 8 × 8.
- Todas las animaciones juntas no pueden superar 255 referencias de tile.

## Lectura relacionada

- [Extractor de sprite sheets](04-extractor-sprite-sheets.md)
- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
- [Formatos de assets](ASSET_FORMATS.md)
