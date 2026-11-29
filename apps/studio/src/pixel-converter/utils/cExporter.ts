import type { CExportOptions, TileAnalysisResult } from '../types/engine';
import { toRGB555 } from '../engine/colorSpace';

export function encodeTileTo2bpp(indices64: Uint8Array): Uint8Array {
  const tileBytes = new Uint8Array(16);
  for (let row = 0; row < 8; row++) {
    let lowByte = 0;
    let highByte = 0;
    const rowOffset = row * 8;
    for (let col = 0; col < 8; col++) {
      const colorIndex = indices64[rowOffset + col] & 0x03;
      const bitShift = 7 - col;
      lowByte |= (colorIndex & 0x01) << bitShift;
      highByte |= ((colorIndex >> 1) & 0x01) << bitShift;
    }
    tileBytes[row * 2] = lowByte;
    tileBytes[row * 2 + 1] = highByte;
  }
  return tileBytes;
}

export function sanitizeCIdentifier(name: string): string {
  let clean = name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  if (!clean) clean = 'gb_asset';
  if (/^[0-9]/.test(clean)) clean = `asset_${clean}`;
  return clean;
}

function cHeader(name: string, width: number, height: number, tileCount: number, analysis: TileAnalysisResult, options: CExportOptions, hardwareMode: 'DMG' | 'GBC') {
  const lines: string[] = [];
  lines.push('// Generado por Convertir a pixel (GB Pixel Converter Engine)');
  lines.push(`// Modo Hardware: ${hardwareMode} | Resolucion: ${width}x${height} (${width/8}x${height/8} tiles)`);
  lines.push(`// Tiles unicos: ${analysis.uniqueTiles} / ${analysis.vramLimit} (${tileCount * 16} bytes)`);
  lines.push('');
  lines.push('#include <stdint.h>');
  lines.push('');
  lines.push(`#define ${name}_WIDTH ${width}`);
  lines.push(`#define ${name}_HEIGHT ${height}`);
  lines.push(`#define ${name}_TILE_COUNT ${tileCount}`);
  return lines;
}

