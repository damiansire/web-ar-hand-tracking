import { CutAhead } from '../room/ahead';
import { glance } from '../room/capture';
import { Cutter } from '../room/cutter';
import { Leaving, type Moment } from '../room/leaving';
import { Vanish } from '../room/vanish';
import { Sounds } from '../say/sound';
import { fit } from '../seal/picture';
import { SealReader } from '../seal/reader';
import { watchSeal, type Glimpse, type Look } from '../seal/watch';
import type { CameraMatchPicker } from '../ways/camera-match-picker';
import type { Picker } from '../ways/picker';
import type { LoudWay } from '../ways/way';
import { Ways } from '../ways/ways';
import { CameraError, closeCamera, openCamera, showCamera, wentOff } from './camera';
import { takePhoto } from './photo';
import type { Stage } from './stage';
import type { Texts } from './texts';

/** One trial, from asking for the camera until it is off again. `off` ends it early. */
export async function runTrial(
  stage: Stage,
  texts: Texts,
  picker: Picker,
  cameraMatch: CameraMatchPicker,
  off: AbortSignal,
): Promise<void> {
  const stop = new AbortController();
  const end = () => {
    stop.abort();
  };
  off.addEventListener('abort', end);
  // Here, and not when it is needed: some browsers only let a click start a sound.
  const sounds = new Sounds();
  const reader = new SealReader();
  const cutter = new Cutter();
  const ways = new Ways({
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    cameraMatch: () => cameraMatch.value,
  });
  // Whatever was waiting for them ends at once, so nobody waits for a model or for graphics that nobody wants.
  stop.signal.addEventListener('abort', () => {
    reader.close();
    cutter.close();
    ways.close();
  });
  // The one that is chosen gets ready while the photo is taken.
  void ways.open(picker.way);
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
        stage.film({ hint: ask, main: texts.takePhoto, step: 'photo', layout: 'center' });
        await stage.press(stop.signal);
      }
      const photo = await takePhoto(stage, texts, sounds, stop.signal);
      try {
        stage.film({ hint: texts.loading, step: 'loading', layout: 'hud' });
        await opening;
        // It takes only one thing at a time, and it can still be busy with a cut that nobody wants.
        await ahead.free();
        // If it stopped working, they leave without a cut.
        await cutter.keep(await createImageBitmap(photo)).catch(() => undefined);
        const round = { photo, reader, ahead, picker, ways, sounds, stop: stop.signal };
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
  stage.show();
  stage.video.srcObject = null;
  if (camera) closeCamera(camera);

  if (unplugged) stage.end(texts.problems.unplugged);
  else if (failure instanceof CameraError) stage.end(texts.problems[failure.problem]);
  else if (failure !== undefined) stage.end(texts.problems.model);
  else stage.end(texts.cameraOff);
}

interface Round {
  readonly photo: ImageBitmap;
  readonly reader: SealReader;
  readonly ahead: CutAhead;
  readonly picker: Picker;
  readonly ways: Ways;
  readonly sounds: Sounds;
  readonly stop: AbortSignal;
}

/** The seal makes the person vanish, and the next one brings them back. Until another photo is needed. */
async function comeAndGo(stage: Stage, texts: Texts, round: Round): Promise<'retake' | 'turned'> {
  const { photo, reader, ahead, picker, ways, sounds, stop } = round;
  const { video } = stage;
  const over = new AbortController();
  const signal = AbortSignal.any([stop, over.signal]);
  const vanish = new Vanish<LoudWay>(photo);
  const size = { width: photo.width, height: photo.height };
  let why: 'retake' | 'turned' = 'retake';
  let next = 0;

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

  const scene = {
    /** A phone that turned has another room in the picture. */
    hasTurned: () =>
      Math.abs((video.videoWidth * size.height) / (video.videoHeight * size.width) - 1) > 0.02,
    askForAnother: () => {
      why = 'turned';
      over.abort();
    },
    tell: (moment: Moment) => {
      stage.hint(texts[moment]);
    },
    follow: (look: Look) => {
      stage.ring(look);
    },
    turned: () => {
      // Whoever turns again before the last one ends would be painted twice in each frame.
      cancelAnimationFrame(next);
      paint();
      // After painting: whatever happens to the sound, they are gone.
      if (vanish.way?.isLoud) sounds.turn(vanish.way.name, vanish.gone);
    },
  };

  let choices = 0;
  await new Promise<void>((resolve) => {
    const choose = async () => {
      const mine = ++choices;
      const opened = await ways.open(picker.way, vanish.used);
      // They may have chosen another one while it got ready, or this same one again, and the first is not waited for.
      if (mine !== choices && !stop.aborted) return;
      vanish.use(opened);
      resolve();
    };
    picker.onChange(() => void choose(), signal);
    void choose();
  });
  stop.throwIfAborted();

  stage.show();
  stage.film({ hint: texts.looking, retake: texts.retake, step: 'seal', layout: 'hud' });
  void stage.press(signal).then(
    () => {
      over.abort();
    },
    () => undefined,
  );
  try {
    const leaving = new Leaving(vanish, ahead, scene, signal);
    await watchSeal(
      () => glimpse(video),
      reader,
      signal,
      (look) => {
        leaving.see(look);
      },
    );
  } finally {
    over.abort();
    sounds.hush();
    stage.show();
    vanish.close();
  }
  return why;
}

/** A hidden tab may get no new pictures, and the last one would count as a seal that is held. */
async function glimpse(video: HTMLVideoElement): Promise<Glimpse | undefined> {
  if (document.hidden || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return undefined;
  const at = performance.now();
  return { picture: await glance(video, fit(video.videoWidth, video.videoHeight)), at };
}
