// Chrome has these in the page, and the types of the DOM do not.

interface VideoFrameBufferInit {
  /** What is not copied: it cannot be used after this. */
  transfer?: ArrayBuffer[];
  rotation?: number;
  flip?: boolean;
}

/** How to turn the pixels to see them as they are, as with a tablet that is held upright. Not before Chrome 138. */
interface VideoFrame {
  /** In degrees, clockwise. */
  readonly rotation?: 0 | 90 | 180 | 270;
  readonly flip?: boolean;
}

declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack });
  readonly readable: ReadableStream<VideoFrame>;
}

declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' });
  /** It closes each frame that it takes. */
  readonly writable: WritableStream<VideoFrame>;
}
