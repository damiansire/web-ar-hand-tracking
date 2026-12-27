/** Counts out loud, for somebody who is out of the picture and may not see the screen. */
export class Beeper {
  readonly #sound = openSound();

  tick(): void {
    this.#beep(660, 0.09);
  }

  /** The photo was taken. */
  done(): void {
    this.#beep(990, 0.35);
  }

  close(): void {
    void this.#sound?.close();
  }

  #beep(pitch: number, seconds: number): void {
    if (!this.#sound) return;
    const now = this.#sound.currentTime;
    const volume = this.#sound.createGain();
    volume.gain.setValueAtTime(0.15, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    volume.connect(this.#sound.destination);
    const tone = this.#sound.createOscillator();
    tone.frequency.value = pitch;
    tone.connect(volume);
    tone.start(now);
    tone.stop(now + seconds);
  }
}

/** Without sound, the seconds can still be seen. */
function openSound(): AudioContext | undefined {
  try {
    return new AudioContext();
  } catch {
    return undefined;
  }
}
