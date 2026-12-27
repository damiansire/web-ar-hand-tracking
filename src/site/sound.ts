/** What is heard: the count, for somebody who is out of the picture, and how they leave. */
export class Sounds {
  readonly #sound = openSound();
  /** What is being heard, and what is to be heard later. */
  readonly #playing = new Set<AudioScheduledSourceNode>();

  tick(): void {
    this.#beep(660, 0.09);
  }

  /** The photo was taken. */
  done(): void {
    this.#beep(990, 0.35);
  }

  /** A cloud that comes out at once. */
  smoke(): void {
    this.#hiss({ wait: 0, seconds: 1.1, volume: 0.6, from: 2600, to: 180, kind: 'lowpass' });
  }

  /** The log lands after this many seconds, and jumps a little. */
  log(wait: number): void {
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
    tone.connect(fade(note, sound));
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
    air.connect(filter).connect(fade(note, sound));
    this.#play(air, note, sound);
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
}

function slide(pitch: AudioParam, { wait, seconds, from, to }: Note, sound: AudioContext): void {
  const start = sound.currentTime + wait;
  pitch.setValueAtTime(from, start);
  pitch.exponentialRampToValueAtTime(to, start + seconds);
}

function fade({ wait, seconds, volume }: Note, sound: AudioContext): GainNode {
  const start = sound.currentTime + wait;
  const loud = sound.createGain();
  loud.gain.setValueAtTime(volume, start);
  loud.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  loud.connect(sound.destination);
  return loud;
}

/** Without sound, all of this can still be seen. */
function openSound(): AudioContext | undefined {
  try {
    return new AudioContext();
  } catch {
    return undefined;
  }
}
