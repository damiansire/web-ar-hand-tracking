import { SealReader } from '../seal/reader';
import { CameraError, closeCamera, openCamera, showCamera, wentOff } from './camera';
import { nameBrowser, Tally, WANTED } from './result';
import type { Stage } from './stage';
import type { Texts } from './texts';
import { watchVideo } from './watch';

/** How long the last one stays on the screen before the end, in milliseconds. */
const LAST = 900;

/** One trial, from asking for the camera until it is off again. `giveUp` ends it early. */
export async function runTrial(stage: Stage, texts: Texts, giveUp: AbortSignal): Promise<void> {
  const stop = new AbortController();
  const end = () => {
    stop.abort();
  };
  giveUp.addEventListener('abort', end);
  const reader = new SealReader();
  // Whatever was waiting for the reader fails at once, so nobody waits for a model that nobody wants.
  stop.signal.addEventListener('abort', () => {
    reader.close();
  });
  const tally = new Tally();
  let camera: MediaStream | undefined;
  let failure: unknown;

  try {
    // Together with the question of the camera, because it is the slow part and the person is reading.
    const opening = reader.open();
    opening.catch(() => undefined);
    stage.wait(texts.askingCamera);
    camera = await openCamera();
    for (const track of camera.getTracks()) track.addEventListener('ended', end);
    stage.wait(texts.startingCamera);
    await showCamera(camera, stage.video);

    // From here the person sees that the camera is on, and can end it, also while the model arrives.
    stage.try(texts.loading);
    await opening;
    let hint = texts.looking;
    stage.hint(hint);
    await watchVideo(stage.video, reader, stop.signal, (look) => {
      if (tally.outs === WANTED) return;
      tally.add(look);
      stage.ring(look);
      if (look.fired) {
        hint = texts.out;
        stage.count(tally.outs);
        if (tally.outs === WANTED) {
          hint = texts.allOut;
          setTimeout(end, LAST);
        }
      } else if (look.held > 0) {
        hint = texts.holding;
      } else if (hint === texts.holding) {
        hint = texts.looking;
      }
      stage.hint(hint);
    });
  } catch (error) {
    // After a stop, what fails is only what was going on.
    if (!stop.signal.aborted) failure = error;
    // For whoever looks for the cause; the person gets what they can do about it.
    if (failure) console.warn(failure);
  }

  const unplugged = camera !== undefined && wentOff(camera);
  reader.close();
  stage.video.srcObject = null;
  if (camera) closeCamera(camera);

  const result = tally.result(nameBrowser(navigator.userAgent));
  if (tally.outs === WANTED) {
    stage.end(true, texts.result(result));
  } else if (unplugged) {
    stage.problem(texts.problems.unplugged, texts.result({ ...result, error: texts.cameraOff }));
  } else if (failure instanceof CameraError) {
    stage.problem(texts.problems[failure.problem]);
  } else if (failure !== undefined) {
    const error = failure instanceof Error ? failure.message : '';
    stage.problem(texts.problems.reader, texts.result({ ...result, error }));
  } else {
    stage.end(false, texts.result(result));
  }
}
