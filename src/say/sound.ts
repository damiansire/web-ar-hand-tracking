import type { WayName } from '../ways/way';
import { crows } from './crows';
import { fire } from './fire';
import { Instrument } from './instrument';
import { lightning } from './lightning';
import { sand } from './sand';
import { smoke } from './smoke';
import { spiral } from './spiral';
import { water } from './water';

/** What is heard in each way of leaving, and of coming back. */
const TURNS: Readonly<Record<WayName, (instrument: Instrument, leaving: boolean) => void>> = {
  smoke,
  crows,
  spiral,
  fire,
  sand,
  lightning,
  water,
};

/** What is heard: the count, for somebody who is out of the picture, and how they leave. */
export class Sounds {
  readonly #instrument: Instrument;

  /** They are heard by the person, unless they go somewhere else. */
  constructor(goTo: (sound: AudioContext) => AudioNode = ({ destination }) => destination) {
    this.#instrument = new Instrument(goTo);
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
    TURNS[way](this.#instrument, leaving);
  }

  /** Ends all sounds, also the ones that were to come: nobody hears a log land when it is not there anymore. */
  hush(): void {
    this.#instrument.hush();
  }

  close(): void {
    this.#instrument.close();
  }

  #beep(pitch: number, seconds: number): void {
    this.#instrument.tone({ wait: 0, seconds, volume: 0.15, from: pitch, to: pitch });
  }
}
