// The app icon follows the theme: the flag is recoloured to the theme's accent, the rest stays as is.
import { nativeImage, NativeImage } from 'electron';

const TEAL: [number, number, number] = [0x2e, 0xe6, 0xc8]; // the flag's colour in assets/icon.png
// "How much flag is in this pixel": the flag is very green-minus-red, the dark background and white pole aren't.
// Background pixels go up to ~30, the flag is 184; edge pixels in between get a partial recolour.
const LO = 30;
const HI = TEAL[1] - TEAL[0];

export type Rgb = [number, number, number];

/** Recolours the flag in raw 4-byte pixels. `order` is where R, G and B sit in each pixel. */
export function recolorFlag(pixels: Uint8Array, accent: Rgb, order: { r: number; g: number; b: number }): Uint8Array {
  const out = new Uint8Array(pixels);
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i + order.r];
    const g = out[i + order.g];
    const t = Math.min(1, Math.max(0, (g - r - LO) / (HI - LO)));
    if (t === 0) continue;
    for (const [channel, c] of [[order.r, 0], [order.g, 1], [order.b, 2]] as const) {
      out[i + channel] = Math.min(255, Math.max(0, Math.round(out[i + channel] + t * (accent[c] - TEAL[c]))));
    }
  }
  return out;
}

/** Parses "#rrggbb" or "rgb(r, g, b)" (what getComputedStyle returns). */
export function parseColor(value: unknown): Rgb | null {
  if (typeof value !== 'string') return null;
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i.exec(value.trim());
  return rgb ? (rgb.slice(1, 4).map((n) => Math.min(255, Number(n))) as Rgb) : null;
}

export function themedIcon(iconPath: string, accent: Rgb): NativeImage {
  const base = nativeImage.createFromPath(iconPath).resize({ width: 256, height: 256, quality: 'best' });
  const size = base.getSize();
  // Electron's raw bitmaps are BGRA on every platform it runs on (little-endian Skia N32).
  const pixels = recolorFlag(base.toBitmap(), accent, { r: 2, g: 1, b: 0 });
  return nativeImage.createFromBitmap(Buffer.from(pixels), size);
}
