import { expect, test } from 'vitest';
import {
  blurPixels,
  CAMERA_MATCH_PRESETS,
  cameraLookOf,
  DEFAULT_CAMERA_CUSTOM,
  DEFAULT_CAMERA_MATCH,
  NEUTRAL_LOOK,
  normalizeCameraMatch,
  resolveCameraLook,
  withOpticalBlur,
  type CameraMatchSettings,
} from './camera-look';
import type { Pencil } from '../room/vanish';

/** Builds a synthetic room scene with crisp geometric blocks (curtain, wall, dark furniture). */
function makeScene(
  width: number,
  height: number,
  palette: {
    readonly wall: readonly [number, number, number];
    readonly bright: readonly [number, number, number];
    readonly dark: readonly [number, number, number];
  },
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let rgb = palette.wall;
      if (x < width * 0.28 && y > height * 0.2) rgb = palette.bright;
      else if (x > width * 0.65 && y > height * 0.68) rgb = palette.dark;
      else if (Math.abs(x - width * 0.5) < 4) rgb = palette.dark;
      const at = (y * width + x) * 4;
      rgba[at] = rgb[0];
      rgba[at + 1] = rgb[1];
      rgba[at + 2] = rgb[2];
      rgba[at + 3] = 255;
    }
  }
  return rgba;
}

/** Separable Gaussian blur on RGBA bytes to simulate an optical lens PSF. */
function gaussianBlur(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): Uint8ClampedArray {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel: number[] = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel.push(w);
    sum += w;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] = (kernel[i] ?? 0) / sum;

  const temp = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b] = [0, 0, 0];
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.min(width - 1, Math.max(0, x + k));
        const at = (y * width + sx) * 4;
        const w = kernel[k + radius] ?? 0;
        r += (src[at] ?? 0) * w;
        g += (src[at + 1] ?? 0) * w;
        b += (src[at + 2] ?? 0) * w;
      }
      const out = (y * width + x) * 4;
      temp[out] = r;
      temp[out + 1] = g;
      temp[out + 2] = b;
      temp[out + 3] = 255;
    }
  }
  const dst = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b] = [0, 0, 0];
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.min(height - 1, Math.max(0, y + k));
        const at = (sy * width + x) * 4;
        const w = kernel[k + radius] ?? 0;
        r += (temp[at] ?? 0) * w;
        g += (temp[at + 1] ?? 0) * w;
        b += (temp[at + 2] ?? 0) * w;
      }
      const out = (y * width + x) * 4;
      dst[out] = Math.round(r);
      dst[out + 1] = Math.round(g);
      dst[out + 2] = Math.round(b);
      dst[out + 3] = 255;
    }
  }
  return dst;
}

/** Adds deterministic Gaussian luminance noise to simulate a webcam sensor. */
function addNoise(src: Uint8ClampedArray, sigma: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  let state = 1337;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < out.length; i += 4) {
    // Box-Muller Gaussian sample.
    const u1 = Math.max(1e-6, next());
    const u2 = next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * sigma * 255;
    out[i] = Math.min(255, Math.max(0, Math.round((out[i] ?? 0) + z)));
    out[i + 1] = Math.min(255, Math.max(0, Math.round((out[i + 1] ?? 0) + z)));
    out[i + 2] = Math.min(255, Math.max(0, Math.round((out[i + 2] ?? 0) + z)));
  }
  return out;
}

test('a sharp, clean, full-range synthetic room measures near zero blur and grain', () => {
  const sharp = makeScene(160, 120, {
    wall: [130, 130, 130],
    bright: [255, 255, 255],
    dark: [0, 0, 0],
  });
  const look = cameraLookOf(sharp, 160, 120);
  expect(look.blur).toBeLessThan(0.2);
  expect(look.grain).toBeLessThan(0.002);
  expect(look.black[0]).toBeLessThan(0.01);
  expect(look.white[0]).toBeGreaterThan(0.98);
  expect(look.tint[0]).toBeCloseTo(1, 2);
  expect(look.tint[2]).toBeCloseTo(1, 2);
});

