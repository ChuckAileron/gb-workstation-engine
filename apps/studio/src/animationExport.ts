export type AnimationSprite = {
  id: string;
  className: string;
  name: string;
  width: number;
  height: number;
  pixels: number[];
  colors: string[];
};

type RGB = [number, number, number];

export function createSpriteSheetCanvas(frames: AnimationSprite[]): HTMLCanvasElement {
  if (!frames.length) throw new Error('Selecciona al menos un frame para exportar el spritesheet.');
  const cellWidth = Math.max(...frames.map((frame) => frame.width));
  const cellHeight = Math.max(...frames.map((frame) => frame.height));
  const canvas = document.createElement('canvas');
  canvas.width = cellWidth * frames.length;
  canvas.height = cellHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo crear el canvas del spritesheet.');
  context.imageSmoothingEnabled = false;

  frames.forEach((frame, frameIndex) => {
    const offsetX = frameIndex * cellWidth + Math.floor((cellWidth - frame.width) / 2);
    const offsetY = Math.floor((cellHeight - frame.height) / 2);
    frame.pixels.slice(0, frame.width * frame.height).forEach((shade, pixelIndex) => {
      const color = frame.colors[shade] ?? frame.colors[0] ?? '#000000';
      context.fillStyle = color;
      context.fillRect(offsetX + pixelIndex % frame.width, offsetY + Math.floor(pixelIndex / frame.width), 1, 1);
    });
  });
  return canvas;
}

export function encodeAnimatedGif(frames: AnimationSprite[], fps: number): Uint8Array {
  if (!frames.length) throw new Error('Añade al menos un frame para exportar el GIF.');
  const width = Math.max(...frames.map((frame) => frame.width));
  const height = Math.max(...frames.map((frame) => frame.height));
  const colorKeys: string[] = [];
  const colorSet = new Set<string>();
  for (const frame of frames) for (let shade = 0; shade < 4; shade++) {
    const color = normalizeColor(frame.colors[shade] ?? frame.colors[0] ?? '#000000');
    if (!colorSet.has(color)) { colorSet.add(color); colorKeys.push(color); }
  }

  const exactPalette = colorKeys.length <= 256;
  const rgbPalette: RGB[] = exactPalette
    ? colorKeys.map(parseColor)
    : Array.from({ length: 256 }, (_, index) => [
      Math.round(((index >> 5) & 7) * 255 / 7),
      Math.round(((index >> 2) & 7) * 255 / 7),
      Math.round((index & 3) * 255 / 3),
    ] as RGB);
  const colorIndex = new Map<string, number>();
  if (exactPalette) colorKeys.forEach((key, index) => colorIndex.set(key, index));

  const fallbackIndex = exactPalette ? 0 : rgb332Index(parseColor(colorKeys[0] ?? '#000000'));
  const indexedFrames = frames.map((frame) => {
    const pixels = new Uint8Array(width * height).fill(fallbackIndex);
    const dx = Math.floor((width - frame.width) / 2);
    const dy = Math.floor((height - frame.height) / 2);
    for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
      const shade = frame.pixels[y * frame.width + x] ?? 0;
      const key = normalizeColor(frame.colors[shade] ?? frame.colors[0] ?? '#000000');
      const index = exactPalette ? colorIndex.get(key) ?? 0 : rgb332Index(parseColor(key));
      pixels[(dy + y) * width + dx + x] = index;
    }
    return pixels;
  });

  const bytes: number[] = [];
  writeAscii(bytes, 'GIF89a');
  writeWord(bytes, width); writeWord(bytes, height);
  bytes.push(0xf7, fallbackIndex, 0); // 256-entry global color table
  for (let i = 0; i < 256; i++) bytes.push(...(rgbPalette[i] ?? rgbPalette[0] ?? [0, 0, 0]));
  bytes.push(0x21, 0xff, 0x0b); writeAscii(bytes, 'NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00); // loop forever

  const delay = Math.max(1, Math.min(65535, Math.round(100 / Math.max(1, Math.min(24, fps)))));
  for (const pixels of indexedFrames) {
    bytes.push(0x21, 0xf9, 0x04, 0x04); // disposal: keep previous frame
    writeWord(bytes, delay);
    bytes.push(fallbackIndex, 0);
    bytes.push(0x2c, 0, 0, 0, 0);
    writeWord(bytes, width); writeWord(bytes, height);
    bytes.push(0x00, 0x08); // no local table, LZW minimum code size 8
    const compressed = encodeLzw(pixels);
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const block = compressed.slice(offset, offset + 255);
      bytes.push(block.length, ...block);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return Uint8Array.from(bytes);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function encodeLzw(indices: Uint8Array): number[] {
  const clearCode = 256;
  const endCode = 257;
  let codeSize = 9;
  let nextCode = 258;
  let dictionary = new Map<number, number>();
  const resetDictionary = () => {
    dictionary = new Map<number, number>();
    nextCode = 258;
    codeSize = 9;
  };
  const output: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;
  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      output.push(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  if (!indices.length) { emit(endCode); if (bitCount) output.push(bitBuffer & 0xff); return output; }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const symbol = indices[i];
    const key = prefix * 256 + symbol;
    const existing = dictionary.get(key);
    if (existing !== undefined) { prefix = existing; continue; }
    emit(prefix);
    if (nextCode < 4096) {
      dictionary.set(key, nextCode++);
      if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      emit(clearCode);
      resetDictionary();
    }
    prefix = symbol;
  }
  emit(prefix);
  emit(endCode);
  if (bitCount) output.push(bitBuffer & 0xff);
  return output;
}

function normalizeColor(value: string): string {
  const match = /^#?([\da-f]{6})$/i.exec(value.trim());
  return match ? `#${match[1].toLowerCase()}` : '#000000';
}

function parseColor(value: string): RGB {
  const color = normalizeColor(value).slice(1);
  return [parseInt(color.slice(0, 2), 16), parseInt(color.slice(2, 4), 16), parseInt(color.slice(4, 6), 16)];
}

function rgb332Index([red, green, blue]: RGB): number {
  return (red >> 5) << 5 | (green >> 5) << 2 | (blue >> 6);
}

function writeWord(output: number[], value: number): void {
  output.push(value & 0xff, (value >> 8) & 0xff);
}

function writeAscii(output: number[], text: string): void {
  for (let i = 0; i < text.length; i++) output.push(text.charCodeAt(i));
}
