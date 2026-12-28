import { APART, BACK_SPEED } from '../ways/flock';
import { FALL } from '../ways/log';
import { BACK_SPEED as SPIRAL_BACK_SPEED, SWALLOW } from '../ways/swallow';
import type { WayName } from '../ways/way';

/** What is heard: the count, for somebody who is out of the picture, and how they leave. */
export class Sounds {
  readonly #sound = openSound();
  readonly #out: AudioNode | undefined;
  /** What is being heard, and what is to be heard later. */
  readonly #playing = new Set<AudioScheduledSourceNode>();

  /** They are heard by the person, unless they go somewhere else. */
  constructor(goTo: (sound: AudioContext) => AudioNode = ({ destination }) => destination) {
    if (this.#sound) this.#out = goTo(this.#sound);
  }

  tick(): void {
    this.#beep(660, 0.09);
  }

  /** The photo was taken. */
  done(): void {
    this.#beep(990, 0.35);
  }

  /** Somebody leaves or comes back in this way, now. */
  turn(way: WayName, leaving: boolean): void {
    if (way === 'crows') {
      this.#crows(leaving);
    } else if (way === 'spiral') {
      this.#spiral(leaving);
    } else {
      this.#smoke();
      if (leaving) this.#log(FALL.land / 1000);
    }
  }

  /** A cloud that comes out at once. */
  #smoke(): void {
    this.#hiss({ wait: 0, seconds: 1.1, volume: 0.6, from: 2600, to: 180, kind: 'lowpass' });
  }

