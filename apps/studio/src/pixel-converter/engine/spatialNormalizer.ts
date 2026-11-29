import type { ConversionConfig } from '../types/engine';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function normalizeDimensions(width: number, height: number) {
  const safeWidth = Number.isFinite(width) ? width : 160;
  const safeHeight = Number.isFinite(height) ? height : 144;
  return {
    width: Math.max(8, Math.round(safeWidth / 8) * 8),
    height: Math.max(8, Math.round(safeHeight / 8) * 8),
  };
}

export function spatialNormalize(image: ImageBitmap, config: ConversionConfig): ImageData {
  const { width, height } = normalizeDimensions(config.targetWidth, config.targetHeight);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No se pudo crear el contexto 2D.');
  const bg = config.dmgPalette[clamp(config.letterboxColorIndex, 0, 3) as 0 | 1 | 2 | 3];
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, width, height);

  const srcW = image.width;
  const srcH = image.height;
  let sx = 0, sy = 0, sw = srcW, sh = srcH, dx = 0, dy = 0, dw = width, dh = height;
  if (config.resizeMode === 'STRETCH') {
    // defaults
  } else if (config.resizeMode === 'LETTERBOX') {
    const s = Math.min(width / srcW, height / srcH);
    dw = Math.floor(srcW * s);
    dh = Math.floor(srcH * s);
    dx = Math.floor((width - dw) / 2);
    dy = Math.floor((height - dh) / 2);
  } else { // CROP
    const s = Math.max(width / srcW, height / srcH);
    sw = width / s;
    sh = height / s;
    sx = (srcW - sw) / 2;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  if (config.resizeMode === 'LETTERBOX') {
    ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
    if (dy > 0) ctx.fillRect(0, 0, width, dy);
    if (dy + dh < height) ctx.fillRect(0, dy + dh, width, height - dy - dh);
    if (dx > 0) ctx.fillRect(0, dy, dx, dh);
    if (dx + dw < width) ctx.fillRect(dx + dw, dy, width - dx - dw, dh);
  }
  return ctx.getImageData(0, 0, width, height);
}
