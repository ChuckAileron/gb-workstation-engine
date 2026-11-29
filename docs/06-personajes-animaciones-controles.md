# Personajes, animaciones y controles

La herramienta `Personaje` define al protagonista y, de forma integrada, sus animaciones y controles. Es la herramienta principal consumida por el generador de ROM.

## Datos básicos

Campos guardados en `settings`:

- `name`: por defecto `Héroe`.
- `width`: 16 px por defecto.
- `height`: 16 px por defecto.
- `startPosition`: `Centro de la escena` por defecto.
- `health`: 3 por defecto.

El personaje no tiene un campo de sprite directo. Sus imágenes se seleccionan como frames dentro de cada animación.

## Animaciones

Cada personaje guarda `settings.animations` como una cadena JSON con esta forma:

```json
[
  {
    "name": "Idle Front",
    "spriteIds": ["sprite-id-1"],
    "fps": 8
  }
]
```

### Crear o editar una animación

El botón `＋ Añadir animación` abre un editor con:

- `Nombre de la animación`, placeholder `Ej. Idle, Walk, Jump`.
- `Frames · N elegidos`: checkboxes con los sprites de la biblioteca.
- `Velocidad de animación`: FPS entre 1 y 24.
- `Guardar animación` o `Guardar cambios de animación (N frames)`.

Si no hay sprites guardados, el panel indica que primero deben crearse frames en el Editor de sprites.

La lista de animaciones muestra:

- Nombre y FPS.
- Ruta de frames por nombre de sprite.
- `Sprite eliminado` cuando un frame ya no está en la biblioteca.
- `Editar frames y FPS`.
- Botón de eliminación.

## Controles del personaje

`settings.controls` se guarda como JSON:

```json
{
  "idleAnimation": "Idle Front",
  "idleDelayMs": 2000,
  "moveAnimation": "Walking Front",
  "bindings": {
    "Walking Left": "D-pad ←",
    "Walking Right": "D-pad →",
    "Walking Back": "D-pad ↑",
    "Walking Front": "D-pad ↓"
  }
}
```

Valores por defecto al crear un personaje:

- `idleAnimation`: primera animación cuyo nombre coincida con `/idle|reposo/i`.
- `idleDelayMs`: 2000.
- `moveAnimation`: primera animación cuyo nombre coincida con `/walk|run|caminar/i`.
- `bindings`: `{}`.

En la ROM, si no hay idle detectado se usa la animación 0. Si no hay animación de movimiento, se usa la animación idle.

### Inputs por animación

El panel `Controles del personaje` permite asignar a cada animación:

- `Automática / sin input`
- `D-pad`
- `D-pad ↑`
- `D-pad ↓`
- `D-pad ←`
- `D-pad →`
- `Botón A`
- `Botón B`
- `A + B`
- `Start`
- `Select`

También permite elegir la animación idle, el retardo antes de volver a idle en milisegundos y la animación de movimiento predeterminada.

La interfaz indica: `Sin input entra en reposo; puedes mapear cada dirección a una animación.`

## Prioridad de asignación en la ROM

El generador aplica bindings en este orden:

1. Los guardados en `controls.bindings`.
2. La columna `Input que la activa` de `animationRules` en `Físicas de movimiento`.
3. Los campos `input` heredados de elementos antiguos de `Físicas de movimiento` asociados al personaje.

Si varias fuentes asignan la misma animación, prevalece la última aplicada en ese orden.

Comportamiento de los valores:

- `D-pad`: designa la animación de movimiento y la asigna a las cuatro direcciones.
- `D-pad ↑`, `D-pad ↓`, `D-pad ←`, `D-pad →`: asignan solo esa dirección.
- Botones: generan una condición `if / else if` sobre `joypad()`.
- `A + B`: exige que ambos botones estén pulsados y se evalúa antes que los botones individuales.
- Animaciones con nombre que coincide con `/jump|salto/i`: además de seleccionar la animación, aplican velocidad de salto.

La prioridad de direcciones en el bucle generado es:

1. Arriba.
2. Abajo.
3. Izquierda.
4. Derecha.

## Movimiento vertical

Cuando una animación está enlazada explícitamente a `D-pad ↑` o `D-pad ↓`, el generador activa `DIRECTIONAL_VERTICAL`. En ese caso, arriba y abajo desplazan al personaje en el eje Y incluso en modo `Plataformas`.

Sin ese binding explícito:

- En modo `Plataformas`, arriba se usa para saltar si el personaje está en el suelo.
- En modo `Vista superior`, arriba y abajo siempre desplazan en Y.

## Idle

El bucle generado reinicia el contador de reposo al detectar botones. Si no hay botones y transcurre `idleDelayMs` convertido a frames a 60 Hz, selecciona la animación idle.

## Organización visual

El formulario está repartido en:

- Datos del personaje en dos columnas.
- Animaciones a ancho completo con tarjetas en columnas.
- Controles agrupados y alineados.
- Frames con scroll propio para listas extensas.

## Lectura relacionada

- [Editor de sprites](03-editor-sprites.md)
- [Extractor de sprite sheets](04-extractor-sprite-sheets.md)
- [Herramientas de diseño](05-herramientas-diseno.md)
- [Físicas y movimiento](07-fisicas-movimiento.md)
- [Build y emulador](08-build-y-emulador.md)
