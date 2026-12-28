import { BACK_SPEED, SWALLOW } from '../ways/swallow';
import type { Instrument } from './instrument';

/** Air that goes into a hole, higher and louder until it closes. Coming back, it opens and the air comes out. */
export function spiral(instrument: Instrument, leaving: boolean): void {
  const { from, gone, still } = SWALLOW;
  const seconds = (gone - from) / 1000 / (leaving ? 1 : BACK_SPEED);
  const wait = leaving ? from / 1000 : (still - gone) / 1000 / BACK_SPEED;
  const [low, high] = [190, 2400];
  const [first, last] = leaving ? [low, high] : [high, low];
  const rise = leaving ? seconds : 0;
  instrument.hiss({
    wait,
    seconds,
    volume: 0.4,
    from: first,
    to: last,
    kind: 'bandpass',
    rise,
  });
  instrument.tone({ wait, seconds, volume: 0.2, from: first / 3, to: last / 3, rise });
  // The hole closes, or opens.
  instrument.tone({
    wait: leaving ? wait + seconds : wait,
    seconds: 0.25,
    volume: 0.45,
    from: 150,
    to: 42,
  });
}
