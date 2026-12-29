import { afterEach, expect, test, vi } from 'vitest';
import { mixAt, type Pencil } from '../room/vanish';
import { COMING_BACK, RISE } from './pour';
import { Water } from './water';
import program from './water.frag?raw';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Graphics that paint nothing, and keep what the program is told. */
function fakeGraphics(): Map<string, readonly number[]> {
  const told = new Map<string, readonly number[]>();
  const gl = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === 'isContextLost') return () => false;
        if (name === 'getUniformLocation') return (_program: unknown, place: string) => place;
        if (!String(name).startsWith('uniform')) return () => ({});
        return (place: string, ...values: number[]) => told.set(place, values);
      },
    },
  );
  const somebody = (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4).fill(255),
  });
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      width = 1;
      height = 1;
      getContext = (kind: string) =>
        kind === 'webgl2' ? gl : { drawImage: vi.fn(), getImageData: somebody };
    },
  );
  return told;
}

test('a drop that passes in front of a wall is less than a flash, which is a tenth more or less light', () => {
  const [drops = NaN, darker = NaN] = ['DROPS', 'DARKER'].map((name) =>
    Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(program)?.[1]),
  );
  expect(drops).toBeLessThan(0.1);
  expect(darker).toBeLessThan(0.1);
  // It counts only if all that falls goes through it.
  expect(program).toMatch(/vec3 falling = calm\(look, usual, part\);/);
  expect(program).toMatch(/look = mix\(look, falling, loose\);/);
  // And what is seen through the water, which its waves move.
  expect(program).toMatch(/behind = calm\(behind, straight, 2\.0 \* part\);/);
});

test('water over a strong red wall takes less of its red away than a flash of red', () => {
  const red = Number(/const float RED = ([\d.]+);/.exec(program)?.[1]);
  // The W3C counts one from 20 on, of 320.
  expect(red).toBeLessThan(20 / 320);
  expect(program).toMatch(
    /look = keepRed\(look, straight, redWall, mix\(RED_STANDING, RED, loose\)\);/,
  );
  // Its light on the wall, which moves too.
  expect(program).toMatch(/seen = keepRed\(lit, seen, redWall, RED\);/);
});

test('who moved since the cut is hidden until the water clears, or they would be seen twice', async () => {
  const told = fakeGraphics();
  const water = new Water();
  await water.open(new AbortController().signal);
  const size = { width: 1280, height: 720 };
  water.turn(false, { room: size as ImageBitmap, person: size as ImageBitmap }, 0);
  let hidden = 0;
  for (let at = RISE.stands - 100; at < RISE.still; at += 10) {
    if (mixAt(at, false, COMING_BACK).still === 1) continue;
    water.paint({ drawImage: vi.fn(), canvas: {} } as unknown as Pencil, size, at);
    // From here on the program has the camera, and paints the room over it where the water did not clear.
    const isClearing = at >= RISE.clears;
    expect(told.get('isClearing')).toEqual([isClearing ? 1 : 0]);
    if (isClearing) continue;
    expect(told.get('shut')).toEqual([1]);
    hidden++;
  }
  expect(hidden).toBeGreaterThan(5);
  // The room covers the camera all over the picture, and then only where there is still water.
  expect(program).toMatch(/^ {2}vec4 painted = cover\(vec4\(0\), seen, max\(over, shut\)\);$/m);
  expect(program).toMatch(/^ {2}if \(isClearing\) painted = cover\(painted, seen, turned\);$/m);
});