  /** The log lands after this many seconds, and jumps a little. */
  #log(wait: number): void {
    for (const [after, volume] of [
      [0, 1],
      [0.17, 0.3],
    ] as const) {
      this.#tone({ wait: wait + after, seconds: 0.22, volume: 0.5 * volume, from: 170, to: 58 });
      this.#tone({ wait: wait + after, seconds: 0.07, volume: 0.25 * volume, from: 520, to: 390 });
      this.#hiss({
        wait: wait + after,
        seconds: 0.05,
        volume: 0.4 * volume,
        from: 1100,
        to: 700,
        kind: 'bandpass',
      });
    }
  }

  /** Air that goes into a hole, higher and louder until it closes. Coming back, it opens and the air comes out. */
  #spiral(leaving: boolean): void {
    const { from, gone, still } = SWALLOW;
    const seconds = (gone - from) / 1000 / (leaving ? 1 : SPIRAL_BACK_SPEED);
    const wait = leaving ? from / 1000 : (still - gone) / 1000 / SPIRAL_BACK_SPEED;
    const [low, high] = [190, 2400];
    const [first, last] = leaving ? [low, high] : [high, low];
    this.#hiss({
      wait,
      seconds,
      volume: 0.6,
      from: first,
      to: last,
      kind: 'bandpass',
      rising: leaving,
    });
    this.#tone({ wait, seconds, volume: 0.3, from: first / 3, to: last / 3, rising: leaving });
    // The hole closes, or opens.
    this.#tone({
      wait: leaving ? wait + seconds : wait,
      seconds: 0.25,
      volume: 0.6,
      from: 150,
      to: 42,
    });
  }

  /** Many wings, and some of them call. */
  #crows(leaving: boolean): void {
    const back = (at: number) => (APART.still - at) / BACK_SPEED;
    const [first, last] = [APART.from, APART.until + 500];
    const [from, until] = leaving ? [first, last] : [back(last), back(first)];
    const long = (until - from) / 1000;
    const BEATS = 34;
    for (let i = 0; i < BEATS; i++) {
      const part = (i + Math.random()) / BEATS;
      // More of them in the middle, and none at the ends.
      const many = Math.sin(part * Math.PI);
      this.#hiss({
        wait: from / 1000 + part * long,
        seconds: 0.07 + 0.06 * Math.random(),
        volume: 0.16 + 0.34 * many,
        from: 900 + 700 * Math.random(),
        to: 240,
        kind: 'bandpass',
      });
    }
    for (const [part, pitch, volume] of [
      [0.08, 1, 0.5],
      [0.2, 1, 0.42],
      [0.42, 0.86, 0.3],
      [0.55, 1.14, 0.36],
      [0.78, 0.94, 0.2],
    ] as const) {
      this.#caw(from / 1000 + part * long, pitch, volume);
    }
  }

  /** One crow. What makes it rough is that it goes on and off faster than it can be heard. */
  #caw(wait: number, pitch: number, volume: number): void {
    const sound = this.#sound;
    if (!sound) return;
    const note = { wait, seconds: 0.3, volume, from: 1500 * pitch, to: 1050 * pitch };
    const throat = sound.createBiquadFilter();
    throat.type = 'bandpass';
    throat.Q.value = 2.2;
    slide(throat.frequency, note, sound);
    const rough = sound.createGain();
    rough.gain.value = 0.5;
    const shake = sound.createOscillator();
    shake.type = 'sawtooth';
    shake.frequency.value = 74 * pitch;
    const depth = sound.createGain();
    depth.gain.value = 0.5;
    shake.connect(depth).connect(rough.gain);
    const voice = sound.createOscillator();
    voice.type = 'sawtooth';
    slide(voice.frequency, { ...note, from: 520 * pitch, to: 390 * pitch }, sound);
    voice.connect(throat).connect(rough).connect(this.#fade(note, sound));
    this.#play(shake, note, sound);
    this.#play(voice, note, sound);
  }

  /** Ends all sounds, also the ones that were to come: nobody hears a log land when it is not there anymore. */
  hush(): void {
    for (const source of this.#playing) source.stop();
    this.#playing.clear();
  }

  close(): void {
    void this.#sound?.close();
  }

  #beep(pitch: number, seconds: number): void {
    this.#tone({ wait: 0, seconds, volume: 0.15, from: pitch, to: pitch });
  }

  #tone(note: Note): void {
    const sound = this.#sound;
    if (!sound) return;
    const tone = sound.createOscillator();
    slide(tone.frequency, note, sound);
    tone.connect(this.#fade(note, sound));
    this.#play(tone, note, sound);
  }

  /** Air, or the noise of two things that touch. */
  #hiss(note: Note & { kind: BiquadFilterType }): void {
    const sound = this.#sound;
    if (!sound) return;
    const noise = sound.createBuffer(
      1,
      Math.ceil(sound.sampleRate * note.seconds),
      sound.sampleRate,
    );
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const air = sound.createBufferSource();
    air.buffer = noise;
    const filter = sound.createBiquadFilter();
    filter.type = note.kind;
    slide(filter.frequency, note, sound);
    air.connect(filter).connect(this.#fade(note, sound));
    this.#play(air, note, sound);
  }

  #fade({ wait, seconds, volume, rising }: Note, sound: AudioContext): GainNode {
    const start = sound.currentTime + wait;
    const loud = sound.createGain();
    const NOTHING = 0.001;
    loud.gain.setValueAtTime(rising ? NOTHING : volume, start);
    loud.gain.exponentialRampToValueAtTime(rising ? volume : NOTHING, start + seconds);
    if (this.#out) loud.connect(this.#out);
    return loud;
  }

  #play(source: AudioScheduledSourceNode, { wait, seconds }: Note, sound: AudioContext): void {
    source.start(sound.currentTime + wait);
    source.stop(sound.currentTime + wait + seconds);
    // Now, and not before: one that did not start cannot be stopped.
    this.#playing.add(source);
    source.addEventListener('ended', () => this.#playing.delete(source));
  }
}

/** Times are in seconds, and `from` and `to` in hertz. */
interface Note {
  readonly wait: number;
  readonly seconds: number;
  readonly volume: number;
  readonly from: number;
  readonly to: number;
  /** From nothing to its volume, and not the other way around. */
  readonly rising?: boolean;
}

function slide(pitch: AudioParam, { wait, seconds, from, to }: Note, sound: AudioContext): void {
  const start = sound.currentTime + wait;
  pitch.setValueAtTime(from, start);
  pitch.exponentialRampToValueAtTime(to, start + seconds);
}

/** Without sound, all of this can still be seen. */
function openSound(): AudioContext | undefined {
  try {
    return new AudioContext();
  } catch {
    return undefined;
  }
}
