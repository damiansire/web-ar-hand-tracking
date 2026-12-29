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
