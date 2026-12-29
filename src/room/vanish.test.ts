import { afterEach, expect, test, vi } from 'vitest';
import { DARK, darkAt, FADING, mixAt, Vanish, type Fade, type Times, type Way } from './vanish';
import { COMING_BACK as FIRE, FLARE } from '../ways/burn';
import { COMING_BACK as WATER, RISE } from '../ways/pour';
import { COMING_BACK as SAND, RETURNS } from '../ways/statue';
import { COMING_BACK as LIGHTNING, LANDING } from '../ways/strike';

afterEach(() => {
  vi.unstubAllGlobals();
});

const fast: Fade = { settle: 10, hide: 20, fade: 30, whole: 70 };

const moments = ({ whole }: Times) => Array.from({ length: whole / 10 + 1 }, (_, i) => i * 10);

test.each([
  ['fading', FADING],
  ['with other times', fast],
])(
  '%s, leaving goes from the camera to nobody, and coming back is the same from the end',
  (_, times) => {
    expect(mixAt(0, true, times)).toEqual({ still: 0, person: 1 });
    expect(mixAt(times.whole, true, times)).toEqual({ still: 1, person: 0 });
    expect(mixAt(Infinity, true, times)).toEqual({ still: 1, person: 0 });
    for (const at of moments(times)) {
      expect(mixAt(at, false, times)).toEqual(mixAt(times.whole - at, true, times));
      // The person starts to go only when the camera is not seen, or they would be seen twice.
      const { still, person } = mixAt(at, true, times);
      expect(still === 1 || person === 1).toBe(true);
    }
  },
);

test('with a blink, the camera takes the place of the cut when nothing is seen', () => {
  const times: Times = { settle: 10, blink: 200, whole: 200 + DARK.after };
  expect(darkAt(0, times)).toBe(0);
  expect(darkAt(times.blink, times)).toBe(1);
  expect(darkAt(times.whole, times)).toBe(0);
  for (let since = 0; since < times.whole; since++) {
    // The cut or the camera, and never a part of each.
    expect(mixAt(since, false, times).still).toBe(since < times.blink ? 1 : 0);
    expect(Math.abs(darkAt(since + 1, times) - darkAt(since, times))).toBeLessThan(0.02);
  }
  expect(darkAt(350, FADING)).toBe(0);
});

test('with a blink, everything is painted black before the camera is seen', () => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => undefined;
    },
  );
  const size = { width: 2, height: 1 };
  const picture = () => ({ ...size, close: vi.fn() }) as unknown as ImageBitmap;
  const cut = () => ({ person: picture(), room: picture(), eyes: undefined });
  const times: Times = { settle: 10, blink: 200, whole: 200 + DARK.after };
  const paint = vi.fn<Way['paint']>();
  const way: Way = { times, turn: vi.fn(), moving: () => false, shake: () => 0, paint };
  const vanish = new Vanish(picture(), way);
  vanish.turn(cut(), 0);
  vanish.turn(cut(), 1_000);

  const camera = picture();
  /** What is painted this long after the seal, from the first to the last. */
  const seenAt = (since: number) => {
    const seen: string[] = [];
    const pencil = {
      globalAlpha: 1,
      fillStyle: '',
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: (what: unknown) => seen.push(what === camera ? 'camera' : 'cut'),
      fillRect: () => seen.push(`${pencil.fillStyle} ${String(pencil.globalAlpha)}`),
    };
    vanish.paint(pencil as unknown as CanvasRenderingContext2D, camera, size, 1_000 + since);
    return seen;
  };
  expect(seenAt(100)).not.toContain('camera');
  expect(paint).toHaveBeenCalledTimes(1);
  expect(seenAt(times.blink)).toEqual(['camera', 'black 1']);
  expect(seenAt(times.whole)).toEqual(['camera']);
  expect(paint).toHaveBeenCalledTimes(1);
});

test('nobody turns until the end, also when the camera is seen before', () => {
  vi.stubGlobal('OffscreenCanvas', vi.fn());
  const times = { ...fast, ends: fast.whole + 500 };
  const way: Way = { times, turn: vi.fn(), moving: () => false, shake: () => 0, paint: vi.fn() };
  const vanish = new Vanish({ close: vi.fn() } as unknown as ImageBitmap, way);
  vanish.turn(undefined, 0);
  expect(vanish.busyFor(fast.whole)).toBe(500);
  expect(vanish.busyFor(times.ends)).toBe(0);
});

test.each([
  ['fire', FIRE, FLARE.still],
  ['sand', SAND, RETURNS.still],
  ['lightning', LIGHTNING, LANDING.still],
  ['water', WATER, RISE.still],
] as const)('in the %s nobody turns until nothing of it is seen', (_, times, still) => {
  expect(times.ends).toBe(still);
  expect(still).toBeGreaterThan(times.whole);
});

test('whoever is gone comes back in the way in which they left', () => {
  vi.stubGlobal('OffscreenCanvas', vi.fn());
  const makeWay = () => {
    const turn = vi.fn<Way['turn']>();
    const way: Way = { times: fast, turn, moving: () => false, shake: () => 0, paint: vi.fn() };
    return { way, turn };
  };
  const [one, other] = [makeWay(), makeWay()];
  const vanish = new Vanish({ close: vi.fn() } as unknown as ImageBitmap, one.way);
  expect(vanish.busyFor(0)).toBe(0);
  vanish.turn(undefined, 0);
  expect(vanish.busyFor(fast.whole - 1)).toBe(1);
  expect(vanish.busyFor(fast.whole)).toBe(0);
  vanish.use(other.way);
  expect(vanish.way).toBe(one.way);
  // Neither of them can be closed.
  expect(vanish.used).toEqual([one.way, other.way]);
  vanish.turn(undefined, 1000);
  expect(vanish.way).toBe(one.way);
  expect(one.turn).toHaveBeenCalledTimes(2);
  expect(other.turn).not.toHaveBeenCalled();

  vanish.turn(undefined, 2000);
  expect(vanish.way).toBe(other.way);
  expect(other.turn).toHaveBeenCalledTimes(1);
});
