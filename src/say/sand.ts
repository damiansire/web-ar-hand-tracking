import { LEAVES, RETURNS } from '../ways/statue';
import { noise, slide, type Instrument, type Note } from './instrument';

/** Sand runs and grows, something dry cracks, and it pours until only single grains fall. */
export function sand(instrument: Instrument, leaving: boolean): void {
  if (leaving) {
    const { from, stands, breaks, fallen, still } = LEAVES;
    climb(instrument, from / 1000, stands / 1000);
    crack(instrument, breaks / 1000);
    pour(instrument, breaks / 1000, fallen / 1000, still / 1000);
    return;
  }
  const { stands, opens, still } = RETURNS;
  climb(instrument, 0, stands / 1000);
  crack(instrument, opens / 1000);
  pour(instrument, opens / 1000, (opens + still) / 2000, still / 1000);
}

/** It comes, and stops at once when there is nothing left to cover. */
function climb(instrument: Instrument, from: number, until: number): void {
  const seconds = until - from;
  const grows = { wait: from, seconds, rise: 0.75 * seconds, hold: 0.12 * seconds };
  instrument.hiss({ ...grows, volume: 0.38, from: 900, top: 3200, to: 2400, kind: 'bandpass' });
  instrument.hiss({ ...grows, volume: 0.45, from: 120, top: 300, to: 160, kind: 'lowpass' });
  run(instrument, { ...grows, volume: 0.7, from: 2400, to: 4200 }, [900, 9000]);
}

/** Small ones, and the one that breaks it. */
function crack(instrument: Instrument, breaks: number): void {
  for (const [before, volume] of [
    [0.15, 0.35],
    [0.09, 0.5],
    [0.05, 0.4],
    [0, 1],
  ] as const) {
    const wait = breaks - before;
    instrument.hiss({
      wait,
      seconds: 0.05,
      volume: 0.9 * volume,
      from: 2600,
      to: 900,
      kind: 'bandpass',
    });
    instrument.tone({ wait, seconds: 0.09, volume: 0.4 * volume, from: 260, to: 90 });
  }
}

/** Most of it has fallen at `fallen`, and after that they can be counted. */
function pour(instrument: Instrument, from: number, fallen: number, until: number): void {
  const long = fallen - from;
  const falls = { wait: from, seconds: long * 1.25, rise: 0.25 * long, hold: 0.45 * long };
  instrument.hiss({ ...falls, volume: 0.45, from: 3600, top: 2600, to: 1100, kind: 'bandpass' });
  instrument.hiss({ ...falls, volume: 0.7, from: 200, top: 260, to: 90, kind: 'lowpass' });
  const seconds = until - from;
  const grains = { wait: from, seconds, rise: 0.05, hold: 0.8 * seconds, volume: 0.9 };
  run(instrument, { ...grains, from: 3400, to: 5200 }, [9000, 12]);
}

/** Grains that touch, from this many in a second to this many. With few of them, each one is heard. */
function run(instrument: Instrument, note: Note, [first, last]: readonly [number, number]): void {
  instrument.make(note, (sound, out) => {
    const grains = noise(note.seconds, sound);
    const samples = grains.buffer?.getChannelData(0) ?? [];
    for (let i = 0; i < samples.length; i++) {
      const many = first * (last / first) ** (i / samples.length);
      if (Math.random() * sound.sampleRate > many) samples[i] = 0;
    }
    const filter = sound.createBiquadFilter();
    filter.type = 'bandpass';
    slide(filter.frequency, note, sound);
    grains.connect(filter).connect(out);
    return [grains];
  });
}
