# CLI y runtime C

## CLI

El paquete `@gbfw/cli` se ejecuta desde la raíz con `pnpm dev -- <comandos>` durante el desarrollo o con `gbfw <comandos>` si está compilado/instalado globalmente.

### Comandos

```text
gbfw create <name> [--target gb|gbc]
gbfw inspect
gbfw assets build
gbfw build [--target gb|gbc]
gbfw --version
gbfw --help
```

El target por defecto en `create` es `gb`.

### `create`

- Valida nombre con `/^[\w-]+$/`.
- Valida target `gb` o `gbc`.
- Crea el proyecto en el directorio actual.
- Genera `gbfw.project.json`, `src/main.c`, `assets/` y `.gitignore`.
- No crea `game.design.json`; ese archivo se genera desde Studio.

### `inspect`

Lee `gbfw.project.json` desde el directorio del proyecto o ascendiendo por los padres. Muestra nombre, plataforma, cartucho y `valid: true`.

### `assets build`

Recorre `assets/`, convierte PNG a tiles 2bpp y escribe en `build/assets/`:

- `manifest.json`
- `resource_report.json`
- `assets.h`
- `assets.c`
- `generated/<source>.2bpp`
- `generated/<source>.tilemap`

Los archivos no PNG entran al manifiesto como `not-processed`.

### `build`

1. Carga y valida la configuración.
2. Si se pide `gb` sobre un proyecto GBC sin `backwardCompatibility`, falla.
3. Ejecuta `assets build`.
4. Compila el `src/main.c` del proyecto junto con el runtime C y, si existe, `build/assets/assets.c`.
5. Escribe la ROM en el directorio configurado en `build.outputDirectory`.
6. Escribe `resource_report.json` de build con estado `built`.

Argumentos usados por GBDK:

```text
-m -I <runtime/include> -I <build/assets> <sources...> -o <outDir>/<name>.<target>
```

Para GBC se añade `-Wm-yC`.

### Resolución de GBDK en CLI

1. Si `GBDK_HOME` está definido, exige `<GBDK_HOME>/bin/lcc.exe` o `lcc`.
2. Si no está definido, intenta `<repo>/tools/gbdk/4.6.0`.
3. Si falta la instalación local, usa `lcc` del PATH.

Esto difiere de Studio, que no tiene fallback a PATH y compila con rutas relativas y `-Wl-m`.

## Runtime C

Los headers están en `packages/runtime/include/gbfw/` y las implementaciones en `packages/runtime/src/`.

### `gbfw.h`

Incluye los cuatro módulos y define la versión `0.1.0`.

### Game

`gb_game.h` define `GB_GameCallbacks` con `init`, `update`, `render` y `shutdown`.

Funciones:

- `gb_game_start`
- `gb_game_stop`
- `gb_game_tick`
- `gb_game_init`
- `gb_game_is_running`

El módulo mantiene callbacks y estado de ejecución en variables estáticas.

### Input

`gb_input.h` define `GB_Button` para A, B, Start, Select y las cuatro direcciones.

API:

- `gb_input_update`
- `gb_input_set_state`
- `gb_input_pressed`
- `gb_input_released`
- `gb_input_held`

El estado se guarda en máscaras `current_state` y `previous_state`. `pressed`, `released` y `held` comparan ambas máscaras.

Limitación actual: `gb_input_update()` solo copia `current_state` a `previous_state`; todavía no llama a `joypad()` ni conecta hardware. La ROM de Studio usa `joypad()` directamente en el C generado.

### Collision

`gb_collision.h` define `GB_Rect` con `x`, `y`, `width` y `height`. `gb_collision_aabb` descarta rects nulos/vacíos y comprueba solapamiento AABB.

### Scene

`gb_scene.h` define una pila de escenas con capacidad por defecto 4 y callbacks `on_enter`, `on_update`, `on_render` y `on_exit`.

API:

- `gb_scene_change`
- `gb_scene_push`
- `gb_scene_pop`
- `gb_scene_update`
- `gb_scene_render`
- `gb_scene_reset`
- `gb_scene_count`
- `gb_scene_current`

`change` ejecuta `on_exit` y reinicia la pila. `push` y `pop` respetan la capacidad configurada.

## Pruebas

El repositorio incluye `tests/assets.test.ts` con cuatro pruebas:

- Deduplicación de tiles idénticos de 8 × 8.
- Codificación del tono más oscuro en ambos planos de bits.
- Rechazo de dimensiones que no son múltiplos de 8.
- Generación estable de identificadores y declaraciones C.

Ejecutar:

```sh
pnpm test
```

No hay pruebas unitarias para IPC, generación de ROM, runtime C ni emulación.

## Lectura relacionada

- [Formatos de assets](ASSET_FORMATS.md)
- [Arquitectura](ARCHITECTURE.md)
- [Build y emulador](08-build-y-emulador.md)
