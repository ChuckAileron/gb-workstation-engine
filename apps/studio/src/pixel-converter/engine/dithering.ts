import type { ConversionConfig, DitherAlgorithm, GBSubPalette, RGBColor } from '../types/engine';
import { nearestPaletteIndex } from './colorSpace';

export interface QuantizeResult {
  imageData: ImageData;
  pixelIndices: Uint8Array; // 0..3 per pixel, row-major
  tilePaletteIndices: Uint8Array; // one per 8x8 tile
  palettes: GBSubPalette[];
}

const BAYER2 = [[0,2],[3,1]];
const BAYER4 = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
const BAYER8 = buildBayer8();

export function getBayerMatrix(size: 2 | 4 | 8): number[][] {
  return size === 2 ? BAYER2.map(row => [...row]) : size === 4 ? BAYER4.map(row => [...row]) : BAYER8.map(row => [...row]);
}

function buildBayer8(): number[][] {
  const m2 = BAYER2;
  const m4 = Array.from({length:4},()=>Array(4).fill(0));
  for(let y=0;y<2;y++) for(let x=0;x<2;x++){const v=m2[y][x]; m4[y][x]=4*v; m4[y][x+2]=4*v+2; m4[y+2][x]=4*v+3; m4[y+2][x+2]=4*v+1;}
  const m8 = Array.from({length:8},()=>Array(8).fill(0));
  for(let y=0;y<4;y++) for(let x=0;x<4;x++){const v=m4[y][x]; m8[y][x]=4*v; m8[y][x+4]=4*v+2; m8[y+4][x]=4*v+3; m8[y+4][x+4]=4*v+1;}
  return m8;
}

export function ditherAndQuantize(image: ImageData, config: ConversionConfig, gbcTilePalettes: number[] | null, gbcPalettes: GBSubPalette[] | null): QuantizeResult {
  const w = image.width, h = image.height;
  const tx = w / 8;
  const totalTiles = (w / 8) * (h / 8);
  const tilePaletteIndices = new Uint8Array(totalTiles);
  let palettes: GBSubPalette[];
  if (config.hardwareMode === 'GBC' && gbcPalettes && gbcTilePalettes) {
    palettes = gbcPalettes;
    for (let i = 0; i < totalTiles; i++) tilePaletteIndices[i] = gbcTilePalettes[i] ?? 0;
  } else {
    palettes = [config.dmgPalette];
    tilePaletteIndices.fill(0);
  }

  const pixelIndices = new Uint8Array(w * h);
  const out = new Uint8ClampedArray(image.data.length);

  if (config.ditherAlgorithm.startsWith('BAYER_')) {
    applyOrdered(image, config, palettes, tilePaletteIndices, tx, pixelIndices, out);
  } else if (config.ditherAlgorithm === 'NONE') {
    applyNone(image, palettes, tilePaletteIndices, tx, pixelIndices, out);
  } else {
    applyErrorDiffusion(image, config, palettes, tilePaletteIndices, tx, pixelIndices, out);
  }

  const imageData = typeof ImageData !== 'undefined' ? new ImageData(out, w, h) : ({ data: out, width: w, height: h, colorSpace: 'srgb' } as unknown as ImageData);
  return { imageData, pixelIndices, tilePaletteIndices, palettes };
}

function paletteForPixel(x: number, y: number, tx: number, tilePaletteIndices: Uint8Array, palettes: GBSubPalette[]): GBSubPalette {
  const tile = Math.floor(y / 8) * tx + Math.floor(x / 8);
  return palettes[tilePaletteIndices[tile] ?? 0] ?? palettes[0];
}

function applyNone(image: ImageData, palettes: GBSubPalette[], tilePaletteIndices: Uint8Array, tx: number, pixelIndices: Uint8Array, out: Uint8ClampedArray) {
  const { width: w, height: h, data } = image;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const di = i * 4;
    const pal = paletteForPixel(x, y, tx, tilePaletteIndices, palettes);
    if (data[di + 3] < 128) {
      pixelIndices[i] = 0;
      out[di] = pal[0].r; out[di + 1] = pal[0].g; out[di + 2] = pal[0].b; out[di + 3] = 0;
      continue;
    }
    const idx = nearestPaletteIndex({ r: data[di], g: data[di + 1], b: data[di + 2] }, pal);
    pixelIndices[i] = idx;
    const c = pal[idx];
    out[di] = c.r; out[di + 1] = c.g; out[di + 2] = c.b; out[di + 3] = 255;
  }
}

