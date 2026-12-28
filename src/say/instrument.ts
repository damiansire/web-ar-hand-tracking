/** Makes noises and tones at the moment, with nothing recorded. In a browser without sound it does nothing. */
export class Instrument {
  readonly #sound = openSound();
  readonly #out: AudioNode | undefined;
  /** What is being heard, and what is to be heard later. */
  readonly #playing = new Set<AudioScheduledSourceNode>();

  constructor(goTo: (sound: AudioContext) => AudioNode) {
    if (this.#sound) this.#out = goTo(this.#sound);
  }

  tone(note: Note): void {
    this.make(note, (sound, out) => {
      const tone = sound.createOscillator();
      slide(tone.frequency, note, sound);
      tone.connect(out);
      return [tone];
    });
  }

  /**
   * Air, or the noise of two things that touch: `from`, `top` and `to` are what the filter lets through. With `beats` it
   * is louder and softer that many times in a second.
   */
  hiss(note: Note & { readonly kind: BiquadFilterType; readonly beats?: number }): void {
    this.make(note, (sound, out) => {
      const air = noise(note.seconds, sound);
      const filter = sound.createBiquadFilter();
      filter.type = note.kind;
      slide(filter.frequency, note, sound);
      air.connect(filter);
      if (!note.beats) {
        filter.connect(out);
        return [air];
      }
      const { level, shake } = shaken(note.beats, sound);
      filter.connect(level).connect(out);
      return [shake, air];
    });
  }

  /**
   * Anything else. `build` joins its parts to `out`, which has the volume of the note, and gives all that makes a sound
   * or shakes another part. It does not start them: what it does not give is never heard.
   */
  make(
    note: Timing,
    build: (sound: AudioContext, out: AudioNode) => readonly AudioScheduledSourceNode[],
  ): void {
    const sound = this.#sound;
    if (!sound) return;
    const out = sound.createGain();
    if (this.#out) out.connect(this.#out);
    const sources = build(sound, out);
    // Not before: making a noise takes some milliseconds, and it would start after its volume.
    fade(out.gain, note, sound);
    for (const source of sources) this.#play(source, note, sound);
  }

  /** Ends all sounds, also the ones that were to come: nobody hears a log land when it is not there anymore. */
  hush(): void {
    for (const source of this.#playing) source.stop();
    this.#playing.clear();
  }

  close(): void {
    void this.#sound?.close();
  }

  #play(source: AudioScheduledSourceNode, { wait, seconds }: Timing, sound: AudioContext): void {
    source.start(sound.currentTime + wait);
    source.stop(sound.currentTime + wait + seconds);
    // Now, and not before: one that did not start cannot be stopped.
    this.#playing.add(source);
    source.addEventListener('ended', () => this.#playing.delete(source));
  }
}

/** In seconds, and the times of what is painted are in milliseconds. */
export interface Timing {
  readonly wait: number;
  readonly seconds: number;
  readonly volume: number;
  /** How long it takes to be at its volume. Without it, it is loud at once. */
  readonly rise?: number;
  /**
   * How long it stays loud after that, going down to 80%. With it, it also opens evenly, and not at the last moment, and
   * both together are shorter than all of it.
   */
  readonly hold?: number;
}

/** From one pitch to another, in hertz. None of them can be 0. */
export interface Note extends Timing {
  readonly from: number;
  /** Through this one, when it is at its volume. */
  readonly top?: number;
  readonly to: number;
}

function fade(
  loud: AudioParam,
  { wait, seconds, volume, rise = 0, hold = 0 }: Timing,
  sound: AudioContext,
): void {
  const start = sound.currentTime + wait;
  const NOTHING = 0.001;
  loud.setValueAtTime(rise ? NOTHING : volume, start);
  if (rise && !hold) loud.exponentialRampToValueAtTime(volume, start + rise);
  if (hold) {
    loud.linearRampToValueAtTime(volume, start + rise);
    loud.linearRampToValueAtTime(volume * 0.8, start + rise + hold);
  }
  if (rise < seconds) loud.exponentialRampToValueAtTime(NOTHING, start + seconds);
}

/** Takes a pitch, or what a filter lets through, from one place to the other. */
export function slide(
  pitch: AudioParam,
  { wait, seconds, rise = 0, from, top, to }: Note,
  sound: AudioContext,
): void {
  const start = sound.currentTime + wait;
  pitch.setValueAtTime(from, start);
  if (top) pitch.exponentialRampToValueAtTime(top, start + rise);
  pitch.exponentialRampToValueAtTime(to, start + seconds);
}

/** Only air, for what `make` builds: all pitches at once, as loud at any rate of the computer. */
export function noise(seconds: number, sound: AudioContext): AudioBufferSourceNode {
  const buffer = sound.createBuffer(1, Math.ceil(sound.sampleRate * seconds), sound.sampleRate);
  const samples = buffer.getChannelData(0);
  // With fewer samples, as in some headphones without a cable, more of the noise is in what is heard.
  const loud = Math.sqrt(sound.sampleRate / 48_000);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * loud;
  const air = sound.createBufferSource();
  air.buffer = buffer;
  return air;
}

/** What goes through `level` is louder and softer this many times in a second. */
function shaken(times: number, sound: AudioContext): { level: GainNode; shake: OscillatorNode } {
  const level = sound.createGain();
  level.gain.value = 0.62;
  const depth = sound.createGain();
  depth.gain.value = 0.38;
  const shake = sound.createOscillator();
  shake.frequency.value = times;
  shake.connect(depth).connect(level.gain);
  return { level, shake };
}

function openSound(): AudioContext | undefined {
  try {
    return new AudioContext();
  } catch {
    return undefined;
  }
}
