# Solución de problemas

## Studio no reconoce `studio:build-preview`

Mensaje:

```text
Error occurred in handler for 'studio:build-preview': Error: No handler registered for 'studio:build-preview'
```

Causa habitual: el proceso Electron se inició antes de registrar el handler o quedó una instancia antigua.

Solución:

1. Cierra todas las ventanas de GB WorkStation Engine.
2. Vuelve a ejecutar `pnpm studio`.
3. El script `dev` usa `nodemon` sobre `electron/**/*.cjs`, por lo que debe reiniciarse solo al editar `main.cjs`.

## GBDK no encuentra el archivo por espacios en la ruta

Mensaje habitual:

```text
error 119: don't know what to do with file 'C:\Users\TECH\Documents\Proyectos'
```

Causa: `lcc` en Windows divide rutas absolutas con espacios al reenviarlas a SDCC.

Solución: usa el código actual de Studio, que compila con rutas relativas y `cwd` en la carpeta del proyecto. Si el error aparece en la CLI, revisa las rutas de entrada y salida y un ejecutable GBDK instalado en una ruta sin espacios.

## No se encontró GBDK

Mensaje:

```text
No se encontró GBDK. Instálalo o define GBDK_HOME
```

Solución:

```sh
node tools/install-gbdk.mjs
```

O define `GBDK_HOME` apuntando a una instalación con `bin/lcc.exe` o `bin/lcc`.

Studio no usa el `lcc` del PATH como fallback. La CLI sí puede usarlo si no hay instalación local ni `GBDK_HOME`.

## Falta un personaje

Mensaje:

```text
Añade un personaje al diseño antes de ejecutar el juego.
```

Solución: abre la herramienta `Personaje`, completa el nombre y pulsa `＋ Añadir Personaje al juego`, o edita el personaje existente.

## Falta un sprite en una animación

Síntomas:

- La animación muestra `Sprite eliminado`.
- La compilación indica que un frame no existe en la biblioteca.

Causa: la animación referencia un id que ya no está en `gbfw-sprite-library:<ruta-del-proyecto>`.

Solución:

1. Vuelve a crear o importar el frame.
2. Guarda el sprite con un nombre claro.
3. Edita la animación y selecciona el nuevo frame.
4. Recompila la ROM.

La biblioteca está ligada a la ruta exacta del proyecto. Si moviste la carpeta, los sprites anteriores no aparecen. Usa `↓ Descargar PNG` desde el editor como respaldo.

## La ROM no muestra colores GBC

Comprobaciones:

- El proyecto debe tener target `gbc`.
- Los sprites deben tener colores definidos en el editor GBC.
- La ROM debe recompilarse después de guardar los sprites.
- El emulador debe ser el integrado con `@slurrps/prismboy`.

Para GB, la paleta es monocromática por diseño.

## El personaje no se mueve verticalmente

Comprobaciones:

- En `Plataformas`, enlaza una animación a `D-pad ↑` y otra a `D-pad ↓`; eso activa `DIRECTIONAL_VERTICAL`.
- En `Vista superior`, arriba y abajo siempre desplazan en Y.
- Si arriba se interpreta como salto, no hay binding vertical explícito.
- Pulsa `Recompilar ROM`; una ROM antigua no contiene el cambio.

## La animación no cambia de frame

Comprobaciones:

- La animación debe tener al menos dos frames.
- Cada frame debe existir en la biblioteca.
- El FPS debe estar entre 1 y 24.
- La animación seleccionada debe corresponder al input pulsado.
- El personaje puede volver a idle después de `idleDelayMs`.

## La pantalla del emulador queda negra

Solución:

1. Pulsa `▶ Iniciar` o `▶ Continuar`.
2. Revisa el área de error del panel.
3. Recompila la ROM.
4. Si el error es de GBDK, revisa la instalación del toolchain.

## Conflicto con el puerto de Vite

El servidor usa `strictPort: true` en `127.0.0.1:5173`. Si otro proceso ocupa el puerto, cierra ese proceso antes de ejecutar `pnpm studio`.

## La importación de fuente ZIP falla

Comprobaciones:

- El ZIP debe contener una fuente GB Studio en PNG de 128×112 px. El JSON de mapping es opcional.
- Los ZIP cifrados no son compatibles.
- El parser rechaza rutas inválidas, archivos inesperados o tamaños no admitidos.
- Los créditos solo se importan si el README/Markdown/TXT incluye encabezados reconocibles de créditos, atribuciones o licencias; pueden añadirse manualmente en `Pantalla de créditos`.

## No aparecen créditos importados

- Revisa la herramienta `Pantalla de créditos` después de importar el ZIP.
- La extracción es heurística y evita duplicados; si el README no tiene encabezado reconocible, añade la atribución manualmente.
- La pantalla de créditos es un editor de datos del proyecto; no debe asumirse que se renderiza en la ROM compilada.

## El GIF o spritesheet no se exporta

- En el visualizador de animaciones, el GIF requiere al menos un frame válido en la secuencia.
- El spritesheet requiere al menos un frame marcado con checkbox.
- Si un frame fue eliminado de la biblioteca, el visualizador lo marca como `Frame eliminado`; quítalo o vuelve a seleccionarlo antes de exportar.
- Los GIF usan una paleta global de hasta 256 colores; si el conjunto supera ese límite, el exportador aplica un fallback RGB332.

## Convertir a pixel no responde o falla

- La conversión corre en un Web Worker; si la imagen es muy grande, espera a que termine o reduce su tamaño antes de importar.
- El límite de carga es 4096×4096 px.
- Si el mensaje indica fallo del worker, revisa la consola de Electron/DevTools; el conversor ignora respuestas obsoletas por `requestId`.

## Verificación rápida

```sh
pnpm build
pnpm test
pnpm --filter @gbfw/studio build
node --check apps/studio/electron/main.cjs
node --check apps/studio/electron/preload.cjs
```
