import { ERODE_SPAN, LEAVES, releaseTimeFor, type Stand } from './statue';

/** Number of horizontal heightmap bins used to accumulate settled sand along the floor/desk line. */
export const PILE_BINS = 64;

/** Maximum number of GPU grain sprites emitted from a person cutout. */
export const MAX_GRAINS = 36_000;

/** Floats per vertex in the interleaved grain buffer: aOrigin(2), aVel(2), aMeta(4), aTint(4). */
export const GRAIN_STRIDE = 12;

/** Release window (seconds after seal) during which grains detach from the crumbling silhouette. */
export const RELEASE_START = LEAVES.from / 1000;
export const RELEASE_END = (LEAVES.from + ERODE_SPAN) / 1000;

/** How opaque a pixel must be (0..255) to emit sand grains. */
const OPAQUE = 80;

/** Angle-of-repose tangent (~32 deg) used to relax the accumulated sand pile. */
const REPOSE = 0.62;

export interface GrainCloud {
  readonly data: Float32Array;
  readonly count: number;
  readonly pile: Float32Array;
}

/**
 * Deterministic crumble order shared identically with `sand.frag`: top and outer edges release first,
 * modulated by a coherent 4-harmonic wave so the body dissolves in natural clumps rather than horizontal slices.
 * `px = (x - foot.x) / tall`, `py = (foot.y - y) / tall` (0 at floor, 1 at top of head).
 */
export function crumbleOrder(px: number, py: number, broad: number): number {
  const topDown = 1 - clamp(py, 0, 1);
  const outsideIn = 1 - clamp(Math.abs(px) / Math.max(broad, 0.15), 0, 1);
  const w =
    0.38 * Math.sin(px * 14.5 + py * 7.2 + 0.7) +
    0.28 * Math.sin(px * 27.4 - py * 19.3 + 2.1) +
    0.2 * Math.sin(px * 44.0 + py * 36.8 + 4.2) +
    0.14 * Math.sin(px * 68.5 - py * 53.1 + 1.3);
  const wave = 0.5 + 0.5 * w;
  return clamp(0.58 * topDown + 0.2 * outsideIn + 0.22 * wave, 0, 1);
}

/**
 * Samples gravity-driven sand grains directly from the person cutout and computes the relaxed floor pile heightmap.
 * Each grain keeps its source RGB so it visibly turns from the person into dry room-lit sand as it falls.
 */
