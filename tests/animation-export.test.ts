import { describe, expect, it } from 'vitest';
import { encodeAnimatedGif, type AnimationSprite } from '../apps/studio/src/animationExport';

const colors = ['#ffffff', '#000000', '#888888', '#222222'];
const frames: AnimationSprite[] = [
  { id: 'frame-1', className: 'Héroe', name: 'Idle 1', width: 2, height: 1, pixels: [0, 1], colors },
  { id: 'frame-2', className: 'Héroe', name: 'Idle 2', width: 2, height: 1, pixels: [1, 0], colors },
];

describe('Animation GIF export', () => {
  it('writes an animated GIF89a with loop metadata and one image per frame', () => {
    const gif = encodeAnimatedGif(frames, 8);
    expect(new TextDecoder().decode(gif.slice(0, 6))).toBe('GIF89a');
    expect(gif[6] | gif[7] << 8).toBe(2);
    expect(gif[8] | gif[9] << 8).toBe(1);
    expect(new TextDecoder().decode(gif.slice(784, 795))).toBe('NETSCAPE2.0');

    let cursor = 781;
    let images = 0;
    let delays: number[] = [];
    while (cursor < gif.length && gif[cursor] !== 0x3b) {
      if (gif[cursor] === 0x21 && gif[cursor + 1] === 0xff) {
        cursor += 2;
        cursor += 1 + gif[cursor];
        while (gif[cursor] !== 0) cursor += gif[cursor] + 1;
        cursor++;
      } else if (gif[cursor] === 0x21 && gif[cursor + 1] === 0xf9) {
        delays.push(gif[cursor + 4] | gif[cursor + 5] << 8);
        cursor += 8;
      } else if (gif[cursor] === 0x2c) {
        images++;
        cursor += 10;
        cursor++; // LZW minimum code size
        while (gif[cursor] !== 0) cursor += gif[cursor] + 1;
        cursor++;
      } else if (gif[cursor] === 0x21) {
        cursor += 2;
        while (gif[cursor] !== 0) cursor += gif[cursor] + 1;
        cursor++;
      } else throw new Error(`Unexpected GIF block 0x${gif[cursor].toString(16)} at ${cursor}`);
    }
    expect(images).toBe(2);
    expect(delays).toEqual([13, 13]);
    expect(gif.at(-1)).toBe(0x3b);
  });

  it('rejects an empty animation and clamps the GIF playback rate', () => {
    expect(() => encodeAnimatedGif([], 8)).toThrow(/al menos un frame/);
    const gif = encodeAnimatedGif(frames.slice(0, 1), 100);
    expect(gif[804]).toBe(4); // clamped to the UI's maximum of 24 FPS
  });
});
