import type { Pencil } from '../room/vanish';

/** Measured optical and tonal look of the camera from the empty room photo. */
export interface CameraLook {
  /** Optical softness in pixels at `height` (0 is razor sharp, higher is softer). */
  readonly blur: number;
  /** Native pixel height at which `blur` was measured, so it scales to any output canvas. */
  readonly height: number;
  /** Sensor noise standard deviation in 0..1 luminance. */
  readonly grain: number;
  /** Lifted shadow floor (RGB 0..1) seen in the darkest parts of the room. */
  readonly black: readonly [number, number, number];
  /** Highlight ceiling (RGB 0..1) seen in the brightest parts of the room. */
  readonly white: readonly [number, number, number];
  /** Bounded ambient colour cast around neutral [1, 1, 1]. */
  readonly tint: readonly [number, number, number];
  /** Colour richness multiplier (0.74..1.0) matching the room's natural saturation. */
  readonly saturation: number;
}

/** Available camera-matching quality presets. `auto` measures from the empty room photo. */
export const CAMERA_MATCH_PRESETS = ['auto', 'low', 'medium', 'high', 'custom'] as const;
export type CameraMatchPreset = (typeof CAMERA_MATCH_PRESETS)[number];

/** Fine camera-matching controls, each in 0..100 for sliders and clean storage. */
export interface CameraMatchCustom {
  /** Optical lens softness / blur (0 = razor sharp, 100 = soft webcam). */
  readonly softness: number;
  /** Sensor grain / noise (0 = clean, 100 = heavy low-light webcam grain). */
  readonly grain: number;
  /** Shadow lift and highlight range match (0 = full contrast, 100 = strong tone match). */
  readonly tone: number;
  /** Ambient room colour tint and saturation match (0 = neutral, 100 = full colour match). */
  readonly colour: number;
}

/** User-chosen camera-matching configuration. */
export interface CameraMatchSettings {
  readonly preset: CameraMatchPreset;
  readonly custom: CameraMatchCustom;
}

/** Reference height (px) at which manual softness is expressed before scaling to any output canvas. */
const MANUAL_HEIGHT = 720;

/** Default custom slider positions (a typical laptop webcam balance). */
export const DEFAULT_CAMERA_CUSTOM: CameraMatchCustom = {
  softness: 40,
  grain: 32,
  tone: 45,
  colour: 75,
};

/** Default configuration: automatic measurement from the empty room photo. */
export const DEFAULT_CAMERA_MATCH: CameraMatchSettings = {
  preset: 'auto',
  custom: DEFAULT_CAMERA_CUSTOM,
};

/** Built-in manual presets mapped to the same bounded 0..100 controls as Custom. */
export const PRESET_CAMERA_CUSTOM: Readonly<
  Record<Exclude<CameraMatchPreset, 'auto' | 'custom'>, CameraMatchCustom>
> = {
  low: { softness: 72, grain: 68, tone: 85, colour: 90 },
  medium: { softness: 40, grain: 32, tone: 45, colour: 75 },
  high: { softness: 8, grain: 6, tone: 0, colour: 40 },
};

/** Fail-safe parser for persisted or untrusted camera-match settings. */
export function normalizeCameraMatch(raw: unknown): CameraMatchSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_CAMERA_MATCH;
  const record = raw as Record<string, unknown>;
  const preset =
    CAMERA_MATCH_PRESETS.find((name) => name === record['preset']) ?? DEFAULT_CAMERA_MATCH.preset;
  const rawCustom =
    record['custom'] && typeof record['custom'] === 'object'
      ? (record['custom'] as Record<string, unknown>)
      : {};
  const slider = (key: keyof CameraMatchCustom): number => {
    const value = rawCustom[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_CAMERA_CUSTOM[key];
    return Math.round(clamp(value, 0, 100));
  };
  return {
    preset,
    custom: {
      softness: slider('softness'),
      grain: slider('grain'),
      tone: slider('tone'),
      colour: slider('colour'),
    },
  };
}

/**
 * Resolves the effective camera look from the room's measured look and the user's chosen settings.
 * Every output channel stays strictly within the same optical and photosensitive safety bounds as `cameraLookOf`.
 */
