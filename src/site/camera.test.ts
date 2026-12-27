import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { showCamera } from './camera';

const camera = {} as MediaStream;
const videoThat = (play: () => Promise<void>) => ({ play }) as unknown as HTMLVideoElement;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('stops waiting for a camera that gives no picture', async () => {
  const video = videoThat(() => new Promise(() => undefined));
  const showing = expect(showCamera(camera, video)).rejects.toMatchObject({ problem: 'busy' });
  await vi.advanceTimersByTimeAsync(10_000);
  await showing;
});

test('a video that does not play is a problem of the camera', async () => {
  const video = videoThat(() => Promise.reject(new Error('No')));
  await expect(showCamera(camera, video)).rejects.toMatchObject({ problem: 'busy' });
});