test('a soft, noisy, lifted-black, warm tungsten webcam room is measured accurately', () => {
  const base = makeScene(160, 120, {
    wall: [148, 118, 86],
    bright: [228, 220, 206],
    dark: [32, 26, 20],
  });
  const webcam = addNoise(gaussianBlur(base, 160, 120, 1.8), 0.022);
  const look = cameraLookOf(webcam, 160, 120);

  expect(look.blur).toBeGreaterThan(1.1);
  expect(look.blur).toBeLessThan(2.3);
  expect(look.grain).toBeGreaterThan(0.014);
  expect(look.grain).toBeLessThan(0.035);
  expect(look.black[0]).toBeGreaterThan(0.08);
  expect(look.black[0]).toBeLessThan(0.16);
  expect(look.white[0]).toBeLessThan(0.93);
  expect(look.white[0]).toBeGreaterThan(0.8);
  expect(look.tint[0]).toBeGreaterThan(look.tint[2] + 0.08);
});

test('uniform bright test canvases degrade safely without turning shadows white', () => {
  const solid = new Uint8ClampedArray(64 * 48 * 4).fill(255);
  const look = cameraLookOf(solid, 64, 48);
  expect(look.blur).toBe(0);
  expect(look.grain).toBe(0);
  expect(look.black).toEqual([0, 0, 0]);
  expect(look.white).toEqual([1, 1, 1]);
});

test('even an extreme pure red wall keeps tint bounded and safe', () => {
  const red = makeScene(120, 90, {
    wall: [240, 10, 10],
    bright: [255, 30, 30],
    dark: [40, 4, 4],
  });
  const look = cameraLookOf(red, 120, 90);
  expect(look.tint[0]).toBeLessThan(1.2);
  expect(look.tint[1]).toBeGreaterThan(0.8);
});

test('blur scales with output height and withOpticalBlur degrades safely without filter', () => {
  const look = { ...NEUTRAL_LOOK, blur: 1.2, height: 480 };
  expect(blurPixels(look, 480)).toBeCloseTo(1.2, 2);
  expect(blurPixels(look, 720)).toBeCloseTo(1.8, 2);

  let called = 0;
  withOpticalBlur({} as Pencil, 1.5, () => {
    called++;
  });
  expect(called).toBe(1);

  const seen: string[] = [];
  const pencil = { filter: 'none' } as unknown as Pencil;
  withOpticalBlur(pencil, 1.5, () => {
    seen.push(pencil.filter);
  });
  expect(seen).toEqual(['blur(1.50px)']);
  expect(pencil.filter).toBe('none');
});

test('normalizeCameraMatch falls back cleanly on missing or corrupted input', () => {
  expect(normalizeCameraMatch(undefined)).toEqual(DEFAULT_CAMERA_MATCH);
  expect(normalizeCameraMatch('low')).toEqual(DEFAULT_CAMERA_MATCH);
  expect(
    normalizeCameraMatch({
      preset: 'ultra',
      custom: { softness: -20, grain: 140.4, tone: Number.NaN, colour: Number.POSITIVE_INFINITY },
    }),
  ).toEqual({
    preset: 'auto',
    custom: {
      softness: 0,
      grain: 100,
      tone: DEFAULT_CAMERA_CUSTOM.tone,
      colour: DEFAULT_CAMERA_CUSTOM.colour,
    },
  });
});

test('auto preserves measured camera look while low, medium and high order blur, grain and shadow lift', () => {
  const base = makeScene(160, 120, {
    wall: [148, 118, 86],
    bright: [228, 220, 206],
    dark: [32, 26, 20],
  });
  const measured = cameraLookOf(addNoise(gaussianBlur(base, 160, 120, 1.5), 0.018), 160, 120);

  expect(resolveCameraLook(measured, DEFAULT_CAMERA_MATCH)).toEqual(measured);

  const low = resolveCameraLook(measured, { preset: 'low', custom: DEFAULT_CAMERA_CUSTOM });
  const medium = resolveCameraLook(measured, { preset: 'medium', custom: DEFAULT_CAMERA_CUSTOM });
  const high = resolveCameraLook(measured, { preset: 'high', custom: DEFAULT_CAMERA_CUSTOM });

  expect(low.blur).toBeGreaterThan(medium.blur);
  expect(medium.blur).toBeGreaterThan(high.blur);
  expect(low.grain).toBeGreaterThan(medium.grain);
  expect(medium.grain).toBeGreaterThan(high.grain);
  expect(low.black[0]).toBeGreaterThan(medium.black[0]);
  expect(medium.black[0]).toBeGreaterThan(high.black[0]);
  expect(high.black).toEqual([0, 0, 0]);
  expect(high.white).toEqual([1, 1, 1]);
});