export function resolveCameraLook(
  measured: CameraLook,
  settings: CameraMatchSettings = DEFAULT_CAMERA_MATCH,
): CameraLook {
  const safe = normalizeCameraMatch(settings);
  if (safe.preset === 'auto') return clampLook(measured);
  const controls = safe.preset === 'custom' ? safe.custom : PRESET_CAMERA_CUSTOM[safe.preset];
  return applyControls(measured, controls);
}

/** A clean, sharp, full-range camera: used as the fail-safe fallback when the room cannot be read. */
export const NEUTRAL_LOOK: CameraLook = {
  blur: 0,
  height: 720,
  grain: 0,
  black: [0, 0, 0],
  white: [1, 1, 1],
  tint: [1, 1, 1],
  saturation: 1,
};

/** Largest 1:1 tile read to measure native lens blur and sensor noise quickly across the frame. */
const NATIVE_MAX = { width: 480, height: 360 };

/** Small full-frame size used to read global tones when the room is larger than `NATIVE_MAX`. */
const TONE_COLUMNS = 96;

/** Measures the camera's blur, grain, shadow floor, highlight ceiling, tint and saturation from RGBA pixels. */
export function cameraLookOf(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  nativeHeight = height,
): CameraLook {
  const safeHeight = Math.max(1, nativeHeight);
  if (width < 8 || height < 8 || rgba.length < width * height * 4) {
    return { ...NEUTRAL_LOOK, height: safeHeight };
  }
  const tones = measureTones(rgba, width * height);
  const grain = measureGrain(rgba, width, height);
  const blur = measureBlur(rgba, width, height, grain);
  return { ...tones, blur, grain, height: safeHeight };
}

/**
 * Reads the camera profile from the empty room photo. Native 1:1 pixels are sampled so optical blur and sensor
 * noise are not erased by downsampling; when the photo is larger than `NATIVE_MAX`, three 1:1 horizontal regions
 * (left, center, right) are sampled so edges away from the center (windows, doors, corners) are measured too,
 * while global tones are read from the full frame.
 */
export function readCameraLook(
  canvas: OffscreenCanvas,
  room: ImageBitmap,
  settings: CameraMatchSettings = DEFAULT_CAMERA_MATCH,
): CameraLook {
  return resolveCameraLook(measureCameraLook(canvas, room), settings);
}

function measureCameraLook(canvas: OffscreenCanvas, room: ImageBitmap): CameraLook {
  try {
    const { width, height } = room;
    if (width < 8 || height < 8) return { ...NEUTRAL_LOOK, height: Math.max(1, height) };
    const pencil = canvas.getContext('2d', { willReadFrequently: true });
    if (!pencil) return { ...NEUTRAL_LOOK, height };

    if (width <= NATIVE_MAX.width && height <= NATIVE_MAX.height) {
      canvas.width = width;
      canvas.height = height;
      pencil.drawImage(room, 0, 0, width, height);
      return cameraLookOf(pencil.getImageData(0, 0, width, height).data, width, height, height);
    }

    // Sample three 1:1 native patches spanning left, center and right (avoiding outer 12% edges where UI overlays may sit).
    const tileW = Math.min(280, Math.floor(width * 0.28));
    const tileH = Math.min(280, Math.floor(height * 0.36));
    const tileY = Math.floor((height - tileH) / 2);
    const xs = [
      Math.floor(width * 0.14),
      Math.floor((width - tileW) / 2),
      Math.max(0, Math.floor(width * 0.86) - tileW),
    ];
    canvas.width = tileW;
    canvas.height = tileH;
    const blurs: number[] = [];
    let maxGrain = 0;
    for (const tileX of xs) {
      pencil.drawImage(room, tileX, tileY, tileW, tileH, 0, 0, tileW, tileH);
      const data = pencil.getImageData(0, 0, tileW, tileH).data;
      const g = measureGrain(data, tileW, tileH);
      maxGrain = Math.max(maxGrain, g);
      const b = measureBlur(data, tileW, tileH, g);
      if (b > 0) blurs.push(b);
    }
    const blur = blurs.length > 0 ? Math.min(...blurs) : 0;

    // Read full-frame tones so shadows and highlights across the whole room count.
    const toneW = Math.min(width, TONE_COLUMNS);
    const toneH = Math.max(8, Math.round((toneW * height) / width));
    canvas.width = toneW;
    canvas.height = toneH;
    pencil.drawImage(room, 0, 0, toneW, toneH);
    const full = pencil.getImageData(0, 0, toneW, toneH).data;
    return { ...measureTones(full, toneW * toneH), blur, grain: maxGrain, height };
  } catch {
    return NEUTRAL_LOOK;
  }
}

