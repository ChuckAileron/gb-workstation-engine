import { describe, expect, it } from 'vitest';
import { convertRgbaToTiles, generateCResource, toCIdentifier } from '../apps/cli/src/assets';

function rgba(width: number, height: number, color: [number, number, number, number]): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) pixels.set(color, i * 4);
  return pixels;
}

describe('Game Boy PNG tile conversion', () => {
  it('deduplicates identical 8x8 tiles', () => {
    const image = convertRgbaToTiles(16, 8, rgba(16, 8, [255, 255, 255, 255]));
    expect(image.tileCount).toBe(2);
    expect(image.uniqueTileCount).toBe(1);
    expect(image.tileMap).toEqual([0, 0]);
    expect(image.tileData).toHaveLength(16);
  });

  it('encodes the darkest shade as both Game Boy bitplanes', () => {
    const pixels = rgba(8, 8, [255, 255, 255, 255]);
    pixels.set([0, 0, 0, 255], 0);
    const image = convertRgbaToTiles(8, 8, pixels);
    expect(image.tileData.slice(0, 2)).toEqual([0x80, 0x80]);
  });

  it('rejects dimensions outside the hardware tile grid', () => {
    expect(() => convertRgbaToTiles(9, 8, rgba(9, 8, [255, 255, 255, 255]))).toThrow(/multiples of 8/);
  });

  it('generates stable C identifiers and declarations', () => {
    const image = convertRgbaToTiles(8, 8, rgba(8, 8, [255, 255, 255, 255]));
    const id = toCIdentifier('hero idle.png');
    const resource = generateCResource(id, image);
    expect(id).toBe('gbfw_asset_hero_idle');
    expect(resource.header).toContain(`extern const unsigned char ${id}_tiles[];`);
    expect(resource.source).toContain(`const unsigned int ${id}_width = 8;`);
  });
});
