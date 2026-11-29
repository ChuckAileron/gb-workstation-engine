import type { ConversionConfig } from '../types/engine';

const clamp255 = (v: number) => v < 0 ? 0 : v > 255 ? 255 : v;

export function buildToneLut(config: ConversionConfig): Uint8Array {
  const lut = new Uint8Array(256);
  const gammaInv = 1 / Math.max(0.1, config.gamma);
  const deltaB = config.brightness / 100;
  const c = Math.max(-100, Math.min(100, config.contrast));
  const fc = (259 * (c + 255)) / (255 * (259 - c));
  for (let i = 0; i < 256; i++) {
    const c0 = i / 255;
    const c1 = Math.pow(c0, gammaInv);
    const c2 = c1 + deltaB;
    const c3 = fc * (c2 - 0.5) + 0.5;
    lut[i] = clamp255(Math.round(c3 * 255));
  }
  return lut;
}

export function applyToneMapping(image: ImageData, config: ConversionConfig): ImageData {
  const lut = buildToneLut(config);
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
    // alpha preserved
  }
  return new ImageData(data, image.width, image.height);
}
