import { capture } from '../room/capture';
import type { Sounds } from '../say/sound';
import type { Stage } from './stage';
import type { Texts } from './texts';

/** Seconds to get out of the picture. */
const COUNT = 5;

/**
 * Takes the photo of the empty room, until the person says that it is empty. `signal` ends it at any moment,
 * and then it fails.
 */
export async function takePhoto(
  stage: Stage,
  texts: Texts,
  sounds: Sounds,
  signal: AbortSignal,
): Promise<ImageBitmap> {
  try {
    for (;;) {
      stage.film({ hint: texts.stepOut, step: 'photo', layout: 'hud' });
      for (let left = COUNT; left > 0; left--) {
        stage.countDown(left);
        sounds.tick();
        await second(signal);
      }
      stage.countDown();
      const photo = await capture(stage.video);
      let isEmpty = false;
      try {
        sounds.done();
        stage.show(photo);
        stage.film({
          hint: texts.isEmpty,
          main: texts.empty,
          retake: texts.retake,
          step: 'confirm',
          layout: 'bottom',
        });
        isEmpty = (await stage.press(signal)) === 'main';
      } finally {
        if (!isEmpty) photo.close();
      }
      if (isEmpty) return photo;
      stage.show();
    }
  } finally {
    stage.countDown();
  }
}

function second(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('The countdown was ended'));
    });
  });
}
