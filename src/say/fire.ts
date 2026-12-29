import { BURN, FLARE } from '../ways/burn';
import type { Instrument } from './instrument';

const CRACKLES = 24;

/** A breath of fire that opens, low and wide, and closes when the flames end. Until the last ember is off, it crackles. */
export function fire(instrument: Instrument, leaving: boolean): void {
  const [opens, full, falls, out, still] = leaving
    ? [BURN.from, BURN.from + 500, BURN.gone - 80, BURN.gone + 600, BURN.still]
    : [0, FLARE.full - 100, FLARE.falls, FLARE.out + 300, FLARE.still];
  const breath = {
    wait: opens / 1000,
    seconds: (out - opens) / 1000,
    rise: (full - opens) / 1000,
    hold: (falls - full) / 1000,
  };
  // Three of them: the body of the fire, one that is felt more than heard, and the air that it takes in. The two that
  // are uneven are never at the same beat, or it would be an engine. The filters take away most of the noise, so
  // their volumes are higher than they are heard.
  instrument.hiss({ ...breath, volume: 1.1, from: 160, top: 620, to: 120, kind: 'lowpass' });
  instrument.hiss({
    ...breath,
    volume: 1.1,
    from: 70,
    top: 130,
    to: 60,
    kind: 'lowpass',
    beats: 7,
  });
  instrument.hiss({
    ...breath,
    volume: 0.2,
    from: 500,
    top: 2100,
    to: 400,
    kind: 'bandpass',
    beats: 11.3,
  });
  const [first, last] = [opens + 120, still - 60];
  for (let i = 0; i < CRACKLES; i++) {
    const part = (i + Math.random()) / CRACKLES;
    const pitch = 1400 + 2600 * Math.random();
    instrument.hiss({
      // Most of them while it burns, and then further and further from each other.
      wait: (first + (last - first) * part ** 1.6) / 1000,
      seconds: 0.014 + 0.022 * Math.random(),
      volume: (0.5 + 0.8 * Math.random()) * (1 - 0.6 * part),
      from: pitch,
      to: pitch * 0.6,
      kind: 'bandpass',
    });
  }
}
