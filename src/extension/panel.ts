import type { Size } from '../room/size';
import { pickLanguage } from '../say/language';
import { Sounds } from '../say/sound';
import drawing from '../seal/seal.svg?raw';
import { Picker } from '../ways/picker';
import { keepWay, savedWay } from './choice';
import { find } from './find';
import {
  HELLO,
  UNCOVERED,
  type Answered,
  type Frame,
  type News,
  type Question,
  type Wish,
} from './messages';
import { keepPhoto, savedPhoto } from './photo';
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
    readonly press: () => void;
  };
  readonly retake?: boolean;
  readonly privacy?: boolean;
  /** What to do when the question about the photo is answered. */
  readonly answer?: (isSame: boolean) => void;
}

const language = pickLanguage(navigator.languages);
const texts = TEXTS[language];
const [nowPicture, photoPicture] = [find('.now', HTMLElement), find('.photo', HTMLElement)];
const canvas = find('canvas', HTMLCanvasElement);
const image = find('img', HTMLImageElement);
const [main, retake] = [find('.main', HTMLButtonElement), find('.retake', HTMLButtonElement)];
const hide = find('.hide', HTMLButtonElement);
const held = find('progress', HTMLProgressElement);
const picker = new Picker(
  find('.ways', HTMLFieldSetElement),
  { title: texts.waysTitle, ways: texts.ways },
  'smoke',
);
const engine = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
/** They need a click before, and nobody vanishes without one. */
let sounds: Sounds | undefined;
let press: (() => void) | undefined;
let answer: ((isSame: boolean) => void) | undefined;
/** The page of the call can make another panel at any moment. */
const me = crypto.randomUUID();
/** The window with the question is about to be there. */
let isAsking = false;
/** How many times the panel changed: who waits can see that it is about something else now. */
let changes = 0;
/** The person is on their way out of the picture, or already there. */
let isTaking = false;
/** There is a photo, and the seal is looked for. */
let isInRound = false;
let hasFailed = false;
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
retake.textContent = texts.retake;
hide.textContent = texts.hide;

main.addEventListener('click', () => {
  sounds ??= new Sounds();
  press?.();
});
retake.addEventListener('click', () => {
  sounds ??= new Sounds();
  void takePhoto();
});
picker.onChange(() => {
  const { way } = picker;
  ask({ wish: 'way', way });
  // It is only for the next call.
  keepWay(way).catch((error: unknown) => {
    console.warn('The way of leaving was not kept.', error);
  });
});
hide.addEventListener('click', () => {
  tellPage({ hide: true });
});

function show(view: View): void {
  changes++;
  isTaking = false;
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
  press = view.main?.press;
  answer = view.answer;
  retake.hidden = !view.retake;
  find('.privacy', HTMLElement).hidden = !view.privacy;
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

/**
 * The photo of another day, or a new one when there is none for a camera like this. The page of the call may have never
 * seen that room, and it gets it with the photo: so the question is not asked here, where the page can hide the panel
 * and put another button in its place.
 */
async function offerPhoto(shape: Size, otherwise: string): Promise<void> {
  // From now on, what was asked about another shape does not count.
  const change = ++changes;
  const isThere = (await savedPhoto(shape)) !== undefined;
  if (changes !== change) return;
  if (!isThere) {
    askForPhoto(otherwise);
    return;
  }
  endRound();
  const answer = async (isSame: boolean) => {
    const asked = changes;
    // The one that they just saw. A call in another tab can have changed it since this was shown.
    const photo = isSame ? await savedPhoto(shape) : undefined;
    if (changes !== asked) return;
    if (photo) start(photo);
    else void takePhoto();
  };
  show({
    hint: texts.kept,
    now: true,
    main: { text: texts.seePhoto, press: () => void askOutside(shape) },
    retake: true,
    answer: (isSame) => void answer(isSame),
  });
}

async function askOutside({ width, height }: Size): Promise<void> {
  // Who presses twice would take the window away from the first press.
  if (isAsking) return;
  isAsking = true;
  const change = changes;
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id === undefined) throw new Error('No tab');
    const of = { tabId: tab.id };
    const question: Question = { tab: tab.id, panel: me, change, width, height };
    const popup = `question.html?${encodeURIComponent(JSON.stringify(question))}`;
    await chrome.action.setPopup({ ...of, popup });
    // Then the button of the extension does again what it does.
    await chrome.action.openPopup().finally(() => chrome.action.setPopup({ ...of, popup: '' }));
  } catch (error) {
    console.info('The question cannot be asked.', error);
    // Somebody who presses again, slowly, is already looking at it.
    const isOpen = (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length > 0;
    if (!isOpen && changes === change) find('.hint', HTMLElement).textContent = texts.cannotAsk;
  } finally {
    isAsking = false;
  }
}

async function takePhoto(): Promise<void> {
  endRound();
  ask({ wish: 'stop' });
  show({ hint: texts.stepOut, now: true });
  isTaking = true;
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
  hasFailed = true;
  endRound();
  show({ hint: texts.failed });
  // Also when the page already did: hiding it can have been on its way.
  tellPage({ show: true });
  engine.terminate();
}

function hear(news: News): void {
  if (hasFailed) return;
  switch (news.news) {
    case 'preview': {
      const { width, height } = news.picture;
      Object.assign(canvas, { width, height });
      canvas.getContext('2d')?.drawImage(news.picture, 0, 0);
      news.picture.close();
      return;
    }
    case 'camera':
      // Once the seal is looked for, the engine says it in another way. The photo that is being taken is of the new shape.
      if (!isInRound && !isTaking) void offerPhoto(news.shape, texts.first);
      return;
    case 'photo': {
      const { photo, size } = news;
      sounds?.done();
      const accept = () => {
        // It is only for the next call: this one goes on without it.
        keepPhoto(photo, size).catch((error: unknown) => {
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
      show({ hint: texts.gone, seal: true, main: { text: texts.comeBack, press: comeBack } });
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

engine.onmessage = ({ data }: MessageEvent<News>) => {
  hear(data);
};
engine.onerror = () => {
  if (hasFailed) return;
  fail();
  // It could not say goodbye. Before it has a port, the page is told when it gives one.
  if (isConnected) tellPage({ failed: true });
};

window.addEventListener('message', ({ data, source, ports }: MessageEvent<unknown>) => {
  // The page already knows it.
  if (source === parent && data === UNCOVERED && !hasFailed) fail();
  const [port] = ports;
  if (source !== parent || data !== HELLO || !port) return;
  if (hasFailed) {
    tellPage({ failed: true });
    return;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  isConnected = true;
  ask({ wish: 'connect', port, calm }, [port]);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  // Only from another page of the extension: its script inside of the page of the call has no answers to give.
  if (sender.origin !== location.origin) return;
  const { panel, change, isSame } = message as Answered;
  // It can be about something else by now, as the photo for another shape.
  if (panel === me && change === changes) answer?.(isSame);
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
new ResizeObserver(() => {
  const height = document.body.offsetHeight;
  // Nothing, while it is hidden.
  if (height > 0) tellPage({ height });
}).observe(document.body);