export function exportCSource(analysis: TileAnalysisResult, width: number, height: number, options: CExportOptions, hardwareMode: 'DMG' | 'GBC'): string {
  validateExportDimensions(height, options);
  const name = sanitizeCIdentifier(options.variableName);
  const tx = width / 8;
  const ty = height / 8;
  const tileBytes = buildTileBytes(analysis, tx, ty, options);
  const tileCount = tileBytes.length / 16;
  const lines = cHeader(name, width, height, tileCount, analysis, options, hardwareMode);
  lines.push('');
  lines.push(`// Datos de Tiles en formato planar 2bpp (16 bytes por tile de 8x8 px)`);
  lines.push(`const uint8_t ${name}_tiles[${tileBytes.length}] = {`);
  for (let t = 0; t < tileCount; t++) {
    const bytes = Array.from(tileBytes.slice(t * 16, t * 16 + 16)).map(b => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`);
    lines.push(`    /* Tile 0x${t.toString(16).toUpperCase().padStart(2,'0')} */ ${bytes.join(', ')}${t < tileCount - 1 ? ',' : ''}`);
  }
  lines.push('};');
  if (options.includeTileMap) {
    const map = buildTileMap(analysis, tx, ty, options);
    lines.push('');
    lines.push(`// Mapa de Tiles (${tx} x ${ty} = ${map.length} bytes)`);
    lines.push(`const uint8_t ${name}_map[${map.length}] = {`);
    for (let row = 0; row < ty; row++) {
      const rowVals = Array.from(map.slice(row * tx, row * tx + tx)).map(v => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`);
      lines.push(`    ${rowVals.join(', ')}${row < ty - 1 ? ',' : ''}`);
    }
    lines.push('};');
    if (hardwareMode === 'GBC' && analysis.attributeMap) {
      const attr = buildAttrMap(analysis, tx, ty, options);
      lines.push('');
      lines.push(`// Atributos GBC por tile (bits 0-2: paleta; bit 3: banco VRAM)`);
      lines.push(`const uint8_t ${name}_attr[${attr.length}] = {`);
      for (let row = 0; row < ty; row++) {
        const rowVals = Array.from(attr.slice(row * tx, row * tx + tx)).map(v => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`);
        lines.push(`    ${rowVals.join(', ')}${row < ty - 1 ? ',' : ''}`);
      }
      lines.push('};');
    }
  }
  if (hardwareMode === 'GBC' && options.includePalettes) {
    const palVals: number[] = [];
    for (const pal of analysis.generatedPalettes) for (const c of pal) palVals.push(toRGB555(c));
    lines.push('');
    lines.push(`// Paletas GBC en formato RGB555 (${analysis.generatedPalettes.length} paletas x 4 colores = ${palVals.length} uint16_t)`);
    lines.push(`const uint16_t ${name}_palettes[${palVals.length}] = {`);
    for (let p = 0; p < analysis.generatedPalettes.length; p++) {
      const chunk = palVals.slice(p * 4, p * 4 + 4).map(v => `0x${v.toString(16).toUpperCase().padStart(4, '0')}`);
      lines.push(`    ${chunk.join(', ')}${p < analysis.generatedPalettes.length - 1 ? ',' : ''} // Paleta ${p}`);
    }
    lines.push('};');
  }
  lines.push('');
  return lines.join('\n');
}

export function exportHSource(analysis: TileAnalysisResult, width: number, height: number, options: CExportOptions, hardwareMode: 'DMG' | 'GBC'): string {
  validateExportDimensions(height, options);
  const name = sanitizeCIdentifier(options.variableName);
  const tx = width / 8, ty = height / 8;
  const tileBytes = buildTileBytes(analysis, tx, ty, options);
  const tileCount = tileBytes.length / 16;
  const lines = cHeader(name, width, height, tileCount, analysis, options, hardwareMode);
  // insert pragma once after comment block
  const inc = lines.indexOf('#include <stdint.h>');
  if (inc !== -1) lines.splice(inc,0,'#pragma once','');
  lines.push('');
  lines.push(`extern const uint8_t ${name}_tiles[${tileBytes.length}];`);
  if (options.includeTileMap) {
    lines.push(`extern const uint8_t ${name}_map[${tx*ty}];`);
    if (hardwareMode === 'GBC' && analysis.attributeMap) lines.push(`extern const uint8_t ${name}_attr[${tx*ty}];`);
  }
  if (hardwareMode === 'GBC' && options.includePalettes) lines.push(`extern const uint16_t ${name}_palettes[${analysis.generatedPalettes.length*4}];`);
  lines.push('');
  return lines.join('\n');
}

function buildTileBytes(analysis: TileAnalysisResult, tx: number, ty: number, options: CExportOptions): Uint8Array {
  const sourceTiles = options.deduplicateTiles && options.spriteMode8x16
    ? sprite16Plan(analysis, tx, ty).tileIds.map(id => analysis.uniqueTilesData.slice(id * 64, id * 64 + 64))
    : options.deduplicateTiles
      ? uniqueTileList(analysis)
      : linearTileList(analysis, tx, ty, options);
  const out = new Uint8Array(sourceTiles.length * 16);
  for (let i = 0; i < sourceTiles.length; i++) out.set(encodeTileTo2bpp(sourceTiles[i]), i * 16);
  return out;
}

function uniqueTileList(analysis: TileAnalysisResult): Uint8Array[] {
  const count = analysis.uniqueTilesData.length / 64;
  const list: Uint8Array[] = [];
  for (let i = 0; i < count; i++) list.push(analysis.uniqueTilesData.slice(i * 64, i * 64 + 64));
  return list;
}

function linearTileList(analysis: TileAnalysisResult, tx: number, ty: number, options: CExportOptions): Uint8Array[] {
  const list: Uint8Array[] = [];
  const order = tileOrder(tx, ty, options.spriteMode8x16);
  for (const t of order) {
    const id = analysis.tileMap[t];
    list.push(analysis.uniqueTilesData.slice(id * 64, id * 64 + 64));
  }
  return list;
}

function tileOrder(tx: number, ty: number, sprite8x16: boolean): number[] {
  const order: number[] = [];
  if (sprite8x16) {
    for (let y = 0; y < ty; y += 2) for (let x = 0; x < tx; x++) {
      order.push(y * tx + x);
      if (y + 1 < ty) order.push((y + 1) * tx + x);
    }
    // add any leftover row if odd
    if (ty % 2 === 1) for (let x = 0; x < tx; x++) { /* already included */ }
  } else {
    for (let t = 0; t < tx * ty; t++) order.push(t);
  }
  return order;
}

function buildTileMap(analysis: TileAnalysisResult, tx: number, ty: number, options: CExportOptions): Uint8Array {
  return new Uint8Array(Array.from(exportTileIdMap(analysis, tx, ty, options), id => hardwareMapIndex(id, analysis.vramLimit)));
}

function buildAttrMap(analysis: TileAnalysisResult, tx: number, ty: number, options: CExportOptions): Uint8Array {
  const attr = new Uint8Array(tx * ty);
  const src = analysis.attributeMap ?? new Uint8Array(tx * ty);
  const dataIds = exportTileIdMap(analysis, tx, ty, options);
  for (let tileIndex = 0; tileIndex < attr.length; tileIndex++) {
    attr[tileIndex] = (src[tileIndex] & 0x07) | (analysis.vramLimit === 384 && dataIds[tileIndex] >= 192 ? 0x08 : 0);
  }
  return attr;
}

function exportTileIdMap(analysis: TileAnalysisResult, tx: number, ty: number, options: CExportOptions): Uint16Array {
  const count = tx * ty;
  if (options.deduplicateTiles) return options.spriteMode8x16 ? sprite16Plan(analysis, tx, ty).map : analysis.tileMap;
  const ids = new Uint16Array(count);
  const order = tileOrder(tx, ty, options.spriteMode8x16);
  order.forEach((tileIndex, outputId) => { ids[tileIndex] = outputId; });
  return ids;
}

function sprite16Plan(analysis: TileAnalysisResult, tx: number, ty: number): { tileIds: number[]; map: Uint16Array } {
  const tileIds: number[] = [];
  const map = new Uint16Array(tx * ty);
  const pairIds = new Map<string, number>();
  const order = tileOrder(tx, ty, true);
  for (let i = 0; i < order.length; i += 2) {
    const topCell = order[i];
    const bottomCell = order[i + 1];
    const topId = analysis.tileMap[topCell];
    if (bottomCell === undefined) {
      const key = `single:${topId}`;
      let start = pairIds.get(key);
      if (start === undefined) { start = tileIds.length; pairIds.set(key, start); tileIds.push(topId); }
      map[topCell] = start;
      continue;
    }
    const bottomId = analysis.tileMap[bottomCell];
    const key = `${topId}:${bottomId}`;
    let start = pairIds.get(key);
    if (start === undefined) {
      start = tileIds.length;
      pairIds.set(key, start);
      tileIds.push(topId, bottomId);
    }
    map[topCell] = start;
    map[bottomCell] = start + 1;
  }
  return { tileIds, map };
}

function validateExportDimensions(height: number, options: CExportOptions) {
  if (options.spriteMode8x16 && (height / 8) % 2 !== 0) {
    throw new Error('El modo sprite 8x16 requiere una altura con un número par de tiles (múltiplo de 16 px).');
  }
}

function hardwareMapIndex(tileId: number, vramLimit: number): number {
  return vramLimit === 384 ? tileId % 192 : tileId & 0xff;
}