/** Scales measured optical blur to the height of the canvas being painted. */
export function blurPixels(look: CameraLook, targetHeight: number, factor = 1): number {
  if (look.blur <= 0 || factor <= 0) return 0;
  const scaled = look.blur * (targetHeight / Math.max(1, look.height)) * factor;
  return clamp(scaled, 0, 3.0);
}

/** Draws with 2D canvas Gaussian blur when supported, degrading cleanly on minimal contexts. */
export function withOpticalBlur(pencil: Pencil, px: number, draw: () => void): void {
  if (px < 0.2 || !('filter' in pencil)) {
    draw();
    return;
  }
  const previous = pencil.filter;
  try {
    pencil.filter = `blur(${px.toFixed(2)}px)`;
    draw();
  } finally {
    pencil.filter = previous;
  }
}

/**
 * Adds subtle spatial sensor grain to non-transparent pixels of an offscreen canvas at 1:1 display scale, so a
 * cached foreground prop matches the static grain of the empty room photo behind it.
 */
export function applyCanvasGrain(canvas: OffscreenCanvas, grain: number, seed: number): void {
  if (grain < 0.0025 || canvas.width < 2 || canvas.height < 2) return;
  try {
    const pencil = canvas.getContext('2d', { willReadFrequently: true });
    if (!pencil) return;
    const image = pencil.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    // Scale slightly above 1x sigma because a uniform/triangular impulse has lower variance than Gaussian noise.
    const amplitude = Math.min(22, grain * 255 * 1.35);
    let state = (Math.floor(seed) ^ 0x9e3779b9) >>> 0 || 1;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] ?? 0;
      if (alpha < 4) continue;
      // Sum of two uniforms gives a triangular distribution closer to real sensor noise than flat uniform noise.
      state = xorshift(state);
      const u1 = (state & 0xffff) / 65535;
      const u2 = ((state >>> 16) & 0xffff) / 65535;
      const luma = (u1 + u2 - 1) * amplitude;
      // Slight independent chroma jitter mimics webcam Bayer/YCbCr sensor noise without rainbow speckles.
      state = xorshift(state);
      const cr = ((state & 0xff) / 255 - 0.5) * amplitude * 0.28;
      const cb = (((state >>> 8) & 0xff) / 255 - 0.5) * amplitude * 0.28;
      const weight = alpha / 255;
      data[i] = clamp(Math.round((data[i] ?? 0) + (luma + cr) * weight), 0, 255);
      data[i + 1] = clamp(
        Math.round((data[i + 1] ?? 0) + (luma - 0.25 * (cr + cb)) * weight),
        0,
        255,
      );
      data[i + 2] = clamp(Math.round((data[i + 2] ?? 0) + (luma + cb) * weight), 0, 255);
    }
    pencil.putImageData(image, 0, 0);
  } catch {
    // Headless or mocked canvases may not support putImageData; leave the image clean.
  }
}

/** Shared camera-profile uniforms passed to shaders that grade synthetic pixels to match the room. */
export function cameraUniforms(
  look: CameraLook,
  targetHeight: number,
): Readonly<Record<string, number | readonly number[]>> {
  return {
    camBlack: look.black,
    camWhite: look.white,
    camTint: look.tint,
    camSat: look.saturation,
    camGrain: look.grain,
    camSoft: blurPixels(look, targetHeight),
  };
}

