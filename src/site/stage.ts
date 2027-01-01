import type { Size } from '../room/size';
import { RULE } from '../seal/rule';
import drawing from '../seal/seal.svg?raw';
import type { Look } from '../seal/watch';
import type { WayName } from '../ways/way';
import { placeHands } from './place';
import type { Texts } from './texts';

type Scene = 'invite' | 'wait' | 'film' | 'end';

export type FilmStep = 'photo' | 'confirm' | 'loading' | 'seal';
export type BarLayout = 'center' | 'bottom' | 'hud';

/** The buttons under the video, from the one that helps most. */
const BUTTONS = ['main', 'retake'] as const;
type Button = (typeof BUTTONS)[number];

const STEP_ORDER: readonly ('photo' | 'confirm' | 'seal')[] = ['photo', 'confirm', 'seal'];
const PREVIEW_SIZE: Size = { width: 960, height: 540 };

export interface StageHandlers {
  readonly start: () => void;
  readonly off: () => void;
  readonly demoDown: () => void;
  readonly demoUp: () => void;
  readonly demoCancel: () => void;
}

/** The frame with the camera, and everything that is drawn or said over it. */
export class Stage {
  readonly video: HTMLVideoElement;
  readonly #texts: Texts;
  readonly #root: HTMLElement;
  readonly #ring: SVGElement;
  readonly #burst: HTMLElement;
  readonly #start: HTMLElement;
  readonly #demo: HTMLElement;
  /** Covers the video with the photo of the room, or with the person leaving it. */
  readonly #cover: HTMLCanvasElement;
  readonly #pencil: CanvasRenderingContext2D;
  /** Paints again the last thing that was on the cover. */
  #repaint: (() => void) | undefined;

