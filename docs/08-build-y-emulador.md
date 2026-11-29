# Build y emulador

La herramienta `Ejecutar juego` compila una ROM de vista previa con GBDK y la carga en un emulador integrado.

## Flujo de compilación

Al pulsar `Recompilar ROM`, el renderer:

1. Lee la biblioteca de sprites desde `localStorage`.
2. Guarda el diseño actual con `saveDesign`.
3. Envía `buildPreview({ projectPath, spriteAssets })` al proceso principal.
4. Muestra `Compilando con GBDK…`.
5. Recibe `{ romName, romBase64, romPath }`.
6. Carga la ROM en el emulador.

En el proceso principal, `buildPreview`:

- Valida que `projectPath` sea absoluto y que `spriteAssets` sea un array.
- Lee `gbfw.project.json` y `game.design.json`.
- Valida que el target sea `gb` o `gbc`.
- Genera `dist/studio-preview.c`.
- Compila con GBDK.
- Devuelve la ROM como Base64 junto con su nombre y ruta.

## Validación del diseño

Antes de generar C, el builder exige:

- Al menos un elemento `character`.
- Al menos una animación en ese personaje.
- Que cada animación tenga `spriteIds`.
- Que cada sprite exista en la biblioteca enviada.
- Que cada frame mida 8, 16 o 32 px en ambos ejes.
- Que `pixels.length === width × height`.
- No superar 40 tiles por frame.
- No superar 255 referencias de tile en total.

Errores habituales:

- `Añade un personaje al diseño antes de ejecutar el juego.`
- `Las animaciones del personaje deben incluir al menos un frame.`
- `El personaje supera el límite de sprites por frame de Game Boy.`
- `Las animaciones superan la memoria disponible para sprites.`

## Código C generado

`buildPreviewSource` genera un único archivo con:

- Includes de `<gb/gb.h>`, `<stdint.h>` y `<gb/cgb.h>` solo para GBC.
- Defines: `ANIMATION_COUNT`, `TOTAL_FRAMES`, `TILES_PER_FRAME`, `TILE_COLUMNS`, `TILE_ROWS`, `IDLE_ANIMATION`, `MOVE_ANIMATION`, `IDLE_DELAY`, `BASE_SPEED` y `DIRECTIONAL_VERTICAL`.
- Array `animation_tiles` con datos 2bpp.
- Arrays de inicio, longitud, delay, velocidad, aceleración, gravedad, salto y modo por animación.
- Paleta `sprite_palette[4]` solo para GBC.
- Datos de nivel/escena y diálogos cuando existen en el diseño; los cuadros de texto usan la fuente/mapping guardados.
- Estado global de animación, posición y velocidades.
- Funciones `select_animation`, `show_frame` y `main`.

El bucle principal:

1. Espera VBlank.
2. Lee `joypad()`.
3. Evalúa bindings de botones.
4. Evalúa direcciones del D-pad.
5. Selecciona animación y aplica movimiento.
6. Aplica gravedad o retorno a idle.
7. Avanza el frame según los FPS configurados.
8. Dibuja el sprite.

## Paletas

### Game Boy

- `BGP_REG = 0xE4`
- `OBP0_REG = 0xE4`

### Game Boy Color

- Los colores se toman del primer frame.
- Se convierten a RGB555.
- Se aplican con `set_sprite_palette(0, 1, sprite_palette)`.

## Compilación GBDK

El compilador se resuelve así:

1. `process.env.GBDK_HOME`, si existe.
2. Si no, `<raíz-del-repo>/tools/gbdk/4.6.0`.

En Windows se usa `lcc.exe`; en otros sistemas, `lcc`. Studio no usa el `lcc` del PATH como fallback.

Salidas:

```text
<proyecto>/dist/studio-preview.c
<proyecto>/dist/<nombre>.<target>
```

Argumentos:

```text
-Wl-m studio-preview.c -o <nombre>.<target>
```

Para GBC se añade `-Wm-yC`.

La compilación se ejecuta con `cwd` en la carpeta del proyecto, sin ventana de consola en Windows y con timeout de 120 segundos. Se usan rutas relativas porque `lcc` en Windows puede dividir rutas absolutas que contienen espacios.

## Emulador integrado

El panel usa `GameBoy` de `@slurrps/prismboy`:

```text
useBootRom: true
autoSave: false
```

Al cargar o cambiar `romBase64`, el emulador se inicia automáticamente. Al desmontar el panel se destruye la instancia.

Acciones:

- `↻ Recompilar ROM`
- `↓ Descargar ROM`
- `▶ Iniciar`
- `Ⅱ Pausar`
- `▶ Continuar`

Escalas disponibles: `1×`, `2×`, `3×`, `4×`. La pantalla mantiene la proporción 160 × 144, indicada como `proporción 10:9`.

## Controles del emulador

Mostrados en la interfaz:

- Flechas: mover.
- `Z`: A.
- `X`: B.
- `Enter`: Start.
- `Shift`: Select.

## Estado y descarga

El panel muestra:

- Nombre de la ROM.
- Ruta de la ROM.
- `GAME BOY COLOR · EN EJECUCIÓN` o `ROM LISTA · PULSA INICIAR`.
- Errores de compilación/emulación en el área de error.

`↓ Descargar ROM` crea un blob `application/octet-stream` con el nombre de la ROM.

## Lectura relacionada

- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
- [Físicas y movimiento](07-fisicas-movimiento.md)
- [Solución de problemas](10-solucion-de-problemas.md)
