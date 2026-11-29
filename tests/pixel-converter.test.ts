import { describe, expect, it } from 'vitest';
import { encodeTileTo2bpp, sanitizeCIdentifier, exportCSource, exportHSource } from '../apps/studio/src/pixel-converter/utils/cExporter';
import { hashTile2bpp, analyzeTiles } from '../apps/studio/src/pixel-converter/engine/vramAnalyzer';
import { ditherAndQuantize, getBayerMatrix } from '../apps/studio/src/pixel-converter/engine/dithering';
import { buildGbcPalettes } from '../apps/studio/src/pixel-converter/engine/gbcQuantizer';
import { DMG_PRESETS } from '../apps/studio/src/pixel-converter/engine/colorSpace';
import { normalizeDimensions } from '../apps/studio/src/pixel-converter/engine/spatialNormalizer';
import type { ConversionConfig, TileAnalysisResult } from '../apps/studio/src/pixel-converter/types/engine';

class TestImageData {
  data: Uint8ClampedArray; width: number; height: number; colorSpace: PredefinedColorSpace = 'srgb';
  constructor(data: Uint8ClampedArray, width: number, height: number) { this.data=data; this.width=width; this.height=height; }
}
const ImageDataCtor: any = (globalThis as any).ImageData ?? TestImageData;
const DMG = DMG_PRESETS['GB Studio Default'];
const baseConfig: ConversionConfig = {
  hardwareMode: 'DMG', targetWidth: 160, targetHeight: 144, resizeMode: 'LETTERBOX', letterboxColorIndex: 0,
  brightness: 0, contrast: 0, gamma: 1, ditherAlgorithm: 'NONE', ditherIntensity: 1,
  dmgPalette: DMG, gbcMaxPalettes: 8, tileMergeThreshold: 0,
};

function solidImage(w: number, h: number, rgb: [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i*4]=rgb[0]; data[i*4+1]=rgb[1]; data[i*4+2]=rgb[2]; data[i*4+3]=rgb[3]; }
  return new ImageDataCtor(data, w, h) as ImageData;
}

describe('GB Pixel Converter - 2bpp encoding', () => {
  it('encodes index 3 as all 0xFF,0xFF pairs', () => {
    expect(Array.from(encodeTileTo2bpp(new Uint8Array(64).fill(3)))).toEqual(Array(16).fill(0xFF));
  });
  it('encodes index 1 as 0xFF,0x00 pairs', () => {
    expect(Array.from(encodeTileTo2bpp(new Uint8Array(64).fill(1)))).toEqual([0xFF,0,0xFF,0,0xFF,0,0xFF,0,0xFF,0,0xFF,0,0xFF,0,0xFF,0]);
  });
  it('encodes index 0 as all zeros', () => {
    expect(Array.from(encodeTileTo2bpp(new Uint8Array(64).fill(0)))).toEqual(Array(16).fill(0));
  });
});

describe('GB Pixel Converter - VRAM/tiles', () => {
  it('solid 160x144 NONE reports 1 unique tile / 192 in DMG', () => {
    const img = solidImage(160, 144, [255,255,255,255]);
    const q = ditherAndQuantize(img, baseConfig, null, null);
    const a = analyzeTiles(q.pixelIndices, 160, 144, baseConfig, q.tilePaletteIndices, q.palettes);
    expect(a.uniqueTiles).toBe(1);
    expect(a.vramLimit).toBe(192);
    expect(a.isOverflow).toBe(false);
  });
  it('GBC vram limit is 384', () => {
    const cfg = { ...baseConfig, hardwareMode: 'GBC' as const };
    const img = solidImage(160, 144, [255,255,255,255]);
    const gbc = buildGbcPalettes(img, 8);
    const q = ditherAndQuantize(img, cfg, gbc.tilePalettes, gbc.palettes);
    const a = analyzeTiles(q.pixelIndices, 160, 144, cfg, q.tilePaletteIndices, q.palettes);
    expect(a.vramLimit).toBe(384);
    expect(a.uniqueTiles).toBe(1);
  });
  it('hash is deterministic', () => {
    const t = new Uint8Array(64); for (let i=0;i<64;i++) t[i]=i%4;
    expect(hashTile2bpp(t)).toBe(hashTile2bpp(new Uint8Array(t)));
  });
  it('transparent pixels become color index zero and stay transparent', () => {
    const img = solidImage(8, 8, [255, 255, 255, 255]);
    img.data[3] = 0;
    const cfg = { ...baseConfig, targetWidth: 8, targetHeight: 8 };
    const q = ditherAndQuantize(img, cfg, null, null);
    expect(q.pixelIndices[0]).toBe(0);
    expect(q.imageData.data[3]).toBe(0);
    expect(q.imageData.data[7]).toBe(255);
  });
});

describe('GB Pixel Converter - GBC constraint', () => {
  it('each 8x8 tile has at most 4 unique colors in output', () => {
    const w=160,h=144;
    const data = new Uint8ClampedArray(w*h*4);
    for (let i=0;i<w*h;i++) { data[i*4]=(i*37)%256; data[i*4+1]=(i*91)%256; data[i*4+2]=(i*13)%256; data[i*4+3]=255; }
    const img = new ImageDataCtor(data,w,h) as ImageData;
    const cfg = { ...baseConfig, hardwareMode: 'GBC' as const, ditherAlgorithm: 'BAYER_4X4' as const };
    const gbc = buildGbcPalettes(img, 8);
    const q = ditherAndQuantize(img, cfg, gbc.tilePalettes, gbc.palettes);
    const tx=w/8, ty=h/8;
    for (let t=0;t<tx*ty;t++) {
      const x0=(t%tx)*8, y0=Math.floor(t/tx)*8;
      const colors = new Set<string>();
      for(let y=0;y<8;y++) for(let x=0;x<8;x++){ const i=((y0+y)*w+(x0+x))*4; colors.add(`${q.imageData.data[i]},${q.imageData.data[i+1]},${q.imageData.data[i+2]}`); }
      expect(colors.size).toBeLessThanOrEqual(4);
    }
  });
});

