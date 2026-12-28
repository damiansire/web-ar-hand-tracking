import type { Size } from '../room/size';
import { pickLanguage } from '../say/language';
import { Sounds } from '../say/sound';
import drawing from '../seal/seal.svg?raw';
import { Picker } from '../ways/picker';
import { keepWay, savedWay } from './choice';
import { FilmButton } from './film-button';
import { HELLO, UNCOVERED, type Frame, type News, type Wish } from './messages';
import { watchSize } from './legible';
import { isOff, turnOff } from './off';
import { forgetPhotos, keepPhoto, savedPhoto } from './photo';
import { Attention } from './seen';
import { TEXTS } from './texts';

/** Seconds to get out of the picture. */
const COUNT = 5;

/** What the panel shows at one moment. What is not said here is not there. */
interface View {
  readonly hint: string;
  readonly photo?: Blob;
  /** The camera, as it is now. */
  readonly now?: boolean;
  readonly seal?: boolean;
  /** The choice of how to leave. */
  readonly ways?: boolean;
  readonly main?: {
    readonly text: string;
    readonly press: (click: MouseEvent) => void;
    /** It needs a while with the pointer on it, and the button shows it. */
    readonly isSlow?: boolean;
  };
  readonly retake?: boolean;
  /** For the photo of another day. */
  readonly forget?: boolean;
  readonly privacy?: boolean;
  /** Turning it off would show them. They are also told that they can still be heard. */
  readonly isGone?: boolean;
}

const language = pickLanguage(navigator.languages);
const texts = TEXTS[language];
const [nowPicture, photoPicture] = [find('.now', HTMLElement), find('.photo', HTMLElement)];
const canvas = find('canvas', HTMLCanvasElement);
const image = find('img', HTMLImageElement);
const [main, retake] = [find('.main', HTMLButtonElement), find('.retake', HTMLButtonElement)];
const forget = find('.forget', HTMLButtonElement);
const [off, hide] = [find('.off', HTMLButtonElement), find('.hide', HTMLButtonElement)];
const held = find('progress', HTMLProgressElement);
const attention = new Attention(document.body, main, watchSize());
const picker = new Picker(
  find('.ways', HTMLFieldSetElement),
  { title: texts.waysTitle, ways: texts.ways },
  'smoke',
);
const film = new FilmButton(find('.film', HTMLButtonElement), texts, (isOn) => {
  ask({ wish: 'film', isOn });
});
const engine = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
/** They need a click before, and nobody vanishes without one. */
let sounds: Sounds | undefined;
let press: ((click: MouseEvent) => void) | undefined;
/** How many times the panel changed: who waits can see that it is about something else now. */
let changes = 0;
/** There is a photo, and the seal is looked for. */
let isInRound = false;
/** It failed, or it was turned off: nothing more is done here. */
let isOver = false;
/** The engine has the port of the page of the call. */
let isConnected = false;

document.documentElement.lang = language;
document.title = texts.name;
find('h1', HTMLElement).textContent = texts.name;
find('.drawing', HTMLElement).innerHTML = drawing;
find('.drawing', HTMLElement).ariaLabel = texts.drawing;
find('.privacy', HTMLElement).textContent = texts.privacy;
find('.now figcaption', HTMLElement).textContent = texts.now;
find('.photo figcaption', HTMLElement).textContent = texts.photo;
image.alt = texts.photo;
find('.heard', HTMLElement).textContent = texts.heard;
retake.textContent = texts.retake;
forget.textContent = texts.forget;
off.textContent = texts.turnOff;
hide.textContent = texts.hide;

main.addEventListener('click', (click) => {
  sounds ??= new Sounds();
  press?.(click);
});
retake.addEventListener('click', () => {
  sounds ??= new Sounds();
  void takePhoto();
});
forget.addEventListener('click', () => {
  askForPhoto(texts.first);
  forgetPhotos().catch((error: unknown) => {
    console.warn('The photos are still kept.', error);
    askForPhoto(texts.notForgotten);
  });
});
picker.onChange(() => {
  const { way } = picker;
  ask({ wish: 'way', way });
  // It is only for the next call.
  keepWay(way).catch((error: unknown) => {
    console.warn('The way of leaving was not kept.', error);
  });
});
off.addEventListener('click', () => {
  leave();
  turnOff(true).catch((error: unknown) => {
    console.warn('It is only off in this call.', error);
  });
});
// Also from the panel of another call.
chrome.storage.onChanged.addListener(() => {
  void isOff().then((off) => {
    if (off) leave();
  });
});
hide.addEventListener('click', () => {
  tellPage({ hide: true });
});

function show(view: View): void {
  changes++;
  find('.left-seconds', HTMLElement).hidden = true;
  find('.hint', HTMLElement).textContent = view.hint;
  URL.revokeObjectURL(image.src);
  if (view.photo) image.src = URL.createObjectURL(view.photo);
  photoPicture.hidden = !view.photo;
  nowPicture.hidden = !view.now;
  find('.pictures', HTMLElement).hidden = !view.photo && !view.now;
  find('.drawing', HTMLElement).hidden = !view.seal;
  picker.hidden = !view.ways;
  held.hidden = !view.seal;
  held.value = 0;
  main.textContent = view.main?.text ?? '';
  main.hidden = !view.main;
  main.classList.toggle('slow', view.main?.isSlow ?? false);
  press = view.main?.press;
  if (view.main?.isSlow) attention.start();
  else attention.stop();
  retake.hidden = !view.retake;
  forget.hidden = !view.forget;
  find('.heard', HTMLElement).hidden = !view.isGone;
  find('.privacy', HTMLElement).hidden = !view.privacy;
  off.hidden = view.isGone ?? false;
  film.offer(isInRound);
  ask({ wish: 'preview', on: view.now ?? false });
}

