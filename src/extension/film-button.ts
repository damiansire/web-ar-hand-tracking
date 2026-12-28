/** What the buttons say, in each of the things that they do. */
export interface FilmTexts {
  readonly film: string;
  readonly filmHint: string;
  readonly loading: string;
  readonly stopFilm: string;
  readonly noFilm: string;
  readonly saveFilm: string;
}

type Doing = 'nothing' | 'starting' | 'filming' | 'ending' | 'failed';

/** How long it says that nothing was filmed, in milliseconds. */
const FAILED = 4_000;

/** One button films and stops, and another one saves the last film, as many times as they want. */
export class FilmButtons {
  readonly #button: HTMLButtonElement;
  readonly #save: HTMLButtonElement;
  readonly #texts: FilmTexts;
  #doing: Doing = 'nothing';
  #film: Blob | undefined;
  #clock: ReturnType<typeof setInterval> | undefined;
  /** Whether there is something worth filming now. */
  #isOffered = false;

  /** `ask` is told to start, and to stop. */
  constructor(
    button: HTMLButtonElement,
    save: HTMLButtonElement,
    texts: FilmTexts,
    ask: (isOn: boolean) => void,
  ) {
    this.#button = button;
    this.#save = save;
    this.#texts = texts;
    button.title = texts.filmHint;
    save.textContent = texts.saveFilm;
    button.addEventListener('click', () => {
      const isOn = this.#doing !== 'filming';
      this.#show(isOn ? 'starting' : 'ending');
      ask(isOn);
    });
    save.addEventListener('click', () => {
      this.#download();
    });
    this.#show('nothing');
  }

  offer(isOffered: boolean): void {
    this.#isOffered = isOffered;
    this.#hide();
  }

  /** From now on it is filmed. */
  start(): void {
    this.#show('filming');
    const since = Date.now();
    const tick = () => {
      const seconds = Math.floor((Date.now() - since) / 1000);
      this.#button.textContent = `${this.#texts.stopFilm} 0:${String(seconds).padStart(2, '0')}`;
    };
    tick();
    this.#clock = setInterval(tick, 500);
  }

  /** It ended, because the person asked for it or because it was too long. Without a film, the one of before is still there. */
  end(film: Blob | undefined): void {
    this.#film = film ?? this.#film;
    this.#show(film ? 'nothing' : 'failed');
    if (film) return;
    this.#clock = setTimeout(() => {
      this.#show('nothing');
    }, FAILED);
  }

  /** Nobody is going to say how it ended. */
  forget(): void {
    this.#show('nothing');
  }

  #download(): void {
    if (!this.#film) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(this.#film);
    link.download = this.#film.type.startsWith('video/mp4') ? 'vamoose.mp4' : 'vamoose.webm';
    link.click();
    // The browser needs it until it has read all of it, and does not say when.
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 60_000);
  }

  #show(doing: Doing): void {
    clearInterval(this.#clock);
    this.#doing = doing;
    const { film, loading, stopFilm, noFilm } = this.#texts;
    const says = {
      nothing: film,
      starting: loading,
      filming: stopFilm,
      ending: loading,
      failed: noFilm,
    };
    this.#button.textContent = says[doing];
    this.#button.disabled = doing !== 'nothing' && doing !== 'filming';
    this.#button.classList.toggle('filming', doing === 'filming');
    this.#hide();
  }

  #hide(): void {
    this.#button.hidden = !this.#isOffered && this.#doing === 'nothing';
    this.#save.hidden = !this.#film;
  }
}