interface Tones {
  readonly black: readonly [number, number, number];
  readonly white: readonly [number, number, number];
  readonly tint: readonly [number, number, number];
  readonly saturation: number;
}

function measureTones(rgba: Uint8ClampedArray, pixels: number): Tones {
  const counts = new Uint32Array(256);
  const sumR = new Float64Array(256);
  const sumG = new Float64Array(256);
  const sumB = new Float64Array(256);
  let allR = 0;
  let allG = 0;
  let allB = 0;
  let satSum = 0;
  let satCount = 0;

  for (let i = 0; i < pixels; i++) {
    const at = i * 4;
    const r = (rgba[at] ?? 0) / 255;
    const g = (rgba[at + 1] ?? 0) / 255;
    const b = (rgba[at + 2] ?? 0) / 255;
    const y = luminance(r, g, b);
    const bin = Math.min(255, Math.max(0, Math.round(y * 255)));
    counts[bin] = (counts[bin] ?? 0) + 1;
    sumR[bin] = (sumR[bin] ?? 0) + r;
    sumG[bin] = (sumG[bin] ?? 0) + g;
    sumB[bin] = (sumB[bin] ?? 0) + b;
    allR += r;
    allG += g;
    allB += b;
    if (y > 0.12 && y < 0.88) {
      const high = Math.max(r, g, b);
      const low = Math.min(r, g, b);
      satSum += (high - low) / Math.max(high, 0.05);
      satCount++;
    }
  }

  const low = bandAverage(counts, sumR, sumG, sumB, 0, 1, Math.max(1, pixels * 0.035));
  const high = bandAverage(counts, sumR, sumG, sumB, 255, -1, Math.max(1, pixels * 0.03));
  const bright = bandAverage(counts, sumR, sumG, sumB, 255, -1, Math.max(1, pixels * 0.18));

  const lowY = luminance(...low);
  const highY = luminance(...high);
  const span = highY - lowY;

  // Only treat the darkest pixels as a lifted black floor when the frame actually contains dark shadows.
  const blackTrust = clamp((0.34 - lowY) / 0.14, 0, 1) * clamp((span - 0.06) / 0.1, 0, 1);
  const black: readonly [number, number, number] = [
    clamp(low[0], 0, 0.16) * blackTrust,
    clamp(low[1], 0, 0.16) * blackTrust,
    clamp(low[2], 0, 0.16) * blackTrust,
  ];

  // Uniform bright scenes (or test fills) keep a full white ceiling; real dark rooms lower it naturally.
  const whiteTrust = clamp((span - 0.05) / 0.1, 0, 1);
  const white: readonly [number, number, number] = [
    clamp(mix(1, high[0], whiteTrust), Math.max(0.45, black[0] + 0.28), 1),
    clamp(mix(1, high[1], whiteTrust), Math.max(0.45, black[1] + 0.28), 1),
    clamp(mix(1, high[2], whiteTrust), Math.max(0.45, black[2] + 0.28), 1),
  ];

  const meanRGB: readonly [number, number, number] = [allR / pixels, allG / pixels, allB / pixels];
  const tint = illuminantTint(meanRGB, bright);
  const meanSat = satCount > 0 ? satSum / satCount : 0.35;
  const saturation = clamp(0.74 + meanSat * 0.65, 0.74, 1);
  return { black, white, tint, saturation };
}

/** Average RGB of the first `target` pixels walking the luminance histogram from one end. */
function bandAverage(
  counts: Uint32Array,
  sumR: Float64Array,
  sumG: Float64Array,
  sumB: Float64Array,
  start: number,
  step: 1 | -1,
  target: number,
): readonly [number, number, number] {
  let seen = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let bin = start; bin >= 0 && bin < 256 && seen < target; bin += step) {
    const count = counts[bin] ?? 0;
    if (count === 0) continue;
    const take = Math.min(count, target - seen);
    const share = take / count;
    r += (sumR[bin] ?? 0) * share;
    g += (sumG[bin] ?? 0) * share;
    b += (sumB[bin] ?? 0) * share;
    seen += take;
  }
  return seen > 0 ? [r / seen, g / seen, b / seen] : [0, 0, 0];
}

