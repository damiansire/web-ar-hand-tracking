import { CutAhead, throwAway } from '../room/ahead';
import { Cutter } from '../room/cutter';
import { glance } from '../room/capture';
import { Vanish } from '../room/vanish';
import { SealReader } from '../seal/reader';
import { FALL } from '../ways/log';
import { LogAndSmoke } from '../ways/log-and-smoke';
import { CameraError, closeCamera, openCamera, showCamera, wentOff } from './camera';
import { takePhoto } from './photo';
import { Sounds } from './sound';
import type { Stage } from './stage';
import type { Texts } from './texts';
import { watchVideo } from './watch';

/** How long a cut can be waited for once the seal is done, in milliseconds. After that, they leave without. */
const LATE = 1500;

/** How long the graphics can take to be ready, in milliseconds. They start before the photo is taken. */
const SLOW = 10_000;

/** One trial, from asking for the camera until it is off again. `off` ends it early. */
export async function runTrial(stage: Stage, texts: Texts, off: AbortSignal): Promise<void> {
  const stop = new AbortController();
  const end = () => {
    stop.abort();
  };
  off.addEventListener('abort', end);
  // Here, and not when it is needed: some browsers only let a click start a sound.
  const sounds = new Sounds();
  const reader = new SealReader();
  const cutter = new Cutter();
  // Whatever was waiting for them fails at once, so nobody waits for a model that nobody wants.
  stop.signal.addEventListener('abort', () => {
    reader.close();
    cutter.close();
  });
  const openingWay = openWay(stop.signal);
  let camera: MediaStream | undefined;
  let failure: unknown;

  try {
    // Together with the question of the camera, because it is the slow part and the person is busy.
    const opening = Promise.all([reader.open(), cutter.open()]);
    opening.catch(() => undefined);
    stage.wait(texts.askingCamera);
    camera = await openCamera();
    for (const track of camera.getTracks()) track.addEventListener('ended', end);
    stage.wait(texts.startingCamera);
    await showCamera(camera, stage.video);

    const ahead = new CutAhead(cutter, () => glance(stage.video));
    let ask: string | undefined = texts.photoFirst;
    while (!stop.signal.aborted) {
      if (ask) {
        // From here the person sees that the camera is on, and can turn it off at any moment.
        stage.film({ hint: ask, main: texts.takePhoto });
        await stage.press(stop.signal);
      }
      const photo = await takePhoto(stage, texts, sounds, stop.signal);
      try {
        stage.film({ hint: texts.loading });
        await opening;
        // It takes only one thing at a time, and it can still be busy with a cut that nobody wants.
        await ahead.free();
        // If it stopped working, they leave without a cut.
        await cutter.keep(await createImageBitmap(photo)).catch(() => undefined);
        const way = await openingWay;
        stop.signal.throwIfAborted();
        const round = { photo, reader, ahead, way, sounds, stop: stop.signal };
        ask = (await comeAndGo(stage, texts, round)) === 'turned' ? texts.turned : undefined;
      } finally {
        photo.close();
      }
    }
  } catch (error) {
    // After a stop, what fails is only what was going on.
    if (!stop.signal.aborted) failure = error;
    // For whoever looks for the cause; the person gets what they can do about it.
    if (failure) console.warn(failure);
  }

  const unplugged = camera !== undefined && wentOff(camera);
  end();
  sounds.close();
  void openingWay.then((way) => way?.close());
  stage.show();
  stage.video.srcObject = null;
  if (camera) closeCamera(camera);

  if (unplugged) stage.end(texts.problems.unplugged);
  else if (failure instanceof CameraError) stage.end(texts.problems[failure.problem]);
  else if (failure !== undefined) stage.end(texts.problems.model);
  else stage.end(texts.cameraOff);
}

/** Without graphics for it, nobody is told: the person fades, which is also a way of leaving. */
async function openWay(stop: AbortSignal): Promise<LogAndSmoke | undefined> {
  let way: LogAndSmoke | undefined;
  try {
    way = new LogAndSmoke({ calm: matchMedia('(prefers-reduced-motion: reduce)').matches });
    await way.open(AbortSignal.any([stop, AbortSignal.timeout(SLOW)]));
    return way;
  } catch (error) {
    way?.close();
    if (!stop.aborted) console.info('They fade, without smoke or a log.', error);
    return undefined;
  }
}

interface Round {
  readonly photo: ImageBitmap;
  readonly reader: SealReader;
  readonly ahead: CutAhead;
  readonly way: LogAndSmoke | undefined;
  readonly sounds: Sounds;
  readonly stop: AbortSignal;
}

/** The seal makes the person vanish, and the next one brings them back. Until another photo is needed. */
async function comeAndGo(stage: Stage, texts: Texts, round: Round): Promise<'retake' | 'turned'> {
  const { photo, reader, ahead, way, sounds, stop } = round;
  const { video } = stage;
  const over = new AbortController();
  const signal = AbortSignal.any([stop, over.signal]);
  const vanish = new Vanish(photo, way);
  const size = { width: photo.width, height: photo.height };
  let why: 'retake' | 'turned' = 'retake';
  let hint = texts.looking;
  let turning = false;
  let again = false;
  let next = 0;

  /** A phone that turned has another room in the picture, and the photo is of no use. */
  const hasTurned = () =>
    Math.abs((video.videoWidth * size.height) / (video.videoHeight * size.width) - 1) > 0.02;
  const askForAnother = () => {
    why = 'turned';
    over.abort();
  };

  const paint = () => {
    const now = performance.now();
    if (signal.aborted) return;
    if (vanish.here(now)) {
      stage.show();
      return;
    }
    stage.paint(size, (pencil) => {
      vanish.paint(pencil, video, size, now);
    });
    if (vanish.moving(now)) next = requestAnimationFrame(paint);
  };

  const turn = async () => {
    turning = true;
    const cut = await ahead.take(LATE);
    turning = false;
    if (!signal.aborted && hasTurned()) askForAnother();
    if (signal.aborted) {
      throwAway(cut);
      return;
    }
    vanish.turn(cut, performance.now());
    hint = vanish.gone ? texts.gone : texts.back;
    stage.hint(hint);
    // Whoever turns again before the last one ends would be painted twice in each frame.
    cancelAnimationFrame(next);
    paint();
    // After painting: whatever happens to the sound, they are gone.
    if (!way?.isLoud) return;
    sounds.smoke();
    if (vanish.gone) sounds.log(FALL.land / 1000);
  };

  signal.addEventListener('abort', () => {
    ahead.drop();
  });
  stage.show();
  stage.film({ hint, retake: texts.retake });
  void stage.press(signal).then(
    () => {
      over.abort();
    },
    () => undefined,
  );
  try {
    await watchVideo(video, reader, signal, (look) => {
      // Whoever starts another seal while the cut arrives thinks that the first one did not count.
      if (turning || (again && look.held > 0)) {
        again = true;
        return;
      }
      again = false;
      stage.ring(look);
      if (hasTurned()) {
        // Who is gone does not come back because of that.
        if (!vanish.gone || look.fired) {
          askForAnother();
          return;
        }
        ahead.drop();
        stage.hint(hint);
        return;
      }
      if (look.fired) {
        void turn();
        return;
      }
      if (look.held > 0) ahead.start();
      else ahead.drop();
      stage.hint(look.held > 0 ? texts.holding : hint);
    });
  } finally {
    over.abort();
    sounds.hush();
    stage.show();
    vanish.close();
  }
  return why;
}
