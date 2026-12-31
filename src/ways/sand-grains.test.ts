import { expect, test } from 'vitest';
import { buildGrainCloud, crumbleOrder, GRAIN_STRIDE, MAX_GRAINS, PILE_BINS } from './sand-grains';
import { LEAVES, type Stand } from './statue';

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function personMask(columns: number, rows: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(columns * rows * 4);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const nx = (x + 0.5) / columns;
      const ny = (y + 0.5) / rows;
      const head = Math.hypot((nx - 0.5) * 1.6, ny - 0.25) < 0.14;
      const torso = Math.abs(nx - 0.5) < 0.18 && ny > 0.36 && ny < 0.96;
      if (!head && !torso) continue;
      const at = (y * columns + x) * 4;
      rgba[at] = 180;
      rgba[at + 1] = 140;
      rgba[at + 2] = 110;
      rgba[at + 3] = 255;
    }
  }
  return rgba;
}

const STAND: Stand = { foot: { x: 16 / 9 / 2, y: 0.96 }, tall: 0.85, broad: 0.35 };

test('crumbleOrder releases head and outer edges earlier than lower center', () => {
  const meanAt = (py: number) =>
    Array.from({ length: 20 }, (_, i) => crumbleOrder((i - 10) * 0.03, py, 0.35)).reduce(
      (sum, value) => sum + value,
      0,
    ) / 20;
  const topAvg = meanAt(0.95);
  const bottomAvg = meanAt(0.08);
  const edge = crumbleOrder(0.34, 0.5, 0.35);
  const center = crumbleOrder(0.0, 0.5, 0.35);
  expect(topAvg).toBeLessThan(bottomAvg - 0.35);
  expect(edge).toBeLessThan(center);
});

test('buildGrainCloud bounds count, stays finite, and lands coarse grains before the end', () => {
  const wide = 16 / 9;
  const cloud = buildGrainCloud(personMask(96, 54), 96, STAND, wide, rng(42));
  expect(cloud.count).toBeGreaterThan(1000);
  expect(cloud.count).toBeLessThanOrEqual(MAX_GRAINS);
  expect(cloud.data.length).toBe(cloud.count * GRAIN_STRIDE);
  expect(cloud.pile.length).toBe(PILE_BINS);

  const endSeconds = LEAVES.still / 1000;
  for (let i = 0; i < cloud.count; i++) {
    const at = i * GRAIN_STRIDE;
    for (let k = 0; k < GRAIN_STRIDE; k++) {
      expect(Number.isFinite(cloud.data[at + k] ?? NaN)).toBe(true);
    }
    const y0 = cloud.data[at + 1] ?? 0;
    const vy0 = cloud.data[at + 3] ?? 0;
    const release = cloud.data[at + 4] ?? 0;
    const gravity = cloud.data[at + 5] ?? 4;
    const size = cloud.data[at + 6] ?? 1;
    if (size <= 1.4) {
      const drop = Math.max(0.01, STAND.foot.y - y0);
      const tHit = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * gravity * drop)) / gravity;
      expect(release + tHit).toBeLessThan(endSeconds);
    }
  }
});

test('pile obeys angle-of-repose slope, peaks near foot.x, and stays zero far away', () => {
  const wide = 16 / 9;
  const cloud = buildGrainCloud(personMask(96, 54), 96, STAND, wide, rng(7));
  const maxStep = 0.62 * (wide / PILE_BINS) + 1e-4;
  let peakBin = 0;
  let peakH = 0;
  for (let i = 0; i < PILE_BINS; i++) {
    const h = cloud.pile[i] ?? 0;
    if (h > peakH) {
      peakH = h;
      peakBin = i;
    }
    if (i < PILE_BINS - 1) {
      expect(Math.abs(h - (cloud.pile[i + 1] ?? 0))).toBeLessThanOrEqual(maxStep);
    }
  }
  expect(peakH).toBeGreaterThan(0.02);
  expect(Math.abs(peakBin - PILE_BINS / 2)).toBeLessThan(10);
  const centerBin = Math.floor(PILE_BINS / 2);
  expect(cloud.pile[centerBin] ?? 0).toBeGreaterThanOrEqual(peakH * 0.6);
  expect(cloud.pile[0]).toBe(0);
  expect(cloud.pile[PILE_BINS - 1]).toBe(0);
});

test('seated cutouts send most grains off-screen and keep resting grains inside the mound', () => {
  const seated: Stand = { foot: { x: 16 / 9 / 2, y: 1 }, tall: 0.9, broad: 0.35 };
  const cloud = buildGrainCloud(personMask(96, 54), 96, seated, 16 / 9, rng(99));
  let fallingOff = 0;
  let restingInMound = 0;
  for (let i = 0; i < cloud.count; i++) {
    const restOffset = cloud.data[i * GRAIN_STRIDE + 11] ?? 0;
    if (restOffset === 0) {
      fallingOff++;
    } else {
      expect(restOffset).toBeGreaterThan(0.003);
      restingInMound++;
    }
  }
  expect(fallingOff).toBeGreaterThan(restingInMound);
  expect(restingInMound).toBeGreaterThan(0);
});
