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

  /** A cloud that comes out. It opens and closes: loud at once, it is a slap. */
  #smoke(): void {
    const opens = { wait: 0, rise: 0.07 };
    const air = { ...opens, seconds: 1.1, hold: 0.14, volume: 0.8, from: 280, top: 1200, to: 170 };
    this.#hiss({ ...air, kind: 'lowpass' });
    this.#tone({ ...opens, seconds: 0.5, volume: 0.2, from: 120, to: 60 });
  }

  /** The log lands after this many seconds, and jumps a little. */
  #log(wait: number): void {
    for (const [after, volume] of [
      [0, 1],
      [0.17, 0.3],
    ] as const) {
      this.#tone({ wait: wait + after, seconds: 0.3, volume: 0.5 * volume, from: 150, to: 50 });
      this.#tone({ wait: wait + after, seconds: 0.1, volume: 0.35 * volume, from: 300, to: 190 });
      this.#hiss({
        wait: wait + after,
        seconds: 0.05,
        volume: 0.25 * volume,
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
    const rise = leaving ? seconds : 0;
    this.#hiss({
      wait,
      seconds,
      volume: 0.4,
      from: first,
      to: last,
      kind: 'bandpass',
      rise,
    });
    this.#tone({ wait, seconds, volume: 0.2, from: first / 3, to: last / 3, rise });
    // The hole closes, or opens.
    this.#tone({
      wait: leaving ? wait + seconds : wait,
      seconds: 0.25,
      volume: 0.45,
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
      this.#hiss({ ...lasts, volume, from: 700, to: 700, kind: 'lowpass', beats });
    }
    // The near one twice, and another further away.
    for (const [part, pitch, volume] of [
      [0.05, 1, 0.42],
      [0.34, 0.98, 0.36],
      [0.66, 1.14, 0.17],
    ] as const) {
      this.#caw(from / 1000 + part * long, pitch, volume);
    }
  }

  /** One crow. Clean, its voice is the one of a duck: what makes it rough is a pitch that is never still. */
  #caw(wait: number, pitch: number, volume: number): void {
    const sound = this.#sound;
    if (!sound) return;
    const note = { wait, seconds: 0.38, rise: 0.05, hold: 0.18, volume };
    const out = this.#fade(note, sound);
    const voice = sound.createOscillator();
    voice.type = 'sawtooth';
    slide(voice.frequency, { ...note, ...bent(390 * pitch) }, sound);
    const tremble = this.#noise(note.seconds, sound);
    const slowly = sound.createBiquadFilter();
    slowly.type = 'lowpass';
    slowly.frequency.value = 90;
    const trembleBy = sound.createGain();
    trembleBy.gain.value = 360;
    tremble.connect(slowly).connect(trembleBy).connect(voice.frequency);
    const breath = this.#noise(note.seconds, sound);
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
    for (const source of [voice, tremble, breath]) this.#play(source, note, sound);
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
  #hiss(note: Note & { kind: BiquadFilterType; beats?: number }): void {
    const sound = this.#sound;
    if (!sound) return;
    const air = this.#noise(note.seconds, sound);
    const filter = sound.createBiquadFilter();
    filter.type = note.kind;
    slide(filter.frequency, note, sound);
    air.connect(filter);
    const beaten = note.beats ? filter.connect(this.#shaken(note.beats, note, sound)) : filter;
    beaten.connect(this.#fade(note, sound));
    this.#play(air, note, sound);
  }

  #noise(seconds: number, sound: AudioContext): AudioBufferSourceNode {
    const noise = sound.createBuffer(1, Math.ceil(sound.sampleRate * seconds), sound.sampleRate);
    const samples = noise.getChannelData(0);
    // With fewer samples, as in some headphones without a cable, more of the noise is in what is heard.
    const loud = Math.sqrt(sound.sampleRate / 48_000);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * loud;
    const air = sound.createBufferSource();
    air.buffer = noise;
    return air;
  }

  /** What goes through it is louder and softer this many times in a second. */
  #shaken(times: number, note: Timing, sound: AudioContext): GainNode {
    const level = sound.createGain();
    level.gain.value = 0.62;
    const depth = sound.createGain();
    depth.gain.value = 0.38;
    const shake = sound.createOscillator();
    shake.frequency.value = times;
    shake.connect(depth).connect(level.gain);
    this.#play(shake, note, sound);
    return level;
  }

  #fade({ wait, seconds, volume, rise = 0, hold = 0 }: Timing, sound: AudioContext): GainNode {
    const start = sound.currentTime + wait;
    const loud = sound.createGain();
    const NOTHING = 0.001;
    loud.gain.setValueAtTime(rise ? NOTHING : volume, start);
    if (rise && !hold) loud.gain.exponentialRampToValueAtTime(volume, start + rise);
    if (hold) {
      loud.gain.linearRampToValueAtTime(volume, start + rise);
      loud.gain.linearRampToValueAtTime(volume * 0.8, start + rise + hold);
    }
    if (rise < seconds) loud.gain.exponentialRampToValueAtTime(NOTHING, start + seconds);
    if (this.#out) loud.connect(this.#out);
    return loud;
  }

  #play(source: AudioScheduledSourceNode, { wait, seconds }: Timing, sound: AudioContext): void {
    source.start(sound.currentTime + wait);
    source.stop(sound.currentTime + wait + seconds);
    // Now, and not before: one that did not start cannot be stopped.
    this.#playing.add(source);
    source.addEventListener('ended', () => this.#playing.delete(source));
  }
}

/** In seconds. */
interface Timing {
  readonly wait: number;
  readonly seconds: number;
  readonly volume: number;
  /** How long it takes to be at its volume. Without it, it is loud at once. */
  readonly rise?: number;
  /** How long it stays loud after that, going down to 80%. With it, it also opens evenly, and not at the last moment. */
  readonly hold?: number;
}

/** From one pitch to another, in hertz. */
interface Note extends Timing {
  readonly from: number;
  /** Through this one, when it is at its volume. */
  readonly top?: number;
  readonly to: number;
}

function slide(
  pitch: AudioParam,
  { wait, seconds, rise = 0, from, top, to }: Note,
  sound: AudioContext,
): void {
  const start = sound.currentTime + wait;
  pitch.setValueAtTime(from, start);
  if (top) pitch.exponentialRampToValueAtTime(top, start + rise);
  pitch.exponentialRampToValueAtTime(to, start + seconds);
}

/** Up to this pitch and down again, as a voice does. */
function bent(top: number): Pick<Note, 'from' | 'top' | 'to'> {
  return { from: top * 0.86, top, to: top * 0.84 };
}

/** Without sound, all of this can still be seen. */
function openSound(): AudioContext | undefined {
  try {
    return new AudioContext();
  } catch {
    return undefined;
  }
}
