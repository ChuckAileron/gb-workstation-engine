# Proyectos y workspace

## Creación de proyectos

### Desde Studio

El formulario inicial `Configuración del proyecto` valida el nombre con letras, números, guiones y guion bajo, y permite elegir una carpeta padre y la plataforma destino.

El handler IPC `studio:create-project` crea la carpeta del proyecto con:

- `gbfw.project.json`
- `src/main.c`
- `assets/`
- `.gitignore`
- `game.design.json`

Si falla cualquier paso, elimina la carpeta parcial. La ventana principal abre el proyecto recién creado y limpia la lista de elementos.

### Desde CLI

`gbfw create <name> [--target gb|gbc]` crea la misma configuración base, pero no crea `game.design.json`. Ese archivo aparece cuando el proyecto se abre/guarda desde Studio.

## Configuración del proyecto

`gbfw.project.json` contiene:

- `name`
- `version`: `1.0.0`
- `frameworkVersion`: `0.1.0`
- `target.platform`: `gb` o `gbc`
- `target.backwardCompatibility`: `gb` solo para proyectos GBC
- `target.cartridge`: `mbc5`, `1MB`, `32KB`
- `compiler`: toolchain `gbdk` y optimización `size`
- `graphics`: tile de 8 px y modo de color `auto`
- `build`: salida `dist`, símbolos, mapa e informe de recursos

El CLI valida esta configuración al cargarla. Studio la lee al abrir y compilar el proyecto.

## Diseño guardado

`game.design.json` se guarda mediante `studio:save-design` con esta forma:

```json
{
  "version": 1,
  "project": "MiJuego",
  "target": "gbc",
  "elements": []
}
```

Cada elemento guardado es:

```json
{
  "id": "character-...",
  "toolId": "character",
  "title": "Héroe",
  "category": "Juego",
  "settings": {}
}
```

`settings` contiene los campos de cada herramienta. En personajes, `animations` y `controls` se guardan como cadenas JSON dentro de `settings`.

## Navegación del workspace

La barra lateral muestra el proyecto actual y agrupa las herramientas:

- `Recursos`: `Editor de sprites`, `Extractor de sprite sheets`, `Ejecutar juego`.
- `Juego`: herramientas configuradas en el catálogo.
- `Pantallas`: herramientas configuradas en el catálogo.

Cambiar de herramienta cierra el modo edición de elemento. La lista `Elementos del juego` permite seleccionar un elemento para editarlo o eliminarlo con `×`.

## Guardado y estado

El pie de la barra lateral y la barra superior muestran el estado:

- `Cambios guardados`
- `Guardando…`
- mensaje de error si falla la escritura

Studio guarda el diseño al añadir, editar o eliminar elementos y antes de compilar una ROM.

## Ventana Electron

La ventana se crea con:

- Tamaño inicial: 1500 × 1000.
- Tamaño mínimo: 1200 × 850.
- Fondo `#11151b`.
- Título `GB WorkStudio`.
- `contextIsolation: true` y `nodeIntegration: false`.
- Preload: `electron/preload.cjs`.

En desarrollo carga `http://127.0.0.1:5173`; en producción carga `../dist/index.html`.

## API IPC expuesta

`window.gbfwStudio` expone:

| Método | Canal |
| --- | --- |
| `selectFolder()` | `studio:select-folder` |
| `createProject(options)` | `studio:create-project` |
| `openProject()` | `studio:open-project` |
| `saveDesign(options)` | `studio:save-design` |
| `buildPreview(options)` | `studio:build-preview` |

## Biblioteca de sprites

La biblioteca se guarda por proyecto en `localStorage` con la clave `gbfw-sprite-library:<ruta-del-proyecto>`. Es compartida por el editor, el extractor y la compilación de ROM.

No se guarda dentro de `game.design.json`; al compilar, Studio envía los sprites como `spriteAssets` en la llamada `buildPreview`.

## Lectura relacionada

- [Herramientas de diseño](05-herramientas-diseno.md)
- [Arquitectura](ARCHITECTURE.md)
