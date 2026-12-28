import { afterEach, expect, test, vi } from 'vitest';
import { FADING, mixAt, Vanish, type Times, type Way } from './vanish';

afterEach(() => {
  vi.unstubAllGlobals();
});

const fast: Times = { settle: 10, hide: 20, fade: 30, whole: 70 };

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

test('whoever is gone comes back in the way in which they left', () => {
  vi.stubGlobal('OffscreenCanvas', vi.fn());
  const makeWay = () => {
    const turn = vi.fn<Way['turn']>();
    const way: Way = { times: fast, turn, moving: () => false, shake: () => 0, paint: vi.fn() };
    return { way, turn };
  };
  const [one, other] = [makeWay(), makeWay()];
  const vanish = new Vanish({ close: vi.fn() } as unknown as ImageBitmap, one.way);
  vanish.turn(undefined, 0);
  vanish.use(other.way);
  expect(vanish.way).toBe(one.way);
  vanish.turn(undefined, 1000);
  expect(vanish.way).toBe(one.way);
  expect(one.turn).toHaveBeenCalledTimes(2);
  expect(other.turn).not.toHaveBeenCalled();

  vanish.turn(undefined, 2000);
  expect(vanish.way).toBe(other.way);
  expect(other.turn).toHaveBeenCalledTimes(1);
});
