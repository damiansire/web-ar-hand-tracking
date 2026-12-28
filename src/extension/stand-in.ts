/**
 * Takes each picture of a camera and gives the one that is seen, which can be the same. If it gives another one it
 * closes the first, and only when nothing can fail anymore.
 */
export type Through = (frame: VideoFrame, camera: MediaStreamTrack) => VideoFrame;

/** Told of each camera that is on and goes to the call as it is. */
type Lose = (camera: MediaStreamTrack) => void;

/**
 * What the call gets instead of the camera: a track that says it is that camera, and shows what `through`
 * gives. When the call stops it the camera goes off, and when the camera goes off, it ends. If it cannot be made, or
 * the camera is already off, it is the camera.
 */
export function standIn(camera: MediaStreamTrack, through: Through, lose: Lose): MediaStreamTrack {
  if (camera.readyState === 'ended') return camera;
  const safe: Through = (frame, camera) => {
    try {
      return through(frame, camera);
    } catch (error) {
      console.warn('The camera goes on as it is.', error);
      through = (frame) => frame;
      return frame;
    }
  };
  try {
    const track = new MediaStreamTrackGenerator({ kind: 'video' });
    const stand = disguise(track, camera, safe, lose);
    // The last one that can fail, because it starts to take pictures of the camera.
    const { readable } = new MediaStreamTrackProcessor({ track: camera });
    // If the call forgets its track without stopping it, the browser takes no more pictures for it, and the camera goes
    // off. For that nothing here can hold it.
    const kept = new WeakRef(track);
    void pass(readable, track.writable, (frame) => safe(frame, camera)).then((isTold) => {
      const track = kept.deref();
      if (!isTold && track?.readyState === 'live') {
        console.warn('The call lost its camera.');
        track.stop();
        track.dispatchEvent(new Event('ended'));
      }
      camera.stop();
    });
    return stand;
  } catch (error) {
    console.warn('The camera goes to the call as it is.', error);
    return asItIs(camera, lose);
  }
}

/** The call can make copies of it, stop this one and go on with them. */
function asItIs(camera: MediaStreamTrack, lose: Lose): MediaStreamTrack {
  if (camera.readyState === 'ended') return camera;
  lose(camera);
  const clone = camera.clone.bind(camera);
  return Object.assign(camera, { clone: () => asItIs(clone(), lose) });
}

/** The call chooses the size of the picture, and remembers which camera it was, by what the track says. */
function disguise(
  track: MediaStreamTrack,
  camera: MediaStreamTrack,
  through: Through,
  lose: Lose,
): MediaStreamTrack {
  const stop = track.stop.bind(track);
  Object.defineProperty(track, 'label', { value: camera.label });
  return Object.assign(track, {
    getSettings: () => camera.getSettings(),
    getCapabilities: () => camera.getCapabilities(),
    getConstraints: () => camera.getConstraints(),
    applyConstraints: (constraints?: MediaTrackConstraints) => camera.applyConstraints(constraints),
    // At once: who asks for the camera again right after this has to find it free.
    stop: () => {
      stop();
      camera.stop();
    },
    // With its own copy of the camera, so that each one can have another size, and be stopped alone.
    clone: () => {
      const copy = standIn(camera.clone(), through, lose);
      return Object.assign(copy, { enabled: track.enabled, contentHint: track.contentHint });
    },
  });
}

/** Until the camera ends, or the call stops the track. Says whether the browser told the call that it ended. */
async function pass(
  from: ReadableStream<VideoFrame>,
  to: WritableStream<VideoFrame>,
  through: (frame: VideoFrame) => VideoFrame,
): Promise<boolean> {
  const reader = from.getReader();
  const writer = to.getWriter();
  try {
    for (;;) {
      const { value: frame } = await reader.read();
      if (!frame) break;
      const seen = through(frame);
      try {
        await writer.write(seen);
      } catch {
        // The browser takes no more once the track was stopped.
        seen.close();
        break;
      }
    }
  } catch (error) {
    console.warn('The camera stopped going through.', error);
  }
  // Whoever still has the track gets told that it ended, as when a camera is unplugged.
  const [closed] = await Promise.allSettled([writer.close(), reader.cancel()]);
  return closed.status === 'fulfilled';
}