/**
 * Estimates a plausible indoor light cast from both the whole room and its bright surfaces. Bounded so even a
 * saturated red wall cannot push foreground effects into a photosensitive red flash.
 */
function illuminantTint(
  mean: readonly [number, number, number],
  bright: readonly [number, number, number],
): readonly [number, number, number] {
  const meanY = luminance(...mean);
  const brightY = luminance(...bright);
  if (meanY < 0.03 && brightY < 0.03) return [1, 1, 1];
  // Bounced indoor light on a foreground object comes primarily from the surrounding walls/room rather than a single white window.
  const ratio = (c: 0 | 1 | 2) => {
    const m = meanY > 0.03 ? mean[c] / meanY : 1;
    const b = brightY > 0.03 ? bright[c] / brightY : 1;
    return 0.78 * m + 0.22 * b;
  };
  const [rr, rg, rb] = [ratio(0), ratio(1), ratio(2)];
  // Dampen red boost in extreme monochromatic red rooms to preserve W3C red-flash safety.
  const redShare = mean[0] / Math.max(0.01, mean[0] + mean[1] + mean[2]);
  const redCap = redShare > 0.55 ? 0.06 : 0.16;
  const raw: [number, number, number] = [
    1 + clamp(0.62 * (rr - 1), -0.16, redCap),
    1 + clamp(0.58 * (rg - 1), -0.14, 0.12),
    1 + clamp(0.62 * (rb - 1), -0.22, 0.14),
  ];
  const lum = luminance(...raw);
  return lum > 0 ? [raw[0] / lum, raw[1] / lum, raw[2] / lum] : [1, 1, 1];
}

/**
 * Immerkaer's 3x3 Laplacian noise estimator on smooth regions across strides 1, 2 and 4, catching both native
 * pixel sensor noise and coarser upscaled/compressed webcam grain while returning 0 on clean synthetic images.
 */
function measureGrain(rgba: Uint8ClampedArray, width: number, height: number): number {
  const y = luminanceMap(rgba, width, height);
  const step = width * height > 80_000 ? 2 : 1;
  const grads: number[] = [];
  const lap1: number[] = [];
  const lap2: number[] = [];
  const lap4: number[] = [];

  for (let row = 4; row < height - 4; row += step) {
    const base = row * width;
    for (let col = 4; col < width - 4; col += step) {
      const i = base + col;
      const c = y[i] ?? 0;
      const gx = Math.abs((y[i + 2] ?? c) - (y[i - 2] ?? c));
      const gy = Math.abs((y[i + width * 2] ?? c) - (y[i - width * 2] ?? c));
      grads.push(gx + gy);

      const lapAt = (d: number) => {
        const wd = width * d;
        return Math.abs(
          4 * c -
            2 * ((y[i - d] ?? c) + (y[i + d] ?? c) + (y[i - wd] ?? c) + (y[i + wd] ?? c)) +
            ((y[i - wd - d] ?? c) +
              (y[i - wd + d] ?? c) +
              (y[i + wd - d] ?? c) +
              (y[i + wd + d] ?? c)),
        );
      };
      lap1.push(lapAt(1));
      lap2.push(lapAt(2));
      lap4.push(lapAt(4));
    }
  }
  if (grads.length < 16) return 0;

  // Exclude the sharpest 45% of pixels so edges and texture do not inflate the noise estimate.
  const sortedGrads = [...grads].sort((a, b) => a - b);
  const cutoff = sortedGrads[Math.floor(sortedGrads.length * 0.55)] ?? 1;
  const smooth1: number[] = [];
  const smooth2: number[] = [];
  const smooth4: number[] = [];
  for (let i = 0; i < grads.length; i++) {
    if ((grads[i] ?? 1) <= cutoff) {
      smooth1.push(lap1[i] ?? 0);
      smooth2.push(lap2[i] ?? 0);
      smooth4.push(lap4[i] ?? 0);
    }
  }
  if (smooth1.length < 8) return 0;
  smooth1.sort((a, b) => a - b);
  smooth2.sort((a, b) => a - b);
  smooth4.sort((a, b) => a - b);
  const mid = Math.floor(smooth1.length * 0.5);
  // For Gaussian noise of std-dev sigma, median(|Immerkaer Laplacian|) = 6 * 0.6745 * sigma = 4.047 * sigma.
  // Strides 2 and 4 detect upscaled/compressed webcam noise where single-pixel differences are smoothed away.
  const sigma1 = (smooth1[mid] ?? 0) / 4.047;
  const sigma2 = (smooth2[mid] ?? 0) / 4.047;
  const sigma4 = (smooth4[mid] ?? 0) / 4.047;
  return clamp(Math.max(sigma1, sigma2 * 0.95, sigma4 * 0.85), 0, 0.045);
}

