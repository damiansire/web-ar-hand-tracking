import { afterEach, expect, test, vi } from 'vitest';
import { standIn, type Through } from './stand-in';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A camera that gives some pictures and ends, and what the call sees of them. */
async function watch(pictures: string[], through: Through): Promise<unknown[]> {
  const seen: unknown[] = [];
  vi.stubGlobal('MediaStreamTrackProcessor', function () {
    const readable = new ReadableStream<string>({
      start(controller) {
        for (const picture of pictures) controller.enqueue(picture);
        controller.close();
      },
    });
    return { readable };
  });
  vi.stubGlobal('MediaStreamTrackGenerator', function () {
    return {
      stop: vi.fn(),
      writable: new WritableStream({ write: (one) => void seen.push(one) }),
    };
  });
  const camera = { stop: vi.fn() };
  standIn(camera as unknown as MediaStreamTrack, through, vi.fn());
  await vi.waitFor(() => {
    expect(camera.stop).toHaveBeenCalled();
  });
  return seen;
}

test('when what changes the pictures fails, the camera goes on as it is', async () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  let count = 0;
  const seen = await watch(['one', 'two', 'three', 'four'], (frame) => {
    count++;
    if (count === 2) throw new Error('Not today');
    return `${frame as unknown as string}, covered` as unknown as VideoFrame;
  });
  expect(seen).toEqual(['one, covered', 'two', 'three', 'four']);
  expect(warn).toHaveBeenCalledOnce();
});

test('if a copy cannot be made it is the camera, and somebody is told, but not when it has ended', () => {
  vi.spyOn(console, 'warn').mockReturnValue();
  let isFailing = false;
  vi.stubGlobal('MediaStreamTrackProcessor', function () {
    if (isFailing) throw new Error('Not today');
    return { readable: new ReadableStream() };
  });
  vi.stubGlobal('MediaStreamTrackGenerator', function () {
    return { stop: vi.fn(), writable: new WritableStream() };
  });
  const open = (): MediaStreamTrack => {
    const camera = {
      readyState: 'live',
      stop: () => (camera.readyState = 'ended'),
      clone: () => Object.assign(open(), { readyState: camera.readyState, isCamera: true }),
    };
    return camera as unknown as MediaStreamTrack;
  };
  const lose = vi.fn();
  const track = standIn(open(), (frame) => frame, lose);
  expect(track.clone()).not.toHaveProperty('isCamera');
  expect(lose).not.toHaveBeenCalled();
  isFailing = true;
  const bare = track.clone();
  expect(bare).toHaveProperty('isCamera');
  expect(lose.mock.calls).toEqual([[bare]]);
  // Its copies are the camera too.
  const copy = bare.clone();
  expect(lose.mock.calls).toEqual([[bare], [copy]]);
  bare.stop();
  bare.clone();
  isFailing = false;
  track.stop();
  expect(track.clone()).toMatchObject({ isCamera: true, readyState: 'ended' });
  expect(lose).toHaveBeenCalledTimes(2);
});

test('when the browser refuses a picture, the call is told and the camera goes off', async () => {
  vi.spyOn(console, 'warn').mockReturnValue();
  vi.stubGlobal('MediaStreamTrackProcessor', function () {
    return {
      readable: new ReadableStream({
        pull: (controller) => {
          controller.enqueue({ close: vi.fn() });
        },
      }),
    };
  });
  vi.stubGlobal('MediaStreamTrackGenerator', function () {
    const track = Object.assign(new EventTarget(), {
      readyState: 'live',
      stop: () => (track.readyState = 'ended'),
      writable: new WritableStream({
        write: () => {
          throw new Error('Not this one');
        },
      }),
    });
    return track;
  });
  const camera = { readyState: 'live', stop: vi.fn() };
  const track = standIn(camera as unknown as MediaStreamTrack, (frame) => frame, vi.fn());
  const ended = vi.fn();
  track.addEventListener('ended', ended);
  await vi.waitFor(() => {
    expect(ended).toHaveBeenCalledOnce();
  });
  expect(track.readyState).toBe('ended');
  expect(camera.stop).toHaveBeenCalled();
});
