import { LANDING, STRIKE } from '../ways/strike';
import { slide, type Instrument, type Note } from './instrument';

/** A crackle that grows, the crack of the bolt with its thunder, and what is left of it. */
export function lightning(instrument: Instrument, leaving: boolean): void {
  if (leaving) {
    const { arcs, lands, rises, gone, still } = STRIKE;
    crackle(instrument, [arcs, lands], [14, 130], 0.95);
    strike(instrument, lands, 1);
    // The light goes up along the bolt.
    rush(instrument, [rises, gone], [420, 3600]);
    crackle(instrument, [gone, still - 160], [46, 5], 0.6);
    return;
  }
  const { arcs, lands, open, cools, still } = LANDING;
  crackle(instrument, [arcs, lands], [20, 120], 0.85);
  strike(instrument, lands, 0.8);
  // It opens, and then it cools down.
  rush(instrument, [lands + 60, open + 40], [3000, 420]);
  crackle(instrument, [cools, still - 100], [60, 5], 0.55);
}

/** Loud in some milliseconds, and not at once: that would hurt. */
const OPENS = 0.007;

/** The air breaks, and a moment later all that is around answers from further away. */
function strike(instrument: Instrument, at: number, loud: number): void {
  const wait = at / 1000;
  const crack = { wait, rise: OPENS };
  instrument.hiss({
    ...crack,
    seconds: 0.34,
    volume: 0.56 * loud,
    from: 6500,
    to: 420,
    kind: 'lowpass',
  });
  instrument.tone({ ...crack, seconds: 0.42, volume: 0.4 * loud, from: 118, to: 40 });
  crackle(instrument, [at + 25, at + 330], [420, 60], 0.42 * loud);
  const thunder = { wait: wait + 0.07, seconds: 1.25, rise: 0.12, hold: 0.3 };
  instrument.hiss({ ...thunder, volume: 1.5 * loud, from: 300, to: 85, kind: 'lowpass', beats: 7 });
}

/** Air that goes with the light, from one place to another. */
function rush(instrument: Instrument, [from, until]: Span, [first, last]: Span): void {
  const seconds = (until - from) / 1000;
  const note = { wait: from / 1000, seconds, rise: 0.6 * seconds, volume: 0.42 };
  instrument.hiss({ ...note, from: first, to: last, kind: 'bandpass' });
}

type Span = readonly [number, number];

/** Many small sparks, so many in a second at the start and at the end. Each one is a click, and no two are the same. */
function crackle(
  instrument: Instrument,
  [from, until]: Span,
  [first, last]: Span,
  volume: number,
): void {
  const seconds = (until - from) / 1000;
  const note: Note = {
    wait: from / 1000,
    seconds,
    volume,
    from: 2300,
    to: 3100,
    rise: 0.01,
    hold: seconds - 0.03,
  };
  instrument.make(note, (sound, out) => {
    const rate = sound.sampleRate;
    const buffer = sound.createBuffer(1, Math.ceil(rate * seconds), rate);
    const samples = buffer.getChannelData(0);
    // With fewer samples more of it is in what is heard, as with the noise.
    const same = Math.sqrt(rate / 48_000);
    let left = 0;
    let fades = 0;
    for (let i = 0; i < samples.length; i++) {
      const many = first + (last - first) * (i / samples.length);
      if (Math.random() < many / rate) {
        left = (0.25 + 0.75 * Math.random() ** 2) * same;
        fades = Math.exp(-1 / (rate * (0.0008 + 0.0035 * Math.random())));
      }
      samples[i] = (Math.random() * 2 - 1) * left;
      left *= fades;
    }
    const clicks = sound.createBufferSource();
    clicks.buffer = buffer;
    const filter = sound.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.6;
    slide(filter.frequency, note, sound);
    clicks.connect(filter).connect(out);
    return [clicks];
  });
}
