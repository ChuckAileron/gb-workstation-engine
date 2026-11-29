import type { GBSubPalette, RGBColor } from '../types/engine';

export const DMG_PRESETS: Record<string, GBSubPalette> = {
  'DMG Original (Olive Green)': hexPalette(['#9bbc0f', '#8bac0f', '#306230', '#0f380f']),
  'Game Boy Pocket (Grayscale)': hexPalette(['#ffffff', '#a8a8a8', '#545454', '#000000']),
  'GB Studio Default': hexPalette(['#e0f8cf', '#86c06c', '#306850', '#071821']),
};

export function hexToRgb(hex: string): RGBColor {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
export function hexPalette(hexes: [string, string, string, string]): GBSubPalette {
  return [hexToRgb(hexes[0]), hexToRgb(hexes[1]), hexToRgb(hexes[2]), hexToRgb(hexes[3])];
}

export function redmeanDistance(a: RGBColor, b: RGBColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  const rbar = (a.r + b.r) / 2;
  return Math.sqrt((2 + rbar / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rbar) / 256) * db * db);
}

export function nearestPaletteIndex(color: RGBColor, palette: GBSubPalette): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const d = redmeanDistance(color, palette[i]);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

export function snapToRGB555(c: RGBColor): RGBColor {
  return { r: (c.r >> 3) << 3, g: (c.g >> 3) << 3, b: (c.b >> 3) << 3 };
}
export function toRGB555(c: RGBColor): number {
  return ((Math.floor(c.b / 8) << 10) | (Math.floor(c.g / 8) << 5) | Math.floor(c.r / 8)) & 0x7fff;
}

export function medianCutPalette(colors: RGBColor[], k: 4): GBSubPalette {
  if (colors.length === 0) return [{r:255,g:255,b:255},{r:170,g:170,b:170},{r:85,g:85,b:85},{r:0,g:0,b:0}];
  type Bucket = { colors: RGBColor[] };
  const buckets: Bucket[] = [{ colors: colors.map(snapToRGB555) }];
  while (buckets.length < k) {
    buckets.sort((a, b) => channelRange(b.colors) - channelRange(a.colors));
    const bucket = buckets.shift();
    if (!bucket || bucket.colors.length <= 1) { if (bucket) buckets.push(bucket); break; }
    const ch = widestChannel(bucket.colors);
    bucket.colors.sort((a, b) => a[ch] - b[ch]);
    const mid = Math.floor(bucket.colors.length / 2);
    buckets.push({ colors: bucket.colors.slice(0, mid) }, { colors: bucket.colors.slice(mid) });
  }
  while (buckets.length < k) buckets.push({ colors: [buckets[buckets.length - 1].colors[0]] });
  const palette = buckets.slice(0, k).map(b => avgColor(b.colors)) as RGBColor[];
  palette.sort((a, b) => luminance(b) - luminance(a));
  return [palette[0], palette[1], palette[2], palette[3]];
}

function channelRange(colors: RGBColor[]) {
  const r = range(colors.map(c => c.r)), g = range(colors.map(c => c.g)), b = range(colors.map(c => c.b));
  return Math.max(r, g, b);
}
function widestChannel(colors: RGBColor[]): 'r' | 'g' | 'b' {
  const r = range(colors.map(c => c.r)), g = range(colors.map(c => c.g)), b = range(colors.map(c => c.b));
  if (r >= g && r >= b) return 'r';
  if (g >= r && g >= b) return 'g';
  return 'b';
}
function range(nums: number[]) { return Math.max(...nums) - Math.min(...nums); }
function avgColor(bucket: RGBColor[]): RGBColor {
  const n = bucket.length || 1;
  const sum = bucket.reduce((a, c) => ({ r: a.r + c.r, g: a.g + c.g, b: a.b + c.b }), { r: 0, g: 0, b: 0 });
  return { r: Math.round(sum.r / n), g: Math.round(sum.g / n), b: Math.round(sum.b / n) };
}
export function luminance(c: RGBColor) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

export function paletteMSE(tileColors: RGBColor[], palette: GBSubPalette): number {
  let sum = 0;
  for (const c of tileColors) {
    const idx = nearestPaletteIndex(c, palette);
    const p = palette[idx];
    const dr = c.r - p.r, dg = c.g - p.g, db = c.b - p.b;
    sum += dr * dr + dg * dg + db * db;
  }
  return sum / Math.max(1, tileColors.length);
}
