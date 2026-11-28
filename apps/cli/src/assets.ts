import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';

export interface ConvertedImage {
  width: number;
  height: number;
  tileCount: number;
  uniqueTileCount: number;
  tileData: number[];
  tileMap: number[];
}

export function convertRgbaToTiles(width: number, height: number, rgba: Uint8Array): ConvertedImage {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Image dimensions must be positive integers.');
  }
  if (width % 8 !== 0 || height % 8 !== 0) {
    throw new Error(`Image dimensions ${width}x${height} must be multiples of 8 pixels.`);
  }
  if (rgba.length !== width * height * 4) throw new Error('RGBA pixel buffer length does not match image dimensions.');

  const uniqueTiles: number[][] = [];
  const tileMap: number[] = [];
  const tileIds = new Map<string, number>();
  for (let tileY = 0; tileY < height; tileY += 8) {
    for (let tileX = 0; tileX < width; tileX += 8) {
      const tile: number[] = [];
      for (let y = 0; y < 8; y++) {
        let low = 0;
        let high = 0;
        for (let x = 0; x < 8; x++) {
          const offset = ((tileY + y) * width + tileX + x) * 4;
          const alpha = rgba[offset + 3];
          const luminance = Math.round(0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2]);
          const shade = alpha < 128 ? 0 : Math.min(3, Math.floor((255 - luminance) / 64));
          const bit = 7 - x;
          if (shade & 1) low |= 1 << bit;
          if (shade & 2) high |= 1 << bit;
        }
        tile.push(low, high);
      }
      const key = tile.join(',');
      let id = tileIds.get(key);
      if (id === undefined) {
        id = uniqueTiles.length;
        if (id >= 256) throw new Error('Image uses more than 256 unique tiles; split it into smaller resources.');
        tileIds.set(key, id);
        uniqueTiles.push(tile);
      }
      tileMap.push(id);
    }
  }
  return { width, height, tileCount: tileMap.length, uniqueTileCount: uniqueTiles.length, tileData: uniqueTiles.flat(), tileMap };
}

export function toCIdentifier(resourcePath: string): string {
  const id = resourcePath.replace(/\\/g, '/').replace(/\.[^./]+$/, '')
    .replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^([^a-zA-Z_])/, '_$1');
  return `gbfw_asset_${id}`;
}

function cArray(name: string, values: number[]): string {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += 12) {
    lines.push(`    ${values.slice(i, i + 12).map((value) => `0x${value.toString(16).padStart(2, '0')}`).join(', ')}`);
  }
  return `const unsigned char ${name}[] = {\n${lines.join(',\n')}\n};\n`;
}

export async function processPng(filePath: string): Promise<{ converted: ConvertedImage; hash: string }> {
  let png: PNG;
  try { png = PNG.sync.read(await readFile(filePath)); }
  catch (error) { throw new Error(`Could not decode PNG ${filePath}: ${error instanceof Error ? error.message : String(error)}`); }
  return { converted: convertRgbaToTiles(png.width, png.height, png.data), hash: createHash('sha256').update(await readFile(filePath)).digest('hex') };
}

export function generateCResource(identifier: string, image: ConvertedImage): { header: string; source: string } {
  const upper = identifier.toUpperCase();
  const header = `#ifndef ${upper}_H\n#define ${upper}_H\n\nextern const unsigned char ${identifier}_tiles[];\nextern const unsigned char ${identifier}_tilemap[];\nextern const unsigned int ${identifier}_width;\nextern const unsigned int ${identifier}_height;\nextern const unsigned int ${identifier}_tile_count;\nextern const unsigned int ${identifier}_unique_tile_count;\n\n#endif\n`;
  const source = `#include "assets.h"\n\n${cArray(`${identifier}_tiles`, image.tileData)}\n${cArray(`${identifier}_tilemap`, image.tileMap)}const unsigned int ${identifier}_width = ${image.width};\nconst unsigned int ${identifier}_height = ${image.height};\nconst unsigned int ${identifier}_tile_count = ${image.tileCount};\nconst unsigned int ${identifier}_unique_tile_count = ${image.uniqueTileCount};\n`;
  return { header, source };
}
