/** The light that falls on something that is put in the room. */
export interface Light {
  /** What a white thing looks like in this room, from 0 to 1 for each colour. */
  readonly colour: readonly [number, number, number];
  /** From where it comes: -1 is all from the left, and 1 all from the right. */
  readonly side: number;
}

/** Reads it from a small picture of the empty room. `x` is where the thing goes, from 0 to 1. */
export function lightOf(rgba: Uint8ClampedArray, columns: number, x: number): Light {
  const sum = [0, 0, 0];
  const halves = { left: { sum: 0, count: 0 }, right: { sum: 0, count: 0 } };
  const pixels = rgba.length / 4;
  for (let i = 0; i < pixels; i++) {
    const [r = 0, g = 0, b = 0] = rgba.subarray(i * 4, i * 4 + 3);
    sum[0] = (sum[0] ?? 0) + r;
    sum[1] = (sum[1] ?? 0) + g;
    sum[2] = (sum[2] ?? 0) + b;
    const half = ((i % columns) + 0.5) / columns < x ? halves.left : halves.right;
    half.sum += brightness(r, g, b);
    half.count++;
  }
  const [r = 0, g = 0, b = 0] = sum.map((all) => all / pixels / 255);
  const whole = brightness(r, g, b);
  // A white thing is much brighter than what is around it, but in a dark room it does not shine.
  const level = Math.min(1, 0.45 + 1.1 * whole);
  // Never more than this, also in a room of one colour: sand in a red light is so red that each grain would flash.
  const tint = (part: number) =>
    Math.min(1, level * (whole > 0 ? 1 + 0.16 * Math.min(0.7, part / whole - 1) : 1));
  const mean = ({ sum: all, count }: { sum: number; count: number }) => (count ? all / count : 0);
  const [left, right] = [mean(halves.left), mean(halves.right)];
  const side = left + right > 0 ? (3 * (right - left)) / (right + left) : 0;
  return { colour: [tint(r), tint(g), tint(b)], side: Math.min(1, Math.max(-1, side)) };
}

function brightness(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Multi-zone ambient light sampled from the empty room for directional shading and cast shadows. */
export interface RoomEnv {
  readonly top: readonly [number, number, number];
  readonly bottom: readonly [number, number, number];
  readonly left: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  /** Unit vector pointing toward the room's brightest side (+x right, +y up, +z toward camera). */
  readonly keyDir: readonly [number, number, number];
  /** Directional lighting contrast in 0..1 (higher when one side or ceiling dominates). */
  readonly contrast: number;
}

/** Safe neutral fallback when the empty room cannot be sampled. */
export const NEUTRAL_ENV: RoomEnv = {
  top: [1, 1, 1],
  bottom: [1, 1, 1],
  left: [1, 1, 1],
  right: [1, 1, 1],
  keyDir: [0, 0.55, 0.83516],
  contrast: 0.35,
};

/**
 * Estimates top, bottom, left and right bounce light plus a primary light direction from the empty room.
 * Red boost is capped in monochromatic red rooms so foreground sand/dust never flashes red under W3C rules.
 */
export function envLightOf(rgba: Uint8ClampedArray, columns: number, x: number): RoomEnv {
  const pixels = rgba.length / 4;
  if (columns <= 0 || pixels <= 0) return NEUTRAL_ENV;
  const rows = Math.max(1, Math.floor(pixels / columns));

  const add = (acc: [number, number, number, number], r: number, g: number, b: number): void => {
    acc[0] += r;
    acc[1] += g;
    acc[2] += b;
    acc[3] += 1;
  };
  const whole: [number, number, number, number] = [0, 0, 0, 0];
  const topAcc: [number, number, number, number] = [0, 0, 0, 0];
  const bottomAcc: [number, number, number, number] = [0, 0, 0, 0];
  const leftAcc: [number, number, number, number] = [0, 0, 0, 0];
  const rightAcc: [number, number, number, number] = [0, 0, 0, 0];

  for (let i = 0; i < pixels; i++) {
    const r = (rgba[i * 4] ?? 0) / 255;
    const g = (rgba[i * 4 + 1] ?? 0) / 255;
    const b = (rgba[i * 4 + 2] ?? 0) / 255;
    const col = i % columns;
    const row = Math.floor(i / columns);
    add(whole, r, g, b);
    if (row < rows * 0.42) add(topAcc, r, g, b);
    if (row >= rows * 0.62) add(bottomAcc, r, g, b);
    if ((col + 0.5) / columns < x) add(leftAcc, r, g, b);
    else add(rightAcc, r, g, b);
  }

  const mean = (
    acc: [number, number, number, number],
    fallback: readonly [number, number, number],
  ): readonly [number, number, number] =>
    acc[3] > 0 ? [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]] : fallback;

  const wholeMean = mean(whole, [0.5, 0.5, 0.5]);
  const wholeY = brightness(...wholeMean);
  const redShare = wholeMean[0] / Math.max(0.01, wholeMean[0] + wholeMean[1] + wholeMean[2]);
  // In strongly monochromatic red rooms, keep red tint restrained so sand stays below the W3C red-flash threshold.
  const redCap = redShare > 0.55 ? 0.14 : 0.45;

  const grade = (rgb: readonly [number, number, number]): readonly [number, number, number] => {
    const y = brightness(...rgb);
    const level = Math.min(1, 0.34 + 1.16 * y);
    if (y <= 0.01) return [level, level, level];
    const tint = (channel: number, upper: number) =>
      clamp(level * (1 + 0.32 * clamp(channel / y - 1, -0.55, upper)), 0, 1);
    return [tint(rgb[0], redCap), tint(rgb[1], 0.45), tint(rgb[2], 0.45)];
  };

  const topRaw = mean(topAcc, wholeMean);
  const bottomRaw = mean(bottomAcc, wholeMean);
  const leftRaw = mean(leftAcc, wholeMean);
  const rightRaw = mean(rightAcc, wholeMean);

  const topY = brightness(...topRaw);
  const bottomY = brightness(...bottomRaw);
  const leftY = brightness(...leftRaw);
  const rightY = brightness(...rightRaw);

  const kx = clamp(
    leftY + rightY > 0.001 ? (2.2 * (rightY - leftY)) / (leftY + rightY) : 0,
    -0.85,
    0.85,
  );
  const ky = clamp(
    0.32 + (topY + bottomY > 0.001 ? (1.1 * (topY - bottomY)) / (topY + bottomY) : 0),
    0.15,
    0.85,
  );
  const kz = 0.58;
  const len = Math.hypot(kx, ky, kz) || 1;
  const keyDir: readonly [number, number, number] = [kx / len, ky / len, kz / len];
  const contrast = clamp(
    (Math.hypot(rightY - leftY, topY - bottomY) / Math.max(0.08, wholeY)) * 1.05,
    0.15,
    0.85,
  );

  return {
    top: grade(topRaw),
    bottom: grade(bottomRaw),
    left: grade(leftRaw),
    right: grade(rightRaw),
    keyDir,
    contrast,
  };
}

/** Shared shader uniforms exposing the multi-zone room environment. */
export function envUniforms(env: RoomEnv): Readonly<Record<string, number | readonly number[]>> {
  return {
    envTop: env.top,
    envBottom: env.bottom,
    envLeft: env.left,
    envRight: env.right,
    envKeyDir: env.keyDir,
    envContrast: env.contrast,
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