describe('GB Pixel Converter - ordered dithering', () => {
  it('builds the standard Bayer 8x8 threshold matrix', () => {
    const matrix = getBayerMatrix(8);
    expect(matrix[0]).toEqual([0, 32, 8, 40, 2, 34, 10, 42]);
    expect([...matrix.flat()].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });
  it('keeps every dithering algorithm inside the four-color index range', () => {
    const data = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) { data[i*4] = (i*23)%256; data[i*4+1] = (i*71)%256; data[i*4+2] = (i*11)%256; data[i*4+3] = 255; }
    const image = new ImageDataCtor(data, 16, 16) as ImageData;
    const algorithms = ['NONE','FLOYD_STEINBERG','ATKINSON','JARVIS_JUDICE_NINKE','STUCKI','SIERRA_LITE','BAYER_2X2','BAYER_4X4','BAYER_8X8'] as const;
    for (const ditherAlgorithm of algorithms) {
      const result = ditherAndQuantize(image, { ...baseConfig, targetWidth:16, targetHeight:16, ditherAlgorithm }, null, null);
      expect(Math.max(...result.pixelIndices)).toBeLessThanOrEqual(3);
      expect(result.pixelIndices).toHaveLength(256);
    }
  });
});

describe('GB Pixel Converter - C export sanitization', () => {
  it('sanitizes invalid chars and leading digit', () => {
    expect(sanitizeCIdentifier('1player-sprite.png')).toBe('asset_1player_sprite_png');
    expect(sanitizeCIdentifier('  ***  ')).toBe('gb_asset');
  });
  it('exports C with expected defines', () => {
    const img = solidImage(8,8,[255,255,255,255]);
    const q = ditherAndQuantize(img, { ...baseConfig, targetWidth:8, targetHeight:8 }, null, null);
    const a = analyzeTiles(q.pixelIndices,8,8,{...baseConfig,targetWidth:8,targetHeight:8},q.tilePaletteIndices,q.palettes);
    const src = exportCSource(a,8,8,{variableName:'1 bad-name',deduplicateTiles:true,includeTileMap:true,includePalettes:false,spriteMode8x16:false},'DMG');
    expect(src).toContain('asset_1_bad_name_WIDTH 8');
    expect(src).toContain('const uint8_t asset_1_bad_name_tiles[');
  });
  it('exports matching header declarations and rejects incomplete 8x16 pairs', () => {
    const cfg = { ...baseConfig, targetWidth: 8, targetHeight: 8 };
    const q = ditherAndQuantize(solidImage(8, 8, [255,255,255,255]), cfg, null, null);
    const a = analyzeTiles(q.pixelIndices, 8, 8, cfg, q.tilePaletteIndices, q.palettes);
    const opts = { variableName: 'asset', deduplicateTiles: true, includeTileMap: true, includePalettes: false, spriteMode8x16: false };
    expect(exportHSource(a, 8, 8, opts, 'DMG')).toContain('extern const uint8_t asset_map[1];');
    expect(() => exportCSource(a, 8, 8, { ...opts, spriteMode8x16: true }, 'DMG')).toThrow(/múltiplo de 16/);
  });
  it('uses the CGB VRAM bank bit for tile IDs in bank 1', () => {
    const analysis: TileAnalysisResult = {
      totalTiles: 2, uniqueTiles: 193, vramLimit: 384, isOverflow: false, overflowCount: 0,
      tileMap: new Uint16Array([191, 192]), uniqueTilesData: new Uint8Array(193 * 64),
      attributeMap: new Uint8Array([0, 0]), generatedPalettes: [DMG],
    };
    const src = exportCSource(analysis, 16, 8, { variableName: 'bank_test', deduplicateTiles: true, includeTileMap: true, includePalettes: false, spriteMode8x16: false }, 'GBC');
    expect(src).toContain('0xBF, 0x00');
    expect(src).toContain('0x00, 0x08');
  });
  it('deduplicates whole vertical 8x16 sprite pairs without separating their tiles', () => {
    const analysis: TileAnalysisResult = {
      totalTiles: 8, uniqueTiles: 2, vramLimit: 192, isOverflow: false, overflowCount: 0,
      tileMap: new Uint16Array([0, 0, 1, 1, 0, 0, 1, 1]),
      uniqueTilesData: new Uint8Array(2 * 64), attributeMap: undefined, generatedPalettes: [DMG],
    };
    const src = exportCSource(analysis, 32, 16, { variableName: 'sprites', deduplicateTiles: true, includeTileMap: true, includePalettes: false, spriteMode8x16: true }, 'DMG');
    expect(src).toContain('#define sprites_TILE_COUNT 4');
    expect(src).toContain('0x00, 0x00, 0x02, 0x02');
  });
});

describe('GB Pixel Converter - dimensions', () => {
  it('normalizes to multiples of 8', () => {
    expect(normalizeDimensions(161,145)).toEqual({width:160,height:144});
    expect(normalizeDimensions(1,1)).toEqual({width:8,height:8});
  });
});
