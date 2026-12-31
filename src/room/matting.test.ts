import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web/wasm';
import { expect, test } from 'vitest';
import { findPerson, toPicture } from './matting';

const size = { width: 640, height: 352 };

/** A shelf with books, and somebody drawn in front of it if `person` says so. */
function draw(person: boolean): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size.width * size.height * 4);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const book = Math.floor(x / 23) * 5 + Math.floor(y / 70) * 3;
      let colour = [70 + ((book * 31) % 110), 70 + ((book * 17) % 110), 70 + ((book * 43) % 110)];
      if (person && isBody(x, y)) colour = [60, 80, 125];
      if (person && isHead(x, y)) colour = [233, 180, 143];
      rgba.set([...colour, 255], (y * size.width + x) * 4);
    }
  }
  return rgba;
}

const isHead = (x: number, y: number) => ((x - 320) / 50) ** 2 + ((y - 110) / 65) ** 2 < 1;
const isBody = (x: number, y: number) => ((x - 320) / 150) ** 2 + ((y - 350) / 180) ** 2 < 1;

test('the model finds who is not in the photo of the room, and nothing else', async () => {
  const file = readFileSync(new URL('./model/background-matting-v2.onnx', import.meta.url));
  ort.env.wasm.numThreads = 1;
  const model = await ort.InferenceSession.create(file);
  const makeTensor = (numbers: Float32Array, shape: readonly number[]) =>
    new ort.Tensor('float32', numbers, shape);
  const person = await findPerson(model, makeTensor, draw(true), draw(false), size);

  const wrong = { inside: 0, outside: 0 };
  for (let i = 0; i < size.width * size.height; i++) {
    const [x, y] = [i % size.width, Math.floor(i / size.width)];
    const opacity = (person[i * 4 + 3] ?? 0) / 255;
    if (isHead(x, y) || isBody(x, y)) wrong.inside += 1 - opacity;
    else wrong.outside += opacity;
  }
  const pixels = size.width * size.height;
  expect(wrong.inside / pixels).toBeLessThan(0.01);
  expect(wrong.outside / pixels).toBeLessThan(0.01);
}, 30_000);

test('toPicture clears low-alpha background haze and preserves soft edges and solid pixels', () => {
  const opacity = new Float32Array([0, 0.03, 0.06, 0.11, 0.16, 0.8, 1]);
  const colours = new Float32Array(opacity.length * 3).fill(0.5);
  const rgba = toPicture(opacity, colours);
  const alpha = (i: number) => rgba[i * 4 + 3] ?? -1;
  expect(alpha(0)).toBe(0);
  expect(alpha(1)).toBe(0);
  expect(alpha(2)).toBe(0);
  expect(alpha(3)).toBeGreaterThan(0);
  expect(alpha(3)).toBeLessThan(Math.round(0.11 * 255));
  expect(alpha(4)).toBeCloseTo(0.16 * 255, 0);
  expect(alpha(5)).toBeCloseTo(0.8 * 255, 0);
  expect(alpha(6)).toBe(255);
});
