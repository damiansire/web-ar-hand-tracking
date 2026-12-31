import { afterEach, expect, test, vi } from 'vitest';
import type { Pencil } from '../room/vanish';
import { BURN, COMING_BACK, FLARE } from './burn';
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

test('it is painted until the last ember is out, and nobody turns before', () => {
  const paintings = fakeGraphics();
  const fire = new Fire();
  const isPainted = (now: number) => {
    paintings.length = 0;
    fire.paint(pencil, { width: 1280, height: 720 }, now);
    return paintings.length > 0;
  };
  fire.turn(false, seeing(1280, 720), 0);
  expect(COMING_BACK.ends).toBe(FLARE.still);
  expect([isPainted(FLARE.still - 1), fire.moving(FLARE.still - 1)]).toEqual([true, true]);
  expect([isPainted(FLARE.still), fire.moving(FLARE.still)]).toEqual([false, false]);

  fire.turn(true, seeing(1280, 720), FLARE.still);
  // At first nothing burns yet.
  expect(isPainted(FLARE.still + BURN.from)).toBe(false);
  expect(isPainted(FLARE.still + BURN.still - 1)).toBe(true);
  expect(isPainted(FLARE.still + BURN.still)).toBe(false);
});

test('the program knows the room, or what is light there would not get darker', () => {
  const paintings = fakeGraphics();
  const fire = new Fire();
  fire.turn(true, seeing(1280, 720), 0);
  fire.paint(pencil, { width: 1280, height: 720 }, BURN.gone / 2);
  const [{ person, grain, room } = {}] = paintings;
  expect(room).toBeDefined();
  expect(new Set([person, grain, room].map(String)).size).toBe(3);
});

test('without a cut nothing burns, and they fade', () => {
  const paintings = fakeGraphics();
  const fire = new Fire();
  fire.turn(false, seeing(1280, 720), 0);
  fire.turn(true, { room: seeing(1280, 720).room }, FLARE.still);
  expect(fire.isLoud).toBe(false);
  fire.paint(pencil, { width: 1280, height: 720 }, FLARE.still + BURN.from + 1);
  expect(paintings).toEqual([]);
});

test('changing cameraMatch takes effect on the next turn without reopening graphics', () => {
  const paintings = fakeGraphics();
  let preset: 'high' | 'low' = 'high';
  const fire = new Fire({
    cameraMatch: () => ({
      preset,
      custom: { softness: 40, grain: 32, tone: 45, colour: 75 },
    }),
  });
  fire.turn(true, seeing(1280, 720), 0);
  fire.paint(pencil, { width: 1280, height: 720 }, BURN.gone / 2);
  const highGrain = paintings.at(-1)?.['camGrain']?.[0] ?? 0;
  const highSoft = paintings.at(-1)?.['camSoft']?.[0] ?? 0;

  preset = 'low';
  fire.turn(true, seeing(1280, 720), FLARE.still);
  fire.paint(pencil, { width: 1280, height: 720 }, FLARE.still + BURN.gone / 2);
  const lowGrain = paintings.at(-1)?.['camGrain']?.[0] ?? 0;
  const lowSoft = paintings.at(-1)?.['camSoft']?.[0] ?? 0;

  expect(lowGrain).toBeGreaterThan(highGrain);
  expect(lowSoft).toBeGreaterThan(highSoft);
});
