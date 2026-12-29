import { afterEach, expect, test, vi } from 'vitest';
import type { Pencil } from '../room/vanish';
import { RULE } from '../seal/rule';
import { BURN, FLARE } from './burn';
import { Fire } from './fire';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** What the program was given for one painting, by its name there. */
type Given = Readonly<Record<string, readonly number[]>>;

/** Graphics that paint nothing, and keep what each painting was given. */
function fakeGraphics(): Given[] {
  const paintings: Given[] = [];
  let given: Record<string, readonly number[]> = {};
  const keep = (name: string, ...values: readonly (number | readonly number[])[]) => {
    given[name] = values.flat();
  };
  const known: Readonly<Record<string, unknown>> = {
    isContextLost: () => false,
    getExtension: () => null,
    getProgramParameter: () => true,
    getUniformLocation: (_: unknown, name: string) => name,
    ...Object.fromEntries(
      ['1i', '1f', '2f', '3f', '4f', '1fv', '4fv'].map((kind) => [`uniform${kind}`, keep]),
    ),
    drawArrays: () => {
      paintings.push(given);
      given = {};
    },
  };
  const graphics = new Proxy(known, { get: (all, name) => all[String(name)] ?? (() => ({})) });
  // Somebody who fills all of the picture.
  const pencil = {
    drawImage: vi.fn(),
    getImageData: (_: number, __: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4).fill(255),
    }),
  };
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      width = 1;
      height = 1;
      getContext = (kind: string) => (kind === 'webgl2' ? graphics : pencil);
    },
  );
  return paintings;
}

const pencil = {
  save: vi.fn(),
  restore: vi.fn(),
  fillRect: vi.fn(),
  drawImage: vi.fn(),
  createRadialGradient: () => ({ addColorStop: vi.fn() }),
} as unknown as Pencil;

const seeing = (width: number, height: number) => {
  const picture = { width, height } as ImageBitmap;
  return { room: picture, person: picture };
};

test('whoever leaves again as soon as they can does not cut off the fire that brought them back', () => {
  const paintings = fakeGraphics();
  const fire = new Fire();
  const size = { width: 1280, height: 720 };
  /** Which fires are painted at this moment: the one of coming back or the one of leaving. */
  const painted = (now: number) => {
    paintings.length = 0;
    fire.paint(pencil, size, now);
    return paintings.map(({ isBack }) => (isBack?.[0] === 1 ? 'back' : 'leaving'));
  };
  fire.turn(false, seeing(1280, 720), 0);
  // The hands can go up again at once, and then the flames are still there.
  const again = RULE.hold;
  expect(again).toBeLessThan(FLARE.still);
  expect(painted(again)).toEqual(['back']);
  fire.turn(true, seeing(1280, 720), again);
  expect(painted(again)).toEqual(['back']);
  expect(painted(again + BURN.from + 1)).toEqual(['leaving', 'back']);
  expect(painted(FLARE.still)).toEqual(['leaving']);
  expect(fire.moving(again + BURN.still - 1)).toBe(true);
  expect(fire.moving(again + BURN.still)).toBe(false);
  expect(painted(again + BURN.still)).toEqual([]);
});

test('without a cut they fade, and the fire that brought them back goes on until it is out', () => {
  const paintings = fakeGraphics();
  const fire = new Fire();
  fire.turn(false, seeing(1280, 720), 0);
  fire.turn(true, { room: seeing(1280, 720).room }, RULE.hold);
  expect(fire.isLoud).toBe(false);
  fire.paint(pencil, { width: 1280, height: 720 }, FLARE.still - 1);
  expect(paintings).toHaveLength(1);
  fire.paint(pencil, { width: 1280, height: 720 }, FLARE.still);
  expect(paintings).toHaveLength(1);
});
