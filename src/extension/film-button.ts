/** What the button says, in each of the things that it does. */
export interface FilmTexts {
  readonly film: string;
  readonly filmHint: string;
  readonly loading: string;
  readonly stopFilm: string;
  readonly saveFilm: string;
}

type Doing = 'nothing' | 'starting' | 'filming' | 'ending' | 'saving';

/** One button for all of it: it films, it stops, and it saves what was filmed. */
export class FilmButton {
  readonly #button: HTMLButtonElement;
  readonly #texts: FilmTexts;
  #doing: Doing = 'nothing';
  #film: Blob | undefined;
  #clock: ReturnType<typeof setInterval> | undefined;
  /** Whether there is something worth filming now. */
  #isOffered = false;

  /** `ask` is told to start, and to stop. */
  constructor(button: HTMLButtonElement, texts: FilmTexts, ask: (isOn: boolean) => void) {
    this.#button = button;
    this.#texts = texts;
    button.title = texts.filmHint;
    button.addEventListener('click', () => {
      const wasDoing = this.#doing;
      if (wasDoing === 'saving') {
        this.#save();
        this.#show('nothing');
        return;
      }
      this.#show(wasDoing === 'nothing' ? 'starting' : 'ending');
      ask(wasDoing === 'nothing');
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

  /** It ended, because the person asked for it or because it was too long. */
  end(film: Blob | undefined): void {
    // The one of before can still be saved.
    if (!film && this.#film) return;
    this.#film = film;
    this.#show(film ? 'saving' : 'nothing');
  }

  #save(): void {
    if (!this.#film) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(this.#film);
    link.download = this.#film.type.startsWith('video/mp4') ? 'vanish.mp4' : 'vanish.webm';
    link.click();
    // The browser needs it until it has read all of it, and does not say when.
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 60_000);
    this.#film = undefined;
  }

  #show(doing: Doing): void {
    clearInterval(this.#clock);
    this.#doing = doing;
    const { film, loading, stopFilm, saveFilm } = this.#texts;
    const says = {
      nothing: film,
      starting: loading,
      filming: stopFilm,
      ending: loading,
      saving: saveFilm,
    };
    this.#button.textContent = says[doing];
    this.#button.disabled = doing === 'starting' || doing === 'ending';
    this.#button.classList.toggle('filming', doing === 'filming');
    this.#hide();
  }

  #hide(): void {
    this.#button.hidden = !this.#isOffered && this.#doing === 'nothing';
  }
}