/** For a photo that does not exist yet, or that is of no use. */
function askForPhoto(hint: string): void {
  endRound();
  show({
    hint,
    now: true,
    main: { text: texts.takePhoto, press: () => void takePhoto() },
    privacy: true,
  });
}

/** The one of another day, or a new one when there is none for a camera like this. */
async function offerPhoto(shape: Size, otherwise: string): Promise<void> {
  const change = changes;
  const photo = await savedPhoto(shape);
  if (changes !== change) return;
  if (!photo) {
    askForPhoto(otherwise);
    return;
  }
  endRound();
  show({
    hint: texts.isSame,
    photo,
    now: true,
    main: {
      text: texts.same,
      isSlow: true,
      press: (click) => {
        // From here on the page of the call gets this room, and until now it may have never seen it.
        const why = attention.doubt(click);
        if (why) find('.hint', HTMLElement).textContent = texts[why];
        else start(photo);
      },
    },
    retake: true,
    forget: true,
  });
}

async function takePhoto(): Promise<void> {
  endRound();
  ask({ wish: 'stop' });
  show({ hint: texts.stepOut, now: true });
  const change = changes;
  const seconds = find('.left-seconds', HTMLElement);
  seconds.hidden = false;
  for (let left = COUNT; left > 0; left--) {
    seconds.textContent = String(left);
    sounds?.tick();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (changes !== change) return;
  }
  seconds.hidden = true;
  ask({ wish: 'photo' });
}

/** What was going to be heard belongs to it, as the log that falls. */
function endRound(): void {
  isInRound = false;
  sounds?.hush();
}

function start(photo: Blob): void {
  isInRound = true;
  show({ hint: texts.loading });
  ask({ wish: 'start', photo });
}

function fail(): void {
  isOver = true;
  endRound();
  const startAgain = () => {
    // Another panel comes in its place, if there is a camera.
    show({ hint: texts.noCamera });
    tellPage({ again: true });
  };
  show({ hint: texts.failed, main: { text: texts.again, press: startAgain } });
  film.end(undefined);
  engine.terminate();
}

/** All is off. The page takes the panel away. */
function leave(): void {
  isOver = true;
  engine.terminate();
  tellPage({ off: true });
}

function hear(news: News): void {
  if (isOver) return;
  switch (news.news) {
    case 'preview': {
      const { width, height } = news.picture;
      Object.assign(canvas, { width, height });
      canvas.getContext('2d')?.drawImage(news.picture, 0, 0);
      news.picture.close();
      return;
    }
    case 'filming':
      film.start();
      return;
    case 'film':
      film.end(news.film);
      return;
    case 'camera':
      void offerPhoto(news.shape, texts.first);
      return;
    case 'photo': {
      const { photo, shape } = news;
      sounds?.done();
      const accept = () => {
        // It is only for the next call: this one goes on without it.
        keepPhoto(photo, shape).catch((error: unknown) => {
          console.warn('The photo was not kept.', error);
        });
        start(photo);
      };
      show({
        hint: texts.isEmpty,
        photo,
        main: { text: texts.empty, press: accept },
        retake: true,
      });
      return;
    }
    case 'failed':
      // It already said goodbye to the page. Telling it again could stop the camera that it opens now.
      fail();
      return;
  }
  // What was on its way when the person asked for another photo.
  if (!isInRound) return;
  switch (news.news) {
    case 'looking':
    case 'back':
      show({ hint: texts[news.news], seal: true, ways: true, retake: true });
      return;
    case 'holding':
      // Only this changes: a button that goes away and comes back cannot be pressed.
      find('.hint', HTMLElement).textContent = texts.holding;
      return;
    case 'gone': {
      const comeBack = () => {
        ask({ wish: 'come back' });
      };
      show({
        hint: texts.gone,
        seal: true,
        main: { text: texts.comeBack, press: comeBack },
        isGone: true,
      });
      return;
    }
    case 'held':
      held.value = news.held;
      return;
    case 'loud':
      sounds?.turn(news.way, news.leaving);
      return;
    case 'turned':
      void offerPhoto(news.shape, texts.turned);
  }
}

function ask(wish: Wish, give: Transferable[] = []): void {
  engine.postMessage(wish, give);
}

/** Only about its frame. The page of the call can read it. */
function tellPage(frame: Frame): void {
  parent.postMessage(frame, '*');
}

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`panel.html has no ${selector}`);
  return element;
}

engine.onmessage = ({ data }: MessageEvent<News>) => {
  hear(data);
};
engine.onerror = () => {
  if (isOver) return;
  fail();
  // It could not say goodbye. Before it has a port, the page is told when it gives one.
  if (isConnected) tellPage({ failed: true });
};

window.addEventListener('message', ({ data, source, ports }: MessageEvent<unknown>) => {
  // The page already knows it.
  if (source === parent && data === UNCOVERED && !isOver) fail();
  const [port] = ports;
  if (source !== parent || data !== HELLO || !port) return;
  if (isOver) {
    tellPage({ failed: true });
    return;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  isConnected = true;
  ask({ wish: 'connect', port, calm }, [port]);
});

savedWay().then(
  (way) => {
    if (!way) return;
    picker.way = way;
    ask({ wish: 'way', way });
  },
  (error: unknown) => {
    console.warn('The way of leaving that was kept cannot be read.', error);
  },
);

show({ hint: texts.noCamera });
void isOff().then((off) => {
  if (off) {
    leave();
    return;
  }
  // Not before, or it would be seen for a moment in every call.
  new ResizeObserver(() => {
    const height = document.body.offsetHeight;
    // Nothing, while it is hidden.
    if (height > 0) tellPage({ height });
  }).observe(document.body);
});
