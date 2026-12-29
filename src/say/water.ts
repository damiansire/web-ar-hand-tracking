import { POUR, RISE } from '../ways/pour';
import { slide, type Instrument } from './instrument';

/** They tremble, the water falls and breaks, and some drops are left. Coming back, it comes in and rises. */
export function water(instrument: Instrument, leaving: boolean): void {
  if (leaving) leave(instrument);
  else comeBack(instrument);
}

function leave(instrument: Instrument): void {
  const [from, falls, lands] = [POUR.from / 1000, POUR.falls / 1000, POUR.lands / 1000];
  wobble(instrument, { wait: from, seconds: falls - from, volume: 0.21, low: 150, high: 230 });
  // It starts with almost nothing and gets louder until it hits.
  const fall = lands - falls;
  instrument.hiss({
    wait: falls,
    seconds: fall + 0.12,
    rise: fall,
    volume: 0.34,
    from: 2100,
    top: 700,
    to: 420,
    kind: 'bandpass',
  });
  // The first water touches the floor long before the last one does.
  const hits = lands - 0.16;
  const splash = { wait: hits, rise: 0.12, hold: 0.12, kind: 'lowpass' } as const;
  instrument.hiss({ ...splash, seconds: 0.95, volume: 0.42, from: 900, top: 3400, to: 500 });
  instrument.tone({ wait: lands - 0.05, seconds: 0.34, volume: 0.3, from: 120, to: 44 });
  // What jumped falls again, drop by drop.
  for (const [after, pitch, volume] of [
    [0.2, 620, 0.12],
    [0.33, 940, 0.1],
    [0.41, 520, 0.11],
    [0.55, 1180, 0.08],
    [0.64, 760, 0.08],
    [0.78, 1020, 0.05],
  ] as const) {
    drop(instrument, lands + after, pitch, volume);
  }
}

function comeBack(instrument: Instrument): void {
  const [from, rises, stands] = [RISE.from / 1000, RISE.rises / 1000, RISE.stands / 1000];
  for (const [part, pitch, volume] of [
    [0.1, 430, 0.12],
    [0.45, 560, 0.15],
    [0.8, 700, 0.15],
  ] as const) {
    drop(instrument, from + part * (rises - from), pitch, volume);
  }
  const wave = { wait: from, rise: 0.2, hold: 0.06, kind: 'lowpass' } as const;
  instrument.hiss({ ...wave, seconds: 0.55, volume: 0.4, from: 300, top: 1100, to: 400 });
  // Loud when it leaves the floor, and quiet when it is as high as they are.
  const rush = { wait: rises, seconds: stands - rises + 0.1, rise: 0.16, hold: 0.12 };
  instrument.hiss({ ...rush, volume: 0.48, from: 380, top: 900, to: 2400, kind: 'bandpass' });
  instrument.tone({ ...rush, volume: 0.2, from: 70, top: 110, to: 260 });
  wobble(instrument, {
    wait: stands,
    seconds: RISE.still / 1000 - stands,
    volume: 0.24,
    low: 230,
    high: 150,
  });
}

/** One tone that goes up and down many times in a second, as something that is seen through water. */
function wobble(
  instrument: Instrument,
  {
    wait,
    seconds,
    volume,
    low,
    high,
  }: Record<'wait' | 'seconds' | 'volume' | 'low' | 'high', number>,
): void {
  const note = { wait, seconds, volume, rise: 0.4 * seconds, hold: 0.2 * seconds };
  instrument.make(note, (sound, out) => {
    const voice = sound.createOscillator();
    slide(voice.frequency, { ...note, from: low, to: high }, sound);
    const shake = sound.createOscillator();
    shake.frequency.value = 9;
    const shakeBy = sound.createGain();
    shakeBy.gain.value = 55;
    shake.connect(shakeBy).connect(voice.frequency);
    voice.connect(out);
    return [voice, shake];
  });
}

/** A bubble of air that closes under a drop: a short tone that goes up. */
function drop(instrument: Instrument, wait: number, pitch: number, volume: number): void {
  instrument.tone({ wait, seconds: 0.09, volume, rise: 0.008, from: pitch, to: pitch * 1.9 });
}
