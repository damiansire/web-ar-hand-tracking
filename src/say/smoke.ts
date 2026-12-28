import { FALL } from '../ways/log';
import type { Instrument } from './instrument';

/** The cloud, and the log that lands in it. */
export function smoke(instrument: Instrument, leaving: boolean): void {
  cloud(instrument);
  if (leaving) log(instrument, FALL.land / 1000);
}

/** A cloud that comes out. It opens and closes: loud at once, it is a slap. */
function cloud(instrument: Instrument): void {
  const opens = { wait: 0, rise: 0.07 };
  const air = { ...opens, seconds: 1.1, hold: 0.14, volume: 0.8, from: 280, top: 1200, to: 170 };
  instrument.hiss({ ...air, kind: 'lowpass' });
  instrument.tone({ ...opens, seconds: 0.5, volume: 0.2, from: 120, to: 60 });
}

/** The log lands after this many seconds, and jumps a little. */
function log(instrument: Instrument, wait: number): void {
  for (const [after, volume] of [
    [0, 1],
    [0.17, 0.3],
  ] as const) {
    instrument.tone({ wait: wait + after, seconds: 0.3, volume: 0.5 * volume, from: 150, to: 50 });
    instrument.tone({
      wait: wait + after,
      seconds: 0.1,
      volume: 0.35 * volume,
      from: 300,
      to: 190,
    });
    instrument.hiss({
      wait: wait + after,
      seconds: 0.05,
      volume: 0.25 * volume,
      from: 1100,
      to: 700,
      kind: 'bandpass',
    });
  }
}
