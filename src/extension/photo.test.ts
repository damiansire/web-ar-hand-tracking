import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sizeToCut, type Size } from '../room/size';
import { keepPhoto, savedPhoto } from './photo';

let kept: Record<string, unknown>;
/** How many letters fit. */
let room: number;

beforeEach(() => {
  kept = {};
  room = Infinity;
  const local = {
    get: () => Promise.resolve(kept),
    set: (items: Record<string, unknown>) => {
      if (JSON.stringify(items).length > room) return Promise.reject(new Error('Full'));
      kept = structuredClone(items);
      return Promise.resolve();
    },
  };
  vi.stubGlobal('chrome', { storage: { local } });
  vi.stubGlobal(
    'FileReader',
    class {
      result = '';
      onload = () => undefined;

      readAsDataURL(photo: Blob): void {
        void photo.text().then((text) => {
          this.result = `data:,${text}`;
          this.onload();
        });
      }
    },
  );
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** As the engine does: the photo is not as large as the camera. */
const keep = (name: string, camera: Size) => keepPhoto(new Blob([name]), sizeToCut(camera));
const find = async (camera: Size) => (await savedPhoto(camera))?.text();

const WIDE = { width: 1280, height: 720 };
const OLD = { width: 640, height: 480 };
/** Almost as the old one, and its photo is of no use for it. */
const ALMOST_OLD = { width: 1280, height: 1024 };

test('each camera gets the photo that fits, and none when there is none', async () => {
  expect(await find(WIDE)).toBeUndefined();
  await keep('wide', WIDE);
  await keep('old', OLD);
  expect(await find(ALMOST_OLD)).toBeUndefined();
  await keep('almost', ALMOST_OLD);
  expect(await find({ width: 1920, height: 1080 })).toBe('wide');
  expect(await find(OLD)).toBe('old');
  expect(await find(ALMOST_OLD)).toBe('almost');
});

test('another photo takes the place of the one that was for the same cameras', async () => {
  await keep('first', WIDE);
  await keep('old', OLD);
  await keep('second', { width: 640, height: 360 });
  expect(await find(WIDE)).toBe('second');
  expect(await find(OLD)).toBe('old');
  expect(JSON.stringify(kept)).not.toContain('first');
});

test('another photo does not take the place of one that it cannot replace', async () => {
  // The small photo is of use for both cameras, and the wider one only for its own.
  const [small, wider] = [
    { width: 640, height: 360 },
    { width: 1024, height: 600 },
  ];
  await keep('small', small);
  await keep('wider', wider);
  expect(await find(wider)).toBe('wider');
  expect(await find(small)).toBe('small');
});

test('when they do not fit, the oldest one goes away', async () => {
  await keep('x'.repeat(100), WIDE);
  await keep('y'.repeat(100), OLD);
  room = 350;
  await keep('z'.repeat(100), ALMOST_OLD);
  expect(await find(WIDE)).toBeUndefined();
  expect(await find(OLD)).toContain('y');
  expect(await find(ALMOST_OLD)).toContain('z');
  room = 10;
  await expect(keep('new', WIDE)).rejects.toThrow('Full');
});

test('what cannot be read is as if there was none', async () => {
  kept = { photo: 'data:,from before' };
  expect(await find(WIDE)).toBeUndefined();
  vi.stubGlobal('chrome', undefined);
  expect(await find(WIDE)).toBeUndefined();
});