test('custom sliders scale softness, grain, tone and colour smoothly within bounds', () => {
  const base = makeScene(160, 120, {
    wall: [152, 122, 88],
    bright: [232, 224, 210],
    dark: [30, 24, 18],
  });
  const measured = cameraLookOf(base, 160, 120);

  const off = resolveCameraLook(measured, {
    preset: 'custom',
    custom: { softness: 0, grain: 0, tone: 0, colour: 0 },
  });
  expect(off.blur).toBe(0);
  expect(off.grain).toBe(0);
  expect(off.black).toEqual([0, 0, 0]);
  expect(off.white).toEqual([1, 1, 1]);
  expect(off.tint).toEqual([1, 1, 1]);
  expect(off.saturation).toBe(1);

  const full = resolveCameraLook(measured, {
    preset: 'custom',
    custom: { softness: 100, grain: 100, tone: 100, colour: 100 },
  });
  expect(full.blur).toBeGreaterThan(1.5);
  expect(full.blur).toBeLessThanOrEqual(2.4);
  expect(full.grain).toBeGreaterThan(0.03);
  expect(full.grain).toBeLessThanOrEqual(0.045);
  expect(full.black[0]).toBeGreaterThan(0.08);
  expect(full.black[0]).toBeLessThanOrEqual(0.16);
  expect(full.white[0]).toBeLessThanOrEqual(0.92);
  expect(full.tint[0]).toBeCloseTo(measured.tint[0], 5);
  expect(full.tint[2]).toBeCloseTo(measured.tint[2], 5);
  expect(full.saturation).toBeCloseTo(measured.saturation, 5);
});

test('no preset or custom slider setting can exceed red-wall flash safety bounds', () => {
  const red = makeScene(120, 90, {
    wall: [240, 10, 10],
    bright: [255, 30, 30],
    dark: [40, 4, 4],
  });
  const measured = cameraLookOf(red, 120, 90);

  const cases: CameraMatchSettings[] = [
    ...CAMERA_MATCH_PRESETS.map((preset) => ({ preset, custom: DEFAULT_CAMERA_CUSTOM })),
    { preset: 'custom', custom: { softness: 0, grain: 0, tone: 0, colour: 0 } },
    { preset: 'custom', custom: { softness: 100, grain: 100, tone: 100, colour: 100 } },
  ];

  for (const settings of cases) {
    const look = resolveCameraLook(measured, settings);
    expect(look.blur).toBeGreaterThanOrEqual(0);
    expect(look.blur).toBeLessThanOrEqual(2.4);
    expect(look.grain).toBeGreaterThanOrEqual(0);
    expect(look.grain).toBeLessThanOrEqual(0.045);
    expect(look.tint[0]).toBeLessThanOrEqual(Math.max(1, measured.tint[0]) + 1e-6);
    expect(look.tint[0]).toBeLessThan(1.2);
    expect(look.tint[1]).toBeGreaterThan(0.8);
    expect(look.saturation).toBeGreaterThanOrEqual(0.74);
    expect(look.saturation).toBeLessThanOrEqual(1);
    for (const c of [0, 1, 2] as const) {
      expect(look.black[c]).toBeGreaterThanOrEqual(0);
      expect(look.black[c]).toBeLessThanOrEqual(0.16);
      expect(look.white[c]).toBeGreaterThanOrEqual(Math.max(0.45, look.black[c] + 0.28) - 1e-6);
      expect(look.white[c]).toBeLessThanOrEqual(1);
    }
  }
});