  constructor(texts: Texts, on: StageHandlers) {
    this.#texts = texts;
    this.#root = find(document, '.stage', HTMLElement);
    this.video = find(this.#root, 'video', HTMLVideoElement);
    this.#ring = find(this.#root, '.ring', SVGElement);
    this.#burst = find(this.#root, '.burst', HTMLElement);
    this.#start = find(document, '.start', HTMLElement);
    this.#demo = find(document, '.demo', HTMLElement);
    this.#cover = find(this.#root, '.cover', HTMLCanvasElement);
    const pencil = this.#cover.getContext('2d');
    if (!pencil) throw new Error('No canvas');
    this.#pencil = pencil;
    // The browser can lose what was painted, for example when the graphics start again.
    this.#cover.addEventListener('contextrestored', () => {
      if (!this.#cover.hidden) this.#repaint?.();
    });
    find(this.#root, '.drawing', HTMLElement).innerHTML = drawing;

    for (const key of STEP_ORDER) {
      const pill = this.#root.querySelector<HTMLElement>(`[data-step-item="${key}"]`);
      if (pill) pill.textContent = texts.steps[key];
    }

    // Holding Enter would press whatever button comes next.
    this.#root.addEventListener('keydown', (event) => {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    this.#start.addEventListener('click', on.start);
    this.#line('.off').addEventListener('click', on.off);

    const demo = this.#demo;
    demo.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      on.demoDown();
    });
    demo.addEventListener('pointerup', on.demoUp);
    demo.addEventListener('pointerleave', on.demoCancel);
    demo.addEventListener('pointercancel', on.demoCancel);
    demo.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        on.demoDown();
      }
    });
    demo.addEventListener('keyup', (event) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        on.demoUp();
      }
    });
    demo.addEventListener('blur', on.demoCancel);

    // Let visitors click or hold directly on the illustrated character in the preview stage.
    this.#cover.addEventListener('pointerdown', (event) => {
      if (this.scene !== 'invite' || event.button !== 0) return;
      on.demoDown();
    });
    this.#cover.addEventListener('pointerup', () => {
      if (this.scene !== 'invite') return;
      on.demoUp();
    });
    this.#cover.addEventListener('pointerleave', () => {
      if (this.scene !== 'invite') return;
      on.demoCancel();
    });
    this.#cover.addEventListener('pointercancel', () => {
      if (this.scene !== 'invite') return;
      on.demoCancel();
    });

    this.#card('invite', {
      demo: texts.previewVanish,
      start: texts.start,
    });
  }

  get scene(): Scene {
    const current = this.#root.dataset['scene'];
    if (current === 'wait' || current === 'film' || current === 'end') return current;
    return 'invite';
  }

  /** Syncs the document accent palette to the active effect. */
  setWay(way: WayName): void {
    document.documentElement.dataset['way'] = way;
  }

  /** Flashes radial anime speed lines at the edges when a preview effect fires. */
  flashBurst(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.#burst.classList.remove('is-bursting');
    // Reading layout forces a reflow so rapid effect switches restart the burst animation.
    this.#burst.getBoundingClientRect();
    this.#burst.classList.add('is-bursting');
  }

  /** Updates the interactive preview button copy while in the invite scene. */
  setDemoButton(text: string | undefined): void {
    if (this.scene !== 'invite') return;
    this.#set(this.#demo, text);
  }

  wait(line: string): void {
    this.#clearFilmState();
    this.#card('wait', { line });
  }

  /** The camera is off, and why. */
  end(line: string): void {
    this.#clearFilmState();
    this.#card('end', { line, start: this.#texts.again });
  }

  /** The person is on the video. Without its text, a button is not there. */
  film(
    says: {
      hint: string;
      step?: FilmStep | undefined;
      layout?: BarLayout | undefined;
    } & Partial<Record<Button, string>>,
  ): void {
    const hadFocus = this.#hasFocus();
    const step = says.step ?? 'seal';
    const layout = says.layout ?? 'hud';
    this.#root.dataset['step'] = step;
    this.#root.dataset['bar'] = layout;
    document.documentElement.dataset['step'] = step;
    this.#updateStepper(step);
    this.hint(says.hint);
    for (const button of BUTTONS) this.#say(`.${button}`, says[button]);
    this.#show('film', hadFocus);
  }

  hint(line: string): void {
    const hint = this.#line('.hint');
    // Writing the same again would make a screen reader say it ten times per second.
    if (hint.textContent !== line) hint.textContent = line;
  }

  /** Which button under the video is pressed first. Fails when `signal` stops the waiting. */
  press(signal: AbortSignal): Promise<Button> {
    return new Promise((resolve, reject) => {
      const pressed = new AbortController();
      const stop = () => {
        pressed.abort();
        reject(new Error('Nobody waits for a button anymore'));
      };
      if (signal.aborted) {
        stop();
        return;
      }
      signal.addEventListener('abort', stop, { signal: pressed.signal });
      for (const button of BUTTONS) {
        const press = () => {
          pressed.abort();
          resolve(button);
        };
        this.#line(`.${button}`).addEventListener('click', press, { signal: pressed.signal });
      }
    });
  }

  /** The seconds that are left, over the video. Without them, it is over. */
  countDown(left?: number): void {
    this.#say('.left-seconds', left === undefined ? undefined : String(left));
  }

  /** Covers the video with a picture. Without it, the video is seen again. */
  show(picture?: ImageBitmap): void {
    this.#cover.hidden = !picture;
    if (!picture) return;
    this.paint(picture, (pencil) => {
      pencil.drawImage(picture, 0, 0);
    });
  }

  /** Covers the video with what `draw` paints, at this size. */
  paint({ width, height }: Size, draw: (pencil: CanvasRenderingContext2D) => void): void {
    // Giving it a size, even the same one, erases it.
    if (this.#cover.width !== width) this.#cover.width = width;
    if (this.#cover.height !== height) this.#cover.height = height;
    this.#repaint = () => {
      draw(this.#pencil);
    };
    this.#repaint();
    this.#cover.hidden = false;
  }

  /** Draws the closing circle around the illustrated preview hands (unmirrored). */
  demoRing(
    hands: { readonly x: number; readonly y: number; readonly size: number },
    held: number,
    fired: boolean,
  ): void {
    if (held <= 0) {
      this.#ring.classList.remove('on');
      return;
    }
    const width = this.#cover.clientWidth;
    const height = this.#cover.clientHeight;
    if (width === 0 || height === 0) return;
    const scale = Math.max(width / PREVIEW_SIZE.width, height / PREVIEW_SIZE.height);
    const x = width / 2 + (hands.x - 0.5) * PREVIEW_SIZE.width * scale;
    const y = height / 2 + (hands.y - 0.5) * PREVIEW_SIZE.height * scale;
    const size = hands.size * PREVIEW_SIZE.width * scale;
    this.#drawRing(x, y, size * 1.15, held, fired);
  }

  /** Closes a circle around the hands while the seal is held. */
  ring({ held, fired, hands, score }: Look): void {
    if (held === 0) {
      this.#ring.classList.remove('on');
      return;
    }
    // A miss that is forgiven does not know where the hands are: the circle waits where it was.
    if (score < RULE.stay) return;
    const { videoWidth: width, videoHeight: height } = this.video;
    const frame = { width: this.video.clientWidth, height: this.video.clientHeight };
    const { x, y, size } = placeHands(hands, { width, height }, frame);
    this.#drawRing(x, y, size * 1.3, held, fired);
  }

  #drawRing(x: number, y: number, size: number, held: number, fired: boolean): void {
    this.#ring.style.setProperty('--x', `${String(x)}px`);
    this.#ring.style.setProperty('--y', `${String(y)}px`);
    this.#ring.style.setProperty('--size', `${String(size)}px`);
    this.#ring.style.setProperty('--held', String(held));
    // Reading the size makes the browser put it there now, before it starts to follow the hands.
    this.#ring.getBoundingClientRect();
    this.#ring.classList.toggle('on', !fired);
    if (!fired || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.#ring.animate(
      [
        { opacity: 1, scale: 1 },
        { opacity: 0, scale: 1.7 },
      ],
      { duration: 450, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    );
  }

  #updateStepper(step: FilmStep): void {
    const activeIndex = step === 'loading' ? 2 : STEP_ORDER.indexOf(step);
    STEP_ORDER.forEach((key, index) => {
      const pill = this.#root.querySelector<HTMLElement>(`[data-step-item="${key}"]`);
      if (!pill) return;
      pill.dataset['state'] =
        index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'todo';
    });
  }

  #clearFilmState(): void {
    delete this.#root.dataset['step'];
    delete this.#root.dataset['bar'];
    delete document.documentElement.dataset['step'];
  }

  #card(scene: Scene, says: { line?: string; demo?: string; start?: string }): void {
    const hadFocus = this.#hasFocus();
    this.#say('.line', says.line);
    this.#set(this.#demo, says.demo);
    this.#set(this.#start, says.start);
    this.#show(scene, hadFocus);
  }

  /** Without a text, the element is not there. */
  #say(selector: string, text: string | undefined): void {
    this.#set(this.#line(selector), text);
  }

  #set(element: HTMLElement, text: string | undefined): void {
    element.textContent = text ?? '';
    element.hidden = !text;
  }

  /** Asked before hiding anything: a hidden button loses it. */
  #hasFocus(): boolean {
    return this.#root.contains(document.activeElement) || document.activeElement === this.#start;
  }

  #show(scene: Scene, hadFocus: boolean): void {
    this.#root.dataset['scene'] = scene;
    document.documentElement.dataset['scene'] = scene;
    this.#ring.classList.remove('on');
    if (!hadFocus) return;
    // The button that was pressed may be gone, and the keyboard would start again from the top of the page.
    const button =
      scene === 'film'
        ? ['.main', '.retake'].map((selector) => this.#line(selector)).find(({ hidden }) => !hidden)
        : this.#start.hidden
          ? undefined
          : this.#start;
    // While it waits there is no button, and the frame keeps the place. Never the one that turns all off.
    (button ?? this.#root).focus();
  }

  #line(selector: string): HTMLElement {
    return find(this.#root, selector, HTMLElement);
  }
}

function find<T extends Element>(root: ParentNode, selector: string, type: new () => T): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`index.html has no ${selector}`);
  return element;
}
