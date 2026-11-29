# Arquitectura

GB WorkStation Engine separa cuatro capas: el Studio visual, el proceso Electron, la CLI y el runtime C. El Studio ya está implementado; no es una herramienta futura.

## Capas

### Studio visual

Ubicación: `apps/studio/src/`.

- React + Vite + TypeScript.
- Pantalla de creación de proyecto.
- Workspace con barra lateral, topbar, statusbar y herramientas.
- Editor de sprites, extractor de sprite sheets, conversor de imagen a pixel y panel de emulador.
- Formularios de diseño y guardado de `game.design.json`.
- Cliente de la API `window.gbfwStudio`.

La UI no accede a Node directamente. Toda operación de sistema de archivos o compilación pasa por IPC.

### Proceso Electron

Ubicación: `apps/studio/electron/`.

- `main.cjs`: crea la ventana, registra handlers IPC, crea/abre proyectos, guarda diseño y genera/compila ROMs.
- `preload.cjs`: expone la API segura al renderer con `contextBridge`.

Canales:

| Canal | Función |
| --- | --- |
| `studio:select-folder` | Seleccionar carpeta padre. |
| `studio:create-project` | Crear proyecto. |
| `studio:open-project` | Abrir proyecto y diseño. |
| `studio:list-recent-projects` | Listar proyectos recientes. |
| `studio:open-recent-project` | Abrir proyecto reciente. |
| `studio:remove-recent-project` | Quitar proyecto reciente. |
| `studio:save-design` | Escribir `game.design.json`. |
| `studio:import-font-zip` | Importar fuente GB Studio ZIP, copiar assets y extraer créditos. |
| `studio:build-preview` | Generar C, compilar ROM y devolver Base64. |

La ventana usa `contextIsolation: true`, `nodeIntegration: false` y un preload explícito.

### CLI

Ubicación: `apps/cli/src/`.

- Creación de proyectos equivalente a Studio, salvo `game.design.json`.
- Validación de configuración.
- Conversión de PNG a tiles 2bpp.
- Generación de manifiesto e informe de recursos.
- Build con GBDK y runtime C.

### Runtime C

Ubicación: `packages/runtime/`.

C portable sin dependencias de Node ni del editor:

- `gbfw.h`: agregador y versión.
- Game: callbacks de ciclo de vida.
- Input: estados `pressed`, `released` y `held`.
- Collision: AABB.
- Scene: pila de escenas con callbacks.

El runtime portable todavía no conecta hardware de input; la ROM de Studio usa `joypad()` en el C generado.

### Toolchain

- `tools/install-gbdk.mjs` instala GBDK-2020 4.6.0 con validación SHA-256.
- Studio resuelve `GBDK_HOME` o `tools/gbdk/4.6.0`.
- CLI resuelve `GBDK_HOME`, instalación local o `lcc` del PATH.

## Persistencia

### Configuración del proyecto

`gbfw.project.json` guarda target, cartucho, compilador, gráficos y build.

### Diseño

`game.design.json` guarda elementos con:

```text
id, toolId, title, category, settings
```

Los campos usados activamente por la ROM son los de `character` y `movement`.

### Biblioteca de sprites

Clave `localStorage`:

```text
gbfw-sprite-library:<ruta-del-proyecto>
```

Cada sprite:

```text
id, className, name, width, height, pixels, colors
```

No se guarda en el proyecto. Se envía a Electron al compilar mediante `spriteAssets`.

## Pipelines de build

### Studio

1. UI guarda diseño.
2. UI envía sprites desde `localStorage`.
3. Electron valida personaje y animaciones.
4. Electron genera `dist/studio-preview.c`.
5. Electron compila con GBDK usando rutas relativas.
6. UI carga la ROM en PrismBoy.

El C generado contiene sprites 2bpp, paletas GBC, animaciones, controles, física, salto y movimiento direccional.

### CLI

1. Carga configuración.
2. Convierte assets PNG.
3. Compila `src/main.c`, runtime y assets con GBDK.
4. Escribe ROM e informe de build.

El pipeline CLI no usa la biblioteca `localStorage` ni genera la ROM de vista previa del Studio.

## Fronteras actuales

- La ROM de Studio incluye personajes, sus animaciones, el mapa del nivel asociado y la secuencia de acciones de la primera escena, incluidos sus cuadros de texto.
- HUD, pantallas de inicio/pausa/selección, enemigos e IA todavía se guardan solo en el diseño. La pantalla de créditos se edita como dato del proyecto; su renderizado en ROM no está verificado.
- El editor de sprites y el extractor comparten biblioteca, pero no son importadores del pipeline CLI de PNG.
- Convertir a pixel procesa imágenes en un Web Worker del renderer y exporta PNG/C; no usa IPC ni escribe en el proyecto.
- La importación de fuentes ZIP usa IPC/Electron para validar/copiar archivos y extraer créditos; los diálogos usan la fuente/mapping guardados en el diseño.
- La emulación vive en el renderer con PrismBoy; Electron solo entrega bytes de ROM.

## Verificación

```sh
pnpm build
pnpm test
pnpm --filter @gbfw/studio build
```

## Lectura relacionada

- [Proyectos y workspace](02-proyectos-y-workspace.md)
- [Build y emulador](08-build-y-emulador.md)
- [CLI y runtime C](09-cli-y-runtime.md)
- [Formatos de assets](ASSET_FORMATS.md)
