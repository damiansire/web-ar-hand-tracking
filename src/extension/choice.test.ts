import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DEFAULT_CAMERA_CUSTOM, DEFAULT_CAMERA_MATCH } from '../ways/camera-look';
import { keepCameraMatch, keepWay, savedCameraMatch, savedWay } from './choice';

let store: Record<string, unknown>;

beforeEach(() => {
  store = {};
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: store[key] }),
        set: (items: Record<string, unknown>) => {
          Object.assign(store, items);
          return Promise.resolve();
        },
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('keeps and reads the chosen way and camera-match setting', async () => {
  expect(await savedWay()).toBeUndefined();
  expect(await savedCameraMatch()).toBeUndefined();

  await keepWay('fire');
  expect(await savedWay()).toBe('fire');

  const custom = {
    preset: 'custom' as const,
    custom: { softness: 65, grain: 20, tone: 80, colour: 55 },
  };
  await keepCameraMatch(custom);
  expect(await savedCameraMatch()).toEqual(custom);
});

test('sanitizes out-of-range or unknown persisted camera-match values', async () => {
  store['cameraMatch'] = {
    preset: 'invalid',
    custom: { softness: 250, grain: -10, tone: 'bad', colour: 42.6 },
  };
  expect(await savedCameraMatch()).toEqual({
    preset: DEFAULT_CAMERA_MATCH.preset,
    custom: {
      softness: 100,
      grain: 0,
      tone: DEFAULT_CAMERA_CUSTOM.tone,
      colour: 43,
    },
  });
});
