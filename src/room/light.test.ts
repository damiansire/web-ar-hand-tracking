import { expect, test } from 'vitest';
import { matchLight } from './light';

const size = { width: 320, height: 192 };

type Paint = (x: number, y: number) => readonly [number, number, number];

function draw(paint: Paint): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size.width * size.height * 4);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) rgba.set([...paint(x, y), 255], (y * size.width + x) * 4);
  }
  return rgba;
}

/** Books of many colours. */
const room =
  (light = 1): Paint =>
  (x, y) => {
    const book = Math.floor(x / 12) * 5 + Math.floor(y / 40) * 3;
    return [60 + ((book * 31) % 90), 60 + ((book * 17) % 90), 60 + ((book * 43) % 90)].map(
      (colour) => colour * light,
    ) as [number, number, number];
  };

/** Somebody in the middle, down to the bottom. */
const isPerson = (x: number, y: number) => x > 110 && x < 210 && y > 60;

const withPerson = (behind: Paint) =>
  draw((x, y) => (isPerson(x, y) ? [20, 200, 30] : behind(x, y)));

const person = new Uint8ClampedArray(size.width * size.height * 4);
for (let i = 0; i < size.width * size.height; i++) {
  person[i * 4 + 3] = isPerson(i % size.width, Math.floor(i / size.width)) ? 255 : 0;
}

const worst = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.reduce((most, colour, i) => Math.max(most, Math.abs(colour - (b[i] ?? 0))), 0);

test.each([0.7, 1, 1.2])('takes the light of now, also behind the person: %s', (light) => {
  const photo = draw(room());
  matchLight(photo, withPerson(room(light)), person, size);
  expect(worst(photo, draw(room(light)))).toBeLessThanOrEqual(4);
});

test('with nothing of the room in sight, the photo stays as it was', () => {
  const photo = draw(room());
  matchLight(photo, withPerson(room()), new Uint8ClampedArray(person.length).fill(255), size);
  expect(worst(photo, draw(room()))).toBeLessThanOrEqual(1);
});
