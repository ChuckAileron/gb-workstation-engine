# GB WorkStation Engine

GB WorkStation Engine es un conjunto de herramientas para crear videojuegos de **Game Boy** y **Game Boy Color** en C. Incluye un estudio de escritorio visual, una CLI, un runtime C portable y un pipeline de recursos/ROM basado en GBDK-2020.

El estudio permite crear proyectos, dibujar sprites, extraer sprites desde hojas, definir animaciones y controles, ajustar físicas de movimiento, compilar una ROM y probarla en un emulador integrado. La CLI cubre la creación de proyectos, conversión de assets y builds desde terminal.

## Estado implementado

- Studio Electron con creación y apertura de proyectos, guardado de `game.design.json` y vista de diseño por herramientas.
- Editor de sprites con paletas GB/GBC, herramientas de dibujo, biblioteca por proyecto, exportación PNG/C 2bpp y visualizador de animaciones con exportación a spritesheet PNG y GIF.
- Extractor de sprite sheets con grilla ajustable, selección de celdas, nombres personalizados y guardado en la biblioteca.
- Convertir a pixel: conversión client-side de imágenes a activos GB/GBC con cuantización, dithering, análisis VRAM y exportación PNG/C.
- Importación de fuentes GB Studio desde ZIP en cuadros de texto, con copia a `assets/fonts` y extracción de créditos desde README.
- Pantalla de créditos editable, ordenable y alimentada desde atribuciones importadas.
- Personajes con animaciones, FPS, idle, retardo a idle y bindings de teclado por animación.
- Físicas de movimiento para plataformas y vista superior, con velocidad, aceleración, gravedad, peso y salto.
- Movimiento vertical por D-pad cuando una animación está enlazada explícitamente a `D-pad ↑` o `D-pad ↓`.
- Generación de `studio-preview.c`, compilación con GBDK y emulación con `@slurrps/prismboy`.
- CLI con `create`, `inspect`, `assets build` y `build`.
- Runtime C con ciclo de vida, input, colisión AABB y pila de escenas.

## Requisitos

- Node.js 20 o posterior.
- pnpm 12.23.0.
- GBDK-2020 4.6.0. Puede instalarse localmente con `node tools/install-gbdk.mjs`.

## Instalación

```sh
pnpm install
node tools/install-gbdk.mjs
```

## Comandos principales

| Comando | Descripción |
| --- | --- |
| `pnpm studio` | Inicia el Studio de escritorio con Vite y Electron. |
| `pnpm dev -- create MyGame --target gbc` | Crea un proyecto con la CLI desde el código fuente. |
| `pnpm dev -- inspect` | Valida y resume `gbfw.project.json`. |
| `pnpm dev -- assets build` | Convierte PNG en tiles 2bpp y genera manifest/report. |
| `pnpm dev -- build --target gbc` | Compila assets, runtime y código del proyecto con GBDK. |
| `pnpm build` | Type-check/build de la CLI. |
| `pnpm test` | Ejecuta las pruebas unitarias. |
| `pnpm --filter @gbfw/studio build` | Type-check y build de Vite del Studio. |
| `gbfw create MyGame --target gbc` | Crea un proyecto usando la CLI compilada/instalada globalmente. |

## Flujo recomendado en Studio

1. Ejecuta `pnpm studio`.
2. En `Nuevo proyecto`, define nombre, carpeta de destino y plataforma `Game Boy` o `Game Boy Color`.
3. Guarda un personaje desde la herramienta `Personaje`.
4. Abre `Editor de sprites`, dibuja frames y pulsa `Añadir a biblioteca`.
5. En el personaje, crea animaciones seleccionando esos frames y configura FPS.
6. Configura los controles del personaje: animación idle, retardo, animación de movimiento e input por animación.
7. Si quieres movimiento con gravedad/salto, añade una herramienta `Físicas de movimiento`.
8. Abre `Ejecutar juego` y pulsa `Recompilar ROM` para probar el resultado.

La biblioteca de sprites se guarda en `localStorage` con la clave `gbfw-sprite-library:<ruta-del-proyecto>`. No se escribe dentro del proyecto; se envía a Electron al compilar la ROM. Para conservar sprites fuera de la máquina/navegador, usa la exportación PNG/C del editor.

## Emulador integrado

La ROM se genera con GBDK y se carga en `@slurrps/prismboy`, compatible con Game Boy Color y paletas. El emulador se inicia automáticamente al cargar una ROM y ofrece escalas `1×`, `2×`, `3×` y `4×`.

Controles mostrados en la interfaz:

- Flechas: mover.
- `Z`: A.
- `X`: B.
- `Enter`: Start.
- `Shift`: Select.

Para GB, la ROM usa la paleta monocromática por defecto. Para GBC, los colores del primer frame se convierten a RGB555 y se aplican como paleta de sprites.

## Estructura del repositorio

```text
apps/cli/          CLI TypeScript y pipeline de assets/build
apps/studio/       App Electron + React: UI, editor, extractor, emulador e IPC
packages/runtime/  Runtime C portable
tools/             Instalador de GBDK y toolchain local
docs/              Documentación funcional y técnica
tests/             Pruebas unitarias del pipeline de assets
```

## Documentación

- [Índice de documentación](docs/README.md)
- [Inicio rápido](docs/01-inicio-rapido.md)
- [Proyectos y workspace](docs/02-proyectos-y-workspace.md)
- [Editor de sprites](docs/03-editor-sprites.md)
- [Extractor de sprite sheets](docs/04-extractor-sprite-sheets.md)
- [Herramientas de diseño](docs/05-herramientas-diseno.md)
- [Personajes, animaciones y controles](docs/06-personajes-animaciones-controles.md)
- [Físicas y movimiento](docs/07-fisicas-movimiento.md)
- [Build y emulador](docs/08-build-y-emulador.md)
- [CLI y runtime C](docs/09-cli-y-runtime.md)
- [Solución de problemas](docs/10-solucion-de-problemas.md)
- [Arquitectura](docs/ARCHITECTURE.md)
- [Formatos de assets](docs/ASSET_FORMATS.md)

## Limitaciones actuales

- La ROM de vista previa usa personajes, animaciones, controles, físicas, mapas de nivel y secuencias de escena con movimiento, animación y diálogos. La pantalla de créditos se edita como datos del proyecto, pero no se ha verificado su renderizado en la ROM compilada.
- La biblioteca de sprites depende de `localStorage`; no se sincroniza automáticamente con otros navegadores o máquinas.
- El input del runtime C portable mantiene estados `pressed/released/held`, pero aún no conecta directamente el hardware; el preview usa `joypad()` en el C generado por Studio.
- El pipeline CLI de PNG no genera paletas GBC; el pipeline Studio sí genera paleta para sprites GBC.
- No hay audio, banking, storage ni sistema completo de escenas en la ROM generada por Studio.
