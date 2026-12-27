/** The side of the square picture the model looks at. */
export const SIDE = 416;

/** The grey the model was trained to see where the picture does not reach. */
export const GREY = 114;

/** The size of a picture once it fits in the square, from the top left corner and without stretching. */
export function fit(width: number, height: number): { width: number; height: number } {
  const scale = SIDE / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** The pixels of a canvas as the model takes them: one whole colour after the other, blue first. */
export function toInput(rgba: Uint8ClampedArray): Float32Array<ArrayBuffer> {
  const pixels = rgba.length / 4;
  const input = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    input[i] = rgba[i * 4 + 2] ?? 0;
    input[pixels + i] = rgba[i * 4 + 1] ?? 0;
    input[pixels * 2 + i] = rgba[i * 4] ?? 0;
  }
  return input;
}