export function buildGrainCloud(
  rgba: Uint8ClampedArray,
  columns: number,
  stand: Stand,
  wide: number,
  random: () => number,
): GrainCloud {
  const pixels = Math.floor(rgba.length / 4);
  const rows = columns > 0 ? Math.floor(pixels / columns) : 0;
  const emptyPile = new Float32Array(PILE_BINS);
  if (columns <= 0 || rows <= 0 || stand.tall <= 0) {
    return { data: new Float32Array(0), count: 0, pile: emptyPile };
  }

  const opaque: number[] = [];
  for (let i = 0; i < columns * rows; i++) {
    if ((rgba[i * 4 + 3] ?? 0) >= OPAQUE) opaque.push(i);
  }
  if (opaque.length === 0) {
    return { data: new Float32Array(0), count: 0, pile: emptyPile };
  }

  const grainsPerPixel =
    opaque.length <= MAX_GRAINS
      ? Math.max(1, Math.min(12, Math.floor(MAX_GRAINS / opaque.length)))
      : 1;
  const step = opaque.length > MAX_GRAINS ? opaque.length / MAX_GRAINS : 1;
  const total = Math.min(MAX_GRAINS, Math.floor(opaque.length / step) * grainsPerPixel);
  const data = new Float32Array(total * GRAIN_STRIDE);
  const rawBins = new Float32Array(PILE_BINS);
  const cellW = wide / columns;
  const cellH = 1 / rows;
  const floorY = Math.min(1.01, stand.foot.y);

  let written = 0;
  for (let s = 0; written < total; s++) {
    const idx = opaque[Math.min(opaque.length - 1, Math.floor(s * step))] ?? 0;
    const col = idx % columns;
    const row = Math.floor(idx / columns);
    const base = idx * 4;
    const r = (rgba[base] ?? 0) / 255;
    const g = (rgba[base + 1] ?? 0) / 255;
    const b = (rgba[base + 2] ?? 0) / 255;

    for (let k = 0; k < grainsPerPixel && written < total; k++) {
      const x0 = (col + random()) * cellW;
      const y0 = (row + random()) * cellH;
      const px = (x0 - stand.foot.x) / stand.tall;
      const py = (stand.foot.y - y0) / stand.tall;
      const order = crumbleOrder(px, py, stand.broad);
      const release = Math.max(RELEASE_START, releaseTimeFor(order) + (random() - 0.5) * 0.036);

      const isCoarse = random() < 0.18;
      const gravity = isCoarse ? 2.9 + random() * 0.7 : 2.5 + random() * 0.9;
      const normX = clamp(px / Math.max(stand.broad, 0.18), -1, 1);
      const jitterX = (random() + random() - 1) * 0.075;
      const vx0 = normX * (0.015 + 0.035 * random()) + jitterX;
      const vy0 = isCoarse ? 0.05 + 0.12 * random() : 0.04 + 0.1 * random();
      const size = isCoarse ? 1.05 + random() * 0.35 : 0.55 + 0.5 * Math.pow(random(), 0.9);
      const seed = random();

      const offset = written * GRAIN_STRIDE;
      data[offset] = x0;
      data[offset + 1] = y0;
      data[offset + 2] = vx0;
      data[offset + 3] = vy0;
      data[offset + 4] = release;
      data[offset + 5] = gravity;
      data[offset + 6] = size;
      data[offset + 7] = seed;
      data[offset + 8] = r;
      data[offset + 9] = g;
      data[offset + 10] = b;
      data[offset + 11] = 0;

      // Predict approximate landing x for the angle-of-repose heightmap.
      const drop = Math.max(0.01, floorY - y0);
      const tHit = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * gravity * drop)) / gravity;
      const landX = x0 + vx0 * tHit * 0.85;
      const bin = Math.min(PILE_BINS - 1, Math.max(0, Math.floor((landX / wide) * PILE_BINS)));
      rawBins[bin] = (rawBins[bin] ?? 0) + (isCoarse ? 1.25 : 0.95);

      written++;
    }
  }

  const seated = stand.foot.y >= 0.995;
  const pile = relaxPile(rawBins, wide, seated ? 0.085 : 0.14);

  // Distribute settled grain rest offsets across the local mound. For seated close-ups most grains fall off-screen
  // (`restOffset = 0`) so nothing clamps into a flat line along `y = 1.0`.
  for (let i = 0; i < written; i++) {
    const offset = i * GRAIN_STRIDE;
    const x0 = data[offset] ?? 0;
    const y0 = data[offset + 1] ?? 0;
    const vx0 = data[offset + 2] ?? 0;
    const vy0 = data[offset + 3] ?? 0;
    const gravity = data[offset + 5] ?? 2.9;
    const drop = Math.max(0.01, floorY - y0);
    const tHit = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * gravity * drop)) / gravity;
    const landX = x0 + vx0 * tHit * 0.85;
    const bin = Math.min(PILE_BINS - 1, Math.max(0, Math.floor((landX / wide) * PILE_BINS)));
    const localH = pile[bin] ?? 0;
    if (seated) {
      data[offset + 11] = localH > 0.014 && random() >= 0.65 ? localH * (0.2 + 0.78 * random()) : 0;
    } else {
      data[offset + 11] = localH > 0.006 ? localH * (0.15 + 0.82 * random()) : 0;
    }
  }

  return { data, count: written, pile };
}

function relaxPile(raw: Float32Array, wide: number, maxHeight: number): Float32Array {
  const pile = new Float32Array(PILE_BINS);
  let peak = 0;
  for (let i = 0; i < PILE_BINS; i++) peak = Math.max(peak, raw[i] ?? 0);
  if (peak <= 0) return pile;

  const scale = maxHeight / peak;
  for (let i = 0; i < PILE_BINS; i++) pile[i] = (raw[i] ?? 0) * scale;

  const maxStep = REPOSE * (wide / PILE_BINS);
  for (let pass = 0; pass < 20; pass++) {
    for (let i = 0; i < PILE_BINS - 1; i++) {
      const a = pile[i] ?? 0;
      const b = pile[i + 1] ?? 0;
      const diff = a - b;
      if (diff > maxStep) {
        const move = 0.5 * (diff - maxStep);
        pile[i] = a - move;
        pile[i + 1] = b + move;
      } else if (-diff > maxStep) {
        const move = 0.5 * (-diff - maxStep);
        pile[i] = a + move;
        pile[i + 1] = b - move;
      }
    }
  }

  // Light smoothing pass avoids jagged single-bin peaks on sparse cutouts.
  const smooth = new Float32Array(PILE_BINS);
  for (let i = 0; i < PILE_BINS; i++) {
    const left = pile[Math.max(0, i - 1)] ?? 0;
    const mid = pile[i] ?? 0;
    const right = pile[Math.min(PILE_BINS - 1, i + 1)] ?? 0;
    smooth[i] = 0.2 * left + 0.6 * mid + 0.2 * right;
  }
  return smooth;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
