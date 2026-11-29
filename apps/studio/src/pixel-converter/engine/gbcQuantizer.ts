import type { GBSubPalette, RGBColor } from '../types/engine';
import { medianCutPalette, paletteMSE, snapToRGB555 } from './colorSpace';

export interface GbcTilePaletteResult {
  tilePalettes: number[]; // index per 8x8 tile
  palettes: GBSubPalette[];
}

export function buildGbcPalettes(image: ImageData, maxPalettes: number): GbcTilePaletteResult {
  const w = image.width, h = image.height;
  const tx = w / 8, ty = h / 8;
  const tileCount = tx * ty;
  const localPalettes: GBSubPalette[] = [];
  const tileColors: RGBColor[][] = [];
  for (let t = 0; t < tileCount; t++) {
    const x0 = (t % tx) * 8;
    const y0 = Math.floor(t / tx) * 8;
    const colors: RGBColor[] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const i = ((y0 + y) * w + (x0 + x)) * 4;
      if (image.data[i + 3] >= 128) colors.push(snapToRGB555({ r: image.data[i], g: image.data[i + 1], b: image.data[i + 2] }));
    }
    if (colors.length === 0) {
      const firstOpaque = findOpaqueColor(image.data);
      colors.push(snapToRGB555(firstOpaque));
    }
    tileColors.push(colors);
    localPalettes.push(medianCutPalette(colors, 4));
  }

  const limit = Math.max(1, Math.min(8, maxPalettes || 8));
  const merged = mergePalettes(localPalettes, tileColors, limit);
  const tilePalettes = new Array(tileCount).fill(0);
  for (let t = 0; t < tileCount; t++) {
    let best = 0, bestErr = Infinity;
    for (let p = 0; p < merged.length; p++) {
      const err = paletteMSE(tileColors[t], merged[p]);
      if (err < bestErr) { bestErr = err; best = p; }
    }
    tilePalettes[t] = best;
  }
  return { tilePalettes, palettes: merged };
}

function findOpaqueColor(data: Uint8ClampedArray): RGBColor {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128) return { r: data[i], g: data[i + 1], b: data[i + 2] };
  }
  return { r: 255, g: 255, b: 255 };
}

function mergePalettes(local: GBSubPalette[], tileColors: RGBColor[][], limit: number): GBSubPalette[] {
  const palettes = dedupePalettes(local.map(p => p.map(c => ({ ...c })) as GBSubPalette));
  const clusters = new Map<number, GBSubPalette>(palettes.map((palette, id) => [id, palette]));
  const generations = new Map<number, number>(palettes.map((_, id) => [id, 0]));
  const heap = new PalettePairHeap();
  const ids = [...clusters.keys()];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) heap.push({ a: ids[i], b: ids[j], distance: paletteDistance(clusters.get(ids[i])!, clusters.get(ids[j])!), generationA: 0, generationB: 0 });

  while (clusters.size > limit) {
    let pair: PalettePair | undefined;
    while ((pair = heap.pop())) {
      if (clusters.has(pair.a) && clusters.has(pair.b) && generations.get(pair.a) === pair.generationA && generations.get(pair.b) === pair.generationB) break;
      pair = undefined;
    }
    if (!pair) break;
    const merged = averagePalettes(clusters.get(pair.a)!, clusters.get(pair.b)!);
    clusters.set(pair.a, merged);
    clusters.delete(pair.b);
    const nextGeneration = (generations.get(pair.a) ?? 0) + 1;
    generations.set(pair.a, nextGeneration);
    for (const [otherId, otherPalette] of clusters) {
      if (otherId === pair.a) continue;
      const a = Math.min(pair.a, otherId), b = Math.max(pair.a, otherId);
      heap.push({ a, b, distance: paletteDistance(clusters.get(a)!, clusters.get(b)!), generationA: generations.get(a) ?? 0, generationB: generations.get(b) ?? 0 });
    }
  }
  let mergedPalettes = [...clusters.values()];
  // refine: assign each tile to nearest palette and recompute palette by median cut on assigned colors
  for (let iter = 0; iter < 2; iter++) {
    const buckets: RGBColor[][] = Array.from({ length: mergedPalettes.length }, () => []);
    for (let t = 0; t < tileColors.length; t++) {
      let best = 0, bestErr = Infinity;
      for (let p = 0; p < mergedPalettes.length; p++) { const err = paletteMSE(tileColors[t], mergedPalettes[p]); if (err < bestErr) { bestErr = err; best = p; } }
      buckets[best].push(...tileColors[t]);
    }
    for (let p = 0; p < mergedPalettes.length; p++) if (buckets[p].length) mergedPalettes[p] = medianCutPalette(buckets[p], 4);
  }
  while (mergedPalettes.length < limit) mergedPalettes.push([{r:255,g:255,b:255},{r:170,g:170,b:170},{r:85,g:85,b:85},{r:0,g:0,b:0}]);
  return mergedPalettes.slice(0, limit);
}

interface PalettePair { a: number; b: number; distance: number; generationA: number; generationB: number; }

class PalettePairHeap {
  private values: PalettePair[] = [];
  push(value: PalettePair) {
    const values = this.values;
    values.push(value);
    let index = values.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (values[parent].distance <= value.distance) break;
      values[index] = values[parent];
      index = parent;
    }
    values[index] = value;
  }
  pop(): PalettePair | undefined {
    const values = this.values;
    if (values.length === 0) return undefined;
    const first = values[0];
    const last = values.pop()!;
    if (values.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1, right = left + 1;
        if (left >= values.length) break;
        const child = right < values.length && values[right].distance < values[left].distance ? right : left;
        if (values[child].distance >= last.distance) break;
        values[index] = values[child];
        index = child;
      }
      values[index] = last;
    }
    return first;
  }
}

function paletteDistance(a: GBSubPalette, b: GBSubPalette) {
  let sum = 0;
  for (let i = 0; i < 4; i++) { const dr=a[i].r-b[i].r,dg=a[i].g-b[i].g,db=a[i].b-b[i].b; sum += dr*dr+dg*dg+db*db; }
  return sum;
}
function averagePalettes(a: GBSubPalette, b: GBSubPalette): GBSubPalette {
  const colors = [...a, ...b];
  return medianCutPalette(colors, 4);
}
function dedupePalettes(palettes: GBSubPalette[]) {
  const seen = new Set<string>();
  const out: GBSubPalette[] = [];
  for (const p of palettes) {
    const key = p.map(c => `${c.r},${c.g},${c.b}`).join('|');
    if (!seen.has(key)) { seen.add(key); out.push(p); }
  }
  return out;
}