/**
 * Blind edge-spread blur estimator: for a Gaussian-blurred step edge of contrast `delta`, the peak slope is
 * `delta / (sigma * sqrt(2*pi))`. Taking the sharpest quartile of real edges isolates lens/codec blur from
 * naturally soft shadows.
 */
function measureBlur(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  grain: number,
): number {
  const y = luminanceMap(rgba, width, height);
  const widths: number[] = [];
  const minDelta = Math.max(0.1, grain * 6.5);
  const rowStep = height > 120 ? 2 : 1;
  const colStep = width > 120 ? 2 : 1;

  // Horizontal scan (vertical edges) with 3-tap vertical pre-smoothing to suppress pixel noise.
  const lineX = new Float32Array(width);
  for (let row = 1; row < height - 1; row += rowStep) {
    const base = row * width;
    for (let col = 0; col < width; col++) {
      lineX[col] =
        0.25 * (y[base - width + col] ?? 0) +
        0.5 * (y[base + col] ?? 0) +
        0.25 * (y[base + width + col] ?? 0);
    }
    collectEdgeWidths(lineX, width, minDelta, widths);
  }

  // Vertical scan (horizontal edges) with 3-tap horizontal pre-smoothing.
  const lineY = new Float32Array(height);
  for (let col = 1; col < width - 1; col += colStep) {
    for (let row = 0; row < height; row++) {
      const i = row * width + col;
      lineY[row] = 0.25 * (y[i - 1] ?? 0) + 0.5 * (y[i] ?? 0) + 0.25 * (y[i + 1] ?? 0);
    }
    collectEdgeWidths(lineY, height, minDelta, widths);
  }

  if (widths.length < 6) return 0;
  widths.sort((a, b) => a - b);
  // 35th percentile tracks the camera's true sharpest edges while staying immune to isolated hot pixels or artifacts.
  const sharpBand = widths[Math.floor(widths.length * 0.35)] ?? 0;
  return clamp(sharpBand, 0, 2.4);
}

