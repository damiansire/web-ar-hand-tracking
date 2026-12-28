// Everything that is slow, away from the page of the call: it reads the seal, cuts the person out and paints.
import { capture, sizeOf } from '../room/capture';
import { Cutter } from '../room/cutter';
import { haveSameRatio, sizeToCut, type Size } from '../room/size';
import { SealReader } from '../seal/reader';
import { LogAndSmoke } from '../ways/log-and-smoke';
import { Camera } from './camera';
import type { News, Wish } from './messages';
import { Round, type Tools } from './round';

/** How long the graphics can take to be ready, in milliseconds. After that, they fade. */
const SLOW = 10_000;

/** How often the panel sees the camera, in milliseconds. */
const PREVIEW = { every: 150, width: 480 };

let camera: Camera | undefined;
let isCalm = false;
/** What the panel wants, and whether somebody is already doing it. */
let [isPreviewWanted, isPreviewing] = [false, false];
let opening: Promise<Tools> | undefined;
let round: Round | undefined;
/** The tools take one thing at a time, so a round waits for the one before. */
let running: Promise<void> = Promise.resolve();

/** Of the camera, the last one that the panel knows. */
let shape: Size | undefined;

const tell = (news: News, give: Transferable[] = []) => {
  if ('shape' in news) shape = news.shape;
  self.postMessage(news, { transfer: give });
};

/** The panel looks for a photo that fits, also when the camera gets another shape before anybody can vanish. */
function tellShape(size: Size): void {
  if (!shape || !haveSameRatio(size, shape)) tell({ news: 'camera', shape: size });
}

/** The models are only opened for who is going to use them. */
async function open(camera: Camera): Promise<Tools> {
  const [reader, cutter] = [new SealReader(), new Cutter()];
  const [way] = await Promise.all([openWay(), reader.open(), cutter.open()]);
  return { camera, reader, cutter, way, tell };
}

async function openWay(): Promise<LogAndSmoke | undefined> {
  let way: LogAndSmoke | undefined;
  try {
    way = new LogAndSmoke({ calm: isCalm });
    await way.open(AbortSignal.timeout(SLOW));
    return way;
  } catch (error) {
    way?.close();
    console.info('They fade, without smoke or a log.', error);
    return undefined;
  }
}

async function look(camera: Camera): Promise<void> {
  const frame = await camera.next();
  tellShape(sizeOf(frame));
  frame.close();
}

async function preview(camera: Camera): Promise<void> {
  if (isPreviewing) return;
  isPreviewing = true;
  while (isPreviewWanted) {
    const frame = await camera.next();
    const { width, height } = sizeOf(frame);
    tellShape({ width, height });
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
  const frame = await camera.next();
  // The panel gets a photo of this shape, so it has none to look for.
  shape = sizeOf(frame);
  const size = sizeToCut(shape);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const pencil = canvas.getContext('2d', { willReadFrequently: true });
  pencil?.drawImage(frame, 0, 0, size.width, size.height);
  frame.close();
  tell({ news: 'photo', photo: await canvas.convertToBlob({ type: 'image/png' }), size });
}

async function start(camera: Camera, file: Blob): Promise<void> {
  opening ??= open(camera);
  const [tools, photo] = await Promise.all([opening, openPhoto(file), running]);
  // If it stopped working, they leave without a cut.
  await tools.cutter.keep(await createImageBitmap(photo)).catch(() => undefined);
  round = new Round(photo, tools);
  running = round.run();
  await running;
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
    camera = new Camera(wish.port, () => {
      fail(new Error('The call shows its camera'));
    });
    isCalm = wish.calm;
    return look(camera);
  }
  if (!camera) return undefined;
  if (wish.wish === 'preview') {
    isPreviewWanted = wish.on;
    return preview(camera);
  }
  if (wish.wish === 'photo') return takePhoto(camera);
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
