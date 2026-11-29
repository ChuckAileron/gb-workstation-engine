# Inicio rápido

## Requisitos

- Node.js 20 o posterior.
- pnpm 12.23.0.
- GBDK-2020 4.6.0. Si aún no está instalado:

```sh
node tools/install-gbdk.mjs
```

El instalador busca el toolchain en `tools/gbdk/4.6.0`. El Studio también respeta la variable `GBDK_HOME` si apunta a una instalación válida.

## Instalar dependencias

```sh
pnpm install
```

## Crear y probar un proyecto en Studio

1. Inicia el estudio:

   ```sh
   pnpm studio
   ```

2. En la pantalla inicial, completa:
   - `NOMBRE DEL PROYECTO`: solo letras, números, guiones o guion bajo.
   - `UBICACIÓN`: carpeta padre donde se creará el proyecto.
   - `PLATAFORMA DE DESTINO`: `Game Boy` o `Game Boy Color`.

3. Pulsa `Crear proyecto`. Se crean:
   - `gbfw.project.json`
   - `game.design.json`
   - `src/main.c`
   - `assets/`
   - `.gitignore`

4. En el workspace, añade un `Personaje`.

5. Abre `Editor de sprites`, dibuja un frame y guarda uno o más frames en la biblioteca. También puedes usar `Convertir a pixel` para preparar imágenes externas o `Extractor de sprite sheets`.

6. En el personaje, crea una animación que use esos frames. En el visualizador puedes previsualizarla y exportarla como spritesheet PNG o GIF animado.

7. Configura los controles del personaje. Para moverte con el D-pad en cuatro direcciones, enlaza cada animación a `D-pad ↑`, `D-pad ↓`, `D-pad ←` o `D-pad →`.

8. Opcionalmente añade `Físicas de movimiento` para gravedad o salto, y usa `Cuadro de texto`/`Escena` para diálogos y secuencias.

9. Abre `Ejecutar juego` y pulsa `Recompilar ROM`.

La ROM aparece en el panel del emulador y también puede descargarse.

## Crear un proyecto desde CLI

```sh
pnpm dev -- create MyGame --target gbc
cd MyGame
pnpm --dir .. dev -- inspect
```

La CLI crea la misma configuración base, pero no crea `game.design.json`; ese archivo se genera desde el Studio.

## Verificación del repositorio

```sh
pnpm build
pnpm test
pnpm --filter @gbfw/studio build
```

## Siguiente lectura

- [Proyectos y workspace](02-proyectos-y-workspace.md)
- [Editor de sprites](03-editor-sprites.md)
- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
- [Build y emulador](08-build-y-emulador.md)
