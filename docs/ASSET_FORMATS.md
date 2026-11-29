# Formatos de assets

Este documento describe el pipeline de PNG de la CLI y cómo se diferencia del flujo de sprites del Studio.

## Pipeline CLI de PNG

Los PNG se colocan en `assets/`. `gbfw assets build` recorre la carpeta de forma ordenada y procesa cada imagen PNG.

### Requisitos

- Dimensiones positivas múltiplos de 8.
- Longitud RGBA exacta según `width × height × 4`.
- Máximo 256 tiles únicos por imagen.

### Conversión

`convertRgbaToTiles`:

- Los píxeles con alpha menor que 128 se convierten al tono 0.
- Los píxeles visibles se cuantizan por luminancia:

  ```text
  0.299 × R + 0.587 × G + 0.114 × B
  shade = min(3, floor((255 - luminancia) / 64))
  ```

- Cada tile de 8 × 8 se serializa en 2bpp, con el byte bajo de cada fila antes que el alto.
- Los tiles idénticos se deduplican por contenido.
- Se genera un tilemap con los índices de tiles únicos.

La conversión actual es monocromática incluso para GBC; el pipeline CLI no genera paletas.

## Artefactos generados

`gbfw assets build` escribe en `build/assets/`:

- `manifest.json`: versión, formato, recursos, SHA-256, dimensiones, conteo de tiles, rutas de salida y estado.
- `resource_report.json`: archivos, imágenes procesadas, referencias de tiles, tiles únicos, bytes estimados, ahorro por deduplicación y diagnósticos.
- `assets.h`: declaraciones C.
- `assets.c`: datos C generados.
- `generated/<source>.2bpp`: bytes 2bpp.
- `generated/<source>.tilemap`: índices de tiles.

Los archivos que no son PNG aparecen en el manifiesto con:

```text
status: not-processed
diagnostic: Only PNG image conversion is currently supported.
```

## Símbolos C generados

Para un recurso `player.png`, se generan identificadores como:

```text
gbfw_asset_player_tiles
gbfw_asset_player_tilemap
gbfw_asset_player_width
gbfw_asset_player_height
gbfw_asset_player_tile_count
gbfw_asset_player_unique_tile_count
```

Los nombres se normalizan: barras invertidas a barras, sin extensión, caracteres no alfanuméricos reemplazados por guion bajo y prefijo `gbfw_asset_`.

## Pipeline de sprites del Studio

El Studio no usa `gbfw assets build` para la ROM de vista previa.

Sus sprites se originan en:

- `Editor de sprites`: píxeles dibujados y paleta elegida por el usuario.
- `Extractor de sprite sheets`: celdas cuantizadas desde una imagen cargada.
- `Convertir a pixel`: conversión client-side de imágenes a PNG/C; el resultado se importa manualmente al flujo de sprites/assets según lo necesite el usuario.

Se guardan en `gbfw-sprite-library:<ruta-del-proyecto>` y se envían a Electron al compilar.

El generador de Studio:

- Acepta frames de 8 × 8, 8 × 16, 16 × 16 y 32 × 32.
- Convierte cada frame en tiles de 8 × 8 y datos 2bpp.
- Usa paleta monocromática para GB.
- Para GBC, convierte los 4 colores del sprite a RGB555 y emite `sprite_palette[4]`.
- No realiza deduplicación global de tiles.
- Limita cada frame a 40 tiles y todas las animaciones a 255 referencias de tile.

## Diferencias resumidas

| Aspecto | CLI PNG | Studio |
| --- | --- | --- |
| Entrada | Archivos PNG en `assets/` | Píxeles indexados en biblioteca local |
| Cuantización | Luminancia a 4 tonos | Paleta GB/GBC elegida en editor |
| Paleta GBC | No generada | Generada para sprites |
| Deduplicación | Sí | No |
| Salida | `build/assets/*` y ROM de proyecto | `dist/studio-preview.c` y ROM de preview |
| Límites | 256 tiles únicos por imagen | 40 tiles por frame, 255 referencias totales |

## Limitaciones

- La paleta GBC del CLI sigue pendiente.
- La biblioteca del Studio depende de `localStorage`.
- La exportación C del editor es manual y no sustituye al pipeline CLI.

## Lectura relacionada

- [Editor de sprites](03-editor-sprites.md)
- [Extractor de sprite sheets](04-extractor-sprite-sheets.md)
- [CLI y runtime C](09-cli-y-runtime.md)