function collectEdgeWidths(
  line: Float32Array,
  length: number,
  minDelta: number,
  out: number[],
): void {
  const RADIUS = Math.min(6, Math.floor((length - 3) / 2));
  if (RADIUS < 3) return;
  for (let i = RADIUS; i < length - RADIUS - 1; i++) {
    const step = (line[i + 1] ?? 0) - (line[i] ?? 0);
    const slope = Math.abs(step);
    if (slope < 0.015) continue;
    const prev = Math.abs((line[i] ?? 0) - (line[i - 1] ?? 0));
    const next = Math.abs((line[i + 2] ?? 0) - (line[i + 1] ?? 0));
    if (slope < prev || slope <= next) continue;
    // Reject 1px impulse spikes that reverse sign immediately across the peak.
    const across = (line[i + 2] ?? 0) - (line[i - 1] ?? 0);
    if (step * across <= 0) continue;

    let low = Infinity;
    let high = -Infinity;
    for (let j = i - RADIUS; j <= i + RADIUS + 1; j++) {
      const v = line[j] ?? 0;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    const delta = high - low;
    if (delta < minDelta) continue;
    // Remove the discrete 1px step floor (1 / sqrt(2*pi) ~= 0.399) in quadrature.
    const raw = delta / (slope * 2.506628);
    out.push(clamp(Math.sqrt(Math.max(0, raw * raw - 0.165)), 0, 3.0));
  }
}

function luminanceMap(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) {
    const at = i * 4;
    out[i] = luminance((rgba[at] ?? 0) / 255, (rgba[at + 1] ?? 0) / 255, (rgba[at + 2] ?? 0) / 255);
  }
  return out;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function clampLook(look: CameraLook): CameraLook {
  const black: readonly [number, number, number] = [
    clamp(look.black[0], 0, 0.16),
    clamp(look.black[1], 0, 0.16),
    clamp(look.black[2], 0, 0.16),
  ];
  const white: readonly [number, number, number] = [
    clamp(look.white[0], Math.max(0.45, black[0] + 0.28), 1),
    clamp(look.white[1], Math.max(0.45, black[1] + 0.28), 1),
    clamp(look.white[2], Math.max(0.45, black[2] + 0.28), 1),
  ];
  const tint: readonly [number, number, number] = [
    clamp(look.tint[0], 0.8, 1.18),
    clamp(look.tint[1], 0.8, 1.15),
    clamp(look.tint[2], 0.75, 1.18),
  ];
  return {
    blur: clamp(look.blur, 0, 2.4),
    height: Math.max(1, look.height),
    grain: clamp(look.grain, 0, 0.045),
    black,
    white,
    tint,
    saturation: clamp(look.saturation, 0.74, 1),
  };
}

function applyControls(measured: CameraLook, controls: CameraMatchCustom): CameraLook {
  const base = clampLook(measured);
  const softness = clamp(controls.softness, 0, 100) / 100;
  const grainPart = clamp(controls.grain, 0, 100) / 100;
  const tone = clamp(controls.tone, 0, 100) / 100;
  const colour = clamp(controls.colour, 0, 100) / 100;

  const blur = clamp(softness * 2.2, 0, 2.4);
  const grain = clamp(grainPart * 0.04, 0, 0.045);

  // Blend from crisp full range [0, 1] toward the room's tonal compression (with a realistic webcam target
  // so the tone control stays responsive even on clean synthetic or brightly lit frames).
  const targetBlack: readonly [number, number, number] = [
    clamp(Math.max(base.black[0], 0.11), 0, 0.16),
    clamp(Math.max(base.black[1], 0.11), 0, 0.16),
    clamp(Math.max(base.black[2], 0.11), 0, 0.16),
  ];
  const black: readonly [number, number, number] = [
    clamp(targetBlack[0] * tone, 0, 0.16),
    clamp(targetBlack[1] * tone, 0, 0.16),
    clamp(targetBlack[2] * tone, 0, 0.16),
  ];
  const targetWhite: readonly [number, number, number] = [
    clamp(Math.min(base.white[0], 0.9), Math.max(0.45, targetBlack[0] + 0.28), 1),
    clamp(Math.min(base.white[1], 0.9), Math.max(0.45, targetBlack[1] + 0.28), 1),
    clamp(Math.min(base.white[2], 0.9), Math.max(0.45, targetBlack[2] + 0.28), 1),
  ];
  const white: readonly [number, number, number] = [
    clamp(mix(1, targetWhite[0], tone), Math.max(0.45, black[0] + 0.28), 1),
    clamp(mix(1, targetWhite[1], tone), Math.max(0.45, black[1] + 0.28), 1),
    clamp(mix(1, targetWhite[2], tone), Math.max(0.45, black[2] + 0.28), 1),
  ];

  // Interpolating between neutral [1, 1, 1] and `base.tint` stays inside their convex hull, so no slider value
  // can exceed the red-wall flash safety cap already enforced by `illuminantTint`.
  const tint: readonly [number, number, number] = [
    mix(1, base.tint[0], colour),
    mix(1, base.tint[1], colour),
    mix(1, base.tint[2], colour),
  ];
  const saturation = clamp(mix(1, base.saturation, colour), 0.74, 1);

  return { blur, height: MANUAL_HEIGHT, grain, black, white, tint, saturation };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function mix(a: number, b: number, part: number): number {
  return a + (b - a) * part;
}

function xorshift(state: number): number {
  let x = state >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}
