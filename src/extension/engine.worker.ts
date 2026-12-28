// Everything that is slow, away from the page of the call: it reads the seal, cuts the person out and paints.
import { capture, sizeOf } from '../room/capture';
import { Cutter } from '../room/cutter';
import { sizeToCut } from '../room/size';
import { SealReader } from '../seal/reader';
import type { WayName } from '../ways/way';
import { Ways } from '../ways/ways';
import { Camera } from './camera';
import type { News, Wish } from './messages';
import { Round, type Tools } from './round';

/** How often the panel sees the camera, in milliseconds. */
const PREVIEW = { every: 150, width: 480 };

let camera: Camera | undefined;
let ways: Ways | undefined;
let way: WayName = 'smoke';
/** What the panel wants, and whether somebody is already doing it. */
let [isPreviewWanted, isPreviewing] = [false, false];
let opening: Promise<Tools> | undefined;
let round: Round | undefined;
/** The tools take one thing at a time, so a round waits for the one before. */
let running: Promise<void> = Promise.resolve();

const tell = (news: News, give: Transferable[] = []) => {
  self.postMessage(news, { transfer: give });
};

/** The models are only opened for who is going to use them. */
async function open(camera: Camera): Promise<Tools> {
  const [reader, cutter] = [new SealReader(), new Cutter()];
  await Promise.all([reader.open(), cutter.open()]);
  return { camera, reader, cutter, tell };
}

async function meet(camera: Camera): Promise<void> {
  const frame = await camera.next();
  tell({ news: 'camera', shape: sizeOf(frame) });
  frame.close();
}

async function preview(camera: Camera): Promise<void> {
  if (isPreviewing) return;
  isPreviewing = true;
  while (isPreviewWanted) {
    const frame = await camera.next();
    const { width, height } = sizeOf(frame);
    const small = {
      width: PREVIEW.width,
      height: Math.round((PREVIEW.width * height) / width),
    };
    const picture = await capture(frame, small);
    frame.close();
    tell({ news: 'preview', picture }, [picture]);
    await new Promise((resolve) => setTimeout(resolve, PREVIEW.every));
  }
  isPreviewing = false;
}

async function takePhoto(camera: Camera): Promise<void> {
  opening ??= open(camera);
  // Whoever takes a photo waits for it, and whatever fails there is told later.
  opening.catch(() => undefined);
  void ways?.open(way);
  const frame = await camera.next();
  const shape = sizeOf(frame);
  const { width, height } = sizeToCut(shape);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d', { willReadFrequently: true })?.drawImage(frame, 0, 0, width, height);
  frame.close();
  tell({ news: 'photo', photo: await canvas.convertToBlob({ type: 'image/png' }), shape });
}

async function start(camera: Camera, file: Blob): Promise<void> {
  opening ??= open(camera);
  const chosen = ways?.open(way);
  const [tools, photo] = await Promise.all([opening, openPhoto(file), running]);
  // If it stopped working, they leave without a cut.
  await tools.cutter.keep(await createImageBitmap(photo)).catch(() => undefined);
  round = new Round(photo, tools, await chosen);
  // It could have changed while all of this got ready.
  void choose(way);
  running = round.run();
  await running;
}

async function choose(name: WayName): Promise<void> {
  way = name;
  if (!round) return;
  const opened = await ways?.open(name);
  if (name === way) round.use(opened);
}

async function openPhoto(file: Blob): Promise<ImageBitmap> {
  const picture = await createImageBitmap(file);
  // It hides whoever is gone, so it cannot be lost with the graphics.
  const photo = await capture(picture);
  picture.close();
  return photo;
}

/** The call goes on with its camera as it is. Another one starts when the call opens the camera again. */
function fail(error: unknown): void {
  if (!camera) return;
  console.warn('The engine stopped.', error);
  round?.close();
  camera.close();
  camera = undefined;
  isPreviewWanted = false;
  tell({ news: 'failed' });
}

function grant(wish: Wish): Promise<void> | undefined {
  if (wish.wish === 'connect') {
    camera = new Camera(wish.port, {
      lose: () => {
        fail(new Error('The call shows its camera'));
      },
      filming: () => {
        tell({ news: 'filming' });
      },
      filmed: (film) => {
        tell({ news: 'film', film });
      },
    });
    ways = new Ways({ calm: wish.calm });
    return meet(camera);
  }
  if (wish.wish === 'way') return choose(wish.way);
  if (!camera) return undefined;
  if (wish.wish === 'preview') {
    isPreviewWanted = wish.on;
    return preview(camera);
  }
  if (wish.wish === 'photo') return takePhoto(camera);
  if (wish.wish === 'film') {
    camera.film(wish.isOn);
    return undefined;
  }
  if (wish.wish === 'start') return start(camera, wish.photo);
  if (wish.wish === 'stop') round?.close();
  else round?.comeBack();
  return undefined;
}

// Also what fails while it paints, when nobody is waiting for it.
self.addEventListener('unhandledrejection', ({ reason }) => {
  fail(reason);
});

self.onmessage = ({ data }: MessageEvent<Wish>) => {
  grant(data)?.catch(fail);
};