function applyOrdered(image: ImageData, config: ConversionConfig, palettes: GBSubPalette[], tilePaletteIndices: Uint8Array, tx: number, pixelIndices: Uint8Array, out: Uint8ClampedArray) {
  const { width: w, height: h, data } = image;
  const alpha = clamp01(config.ditherIntensity);
  const matrix = config.ditherAlgorithm === 'BAYER_2X2' ? BAYER2 : config.ditherAlgorithm === 'BAYER_4X4' ? BAYER4 : BAYER8;
  const n = matrix.length;
  const s = 255 / 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const di = i * 4;
    const pal = paletteForPixel(x, y, tx, tilePaletteIndices, palettes);
    if (data[di + 3] < 128) {
      pixelIndices[i] = 0;
      out[di] = pal[0].r; out[di + 1] = pal[0].g; out[di + 2] = pal[0].b; out[di + 3] = 0;
      continue;
    }
    const threshold = (matrix[y % n][x % n] / (n * n) - 0.5);
    const r = data[di] + alpha * s * threshold;
    const g = data[di + 1] + alpha * s * threshold;
    const b = data[di + 2] + alpha * s * threshold;
    const idx = nearestPaletteIndex({ r: clamp255(r), g: clamp255(g), b: clamp255(b) }, pal);
    pixelIndices[i] = idx;
    const c = pal[idx];
    out[di] = c.r; out[di + 1] = c.g; out[di + 2] = c.b; out[di + 3] = 255;
  }
}

function applyErrorDiffusion(image: ImageData, config: ConversionConfig, palettes: GBSubPalette[], tilePaletteIndices: Uint8Array, tx: number, pixelIndices: Uint8Array, out: Uint8ClampedArray) {
  const { width: w, height: h, data } = image;
  const buf = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { buf[j] = data[i]; buf[j + 1] = data[i + 1]; buf[j + 2] = data[i + 2]; }
  const alpha = clamp01(config.ditherIntensity);
  const kernel = getKernel(config.ditherAlgorithm);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const bi = i * 3;
    const di = i * 4;
    const pal = paletteForPixel(x, y, tx, tilePaletteIndices, palettes);
    if (data[di + 3] < 128) {
      pixelIndices[i] = 0;
      out[di] = pal[0].r; out[di + 1] = pal[0].g; out[di + 2] = pal[0].b; out[di + 3] = 0;
      continue;
    }
    const old = { r: buf[bi], g: buf[bi + 1], b: buf[bi + 2] };
    const idx = nearestPaletteIndex({ r: clamp255(old.r), g: clamp255(old.g), b: clamp255(old.b) }, pal);
    pixelIndices[i] = idx;
    const neu = pal[idx];
    out[di] = neu.r; out[di + 1] = neu.g; out[di + 2] = neu.b; out[di + 3] = 255;
    const er = (old.r - neu.r) * alpha;
    const eg = (old.g - neu.g) * alpha;
    const eb = (old.b - neu.b) * alpha;
    for (const [dx, dy, num, den] of kernel) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const ni = (ny * w + nx) * 3;
      const f = num / den;
      buf[ni] += er * f; buf[ni + 1] += eg * f; buf[ni + 2] += eb * f;
    }
  }
}

type KernelEntry = [number, number, number, number];
function getKernel(algo: DitherAlgorithm): KernelEntry[] {
  switch (algo) {
    case 'FLOYD_STEINBERG': return [[1,0,7,16],[-1,1,3,16],[0,1,5,16],[1,1,1,16]];
    case 'ATKINSON': return [[1,0,1,8],[2,0,1,8],[-1,1,1,8],[0,1,1,8],[1,1,1,8],[0,2,1,8]];
    case 'JARVIS_JUDICE_NINKE': return [[1,0,7,48],[2,0,5,48],[-2,1,3,48],[-1,1,5,48],[0,1,7,48],[1,1,5,48],[2,1,3,48],[-2,2,1,48],[-1,2,3,48],[0,2,5,48],[1,2,3,48],[2,2,1,48]];
    case 'STUCKI': return [[1,0,8,42],[2,0,4,42],[-2,1,2,42],[-1,1,4,42],[0,1,8,42],[1,1,4,42],[2,1,2,42],[-2,2,1,42],[-1,2,2,42],[0,2,4,42],[1,2,2,42],[2,2,1,42]];
    case 'SIERRA_LITE': return [[1,0,2,4],[-1,1,1,4],[0,1,1,4]];
    default: return [];
  }
}

const clamp255 = (v: number) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
