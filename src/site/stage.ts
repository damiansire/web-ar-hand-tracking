import type { Size } from '../room/size';
import { RULE } from '../seal/rule';
import drawing from '../seal/seal.svg?raw';
import type { Look } from '../seal/watch';
import { placeHands } from './place';
import type { Texts } from './texts';

type Scene = 'invite' | 'wait' | 'film' | 'end';

/** The buttons under the video, from the one that helps most. */
const BUTTONS = ['main', 'retake'] as const;
type Button = (typeof BUTTONS)[number];

/** The frame with the camera, and everything that is drawn or said over it. */
export class Stage {
  readonly video: HTMLVideoElement;
  readonly #texts: Texts;
  readonly #root: HTMLElement;
  readonly #ring: SVGElement;
  /** Covers the video with the photo of the room, or with the person leaving it. */
  readonly #cover: HTMLCanvasElement;
  readonly #pencil: CanvasRenderingContext2D;
  /** Paints again the last thing that was on the cover. */
  #repaint: (() => void) | undefined;

  constructor(texts: Texts, on: { start: () => void; off: () => void }) {
    this.#texts = texts;
    this.#root = find(document, '.stage', HTMLElement);
    this.video = find(this.#root, 'video', HTMLVideoElement);
    this.#ring = find(this.#root, '.ring', SVGElement);
    this.#cover = find(this.#root, '.cover', HTMLCanvasElement);
    const pencil = this.#cover.getContext('2d');
    if (!pencil) throw new Error('No canvas');
    this.#pencil = pencil;
    // The browser can lose what was painted, for example when the graphics start again.
    this.#cover.addEventListener('contextrestored', () => {
      if (!this.#cover.hidden) this.#repaint?.();
    });
    find(this.#root, '.drawing', HTMLElement).innerHTML = drawing;

    // Holding Enter would press whatever button comes next.
    this.#root.addEventListener('keydown', (event) => {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    this.#line('.start').addEventListener('click', on.start);
    this.#line('.off').addEventListener('click', on.off);
    this.#card('invite', { start: texts.start });
  }

  wait(line: string): void {
    this.#card('wait', { line });
  }

  /** The camera is off, and why. */
  end(line: string): void {
    this.#card('end', { line, start: this.#texts.again });
  }

  /** The person is on the video. Without its text, a button is not there. */
  film(says: { hint: string } & Partial<Record<Button, string>>): void {
    const hadFocus = this.#hasFocus();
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
    this.#ring.style.setProperty('--x', `${String(x)}px`);
    this.#ring.style.setProperty('--y', `${String(y)}px`);
    this.#ring.style.setProperty('--size', `${String(size * 1.3)}px`);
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

  #card(scene: Scene, says: { line?: string; start?: string }): void {
    const hadFocus = this.#hasFocus();
    this.#say('.line', says.line);
    this.#say('.start', says.start);
    this.#show(scene, hadFocus);
  }

  /** Without a text, the element is not there. */
  #say(selector: string, text: string | undefined): void {
    const element = this.#line(selector);
    element.textContent = text ?? '';
    element.hidden = !text;
  }

  /** Asked before hiding anything: a hidden button loses it. */
  #hasFocus(): boolean {
    return this.#root.contains(document.activeElement);
  }

  #show(scene: Scene, hadFocus: boolean): void {
    this.#root.dataset['scene'] = scene;
    this.#ring.classList.remove('on');
    if (!hadFocus) return;
    // The button that was pressed may be gone, and the keyboard would start again from the top of the page.
    const next = scene === 'film' ? ['.main', '.retake'] : ['.start'];
    const button = next.map((selector) => this.#line(selector)).find(({ hidden }) => !hidden);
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
