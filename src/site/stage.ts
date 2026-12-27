import { RULE } from '../seal/rule';
import type { Look } from './watch';
import { placeHands } from './place';
import { WANTED } from './result';
import drawing from './seal.svg?raw';
import type { Texts } from './texts';

type Scene = 'invite' | 'wait' | 'try' | 'end';

/** The frame with the camera, and everything that is drawn or said over it. */
export class Stage {
  readonly video: HTMLVideoElement;
  readonly #texts: Texts;
  readonly #root: HTMLElement;
  readonly #ring: SVGElement;
  readonly #start: HTMLButtonElement;
  readonly #copy: HTMLButtonElement;

  constructor(texts: Texts, on: { start: () => void; giveUp: () => void }) {
    this.#texts = texts;
    this.#root = find(document, '.stage', HTMLElement);
    this.video = find(this.#root, 'video', HTMLVideoElement);
    this.#ring = find(this.#root, '.ring', SVGElement);
    this.#start = find(this.#root, '.start', HTMLButtonElement);
    this.#copy = find(this.#root, '.copy', HTMLButtonElement);
    find(this.#root, '.drawing', HTMLElement).innerHTML = drawing;

    this.#start.addEventListener('click', on.start);
    find(this.#root, '.give-up', HTMLElement).addEventListener('click', on.giveUp);
    this.#copy.addEventListener('click', () => {
      const result = this.#line('.result');
      navigator.clipboard.writeText(result.textContent).then(
        () => {
          this.#copy.textContent = texts.copied;
        },
        // The browser may not let the page copy. Selected, the person can do it.
        () => getSelection()?.selectAllChildren(result),
      );
    });
    this.#card('invite', { start: texts.start });
  }

  wait(line: string): void {
    this.#card('wait', { line });
  }

  /** The person is on the video and can do the seal. */
  try(hint: string): void {
    this.count(0);
    this.hint(hint);
    this.#show('try', this.#hasFocus());
  }

  problem(line: string, result?: string): void {
    this.#card('end', { line, result, start: this.#texts.again });
  }

  end(worked: boolean, result: string): void {
    const { allOut, allOutNext, notOut, notOutNext, again } = this.#texts;
    const line = worked ? allOutNext : notOutNext;
    const headline = worked ? allOut : notOut;
    this.#card('end', { headline, line, result, start: again }, this.#copy);
  }

  hint(line: string): void {
    const hint = this.#line('.hint');
    // Writing the same again would make a screen reader say it ten times per second.
    if (hint.textContent !== line) hint.textContent = line;
  }

  count(outs: number): void {
    this.#line('.count').textContent = this.#texts.count(outs, WANTED);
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

  #card(
    scene: Scene,
    says: { headline?: string; line?: string; result?: string | undefined; start?: string },
    /** What helps most now. After a problem it is trying again, even with a result to copy. */
    main = this.#start,
  ): void {
    const hadFocus = this.#hasFocus();
    for (const [selector, line] of [
      ['.headline', says.headline],
      ['.line', says.line],
      ['.result', says.result],
      ['.start', says.start],
      ['.copy', says.result && this.#texts.copy],
    ] as const) {
      const element = this.#line(selector);
      element.textContent = line ?? '';
      element.hidden = !line;
    }
    for (const button of [this.#start, this.#copy]) {
      button.classList.toggle('quiet', button !== main);
    }
    this.#show(scene, hadFocus);
  }

  /** Asked before hiding anything: a hidden button loses it. */
  #hasFocus(): boolean {
    return this.#root.contains(document.activeElement);
  }

  #show(scene: Scene, hadFocus: boolean): void {
    this.#root.dataset['scene'] = scene;
    this.#ring.classList.remove('on');
    if (!hadFocus) return;
    // The button that was pressed is gone, and the keyboard would start again from the top of the page.
    const next = scene === 'try' ? '.give-up' : '.card button:not([hidden], .quiet)';
    // While it waits there is no button, and the frame keeps the place.
    (this.#root.querySelector<HTMLElement>(next) ?? this.#root).focus();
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
