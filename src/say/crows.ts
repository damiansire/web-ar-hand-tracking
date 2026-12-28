import { APART, BACK_SPEED } from '../ways/flock';
import { noise, slide, type Instrument, type Note } from './instrument';

/** Many wings, and some of them call. */
export function crows(instrument: Instrument, leaving: boolean): void {
  const back = (at: number) => (APART.still - at) / BACK_SPEED;
  const [first, last] = [APART.from, APART.until + 500];
  const [from, until] = leaving ? [first, last] : [back(last), back(first)];
  const long = (until - from) / 1000;
  // Two of them, each with its own beat, and one fills what the other leaves: beats one by one are steps, or things
  // that fall. The filter takes away most of the noise, so their volume is higher than it is heard.
  const later = 0.14;
  for (const [part, beats, volume] of [
    [0, 8, 0.7],
    [later, 9.7, 0.55],
  ] as const) {
    const seconds = long * (1 - later);
    const lasts = {
      wait: from / 1000 + part * long,
      seconds,
      rise: 0.2 * seconds,
      hold: 0.55 * seconds,
    };
    instrument.hiss({ ...lasts, volume, from: 700, to: 700, kind: 'lowpass', beats });
  }
  // The near one twice, and another further away.
  for (const [part, pitch, volume] of [
    [0.05, 1, 0.42],
    [0.34, 0.98, 0.36],
    [0.66, 1.14, 0.17],
  ] as const) {
    caw(instrument, from / 1000 + part * long, pitch, volume);
  }
}

/** One crow. Clean, its voice is the one of a duck: what makes it rough is a pitch that is never still. */
function caw(instrument: Instrument, wait: number, pitch: number, volume: number): void {
  const note = { wait, seconds: 0.38, rise: 0.05, hold: 0.18, volume };
  instrument.make(note, (sound, out) => {
    const voice = sound.createOscillator();
    voice.type = 'sawtooth';
    slide(voice.frequency, { ...note, ...bent(390 * pitch) }, sound);
    const tremble = noise(note.seconds, sound);
    const slowly = sound.createBiquadFilter();
    slowly.type = 'lowpass';
    slowly.frequency.value = 90;
    const trembleBy = sound.createGain();
    trembleBy.gain.value = 360;
    tremble.connect(slowly).connect(trembleBy).connect(voice.frequency);
    const breath = noise(note.seconds, sound);
    const breathLevel = sound.createGain();
    breathLevel.gain.value = 0.2;
    breath.connect(breathLevel);
    // The two places where the throat of a crow is loud.
    for (const [at, narrow, loud] of [
      [1250, 4, 1.4],
      [2400, 5, 0.25],
    ] as const) {
      const throat = sound.createBiquadFilter();
      throat.type = 'bandpass';
      throat.Q.value = narrow;
      slide(throat.frequency, { ...note, ...bent(at * pitch) }, sound);
      const level = sound.createGain();
      level.gain.value = loud;
      voice.connect(throat);
      breathLevel.connect(throat);
      throat.connect(level).connect(out);
    }
    return [voice, tremble, breath];
  });
}

/** Up to this pitch and down again, as a voice does. */
function bent(top: number): Pick<Note, 'from' | 'top' | 'to'> {
  return { from: top * 0.86, top, to: top * 0.84 };
}
