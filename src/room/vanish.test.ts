import { expect, test } from 'vitest';
import { FADING, mixAt, type Times } from './vanish';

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
