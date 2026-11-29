import type { ConversionConfig, TileAnalysisResult } from '../types/engine';

export function hashTile2bpp(indices64: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < 64; i++) {
    hash ^= indices64[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function analyzeTiles(pixelIndices: Uint8Array, width: number, height: number, config: ConversionConfig, tilePaletteIndices: Uint8Array, palettes: TileAnalysisResult['generatedPalettes']): TileAnalysisResult {
  const tx = width / 8;
  const ty = height / 8;
  const totalTiles = tx * ty;
  const vramLimit = config.hardwareMode === 'GBC' ? 384 : 192;
  const tileMap = new Uint16Array(totalTiles);
  const uniqueTiles: Uint8Array[] = [];
  const hashToId = new Map<number, number[]>();

  for (let t = 0; t < totalTiles; t++) {
    const x0 = (t % tx) * 8;
    const y0 = Math.floor(t / tx) * 8;
    const indices64 = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      indices64[y * 8 + x] = pixelIndices[(y0 + y) * width + (x0 + x)] & 0x03;
    }
    let id = findMatchingTile(indices64, hashToId, uniqueTiles, config.tileMergeThreshold ?? 0);
    if (id === -1) {
      id = uniqueTiles.length;
      uniqueTiles.push(indices64);
      const h = hashTile2bpp(indices64);
      const bucket = hashToId.get(h) ?? [];
      bucket.push(id);
      hashToId.set(h, bucket);
    }
    tileMap[t] = id;
  }

  const uniqueTilesData = new Uint8Array(uniqueTiles.length * 64);
  for (let i = 0; i < uniqueTiles.length; i++) uniqueTilesData.set(uniqueTiles[i], i * 64);
  const uniqueCount = uniqueTiles.length;
  const overflowCount = Math.max(0, uniqueCount - vramLimit);

  return {
    totalTiles,
    uniqueTiles: uniqueCount,
    vramLimit,
    isOverflow: uniqueCount > vramLimit,
    overflowCount,
    tileMap,
    uniqueTilesData,
    attributeMap: config.hardwareMode === 'GBC' ? tilePaletteIndices : undefined,
    generatedPalettes: palettes,
  };
}

function findMatchingTile(indices64: Uint8Array, hashToId: Map<number, number[]>, uniqueTiles: Uint8Array[], threshold: number): number {
  const h = hashTile2bpp(indices64);
  const bucket = hashToId.get(h);
  if (bucket) {
    for (const id of bucket) {
      if (tilesEqual(indices64, uniqueTiles[id])) return id;
    }
  }
  if (threshold > 0) {
    let bestId = -1, bestDist = threshold + 1;
    for (let id = 0; id < uniqueTiles.length; id++) {
      const dist = hamming(indices64, uniqueTiles[id]);
      if (dist <= threshold && dist < bestDist) { bestDist = dist; bestId = id; }
    }
    return bestId;
  }
  return -1;
}

function tilesEqual(a: Uint8Array, b: Uint8Array) {
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) return false;
  return true;
}
function hamming(a: Uint8Array, b: Uint8Array) {
  let d = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) d++;
  return d;
}
