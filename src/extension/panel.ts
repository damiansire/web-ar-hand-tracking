import type { Size } from '../room/size';
import { pickLanguage } from '../say/language';
import { Sounds } from '../say/sound';
import drawing from '../seal/seal.svg?raw';
import { CameraMatchPicker } from '../ways/camera-match-picker';
import { Picker } from '../ways/picker';
import { keepCameraMatch, keepWay, savedCameraMatch, savedWay } from './choice';
import { FilmButtons } from './film-button';
import { find } from './find';
import {
  HELLO,
  UNCOVERED,
  type Answered,
  type Frame,
  type News,
  type Question,
  type Turn,
  type Wish,
} from './messages';
import { isOff, turnOff } from './off';
import { forgetPhotos, keepPhoto, savedPhoto } from './photo';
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
  /** For the photo of another day. */
  readonly forget?: boolean;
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
const forget = find('.forget', HTMLButtonElement);
const [off, hide] = [find('.off', HTMLButtonElement), find('.hide', HTMLButtonElement)];
const held = find('progress', HTMLProgressElement);
const keys = find('.keys', HTMLElement);
const picker = new Picker(
  find('.ways', HTMLFieldSetElement),
  { title: texts.waysTitle, ways: texts.ways },
  'smoke',
);
const cameraMatch = new CameraMatchPicker(
  find('.camera-match', HTMLDetailsElement),
  texts.cameraMatch,
);
const film = new FilmButtons(
  find('.film', HTMLButtonElement),
  find('.save', HTMLButtonElement),
  texts,
  (isOn) => {
    ask({ wish: 'film', isOn });
  },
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
/** Everything is ready, and they can leave. */
let canTurn = false;
/** The call does not see them, and turning it off would show them. They are also told that they can still be heard. */
let isGone = false;
/** It failed, or it was turned off: nothing more is done here. */
let isOver = false;
/** The engine has the port of the page of the call. */
let isConnected = false;
/** The answer when this opens. After that, whoever turns it off is heard. */
const startsOff = isOff();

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

main.addEventListener('click', () => {
  sounds ??= new Sounds();
  press?.();
});
retake.addEventListener('click', () => {
  sounds ??= new Sounds();
  void takePhoto();
});
forget.addEventListener('click', () => {
  const change = changes;
  const tell = (hint: string) => {
    // By then the panel can be about something else, as a failure.
    if (changes === change) askForPhoto(hint);
  };
  forgetPhotos().then(
    () => {
      tell(texts.first);
    },
    (error: unknown) => {
      console.warn('The photos are still kept.', error);
      tell(texts.notForgotten);
    },
  );
});
picker.onChange(() => {
  const { way } = picker;
  ask({ wish: 'way', way });
  // It is only for the next call.
  keepWay(way).catch((error: unknown) => {
    console.warn('The way of leaving was not kept.', error);
  });
});
cameraMatch.onChange(() => {
  const settings = cameraMatch.value;
  ask({ wish: 'cameraMatch', settings });
  // It is only for the next call.
  keepCameraMatch(settings).catch((error: unknown) => {
    console.warn('The camera-match setting was not kept.', error);
  });
});
off.addEventListener('click', () => {
  turnOff(true)
    .catch((error: unknown) => {
      console.warn('It is only off in this call.', error);
    })
    // Not before: this page goes away with it, and nothing could be kept.
    .finally(() => {
      leave();
    });
});
chrome.storage.onChanged.addListener(() => void leaveIfOff());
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
  cameraMatch.hidden = !view.ways;
  keys.hidden = !view.seal || !keys.textContent;
  held.hidden = !view.seal;
  held.value = 0;
  main.textContent = view.main?.text ?? '';
  main.hidden = !view.main;
  press = view.main?.press;
  answer = view.answer;
  retake.hidden = !view.retake;
  forget.hidden = !view.forget;
  find('.heard', HTMLElement).hidden = !isGone;
  find('.privacy', HTMLElement).hidden = !view.privacy;
  off.hidden = isGone;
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
    forget: true,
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
  isInRound = canTurn = isGone = false;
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
    // While they were gone, it can have been turned off in another call. That panel would go away at once.
    turnOff(false)
      .catch((error: unknown) => {
        console.warn('It cannot be turned on.', error);
      })
      .finally(() => {
        tellPage({ again: true });
      });
  };
  show({ hint: texts.failed, main: { text: texts.again, press: startAgain } });
  // Also when the page already did: hiding it can have been on its way.
  tellPage({ show: true });
  film.forget();
  engine.terminate();
}

/** All is off. The page takes the panel away. */
function leave(isEarly = false): void {
  isOver = true;
  engine.terminate();
  tellPage({ off: true, isEarly });
}

/** It can be turned off in the panel of another call. Whoever is gone in this one stays gone until they come back. */
async function leaveIfOff(): Promise<void> {
  if ((await isOff()) && !isGone) leave();
}

/** The keys were pressed. They work also when the panel is hidden, and in the tab where they are pressed. */
async function turnIfHere({ turnIn }: Turn): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (isOver || tab?.id !== turnIn) return;
  if (canTurn) ask({ wish: 'turn' });
  // Without a photo nobody can leave, nor while it gets ready, and whoever hid the panel does not know what is missing.
  else tellPage({ show: true });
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
      canTurn = true;
      isGone = false;
      show({ hint: texts[news.news], seal: true, ways: true, retake: true });
      void leaveIfOff();
      return;
    case 'holding':
      // Only this changes: a button that goes away and comes back cannot be pressed.
      find('.hint', HTMLElement).textContent = texts.holding;
      return;
    case 'gone': {
      const comeBack = () => {
        ask({ wish: 'come back' });
      };
      isGone = true;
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
      isGone = false;
      void offerPhoto(news.shape, texts.turned);
      void leaveIfOff();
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
  void startsOff.then((off) => {
    // Before this is known, nothing looks at the camera. If it is off, this panel goes away.
    if (off) return;
    if (isOver) {
      tellPage({ failed: true });
      return;
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    isConnected = true;
    ask({ wish: 'connect', port, calm }, [port]);
  });
});

chrome.runtime.onMessage.addListener((message, sender) => {
  // Only from another part of the extension, and its script inside of the page of the call is not one: it has nothing to
  // say here. Its background has no origin, only an address.
  if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  // What the button says to that script gets here too, and it is a word.
  if (typeof message !== 'object' || !message) return;
  if ('turnIn' in message) {
    void turnIfHere(message as Turn);
    return;
  }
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
savedCameraMatch().then(
  (settings) => {
    if (!settings) return;
    cameraMatch.value = settings;
    ask({ wish: 'cameraMatch', settings });
  },
  (error: unknown) => {
    console.warn('The camera-match setting that was kept cannot be read.', error);
  },
);

chrome.commands.getAll().then(
  (all) => {
    const shortcut = all.find(({ name }) => name === 'turn')?.shortcut;
    if (shortcut) keys.textContent = texts.keys(shortcut);
  },
  (error: unknown) => {
    console.warn('The keys are not known.', error);
  },
);

show({ hint: texts.noCamera });
void startsOff.then((off) => {
  if (off) {
    leave(true);
    return;
  }
  // Not before, or it would be seen for a moment in every call.
  new ResizeObserver(() => {
    const height = document.body.offsetHeight;
    // Nothing, while it is hidden.
    if (height > 0) tellPage({ height });
  }).observe(document.body);
});
